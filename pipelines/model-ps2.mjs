#!/usr/bin/env node
/**
 * ai3d-to-ps2.mjs — Automated Image -> High-Res AI 3D -> Baku Blender 5.3 Optimize -> PS2 Game-Ready GLB Pipeline
 *
 * Supports both $0 open-source ZeroGPU and paid API providers:
 *   1. --provider hunyuan-free ($0 default):
 *        - Calls `tencent/Hunyuan3D-2.1` `/shape_generation` via `uv run --with gradio_client` (~16s per sculpt, 190k-337k tris)
 *        - Welds marching-cubes chunk seams via `ba.mesh.bmesh_ops` (`merge_by_distance: 0.0005`)
 *        - Decimates to crisp PS2 triangle budgets (2,500–4,200 tris, 0 degenerate tris)
 *        - Applies calibrated front-silhouette Pixel-Match UVs (`--uv-mode character|box`) and rotates `-Y` -> `+X`
 *   2. --provider hunyuan | trellis | rodin ($REPLICATE_API_TOKEN when funded)
 *
 * Usage:
 *   node pipelines/model-ps2.mjs --image refs/marine.png --tex-img studio/assets/tex/marine_uv.jpg \
 *     --name marine --provider hunyuan-free --tris 3400 --height 1.95 --uv-mode character
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const args = process.argv.slice(2);
const flag = (k, def = null) => {
  const i = args.indexOf(`--${k}`);
  return i >= 0 && i + 1 < args.length ? args[i + 1] : def;
};

const imagePath = flag('image');
const rawGlbIn = flag('raw-glb');
const texImgPath = flag('tex-img');
const name = flag('name', 'asset');
const provider = flag('provider', 'hunyuan-free');
const targetTris = Number(flag('tris', '3400'));
const targetHeight = Number(flag('height', '2.0'));
const uvMode = flag('uv-mode', 'character'); // 'character' | 'box' | 'keep'
const rotYawDeg = Number(flag('yaw', '90'));
const assetsRoot = path.resolve(import.meta.dirname, '../studio/assets');
const outDir = path.resolve(flag('out', path.join(assetsRoot, 'models')));
const rawDir = path.resolve(flag('raw-dir', path.join(assetsRoot, 'raw_glb')));

fs.mkdirSync(outDir, { recursive: true });
fs.mkdirSync(rawDir, { recursive: true });

function generateViaHunyuanFree(imgFile) {
  const rawPath = path.join(rawDir, `${name}_hy21_shape.glb`);
  console.log(`[1/3] Generating high-res 3D sculpt via tencent/Hunyuan3D-2.1 ($0 ZeroGPU) -> ${rawPath}`);
  const py = `
import shutil
from gradio_client import Client, handle_file
c = Client("tencent/Hunyuan3D-2.1")
res = c.predict(
    image=handle_file(${JSON.stringify(path.resolve(imgFile))}),
    mv_image_front=None, mv_image_back=None, mv_image_left=None, mv_image_right=None,
    steps=30, guidance_scale=5.0, seed=1234, octree_resolution=256,
    check_box_rembg=False, num_chunks=8000, randomize_seed=False,
    api_name="/shape_generation",
)
src = res[0]["value"] if isinstance(res[0], dict) and "value" in res[0] else (res[0] if isinstance(res[0], str) else res[0]["path"])
shutil.copyfile(src, ${JSON.stringify(rawPath)})
print("SAVED", ${JSON.stringify(rawPath)})
`;
  execFileSync('uv', ['run', '--with', 'gradio_client', 'python3', '-c', py], { stdio: 'inherit' });
  return rawPath;
}

function imageToDataUri(file) {
  const ext = path.extname(file).toLowerCase();
  const mime = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
  return `data:${mime};base64,${fs.readFileSync(file).toString('base64')}`;
}

async function generateViaReplicate(imgFile, prov) {
  const token = process.env.REPLICATE_API_TOKEN;
  if (!token) throw new Error('REPLICATE_API_TOKEN not set');
  const dataUri = imageToDataUri(imgFile);
  let endpoint = 'https://api.replicate.com/v1/models/tencent/hunyuan-3d-3.1/predictions';
  let body = { input: { image: dataUri, enable_pbr: true, face_count: 45000, generate_type: 'Normal' } };
  if (prov === 'trellis') {
    const info = await fetch('https://api.replicate.com/v1/models/firtoz/trellis', {
      headers: { Authorization: `Bearer ${token}` },
    }).then((r) => r.json());
    endpoint = 'https://api.replicate.com/v1/predictions';
    body = {
      version: info.latest_version.id,
      input: { images: [dataUri], texture_size: 1024, mesh_simplify: 0.90, generate_color: true, generate_model: true },
    };
  }
  const createRes = await fetch(endpoint, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Prefer: 'wait=60' },
    body: JSON.stringify(body),
  });
  let pred = await createRes.json();
  if (!createRes.ok) throw new Error(`Replicate error ${createRes.status}: ${JSON.stringify(pred)}`);
  while (['starting', 'processing', 'queued'].includes(pred.status)) {
    await new Promise((r) => setTimeout(r, 4000));
    pred = await fetch(pred.urls.get, { headers: { Authorization: `Bearer ${token}` } }).then((r) => r.json());
  }
  if (pred.status !== 'succeeded') throw new Error(`Replicate failed: ${pred.error}`);
  const out = pred.output;
  const glbUrl = typeof out === 'string' ? out : (out.model_file || out.glb || out.model || Object.values(out).find((v) => typeof v === 'string' && v.includes('.glb')));
  const rawPath = path.join(rawDir, `${name}_raw.glb`);
  const dl = await fetch(glbUrl);
  fs.writeFileSync(rawPath, Buffer.from(await dl.arrayBuffer()));
  return rawPath;
}

function optimizeWithBaku(rawPath) {
  const finalPath = path.join(outDir, `${name}.glb`);
  const session = `ps2opt-${name}-${Date.now().toString(36)}`;
  const absTex = texImgPath ? path.resolve(texImgPath) : null;
  console.log(`[2/3] Welding + Decimating in Baku (Blender 5.3) -> ${targetTris} PS2 tris...`);

  const script = `
    for (const o of Array.from(D.objects)) D.objects.remove(o, { do_unlink: true });
    await bpy.ops.import_scene.gltf({ filepath: ${JSON.stringify(rawPath)} });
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

    const bb = obj.bound_box;
    let minX=1e9, maxX=-1e9, minY=1e9, maxY=-1e9, minZ=1e9, maxZ=-1e9;
    for (const p of bb) {
      if (p[0]<minX) minX=p[0]; if (p[0]>maxX) maxX=p[0];
      if (p[1]<minY) minY=p[1]; if (p[1]>maxY) maxY=p[1];
      if (p[2]<minZ) minZ=p[2]; if (p[2]>maxZ) maxZ=p[2];
    }
    const s = ${targetHeight} / Math.max(0.001, maxZ - minZ);
    obj.location = [-((minX + maxX) * 0.5) * s, -((minY + maxY) * 0.5) * s, -minZ * s];
    obj.scale = [s, s, s];
    await bpy.ops.object.transform_apply({ location: true, scale: true });

    // Weld marching-cubes chunk seams first so decimation reaches PS2 polycounts cleanly!
    await ba.mesh.bmesh_ops({ object: obj.name, ops: [{ op: 'merge_by_distance', distance: 0.0005 }] });
    const curTris = obj.data.polygons.length;
    if (curTris > ${targetTris}) {
      const mod = obj.modifiers.new('Dec', 'DECIMATE');
      mod.decimate_type = 'COLLAPSE';
      mod.ratio = Math.max(0.004, Math.min(1.0, ${targetTris} / curTris));
      await bpy.ops.object.modifier_apply({ modifier: 'Dec' });
    }
    for (const p of obj.data.polygons) p.use_smooth = true;

    if (${JSON.stringify(uvMode)} === 'character') {
      const mesh = obj.data;
      while (mesh.uv_layers.length) mesh.uv_layers.remove(mesh.uv_layers[0]);
      mesh.uv_layers.new({ name: 'UVMap' });
      const uv = mesh.uv_layers.get('UVMap').data;
      let x0=1e9, x1=-1e9, z0=1e9, z1=-1e9;
      for (const v of mesh.vertices) {
        if (v.co[0]<x0) x0=v.co[0]; if (v.co[0]>x1) x1=v.co[0];
        if (v.co[2]<z0) z0=v.co[2]; if (v.co[2]>z1) z1=v.co[2];
      }
      for (const poly of mesh.polygons) {
        for (const li of poly.loop_indices) {
          const co = mesh.vertices[mesh.loops[li].vertex_index].co;
          const tx = Math.max(0.02, Math.min(0.98, (co[0]-x0)/Math.max(0.001,x1-x0)));
          const tz = Math.max(0.02, Math.min(0.98, (co[2]-z0)/Math.max(0.001,z1-z0)));
          uv[li].uv = [0.10 + tx * 0.80, 0.05 + tz * 0.90];
        }
      }
    }

    if (${rotYawDeg} !== 0) {
      obj.rotation_euler = [0, 0, ${rotYawDeg} * Math.PI / 180];
      await bpy.ops.object.transform_apply({ rotation: true });
    }

    if (${JSON.stringify(absTex)}) {
      const m = D.materials.new('tex_' + ${JSON.stringify(name)});
      m.use_nodes = true;
      const tree = m.node_tree;
      const bsdf = tree.nodes.get('Principled BSDF');
      const texNode = tree.nodes.new('ShaderNodeTexImage');
      texNode.image = D.images.load(${JSON.stringify(absTex)}, { check_existing: true });
      tree.links.new(texNode.outputs.get('Color'), bsdf.inputs.get('Base Color'));
      obj.data.materials.clear();
      obj.data.materials.append(m);
    }

    return await ba.export.glb({ path: ${JSON.stringify(finalPath)}, objects: [obj.name] });
  `;

  try {
    const out = execFileSync('ba', [
      '--session', session, 'script.run',
      '--json', JSON.stringify({ code: script, root: assetsRoot }),
    ], { encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 });
    const parsed = JSON.parse(out);
    if (!parsed.ok) throw new Error(JSON.stringify(parsed.error));
    const exp = parsed.result;
    fs.chmodSync(finalPath, 0o644);
    console.log(`[3/3] Exported PS2 GLB: ${finalPath} (${exp.triangles} tris, ${(exp.bytes / 1024).toFixed(1)} KB, degen=${exp.degenerate_tris})`);
    return finalPath;
  } finally {
    try { execFileSync('ba', ['daemon', 'stop', session], { stdio: 'ignore' }); } catch {}
  }
}

async function main() {
  let rawPath = rawGlbIn ? path.resolve(rawGlbIn) : null;
  if (!rawPath) {
    if (!imagePath) throw new Error('Pass --image <ref.png> or --raw-glb <in.glb>');
    rawPath = provider === 'hunyuan-free'
      ? generateViaHunyuanFree(imagePath)
      : await generateViaReplicate(imagePath, provider);
  }
  optimizeWithBaku(rawPath);
}

main().catch((err) => {
  console.error('Pipeline failed:', err.message);
  process.exit(1);
});
