// Binary GLB loader preserving UVs, smooth normals, material texture bindings,
// canonical +X forward alignment for Hunyuan3D sculpts, and procedural M4 Tactical Carbine mesh.

const COMP_READERS = {
  5120: (dv, o) => dv.getInt8(o) / 127,
  5121: (dv, o) => dv.getUint8(o) / 255,
  5122: (dv, o) => dv.getInt16(o, true) / 32767,
  5123: (dv, o) => dv.getUint16(o, true),
  5125: (dv, o) => dv.getUint32(o, true),
  5126: (dv, o) => dv.getFloat32(o, true),
};
const COMP_BYTES = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const TYPE_COUNT = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

function mat4Id() { return [1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1]; }
function mat4Mul(a, b) {
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++)
      o[c*4+r] = a[r]*b[c*4] + a[4+r]*b[c*4+1] + a[8+r]*b[c*4+2] + a[12+r]*b[c*4+3];
  return o;
}
function nodeMat(n) {
  if (n.matrix) return n.matrix;
  const t = n.translation || [0,0,0], r = n.rotation || [0,0,0,1], s = n.scale || [1,1,1];
  const [x,y,z,w] = r;
  const x2=x+x, y2=y+y, z2=z+z;
  const xx=x*x2, xy=x*y2, xz=x*z2, yy=y*y2, yz=y*z2, zz=z*z2;
  const wx=w*x2, wy=w*y2, wz=w*z2;
  return [
    (1-(yy+zz))*s[0], (xy+wz)*s[0], (xz-wy)*s[0], 0,
    (xy-wz)*s[1], (1-(xx+zz))*s[1], (yz+wx)*s[1], 0,
    (xz+wy)*s[2], (yz-wx)*s[2], (1-(xx+yy))*s[2], 0,
    t[0], t[1], t[2], 1,
  ];
}
function xfP(m, p) {
  return [m[0]*p[0]+m[4]*p[1]+m[8]*p[2]+m[12], m[1]*p[0]+m[5]*p[1]+m[9]*p[2]+m[13], m[2]*p[0]+m[6]*p[1]+m[10]*p[2]+m[14]];
}
function xfN(m, n) {
  const x=m[0]*n[0]+m[4]*n[1]+m[8]*n[2], y=m[1]*n[0]+m[5]*n[1]+m[9]*n[2], z=m[2]*n[0]+m[6]*n[1]+m[10]*n[2];
  const l = Math.hypot(x,y,z) || 1;
  return [x/l, y/l, z/l];
}
function readAcc(gltf, dv, binStart, idx) {
  const acc = gltf.accessors[idx];
  const bv = gltf.bufferViews[acc.bufferView];
  const nComp = TYPE_COUNT[acc.type];
  const cSz = COMP_BYTES[acc.componentType];
  const stride = bv.byteStride || nComp * cSz;
  const base = binStart + (bv.byteOffset || 0) + (acc.byteOffset || 0);
  const rd = COMP_READERS[acc.componentType];
  const out = new Float32Array(acc.count * nComp);
  for (let i = 0; i < acc.count; i++) {
    const row = base + i * stride;
    for (let c = 0; c < nComp; c++) out[i * nComp + c] = rd(dv, row + c * cSz);
  }
  return { data: out, count: acc.count, nComp };
}

export async function loadRiggedGlb(url, opts = {}) {
  const { rotateZtoX = false, skipPrefixes = [] } = opts;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`GLB load failed: ${url}`);
  const buf = await res.arrayBuffer();
  const dv = new DataView(buf);
  let off = 12, gltf = null, binStart = 0;
  while (off < buf.byteLength) {
    const len = dv.getUint32(off, true);
    const type = dv.getUint32(off + 4, true);
    off += 8;
    if (type === 0x4e4f534a) gltf = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, off, len)));
    else if (type === 0x004e4942) binStart = off;
    off += len;
  }

  const groups = new Map();

  const visit = (idx, parent) => {
    const node = gltf.nodes[idx];
    const world = mat4Mul(parent, nodeMat(node));
    const nname = node.name || 'root';
    if (skipPrefixes.some((pre) => nname.startsWith(pre))) {
      if (node.children) for (const c of node.children) visit(c, world);
      return;
    }
    const bone = nname.includes('__') ? nname.split('__')[0] : 'root';

    if (node.mesh !== undefined) {
      const mesh = gltf.meshes[node.mesh];
      for (const prim of mesh.primitives) {
        const a = prim.attributes;
        if (a.POSITION === undefined) continue;
        const matDef = (prim.material !== undefined && gltf.materials) ? gltf.materials[prim.material] : null;
        const matName = (matDef && matDef.name) ? matDef.name : 'mat_steel';
        const baseCol = (matDef && matDef.pbrMetallicRoughness && matDef.pbrMetallicRoughness.baseColorFactor)
          ? matDef.pbrMetallicRoughness.baseColorFactor : [0.75, 0.75, 0.75, 1];
        const key = `${bone}|${matName}`;
        if (!groups.has(key)) groups.set(key, { bone, mat: matName, baseCol, pos: [], norm: [], uv: [] });
        const g = groups.get(key);

        const pos = readAcc(gltf, dv, binStart, a.POSITION);
        const norm = a.NORMAL !== undefined ? readAcc(gltf, dv, binStart, a.NORMAL) : null;
        const uv = a.TEXCOORD_0 !== undefined ? readAcc(gltf, dv, binStart, a.TEXCOORD_0) : null;
        const idxs = prim.indices !== undefined ? readAcc(gltf, dv, binStart, prim.indices) : null;
        const n = idxs ? idxs.count : pos.count;
        const getI = (k) => idxs ? idxs.data[k] : k;

        const mapVec = (v) => rotateZtoX ? [v[2], v[1], -v[0]] : v;

        for (let k = 0; k < n; k += 3) {
          const i0 = getI(k), i1 = getI(k+1), i2 = getI(k+2);
          const p0 = mapVec(xfP(world, [pos.data[i0*3], pos.data[i0*3+1], pos.data[i0*3+2]]));
          const p1 = mapVec(xfP(world, [pos.data[i1*3], pos.data[i1*3+1], pos.data[i1*3+2]]));
          const p2 = mapVec(xfP(world, [pos.data[i2*3], pos.data[i2*3+1], pos.data[i2*3+2]]));
          const ux = p1[0]-p0[0], uy = p1[1]-p0[1], uz = p1[2]-p0[2];
          const vx = p2[0]-p0[0], vy = p2[1]-p0[1], vz = p2[2]-p0[2];
          let fx = uy*vz-uz*vy, fy = uz*vx-ux*vz, fz = ux*vy-uy*vx;
          const fl = Math.hypot(fx,fy,zVal(fz)) || 1;
          fx/=fl; fy/=fl; fz/=fl;

          for (const [vi, p] of [[i0,p0],[i1,p1],[i2,p2]]) {
            g.pos.push(p[0], p[1], p[2]);
            if (norm) {
              const nn = mapVec(xfN(world, [norm.data[vi*3], norm.data[vi*3+1], norm.data[vi*3+2]]));
              g.norm.push(nn[0], nn[1], nn[2]);
            } else {
              g.norm.push(fx, fy, fz);
            }
            if (uv) g.uv.push(uv.data[vi*2], uv.data[vi*2+1]);
            else g.uv.push(p[0]*0.5, p[2]*0.5);
          }
        }
      }
    }
    if (node.children) for (const c of node.children) visit(c, world);
  };

  const scene = gltf.scenes ? gltf.scenes[gltf.scene || 0] : { nodes: [0] };
  for (const r of scene.nodes || []) visit(r, mat4Id());

  return Array.from(groups.values()).map((g) => ({
    bone: g.bone,
    mat: g.mat,
    baseCol: g.baseCol,
    positions: new Float32Array(g.pos),
    normals: new Float32Array(g.norm),
    uvs: new Float32Array(g.uv),
    vertexCount: g.pos.length / 3,
    triangles: g.pos.length / 9,
  }));
}

function zVal(z) { return z; }

// Place a loaded weapon GLB group list at an exact rest grip origin + orientation!
export function placeWeaponGroups(groups, opts) {
  const {
    bone = 'rifle',
    scale = 1.0,
    rotZRad = 0.0,
    rotYRad = 0.0,
    translate = [0, 0, 0],
  } = opts;
  const cz = Math.cos(rotZRad), sz = Math.sin(rotZRad);
  const cy = Math.cos(rotYRad), sy = Math.sin(rotYRad);

  return groups.map((g) => {
    const pos = new Float32Array(g.positions.length);
    const norm = new Float32Array(g.normals.length);
    for (let i = 0; i < pos.length; i += 3) {
      let x = g.positions[i] * scale;
      let y = g.positions[i + 1] * scale;
      let z = g.positions[i + 2] * scale;
      // 1) rotZ
      let x1 = x * cz - y * sz;
      let y1 = x * sz + y * cz;
      // 2) rotYLocal (+X toward +Z)
      let x2 = x1 * cy - z * sy;
      let z2 = x1 * sy + z * cy;
      pos[i]     = x2 + translate[0];
      pos[i + 1] = y1 + translate[1];
      pos[i + 2] = z2 + translate[2];

      let nx = g.normals[i], ny = g.normals[i + 1], nz = g.normals[i + 2];
      let nx1 = nx * cz - ny * sz;
      let ny1 = nx * sz + ny * cz;
      let nx2 = nx1 * cy - nz * sy;
      let nz2 = nx1 * sy + nz * cy;
      norm[i] = nx2; norm[i + 1] = ny1; norm[i + 2] = nz2;
    }
    return {
      ...g,
      bone,
      positions: pos,
      normals: norm,
    };
  });
}
