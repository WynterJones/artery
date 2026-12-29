// Baku 0.7.5 (headless Blender 5.3) — Upgraded PS2 Character Mesh & 360° Anti-Smear UV Pipeline
// Rebuilds `marine.glb` and `hellbrute.glb` from raw Hunyuan3D-2.1 sculpts with:
//   1. Higher joint-preserving PS2 polygon budgets (4,200 / 4,500 tris) for crisp hands, boots, knees & elbows
//   2. Zero legacy `weapon__*` primitive boxes inside `marine.glb`
//   3. Anti-smear Cylindrical-Arc Silhouette UVs so side-facing pant legs, boots, armor & sleeves wrap crisp
//      interior fabric/plate detail instead of stretching a 1px silhouette border into horizontal stripes!

const rawDir = params.rawDir;
const texDir = params.texDir;
const outDir = params.outDir;

function clearAll() {
  for (const o of Array.from(D.objects)) D.objects.remove(o, { do_unlink: true });
}

function makeExternalMat(name) {
  let m = D.materials.get(name);
  if (m) return m;
  m = D.materials.new(name);
  m.use_nodes = true;
  const bsdf = m.node_tree.nodes.get('Principled BSDF');
  bsdf.inputs.get('Base Color').default_value = [1, 1, 1, 1];
  bsdf.inputs.get('Roughness').default_value = 0.72;
  bsdf.inputs.get('Metallic').default_value = 0.16;
  return m;
}

async function importAndPrepCharacter(rawFile, name, targetHeight, targetTris) {
  await bpy.ops.import_scene.gltf({ filepath: rawFile });
  const meshes = Array.from(D.objects).filter((o) => o.type === 'MESH');
  if (meshes.length > 1) {
    bpy.ops.object.select_all({ action: 'DESELECT' });
    for (const m of meshes) m.select_set(true);
    C.view_layer.objects.active = meshes[0];
    await bpy.ops.object.join();
  }
  const obj = Array.from(D.objects).find((o) => o.type === 'MESH');
  obj.name = name;
  bpy.ops.object.select_all({ action: 'DESELECT' });
  obj.select_set(true);
  C.view_layer.objects.active = obj;
  await bpy.ops.object.transform_apply({ location: true, rotation: true, scale: true });

  // Ground at Z=0 & center torso X/Y in native -Y front space FIRST!
  // Use central torso/pelvis median X (z in 35%..75% height) so slight arm asymmetry doesn't shift the spine off X=0!
  let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9, minZ = 1e9, maxZ = -1e9;
  for (const v of obj.data.vertices) {
    const [x, y, z] = v.co;
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }
  const rawH = Math.max(0.001, maxZ - minZ);
  const s = targetHeight / rawH;

  let coreMinX = 1e9, coreMaxX = -1e9, coreMinY = 1e9, coreMaxY = -1e9;
  for (const v of obj.data.vertices) {
    const [x, y, z] = v.co;
    const zn = (z - minZ) / rawH;
    if (zn >= 0.42 && zn <= 0.72 && Math.abs(x - (minX + maxX) * 0.5) < (maxX - minX) * 0.28) {
      if (x < coreMinX) coreMinX = x; if (x > coreMaxX) coreMaxX = x;
      if (y < coreMinY) coreMinY = y; if (y > coreMaxY) coreMaxY = y;
    }
  }
  const cx = coreMinX < coreMaxX ? (coreMinX + coreMaxX) * 0.5 : (minX + maxX) * 0.5;
  const cy = coreMinY < coreMaxY ? (coreMinY + coreMaxY) * 0.5 : (minY + maxY) * 0.5;

  obj.location = [-cx * s, -cy * s, -minZ * s];
  obj.scale = [s, s, s];
  await bpy.ops.object.transform_apply({ location: true, scale: true });

  await ba.mesh.bmesh_ops({
    object: obj.name,
    ops: [{ op: 'merge_by_distance', distance: 0.0005 }],
  });

  // Gentle surface polish before decimation removes marching-cubes micro-facets while keeping armor creases sharp
  const sm = obj.modifiers.new('Polish', 'SMOOTH');
  sm.factor = 0.28;
  sm.iterations = 3;
  await bpy.ops.object.modifier_apply({ modifier: 'Polish' });

  const curTris = obj.data.polygons.length;
  if (curTris > targetTris) {
    const mod = obj.modifiers.new('Dec', 'DECIMATE');
    mod.decimate_type = 'COLLAPSE';
    mod.ratio = Math.max(0.004, Math.min(1.0, targetTris / curTris));
    await bpy.ops.object.modifier_apply({ modifier: 'Dec' });
  }

  // Re-ground exact Z=0 after decimation
  let postMinZ = 1e9;
  for (const v of obj.data.vertices) if (v.co[2] < postMinZ) postMinZ = v.co[2];
  if (Math.abs(postMinZ) > 1e-5) {
    obj.location = [0, 0, -postMinZ];
    await bpy.ops.object.transform_apply({ location: true });
  }

  for (const p of obj.data.polygons) p.use_smooth = true;
  return obj;
}

/**
 * Projects calibrated front-silhouette UVs onto -Y facing character with **360° Cylindrical Side-Wrap**!
 * Instead of sampling the 1px outer silhouette edge across the entire Y depth of pant legs, boots, and sleeves
 * (which causes horizontal zebra-stripe smearing in side views), side-facing loops fold smoothly inward into the
 * local limb/torso interior swatch (`+-14%` of local limb width) as Y moves from front (-Y) to back (+Y)!
 */
function projectWrappedCharacterUV(obj, imgBbox, backHeadUV, headBackMinZ) {
  const mesh = obj.data;
  while (mesh.uv_layers.length) mesh.uv_layers.remove(mesh.uv_layers[0]);
  mesh.uv_layers.new({ name: 'UVMap' });
  const uv = mesh.uv_layers.get('UVMap').data;
  const verts = mesh.vertices;

  let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9, minZ = 1e9, maxZ = -1e9;
  for (const v of verts) {
    const [x, y, z] = v.co;
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }
  const spanX = Math.max(0.001, maxX - minX);
  const spanY = Math.max(0.001, maxY - minY);
  const spanZ = Math.max(0.001, maxZ - minZ);

  // Build 32 vertical height bins of local X-clusters (left limb, torso, right limb) so side-wrap knows each part's local center!
  const NBINS = 32;
  const sliceClusters = Array.from({ length: NBINS }, () => []);
  for (let b = 0; b < NBINS; b++) {
    const zLo = minZ + (b / NBINS) * spanZ;
    const zHi = minZ + ((b + 1) / NBINS) * spanZ;
    const xs = [];
    for (const v of verts) {
      if (v.co[2] >= zLo && v.co[2] <= zHi) xs.push(v.co[0]);
    }
    xs.sort((a, c) => a - c);
    if (!xs.length) continue;
    let start = 0;
    for (let i = 1; i <= xs.length; i++) {
      if (i === xs.length || xs[i] - xs[i - 1] > spanX * 0.045) {
        const cMin = xs[start], cMax = xs[i - 1];
        sliceClusters[b].push({
          cx: 0.5 * (cMin + cMax),
          rx: Math.max(spanX * 0.035, 0.5 * (cMax - cMin)),
          cMin,
          cMax,
        });
        start = i;
      }
    }
  }

  const [u0, u1, yTop, yBot] = imgBbox;
  const vTop = 1.0 - yTop;
  const vBot = 1.0 - yBot;

  for (const poly of mesh.polygons) {
    const nx = poly.normal[0];
    const ny = poly.normal[1]; // -1 = front (-Y), +1 = back (+Y)
    const sideWeight = Math.min(1.0, Math.max(0.0, (Math.abs(nx) - 0.32) / 0.58));

    for (const li of poly.loop_indices) {
      const vi = mesh.loops[li].vertex_index;
      const [x, y, z] = verts[vi].co;

      // Back of head/helmet clean solid material swatch so visor/face never mirrors onto back of skull
      if (ny > 0.08 && y > 0.02 && z > headBackMinZ && Math.abs(x) < spanX * 0.25) {
        const bx = (x / (spanX * 0.50)) + 0.5;
        const bz = Math.min(1.0, (z - headBackMinZ) / Math.max(0.1, maxZ - headBackMinZ));
        uv[li].uv = [backHeadUV[0] + (bx - 0.5) * 0.08, backHeadUV[1] + (bz - 0.5) * 0.06];
        continue;
      }

      // Find nearest local X cluster in this height bin for clean limb-interior side-wrap!
      const b = Math.max(0, Math.min(NBINS - 1, Math.floor(((z - minZ) / spanZ) * NBINS)));
      const clusters = sliceClusters[b];
      let xEff = x;
      if (clusters.length > 0) {
        let best = clusters[0], bestDist = 1e9;
        for (const cl of clusters) {
          const d = Math.abs(x - cl.cx);
          if (d < bestDist) { bestDist = d; best = cl; }
        }
        // Pull grazing silhouette vertices 12% inward from the white-card edge and vary across Y depth so side views show crisp camo/armor!
        const relX = Math.max(-1, Math.min(1, (x - best.cx) / best.rx));
        const depthPhase = (y / (spanY * 0.5)); // -1 front .. +1 back
        const wrappedRelX = relX * (1.0 - 0.16 * sideWeight) - Math.sign(relX || 1) * Math.abs(depthPhase) * 0.22 * sideWeight;
        const clampedRelX = Math.max(-0.88, Math.min(0.88, wrappedRelX));
        xEff = best.cx + (relX * (1.0 - sideWeight) + clampedRelX * sideWeight) * best.rx;
      }

      const tx = Math.max(0.03, Math.min(0.97, (xEff - minX) / spanX));
      const tz = Math.max(0.02, Math.min(0.98, (z - minZ) / spanZ));
      uv[li].uv = [u0 + tx * (u1 - u0), vBot + tz * (vTop - vBot)];
    }
  }
}

const report = [];

// 1. POLISHED MODERN MARINE RIFLEMAN (4,200 tris, zero rogue weapon__* boxes, 360° wrapped camo UVs, +X forward)
clearAll();
{
  const m = await importAndPrepCharacter(`${rawDir}/marine_hy21_shape.glb`, 'marine', 1.95, 4200);
  projectWrappedCharacterUV(m, [0.0949, 0.9028, 0.0616, 0.9505], [0.50, 0.92], 1.56);
  m.rotation_euler = [0, 0, Math.PI * 0.5]; // -Y -> +X forward!
  await bpy.ops.object.transform_apply({ rotation: true });
  m.data.materials.clear();
  m.data.materials.append(makeExternalMat('tex_marine'));
  const exp = await ba.export.glb({ path: `${outDir}/marine.glb`, objects: [m.name] });
  report.push({ name: 'marine', tris: exp.triangles, bytes: exp.bytes, degen: exp.degenerate_tris });
}

// 2. POLISHED ARMORED HELLBRUTE MINOTAUR (4,500 tris, 360° wrapped obsidian armor UVs, +X forward)
clearAll();
{
  const d = await importAndPrepCharacter(`${rawDir}/hellbrute_hy21_shape.glb`, 'hellbrute', 2.55, 4500);
  projectWrappedCharacterUV(d, [0.1025, 0.8965, 0.0381, 0.9668], [0.50, 0.66], 1.72);
  d.rotation_euler = [0, 0, Math.PI * 0.5]; // -Y -> +X forward!
  await bpy.ops.object.transform_apply({ rotation: true });
  d.data.materials.clear();
  d.data.materials.append(makeExternalMat('tex_hellbrute'));
  const exp = await ba.export.glb({ path: `${outDir}/hellbrute.glb`, objects: [d.name] });
  report.push({ name: 'hellbrute', tris: exp.triangles, bytes: exp.bytes, degen: exp.degenerate_tris });
}

return report;
