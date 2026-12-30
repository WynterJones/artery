#!/usr/bin/env node
/**
 * model-ps2.mjs — Artery Automated Image -> High-Res AI 3D -> Baku Blender 5.3 -> PS2 Game-Ready GLB Pipeline
 *
 * End-to-end 3D character/monster/vehicle pipeline:
 *   1. Pair with `artery-tex-prep` (Go CLI) to generate Voronoi edge-bled `<name>_uv.jpg`,
 *      multi-scale Sobel `<name>_uv_n.jpg`, and exact silhouette `<name>_uv.json` (`bbox`).
 *   2. Calls Replicate `firtoz/trellis` (360° textured GLB when `REPLICATE_API_TOKEN` is set),
 *      falling back to Replicate `tencent/hunyuan3d-2` or `$0` ZeroGPU `tencent/Hunyuan3D-2.1`.
 *   3. Extracts embedded 360° baked albedo texture (when present) and generates matching Sobel normal map
 *      via `artery-tex-prep --uv-sheet`, OR projects calibrated silhouette UVs (`--uv-mode character`).
 *   4. Welds seams & decimates in Baku (headless Blender 5.3) to crisp PS2 triangle budgets (`0` degenerate tris),
 *      aligns character front to Blender `-Y` (glTF `+Z`, matching `loadRiggedGlb(..., { rotateZtoX: true })`),
 *      and optionally renders a 2-angle Eevee QA preview PNG (`--preview <path>`).
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { parseGlbMesh, cleanAndDespikeMesh, writeCleanGlb } from './polish-character-glbs.mjs';
import { extractGlbTriangles, scanSeeThroughHoles } from './check-geometry.mjs';

const TRELLIS_VERSION = 'e8f6c45206993f297372f5436b90350817bd9b4a0d52d2a76df50c1c8afa2b3c';
const HUNYUAN_REP_VERSION = 'b1b9449a1277e10402781c5d41eb30c0a0683504fb23fab591ca9dfc2aabe1cb';

const args = process.argv.slice(2);
const flag = (k, def = null) => {
  const i = args.indexOf(`--${k}`);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : def;
};

const imagePath = flag('image');
const rawGlbIn = flag('raw-glb');
const texImgPath = flag('tex-img');
const extractTexDir = flag('extract-tex-dir', null);
const previewOut = flag('preview', null);
const name = flag('name', 'asset');
const matOverride = flag('mat', null);
const provider = flag('provider', 'auto'); // 'auto' | 'trellis' | 'replicate-hunyuan' | 'hunyuan-free' | 'sculpt'
const archetype = flag('archetype', 'biped'); // 'beast' | 'caster' | 'winged_boss' | 'biped' | 'prop_solid'
const solidCoreFlag = args.includes('--solid-core') || archetype === 'prop_solid' || /altar|pedestal|monolith|obelisk|plinth|pillar|crate|chest|cabinet/i.test(name);
const targetTris = Number(flag('tris', '3600'));
const targetHeight = Number(flag('height', '2.0'));
const rotZDeg = flag('rot-z-deg', null); // optional explicit Z rotation override in degrees
const uvMode = flag('uv-mode', 'auto');  // 'auto' | 'keep' | 'character' | 'box'
const assetsRoot = path.resolve(import.meta.dirname, '../studio/assets');
const arteryRoot = path.resolve(import.meta.dirname, '..');
const outDir = path.resolve(flag('out', path.join(assetsRoot, 'models')));
const rawDir = path.resolve(flag('raw-dir', path.join(assetsRoot, 'raw_glb')));

fs.mkdirSync(outDir, { recursive: true });
fs.mkdirSync(rawDir, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function loadAutoUvBbox(texPath) {
  if (!texPath) return [0.08, 0.92, 0.06, 0.95];
  const jsonPath = texPath.replace(/\.(jpg|jpeg|png|webp)$/i, '.json');
  if (fs.existsSync(jsonPath)) {
    try {
      const meta = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
      if (Array.isArray(meta.bbox) && meta.bbox.length === 4) {
        return meta.bbox;
      }
    } catch {}
  }
  return [0.08, 0.92, 0.06, 0.95];
}

function toDataUri(imgFile) {
  const abs = path.resolve(imgFile);
  const ext = path.extname(abs).toLowerCase();
  const mime = ext === '.png' ? 'image/png' : (ext === '.webp' ? 'image/webp' : 'image/jpeg');
  const b64 = fs.readFileSync(abs).toString('base64');
  return `data:${mime};base64,${b64}`;
}

async function runReplicatePrediction(token, version, input, label) {
  const createRes = await fetch('https://api.replicate.com/v1/predictions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Prefer: 'wait=60',
    },
    body: JSON.stringify({ version, input }),
  });
  if (!createRes.ok) {
    const txt = await createRes.text();
    throw new Error(`Replicate ${label} create HTTP ${createRes.status}: ${txt}`);
  }
  let pred = await createRes.json();
  const deadline = Date.now() + 360_000;
  while (pred.status !== 'succeeded' && pred.status !== 'failed' && pred.status !== 'canceled') {
    if (Date.now() > deadline) throw new Error(`Replicate ${label} timed out after 360s (${pred.id})`);
    await sleep(2500);
    const pollRes = await fetch(`https://api.replicate.com/v1/predictions/${pred.id}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!pollRes.ok) throw new Error(`Replicate poll HTTP ${pollRes.status}`);
    pred = await pollRes.json();
  }
  if (pred.status !== 'succeeded') {
    throw new Error(`Replicate ${label} ${pred.status}: ${pred.error || 'unknown error'}`);
  }
  return pred.output;
}

async function downloadToFile(url, destPath) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Download failed HTTP ${res.status}: ${url}`);
  const buf = Buffer.from(await res.arrayBuffer());
  fs.writeFileSync(destPath, buf);
  return destPath;
}

async function generateViaTrellis(imgFile, token) {
  const rawPath = path.join(rawDir, `${name}_trellis.glb`);
  if (fs.existsSync(rawPath) && fs.statSync(rawPath).size > 50_000) {
    console.log(`[1/3] Reusing cached Trellis 360° sculpt -> ${rawPath}`);
    return rawPath;
  }
  console.log(`[1/3] Generating 360° textured 3D sculpt via Replicate firtoz/trellis -> ${rawPath}`);
  const out = await runReplicatePrediction(token, TRELLIS_VERSION, {
    images: [toDataUri(imgFile)],
    seed: 1234,
    texture_size: 1024,
    mesh_simplify: 0.92,
    generate_color: true,
    generate_model: true,
    randomize_seed: false,
    ss_guidance_strength: 7.5,
    ss_sampling_steps: 14,
    slat_guidance_strength: 3.2,
    slat_sampling_steps: 14,
  }, 'firtoz/trellis');
  const modelUrl = typeof out === 'string' ? out : (out?.model_file || out?.mesh || out?.[0]);
  if (!modelUrl) throw new Error(`Unexpected Trellis output: ${JSON.stringify(out)}`);
  await downloadToFile(modelUrl, rawPath);
  console.log(`[1/3] Saved Trellis GLB (${(fs.statSync(rawPath).size / 1024).toFixed(1)} KB) -> ${rawPath}`);
  return rawPath;
}

async function generateViaReplicateHunyuan(imgFile, token) {
  const rawPath = path.join(rawDir, `${name}_rep_hy2.glb`);
  if (fs.existsSync(rawPath) && fs.statSync(rawPath).size > 50_000) {
    console.log(`[1/3] Reusing cached Replicate Hunyuan3D-2 sculpt -> ${rawPath}`);
    return rawPath;
  }
  console.log(`[1/3] Generating 3D sculpt via Replicate tencent/hunyuan3d-2 -> ${rawPath}`);
  const out = await runReplicatePrediction(token, HUNYUAN_REP_VERSION, {
    image: toDataUri(imgFile),
    steps: 30,
    guidance_scale: 5.5,
    seed: 1234,
    octree_resolution: 256,
    remove_background: true,
  }, 'tencent/hunyuan3d-2');
  const modelUrl = typeof out === 'string' ? out : (out?.mesh || out?.model_file || out?.[0]);
  if (!modelUrl) throw new Error(`Unexpected Hunyuan3D-2 output: ${JSON.stringify(out)}`);
  await downloadToFile(modelUrl, rawPath);
  return rawPath;
}

function generateViaHunyuanFree(imgFile) {
  const rawPath = path.join(rawDir, `${name}_hy21_shape.glb`);
  if (fs.existsSync(rawPath) && fs.statSync(rawPath).size > 50_000) {
    console.log(`[1/3] Reusing cached Hunyuan3D-2.1 sculpt -> ${rawPath}`);
    return rawPath;
  }
  console.log(`[1/3] Generating high-res 3D sculpt via tencent/Hunyuan3D-2.1 ($0 ZeroGPU) -> ${rawPath}`);
  const py = `
import shutil
from gradio_client import Client, handle_file
c = Client("tencent/Hunyuan3D-2.1")
res = c.predict(
    image=handle_file(${JSON.stringify(path.resolve(imgFile))}),
    mv_image_front=None, mv_image_back=None, mv_image_left=None, mv_image_right=None,
    steps=28, guidance_scale=5.0, seed=1234, octree_resolution=256,
    check_box_rembg=True, num_chunks=8000, randomize_seed=False,
    api_name="/shape_generation",
)
src = res[0]["value"] if isinstance(res[0], dict) and "value" in res[0] else (res[0] if isinstance(res[0], str) else res[0]["path"])
shutil.copyfile(src, ${JSON.stringify(rawPath)})
print("SAVED", ${JSON.stringify(rawPath)})
`;
  execFileSync('uv', ['run', '--with', 'gradio_client', 'python3', '-c', py], { stdio: 'inherit' });
  return rawPath;
}

function generateViaLocalSculpt(imgFile) {
  const rawPath = path.join(rawDir, `${name}_sculpt.obj`);
  const sculptBin = path.join(arteryRoot, 'dist', 'artery-sculpt-3d');
  if (!fs.existsSync(sculptBin)) {
    throw new Error(`Missing ${sculptBin} (build with: go build -o dist/artery-sculpt-3d ./pipelines/sculpt-3d/main.go)`);
  }
  console.log(`[1/3] Generating anatomical 3D SDF sculpt via artery-sculpt-3d (${archetype}) -> ${rawPath}`);
  execFileSync(sculptBin, [
    '--in', path.resolve(imgFile),
    '--out', rawPath,
    '--archetype', archetype,
    '--height', String(targetHeight),
    '--grid', '264',
  ], { stdio: 'inherit' });
  return rawPath;
}

/**
 * Inspects a binary GLB to check if it contains embedded `TEXCOORD_0` + `images[0]` (e.g. Trellis 360° baked texture).
 * If found and `outTexDir` is provided, extracts the raw embedded PNG/JPG bytes and runs `artery-tex-prep --uv-sheet`
 * to produce `<name>_uv.jpg` and `<name>_uv_n.jpg` with exact 1:1 WebGL2 glTF UV alignment!
 */
function inspectAndExtractEmbeddedGlbTex(glbPath, outTexDir) {
  const buf = fs.readFileSync(glbPath);
  if (buf.length < 24 || buf.readUInt32LE(0) !== 0x46546c67) return { hasUvTex: false };
  let off = 12;
  let gltf = null;
  let binChunk = null;
  while (off + 8 <= buf.length) {
    const chunkLen = buf.readUInt32LE(off);
    const chunkType = buf.readUInt32LE(off + 4);
    off += 8;
    if (chunkType === 0x4e4f534a) {
      gltf = JSON.parse(buf.subarray(off, off + chunkLen).toString('utf8'));
    } else if (chunkType === 0x004e4942) {
      binChunk = buf.subarray(off, off + chunkLen);
    }
    off += chunkLen;
  }
  if (!gltf || !binChunk) return { hasUvTex: false };
  const hasTexCoord = (gltf.meshes || []).some((m) =>
    (m.primitives || []).some((p) => p.attributes && p.attributes.TEXCOORD_0 !== undefined));
  const img0 = gltf.images && gltf.images[0];
  if (!hasTexCoord || !img0 || img0.bufferView === undefined) {
    return { hasUvTex: false };
  }
  if (outTexDir) {
    const bv = gltf.bufferViews[img0.bufferView];
    const start = bv.byteOffset || 0;
    const rawImgBytes = binChunk.subarray(start, start + bv.byteLength);
    const ext = img0.mimeType === 'image/jpeg' ? '.jpg' : '.png';
    fs.mkdirSync(outTexDir, { recursive: true });
    const extractedRaw = path.join(rawDir, `${name}_embedded_360${ext}`);
    fs.writeFileSync(extractedRaw, rawImgBytes);
    const texPrepBin = path.join(arteryRoot, 'dist', 'artery-tex-prep');
    if (fs.existsSync(texPrepBin)) {
      execFileSync(texPrepBin, [
        '--in', extractedRaw,
        '--name', name,
        '--out', path.resolve(outTexDir),
        '--size', '512',
        '--uv-sheet',
      ], { stdio: 'inherit' });
    }
    return {
      hasUvTex: true,
      uvTexPath: path.join(path.resolve(outTexDir), `${name}_uv.jpg`),
    };
  }
  return { hasUvTex: true };
}

function optimizeWithBaku(rawPath, resolvedUvMode, activeTexPath) {
  const finalPath = path.join(outDir, `${name}.glb`);
  const session = `ps2opt-${name}-${Date.now().toString(36)}`;
  const absTex = activeTexPath ? path.resolve(activeTexPath) : null;
  const absPreview = previewOut ? path.resolve(previewOut) : null;
  const matName = matOverride || ('tex_' + name);
  const uvBbox = loadAutoUvBbox(absTex);
  const explicitRotZ = rotZDeg !== null ? (Number(rotZDeg) * Math.PI) / 180.0 : null;

  console.log(`[2/3] Welding + Decimating in Baku (Blender 5.3) -> ${targetTris} PS2 tris (uvMode=${resolvedUvMode})...`);

  const isObj = rawPath.toLowerCase().endsWith('.obj');
  const script = `
    for (const o of Array.from(D.objects)) D.objects.remove(o, { do_unlink: true });
    if (${JSON.stringify(isObj)}) {
      await bpy.ops.wm.obj_import({ filepath: ${JSON.stringify(rawPath)}, forward_axis: 'Y', up_axis: 'Z' });
    } else {
      await bpy.ops.import_scene.gltf({ filepath: ${JSON.stringify(rawPath)} });
    }
    const meshes = Array.from(D.objects).filter(o => o.type === 'MESH');
    if (meshes.length > 1) {
      bpy.ops.object.select_all({ action: 'DESELECT' });
      for (const m of meshes) m.select_set(true);
      C.view_layer.objects.active = meshes[0];
      await bpy.ops.object.join();
    }
    const obj = Array.from(D.objects).find(o => o.type === 'MESH');
    obj.name = ${JSON.stringify(name)};
    bpy.ops.object.select_all({ action: 'DESELECT' });
    obj.select_set(true);
    C.view_layer.objects.active = obj;
    await bpy.ops.object.transform_apply({ location: true, rotation: true, scale: true });

    let bb = obj.bound_box;
    let minX=1e9, maxX=-1e9, minY=1e9, maxY=-1e9, minZ=1e9, maxZ=-1e9;
    const recalcBB = () => {
      bb = obj.bound_box;
      minX=1e9; maxX=-1e9; minY=1e9; maxY=-1e9; minZ=1e9; maxZ=-1e9;
      for (const p of bb) {
        if (p[0]<minX) minX=p[0]; if (p[0]>maxX) maxX=p[0];
        if (p[1]<minY) minY=p[1]; if (p[1]>maxY) maxY=p[1];
        if (p[2]<minZ) minZ=p[2]; if (p[2]>maxZ) maxZ=p[2];
      }
    };
    recalcBB();

    if (${JSON.stringify(explicitRotZ)} !== null) {
      obj.rotation_euler = [0, 0, ${JSON.stringify(explicitRotZ || 0)}];
      await bpy.ops.object.transform_apply({ rotation: true });
      recalcBB();
    } else if ((maxY - minY) > (maxX - minX) * 1.35) {
      obj.rotation_euler = [0, 0, Math.PI * 0.5];
      await bpy.ops.object.transform_apply({ rotation: true });
      recalcBB();
    }

    const s = ${targetHeight} / Math.max(0.001, maxZ - minZ);
    obj.location = [-((minX + maxX) * 0.5) * s, -((minY + maxY) * 0.5) * s, -minZ * s];
    obj.scale = [s, s, s];
    await bpy.ops.object.transform_apply({ location: true, scale: true });
    recalcBB();

    // ALWAYS weld coincident 3D vertices before DECIMATE! In Blender BMesh, UVs live on per-face BMLoops
    // (not BMVerts), so merge_by_distance preserves crisp split UV island seams while preventing DECIMATE
    // from tearing disconnected UV chart borders open into physical see-through holes!
    await ba.mesh.bmesh_ops({ object: obj.name, ops: [{ op: 'merge_by_distance', distance: 0.0004 }] });
    if (${JSON.stringify(isObj)}) {
      // Organic Laplacian surface smoothing removes grid steps while preserving horns, claws, spikes & wing arches!
      const sm = obj.modifiers.new('SmoothSculpt', 'SMOOTH');
      sm.factor = 0.52;
      sm.iterations = 10;
      await bpy.ops.object.modifier_apply({ modifier: 'SmoothSculpt' });
      // Re-ground Z=0 after smoothing
      recalcBB();
      obj.location = [0, 0, -minZ];
      await bpy.ops.object.transform_apply({ location: true });
      recalcBB();
    }
    const curTris = obj.data.polygons.length;
    if (curTris > ${targetTris}) {
      const mod = obj.modifiers.new('Dec', 'DECIMATE');
      mod.decimate_type = 'COLLAPSE';
      mod.ratio = Math.max(0.004, Math.min(1.0, ${targetTris} / curTris));
      await bpy.ops.object.modifier_apply({ modifier: 'Dec' });
    }
    // Seal any small open boundary pinholes left by single-view AI sculpts or decimation
    try {
      await ba.mesh.bmesh_ops({ object: obj.name, ops: [{ op: 'holes_fill', sides: 24 }] });
    } catch {}

    // Solid architectural/prop block guard: if single-view AI 3D left an open blind-axis tunnel through a solid pedestal/altar,
    // seal the interior volume with an inset watertight masonry core block so background floors never show through!
    if (${JSON.stringify(solidCoreFlag)}) {
      recalcBB();
      const coreSx = Math.max(0.08, (maxX - minX) * 0.72);
      const coreSy = Math.max(0.08, (maxY - minY) * 0.78);
      const coreSz = Math.max(0.08, (maxZ - minZ) * 0.74);
      const coreCx = (minX + maxX) * 0.5;
      const coreCy = (minY + maxY) * 0.5;
      const coreCz = minZ + coreSz * 0.5 + 0.012;
      await bpy.ops.mesh.primitive_cube_add({ size: 1.0, location: [coreCx, coreCy, coreCz] });
      const coreObj = C.active_object;
      coreObj.scale = [coreSx, coreSy, coreSz];
      await bpy.ops.object.transform_apply({ location: false, rotation: true, scale: true });
      if (coreObj.data.uv_layers.length > 0) {
        const cuv = coreObj.data.uv_layers.active.data;
        for (let li = 0; li < cuv.length; li++) {
          const p = cuv[li].uv;
          cuv[li].uv = [0.12 + (p[0] % 1) * 0.14, 0.08 + (p[1] % 1) * 0.10];
        }
      }
      bpy.ops.object.select_all({ action: 'DESELECT' });
      obj.select_set(true);
      coreObj.select_set(true);
      C.view_layer.objects.active = obj;
      await bpy.ops.object.join();
    }
    for (const p of obj.data.polygons) p.use_smooth = true;

    if (${JSON.stringify(resolvedUvMode)} === 'character') {
      const mesh = obj.data;
      while (mesh.uv_layers.length) mesh.uv_layers.remove(mesh.uv_layers[0]);
      mesh.uv_layers.new({ name: 'UVMap' });
      const uv = mesh.uv_layers.get('UVMap').data;
      let x0=1e9, x1=-1e9, y0=1e9, y1=-1e9, z0=1e9, z1=-1e9;
      for (const v of mesh.vertices) {
        if (v.co[0]<x0) x0=v.co[0]; if (v.co[0]>x1) x1=v.co[0];
        if (v.co[1]<y0) y0=v.co[1]; if (v.co[1]>y1) y1=v.co[1];
        if (v.co[2]<z0) z0=v.co[2]; if (v.co[2]>z1) z1=v.co[2];
      }
      const spanX = Math.max(0.001, x1 - x0);
      const spanY = Math.max(0.001, y1 - y0);
      const spanZ = Math.max(0.001, z1 - z0);

      // 32 height-bin X-cluster map for 360° cylindrical anti-smear side-wrap on limbs & torso
      const NBINS = 32;
      const sliceClusters = Array.from({ length: NBINS }, () => []);
      for (let b = 0; b < NBINS; b++) {
        const zLo = z0 + (b / NBINS) * spanZ;
        const zHi = z0 + ((b + 1) / NBINS) * spanZ;
        const xs = [];
        for (const v of mesh.vertices) if (v.co[2] >= zLo && v.co[2] <= zHi) xs.push(v.co[0]);
        xs.sort((a, c) => a - c);
        if (!xs.length) continue;
        let start = 0;
        for (let i = 1; i <= xs.length; i++) {
          if (i === xs.length || xs[i] - xs[i - 1] > spanX * 0.045) {
            const cMin = xs[start], cMax = xs[i - 1];
            sliceClusters[b].push({ cx: 0.5 * (cMin + cMax), rx: Math.max(spanX * 0.035, 0.5 * (cMax - cMin)) });
            start = i;
          }
        }
      }

      const [u0, u1, yTop, yBot] = ${JSON.stringify(uvBbox)};
      const vTop = 1.0 - yTop;
      const vBot = 1.0 - yBot;
      const torsoBackMinZ = z0 + spanZ * 0.24;
      const torsoBackMaxZ = z0 + spanZ * 0.88;
      const centralHalfX = Math.min(spanX * 0.26, ${targetHeight} * 0.21);

      for (const poly of mesh.polygons) {
        const nx = poly.normal[0];
        const ny = poly.normal[1];
        const sideWeight = Math.min(1.0, Math.max(0.0, (Math.abs(nx) - 0.32) / 0.58));
        for (const li of poly.loop_indices) {
          const co = mesh.vertices[mesh.loops[li].vertex_index].co;
          if (ny > 0.14 && co[1] > 0.02 && co[2] > torsoBackMinZ && co[2] < torsoBackMaxZ && Math.abs(co[0]) < centralHalfX) {
            const bx = (co[0] / (centralHalfX * 2.0)) + 0.5;
            const bz = Math.min(1.0, (co[2] - torsoBackMinZ) / Math.max(0.1, torsoBackMaxZ - torsoBackMinZ));
            uv[li].uv = [0.45 + bx * 0.10, 0.39 + bz * 0.09];
          } else {
            const b = Math.max(0, Math.min(NBINS - 1, Math.floor(((co[2] - z0) / spanZ) * NBINS)));
            const clusters = sliceClusters[b];
            let xEff = co[0];
            if (clusters.length > 0) {
              let best = clusters[0], bestDist = 1e9;
              for (const cl of clusters) { const d = Math.abs(co[0] - cl.cx); if (d < bestDist) { bestDist = d; best = cl; } }
              const relX = Math.max(-1, Math.min(1, (co[0] - best.cx) / best.rx));
              const depthPhase = co[1] / (spanY * 0.5);
              const wrappedRelX = relX * (1.0 - 0.16 * sideWeight) - Math.sign(relX || 1) * Math.abs(depthPhase) * 0.22 * sideWeight;
              const clampedRelX = Math.max(-0.88, Math.min(0.88, wrappedRelX));
              xEff = best.cx + (relX * (1.0 - sideWeight) + clampedRelX * sideWeight) * best.rx;
            }
            const tx = Math.max(0.02, Math.min(0.98, (xEff - x0) / spanX));
            const tz = Math.max(0.02, Math.min(0.98, (co[2] - z0) / spanZ));
            uv[li].uv = [u0 + tx * (u1 - u0), vBot + tz * (vTop - vBot)];
          }
        }
      }
    }

    // Bind slim external material name (e.g. tex_gore_stalker) WITHOUT packing heavy PNG bytes inside the GLB
    // (Artery WebGL2 binds external <name>_uv.jpg + <name>_uv_n.jpg by material name, keeping GLBs <220 KB!)
    const m = D.materials.new(${JSON.stringify(matName)});
    m.use_nodes = true;
    const tree = m.node_tree;
    const bsdf = tree.nodes.get('Principled BSDF');
    let texNode = null;
    if (${JSON.stringify(absTex)}) {
      texNode = tree.nodes.new('ShaderNodeTexImage');
      texNode.image = D.images.load(${JSON.stringify(absTex)}, { check_existing: true });
      tree.links.new(texNode.outputs.get('Color'), bsdf.inputs.get('Base Color'));
    }
    obj.data.materials.clear();
    obj.data.materials.append(m);

    // Optional 3/4 RTS (-Y/+X looking toward center) QA render BEFORE stripping texture link so we verify 3D depth & UVs!
    if (${JSON.stringify(absPreview)}) {
      const h = ${targetHeight};
      const sunData = D.lights.new('QASun', 'SUN');
      sunData.energy = 4.5;
      const sunObj = D.objects.new('QASun', sunData);
      C.scene.collection.objects.link(sunObj);
      sunObj.rotation_euler = [0.85, 0.25, -0.45];

      await ba.render.frame({
        path: ${JSON.stringify(absPreview)},
        preset: 'eevee_fast',
        attach: 'none',
        width: 512,
        height: 512,
        view: {
          lens: 45,
          location: [h * 0.98, -h * 1.90, h * 0.78],
          target: [0, 0, h * 0.50],
        },
      });
      D.objects.remove(sunObj, { do_unlink: true });
    }

    // Unlink image node prior to GLB export so external WebGL2 texture loader handles _uv.jpg + _uv_n.jpg cleanly!
    if (texNode) {
      tree.nodes.remove(texNode);
    }

    const exp = await ba.export.glb({ path: ${JSON.stringify(finalPath)}, objects: [obj.name] });
    return { ...exp, bbox: [minX, maxX, minY, maxY, minZ, maxZ] };
  `;

  try {
    const out = execFileSync('ba', [
      '--session', session, 'script.run',
      '--json', JSON.stringify({ code: script, root: outDir }),
    ], { encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 });
    const parsed = JSON.parse(out);
    if (parsed.ok === false || parsed.error) throw new Error(JSON.stringify(parsed.error || parsed));
    const exp = parsed.result;
    fs.chmodSync(finalPath, 0o644);
    console.log(`[3/3] Exported PS2 GLB: ${finalPath} (${exp.triangles} tris, ${(exp.bytes / 1024).toFixed(1)} KB, degen=${exp.degenerate_tris}, bbox=${exp.bbox.map((v) => v.toFixed(2)).join(',')})`);
    return finalPath;
  } finally {
    try { execFileSync('ba', ['daemon', 'stop', session], { stdio: 'ignore' }); } catch {}
  }
}

async function main() {
  let rawPath = rawGlbIn ? path.resolve(rawGlbIn) : null;
  const repToken = process.env.REPLICATE_API_TOKEN || '';

  if (!rawPath) {
    if (!imagePath) throw new Error('Pass --image <ref.png> or --raw-glb <in.glb>');
    if (provider === 'sculpt') {
      rawPath = generateViaLocalSculpt(imagePath);
    } else if (provider === 'trellis' || (provider === 'auto' && repToken)) {
      try {
        rawPath = await generateViaTrellis(imagePath, repToken);
      } catch (err) {
        console.warn(`[warn] Trellis unavailable (${err.message}); falling back to local artery-sculpt-3d...`);
        rawPath = generateViaLocalSculpt(imagePath);
      }
    } else if (provider === 'replicate-hunyuan') {
      rawPath = await generateViaReplicateHunyuan(imagePath, repToken);
    } else {
      try {
        rawPath = generateViaHunyuanFree(imagePath);
      } catch (err) {
        console.warn(`[warn] ZeroGPU unavailable (${err.message}); falling back to local artery-sculpt-3d...`);
        rawPath = generateViaLocalSculpt(imagePath);
      }
    }
  }

  let activeTex = texImgPath;
  const embedded = inspectAndExtractEmbeddedGlbTex(rawPath, extractTexDir);
  if (embedded.hasUvTex && embedded.uvTexPath) {
    activeTex = embedded.uvTexPath;
  }
  const resolvedUvMode = uvMode === 'auto'
    ? (embedded.hasUvTex ? 'keep' : 'character')
    : uvMode;

  const finalPath = optimizeWithBaku(rawPath, resolvedUvMode, activeTex);
  console.log(`[4/4] Running Artery topological fin-peel, spike relaxation & smooth normal polish on ${finalPath}...`);
  const exportedMesh = parseGlbMesh(finalPath);
  const isVehicle = /tank|apc|truck|mech/i.test(name);
  const polished = cleanAndDespikeMesh(exportedMesh, {
    spikePasses: isVehicle ? 3 : 4,
    creaseDeg: isVehicle ? 78 : 180,
    minCompTris: 30,
  });
  writeCleanGlb(finalPath, name, matOverride || ('tex_' + name), polished.corners, polished.tris);
  const auditTris = extractGlbTriangles(finalPath);
  const holeReport = scanSeeThroughHoles(auditTris, {
    solidCore: solidCoreFlag,
    maxYFrac: solidCoreFlag ? 0.78 : 1.0,
    maxEnclosedHoleRatio: solidCoreFlag ? 0.015 : 0.08,
    minCoreFill: 0.95,
  });
  console.log(
    `[4/4] Wrote ${polished.tris.length} clean manifold PS2 triangles (${polished.corners.length} welded smooth corners) | ` +
    `opacity XY=${((1 - holeReport.views.front_XY.enclosedHoleRatio) * 100).toFixed(1)}% ZY=${((1 - holeReport.views.side_ZY.enclosedHoleRatio) * 100).toFixed(1)}%.`,
  );
  if (!holeReport.ok) {
    throw new Error(`See-through mesh defect on ${finalPath}: ${holeReport.defects.join('; ')}`);
  }
}

main().catch((err) => {
  console.error('Pipeline failed:', err.message);
  process.exit(1);
});
