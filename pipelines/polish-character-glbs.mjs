#!/usr/bin/env node
/**
 * polish-character-glbs.mjs — Artery Reusable 3D Character & Vehicle Mesh Polish Pipeline
 *
 * Transforms raw AI-generated 360° UV-mapped GLBs (Hunyuan 3D / Trellis) into clean, cohesive PS2 game art:
 *   1. Topological De-Finning & Double-Sided Duplicate Purge:
 *      - Strips zero-area slivers, exact duplicate triangles, iterative 2-sided zero-thickness paper fins
 *        (`(A,B,C)` + `(A,C,B)` decimation spikes), and floating <40-triangle micro-debris while preserving 360° UVs 1:1.
 *   2. Marine Dorsal AI-Hallucinated Strapped-Rifle Removal (`stripMarineBackRifle`):
 *      - Excises the free-floating diagonal rifle stock above the shoulder and barrel protruding past the hip,
 *        caps attachment cuffs into a watertight surface, retracts the fused dorsal rifle ridge flush into the
 *        curved tactical plate-carrier backplate, and remaps scar UVs onto the clean olive MOLLE vest swatch.
 *   3. Blender 5.3 (`ba`) UV-Preserving Polygon Simplification (`DECIMATE` COLLAPSE) to crisp PS2 budgets
 *      (`tank.glb` 36.5k -> ~9.6k tris, `marine.glb` -> ~6.2k tris, `hellbrute.glb` -> ~6.8k tris).
 *   4. UV-Safe Outlier-Spike & Knife-Edge Vertex Relaxation + Welded Area/Angle-Weighted Smooth Normals:
 *      - Relaxes acute protruding needle/knife-edge vertices toward their 1-ring topological centroid and writes
 *        welded smooth vertex normals across shared 3D positions (78° hard-bevel threshold for armored vehicles)
 *        so stylized Toon/Cel/PS2 shaders render cohesive forms with zero flat chalk-white polygon shards.
 */

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const arteryRoot = path.resolve(__dirname, '..');
const defaultModelsDir = path.join(arteryRoot, 'studio', 'assets', 'models');
const backupRaw360Dir = path.join(arteryRoot, 'studio', 'assets', 'raw_glb', 'hunyuan36_pbr_src');

const SPECS = [
  { file: 'marine.glb',        mat: 'tex_marine',        targetTris: 7800, creaseDeg: 180, stripBackRifle: true,  isVehicle: false, spikePasses: 3 },
  { file: 'hellbrute.glb',     mat: 'tex_hellbrute',     targetTris: 7600, creaseDeg: 180, stripBackRifle: false, isVehicle: false, spikePasses: 3 },
  { file: 'gore_stalker.glb',  mat: 'tex_gore_stalker',  targetTris: 4200, creaseDeg: 180, stripBackRifle: false, isVehicle: false, spikePasses: 3 },
  { file: 'demon_warlock.glb', mat: 'tex_demon_warlock', targetTris: 6800, creaseDeg: 180, stripBackRifle: false, isVehicle: false, spikePasses: 3 },
  { file: 'arch_demon.glb',    mat: 'tex_arch_demon',    targetTris: 5000, creaseDeg: 180, stripBackRifle: false, isVehicle: false, spikePasses: 3 },
  { file: 'tank.glb',          mat: 'tex_tank_uv',       targetTris: 8200, creaseDeg: 78,  stripBackRifle: false, isVehicle: true,  spikePasses: 2 },
];

export function parseGlbMesh(glbPath) {
  const buf = fs.readFileSync(glbPath);
  if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error(`Invalid GLB: ${glbPath}`);
  const jlen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.toString('utf8', 20, 20 + jlen));
  const bin = buf.subarray(20 + jlen + 8);

  const readAcc = (accIdx) => {
    if (accIdx === undefined || accIdx === null) return null;
    const acc = gltf.accessors[accIdx];
    const bv = gltf.bufferViews[acc.bufferView];
    const off = (bv.byteOffset || 0) + (acc.byteOffset || 0);
    const comps = { SCALAR: 1, VEC2: 2, VEC3: 3 }[acc.type];
    const cBytes = acc.componentType === 5126 ? 4 : (acc.componentType === 5125 ? 4 : 2);
    const stride = bv.byteStride || comps * cBytes;
    const out = new Array(acc.count);
    for (let i = 0; i < acc.count; i++) {
      const b = off + i * stride;
      if (comps === 1) {
        out[i] = acc.componentType === 5125 ? bin.readUInt32LE(b) : bin.readUInt16LE(b);
      } else {
        const v = new Array(comps);
        for (let c = 0; c < comps; c++) v[c] = bin.readFloatLE(b + c * 4);
        out[i] = v;
      }
    }
    return out;
  };

  const posList = [];
  const nrmList = [];
  const uvList = [];
  const tris = [];

  const m4MulLocal = (a, b) => {
    const out = new Array(16).fill(0);
    for (let c = 0; c < 4; c++) {
      const b0 = b[c * 4], b1 = b[c * 4 + 1], b2 = b[c * 4 + 2], b3 = b[c * 4 + 3];
      out[c * 4]     = a[0] * b0 + a[4] * b1 + a[8]  * b2 + a[12] * b3;
      out[c * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9]  * b2 + a[13] * b3;
      out[c * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
      out[c * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
    }
    return out;
  };
  const nodeTrs = (n) => {
    if (n.matrix) return n.matrix;
    const [tx, ty, tz] = n.translation || [0, 0, 0];
    const [x, y, z, w] = n.rotation || [0, 0, 0, 1];
    const [sx, sy, sz] = n.scale || [1, 1, 1];
    const x2 = x + x, y2 = y + y, z2 = z + z;
    const xx = x * x2, xy = x * y2, xz = x * z2;
    const yy = y * y2, yz = y * z2, zz = z * z2;
    const wx = w * x2, wy = w * y2, wz = w * z2;
    return [
      (1 - (yy + zz)) * sx, (xy + wz) * sx,       (xz - wy) * sx,       0,
      (xy - wz) * sy,       (1 - (xx + zz)) * sy, (yz + wx) * sy,       0,
      (xz + wy) * sz,       (yz - wx) * sz,       (1 - (xx + yy)) * sz, 0,
      tx,                   ty,                   tz,                   1,
    ];
  };
  const xfP = (m, p) => [
    m[0] * p[0] + m[4] * p[1] + m[8]  * p[2] + m[12],
    m[1] * p[0] + m[5] * p[1] + m[9]  * p[2] + m[13],
    m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
  ];
  const xfN = (m, n) => {
    const nx = m[0] * n[0] + m[4] * n[1] + m[8]  * n[2];
    const ny = m[1] * n[0] + m[5] * n[1] + m[9]  * n[2];
    const nz = m[2] * n[0] + m[6] * n[1] + m[10] * n[2];
    const l = Math.hypot(nx, ny, nz) || 1;
    return [nx / l, ny / l, nz / l];
  };

  const appendMesh = (m, worldMat) => {
    for (const p of m.primitives || []) {
      const pos = readAcc(p.attributes.POSITION);
      const nrm = readAcc(p.attributes.NORMAL) || pos.map(() => [0, 1, 0]);
      const uvs = readAcc(p.attributes.TEXCOORD_0) || pos.map(() => [0.5, 0.5]);
      const idx = p.indices !== undefined ? readAcc(p.indices) : pos.map((_, i) => i);
      const base = posList.length;
      for (let i = 0; i < pos.length; i++) {
        posList.push(xfP(worldMat, pos[i]));
        nrmList.push(xfN(worldMat, nrm[i]));
        uvList.push([uvs[i][0], uvs[i][1]]);
      }
      for (let t = 0; t + 2 < idx.length; t += 3) {
        tris.push([base + idx[t], base + idx[t + 1], base + idx[t + 2]]);
      }
    }
  };

  const idMat = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  if (gltf.nodes && gltf.nodes.length > 0) {
    const visit = (nIdx, parentMat) => {
      const n = gltf.nodes[nIdx];
      const wMat = m4MulLocal(parentMat, nodeTrs(n));
      if (n.mesh !== undefined && gltf.meshes?.[n.mesh]) {
        appendMesh(gltf.meshes[n.mesh], wMat);
      }
      for (const ch of n.children || []) visit(ch, wMat);
    };
    const roots = gltf.scenes?.[gltf.scene ?? 0]?.nodes || [0];
    for (const r of roots) visit(r, idMat);
  } else {
    for (const m of gltf.meshes || []) appendMesh(m, idMat);
  }

  return { pos: posList, nrm: nrmList, uvs: uvList, tris };
}

export function writeCleanGlb(glbPath, nodeName, matName, corners, triIndices) {
  const vCount = corners.length;
  const iCount = triIndices.length * 3;
  const useU32 = vCount > 65535;

  const posBuf = Buffer.alloc(vCount * 12);
  const nrmBuf = Buffer.alloc(vCount * 12);
  const uvBuf  = Buffer.alloc(vCount * 8);
  const idxBuf = Buffer.alloc(iCount * (useU32 ? 4 : 2));

  const minP = [1e9, 1e9, 1e9];
  const maxP = [-1e9, -1e9, -1e9];

  for (let i = 0; i < vCount; i++) {
    const { p, n, uv } = corners[i];
    for (let k = 0; k < 3; k++) {
      if (p[k] < minP[k]) minP[k] = p[k];
      if (p[k] > maxP[k]) maxP[k] = p[k];
      posBuf.writeFloatLE(p[k], i * 12 + k * 4);
      nrmBuf.writeFloatLE(n[k], i * 12 + k * 4);
    }
    uvBuf.writeFloatLE(uv[0], i * 8);
    uvBuf.writeFloatLE(uv[1], i * 8 + 4);
  }

  let io = 0;
  for (const [a, b, c] of triIndices) {
    if (useU32) {
      idxBuf.writeUInt32LE(a, io); idxBuf.writeUInt32LE(b, io + 4); idxBuf.writeUInt32LE(c, io + 8);
      io += 12;
    } else {
      idxBuf.writeUInt16LE(a, io); idxBuf.writeUInt16LE(b, io + 2); idxBuf.writeUInt16LE(c, io + 4);
      io += 6;
    }
  }

  const pad4 = (b) => {
    const rem = b.length % 4;
    return rem === 0 ? b : Buffer.concat([b, Buffer.alloc(4 - rem)]);
  };
  const idxPadded = pad4(idxBuf);
  const oPos = 0;
  const oNrm = oPos + posBuf.length;
  const oUv  = oNrm + nrmBuf.length;
  const oIdx = oUv  + uvBuf.length;
  const binChunk = Buffer.concat([posBuf, nrmBuf, uvBuf, idxPadded]);

  const gltf = {
    asset: { version: '2.0', generator: 'Artery Mesh Polish Pipeline' },
    scene: 0,
    scenes: [{ name: 'Scene', nodes: [0] }],
    nodes: [{ name: nodeName, mesh: 0 }],
    materials: [{
      name: matName,
      doubleSided: false,
      pbrMetallicRoughness: {
        baseColorFactor: [1, 1, 1, 1],
        metallicFactor: 0.16,
        roughnessFactor: 0.74,
      },
    }],
    meshes: [{
      name: nodeName,
      primitives: [{
        attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 },
        indices: 3,
        material: 0,
        mode: 4,
      }],
    }],
    bufferViews: [
      { buffer: 0, byteOffset: oPos, byteLength: posBuf.length, target: 34962 },
      { buffer: 0, byteOffset: oNrm, byteLength: nrmBuf.length, target: 34962 },
      { buffer: 0, byteOffset: oUv,  byteLength: uvBuf.length,  target: 34962 },
      { buffer: 0, byteOffset: oIdx, byteLength: idxBuf.length, target: 34963 },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: vCount, type: 'VEC3', min: minP, max: maxP },
      { bufferView: 1, componentType: 5126, count: vCount, type: 'VEC3' },
      { bufferView: 2, componentType: 5126, count: vCount, type: 'VEC2' },
      { bufferView: 3, componentType: useU32 ? 5125 : 5123, count: iCount, type: 'SCALAR' },
    ],
    buffers: [{ byteLength: binChunk.length }],
  };

  let jsonBuf = Buffer.from(JSON.stringify(gltf), 'utf8');
  const jRem = jsonBuf.length % 4;
  if (jRem !== 0) jsonBuf = Buffer.concat([jsonBuf, Buffer.from(' '.repeat(4 - jRem))]);

  const totalLen = 12 + 8 + jsonBuf.length + 8 + binChunk.length;
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(totalLen, 8);

  const jHead = Buffer.alloc(8);
  jHead.writeUInt32LE(jsonBuf.length, 0);
  jHead.writeUInt32LE(0x4e4f534a, 4);

  const bHead = Buffer.alloc(8);
  bHead.writeUInt32LE(binChunk.length, 0);
  bHead.writeUInt32LE(0x004e4942, 4);

  fs.writeFileSync(glbPath, Buffer.concat([header, jHead, jsonBuf, bHead, binChunk]));
  fs.chmodSync(glbPath, 0o644);
}

function triNormalAndArea(p0, p1, p2) {
  const e1x = p1[0] - p0[0], e1y = p1[1] - p0[1], e1z = p1[2] - p0[2];
  const e2x = p2[0] - p0[0], e2y = p2[1] - p0[1], e2z = p2[2] - p0[2];
  const cx = e1y * e2z - e1z * e2y;
  const cy = e1z * e2x - e1x * e2z;
  const cz = e1x * e2y - e1y * e2x;
  const len = Math.hypot(cx, cy, cz);
  return {
    area: len * 0.5,
    n: len > 1e-11 ? [cx / len, cy / len, cz / len] : [0, 1, 0],
  };
}

export function cleanAndDespikeMesh(mesh, opts = {}) {
  const { spikePasses = 4, creaseDeg = 180, minCompTris = 35, capSmallHolesMaxEdges = 14, maxHolePerim = 0.28 } = opts;
  const QUANT = 10000;

  const keyToTopo = new Map();
  const topoPos = [];
  const cornerTopo = new Int32Array(mesh.pos.length);

  for (let i = 0; i < mesh.pos.length; i++) {
    const p = mesh.pos[i];
    const k = `${Math.round(p[0] * QUANT)},${Math.round(p[1] * QUANT)},${Math.round(p[2] * QUANT)}`;
    let tid = keyToTopo.get(k);
    if (tid === undefined) {
      tid = topoPos.length;
      keyToTopo.set(k, tid);
      topoPos.push([p[0], p[1], p[2]]);
    }
    cornerTopo[i] = tid;
  }

  let activeTris = [];
  const exactWindingSeen = new Set();
  for (const [c0, c1, c2] of mesh.tris) {
    const t0 = cornerTopo[c0], t1 = cornerTopo[c1], t2 = cornerTopo[c2];
    if (t0 === t1 || t1 === t2 || t2 === t0) continue;
    const { area } = triNormalAndArea(topoPos[t0], topoPos[t1], topoPos[t2]);
    if (area < 1e-9) continue;
    const minT = Math.min(t0, t1, t2);
    const cyc = t0 === minT ? `${t0},${t1},${t2}` : (t1 === minT ? `${t1},${t2},${t0}` : `${t2},${t0},${t1}`);
    if (exactWindingSeen.has(cyc)) continue;
    exactWindingSeen.add(cyc);
    activeTris.push({ c: [c0, c1, c2], t: [t0, t1, t2] });
  }

  const edgeKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  let changed = true;
  let guard = 0;
  while (changed && guard++ < 12) {
    changed = false;
    const edgeCount = new Map();
    const setGroups = new Map();
    for (let ti = 0; ti < activeTris.length; ti++) {
      const [a, b, c] = activeTris[ti].t;
      for (const [u, v] of [[a, b], [b, c], [c, a]]) {
        const ek = edgeKey(u, v);
        edgeCount.set(ek, (edgeCount.get(ek) || 0) + 1);
      }
      const sk = [a, b, c].slice().sort((x, y) => x - y).join(',');
      if (!setGroups.has(sk)) setGroups.set(sk, []);
      setGroups.get(sk).push(ti);
    }

    const drop = new Uint8Array(activeTris.length);
    for (const [, group] of setGroups) {
      if (group.length < 2) continue;
      const [a, b, c] = activeTris[group[0]].t;
      let finBoundaryEdges = 0;
      for (const [u, v] of [[a, b], [b, c], [c, a]]) {
        if ((edgeCount.get(edgeKey(u, v)) || 0) <= group.length) finBoundaryEdges++;
      }
      if (finBoundaryEdges >= 1) {
        for (const ti of group) drop[ti] = 1;
        changed = true;
      }
    }
    if (changed) {
      activeTris = activeTris.filter((_, ti) => !drop[ti]);
    }
  }

  {
    const edgeToTris = new Map();
    const setGroups = new Map();
    for (let ti = 0; ti < activeTris.length; ti++) {
      const [a, b, c] = activeTris[ti].t;
      for (const [u, v] of [[a, b], [b, c], [c, a]]) {
        const ek = edgeKey(u, v);
        if (!edgeToTris.has(ek)) edgeToTris.set(ek, []);
        edgeToTris.get(ek).push(ti);
      }
      const sk = [a, b, c].slice().sort((x, y) => x - y).join(',');
      if (!setGroups.has(sk)) setGroups.set(sk, []);
      setGroups.get(sk).push(ti);
    }
    let mcx = 0, mcy = 0, mcz = 0;
    for (const p of topoPos) { mcx += p[0]; mcy += p[1]; mcz += p[2]; }
    mcx /= Math.max(1, topoPos.length);
    mcy /= Math.max(1, topoPos.length);
    mcz /= Math.max(1, topoPos.length);

    const drop = new Uint8Array(activeTris.length);
    for (const [, group] of setGroups) {
      if (group.length < 2) continue;
      const groupSet = new Set(group);
      let bestTi = group[0], bestScore = -1e9;
      for (const ti of group) {
        const [a, b, c] = activeTris[ti].t;
        const { n } = triNormalAndArea(topoPos[a], topoPos[b], topoPos[c]);
        let nxSum = 0, nySum = 0, nzSum = 0, nCnt = 0;
        for (const [u, v] of [[a, b], [b, c], [c, a]]) {
          for (const nti of edgeToTris.get(edgeKey(u, v)) || []) {
            if (groupSet.has(nti)) continue;
            const [na, nb, nc] = activeTris[nti].t;
            const { n: nn } = triNormalAndArea(topoPos[na], topoPos[nb], topoPos[nc]);
            nxSum += nn[0]; nySum += nn[1]; nzSum += nn[2];
            nCnt++;
          }
        }
        let score = 0;
        if (nCnt > 0) {
          score = n[0] * nxSum + n[1] * nySum + n[2] * nzSum;
        } else {
          const cx = (topoPos[a][0] + topoPos[b][0] + topoPos[c][0]) / 3 - mcx;
          const cy = (topoPos[a][1] + topoPos[b][1] + topoPos[c][1]) / 3 - mcy;
          const cz = (topoPos[a][2] + topoPos[b][2] + topoPos[c][2]) / 3 - mcz;
          score = n[0] * cx + n[1] * cy + n[2] * cz;
        }
        if (score > bestScore) { bestScore = score; bestTi = ti; }
      }
      for (const ti of group) if (ti !== bestTi) drop[ti] = 1;
    }
    activeTris = activeTris.filter((_, ti) => !drop[ti]);
  }

  {
    const vToTris = Array.from({ length: topoPos.length }, () => []);
    for (let ti = 0; ti < activeTris.length; ti++) {
      for (const tv of activeTris[ti].t) vToTris[tv].push(ti);
    }
    const vis = new Uint8Array(activeTris.length);
    const comps = [];
    for (let ti = 0; ti < activeTris.length; ti++) {
      if (vis[ti]) continue;
      const comp = [ti];
      vis[ti] = 1;
      for (let h = 0; h < comp.length; h++) {
        const cur = comp[h];
        for (const tv of activeTris[cur].t) {
          for (const nti of vToTris[tv]) {
            if (!vis[nti]) { vis[nti] = 1; comp.push(nti); }
          }
        }
      }
      comps.push(comp);
    }
    comps.sort((a, b) => b.length - a.length);
    const keepTri = new Uint8Array(activeTris.length);
    for (let ci = 0; ci < comps.length; ci++) {
      if (ci === 0 || comps[ci].length >= minCompTris) {
        for (const ti of comps[ci]) keepTri[ti] = 1;
      }
    }
    activeTris = activeTris.filter((_, ti) => keepTri[ti]);
  }

  // 4B. Single non-cascading micro-burr trim: drop ONLY tiny (< 4 cm^2) folded-back (>140°) dangling burr slivers,
  //     NEVER peeling legitimate open armor plates, helmet brims, tank fenders, or robe hems!
  {
    const edgeToTris = new Map();
    const triMeta = activeTris.map(({ t: [a, b, c] }) => triNormalAndArea(topoPos[a], topoPos[b], topoPos[c]));
    for (let ti = 0; ti < activeTris.length; ti++) {
      const [a, b, c] = activeTris[ti].t;
      for (const [u, v] of [[a, b], [b, c], [c, a]]) {
        const ek = edgeKey(u, v);
        if (!edgeToTris.has(ek)) edgeToTris.set(ek, []);
        edgeToTris.get(ek).push(ti);
      }
    }
    const drop = new Uint8Array(activeTris.length);
    for (let ti = 0; ti < activeTris.length; ti++) {
      if (triMeta[ti].area > 0.0004) continue;
      const [a, b, c] = activeTris[ti].t;
      let openEdges = 0;
      let worstFoldDot = 1.0;
      for (const [u, v] of [[a, b], [b, c], [c, a]]) {
        const inc = edgeToTris.get(edgeKey(u, v)) || [];
        if (inc.length === 1) openEdges++;
        else if (inc.length === 2) {
          const other = inc[0] === ti ? inc[1] : inc[0];
          const n0 = triMeta[ti].n, n1 = triMeta[other].n;
          const d = n0[0] * n1[0] + n0[1] * n1[1] + n0[2] * n1[2];
          if (d < worstFoldDot) worstFoldDot = d;
        }
      }
      if (openEdges >= 2 && worstFoldDot < -0.78) {
        drop[ti] = 1;
      }
    }
    activeTris = activeTris.filter((_, ti) => !drop[ti]);
  }

  for (let pass = 0; pass < spikePasses; pass++) {
    const neighbors = Array.from({ length: topoPos.length }, () => new Set());
    const edgeToTris = new Map();
    const faceNormals = new Array(activeTris.length);

    for (let ti = 0; ti < activeTris.length; ti++) {
      const [a, b, c] = activeTris[ti].t;
      neighbors[a].add(b); neighbors[a].add(c);
      neighbors[b].add(a); neighbors[b].add(c);
      neighbors[c].add(a); neighbors[c].add(b);
      faceNormals[ti] = triNormalAndArea(topoPos[a], topoPos[b], topoPos[c]).n;
      for (const [u, v] of [[a, b], [b, c], [c, a]]) {
        const ek = edgeKey(u, v);
        if (!edgeToTris.has(ek)) edgeToTris.set(ek, []);
        edgeToTris.get(ek).push(ti);
      }
    }

    const minDotAtVert = new Float32Array(topoPos.length).fill(1.0);
    for (const [ek, fis] of edgeToTris) {
      if (fis.length >= 2) {
        let minPairDot = 1.0;
        for (let i = 0; i < fis.length; i++) {
          for (let j = i + 1; j < fis.length; j++) {
            const n0 = faceNormals[fis[i]], n1 = faceNormals[fis[j]];
            const d = n0[0] * n1[0] + n0[1] * n1[1] + n0[2] * n1[2];
            if (d < minPairDot) minPairDot = d;
          }
        }
        const [uStr, vStr] = ek.split('|');
        const u = Number(uStr), v = Number(vStr);
        if (minPairDot < minDotAtVert[u]) minDotAtVert[u] = minPairDot;
        if (minPairDot < minDotAtVert[v]) minDotAtVert[v] = minPairDot;
      }
    }

    const nextPos = topoPos.map((p) => [p[0], p[1], p[2]]);
    for (let v = 0; v < topoPos.length; v++) {
      const nbrs = neighbors[v];
      if (nbrs.size < 2) continue;

      const md = minDotAtVert[v];
      // Only relax genuine acute razor/needle spikes (dihedral fold > ~128°; > ~147° near ground soles)
      // so crisp 90° boot soles, helmet visors, chins, fingers, and armor edges never get pinched!
      const thresh = topoPos[v][1] < 0.14 ? -0.84 : -0.62;
      if (md >= thresh) continue;

      let cx = 0, cy = 0, cz = 0;
      for (const u of nbrs) {
        cx += topoPos[u][0]; cy += topoPos[u][1]; cz += topoPos[u][2];
      }
      cx /= nbrs.size; cy /= nbrs.size; cz /= nbrs.size;

      const severity = Math.min(1.0, (thresh - md) / 0.36);
      const alpha = 0.18 + 0.24 * severity;
      let dx = (cx - topoPos[v][0]) * alpha;
      let dy = (cy - topoPos[v][1]) * alpha;
      let dz = (cz - topoPos[v][2]) * alpha;
      const stepLen = Math.hypot(dx, dy, dz);
      const maxStep = 0.009;
      if (stepLen > maxStep) {
        const s = maxStep / stepLen;
        dx *= s; dy *= s; dz *= s;
      }
      nextPos[v][0] += dx;
      nextPos[v][1] = Math.max(0.0, nextPos[v][1] + dy);
      nextPos[v][2] += dz;
    }
    for (let v = 0; v < topoPos.length; v++) topoPos[v] = nextPos[v];
  }

  // Re-quantize post-relaxation positions so any micro-collapsed vertices weld cleanly with 0 residual fins or split normals
  {
    const qMap = new Map();
    const newTopo = [];
    const remap = new Int32Array(topoPos.length);
    for (let v = 0; v < topoPos.length; v++) {
      const p = topoPos[v];
      const k = `${Math.round(p[0] * QUANT)},${Math.round(p[1] * QUANT)},${Math.round(p[2] * QUANT)}`;
      let nid = qMap.get(k);
      if (nid === undefined) { nid = newTopo.length; qMap.set(k, nid); newTopo.push(p); }
      remap[v] = nid;
    }
    topoPos.length = 0;
    for (const p of newTopo) topoPos.push(p);

    const seenSets = new Set();
    const deduped = [];
    for (const tri of activeTris) {
      const a = remap[tri.t[0]], b = remap[tri.t[1]], c = remap[tri.t[2]];
      if (a === b || b === c || c === a) continue;
      if (triNormalAndArea(topoPos[a], topoPos[b], topoPos[c]).area < 1e-9) continue;
      const sk = [a, b, c].sort((x, y) => x - y).join(',');
      if (seenSets.has(sk)) continue;
      seenSets.add(sk);
      deduped.push({ c: tri.c, t: [a, b, c] });
    }
    activeTris = deduped;
  }

  // Cap micro-pinholes & decimation seam cracks (closed boundary loops of 3..capSmallHolesMaxEdges edges with perimeter <= maxHolePerim)
  // so torn AI/Decimate facets never leave see-through pinholes while leaving intentional open armor hems untouched.
  if (capSmallHolesMaxEdges >= 3) {
    const undirCnt = new Map();
    const dirMap = new Map();
    for (const tri of activeTris) {
      const [t0, t1, t2] = tri.t;
      const [c0, c1, c2] = tri.c;
      for (const [u, v, cu, cv] of [[t0, t1, c0, c1], [t1, t2, c1, c2], [t2, t0, c2, c0]]) {
        const ek = edgeKey(u, v);
        undirCnt.set(ek, (undirCnt.get(ek) || 0) + 1);
        dirMap.set(`${u}->${v}`, [cu, cv]);
      }
    }
    // Boundary edge (u -> v) in an existing CCW triangle needs opposite direction (v -> u) to seal the hole with matching winding!
    const nextHole = new Map();
    let branchy = false;
    const outDeg = new Map();
    for (const [dk, [cu, cv]] of dirMap) {
      const [uStr, vStr] = dk.split('->');
      const u = Number(uStr), v = Number(vStr);
      if (undirCnt.get(edgeKey(u, v)) === 1) {
        outDeg.set(v, (outDeg.get(v) || 0) + 1);
        nextHole.set(v, { to: u, fromC: cv, toC: cu });
      }
    }
    const visited = new Set();
    for (const [startV] of nextHole) {
      if (visited.has(startV) || (outDeg.get(startV) || 0) !== 1) continue;
      const loop = [];
      let cur = startV;
      let valid = true;
      while (cur !== undefined && !visited.has(cur) && loop.length <= capSmallHolesMaxEdges) {
        if ((outDeg.get(cur) || 0) !== 1) { valid = false; break; }
        visited.add(cur);
        const step = nextHole.get(cur);
        if (!step) { valid = false; break; }
        loop.push({ v: cur, to: step.to, c: step.fromC });
        cur = step.to;
        if (cur === startV) break;
      }
      if (!valid || cur !== startV || loop.length < 3 || loop.length > capSmallHolesMaxEdges) continue;
      let perim = 0;
      for (const s of loop) {
        const p0 = topoPos[s.v], p1 = topoPos[s.to];
        perim += Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]);
      }
      if (perim > maxHolePerim) continue;
      if (loop.length === 3) {
        const [s0, s1, s2] = loop;
        if (triNormalAndArea(topoPos[s0.v], topoPos[s1.v], topoPos[s2.v]).area > 1e-9) {
          activeTris.push({ c: [s0.c, s1.c, s2.c], t: [s0.v, s1.v, s2.v] });
        }
      } else {
        for (let k = 1; k + 1 < loop.length; k++) {
          const s0 = loop[0], s1 = loop[k], s2 = loop[k + 1];
          if (triNormalAndArea(topoPos[s0.v], topoPos[s1.v], topoPos[s2.v]).area > 1e-9) {
            activeTris.push({ c: [s0.c, s1.c, s2.c], t: [s0.v, s1.v, s2.v] });
          }
        }
      }
    }
    void branchy;
  }

  const cosCrease = Math.cos((creaseDeg * Math.PI) / 180);
  const vertTris = Array.from({ length: topoPos.length }, () => []);
  const triInfo = new Array(activeTris.length);

  for (let ti = 0; ti < activeTris.length; ti++) {
    const [a, b, c] = activeTris[ti].t;
    const pA = topoPos[a], pB = topoPos[b], pC = topoPos[c];
    const { area, n } = triNormalAndArea(pA, pB, pC);
    const angleAt = (p0, p1, p2) => {
      const u = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
      const v = [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]];
      const lu = Math.hypot(u[0], u[1], u[2]) || 1;
      const lv = Math.hypot(v[0], v[1], v[2]) || 1;
      const d = Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1] + u[2] * v[2]) / (lu * lv)));
      return Math.acos(d);
    };
    const w = [
      Math.max(1e-6, area * angleAt(pA, pB, pC)),
      Math.max(1e-6, area * angleAt(pB, pC, pA)),
      Math.max(1e-6, area * angleAt(pC, pA, pB)),
    ];
    triInfo[ti] = { n, w, area };
    if (area > 1e-9) {
      vertTris[a].push({ ti, corner: 0 });
      vertTris[b].push({ ti, corner: 1 });
      vertTris[c].push({ ti, corner: 2 });
    }
  }

  const cornerMap = new Map();
  const outCorners = [];
  const outTris = [];

  for (let ti = 0; ti < activeTris.length; ti++) {
    if (triInfo[ti].area <= 1e-9) continue;
    const faceN = triInfo[ti].n;
    const triOut = [0, 0, 0];
    for (let k = 0; k < 3; k++) {
      const tv = activeTris[ti].t[k];
      const origC = activeTris[ti].c[k];
      const p = topoPos[tv];
      const uv = mesh.uvs[origC];

      let nx = 0, ny = 0, nz = 0;
      for (const inc of vertTris[tv]) {
        const other = triInfo[inc.ti];
        const d = faceN[0] * other.n[0] + faceN[1] * other.n[1] + faceN[2] * other.n[2];
        if (creaseDeg >= 175 || d >= cosCrease) {
          const w = other.w[inc.corner];
          nx += other.n[0] * w;
          ny += other.n[1] * w;
          nz += other.n[2] * w;
        }
      }
      const nl = Math.hypot(nx, ny, nz);
      const n = nl > 1e-8 ? [nx / nl, ny / nl, nz / nl] : faceN;

      const ck = `${tv}|${Math.round(n[0] * 4000)},${Math.round(n[1] * 4000)},${Math.round(n[2] * 4000)}|${Math.round(uv[0] * 16384)},${Math.round(uv[1] * 16384)}`;
      let outIdx = cornerMap.get(ck);
      if (outIdx === undefined) {
        outIdx = outCorners.length;
        cornerMap.set(ck, outIdx);
        outCorners.push({ p, n, uv });
      }
      triOut[k] = outIdx;
    }
    if (triOut[0] !== triOut[1] && triOut[1] !== triOut[2] && triOut[2] !== triOut[0]) {
      outTris.push(triOut);
    }
  }

  return { corners: outCorners, tris: outTris };
}

function stripMarineBackRifle(mesh) {
  const QUANT = 10000;
  const ax = -0.25, ay = 1.74;
  const bx =  0.43, by = 0.80;
  const dx = bx - ax, dy = by - ay;
  const segLen2 = dx * dx + dy * dy;
  const rifleDist2D = (x, y) => {
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / segLen2));
    return Math.hypot(x - (ax + t * dx), y - (ay + t * dy));
  };

  const pos = mesh.pos.map((p) => [p[0], p[1], p[2]]);
  const uvs = mesh.uvs.map((u) => [u[0], u[1]]);

  const keptTris = [];
  for (const [i0, i1, i2] of mesh.tris) {
    const cx = (pos[i0][0] + pos[i1][0] + pos[i2][0]) / 3;
    const cy = (pos[i0][1] + pos[i1][1] + pos[i2][1]) / 3;
    const cz = (pos[i0][2] + pos[i1][2] + pos[i2][2]) / 3;
    const d2 = rifleDist2D(cx, cy);
    const isStockOverhang  = cy > 1.48 && cx < -0.135 && cz < -0.125 && d2 < 0.185;
    const isBarrelOverhang = cy >= 0.74 && cy <= 1.09 && cx > 0.220 && cz < -0.035 && d2 < 0.185;
    if (!isStockOverhang && !isBarrelOverhang) {
      keptTris.push([i0, i1, i2]);
    }
  }

  const keyToTopo = new Map();
  const topoPos = [];
  const topoCorners = [];
  const cToT = new Int32Array(pos.length).fill(-1);
  for (const tri of keptTris) {
    for (const c of tri) {
      if (cToT[c] !== -1) continue;
      const p = pos[c];
      const k = `${Math.round(p[0] * QUANT)},${Math.round(p[1] * QUANT)},${Math.round(p[2] * QUANT)}`;
      let tid = keyToTopo.get(k);
      if (tid === undefined) {
        tid = topoPos.length;
        keyToTopo.set(k, tid);
        topoPos.push([p[0], p[1], p[2]]);
        topoCorners.push([]);
      }
      cToT[c] = tid;
      topoCorners[tid].push(c);
    }
  }

  const vToTris = Array.from({ length: topoPos.length }, () => []);
  keptTris.forEach((tri, ti) => {
    for (const c of tri) vToTris[cToT[c]].push(ti);
  });
  const vis = new Uint8Array(keptTris.length);
  let mainSet = new Set();
  for (let ti = 0; ti < keptTris.length; ti++) {
    if (vis[ti]) continue;
    const q = [ti];
    vis[ti] = 1;
    for (let h = 0; h < q.length; h++) {
      for (const c of keptTris[q[h]]) {
        for (const nti of vToTris[cToT[c]]) {
          if (!vis[nti]) { vis[nti] = 1; q.push(nti); }
        }
      }
    }
    if (q.length > mainSet.size) mainSet = new Set(q);
  }
  const bodyTris = keptTris.filter((_, ti) => mainSet.has(ti));

  const dirEdges = new Map();
  const undirCount = new Map();
  for (const [c0, c1, c2] of bodyTris) {
    const t0 = cToT[c0], t1 = cToT[c1], t2 = cToT[c2];
    for (const [u, v, cu, cv] of [[t0, t1, c0, c1], [t1, t2, c1, c2], [t2, t0, c2, c0]]) {
      if (u === v) continue;
      const uk = u < v ? `${u}|${v}` : `${v}|${u}`;
      undirCount.set(uk, (undirCount.get(uk) || 0) + 1);
      dirEdges.set(`${u}->${v}`, [cu, cv]);
    }
  }
  const nextBoundary = new Map();
  for (const [dk, [cu, cv]] of dirEdges) {
    const [uStr, vStr] = dk.split('->');
    const u = Number(uStr), v = Number(vStr);
    const uk = u < v ? `${u}|${v}` : `${v}|${u}`;
    if (undirCount.get(uk) === 1) {
      const pu = topoPos[u], pv = topoPos[v];
      if (pu[2] < -0.02 && pv[2] < -0.02 && rifleDist2D(0.5 * (pu[0] + pv[0]), 0.5 * (pu[1] + pv[1])) < 0.20) {
        nextBoundary.set(v, { to: u, cv, cu });
      }
    }
  }
  const usedB = new Set();
  const oliveUvAt = (x, y) => [
    0.750 + Math.max(-0.034, Math.min(0.034, x * 0.14)),
    0.445 - Math.max(-0.038, Math.min(0.038, (y - 1.25) * 0.09)),
  ];
  for (const startV of nextBoundary.keys()) {
    if (usedB.has(startV)) continue;
    const loop = [];
    let cur = startV;
    while (cur !== undefined && !usedB.has(cur) && loop.length < 128) {
      usedB.add(cur);
      const step = nextBoundary.get(cur);
      if (!step) break;
      loop.push(step);
      cur = step.to;
      if (cur === startV) break;
    }
    if (loop.length >= 3 && cur === startV) {
      let cx = 0, cy = 0, cz = 0;
      for (const s of loop) {
        const p = topoPos[s.to];
        cx += p[0]; cy += p[1]; cz += p[2];
      }
      cx /= loop.length; cy /= loop.length; cz /= loop.length;
      const centerIdx = pos.length;
      pos.push([cx, cy, cz]);
      uvs.push(oliveUvAt(cx, cy));
      topoPos.push([cx, cy, cz]);
      topoCorners.push([centerIdx]);
      for (const s of loop) {
        const cA = pos.length;
        pos.push([...pos[s.cv]]);
        uvs.push(oliveUvAt(pos[s.cv][0], pos[s.cv][1]));
        topoCorners[cToT[s.cv]].push(cA);

        const cB = pos.length;
        pos.push([...pos[s.cu]]);
        uvs.push(oliveUvAt(pos[s.cu][0], pos[s.cu][1]));
        topoCorners[cToT[s.cu]].push(cB);

        bodyTris.push([cA, cB, centerIdx]);
      }
    }
  }

  const cToTAll = new Int32Array(pos.length).fill(-1);
  for (let tid = 0; tid < topoCorners.length; tid++) {
    for (const c of topoCorners[tid]) cToTAll[c] = tid;
  }

  const retracted = new Set();
  for (let tid = 0; tid < topoPos.length; tid++) {
    const [x, y, z] = topoPos[tid];
    if (y < 0.74 || y > 1.74 || z > -0.055) continue;
    const d2 = rifleDist2D(x, y);
    if (d2 < 0.215) {
      let vestZ = -0.136 + 0.52 * (x * x);
      if (y > 1.48) vestZ += (y - 1.48) * 0.28;
      if (y < 1.00) vestZ += (1.00 - y) * 0.14;
      vestZ = Math.min(-0.082, vestZ);
      if (z < vestZ) {
        const blend = 1.0 - Math.max(0.0, (d2 - 0.140) / 0.075);
        topoPos[tid][2] = z * (1.0 - blend) + vestZ * blend;
        retracted.add(tid);
      }
    }
  }

  const nbrs = Array.from({ length: topoPos.length }, () => new Set());
  for (const [c0, c1, c2] of bodyTris) {
    const a = cToTAll[c0], b = cToTAll[c1], c = cToTAll[c2];
    if (a < 0 || b < 0 || c < 0) continue;
    nbrs[a].add(b); nbrs[a].add(c);
    nbrs[b].add(a); nbrs[b].add(c);
    nbrs[c].add(a); nbrs[c].add(b);
  }
  for (let pass = 0; pass < 5; pass++) {
    const next = new Map();
    for (const tid of retracted) {
      const ns = nbrs[tid];
      if (ns.size < 2) continue;
      let mx = 0, my = 0, mz = 0;
      for (const u of ns) { mx += topoPos[u][0]; my += topoPos[u][1]; mz += topoPos[u][2]; }
      mx /= ns.size; my /= ns.size; mz /= ns.size;
      const cur = topoPos[tid];
      next.set(tid, [
        cur[0] * 0.62 + mx * 0.38,
        cur[1] * 0.62 + my * 0.38,
        cur[2] * 0.52 + mz * 0.48,
      ]);
    }
    for (const [tid, co] of next) topoPos[tid] = co;
  }

  for (let tid = 0; tid < topoPos.length; tid++) {
    const p = topoPos[tid];
    for (const c of topoCorners[tid]) {
      pos[c][0] = p[0]; pos[c][1] = p[1]; pos[c][2] = p[2];
    }
  }

  const finalTris = [];
  for (const [c0, c1, c2] of bodyTris) {
    const t0 = cToTAll[c0], t1 = cToTAll[c1], t2 = cToTAll[c2];
    const cx = (pos[c0][0] + pos[c1][0] + pos[c2][0]) / 3;
    const cy = (pos[c0][1] + pos[c1][1] + pos[c2][1]) / 3;
    const cz = (pos[c0][2] + pos[c1][2] + pos[c2][2]) / 3;
    if (
      cz < -0.065 && cy >= 0.74 && cy <= 1.70 &&
      rifleDist2D(cx, cy) < 0.195 &&
      (retracted.has(t0) || retracted.has(t1) || retracted.has(t2) || rifleDist2D(cx, cy) < 0.155)
    ) {
      const nc = [c0, c1, c2].map((ci) => {
        const idx = pos.length;
        pos.push([pos[ci][0], pos[ci][1], pos[ci][2]]);
        uvs.push(oliveUvAt(pos[ci][0], pos[ci][1]));
        return idx;
      });
      finalTris.push(nc);
    } else {
      finalTris.push([c0, c1, c2]);
    }
  }

  return { pos, uvs, tris: finalTris };
}

function runBakuSimplify(inGlbPath, outGlbPath, spec) {
  const session = `polish-${path.basename(spec.file, '.glb')}-${Date.now().toString(36)}`;
  const objName = path.basename(spec.file, '.glb');

  const script = `
    for (const o of Array.from(D.objects)) D.objects.remove(o, { do_unlink: true });
    await bpy.ops.import_scene.gltf({ filepath: ${JSON.stringify(inGlbPath)} });
    const meshes = Array.from(D.objects).filter((o) => o.type === 'MESH');
    if (meshes.length > 1) {
      bpy.ops.object.select_all({ action: 'DESELECT' });
      for (const m of meshes) m.select_set(true);
      C.view_layer.objects.active = meshes[0];
      await bpy.ops.object.join();
    }
    const obj = Array.from(D.objects).find((o) => o.type === 'MESH');
    obj.name = ${JSON.stringify(objName)};
    bpy.ops.object.select_all({ action: 'DESELECT' });
    obj.select_set(true);
    C.view_layer.objects.active = obj;
    await bpy.ops.object.transform_apply({ location: true, rotation: true, scale: true });

    const curTris = obj.data.polygons.length;
    if (curTris > ${spec.targetTris}) {
      const mod = obj.modifiers.new('DecPS2', 'DECIMATE');
      mod.decimate_type = 'COLLAPSE';
      if (${!spec.isVehicle}) {
        // Protect boots/paws (bottom 15% of vertical span) and head/helmet/horns (top 20% of vertical span)
        // in Blender Z-up space so torso/limb facets simplify cleanly without pinching soles or facial features!
        let minZ = 1e9, maxZ = -1e9;
        for (const v of Array.from(obj.data.vertices)) {
          if (v.co.z < minZ) minZ = v.co.z;
          if (v.co.z > maxZ) maxZ = v.co.z;
        }
        const spanZ = Math.max(0.1, maxZ - minZ);
        const lowZ = minZ + spanZ * 0.15;
        const highZ = minZ + spanZ * 0.80;
        const vg = obj.vertex_groups.new({ name: 'PreserveExtremities' });
        const protectedIdx = [];
        for (const v of Array.from(obj.data.vertices)) {
          if (v.co.z <= lowZ || v.co.z >= highZ) protectedIdx.push(v.index);
        }
        if (protectedIdx.length > 0 && protectedIdx.length < obj.data.vertices.length * 0.72) {
          vg.add(protectedIdx, 1.0, 'REPLACE');
          mod.vertex_group = vg.name;
          mod.invert_vertex_group = true;
        }
      }
      mod.ratio = Math.max(0.05, Math.min(1.0, ${spec.targetTris} / curTris));
      await bpy.ops.object.modifier_apply({ modifier: 'DecPS2' });
    }

    for (const p of obj.data.polygons) p.use_smooth = true;
    const m = D.materials.get(${JSON.stringify(spec.mat)}) || D.materials.new(${JSON.stringify(spec.mat)});
    m.use_nodes = true;
    obj.data.materials.clear();
    obj.data.materials.append(m);

    const exp = await ba.export.glb({ path: ${JSON.stringify(outGlbPath)}, objects: [obj.name] });
    return exp;
  `;

  try {
    const out = execFileSync('/Users/wynterjones/.local/bin/ba', [
      '--session', session, 'script.run',
      '--json', JSON.stringify({ code: script, root: arteryRoot }),
    ], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
    const parsed = JSON.parse(out);
    if (parsed.ok === false || parsed.error) throw new Error(JSON.stringify(parsed.error || parsed));
    return parsed.result;
  } finally {
    try { execFileSync('/Users/wynterjones/.local/bin/ba', ['daemon', 'stop', session], { stdio: 'ignore' }); } catch {}
  }
}

export function auditCharacterGlb(glbPath) {
  const mesh = parseGlbMesh(glbPath);
  const QUANT = 10000;
  const keyToId = new Map();
  const uPos = [];
  const uNormals = [];
  const cToU = mesh.pos.map((p, idx) => {
    const k = `${Math.round(p[0] * QUANT)},${Math.round(p[1] * QUANT)},${Math.round(p[2] * QUANT)}`;
    let id = keyToId.get(k);
    if (id === undefined) { id = uPos.length; keyToId.set(k, id); uPos.push(p); uNormals.push([]); }
    uNormals[id].push(mesh.nrm[idx]);
    return id;
  });

  let splitNormalVerts = 0;
  for (const ns of uNormals) {
    if (ns.length > 1) {
      let minDot = 1;
      for (let i = 1; i < ns.length; i++) {
        const d = ns[0][0] * ns[i][0] + ns[0][1] * ns[i][1] + ns[0][2] * ns[i][2];
        if (d < minDot) minDot = d;
      }
      if (minDot < 0.98) splitNormalVerts++;
    }
  }

  const setGroups = new Map();
  const edgeFaces = new Map();
  const faceN = [];
  let zeroArea = 0;

  for (const [c0, c1, c2] of mesh.tris) {
    const a = cToU[c0], b = cToU[c1], c = cToU[c2];
    if (a === b || b === c || c === a) { zeroArea++; continue; }
    const { area, n } = triNormalAndArea(uPos[a], uPos[b], uPos[c]);
    if (area < 1e-9) { zeroArea++; continue; }
    const fi = faceN.length;
    faceN.push(n);
    const sk = [a, b, c].sort((x, y) => x - y).join(',');
    setGroups.set(sk, (setGroups.get(sk) || 0) + 1);
    for (const [u, v] of [[a, b], [b, c], [c, a]]) {
      const ek = u < v ? `${u}|${v}` : `${v}|${u}`;
      if (!edgeFaces.has(ek)) edgeFaces.set(ek, []);
      edgeFaces.get(ek).push(fi);
    }
  }

  let dupDoubleSided = 0;
  for (const [, cnt] of setGroups) if (cnt > 1) dupDoubleSided += cnt - 1;

  let severeKnifeSpikes = 0;
  let openBoundaryEdges = 0;
  for (const [, fis] of edgeFaces) {
    if (fis.length === 1) {
      openBoundaryEdges++;
    } else if (fis.length === 2) {
      const n0 = faceN[fis[0]], n1 = faceN[fis[1]];
      const d = n0[0] * n1[0] + n0[1] * n1[1] + n0[2] * n1[2];
      if (d < -0.75) severeKnifeSpikes++;
    }
  }

  return {
    uniqueVerts: uPos.length,
    corners: mesh.pos.length,
    tris: mesh.tris.length,
    zeroArea,
    dupDoubleSided,
    severeKnifeSpikes,
    openBoundaryEdges,
    splitNormalVerts,
    bytes: fs.statSync(glbPath).size,
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  fs.mkdirSync(backupRaw360Dir, { recursive: true });
  const tmpDir = path.join(arteryRoot, 'dist', 'tmp_mesh_polish');
  fs.mkdirSync(tmpDir, { recursive: true });

  for (const spec of SPECS) {
    const livePath = path.join(defaultModelsDir, spec.file);
    const srcBackupPath = path.join(backupRaw360Dir, spec.file);
    if (!fs.existsSync(srcBackupPath)) {
      fs.copyFileSync(livePath, srcBackupPath);
    }

    const before = auditCharacterGlb(srcBackupPath);
    const preCleanPath = path.join(tmpDir, `pre_${spec.file}`);
    const bakuOutPath = path.join(tmpDir, `baku_${spec.file}`);

    let rawMesh = parseGlbMesh(srcBackupPath);
    if (spec.stripBackRifle) {
      rawMesh = stripMarineBackRifle(rawMesh);
    }
    const preCleaned = cleanAndDespikeMesh(rawMesh, {
      spikePasses: 2,
      creaseDeg: spec.creaseDeg,
      minCompTris: 35,
    });
    const nodeName = path.basename(spec.file, '.glb');
    writeCleanGlb(preCleanPath, nodeName, spec.mat, preCleaned.corners, preCleaned.tris);

    runBakuSimplify(preCleanPath, bakuOutPath, spec);

    const bakuMesh = parseGlbMesh(bakuOutPath);
    const finalPolished = cleanAndDespikeMesh(bakuMesh, {
      spikePasses: spec.spikePasses,
      creaseDeg: spec.creaseDeg,
      minCompTris: 30,
    });
    writeCleanGlb(livePath, nodeName, spec.mat, finalPolished.corners, finalPolished.tris);

    const after = auditCharacterGlb(livePath);
    console.log(
      `[POLISHED] ${spec.file.padEnd(18)} | tris ${String(before.tris).padStart(6)} -> ${String(after.tris).padStart(5)} | ` +
      `dupFins ${String(before.dupDoubleSided).padStart(4)} -> ${after.dupDoubleSided} | ` +
      `splitNrm ${String(before.splitNormalVerts).padStart(4)} -> ${String(after.splitNormalVerts).padStart(3)} | ` +
      `razorSpikes ${String(before.severeKnifeSpikes).padStart(3)} -> ${String(after.severeKnifeSpikes).padStart(2)} | ` +
      `${(before.bytes / 1024).toFixed(0)} KB -> ${(after.bytes / 1024).toFixed(0)} KB`,
    );
  }

  fs.rmSync(tmpDir, { recursive: true, force: true });
}
