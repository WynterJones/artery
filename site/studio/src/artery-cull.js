// Artery Engine SDK v0.5.0 — Zero-GC Frustum Culler & Hardware-Instanced Skinned Crowd Renderer (`artery-cull.js`)
// Provides:
//   1. `ArteryFrustumCuller` — Extracts 6 normalized Gribb-Hartmann frustum planes from `uVP` (0 heap allocs)
//      and culls off-screen unit/prop bounding spheres before shadow & main passes (`stats.culled`).
//   2. `ArteryInstancedCrowdRenderer` — Draws up to 256 independently animated 16-bone Dual-Quaternion
//      skinned characters in ONE `gl.drawArraysInstanced` call per species by streaming poses into a
//      `32 x 256` `RGBA32F` Bone-Palette Texture (`texelFetch`), sustaining 60 FPS on 200+ unit battles!

import { evalArteryCharacterDQsRaw } from './artery-anim.js?v=b5b7ea07f8';

export class ArteryFrustumCuller {
  constructor() {
    // 6 planes * 4 floats (nx, ny, nz, d)
    this.planes = new Float32Array(24);
    this.tested = 0;
    this.culled = 0;
    this.visible = 0;
  }

  resetStats() {
    this.tested = 0;
    this.culled = 0;
    this.visible = 0;
  }

  /**
   * Extracts 6 world-space frustum planes from column-major `vp` (`Float32Array(16)`).
   */
  updateFromVP(vp) {
    const p = this.planes;
    // Left:   row3 + row0
    p[0]  = vp[3]  + vp[0];  p[1]  = vp[7]  + vp[4];  p[2]  = vp[11] + vp[8];  p[3]  = vp[15] + vp[12];
    // Right:  row3 - row0
    p[4]  = vp[3]  - vp[0];  p[5]  = vp[7]  - vp[4];  p[6]  = vp[11] - vp[8];  p[7]  = vp[15] - vp[12];
    // Bottom: row3 + row1
    p[8]  = vp[3]  + vp[1];  p[9]  = vp[7]  + vp[5];  p[10] = vp[11] + vp[9];  p[11] = vp[15] + vp[13];
    // Top:    row3 - row1
    p[12] = vp[3]  - vp[1];  p[13] = vp[7]  - vp[5];  p[14] = vp[11] - vp[9];  p[15] = vp[15] - vp[13];
    // Near:   row3 + row2
    p[16] = vp[3]  + vp[2];  p[17] = vp[7]  + vp[6];  p[18] = vp[11] + vp[10]; p[19] = vp[15] + vp[14];
    // Far:    row3 - row2
    p[20] = vp[3]  - vp[2];  p[21] = vp[7]  - vp[6];  p[22] = vp[11] - vp[10]; p[23] = vp[15] - vp[14];

    for (let i = 0; i < 6; i++) {
      const o = i * 4;
      const invLen = 1.0 / (Math.hypot(p[o], p[o + 1], p[o + 2]) || 1.0);
      p[o]     *= invLen;
      p[o + 1] *= invLen;
      p[o + 2] *= invLen;
      p[o + 3] *= invLen;
    }
  }

  testSphere(x, y, z, radius = 2.4, record = true) {
    if (record) this.tested++;
    const p = this.planes;
    for (let i = 0; i < 24; i += 4) {
      if (p[i] * x + p[i + 1] * y + p[i + 2] * z + p[i + 3] < -radius) {
        if (record) this.culled++;
        return false;
      }
    }
    if (record) this.visible++;
    return true;
  }
}

const CROWD_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNorm;
layout(location=2) in vec2 aUv;
layout(location=5) in vec4 aJoints;
layout(location=6) in vec4 aWeights;

// Per-instance packed world transform:
//   iPose0 = (x, y, z, scale)
//   iPose1 = (cosYaw, sinYaw, boneRow, demonGlow)
layout(location=7) in vec4 iPose0;
layout(location=8) in vec4 iPose1;

uniform mat4 uVP;
uniform sampler2D uCrowdBoneTex;

out vec3 vWorldPos;
out vec3 vNorm;
out vec2 vUv;
flat out float vDemonGlow;

void dqSkinTex(int row, vec3 p, vec3 n, out vec3 outP, out vec3 outN) {
  int j0 = int(aJoints.x + 0.5);
  int j1 = int(aJoints.y + 0.5);
  int j2 = int(aJoints.z + 0.5);
  int j3 = int(aJoints.w + 0.5);

  vec4 qr0 = texelFetch(uCrowdBoneTex, ivec2(j0 * 2,     row), 0);
  vec4 qd0 = texelFetch(uCrowdBoneTex, ivec2(j0 * 2 + 1, row), 0);
  vec4 qr1 = texelFetch(uCrowdBoneTex, ivec2(j1 * 2,     row), 0);
  vec4 qd1 = texelFetch(uCrowdBoneTex, ivec2(j1 * 2 + 1, row), 0);
  vec4 qr2 = texelFetch(uCrowdBoneTex, ivec2(j2 * 2,     row), 0);
  vec4 qd2 = texelFetch(uCrowdBoneTex, ivec2(j2 * 2 + 1, row), 0);
  vec4 qr3 = texelFetch(uCrowdBoneTex, ivec2(j3 * 2,     row), 0);
  vec4 qd3 = texelFetch(uCrowdBoneTex, ivec2(j3 * 2 + 1, row), 0);

  if (dot(qr0, qr1) < 0.0) { qr1 = -qr1; qd1 = -qd1; }
  if (dot(qr0, qr2) < 0.0) { qr2 = -qr2; qd2 = -qd2; }
  if (dot(qr0, qr3) < 0.0) { qr3 = -qr3; qd3 = -qd3; }

  vec4 br = qr0 * aWeights.x + qr1 * aWeights.y + qr2 * aWeights.z + qr3 * aWeights.w;
  vec4 bd = qd0 * aWeights.x + qd1 * aWeights.y + qd2 * aWeights.z + qd3 * aWeights.w;
  float invLen = 1.0 / max(length(br), 1e-6);
  br *= invLen;
  bd *= invLen;

  vec3 rp = p + 2.0 * cross(br.xyz, cross(br.xyz, p) + br.w * p);
  vec3 t  = 2.0 * (br.w * bd.xyz - bd.w * br.xyz + cross(br.xyz, bd.xyz));
  outP = rp + t;
  outN = n + 2.0 * cross(br.xyz, cross(br.xyz, n) + br.w * n);
}

void main() {
  vec3 sp, sn;
  dqSkinTex(int(iPose1.z + 0.5), aPos, aNorm, sp, sn);

  float cy = iPose1.x;
  float sy = iPose1.y;
  float sc = iPose0.w;
  vec3 rotP = vec3(sp.x * cy - sp.z * sy, sp.y, sp.x * sy + sp.z * cy) * sc;
  vec3 rotN = normalize(vec3(sn.x * cy - sn.z * sy, sn.y, sn.x * sy + sn.z * cy));

  vWorldPos = iPose0.xyz + rotP;
  vNorm = rotN;
  vUv = aUv;
  vDemonGlow = iPose1.w;
  gl_Position = uVP * vec4(vWorldPos, 1.0);
}
`;

const CROWD_FS = `#version 300 es
precision highp float;
in vec3 vWorldPos;
in vec3 vNorm;
in vec2 vUv;
flat in float vDemonGlow;

uniform sampler2D uAlbedo;
uniform sampler2D uOrmMap;
uniform float uUseTex;
uniform vec3 uBaseCol;
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform vec3 uCamPos;
uniform vec3 uFogCol;
uniform float uTime;

out vec4 fragColor;

void main() {
  vec3 rawTex = (uUseTex > 0.5) ? texture(uAlbedo, vUv).rgb : vec3(1.0);
  vec3 orm = texture(uOrmMap, vUv).rgb;
  float ao = mix(1.0, orm.r, 0.72);
  float rough = clamp(orm.g, 0.12, 0.96);
  float metal = clamp(orm.b, 0.0, 0.92);

  vec3 albedo = pow(max(rawTex, 0.001), vec3(1.12)) * uBaseCol;
  vec3 N = normalize(vNorm);
  vec3 L = normalize(uSunDir);
  vec3 V = normalize(uCamPos - vWorldPos);
  vec3 H = normalize(L + V);

  float ndl = max(dot(N, L), 0.0);
  float hemi = 0.28 + 0.24 * (N.y * 0.5 + 0.5);
  float specPow = mix(48.0, 8.0, rough);
  float spec = pow(max(dot(N, H), 0.0), specPow) * (0.12 + 0.55 * metal);

  vec3 col = albedo * (hemi * ao + uSunCol * ndl * 0.92) + uSunCol * spec;
  float rim = pow(1.0 - max(dot(N, V), 0.0), 3.4) * (0.35 + 0.65 * ndl);
  col += mix(albedo * 1.35, vec3(1.0, 0.58, 0.24), 0.45) * rim * 0.28;

  if (vDemonGlow > 0.5) {
    float magma = smoothstep(0.55, 0.82, rawTex.r) * smoothstep(0.16, 0.36, rawTex.r - max(rawTex.g, rawTex.b) * 1.15);
    col += vec3(1.0, 0.32, 0.08) * magma * (0.9 + 0.25 * sin(uTime * 5.2 + vWorldPos.x));
  }

  float dist = length(uCamPos - vWorldPos);
  col = mix(col, uFogCol, clamp(smoothstep(28.0, 110.0, dist) * 0.52, 0.0, 0.85));
  col = col / (col + vec3(0.68)) * 1.46;
  fragColor = vec4(pow(max(col, 0.0), vec3(0.94)), 1.0);
}
`;

function compileShader(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    throw new Error(`ArteryCrowdShader: ${gl.getShaderInfoLog(s)}`);
  }
  return s;
}

export class ArteryInstancedCrowdRenderer {
  constructor(gl, maxInstances = 256) {
    this.gl = gl;
    this.maxInstances = maxInstances;

    const p = gl.createProgram();
    gl.attachShader(p, compileShader(gl, gl.VERTEX_SHADER, CROWD_VS));
    gl.attachShader(p, compileShader(gl, gl.FRAGMENT_SHADER, CROWD_FS));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      throw new Error(`ArteryCrowdLink: ${gl.getProgramInfoLog(p)}`);
    }
    this.prog = p;
    this.u = {
      uVP:           gl.getUniformLocation(p, 'uVP'),
      uCrowdBoneTex: gl.getUniformLocation(p, 'uCrowdBoneTex'),
      uAlbedo:       gl.getUniformLocation(p, 'uAlbedo'),
      uOrmMap:       gl.getUniformLocation(p, 'uOrmMap'),
      uUseTex:       gl.getUniformLocation(p, 'uUseTex'),
      uBaseCol:      gl.getUniformLocation(p, 'uBaseCol'),
      uSunDir:       gl.getUniformLocation(p, 'uSunDir'),
      uSunCol:       gl.getUniformLocation(p, 'uSunCol'),
      uCamPos:       gl.getUniformLocation(p, 'uCamPos'),
      uFogCol:       gl.getUniformLocation(p, 'uFogCol'),
      uTime:         gl.getUniformLocation(p, 'uTime'),
    };

    // 32 texels wide (16 bones * 2 vec4s [qr, qd]) x maxInstances rows RGBA32F bone palette texture
    this.boneTexData = new Float32Array(32 * maxInstances * 4);
    this.boneTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.boneTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 32, maxInstances, 0, gl.RGBA, gl.FLOAT, this.boneTexData);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

    // 8 floats per instance (`iPose0` + `iPose1`)
    this.instData = new Float32Array(maxInstances * 8);
    this.instBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.instData.byteLength, gl.DYNAMIC_DRAW);

    this._qrTmp = new Float32Array(64);
    this._qdTmp = new Float32Array(64);
    this._crowdAgents = [];
    this._attachedVaos = new WeakSet();
  }

  /**
   * Builds a deterministic 200-unit animated army vs demon battle formation for Studio Hangar / Bridge stress benchmarking!
   */
  ensureBenchmarkCrowd(count = 200) {
    if (this._crowdAgents.length === count) return this._crowdAgents;
    this._crowdAgents.length = 0;
    const cols = 10;
    const half = Math.floor(count / 2);
    // 100 Marines on West (-X) facing +X vs 100 Demons (Hellbrutes, Gore-Stalkers, Warlocks) on East (+X) facing -X
    for (let i = 0; i < count; i++) {
      const isDemon = i >= half;
      const localIdx = isDemon ? (i - half) : i;
      const row = Math.floor(localIdx / cols);
      const col = localIdx % cols;
      const z = (col - (cols - 1) * 0.5) * 1.38 + ((row & 1) ? 0.34 : -0.34);
      const x = isDemon ? (2.2 + row * 1.65) : (-2.2 - row * 1.65);
      const kind = !isDemon ? 0 : (row % 3 === 0 ? 2 : (row % 3 === 1 ? 3 : 4));
      const states = [1, 2, 3, 4, 5, 7];
      const animState = states[(i * 7 + row) % states.length];
      this._crowdAgents.push({
        id: 1000 + i,
        team: isDemon ? 1 : 0,
        kind,
        alive: true,
        x,
        y: 0,
        z,
        yaw: isDemon ? Math.PI : 0,
        turretYaw: isDemon ? Math.PI : 0,
        scale: isDemon ? (kind === 2 ? 0.96 : 0.94) : 0.98,
        animState,
        animT: (i * 0.17) % 1.0,
        recoil: 0,
        flash: 0,
      });
    }
    return this._crowdAgents;
  }

  _bindInstanceAttribs(vao) {
    if (this._attachedVaos.has(vao)) return;
    const gl = this.gl;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.instBuf);
    gl.enableVertexAttribArray(7);
    gl.vertexAttribPointer(7, 4, gl.FLOAT, false, 32, 0);
    gl.vertexAttribDivisor(7, 1);
    gl.enableVertexAttribArray(8);
    gl.vertexAttribPointer(8, 4, gl.FLOAT, false, 32, 16);
    gl.vertexAttribDivisor(8, 1);
    gl.bindVertexArray(null);
    this._attachedVaos.add(vao);
  }

  /**
   * Renders `agents` grouped by rig in hardware-instanced batches (1 draw call per mesh group!),
   * applying frustum culling first and returning `{ visibleUnits, drawCalls, triangles }`.
   */
  renderCrowd(opts) {
    const {
      agents, timeSec, vp, camPos, lightRig, rigsByKind, textures, ormTextures, defaultOrmTex, whiteTex, culler,
    } = opts;
    const gl = this.gl;
    if (!agents || !agents.length) return { visibleUnits: 0, drawCalls: 0, triangles: 0 };

    // 1. Frustum-cull & evaluate 16-bone Dual Quaternions into `boneTexData` rows
    const buckets = new Map(); // kind -> [rowIdx, ...]
    let row = 0;
    for (let i = 0; i < agents.length && row < this.maxInstances; i++) {
      const u = agents[i];
      if (!u.alive) continue;
      if (culler && !culler.testSphere(u.x, (u.y || 0) + 1.1, u.z, 2.2, true)) {
        continue;
      }
      u.animT = (timeSec * 0.95 + i * 0.13) % 1.0;
      evalArteryCharacterDQsRaw(u, timeSec, this._qrTmp, this._qdTmp);

      const texRowBase = row * 32 * 4;
      for (let b = 0; b < 16; b++) {
        const bo = b * 4;
        const dst = texRowBase + b * 8;
        this.boneTexData[dst]     = this._qrTmp[bo];
        this.boneTexData[dst + 1] = this._qrTmp[bo + 1];
        this.boneTexData[dst + 2] = this._qrTmp[bo + 2];
        this.boneTexData[dst + 3] = this._qrTmp[bo + 3];
        this.boneTexData[dst + 4] = this._qdTmp[bo];
        this.boneTexData[dst + 5] = this._qdTmp[bo + 1];
        this.boneTexData[dst + 6] = this._qdTmp[bo + 2];
        this.boneTexData[dst + 7] = this._qdTmp[bo + 3];
      }

      let list = buckets.get(u.kind);
      if (!list) {
        list = [];
        buckets.set(u.kind, list);
      }
      list.push({ u, row });
      row++;
    }

    if (row === 0) return { visibleUnits: 0, drawCalls: 0, triangles: 0 };

    gl.bindTexture(gl.TEXTURE_2D, this.boneTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 32, row, gl.RGBA, gl.FLOAT, this.boneTexData);

    gl.useProgram(this.prog);
    gl.uniformMatrix4fv(this.u.uVP, false, vp);
    gl.uniform1i(this.u.uCrowdBoneTex, 0);
    gl.uniform1i(this.u.uAlbedo, 1);
    gl.uniform1i(this.u.uOrmMap, 2);
    gl.uniform3fv(this.u.uSunDir, lightRig.sunDir);
    gl.uniform3fv(this.u.uSunCol, lightRig.sunCol);
    gl.uniform3fv(this.u.uCamPos, camPos);
    gl.uniform3fv(this.u.uFogCol, lightRig.fogCol);
    gl.uniform1f(this.u.uTime, timeSec);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.boneTex);

    let drawCalls = 0;
    let triangles = 0;

    for (const [kind, items] of buckets.entries()) {
      const rigGroups = rigsByKind[kind];
      if (!rigGroups || !items.length) continue;

      for (let idx = 0; idx < items.length; idx++) {
        const { u, row: rIdx } = items[idx];
        const o = idx * 8;
        this.instData[o]     = u.x;
        this.instData[o + 1] = u.y || 0;
        this.instData[o + 2] = u.z;
        this.instData[o + 3] = u.scale || 1.0;
        this.instData[o + 4] = Math.cos(u.yaw || 0);
        this.instData[o + 5] = Math.sin(u.yaw || 0);
        this.instData[o + 6] = rIdx;
        this.instData[o + 7] = u.team === 1 ? 1.0 : 0.0;
      }

      gl.bindBuffer(gl.ARRAY_BUFFER, this.instBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.instData, 0, items.length * 8);

      for (const grp of rigGroups) {
        const vCnt = grp.vertexCount || grp.count || 0;
        if (vCnt <= 0) continue;
        this._bindInstanceAttribs(grp.vao);
        const tex = textures[grp.mat];
        const orm = (ormTextures && ormTextures[grp.mat]) || defaultOrmTex;
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, tex || whiteTex);
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, orm || whiteTex);
        gl.uniform1f(this.u.uUseTex, tex ? 1.0 : 0.0);
        const rawBc = (grp.props && grp.props.baseCol) || grp.baseCol || [0.75, 0.75, 0.75];
        const bc = tex ? [1, 1, 1] : rawBc;
        gl.uniform3f(this.u.uBaseCol, bc[0], bc[1], bc[2]);

        gl.bindVertexArray(grp.vao);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, vCnt, items.length);
        drawCalls++;
        triangles += (vCnt / 3) * items.length;
      }
    }

    gl.bindVertexArray(null);
    return { visibleUnits: row, drawCalls, triangles };
  }
}
