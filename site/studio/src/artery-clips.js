// Artery Engine SDK v0.5.0 — Keyframe Skeletal Animation Clip Library, Crossfade Mixer & Hit-Stagger Layer (`artery-clips.js`)
// Provides:
//   1. Canonical 9-Clip Combat & Traversal Animation Catalog (`ARTERY_CLIP_STATES`) for Hangar Turntable & Gameplay
//   2. Keyframe Track Sampler (`STEP`, `LINEAR`, `CUBICSPLINE`) for native glTF `animations` & `.aclip.json` bundles
//   3. Zero-GC Per-Unit Crossfade & Additive Hit-Stagger State Tracker (`ArteryClipMixer`) so units smoothly blend
//      transitions (130 ms) and physically flinch upper-torso/head when struck by gunfire or explosions (`unit.flash`).

export const ARTERY_CLIP_STATES = [
  [0, 'Idle',    'idle_breathe'],
  [1, 'Run',     'sprint_charge'],
  [2, 'Attack',  'attack_primary'],
  [3, 'Strafe',  'tactical_strafe'],
  [4, 'Combo',   'melee_combo'],
  [5, 'Dodge',   'evade_dodge'],
  [8, 'Stagger', 'hit_stagger'],
  [7, 'Cheer',   'victory_roar'],
  [6, 'Death',   'knockdown_death'],
];

// Standard Mixamo / Blender / UniRig bone-name -> Artery 16-bone slot resolver
const BONE_ALIAS_RULES = [
  [/hip|pelvis|root|hull/i, 0],
  [/spine|chest|torso|rib|turret/i, 1],
  [/head|neck|skull|jaw|cannon|barrel/i, 2],
  [/((left|_l|\.l).*?(thigh|upleg|femur))|((thigh|upleg|femur).*?(left|_l|\.l))/i, 3],
  [/((left|_l|\.l).*?(shin|calf|leg|foot|ankle))|((shin|calf|foot|ankle).*?(left|_l|\.l))/i, 4],
  [/((right|_r|\.r).*?(thigh|upleg|femur))|((thigh|upleg|femur).*?(right|_r|\.r))/i, 5],
  [/((right|_r|\.r).*?(shin|calf|leg|foot|ankle))|((shin|calf|foot|ankle).*?(right|_r|\.r))/i, 6],
  [/((left|_l|\.l).*?(upperarm|shoulder|arm))|((upperarm|shoulder).*?(left|_l|\.l))/i, 7],
  [/((left|_l|\.l).*?(forearm|lowerarm|elbow|hand|wrist))|((forearm|lowerarm|hand|wrist).*?(left|_l|\.l))/i, 8],
  [/((right|_r|\.r).*?(upperarm|shoulder|arm))|((upperarm|shoulder).*?(right|_r|\.r))/i, 9],
  [/((right|_r|\.r).*?(forearm|lowerarm|elbow|hand|wrist))|((forearm|lowerarm|hand|wrist).*?(right|_r|\.r))/i, 10],
  [/wing.*inner.*l|wing_l_1|cloak_mid|robe_mid/i, 11],
  [/wing.*inner.*r|wing_r_1|cloak_hem|robe_hem/i, 12],
  [/wing.*outer.*l|wing_tip_l|tail_1|tail_base/i, 13],
  [/wing.*outer.*r|wing_tip_r|tail_2|tail_tip/i, 14],
  [/weapon|rifle|gun|axe|sword|cleaver/i, 15],
];

/** The Artery slot this bone name stands for, or null if the name says nothing. */
export function namedArteryBone(jointName) {
  for (const [re, slot] of BONE_ALIAS_RULES) if (jointName && re.test(jointName)) return slot;
  return null;
}

export function resolveArteryBoneId(jointName, fallbackIdx = 0) {
  return namedArteryBone(jointName) ?? Math.min(15, Math.max(0, fallbackIdx));
}

/**
 * Which Artery slot each node of a model follows. A bone with a name of its own, like a finger, a toe
 * or a collarbone, goes with the nearest bone above it that Artery knows. `joints` is the set of nodes
 * that are bones, so a folder called "RootNode" or "Gunner" above the skeleton can't claim all of them.
 * With fewer than three names Artery knows, bones don't follow each other and the loader goes by order.
 */
export function boneSlots(nodes, joints) {
  const known = new Set();
  for (const j of joints) known.add(namedArteryBone(nodes[j]?.name));
  known.delete(null);
  const above = new Array(nodes.length).fill(-1);
  nodes.forEach((n, i) => { for (const c of n.children || []) above[c] = i; });
  return nodes.map((n, i) => {
    for (let at = i, left = nodes.length; at >= 0 && left > 0; at = above[at], left--) {
      if (at !== i && (known.size < 3 || !joints.has(at))) break;
      const slot = namedArteryBone(nodes[at].name);
      if (slot !== null) return slot;
    }
    return null;
  });
}

// Authoritative Keyframe Pose Curves (`times` normalized 0..1, `bones`: `{ boneId: [pitchZ, yawY, rollX, dy] }`)
// Used by `evalClipBoneOverlay` for rich multi-stage Combo, Strafe, Dodge & Hit-Stagger motion!
export const AUTHORED_KEYFRAME_CLIPS = {
  tactical_strafe: {
    duration: 0.76,
    loop: true,
    keys: [
      { t: 0.00, pelvis: [ 0.04,  0.22, -0.10, -0.04], spine: [-0.05, -0.24,  0.08], legL: [ 0.34, -0.45], legR: [-0.28, -0.18] },
      { t: 0.25, pelvis: [ 0.02,  0.18,  0.00, -0.08], spine: [-0.04, -0.20,  0.02], legL: [ 0.05, -0.72], legR: [ 0.12, -0.22] },
      { t: 0.50, pelvis: [ 0.04,  0.22,  0.10, -0.04], spine: [-0.05, -0.24, -0.08], legL: [-0.28, -0.18], legR: [ 0.34, -0.45] },
      { t: 0.75, pelvis: [ 0.02,  0.18,  0.00, -0.08], spine: [-0.04, -0.20, -0.02], legL: [ 0.12, -0.22], legR: [ 0.05, -0.72] },
      { t: 1.00, pelvis: [ 0.04,  0.22, -0.10, -0.04], spine: [-0.05, -0.24,  0.08], legL: [ 0.34, -0.45], legR: [-0.28, -0.18] },
    ],
  },
  melee_combo: {
    duration: 1.15,
    loop: true,
    keys: [
      // Beat 1: Deep coiled windup
      { t: 0.00, pelvis: [ 0.12, -0.32, -0.06, -0.06], spine: [ 0.20, -0.42, -0.10], armR: [ 1.12, -0.38], armL: [ 0.45,  0.25] },
      // Beat 2: Diagonal right-to-left cleave snap
      { t: 0.28, pelvis: [-0.22,  0.38,  0.10, -0.13], spine: [-0.34,  0.48,  0.14], armR: [-0.82,  0.42], armL: [-0.24, -0.20] },
      // Beat 3: Reverse backhand uppercut windup
      { t: 0.54, pelvis: [ 0.08,  0.28,  0.08, -0.08], spine: [ 0.16,  0.34,  0.08], armR: [ 0.74,  0.32], armL: [ 0.92, -0.30] },
      // Beat 4: Heavy double-arm finisher slam
      { t: 0.80, pelvis: [-0.28, -0.08, -0.04, -0.16], spine: [-0.40, -0.12, -0.06], armR: [-0.95,  0.08], armL: [-0.88, -0.08] },
      { t: 1.00, pelvis: [ 0.12, -0.32, -0.06, -0.06], spine: [ 0.20, -0.42, -0.10], armR: [ 1.12, -0.38], armL: [ 0.45,  0.25] },
    ],
  },
  evade_dodge: {
    duration: 0.68,
    loop: true,
    keys: [
      { t: 0.00, pelvis: [-0.08,  0.00,  0.00, -0.04], spine: [-0.10,  0.00,  0.00], legL: [ 0.22, -0.35], legR: [-0.12, -0.25] },
      { t: 0.30, pelvis: [-0.36,  0.26,  0.32, -0.28], spine: [-0.28, -0.18,  0.24], legL: [ 0.72, -1.05], legR: [ 0.48, -0.88] },
      { t: 0.62, pelvis: [-0.22, -0.16, -0.18, -0.18], spine: [-0.18,  0.14, -0.12], legL: [ 0.38, -0.58], legR: [ 0.56, -0.74] },
      { t: 1.00, pelvis: [-0.08,  0.00,  0.00, -0.04], spine: [-0.10,  0.00,  0.00], legL: [ 0.22, -0.35], legR: [-0.12, -0.25] },
    ],
  },
  hit_stagger: {
    duration: 0.48,
    loop: true,
    keys: [
      { t: 0.00, pelvis: [ 0.00,  0.00,  0.00,  0.00], spine: [ 0.00,  0.00,  0.00], head: [ 0.00,  0.00] },
      { t: 0.18, pelvis: [ 0.22, -0.18,  0.12, -0.07], spine: [ 0.38, -0.26,  0.16], head: [ 0.42, -0.22] },
      { t: 0.52, pelvis: [ 0.10,  0.08, -0.06, -0.03], spine: [ 0.14,  0.12, -0.08], head: [ 0.16,  0.14] },
      { t: 1.00, pelvis: [ 0.00,  0.00,  0.00,  0.00], spine: [ 0.00,  0.00,  0.00], head: [ 0.00,  0.00] },
    ],
  },
};

function lerpArr(out, a, b, u) {
  const n = out.length;
  for (let i = 0; i < n; i++) {
    const va = a ? (a[i] || 0) : 0;
    const vb = b ? (b[i] || 0) : 0;
    out[i] = va + (vb - va) * u;
  }
}

// Preallocated zero-GC scratch output for keyframe sampling
const _sampleScratch = {
  pelvis: new Float32Array(4),
  spine:  new Float32Array(3),
  head:   new Float32Array(2),
  legL:   new Float32Array(2),
  legR:   new Float32Array(2),
  armL:   new Float32Array(2),
  armR:   new Float32Array(2),
};

export function sampleAuthoredClip(clipName, timeSec) {
  const clip = AUTHORED_KEYFRAME_CLIPS[clipName];
  if (!clip) return null;
  const raw = timeSec / Math.max(0.05, clip.duration);
  const nt = clip.loop ? (raw - Math.floor(raw)) : Math.max(0, Math.min(1, raw));
  const keys = clip.keys;
  let k0 = keys[0], k1 = keys[keys.length - 1];
  for (let i = 0; i < keys.length - 1; i++) {
    if (nt >= keys[i].t && nt <= keys[i + 1].t) {
      k0 = keys[i];
      k1 = keys[i + 1];
      break;
    }
  }
  const span = Math.max(1e-5, k1.t - k0.t);
  let u = Math.max(0, Math.min(1, (nt - k0.t) / span));
  // Smooth Hermite ease between authored keyframes for snappy PS2 arcade weight!
  u = u * u * (3 - 2 * u);

  lerpArr(_sampleScratch.pelvis, k0.pelvis, k1.pelvis, u);
  lerpArr(_sampleScratch.spine,  k0.spine,  k1.spine,  u);
  lerpArr(_sampleScratch.head,   k0.head,   k1.head,   u);
  lerpArr(_sampleScratch.legL,   k0.legL,   k1.legL,   u);
  lerpArr(_sampleScratch.legR,   k0.legR,   k1.legR,   u);
  lerpArr(_sampleScratch.armL,   k0.armL,   k1.armL,   u);
  lerpArr(_sampleScratch.armR,   k0.armR,   k1.armR,   u);
  return _sampleScratch;
}

/**
 * Evaluates a native glTF animation track (`STEP` | `LINEAR` | `CUBICSPLINE`) into `outVec` (3 or 4 floats)
 * with zero heap allocations.
 */
export function sampleGltfTrack(track, localTime, outVec) {
  const times = track.times;
  const vals = track.values;
  const stride = outVec.length;
  const count = times.length;
  if (count === 0) return outVec;
  if (count === 1 || localTime <= times[0]) {
    const base = track.interpolation === 'CUBICSPLINE' ? stride : 0;
    for (let c = 0; c < stride; c++) outVec[c] = vals[base + c];
    return outVec;
  }
  if (localTime >= times[count - 1]) {
    const base = track.interpolation === 'CUBICSPLINE'
      ? ((count - 1) * 3 + 1) * stride
      : (count - 1) * stride;
    for (let c = 0; c < stride; c++) outVec[c] = vals[base + c];
    return outVec;
  }

  let lo = 0, hi = count - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (times[mid] <= localTime) lo = mid;
    else hi = mid;
  }
  const t0 = times[lo], t1 = times[hi];
  const dt = Math.max(1e-6, t1 - t0);
  const u = (localTime - t0) / dt;

  if (track.interpolation === 'STEP') {
    const base = lo * stride;
    for (let c = 0; c < stride; c++) outVec[c] = vals[base + c];
    return outVec;
  }

  if (track.interpolation === 'CUBICSPLINE') {
    const u2 = u * u, u3 = u2 * u;
    const h00 = 2 * u3 - 3 * u2 + 1;
    const h10 = u3 - 2 * u2 + u;
    const h01 = -2 * u3 + 3 * u2;
    const h11 = u3 - u2;
    const b0 = lo * 3 * stride;
    const b1 = hi * 3 * stride;
    for (let c = 0; c < stride; c++) {
      const p0 = vals[b0 + stride + c];
      const m0 = vals[b0 + 2 * stride + c] * dt;
      const p1 = vals[b1 + stride + c];
      const m1 = vals[b1 + c] * dt;
      outVec[c] = h00 * p0 + h10 * m0 + h01 * p1 + h11 * m1;
    }
  } else if (stride === 4) {
    // Shortest-arc normalized LERP/SLERP for quaternion tracks
    const a0 = lo * 4, a1 = hi * 4;
    let bx = vals[a1], by = vals[a1 + 1], bz = vals[a1 + 2], bw = vals[a1 + 3];
    const dot = vals[a0] * bx + vals[a0 + 1] * by + vals[a0 + 2] * bz + vals[a0 + 3] * bw;
    if (dot < 0) { bx = -bx; by = -by; bz = -bz; bw = -bw; }
    outVec[0] = vals[a0]     + (bx - vals[a0])     * u;
    outVec[1] = vals[a0 + 1] + (by - vals[a0 + 1]) * u;
    outVec[2] = vals[a0 + 2] + (bz - vals[a0 + 2]) * u;
    outVec[3] = vals[a0 + 3] + (bw - vals[a0 + 3]) * u;
  } else {
    const a0 = lo * stride, a1 = hi * stride;
    for (let c = 0; c < stride; c++) {
      outVec[c] = vals[a0 + c] + (vals[a1 + c] - vals[a0 + c]) * u;
    }
  }

  if (stride === 4) {
    const l = Math.hypot(outVec[0], outVec[1], outVec[2], outVec[3]) || 1;
    outVec[0] /= l; outVec[1] /= l; outVec[2] /= l; outVec[3] /= l;
  }
  return outVec;
}

/**
 * Blends two 16-bone Dual-Quaternion pose buffers `(qrA, qdA)` -> `(qrB, qdB)` by `alpha` (`0..1`)
 * using hemisphere-consistent DLB (Dual-Quaternion Linear Blending) with zero allocations!
 */
export function blendDualQuaternionPoses(outQr, outQd, qrA, qdA, qrB, qdB, alpha) {
  const t = Math.max(0, Math.min(1, alpha));
  const inv = 1.0 - t;
  for (let b = 0; b < 16; b++) {
    const o = b * 4;
    let s = 1.0;
    const dot = qrA[o] * qrB[o] + qrA[o + 1] * qrB[o + 1] + qrA[o + 2] * qrB[o + 2] + qrA[o + 3] * qrB[o + 3];
    if (dot < 0.0) s = -1.0;

    let rx = qrA[o]     * inv + qrB[o]     * t * s;
    let ry = qrA[o + 1] * inv + qrB[o + 1] * t * s;
    let rz = qrA[o + 2] * inv + qrB[o + 2] * t * s;
    let rw = qrA[o + 3] * inv + qrB[o + 3] * t * s;
    const len = Math.hypot(rx, ry, rz, rw) || 1.0;
    const invLen = 1.0 / len;
    rx *= invLen; ry *= invLen; rz *= invLen; rw *= invLen;

    const dx = (qdA[o]     * inv + qdB[o]     * t * s) * invLen;
    const dy = (qdA[o + 1] * inv + qdB[o + 1] * t * s) * invLen;
    const dz = (qdA[o + 2] * inv + qdB[o + 2] * t * s) * invLen;
    const dw = (qdA[o + 3] * inv + qdB[o + 3] * t * s) * invLen;

    outQr[o] = rx; outQr[o + 1] = ry; outQr[o + 2] = rz; outQr[o + 3] = rw;
    outQd[o] = dx; outQd[o + 1] = dy; outQd[o + 2] = dz; outQd[o + 3] = dw;
  }
}

/**
 * Per-Entity Crossfade State Tracker (`130 ms` smooth transitions between Idle/Run/Attack/Combo/Dodge/Death).
 */
export class ArteryClipMixer {
  constructor(crossfadeSec = 0.13) {
    this.crossfadeSec = crossfadeSec;
    this.slots = new Map();
    this._prevQr = new Float32Array(64);
    this._prevQd = new Float32Array(64);
    this._currQr = new Float32Array(64);
    this._currQd = new Float32Array(64);
    this._unitProxy = {
      id: 0, kind: 0, rigSpecKey: null, alive: true, x: 0, z: 0, yaw: 0, turretYaw: 0,
      animState: 0, animT: 0, recoil: 0, flash: 0,
    };
  }

  evalBlended(unit, timeSec, evalRawFn, outQr, outQd) {
    if (!unit || unit.id === undefined) {
      return evalRawFn(unit, timeSec, outQr, outQd);
    }
    let st = this.slots.get(unit.id);
    const curState = unit.alive === false ? 6 : (unit.animState ?? 0);
    const curSpec = unit.rigSpecKey || null;
    if (!st) {
      st = { prevState: curState, currState: curState, kind: unit.kind, rigSpecKey: curSpec, switchAt: timeSec, lastSeen: timeSec };
      this.slots.set(unit.id, st);
      if (this.slots.size > 320) {
        // Evict stale dead unit entries to bound memory strictly
        for (const [k, v] of this.slots) {
          if (timeSec - v.lastSeen > 8.0) this.slots.delete(k);
        }
      }
      return evalRawFn(unit, timeSec, outQr, outQd);
    }

    st.lastSeen = timeSec;
    if (st.kind !== unit.kind || st.rigSpecKey !== curSpec) {
      st.kind = unit.kind;
      st.rigSpecKey = curSpec;
      st.prevState = curState;
      st.currState = curState;
      st.switchAt = timeSec;
      return evalRawFn(unit, timeSec, outQr, outQd);
    }
    if (curState !== st.currState) {
      st.prevState = st.currState;
      st.currState = curState;
      st.switchAt = timeSec;
    }

    const elapsed = timeSec - st.switchAt;
    if (st.prevState === st.currState || elapsed >= this.crossfadeSec || elapsed < 0) {
      return evalRawFn(unit, timeSec, outQr, outQd);
    }

    const rigType = evalRawFn(unit, timeSec, this._currQr, this._currQd);
    const p = this._unitProxy;
    p.id = unit.id; p.kind = unit.kind; p.rigSpecKey = curSpec; p.alive = st.prevState !== 6;
    p.yaw = unit.yaw || 0; p.turretYaw = unit.turretYaw || 0;
    p.animState = st.prevState; p.animT = unit.animT || 0;
    p.recoil = unit.recoil || 0; p.flash = unit.flash || 0;
    evalRawFn(p, timeSec, this._prevQr, this._prevQd);

    const alpha = elapsed / this.crossfadeSec;
    const smoothA = alpha * alpha * (3 - 2 * alpha);
    blendDualQuaternionPoses(outQr, outQd, this._prevQr, this._prevQd, this._currQr, this._currQd, smoothA);
    return rigType;
  }
}
