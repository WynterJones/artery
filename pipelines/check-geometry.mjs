#!/usr/bin/env node
// Artery Engine — Deterministic 3D Coplanar Z-Fighting & UV-Stretch Geometry Auditor (`check-geometry.mjs`)
// Scans architectural & weapon `.glb` assets, cross-GLB world assemblies, and procedural stage box rigs
// for coplanar overlapping triangles (different nodes/materials within depth-fighting epsilon) and severe UV stretch.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ArteryBloodEngine } from '../studio/src/blood-bridge.js';
import { buildOverpassEnv, buildCanyonEnv } from '../studio/src/environments.js';
import { auditCharacterGlb, parseGlbMesh } from './polish-character-glbs.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const arteryRoot = path.resolve(__dirname, '..');

function m4Identity() {
  return [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
}

function m4Mul(a, b) {
  const out = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) {
    const b0 = b[c * 4], b1 = b[c * 4 + 1], b2 = b[c * 4 + 2], b3 = b[c * 4 + 3];
    out[c * 4]     = a[0] * b0 + a[4] * b1 + a[8]  * b2 + a[12] * b3;
    out[c * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9]  * b2 + a[13] * b3;
    out[c * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
    out[c * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
  }
  return out;
}

function m4FromTRS(t = [0, 0, 0], q = [0, 0, 0, 1], s = [1, 1, 1]) {
  const [x, y, z, w] = q;
  const x2 = x + x, y2 = y + y, z2 = z + z;
  const xx = x * x2, xy = x * y2, xz = x * z2;
  const yy = y * y2, yz = y * z2, zz = z * z2;
  const wx = w * x2, wy = w * y2, wz = w * z2;
  const [sx, sy, sz] = s;
  return [
    (1 - (yy + zz)) * sx, (xy + wz) * sx,       (xz - wy) * sx,       0,
    (xy - wz) * sy,       (1 - (xx + zz)) * sy, (yz + wx) * sy,       0,
    (xz + wy) * sz,       (yz - wx) * sz,       (1 - (xx + yy)) * sz, 0,
    t[0],                 t[1],                 t[2],                 1,
  ];
}

function xformPt(m, p) {
  return [
    m[0] * p[0] + m[4] * p[1] + m[8]  * p[2] + m[12],
    m[1] * p[0] + m[5] * p[1] + m[9]  * p[2] + m[13],
    m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14],
  ];
}

function sub3(a, b) { return [a[0] - b[0], a[1] - b[1], a[2] - b[2]]; }
function dot3(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function cross3(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

export function extractGlbTriangles(glbPath, worldOffset = [0, 0, 0], prefix = '') {
  const buf = fs.readFileSync(glbPath);
  if (buf.readUInt32LE(0) !== 0x46546c67) {
    throw new Error(`Invalid GLB header: ${glbPath}`);
  }
  const jsonLen = buf.readUInt32LE(12);
  const gltf = JSON.parse(buf.toString('utf8', 20, 20 + jsonLen));
  const binOffset = 20 + jsonLen + 8;
  const bin = buf.subarray(binOffset);

  function readAccessor(accIdx) {
    if (accIdx === undefined || accIdx === null) return null;
    const acc = gltf.accessors[accIdx];
    const bv = gltf.bufferViews[acc.bufferView];
    const byteOffset = (bv.byteOffset || 0) + (acc.byteOffset || 0);
    const comps = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[acc.type];
    const stride = bv.byteStride || (comps * (acc.componentType === 5126 ? 4 : acc.componentType === 5125 ? 4 : 2));
    const out = [];
    for (let i = 0; i < acc.count; i++) {
      const base = byteOffset + i * stride;
      const item = [];
      for (let c = 0; c < comps; c++) {
        if (acc.componentType === 5126) item.push(bin.readFloatLE(base + c * 4));
        else if (acc.componentType === 5125) item.push(bin.readUInt32LE(base + c * 4));
        else if (acc.componentType === 5123) item.push(bin.readUInt16LE(base + c * 2));
        else if (acc.componentType === 5121) item.push(bin.readUInt8(base + c));
      }
      out.push(comps === 1 ? item[0] : item);
    }
    return out;
  }

  const tris = [];
  const rootMat = m4FromTRS(worldOffset, [0, 0, 0, 1], [1, 1, 1]);

  function visitNode(nodeIdx, parentMat) {
    const node = gltf.nodes[nodeIdx];
    const localMat = node.matrix
      ? node.matrix
      : m4FromTRS(node.translation, node.rotation, node.scale);
    const worldMat = m4Mul(parentMat, localMat);
    const nodeName = prefix + (node.name || `node_${nodeIdx}`);

    if (node.mesh !== undefined) {
      const mesh = gltf.meshes[node.mesh];
      for (let pi = 0; pi < mesh.primitives.length; pi++) {
        const prim = mesh.primitives[pi];
        if (prim.mode !== undefined && prim.mode !== 4) continue;
        const pos = readAccessor(prim.attributes.POSITION);
        const uvs = readAccessor(prim.attributes.TEXCOORD_0);
        const idx = prim.indices !== undefined
          ? readAccessor(prim.indices)
          : pos.map((_, i) => i);
        const matName = prim.material !== undefined && gltf.materials?.[prim.material]
          ? (gltf.materials[prim.material].name || `mat_${prim.material}`)
          : 'default';

        for (let t = 0; t + 2 < idx.length; t += 3) {
          const i0 = idx[t], i1 = idx[t + 1], i2 = idx[t + 2];
          const p0 = xformPt(worldMat, pos[i0]);
          const p1 = xformPt(worldMat, pos[i1]);
          const p2 = xformPt(worldMat, pos[i2]);
          const u0 = uvs ? uvs[i0] : null;
          const u1 = uvs ? uvs[i1] : null;
          const u2 = uvs ? uvs[i2] : null;
          pushTri(tris, `${nodeName}#${pi}`, matName, p0, p1, p2, u0, u1, u2);
        }
      }
    }
    if (node.children) {
      for (const ch of node.children) visitNode(ch, worldMat);
    }
  }

  const scene = gltf.scenes?.[gltf.scene ?? 0] || { nodes: [] };
  for (const nIdx of scene.nodes) visitNode(nIdx, rootMat);
  return tris;
}

export function pushTri(tris, groupId, matName, p0, p1, p2, u0 = null, u1 = null, u2 = null) {
  const e1 = sub3(p1, p0);
  const e2 = sub3(p2, p0);
  const cr = cross3(e1, e2);
  const len = Math.hypot(cr[0], cr[1], cr[2]);
  if (len < 1e-7) return;
  const area = len * 0.5;
  const n = [cr[0] / len, cr[1] / len, cr[2] / len];
  const d = dot3(n, p0);
  const min = [
    Math.min(p0[0], p1[0], p2[0]),
    Math.min(p0[1], p1[1], p2[1]),
    Math.min(p0[2], p1[2], p2[2]),
  ];
  const max = [
    Math.max(p0[0], p1[0], p2[0]),
    Math.max(p0[1], p1[1], p2[1]),
    Math.max(p0[2], p1[2], p2[2]),
  ];
  tris.push({ groupId, matName, p: [p0, p1, p2], uv: u0 && u1 && u2 ? [u0, u1, u2] : null, n, d, area, min, max });
}

function planeBasis(n) {
  const ref = Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const u = cross3(ref, n);
  const ul = Math.hypot(u[0], u[1], u[2]) || 1;
  u[0] /= ul; u[1] /= ul; u[2] /= ul;
  const v = cross3(n, u);
  return [u, v];
}

function polyArea2D(poly) {
  if (poly.length < 3) return 0;
  let s = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return Math.abs(s) * 0.5;
}

// Clip subject polygon against CCW clip triangle in 2D (Sutherland-Hodgman)
function clipPoly2D(subj, clip) {
  let cSign = 0;
  for (let i = 0; i < clip.length; i++) {
    const a = clip[i], b = clip[(i + 1) % clip.length];
    cSign += a[0] * b[1] - b[0] * a[1];
  }
  const ccwClip = cSign >= 0 ? clip : [...clip].reverse();

  let out = subj;
  for (let i = 0; i < ccwClip.length; i++) {
    const A = ccwClip[i];
    const B = ccwClip[(i + 1) % ccwClip.length];
    const ex = B[0] - A[0], ey = B[1] - A[1];
    const inside = (P) => ex * (P[1] - A[1]) - ey * (P[0] - A[0]) >= -1e-6;
    const intersect = (S, E) => {
      const dx = E[0] - S[0], dy = E[1] - S[1];
      const denom = ex * dy - ey * dx;
      if (Math.abs(denom) < 1e-10) return S;
      const t = (ex * (A[1] - S[1]) - ey * (A[0] - S[0])) / denom;
      return [S[0] + t * dx, S[1] + t * dy];
    };
    const inp = out;
    out = [];
    if (!inp.length) break;
    let S = inp[inp.length - 1];
    for (const E of inp) {
      if (inside(E)) {
        if (!inside(S)) out.push(intersect(S, E));
        out.push(E);
      } else if (inside(S)) {
        out.push(intersect(S, E));
      }
      S = E;
    }
  }
  return out;
}

export function scanCoplanarOverlaps(tris, opts = {}) {
  const planeEps = opts.planeEps ?? 0.012;       // 12mm depth-fighting window
  const minArea  = opts.minOverlapArea ?? 0.004; // 40 cm^2 (6.3cm x 6.3cm)
  const normalCos = opts.normalCos ?? 0.996;
  const aabbPad = planeEps * 1.5;

  const pairMap = new Map();

  for (let i = 0; i < tris.length; i++) {
    const A = tris[i];
    if (A.area < minArea * 0.5) continue;
    for (let j = i + 1; j < tris.length; j++) {
      const B = tris[j];
      if (A.groupId === B.groupId) continue;
      if (B.area < minArea * 0.5) continue;
      if (
        A.max[0] + aabbPad < B.min[0] || B.max[0] + aabbPad < A.min[0] ||
        A.max[1] + aabbPad < B.min[1] || B.max[1] + aabbPad < A.min[1] ||
        A.max[2] + aabbPad < B.min[2] || B.max[2] + aabbPad < A.min[2]
      ) {
        continue;
      }
      if (dot3(A.n, B.n) < normalCos) continue;
      const planeDiff = Math.abs(A.d - B.d);
      if (planeDiff > planeEps) continue;

      const [u, v] = planeBasis(A.n);
      const polyA = A.p.map((pt) => [dot3(pt, u), dot3(pt, v)]);
      const polyB = B.p.map((pt) => [dot3(pt, u), dot3(pt, v)]);
      const clipped = clipPoly2D(polyA, polyB);
      const ovArea = polyArea2D(clipped);
      if (ovArea >= minArea) {
        const key = [A.groupId, B.groupId].sort().join(' <-> ');
        const prev = pairMap.get(key);
        if (!prev) {
          pairMap.set(key, {
            pair: key,
            mats: `${A.matName} vs ${B.matName}`,
            normal: A.n.map((v) => Number(v.toFixed(3))),
            planeD: Number(A.d.toFixed(4)),
            minPlaneDiff: Number(planeDiff.toFixed(5)),
            totalOverlapArea: ovArea,
          });
        } else {
          prev.totalOverlapArea += ovArea;
          prev.minPlaneDiff = Math.min(prev.minPlaneDiff, Number(planeDiff.toFixed(5)));
        }
      }
    }
  }
  return Array.from(pairMap.values()).sort((a, b) => b.totalOverlapArea - a.totalOverlapArea);
}

export function scanUvStretch(tris, maxAspectRatio = 14.0) {
  const issues = new Map();
  for (const T of tris) {
    if (!T.uv || !T.matName.startsWith('tex_') || T.area < 0.02) continue;
    const ratios = [];
    for (let k = 0; k < 3; k++) {
      const pA = T.p[k], pB = T.p[(k + 1) % 3];
      const uA = T.uv[k], uB = T.uv[(k + 1) % 3];
      const wLen = Math.hypot(pB[0] - pA[0], pB[1] - pA[1], pB[2] - pA[2]);
      const uvLen = Math.hypot(uB[0] - uA[0], uB[1] - uA[1]);
      if (wLen > 0.08) {
        if (uvLen < 1e-5) {
          ratios.push(999);
        } else {
          ratios.push(wLen / uvLen);
        }
      }
    }
    if (ratios.length >= 2) {
      const minR = Math.min(...ratios);
      const maxR = Math.max(...ratios);
      const aniso = maxR / Math.max(1e-5, minR);
      if (aniso > maxAspectRatio) {
        const prev = issues.get(T.groupId);
        if (!prev || aniso > prev.maxAnisotropy) {
          issues.set(T.groupId, {
            groupId: T.groupId,
            matName: T.matName,
            maxAnisotropy: Number(aniso.toFixed(2)),
          });
        }
      }
    }
  }
  return Array.from(issues.values());
}

/**
 * Deterministic 2-axis orthographic ray-opacity & see-through hole scanner (`front_XY` along Z, `side_ZY` along X).
 * Catches AI 3D blind-axis tunnels (e.g. hollow altar pedestals), torn UV-seam decimation cracks, and missing back/side walls:
 *   1. Flood-fills exterior air from the 1-cell padded border of an N x N silhouette raster to count unreachable interior see-through holes.
 *   2. When `solidCore: true` (altars, plinths, pedestals, obelisks, solid blocks), also verifies the central core region
 *      (`[coreU0..coreU1] x [coreV0..coreV1]` within the evaluated vertical band) is >= `minCoreFill` opaque on BOTH axes!
 */
export function scanSeeThroughHoles(tris, opts = {}) {
  const {
    gridSize = 64,
    minYFrac = 0.0,
    maxYFrac = 1.0,
    solidCore = false,
    coreU = [0.24, 0.76],
    coreV = [0.08, 0.86],
    maxEnclosedHoleRatio = 0.015,
    minCoreFill = 0.96,
  } = opts;

  if (!tris || tris.length === 0) {
    return { ok: false, views: {}, defects: ['empty triangle list'] };
  }

  let minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9, minZ = 1e9, maxZ = -1e9;
  for (const T of tris) {
    for (const p of T.p) {
      if (p[0] < minX) minX = p[0]; if (p[0] > maxX) maxX = p[0];
      if (p[1] < minY) minY = p[1]; if (p[1] > maxY) maxY = p[1];
      if (p[2] < minZ) minZ = p[2]; if (p[2] > maxZ) maxZ = p[2];
    }
  }
  const spanY = Math.max(1e-4, maxY - minY);
  const yLo = minY + spanY * minYFrac;
  const yHi = minY + spanY * maxYFrac;
  const bandY = Math.max(1e-4, yHi - yLo);

  const views = {};
  const defects = [];

  for (const [viewName, uAx, uMin, uMax] of [
    ['front_XY', 0, minX, maxX],
    ['side_ZY',  2, minZ, maxZ],
  ]) {
    const N = gridSize;
    const spanU = Math.max(1e-4, uMax - uMin);
    const grid = new Uint8Array(N * N);

    for (const T of tris) {
      const u0 = ((T.p[0][uAx] - uMin) / spanU) * N;
      const v0 = ((T.p[0][1]   - yLo)  / bandY) * N;
      const u1 = ((T.p[1][uAx] - uMin) / spanU) * N;
      const v1 = ((T.p[1][1]   - yLo)  / bandY) * N;
      const u2 = ((T.p[2][uAx] - uMin) / spanU) * N;
      const v2 = ((T.p[2][1]   - yLo)  / bandY) * N;

      const iu0 = Math.max(0, Math.floor(Math.min(u0, u1, u2)));
      const iu1 = Math.min(N - 1, Math.ceil(Math.max(u0, u1, u2)));
      const iv0 = Math.max(0, Math.floor(Math.min(v0, v1, v2)));
      const iv1 = Math.min(N - 1, Math.ceil(Math.max(v0, v1, v2)));
      if (iu0 > iu1 || iv0 > iv1) continue;

      const det = (u1 - u0) * (v2 - v0) - (u2 - u0) * (v1 - v0);
      if (Math.abs(det) < 1e-6) continue;
      const invDet = 1.0 / det;

      for (let iv = iv0; iv <= iv1; iv++) {
        const py = iv + 0.5;
        for (let iu = iu0; iu <= iu1; iu++) {
          if (grid[iv * N + iu]) continue;
          const px = iu + 0.5;
          const w1 = ((px - u0) * (v2 - v0) - (u2 - u0) * (py - v0)) * invDet;
          const w2 = ((u1 - u0) * (py - v0) - (px - u0) * (v1 - v0)) * invDet;
          const w0 = 1.0 - w1 - w2;
          if (w0 >= -1e-4 && w1 >= -1e-4 && w2 >= -1e-4) {
            grid[iv * N + iu] = 1;
          }
        }
      }
    }

    // Flood-fill exterior air from a 1-cell padded (N+2) x (N+2) frame
    const P = N + 2;
    const ext = new Uint8Array(P * P);
    const q = new Int32Array(P * P);
    let qHead = 0, qTail = 0;
    ext[0] = 1;
    q[qTail++] = 0;
    while (qHead < qTail) {
      const idx = q[qHead++];
      const pv = (idx / P) | 0;
      const pu = idx - pv * P;
      for (const [du, dv] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nu = pu + du, nv = pv + dv;
        if (nu < 0 || nu >= P || nv < 0 || nv >= P) continue;
        const nIdx = nv * P + nu;
        if (ext[nIdx]) continue;
        if (nu >= 1 && nu <= N && nv >= 1 && nv <= N && grid[(nv - 1) * N + (nu - 1)] === 1) continue;
        ext[nIdx] = 1;
        q[qTail++] = nIdx;
      }
    }

    let filledCells = 0;
    let enclosedHoles = 0;
    for (let iv = 0; iv < N; iv++) {
      for (let iu = 0; iu < N; iu++) {
        if (grid[iv * N + iu]) {
          filledCells++;
        } else if (!ext[(iv + 1) * P + (iu + 1)]) {
          enclosedHoles++;
        }
      }
    }
    const totalInterior = Math.max(1, filledCells + enclosedHoles);
    const enclosedHoleRatio = enclosedHoles / totalInterior;

    let coreFilled = 0, coreTotal = 0;
    const cu0 = Math.floor(coreU[0] * N), cu1 = Math.ceil(coreU[1] * N);
    const cv0 = Math.floor(coreV[0] * N), cv1 = Math.ceil(coreV[1] * N);
    for (let iv = Math.max(0, cv0); iv < Math.min(N, cv1); iv++) {
      for (let iu = Math.max(0, cu0); iu < Math.min(N, cu1); iu++) {
        coreTotal++;
        if (grid[iv * N + iu]) coreFilled++;
      }
    }
    const coreFillRatio = coreFilled / Math.max(1, coreTotal);

    views[viewName] = {
      filledCells,
      enclosedHoles,
      enclosedHoleRatio: Number(enclosedHoleRatio.toFixed(4)),
      coreFillRatio: Number(coreFillRatio.toFixed(4)),
    };

    if (enclosedHoleRatio > maxEnclosedHoleRatio) {
      defects.push(`${viewName} enclosed see-through holes ${(enclosedHoleRatio * 100).toFixed(1)}% > ${(maxEnclosedHoleRatio * 100).toFixed(1)}% (${enclosedHoles} cells)`);
    }
    if (solidCore && coreFillRatio < minCoreFill) {
      defects.push(`${viewName} solid-core opacity ${(coreFillRatio * 100).toFixed(1)}% < ${(minCoreFill * 100).toFixed(1)}% (open arch/tunnel gap)`);
    }
  }

  return { ok: defects.length === 0, views, defects };
}

// Helper for procedural `[cx, cy, cz, sx, sy, sz]` box rigs (matching League of Light stage props)
function addBoxesToTris(tris, rigName, matName, boxes, worldOffset = [0, 0, 0], uvScale = 0.32, legacyUnitUv = false) {
  const faces = [
    { n: [ 1, 0, 0], v: [[1,-1,-1],[1, 1,-1],[1, 1, 1],[1,-1,-1],[1, 1, 1],[1,-1, 1]], axes: [2, 1] },
    { n: [-1, 0, 0], v: [[-1,-1, 1],[-1, 1, 1],[-1, 1,-1],[-1,-1, 1],[-1, 1,-1],[-1,-1,-1]], axes: [2, 1] },
    { n: [ 0, 1, 0], v: [[-1, 1,-1],[-1, 1, 1],[ 1, 1, 1],[-1, 1,-1],[ 1, 1, 1],[ 1, 1,-1]], axes: [0, 2] },
    { n: [ 0,-1, 0], v: [[-1,-1, 1],[-1,-1,-1],[ 1,-1,-1],[-1,-1, 1],[ 1,-1,-1],[ 1,-1, 1]], axes: [0, 2] },
    { n: [ 0, 0, 1], v: [[-1,-1, 1],[ 1,-1, 1],[ 1, 1, 1],[-1,-1, 1],[ 1, 1, 1],[-1, 1, 1]], axes: [0, 1] },
    { n: [ 0, 0,-1], v: [[ 1,-1,-1],[-1,-1,-1],[-1, 1,-1],[ 1,-1,-1],[-1, 1,-1],[ 1, 1,-1]], axes: [0, 1] },
  ];
  const unitUvs = [[0,0],[1,0],[1,1],[0,0],[1,1],[0,1]];
  boxes.forEach(([cx, cy, cz, sx, sy, sz], bi) => {
    const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
    for (const f of faces) {
      const pts = [];
      const uvs = [];
      for (let k = 0; k < 6; k++) {
        const c = f.v[k];
        const p = [
          worldOffset[0] + cx + c[0] * hx,
          worldOffset[1] + cy + c[1] * hy,
          worldOffset[2] + cz + c[2] * hz,
        ];
        pts.push(p);
        if (legacyUnitUv) {
          uvs.push(unitUvs[k]);
        } else {
          uvs.push([p[f.axes[0]] * uvScale, p[f.axes[1]] * uvScale]);
        }
      }
      pushTri(tris, `${rigName}_${matName}_${bi}`, matName, pts[0], pts[1], pts[2], uvs[0], uvs[1], uvs[2]);
      pushTri(tris, `${rigName}_${matName}_${bi}`, matName, pts[3], pts[4], pts[5], uvs[3], uvs[4], uvs[5]);
    }
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const modelsDir = path.join(arteryRoot, 'studio', 'assets', 'models');
  let totalErrors = 0;

  // 1. Audit individual architectural & weapon GLBs
  const glbSpecs = [
    { file: 'military_bridge.glb',   eps: 0.012, minArea: 0.004, checkUv: true },
    { file: 'military_barracks.glb', eps: 0.012, minArea: 0.004, checkUv: true,  checkHoles: { maxEnclosedHoleRatio: 0.02 } },
    { file: 'demon_castle.glb',      eps: 0.012, minArea: 0.004, checkUv: true,  checkHoles: { maxEnclosedHoleRatio: 0.02 } },
    { file: 'tank.glb',              eps: 0.012, minArea: 0.002, checkUv: false, checkHoles: { maxEnclosedHoleRatio: 0.015 } },
    { file: 'slot_machine.glb',      eps: 0.008, minArea: 0.0015, checkUv: false, checkHoles: { solidCore: true, maxYFrac: 0.85, coreU: [0.28, 0.62], minCoreFill: 0.88 } },
    { file: 'assault_rifle.glb',     eps: 0.0012, minArea: 0.00015, checkUv: false },
    { file: 'hell_cleaver.glb',      eps: 0.0015, minArea: 0.00025, checkUv: false },
  ];

  for (const spec of glbSpecs) {
    const full = path.join(modelsDir, spec.file);
    if (!fs.existsSync(full)) continue;
    const tris = extractGlbTriangles(full);
    const overlaps = scanCoplanarOverlaps(tris, { planeEps: spec.eps, minOverlapArea: spec.minArea });
    const uvIssues = spec.checkUv ? scanUvStretch(tris) : [];
    const holeAudit = spec.checkHoles ? scanSeeThroughHoles(tris, spec.checkHoles) : { ok: true, defects: [] };
    if (overlaps.length || uvIssues.length || !holeAudit.ok) {
      totalErrors += overlaps.length + uvIssues.length + holeAudit.defects.length;
      console.error(`FAIL ${spec.file}: ${overlaps.length} coplanar overlaps, ${uvIssues.length} UV-stretch issues, ${holeAudit.defects.length} see-through hole defects`);
      for (const o of overlaps) {
        console.error(`  [coplanar] ${o.pair} (${o.mats}) n=${JSON.stringify(o.normal)} d=${o.planeD} diff=${o.minPlaneDiff}m area=${o.totalOverlapArea.toFixed(3)}m^2`);
      }
      for (const u of uvIssues) {
        console.error(`  [uv-stretch] ${u.groupId} (${u.matName}) anisotropy=${u.maxAnisotropy}:1`);
      }
      for (const hd of holeAudit.defects) {
        console.error(`  [see-through] ${hd}`);
      }
    } else {
      console.log(`PASS ${spec.file}: ${tris.length} tris, 0 coplanar overlaps, 0 UV-stretch issues, 0 see-through holes`);
    }
  }

  // 2. Audit Cross-GLB World Fortress + Overpass Assembly (Bridge @ 0, Barracks @ -34.2, Castle @ +34.2)
  const worldTris = [
    ...extractGlbTriangles(path.join(modelsDir, 'military_bridge.glb'), [0, 0, 0], 'bridge:'),
    ...extractGlbTriangles(path.join(modelsDir, 'military_barracks.glb'), [-34.2, 0, 0], 'barracks:'),
    ...extractGlbTriangles(path.join(modelsDir, 'demon_castle.glb'), [34.2, 0, 0], 'castle:'),
  ];
  const worldOverlaps = scanCoplanarOverlaps(worldTris, { planeEps: 0.014, minOverlapArea: 0.01 });
  if (worldOverlaps.length) {
    totalErrors += worldOverlaps.length;
    console.error(`FAIL world_overpass_assembly: ${worldOverlaps.length} cross-GLB coplanar overlaps`);
    for (const o of worldOverlaps) {
      console.error(`  [world-coplanar] ${o.pair} (${o.mats}) n=${JSON.stringify(o.normal)} d=${o.planeD} diff=${o.minPlaneDiff}m area=${o.totalOverlapArea.toFixed(3)}m^2`);
    }
  } else {
    console.log(`PASS world_overpass_assembly: ${worldTris.length} tris, 0 cross-GLB coplanar overlaps`);
  }

  // 2B. Audit Artery Studio Blood-extruded 360° Environments (`buildOverpassEnv` & `buildCanyonEnv`)
  const wasmPath = path.join(arteryRoot, 'studio', 'assets', 'artery.wasm');
  if (fs.existsSync(wasmPath)) {
    const { instance } = await WebAssembly.instantiate(fs.readFileSync(wasmPath), {});
    const blood = new ArteryBloodEngine(instance);
    for (const [envName, builder] of [
      ['studio_slice01_overpass_env', (b) => buildOverpassEnv(b, [])],
      ['studio_slice02_canyon_env',   (b) => buildCanyonEnv(b)],
    ]) {
      const envTris = [];
      let callIdx = 0;
      const wrappedBlood = {
        extrudePolygonGroup(poly, y0, y1, uvScale, mat, baseCol, opts) {
          const g = blood.extrudePolygonGroup(poly, y0, y1, uvScale, mat, baseCol, opts);
          const gid = `${envName}_${mat}_${callIdx++}`;
          for (let v = 0; v + 2 < g.vertexCount; v += 3) {
            const p0 = [g.positions[v * 3], g.positions[v * 3 + 1], g.positions[v * 3 + 2]];
            const p1 = [g.positions[(v + 1) * 3], g.positions[(v + 1) * 3 + 1], g.positions[(v + 1) * 3 + 2]];
            const p2 = [g.positions[(v + 2) * 3], g.positions[(v + 2) * 3 + 1], g.positions[(v + 2) * 3 + 2]];
            const u0 = [g.uvs[v * 2], g.uvs[v * 2 + 1]];
            const u1 = [g.uvs[(v + 1) * 2], g.uvs[(v + 1) * 2 + 1]];
            const u2 = [g.uvs[(v + 2) * 2], g.uvs[(v + 2) * 2 + 1]];
            pushTri(envTris, gid, mat, p0, p1, p2, u0, u1, u2);
          }
          return g;
        },
      };
      builder(wrappedBlood);
      const envOv = scanCoplanarOverlaps(envTris, { planeEps: 0.012, minOverlapArea: 0.02 });
      if (envOv.length) {
        totalErrors += envOv.length;
        console.error(`FAIL ${envName}: ${envOv.length} coplanar overlaps`);
        for (const o of envOv) {
          console.error(`  [env-coplanar] ${o.pair} (${o.mats}) n=${JSON.stringify(o.normal)} d=${o.planeD} diff=${o.minPlaneDiff}m area=${o.totalOverlapArea.toFixed(3)}m^2`);
        }
      } else {
        console.log(`PASS ${envName}: ${envTris.length} tris, 0 coplanar overlaps`);
      }
    }
  }

  // 3. Audit League of Light procedural Stage 02 Gorge / Slot Machine / Occult props if sibling repo is present
  const lolRendererPath = path.resolve(arteryRoot, '..', 'league-of-light', 'site', 'src', 'renderer.js');
  if (fs.existsSync(lolRendererPath)) {
    const src = fs.readFileSync(lolRendererPath, 'utf8');
    // Verify `makePart` uses world-metric UVs rather than unit `[0,0]..[1,1]` UVs
    if (src.includes('const faceUvs = [[0,0],[1,0],[1,1],[0,0],[1,1],[0,1]]')) {
      totalErrors += 1;
      console.error('FAIL league-of-light/site/src/renderer.js: makePart still uses stretched [0..1] unit box UVs');
    }

    // Parse procedural `this.rigs.<name> = this._uploadGroups([ makePart(...) ])` blocks with balanced brackets
    const procSection = src.split('_buildProceduralStageMeshes() {')[1]?.split('resize() {')[0] || '';
    const parsedRigs = {};
    const rigHeadRe = /this\.rigs\.(\w+)\s*=\s*this\._uploadGroups\(\[/g;
    let rh;
    while ((rh = rigHeadRe.exec(procSection)) !== null) {
      const rigName = rh[1];
      let depth = 1;
      let pos = rh.index + rh[0].length;
      while (pos < procSection.length && depth > 0) {
        if (procSection[pos] === '[') depth++;
        else if (procSection[pos] === ']') depth--;
        pos++;
      }
      const body = procSection.slice(rh.index + rh[0].length, pos - 1);
      const parts = [];
      const mpRe = /makePart\(\s*'([^']+)'\s*,\s*\[[^\]]+\]\s*,\s*\[/g;
      let mp;
      while ((mp = mpRe.exec(body)) !== null) {
        const mat = mp[1];
        let bDepth = 1;
        let bPos = mp.index + mp[0].length;
        while (bPos < body.length && bDepth > 0) {
          if (body[bPos] === '[') bDepth++;
          else if (body[bPos] === ']') bDepth--;
          bPos++;
        }
        const boxesStr = body.slice(mp.index + mp[0].length, bPos - 1);
        const afterBoxes = body.slice(bPos, bPos + 32);
        const scaleM = afterBoxes.match(/^\s*,\s*([0-9.]+)/);
        const uvScale = scaleM ? Number(scaleM[1]) : 0.32;
        const boxRegex = /\[\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*\]/g;
        const boxes = [];
        let bm;
        while ((bm = boxRegex.exec(boxesStr)) !== null) {
          boxes.push(bm.slice(1, 7).map(Number));
        }
        parts.push({ mat, boxes, uvScale });
      }
      if (parts.length) parsedRigs[rigName] = parts;
    }

    for (const [rigName, parts] of Object.entries(parsedRigs)) {
      const rTris = [];
      for (const p of parts) {
        addBoxesToTris(rTris, rigName, p.mat, p.boxes, [0, 0, 0], p.uvScale);
      }
      const ov = scanCoplanarOverlaps(rTris, { planeEps: 0.010, minOverlapArea: 0.002 });
      const uv = scanUvStretch(rTris);
      if (ov.length || uv.length) {
        totalErrors += ov.length + uv.length;
        console.error(`FAIL procedural rig ${rigName}: ${ov.length} coplanar overlaps, ${uv.length} UV issues`);
        for (const o of ov) {
          console.error(`  [rig-coplanar] ${o.pair} (${o.mats}) n=${JSON.stringify(o.normal)} d=${o.planeD} diff=${o.minPlaneDiff}m area=${o.totalOverlapArea.toFixed(3)}m^2`);
        }
      } else {
        console.log(`PASS procedural rig ${rigName}: ${rTris.length} tris, 0 coplanar overlaps`);
      }
    }

    // Also audit Stage 02 multi-segment Bailey Bridge assembly (4 segments + 2 gorge bumpers)!
    if (parsedRigs.baileySegment && parsedRigs.gorgeBumper) {
      const stage2Tris = [];
      const segCenters = [-4.95, -1.65, 1.65, 4.95];
      segCenters.forEach((sx, idx) => {
        for (const p of parsedRigs.baileySegment) {
          addBoxesToTris(stage2Tris, `bailey${idx}`, p.mat, p.boxes, [sx, 0, 0], p.uvScale);
        }
      });
      // Extract bumper X offset from `_drawStageProps`
      const bumpMatch = src.match(/m4Trans\(this\.stagePropMat,\s*-([0-9.]+),\s*0,\s*0\);\s*this\._drawRigPass\(this\.rigs\.gorgeBumper/);
      const bumpX = bumpMatch ? Number(bumpMatch[1]) : 6.76;
      for (const sgn of [-1, 1]) {
        for (const p of parsedRigs.gorgeBumper) {
          addBoxesToTris(stage2Tris, `bumper_${sgn}`, p.mat, p.boxes, [sgn * bumpX, 0, 0], p.uvScale);
        }
      }
      const s2Ov = scanCoplanarOverlaps(stage2Tris, { planeEps: 0.012, minOverlapArea: 0.003 });
      if (s2Ov.length) {
        totalErrors += s2Ov.length;
        console.error(`FAIL stage2_gorge_assembly: ${s2Ov.length} coplanar overlaps`);
        for (const o of s2Ov) {
          console.error(`  [stage2-coplanar] ${o.pair} (${o.mats}) n=${JSON.stringify(o.normal)} d=${o.planeD} diff=${o.minPlaneDiff}m area=${o.totalOverlapArea.toFixed(3)}m^2`);
        }
      } else {
        console.log(`PASS stage2_gorge_assembly: ${stage2Tris.length} tris, 0 coplanar overlaps`);
      }
    }
  }

  if (totalErrors > 0) {
    console.error(`\nArtery Geometry Audit FAILED with ${totalErrors} surface/UV defect(s).`);
    process.exit(1);
  }

  // 4. Audit All 6 Skinned Character & Vehicle GLBs (0 double-sided paper fins, 0 character split-normal shards, PS2 poly cap, 0 Marine dorsal back-rifle)
  const unitSpecs = [
    { file: 'marine.glb',        isChar: true,  maxTris: 9000, checkBackRifle: true },
    { file: 'hellbrute.glb',     isChar: true,  maxTris: 9000, checkBackRifle: false },
    { file: 'gore_stalker.glb',  isChar: true,  maxTris: 7500, checkBackRifle: false },
    { file: 'demon_warlock.glb', isChar: true,  maxTris: 9000, checkBackRifle: false },
    { file: 'arch_demon.glb',    isChar: true,  maxTris: 9200, checkBackRifle: false },
    { file: 'tank.glb',          isChar: false, maxTris: 12000, checkBackRifle: false },
  ];
  for (const us of unitSpecs) {
    const full = path.join(modelsDir, us.file);
    if (!fs.existsSync(full)) continue;
    const rep = auditCharacterGlb(full);
    const errs = [];
    if (rep.dupDoubleSided > 0) errs.push(`${rep.dupDoubleSided} double-sided fin triangles`);
    if (rep.zeroArea > 0) errs.push(`${rep.zeroArea} degenerate triangles`);
    if (us.isChar && rep.splitNormalVerts > 0) errs.push(`${rep.splitNormalVerts} split-normal faceted vertices`);
    if (rep.tris > us.maxTris) errs.push(`${rep.tris} tris exceeds PS2 cap ${us.maxTris}`);
    if (us.checkBackRifle) {
      const m = parseGlbMesh(full);
      const backRifleProtrusions = m.pos.filter(([x, y, z]) =>
        (y >= 0.78 && y <= 1.64 && z < -0.220) ||
        (y > 1.64 && y <= 1.82 && x < -0.19 && z < -0.16) ||
        (y >= 0.76 && y <= 1.06 && x > 0.34 && z < -0.16),
      ).length;
      if (backRifleProtrusions > 0) {
        errs.push(`${backRifleProtrusions} dorsal back-rifle overhang vertices remain`);
      }
    }
    if (errs.length) {
      totalErrors += errs.length;
      console.error(`FAIL ${us.file}: ${errs.join(', ')}`);
    } else {
      console.log(`PASS ${us.file}: ${rep.tris} tris, 0 double-sided fins, ${rep.splitNormalVerts} split-normal verts`);
    }
  }

  if (totalErrors > 0) {
    console.error(`\nArtery Character & Geometry Audit FAILED with ${totalErrors} defect(s).`);
    process.exit(1);
  }
  console.log('\nArtery Geometry Audit PASSED: 0 coplanar z-fighting overlaps, 0 stretched UVs, 0 character fin/normal shards.');
}
