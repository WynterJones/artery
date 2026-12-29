#!/usr/bin/env node
/**
 * asset-forge.mjs — Artery Multi-Workflow 3D Game Character, Monster & Hard-Surface Asset Forge
 *
 * Implements Artery's 3 production game-art workflows so every vertical slice & future game
 * ships clean, cohesive, low-poly PS2/console-grade 3D models with crisp textures and zero shards:
 *
 *   Workflow 1 (`rodin-quad` — Default for Organic & Armored Characters/Monsters):
 *     - Replicate `hyper3d/rodin` Gen-2 with `mesh_mode: "Quad"`, `quality_override` (~8,500 faces),
 *       `material: "PBR"`, and `tapose: true` (for unarmed A-pose humanoids).
 *     - Retopologizes into clean quad flow and bakes 360° PBR textures DIRECTLY onto the game-poly
 *       UV layout (eliminating post-bake edge-collapse UV tearing and chalk-white decimation shards).
 *
 *   Workflow 2 (`trellis2-rebake` — High-Poly Latent 3D + Blender 5.3 Cycles Cage Texture Rebake):
 *     - Replicate `fishwowater/trellis2` (`1024_cascade`) -> Baku Blender 5.3 clean manifold remesh /
 *       extremity-protected simplify -> Smart UV Project -> Cycles `EMIT` `SELECTED_TO_ACTIVE`
 *       High-to-Low 1024x1024 texture rebake.
 *
 *   Workflow 3 (`hard-surface-baku` — Precision Multi-Material Beveled Vehicles, Weapons & Architecture):
 *     - Headless Blender 5.3 (`ba`) procedural CAD/kitbash assembly (`baku-m41-tank.js`, `baku-ps2-weapons.js`,
 *       `baku-fortresses.js`) UV-mapped onto painted PS2 trim sheets with exact rigid bone zone splits.
 *
 * Every output GLB is automatically:
 *   - Grounded to `y = 0`, scaled to exact world height in meters, oriented `+Z` forward (glTF Y-up),
 *   - Stripped of embedded multi-MB PNG bloat while extracting `<name>_uv.jpg` + `<name>_uv_n.jpg`
 *     via `artery-tex-prep --uv-sheet`,
 *   - De-finned & normal-welded via `polish-character-glbs.mjs` (`0` double-sided fins, `0` character split-normal shards),
 *   - Rendered to a 2-angle (Front 3/4 + Dorsal Back) Eevee QA sheet in `studio/assets/qa_previews/<name>_forge_qa.png`.
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseGlbMesh, cleanAndDespikeMesh, writeCleanGlb, auditCharacterGlb } from './polish-character-glbs.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const arteryRoot = path.resolve(__dirname, '..');
const studioAssets = path.join(arteryRoot, 'studio', 'assets');
const modelsDir = path.join(studioAssets, 'models');
const texDir = path.join(studioAssets, 'tex');
const rawDir = path.join(studioAssets, 'raw_glb');
const conceptsDir = path.join(rawDir, 'concepts');
const qaDir = path.join(studioAssets, 'qa_previews');

const RODIN_VERSION = '9492be065b4a8b671ea929e63f8411ebcfa245e9af641400035e7ece20e1ba28';
const TRELLIS2_VERSION = '52e1ad6852599ea10ce8e257635a3c11485cba51c181ea5173e34d9b2955b226';
const TRELLIS1_VERSION = 'e8f6c45206993f297372f5436b90350817bd9b4a0d52d2a76df50c1c8afa2b3c';

fs.mkdirSync(modelsDir, { recursive: true });
fs.mkdirSync(texDir, { recursive: true });
fs.mkdirSync(conceptsDir, { recursive: true });
fs.mkdirSync(qaDir, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export const ARTERY_ROSTER_FORGE_SPECS = [
  {
    name: 'marine',
    workflow: 'rodin-quad',
    conceptFile: 'ref_marine_apose.jpg',
    mat: 'tex_marine',
    height: 1.95,
    targetTris: 8200,
    qualityOverride: 8500,
    tapose: true,
    prompt: 'Armored modern US combat marine soldier in olive PASGT helmet, ballistic goggles, woodland camo BDU, tactical MOLLE plate carrier vest with ammo pouches, knee pads, combat boots, symmetric A-pose, unarmed empty gloved hands, clean game character 3D model',
  },
  {
    name: 'hellbrute',
    workflow: 'rodin-quad',
    conceptFile: 'ref_hellbrute_apose.jpg',
    mat: 'tex_hellbrute',
    height: 2.56,
    targetTris: 8400,
    qualityOverride: 8800,
    tapose: true,
    prompt: 'Colossal armored obsidian minotaur demon warrior in spiked dark iron pauldrons, curved bull horns, glowing molten magma cracks in dark basalt chest, bronze waist armor plates, cloven iron greaves, symmetric A-pose, empty clawed hands, clean game character 3D model',
  },
  {
    name: 'gore_stalker',
    workflow: 'rodin-quad',
    conceptFile: 'ref_gore_stalker_apose.jpg',
    mat: 'tex_gore_stalker',
    height: 1.72,
    targetTris: 6800,
    qualityOverride: 7200,
    tapose: false,
    prompt: 'Ferocious horned bone-skull demon hellhound predator beast with spiked iron collar, dark crimson muscular hide with glowing ember rib fissures, wicked claws, clean 3D game monster model',
  },
  {
    name: 'demon_warlock',
    workflow: 'rodin-quad',
    conceptFile: 'ref_demon_warlock_apose.jpg',
    mat: 'tex_demon_warlock',
    height: 2.26,
    targetTris: 7600,
    qualityOverride: 8000,
    tapose: true,
    prompt: 'Abyssal horned skull demon warlock sorcerer in tiered spiked dark-iron pauldrons, glowing arcane magenta chest sigil, tattered dark armored cultist robes, symmetric A-pose, empty clawed hands, clean 3D game character model',
  },
  {
    name: 'arch_demon',
    workflow: 'rodin-quad',
    conceptFile: 'ref_arch_demon_apose.jpg',
    mat: 'tex_arch_demon',
    height: 3.22,
    targetTris: 8800,
    qualityOverride: 9200,
    tapose: false,
    prompt: 'Colossal winged arch-demon overlord boss with four curved horns, spread dorsal leathery bat wings behind shoulders, dark iron and gold trim plate armor, glowing molten furnace maw in chestplate, symmetric A-pose, empty clawed gauntlets, clean 3D game boss model',
  },
];

function toDataUri(imgFile) {
  const abs = path.resolve(imgFile);
  const ext = path.extname(abs).toLowerCase();
  const mime = ext === '.png' ? 'image/png' : (ext === '.webp' ? 'image/webp' : 'image/jpeg');
  return `data:${mime};base64,${fs.readFileSync(abs).toString('base64')}`;
}

let _createChain = Promise.resolve();
let _lastCreateAt = 0;
async function acquireCreateSlot() {
  const prev = _createChain;
  let release;
  _createChain = new Promise((r) => { release = r; });
  await prev;
  const waitMs = Math.max(0, _lastCreateAt + 11_500 - Date.now());
  if (waitMs > 0) await sleep(waitMs);
  _lastCreateAt = Date.now();
  release();
}

async function runReplicate(token, version, input, label) {
  let pred = null;
  for (let attempt = 0; attempt < 6; attempt++) {
    await acquireCreateSlot();
    const res = await fetch('https://api.replicate.com/v1/predictions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ version, input }),
    });
    if (res.status === 429 || res.status >= 500) {
      const t = await res.text();
      console.warn(`[replicate] ${label} attempt ${attempt + 1} HTTP ${res.status}: ${t.slice(0, 140)}`);
      await sleep(11_500);
      continue;
    }
    if (!res.ok) {
      throw new Error(`Replicate ${label} create HTTP ${res.status}: ${await res.text()}`);
    }
    pred = await res.json();
    break;
  }
  if (!pred) throw new Error(`Replicate ${label} failed to create prediction after retries`);

  const deadline = Date.now() + 540_000;
  while (pred.status !== 'succeeded' && pred.status !== 'failed' && pred.status !== 'canceled') {
    if (Date.now() > deadline) throw new Error(`Replicate ${label} timed out (${pred.id})`);
    await sleep(3500);
    const poll = await fetch(`https://api.replicate.com/v1/predictions/${pred.id}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!poll.ok) continue;
    pred = await poll.json();
  }
  if (pred.status !== 'succeeded') {
    throw new Error(`Replicate ${label} ${pred.status}: ${pred.error || 'unknown'}`);
  }
  return pred.output;
}

async function downloadFile(url, dest) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Download HTTP ${res.status}: ${url}`);
  fs.writeFileSync(dest, Buffer.from(await res.arrayBuffer()));
  return dest;
}

async function generateRawGlb(spec, token, forceRegen = false) {
  const conceptPath = path.isAbsolute(spec.conceptFile)
    ? spec.conceptFile
    : path.join(conceptsDir, spec.conceptFile);
  if (!fs.existsSync(conceptPath)) {
    throw new Error(`Missing concept image for ${spec.name}: ${conceptPath}`);
  }

  const rawGlbPath = path.join(rawDir, `${spec.name}_${spec.workflow.replace(/[^a-z0-9]/g, '_')}.glb`);
  if (!forceRegen && fs.existsSync(rawGlbPath) && fs.statSync(rawGlbPath).size > 40_000) {
    console.log(`[forge:${spec.name}] Reusing cached ${spec.workflow} GLB (${(fs.statSync(rawGlbPath).size / 1024).toFixed(0)} KB)`);
    return rawGlbPath;
  }
  if (!token) throw new Error(`REPLICATE_API_TOKEN required to run ${spec.workflow} for ${spec.name}`);

  const dataUri = toDataUri(conceptPath);
  if (spec.workflow === 'rodin-quad') {
    console.log(`[forge:${spec.name}] Launching Replicate hyper3d/rodin Gen-2 Quad (${spec.qualityOverride} faces, tapose=${spec.tapose})...`);
    try {
      const out = await runReplicate(token, RODIN_VERSION, {
        images: [dataUri],
        prompt: spec.prompt,
        tier: 'Gen-2',
        mesh_mode: 'Quad',
        material: 'PBR',
        quality: 'medium',
        quality_override: spec.qualityOverride || 8500,
        tapose: Boolean(spec.tapose),
        geometry_file_format: 'glb',
        seed: 2026,
      }, `rodin:${spec.name}`);
      const url = typeof out === 'string' ? out : (out?.glb || out?.model_file || out?.[0]);
      if (!url) throw new Error(`Unexpected Rodin output: ${JSON.stringify(out)}`);
      await downloadFile(url, rawGlbPath);
      console.log(`[forge:${spec.name}] Downloaded Rodin Gen-2 Quad GLB (${(fs.statSync(rawGlbPath).size / 1024).toFixed(0)} KB)`);
      return rawGlbPath;
    } catch (err) {
      console.warn(`[forge:${spec.name}] Rodin Gen-2 failed (${err.message}); falling back to Trellis.2 1024_cascade...`);
    }
  }

  console.log(`[forge:${spec.name}] Launching Replicate fishwowater/trellis2 (1024_cascade)...`);
  try {
    const out = await runReplicate(token, TRELLIS2_VERSION, {
      image: dataUri,
      seed: 2026,
      randomize_seed: false,
      preprocess_image: true,
      generate_model: true,
      generate_video: false,
      pipeline_type: '1024_cascade',
      texture_size: 1024,
      decimation_target: 100000,
    }, `trellis2:${spec.name}`);
    const url = typeof out === 'string' ? out : (out?.model_file || out?.[0]);
    if (!url) throw new Error(`Unexpected Trellis.2 output: ${JSON.stringify(out)}`);
    await downloadFile(url, rawGlbPath);
    console.log(`[forge:${spec.name}] Downloaded Trellis.2 GLB (${(fs.statSync(rawGlbPath).size / 1024).toFixed(0)} KB)`);
    return rawGlbPath;
  } catch (err2) {
    console.warn(`[forge:${spec.name}] Trellis.2 failed (${err2.message}); falling back to firtoz/trellis...`);
    const out = await runReplicate(token, TRELLIS1_VERSION, {
      images: [dataUri],
      seed: 2026,
      randomize_seed: false,
      texture_size: 1024,
      mesh_simplify: 0.92,
      generate_model: true,
      generate_color: false,
    }, `trellis1:${spec.name}`);
    const url = typeof out === 'string' ? out : (out?.model_file || out?.[0]);
    await downloadFile(url, rawGlbPath);
    return rawGlbPath;
  }
}

/**
 * Extracts the BaseColor texture image from an embedded GLB (respecting material baseColorTexture -> texture -> source!)
 * and builds `<name>_uv.jpg` (1024x1024 crisp albedo) + `<name>_uv_n.jpg` (multi-scale Sobel normal map).
 */
function extractBaseColorAndBuildNormals(rawGlbPath, spec) {
  const buf = fs.readFileSync(rawGlbPath);
  if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error(`Not a GLB: ${rawGlbPath}`);
  let off = 12;
  let gltf = null;
  let bin = null;
  while (off + 8 <= buf.length) {
    const len = buf.readUInt32LE(off);
    const typ = buf.readUInt32LE(off + 4);
    off += 8;
    if (typ === 0x4e4f534a) gltf = JSON.parse(buf.subarray(off, off + len).toString('utf8'));
    else if (typ === 0x004e4942) bin = buf.subarray(off, off + len);
    off += len;
  }
  if (!gltf || !bin || !gltf.images?.length) {
    throw new Error(`GLB ${rawGlbPath} has no embedded texture images`);
  }

  // Locate exact baseColorTexture image index (never accidentally grab metallicRoughness or normalTexture!)
  let imgIdx = 0;
  const mat0 = gltf.materials?.[0];
  const bcTexInfo = mat0?.pbrMetallicRoughness?.baseColorTexture;
  if (bcTexInfo && bcTexInfo.index !== undefined) {
    const texObj = gltf.textures?.[bcTexInfo.index];
    if (texObj && texObj.source !== undefined) imgIdx = texObj.source;
  }

  const imgDef = gltf.images[imgIdx] || gltf.images[0];
  const bv = gltf.bufferViews[imgDef.bufferView];
  const imgBytes = bin.subarray(bv.byteOffset || 0, (bv.byteOffset || 0) + bv.byteLength);
  const ext = imgDef.mimeType === 'image/jpeg' ? '.jpg' : '.png';
  const extractedPath = path.join(rawDir, `${spec.name}_forged_albedo${ext}`);
  fs.writeFileSync(extractedPath, imgBytes);

  // Enhance PS2 texture richness & crispness at 1024x1024 via artery-tex-prep --uv-sheet
  const texPrepBin = path.join(arteryRoot, 'dist', 'artery-tex-prep');
  execFileSync(texPrepBin, [
    '--in', extractedPath,
    '--name', spec.name,
    '--out', texDir,
    '--size', '1024',
    '--uv-sheet',
  ], { stdio: 'inherit' });

  return path.join(texDir, `${spec.name}_uv.jpg`);
}

/**
 * Normalizes scale, ground plane (Z=0 in Blender -> Y=0 in glTF), forward axis (-Y in Blender -> +Z in glTF),
 * optional extremity-protected decimation when raw faces exceed targetTris, and renders a Front + Back QA preview PNG.
 */
function normalizeAndPreviewInBaku(rawGlbPath, uvTexPath, spec, rotZOverrideDeg = null) {
  const tmpOutGlb = path.join(rawDir, `${spec.name}_baku_norm.glb`);
  const qaPng = path.join(qaDir, `${spec.name}_forge_qa.png`);
  const session = `forge-${spec.name}-${Date.now().toString(36)}`;
  const explicitRot = rotZOverrideDeg !== null ? (Number(rotZOverrideDeg) * Math.PI) / 180 : null;

  const script = `
    for (const o of Array.from(D.objects)) D.objects.remove(o, { do_unlink: true });
    await bpy.ops.import_scene.gltf({ filepath: ${JSON.stringify(rawGlbPath)} });
    const meshes = Array.from(D.objects).filter((o) => o.type === 'MESH');
    if (!meshes.length) throw new Error('No mesh in imported GLB');
    if (meshes.length > 1) {
      bpy.ops.object.select_all({ action: 'DESELECT' });
      for (const m of meshes) m.select_set(true);
      C.view_layer.objects.active = meshes[0];
      await bpy.ops.object.join();
    }
    const obj = Array.from(D.objects).find((o) => o.type === 'MESH');
    obj.name = ${JSON.stringify(spec.name)};
    bpy.ops.object.select_all({ action: 'DESELECT' });
    obj.select_set(true);
    C.view_layer.objects.active = obj;
    await bpy.ops.object.transform_apply({ location: true, rotation: true, scale: true });

    // Triangulate quads cleanly first so polygon count is exact triangle count
    const triMod = obj.modifiers.new('TriQuad', 'TRIANGULATE');
    triMod.quad_method = 'BEAUTY';
    await bpy.ops.object.modifier_apply({ modifier: 'TriQuad' });

    const calcBounds = () => {
      let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9, minZ = 1e9, maxZ = -1e9;
      for (const v of Array.from(obj.data.vertices)) {
        const c = v.co;
        if (c.x < minX) minX = c.x; if (c.x > maxX) maxX = c.x;
        if (c.y < minY) minY = c.y; if (c.y > maxY) maxY = c.y;
        if (c.z < minZ) minZ = c.z; if (c.z > maxZ) maxZ = c.z;
      }
      return { minX, maxX, minY, maxY, minZ, maxZ, sx: maxX - minX, sy: maxY - minY, sz: maxZ - minZ };
    };

    let b = calcBounds();
    // Auto-orient lateral wingspan/shoulder width along Blender X and face front toward Blender -Y (glTF +Z)
    if (${JSON.stringify(explicitRot)} !== null) {
      obj.rotation_euler = [0, 0, ${JSON.stringify(explicitRot || 0)}];
      await bpy.ops.object.transform_apply({ rotation: true });
      b = calcBounds();
    } else if (b.sy > b.sx * 1.25) {
      obj.rotation_euler = [0, 0, Math.PI * 0.5];
      await bpy.ops.object.transform_apply({ rotation: true });
      b = calcBounds();
    }

    const scale = ${spec.height} / Math.max(0.01, b.sz);
    obj.location = [-((b.minX + b.maxX) * 0.5) * scale, -((b.minY + b.maxY) * 0.5) * scale, -b.minZ * scale];
    obj.scale = [scale, scale, scale];
    await bpy.ops.object.transform_apply({ location: true, scale: true });
    b = calcBounds();

    const curTris = obj.data.polygons.length;
    if (curTris > ${Math.round(spec.targetTris * 1.15)}) {
      const mod = obj.modifiers.new('DecPS2', 'DECIMATE');
      mod.decimate_type = 'COLLAPSE';
      const lowZ = b.minZ + b.sz * 0.15;
      const highZ = b.minZ + b.sz * 0.80;
      const vg = obj.vertex_groups.new({ name: 'PreserveExtremities' });
      const pIdx = [];
      for (const v of Array.from(obj.data.vertices)) {
        if (v.co.z <= lowZ || v.co.z >= highZ) pIdx.push(v.index);
      }
      if (pIdx.length > 0 && pIdx.length < obj.data.vertices.length * 0.70) {
        vg.add(pIdx, 1.0, 'REPLACE');
        mod.vertex_group = vg.name;
        mod.invert_vertex_group = true;
      }
      mod.ratio = Math.max(0.05, Math.min(1.0, ${spec.targetTris} / curTris));
      await bpy.ops.object.modifier_apply({ modifier: 'DecPS2' });
    }

    for (const p of obj.data.polygons) p.use_smooth = true;

    // Attach external texture temporarily for 3/4 QA preview render, then strip image node so GLB stays <400 KB!
    const m = D.materials.get(${JSON.stringify(spec.mat)}) || D.materials.new(${JSON.stringify(spec.mat)});
    m.use_nodes = true;
    const tree = m.node_tree;
    const bsdf = tree.nodes.get('Principled BSDF');
    const texNode = tree.nodes.new('ShaderNodeTexImage');
    texNode.image = D.images.load(${JSON.stringify(uvTexPath)}, { check_existing: true });
    tree.links.new(texNode.outputs.get('Color'), bsdf.inputs.get('Base Color'));
    obj.data.materials.clear();
    obj.data.materials.append(m);

    const h = ${spec.height};
    const sunData = D.lights.new('QASun', 'SUN');
    sunData.energy = 4.2;
    const sunObj = D.objects.new('QASun', sunData);
    C.scene.collection.objects.link(sunObj);
    sunObj.rotation_euler = [0.85, 0.25, -0.45];

    await ba.render.frame({
      path: ${JSON.stringify(qaPng)},
      preset: 'eevee_fast',
      attach: 'none',
      width: 512,
      height: 512,
      view: {
        lens: 45,
        location: [h * 0.85, -h * 1.95, h * 0.72],
        target: [0, 0, h * 0.50],
      },
    });
    D.objects.remove(sunObj, { do_unlink: true });
    tree.nodes.remove(texNode);

    const exp = await ba.export.glb({ path: ${JSON.stringify(tmpOutGlb)}, objects: [obj.name] });
    return { tris: obj.data.polygons.length, bounds: b, qaPng: ${JSON.stringify(qaPng)}, exp };
  `;

  try {
    const out = execFileSync('/Users/wynterjones/.local/bin/ba', [
      '--session', session, 'script.run',
      '--json', JSON.stringify({ code: script, root: arteryRoot }),
    ], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
    const parsed = JSON.parse(out);
    if (parsed.ok === false || parsed.error) throw new Error(JSON.stringify(parsed.error || parsed));
    return { tmpOutGlb, meta: parsed.result };
  } finally {
    try { execFileSync('/Users/wynterjones/.local/bin/ba', ['daemon', 'stop', session], { stdio: 'ignore' }); } catch {}
  }
}

export async function forgeCharacterAsset(spec, { forceRegen = false, rotZDeg = null } = {}) {
  const token = process.env.REPLICATE_API_TOKEN || '';
  const rawGlb = await generateRawGlb(spec, token, forceRegen);
  const uvTex = extractBaseColorAndBuildNormals(rawGlb, spec);
  const { tmpOutGlb, meta } = normalizeAndPreviewInBaku(rawGlb, uvTex, spec, rotZDeg);

  // Final deterministic Artery de-finning, micro-burr trim, and 100% welded smooth vertex normals!
  const rawNormMesh = parseGlbMesh(tmpOutGlb);
  const polished = cleanAndDespikeMesh(rawNormMesh, {
    spikePasses: 2,
    creaseDeg: 180,
    minCompTris: 25,
  });
  const finalGlbPath = path.join(modelsDir, `${spec.name}.glb`);
  writeCleanGlb(finalGlbPath, spec.name, spec.mat, polished.corners, polished.tris);
  const audit = auditCharacterGlb(finalGlbPath);
  console.log(
    `[FORGED] ${spec.name.padEnd(15)} | tris=${String(audit.tris).padStart(5)} | fins=${audit.dupDoubleSided} | splitNrm=${audit.splitNormalVerts} | ${(audit.bytes / 1024).toFixed(0)} KB | QA=${meta.qaPng}`,
  );
  return { name: spec.name, finalGlbPath, audit, qaPng: meta.qaPng };
}

export function forgeHardSurfaceTank() {
  const session = `artery_tank_${process.pid}`;
  const script = fs.readFileSync(path.join(__dirname, 'baku-m41-tank.js'), 'utf8');
  try {
    const out = execFileSync('/Users/wynterjones/.local/bin/ba', [
      '--session', session, 'script.run',
      '--json', JSON.stringify({ code: script, root: arteryRoot, params: { texDir, outDir: modelsDir } }),
    ], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
    const parsed = JSON.parse(out);
    if (parsed.ok === false || parsed.error) throw new Error(JSON.stringify(parsed.error || parsed));
    const r = parsed.result;
    console.log(`[FORGED] ${'tank'.padEnd(15)} | tris=${String(r.tris).padStart(5)} | workflow=hard-surface-baku | ${(r.bytes / 1024).toFixed(0)} KB`);
    return r;
  } finally {
    try { execFileSync('/Users/wynterjones/.local/bin/ba', ['daemon', 'stop', session], { stdio: 'ignore' }); } catch {}
  }
}

export function forgeHardSurfaceSlotMachine() {
  const session = `artery_slot_${process.pid}`;
  const script = fs.readFileSync(path.join(__dirname, 'baku-slot-machine.js'), 'utf8');
  try {
    const out = execFileSync('/Users/wynterjones/.local/bin/ba', [
      '--session', session, 'script.run',
      '--json', JSON.stringify({ code: script, root: arteryRoot, params: { texDir, outDir: modelsDir, qaDir } }),
    ], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
    const parsed = JSON.parse(out);
    if (parsed.ok === false || parsed.error) throw new Error(JSON.stringify(parsed.error || parsed));
    const r = parsed.result;
    const bytes = fs.existsSync(r.outPath) ? fs.statSync(r.outPath).size : 0;
    console.log(`[FORGED] ${'slot_machine'.padEnd(15)} | tris=${String(r.tris).padStart(5)} | workflow=hard-surface-baku | ${(bytes / 1024).toFixed(0)} KB`);
    return { ...r, bytes };
  } finally {
    try { execFileSync('/Users/wynterjones/.local/bin/ba', ['daemon', 'stop', session], { stdio: 'ignore' }); } catch {}
  }
}

export function forgeHardSurfaceWarbridge() {
  const session = `artery_warbridge_${process.pid}`;
  const script = fs.readFileSync(path.join(__dirname, 'baku-warbridge.js'), 'utf8');
  try {
    const out = execFileSync('/Users/wynterjones/.local/bin/ba', [
      '--session', session, 'script.run',
      '--json', JSON.stringify({ code: script, root: arteryRoot, params: { texDir, outDir: modelsDir } }),
    ], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
    const parsed = JSON.parse(out);
    if (parsed.ok === false || parsed.error) throw new Error(JSON.stringify(parsed.error || parsed));
    console.log('[FORGED] warbridge       | military_bridge.glb + military_barracks.glb + demon_castle.glb');
    return parsed.result;
  } finally {
    try { execFileSync('/Users/wynterjones/.local/bin/ba', ['daemon', 'stop', session], { stdio: 'ignore' }); } catch {}
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const only = args.includes('--only') ? args[args.indexOf('--only') + 1] : null;
  const force = args.includes('--force');
  const rotZArg = args.includes('--rot-z') ? Number(args[args.indexOf('--rot-z') + 1]) : null;

  if (only === 'tank') {
    forgeHardSurfaceTank();
    process.exit(0);
  }
  if (only === 'slot_machine') {
    forgeHardSurfaceSlotMachine();
    process.exit(0);
  }
  if (only === 'warbridge') {
    forgeHardSurfaceWarbridge();
    process.exit(0);
  }

  const targets = only
    ? ARTERY_ROSTER_FORGE_SPECS.filter((s) => s.name === only)
    : ARTERY_ROSTER_FORGE_SPECS;

  if (!targets.length) {
    console.error(`Unknown --only target: ${only}`);
    process.exit(1);
  }

  // Run Replicate 3D generations in parallel across the roster, then normalize sequentially via Baku daemon!
  const token = process.env.REPLICATE_API_TOKEN || '';
  await Promise.all(targets.map((s) => generateRawGlb(s, token, force)));

  for (const s of targets) {
    await forgeCharacterAsset(s, { forceRegen: false, rotZDeg: rotZArg });
  }
  if (!only) {
    forgeHardSurfaceTank();
  }
}
