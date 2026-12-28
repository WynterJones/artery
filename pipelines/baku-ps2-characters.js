// Baku 0.7.5 (headless Blender 5.3) — Modern Military vs Demons PS2 Pipeline
// Converts real Hunyuan3D-2.1 sculpts (190k–337k tris) into crisp 3.4k–4.2k PS2 game GLBs
// with calibrated Pixel-Match UVs, back-of-head clean fills, +X forward orientation,
// and builds the scarred Modern Military Highway Overpass vs Hell-Breach Bridge!

const rawDir = params.rawDir;
const texDir = params.texDir;
const outDir = params.outDir;

const MAT_COLORS = {
  tex_marine:     [1, 1, 1, 1],
  tex_hellbrute:  [1, 1, 1, 1],
  tex_tank:       [1, 1, 1, 1],
  tex_road:       [1, 1, 1, 1],
  tex_wall:       [0.78, 0.76, 0.73, 1],
  tex_ember:      [0.45, 0.36, 0.34, 1],
  mat_steel:      [0.42, 0.45, 0.48, 1],
  mat_dark_metal: [0.15, 0.16, 0.18, 1],
  mat_olive:      [0.24, 0.28, 0.19, 1],
  mat_sandbag:    [0.54, 0.47, 0.34, 1],
  mat_hazard:     [0.85, 0.64, 0.12, 1],
  mat_glow_ember: [1.00, 0.36, 0.08, 1],
  mat_glow_light: [1.00, 0.92, 0.74, 1],
};

function makeMat(name, imgPath = null) {
  let m = D.materials.get(name);
  if (m) return m;
  m = D.materials.new(name);
  m.use_nodes = true;
  const tree = m.node_tree;
  const bsdf = tree.nodes.get('Principled BSDF');
  bsdf.inputs.get('Base Color').default_value = MAT_COLORS[name] || [0.7, 0.7, 0.7, 1];
  bsdf.inputs.get('Roughness').default_value = name.includes('steel') ? 0.38 : 0.78;
  bsdf.inputs.get('Metallic').default_value = name.includes('steel') || name.includes('dark_metal') ? 0.7 : 0.1;
  if (name.includes('glow')) {
    bsdf.inputs.get('Emission Color').default_value = MAT_COLORS[name];
    bsdf.inputs.get('Emission Strength').default_value = 2.4;
  }
  if (imgPath) {
    const texNode = tree.nodes.new('ShaderNodeTexImage');
    texNode.image = D.images.load(imgPath, { check_existing: true });
    tree.links.new(texNode.outputs.get('Color'), bsdf.inputs.get('Base Color'));
  }
  return m;
}

function clearAll() {
  for (const o of Array.from(D.objects)) D.objects.remove(o, { do_unlink: true });
}

async function importAndPrepAiMesh(rawFile, name, targetHeight, targetTris) {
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

  // Ground at Z=0 & center X/Y in native -Y front space FIRST (so front-projection UVs align 1:1!)
  const bb = obj.bound_box;
  let minX=1e9,maxX=-1e9,minY=1e9,maxY=-1e9,minZ=1e9,maxZ=-1e9;
  for (const p of bb) {
    if(p[0]<minX)minX=p[0]; if(p[0]>maxX)maxX=p[0];
    if(p[1]<minY)minY=p[1]; if(p[1]>maxY)maxY=p[1];
    if(p[2]<minZ)minZ=p[2]; if(p[2]>maxZ)maxZ=p[2];
  }
  const h = Math.max(0.001, maxZ - minZ);
  const s = targetHeight / h;
  const cx = (minX + maxX) * 0.5, cy = (minY + maxY) * 0.5;
  obj.location = [-cx * s, -cy * s, -minZ * s];
  obj.scale = [s, s, s];
  await bpy.ops.object.transform_apply({ location: true, scale: true });

  await ba.mesh.bmesh_ops({
    object: obj.name,
    ops: [{ op: 'merge_by_distance', distance: 0.0005 }],
  });

  const curTris = obj.data.polygons.length;
  if (curTris > targetTris) {
    const mod = obj.modifiers.new('Dec', 'DECIMATE');
    mod.decimate_type = 'COLLAPSE';
    mod.ratio = Math.max(0.004, Math.min(1.0, targetTris / curTris));
    await bpy.ops.object.modifier_apply({ modifier: 'Dec' });
  }
  for (const p of obj.data.polygons) p.use_smooth = true;
  return obj;
}

// Project calibrated front-silhouette UVs onto -Y facing character before rotating to +X!
// Note: In Blender UV space, v=0 is bottom of image and v=1 is top of image!
function projectCharacterUV(obj, imgBbox, backFillUV, headBackMinZ) {
  const mesh = obj.data;
  while (mesh.uv_layers.length) mesh.uv_layers.remove(mesh.uv_layers[0]);
  mesh.uv_layers.new({ name: 'UVMap' });
  const uv = mesh.uv_layers.get('UVMap').data;
  const verts = mesh.vertices;

  let minX=1e9, maxX=-1e9, minZ=1e9, maxZ=-1e9;
  for (const v of verts) {
    const [x, , z] = v.co;
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }
  const spanX = Math.max(0.001, maxX - minX);
  const spanZ = Math.max(0.001, maxZ - minZ);
  // imgBbox = [uMin, uMax, yTopMin, yBotMax] in top-down image coords -> convert to Blender bottom-up V!
  const [u0, u1, yTop, yBot] = imgBbox;
  const vTop = 1.0 - yTop;
  const vBot = 1.0 - yBot;

  for (const poly of mesh.polygons) {
    const ny = poly.normal[1]; // -1 = front (-Y), +1 = back (+Y)
    for (const li of poly.loop_indices) {
      const vi = mesh.loops[li].vertex_index;
      const [x, y, z] = verts[vi].co;
      // Clean textured helmet/pauldron back region so no face projects onto back of head/neck!
      if (ny > 0.05 && y > 0.03 && z > headBackMinZ && Math.abs(x) < spanX * 0.28) {
        const bx = (x / (spanX * 0.56)) + 0.5;
        const bz = Math.min(1.0, (z - headBackMinZ) / Math.max(0.1, maxZ - headBackMinZ));
        uv[li].uv = [backFillUV[0] + (bx - 0.5) * 0.08, backFillUV[1] + (bz - 0.5) * 0.06];
      } else {
        // Note: looking from -Y toward +Y, screen-left is -X and screen-right is +X!
        const tx = Math.max(0.02, Math.min(0.98, (x - minX) / spanX));
        const tz = Math.max(0.02, Math.min(0.98, (z - minZ) / spanZ));
        uv[li].uv = [u0 + tx * (u1 - u0), vBot + tz * (vTop - vBot)];
      }
    }
  }
}

function projectBoxUV(obj, uvScale = 0.5, roadMode = false) {
  const mesh = obj.data;
  while (mesh.uv_layers.length) mesh.uv_layers.remove(mesh.uv_layers[0]);
  mesh.uv_layers.new({ name: 'UVMap' });
  const uv = mesh.uv_layers.get('UVMap').data;
  const verts = mesh.vertices;
  const sc = obj.scale;
  for (const poly of mesh.polygons) {
    const n = poly.normal;
    const ax = Math.abs(n[0]), ay = Math.abs(n[1]), az = Math.abs(n[2]);
    for (const li of poly.loop_indices) {
      const co = verts[mesh.loops[li].vertex_index].co;
      const wx = co[0]*sc[0], wy = co[1]*sc[1], wz = co[2]*sc[2];
      if (roadMode && az >= ax && az >= ay) {
        // Map double yellow lane lines along bridge X length!
        uv[li].uv = [wy / 14.0 + 0.5, wx / 14.0];
      } else if (az >= ax && az >= ay) {
        uv[li].uv = [wx * uvScale, wy * uvScale];
      } else if (ax >= ay) {
        uv[li].uv = [wy * uvScale, wz * uvScale];
      } else {
        uv[li].uv = [wx * uvScale, wz * uvScale];
      }
    }
  }
}

function addBox(name, loc, scale, matName, bevel = 0.04, uvScale = 0.4, rotDeg = null, roadMode = false) {
  bpy.ops.mesh.primitive_cube_add({ size: 1, location: loc });
  const o = C.active_object;
  o.name = name;
  o.scale = scale;
  if (rotDeg) o.rotation_euler = rotDeg.map((d) => d * Math.PI / 180);
  if (bevel > 0) {
    const b = o.modifiers.new('B', 'BEVEL');
    b.width = bevel; b.segments = 2;
    bpy.ops.object.modifier_apply({ modifier: 'B' });
  }
  for (const p of o.data.polygons) p.use_smooth = false;
  projectBoxUV(o, uvScale, roadMode);
  o.data.materials.clear();
  o.data.materials.append(makeMat(matName));
  return o;
}

function addCyl(name, loc, scale, matName, verts = 10, r1 = 0.5, r2 = 0.5, rotDeg = null) {
  bpy.ops.mesh.primitive_cone_add({ vertices: verts, radius1: r1, radius2: r2, depth: 1, location: loc });
  const o = C.active_object;
  o.name = name;
  o.scale = scale;
  if (rotDeg) o.rotation_euler = rotDeg.map((d) => d * Math.PI / 180);
  for (const p of o.data.polygons) p.use_smooth = false;
  projectBoxUV(o, 0.5, false);
  o.data.materials.clear();
  o.data.materials.append(makeMat(matName));
  return o;
}

const report = [];

// 1. MODERN MARINE RIFLEMAN (3,400 tris + Pixel-Match UV + rotated to face +X!)
clearAll();
{
  const m = await importAndPrepAiMesh(`${rawDir}/marine_hy21_shape.glb`, 'marine', 1.95, 3400);
  projectCharacterUV(m, [0.0949, 0.9028, 0.0616, 0.9505], [0.50, 0.92], 1.56);
  m.rotation_euler = [0, 0, Math.PI * 0.5]; // -Y -> +X forward!
  await bpy.ops.object.transform_apply({ rotation: true });
  m.data.materials.clear();
  m.data.materials.append(makeMat('tex_marine', `${texDir}/marine_uv.jpg`));
  // Add crisp low-poly M4 Tactical Carbine barrel + receiver in combat ready position!
  addBox('weapon__body',   [0.36, -0.10, 1.24], [0.54, 0.07, 0.13], 'mat_dark_metal', 0.01, 1.0);
  addCyl('weapon__barrel', [0.76, -0.10, 1.27], [0.04, 0.04, 0.42], 'mat_steel', 8, 0.5, 0.5, [0, 90, 0]);
  addBox('weapon__mag',    [0.38, -0.10, 1.10], [0.10, 0.05, 0.20], 'mat_dark_metal', 0.01, 1.0, [0, 14, 0]);
  const exp = await ba.export.glb({ path: `${outDir}/marine.glb` });
  C.scene.render.resolution_x = 640; C.scene.render.resolution_y = 640;
  await ba.render.frame({ path: `${outDir}/marine_eevee.png`, preset: 'eevee_fast', view: { location: [2.5, -1.8, 1.4], target: [0, 0, 1.0], lens: 50 } });
  report.push({ name: 'marine', tris: exp.triangles, bytes: exp.bytes });
}

// 2. HELLBRUTE DEMON WARRIOR (4,200 tris + Pixel-Match UV + rotated to face +X!)
clearAll();
{
  const d = await importAndPrepAiMesh(`${rawDir}/hellbrute_hy21_shape.glb`, 'hellbrute', 2.55, 4200);
  projectCharacterUV(d, [0.1025, 0.8965, 0.0381, 0.9668], [0.50, 0.66], 1.72);
  d.rotation_euler = [0, 0, Math.PI * 0.5]; // -Y -> +X forward!
  await bpy.ops.object.transform_apply({ rotation: true });
  d.data.materials.clear();
  d.data.materials.append(makeMat('tex_hellbrute', `${texDir}/hellbrute_uv.jpg`));
  const exp = await ba.export.glb({ path: `${outDir}/hellbrute.glb` });
  C.scene.render.resolution_x = 640; C.scene.render.resolution_y = 640;
  await ba.render.frame({ path: `${outDir}/hellbrute_eevee.png`, preset: 'eevee_fast', view: { location: [3.1, -2.2, 1.7], target: [0, 0, 1.25], lens: 50 } });
  report.push({ name: 'hellbrute', tris: exp.triangles, bytes: exp.bytes });
}

// 3. MODERN LIGHT BATTLE TANK (3,800 tris + Olive-Drab Reactive Armor UV + rotated to face +X!)
clearAll();
{
  const t = await importAndPrepAiMesh(`${rawDir}/tank_hy21_shape.glb`, 'tank', 2.15, 3800);
  t.rotation_euler = [0, 0, Math.PI * 0.5]; // Cannon points straight +X!
  await bpy.ops.object.transform_apply({ rotation: true });
  projectBoxUV(t, 0.42, false);
  t.data.materials.clear();
  t.data.materials.append(makeMat('tex_tank', `${texDir}/tank_armor.jpg`));
  const exp = await ba.export.glb({ path: `${outDir}/tank.glb` });
  C.scene.render.resolution_x = 640; C.scene.render.resolution_y = 640;
  await ba.render.frame({ path: `${outDir}/tank_eevee.png`, preset: 'eevee_fast', view: { location: [4.6, -3.8, 2.5], target: [0, 0, 1.0], lens: 50 } });
  report.push({ name: 'tank', tris: exp.triangles, bytes: exp.bytes });
}

// 4. FORTIFIED MODERN MILITARY OVERPASS vs HELL-BREACH BRIDGE (38m x 14m!)
clearAll();
{
  // Cracked asphalt & concrete highway deck
  const road = addBox('bridge__deck', [0, 0, -0.55], [38.0, 14.0, 1.10], 'tex_road', 0.04, 0.1, null, true);
  road.data.materials.clear();
  road.data.materials.append(makeMat('tex_road', `${texDir}/military_road.jpg`));
  // Concrete girder superstructure & massive bridge piers below
  addBox('bridge__girder', [0, 0, -2.1], [37.5, 12.6, 2.1], 'tex_wall', 0.06, 0.25);
  for (const px of [-12, 0, 12]) {
    addBox(`pier_${px}`, [px, 0, -9.5], [3.2, 10.8, 13.0], 'tex_wall', 0.08, 0.2);
  }

  // Concrete Jersey Highway Barriers along North & South edges!
  for (let x = -15; x <= 15; x += 6) {
    addBox(`jersN_${x}`, [x,  6.75, 0.52], [5.5, 0.85, 1.08], 'tex_wall', 0.06, 0.35);
    addBox(`jersS_${x}`, [x, -6.75, 0.38], [5.5, 0.80, 0.78], 'tex_wall', 0.05, 0.35);
    addBox(`hazN_${x}`,  [x,  6.32, 0.16], [5.4, 0.10, 0.18], 'mat_hazard', 0.01, 0.5);
  }

  // WEST SIDE (-X): Modern Military Checkpoint (Steel Truss Gantry + HESCO Barriers + Tactical Floodlights!)
  addBox('gantry_L', [-16.8,  6.6, 3.6], [1.1, 1.1, 7.2], 'mat_steel', 0.03, 0.5);
  addBox('gantry_R', [-16.8, -6.6, 3.6], [1.1, 1.1, 7.2], 'mat_steel', 0.03, 0.5);
  addBox('gantry_T', [-16.8,  0.0, 6.9], [1.2, 14.4, 1.1], 'mat_steel', 0.03, 0.5);
  addBox('sign_mil', [-16.1,  0.0, 6.9], [0.2, 7.4, 0.85], 'mat_olive', 0.02, 0.5);
  addBox('lamp_L',   [-16.0,  3.6, 6.3], [0.3, 1.1, 0.45], 'mat_glow_light', 0.01, 1.0);
  addBox('lamp_R',   [-16.0, -3.6, 6.3], [0.3, 1.1, 0.45], 'mat_glow_light', 0.01, 1.0);
  // Sandbag / HESCO firing bunkers on bridge flanks
  addBox('hesco_1',  [-10.8,  4.9, 0.58], [2.2, 1.4, 1.16], 'mat_sandbag', 0.05, 0.6, [0, 0, -8]);
  addBox('hesco_2',  [-10.8, -4.9, 0.58], [2.2, 1.4, 1.16], 'mat_sandbag', 0.05, 0.6, [0, 0, 8]);
  addBox('crate_m',  [-13.8,  5.1, 0.72], [2.6, 1.6, 1.44], 'mat_olive', 0.04, 0.5, [0, 0, 4]);

  // MID-BRIDGE BURNING 55-GALLON STEEL BARRELS & CONCRETE RUBBLE (4 dynamic fire point-lights!)
  for (const [bx, by] of [[-7.5, 5.8], [7.5, 5.8], [-7.5, -5.8], [7.5, -5.8]]) {
    addCyl(`drum_${bx}_${by}`, [bx, by, 0.62], [0.82, 0.82, 1.24], 'mat_dark_metal', 10, 0.5, 0.5);
    addCyl(`fire_${bx}_${by}`, [bx, by, 1.26], [0.68, 0.68, 0.22], 'mat_glow_ember', 10, 0.5, 0.4);
  }
  // Tactical concrete barrier cover mid-bridge
  addBox('cov_N', [-2.2,  4.7, 0.50], [2.8, 0.9, 1.0], 'tex_wall', 0.05, 0.4, [0, 0, 14]);
  addBox('cov_S', [ 3.0, -4.7, 0.50], [2.8, 0.9, 1.0], 'tex_wall', 0.05, 0.4, [0, 0, -16]);

  // EAST SIDE (+X): Demonic Hell-Breach Obsidian Monoliths & Magma Spikes!
  for (const sy of [1, -1]) {
    addCyl(`hell_sp1_${sy}`, [16.5, sy * 6.0, 3.4], [2.2, 2.2, 7.2], 'tex_ember', 7, 0.58, 0.05, [sy * -10, -14, 0]);
    addCyl(`hell_sp2_${sy}`, [14.2, sy * 5.6, 1.8], [1.4, 1.4, 3.8], 'tex_ember', 6, 0.55, 0.04, [sy * -16, -22, 0]);
    addCyl(`hell_glw_${sy}`, [15.6, sy * 5.7, 0.4], [1.6, 1.6, 0.8], 'mat_glow_ember', 7, 0.55, 0.2);
  }

  const exp = await ba.export.glb({ path: `${outDir}/military_bridge.glb` });
  report.push({ name: 'military_bridge', tris: exp.triangles, bytes: exp.bytes });
}

return report;
