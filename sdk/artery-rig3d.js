// Code-animated 16-bone Dual-Quaternion characters for Artery's 3D engine. Bridges the procedural
// skeletons in `artery-anim.js` and `glb-rig.js` onto Three.js meshes with full shadow casting and receiving.
//
//   const marine = await loadRig3D('./assets/models/marine.glb', {
//     rotateZtoX: true, skipPrefixes: ['weapon__'], rigId: 'marine',
//     weapon: { url: './assets/models/assault_rifle.glb', rest: MARINE_RIFLE_REST },
//   });
//   const actor = marine.make();
//   engine.add(actor.root, { moving: true });
//
//   each frame:
//     actor.pose(unit, engine.time);
//     actor.place(unit.x, unit.y, unit.z, unit.yaw);
//
// Pass `dress(group, skin)` to supply your own material or cel shader while keeping animated shadows automatic.
import { T } from './artery-engine3d.js';
import { evalArteryCharacterDQs, NUM_ARTERY_BONES } from './artery-anim.js';
import { computeRigBounds, loadRiggedGlb, placeWeaponGroups } from './glb-rig.js';

/** Three.js-compatible GLSL declarations and `arteryDqSkin(pos, nrm, outPos, outNrm)` for 16-bone DQ skinning. */
export const RIG3D_SKIN_PARS = `
attribute vec4 aJoints;
attribute vec4 aWeights;
uniform int uRigType;
uniform vec4 uBoneQr[${NUM_ARTERY_BONES}];
uniform vec4 uBoneQd[${NUM_ARTERY_BONES}];

vec3 arteryDqRotVec(vec4 q, vec3 v) {
  return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v);
}

void arteryDqSkin(vec3 inP, vec3 inN, out vec3 outP, out vec3 outN) {
  if (uRigType == 0) {
    outP = inP;
    outN = inN;
    return;
  }
  float wSum = aWeights.x + aWeights.y + aWeights.z + aWeights.w;
  if (wSum < 0.0001) {
    outP = inP;
    outN = inN;
    return;
  }
  int j0 = clamp(int(aJoints.x + 0.5), 0, ${NUM_ARTERY_BONES - 1});
  int j1 = clamp(int(aJoints.y + 0.5), 0, ${NUM_ARTERY_BONES - 1});
  int j2 = clamp(int(aJoints.z + 0.5), 0, ${NUM_ARTERY_BONES - 1});
  int j3 = clamp(int(aJoints.w + 0.5), 0, ${NUM_ARTERY_BONES - 1});

  vec4 qRef = uBoneQr[j0];
  float s1 = (dot(uBoneQr[j1], qRef) < 0.0) ? -1.0 : 1.0;
  float s2 = (dot(uBoneQr[j2], qRef) < 0.0) ? -1.0 : 1.0;
  float s3 = (dot(uBoneQr[j3], qRef) < 0.0) ? -1.0 : 1.0;

  vec4 qr = uBoneQr[j0] * aWeights.x
          + uBoneQr[j1] * (aWeights.y * s1)
          + uBoneQr[j2] * (aWeights.z * s2)
          + uBoneQr[j3] * (aWeights.w * s3);
  vec4 qd = uBoneQd[j0] * aWeights.x
          + uBoneQd[j1] * (aWeights.y * s1)
          + uBoneQd[j2] * (aWeights.z * s2)
          + uBoneQd[j3] * (aWeights.w * s3);

  float len = max(length(qr), 1e-6);
  qr /= len;
  qd /= len;

  vec3 trans = 2.0 * (qr.w * qd.xyz - qd.w * qr.xyz + cross(qr.xyz, qd.xyz));
  outP = arteryDqRotVec(qr, inP) + trans;
  outN = normalize(arteryDqRotVec(qr, inN));
}
`;

function identityQr() {
  const qr = new Float32Array(NUM_ARTERY_BONES * 4);
  for (let i = 0; i < NUM_ARTERY_BONES; i++) qr[i * 4 + 3] = 1;
  return qr;
}

/** Creates the uniform set shared by a character's color meshes and shadow depth materials. */
export function makeRigUniforms() {
  const boneQr = identityQr();
  const boneQd = new Float32Array(NUM_ARTERY_BONES * 4);
  return {
    boneQr,
    boneQd,
    uniforms: {
      uRigType: { value: 0 },
      uBoneQr: { value: boneQr },
      uBoneQd: { value: boneQd },
    },
  };
}

/**
 * Hooks 16-bone Dual-Quaternion skinning into any built-in Three.js material (MeshStandardMaterial,
 * MeshLambertMaterial, MeshPhongMaterial, MeshToonMaterial, MeshBasicMaterial or MeshDepthMaterial).
 * Chains cleanly with any existing `onBeforeCompile`, including `Engine3D`'s shadow receiver.
 */
export function attachRigSkin(material, uniforms, { cacheKey = 'artery-dq16' } = {}) {
  const prior = material.onBeforeCompile;
  const baseKey = material.customProgramCacheKey ? material.customProgramCacheKey() : '';
  material.customProgramCacheKey = () => `${baseKey}-${cacheKey}`;
  material.onBeforeCompile = (shader, renderer) => {
    prior.call(material, shader, renderer);
    shader.uniforms.uRigType = uniforms.uRigType;
    shader.uniforms.uBoneQr = uniforms.uBoneQr;
    shader.uniforms.uBoneQd = uniforms.uBoneQd;
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${RIG3D_SKIN_PARS}`);
    if (shader.vertexShader.includes('#include <beginnormal_vertex>')) {
      shader.vertexShader = shader.vertexShader.replace(
        '#include <beginnormal_vertex>',
        `vec3 _arteryDqP0, _arteryDqN0;\narteryDqSkin(position, normal, _arteryDqP0, _arteryDqN0);\nvec3 objectNormal = _arteryDqN0;`,
      );
    }
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `vec3 _arteryDqP1, _arteryDqN1;\narteryDqSkin(position, vec3(0.0, 1.0, 0.0), _arteryDqP1, _arteryDqN1);\nvec3 transformed = _arteryDqP1;`,
    );
  };
  material.needsUpdate = true;
  return material;
}

/**
 * Builds a `T.BufferGeometry` from a `glb-rig.js` group (`positions`, `normals`, `uvs`, optional `joints`
 * and `weights`). Set `smoothNormals` for watertight inverted-hull outlines and `barycentric` for wireframes.
 */
export function buildRigGeometry(group, { smoothNormals = false, barycentric = false, padBounds = 0.6 } = {}) {
  const vc = group.vertexCount ?? (group.positions.length / 3);
  const geo = new T.BufferGeometry();
  geo.setAttribute('position', new T.BufferAttribute(group.positions, 3));
  geo.setAttribute('normal', new T.BufferAttribute(group.normals, 3));
  if (group.uvs) geo.setAttribute('uv', new T.BufferAttribute(group.uvs, 2));

  if (group.joints && group.weights) {
    geo.setAttribute('aJoints', new T.BufferAttribute(Float32Array.from(group.joints), 4));
    geo.setAttribute('aWeights', new T.BufferAttribute(group.weights, 4));
  } else {
    geo.setAttribute('aJoints', new T.BufferAttribute(new Float32Array(vc * 4), 4));
    geo.setAttribute('aWeights', new T.BufferAttribute(new Float32Array(vc * 4), 4));
  }

  if (smoothNormals) {
    const smooth = new Float32Array(vc * 3);
    const weld = new Map();
    const pos = group.positions, nrm = group.normals;
    for (let i = 0; i < vc; i++) {
      const k = `${Math.round(pos[i * 3] * 400)},${Math.round(pos[i * 3 + 1] * 400)},${Math.round(pos[i * 3 + 2] * 400)}`;
      let a = weld.get(k);
      if (!a) { a = [0, 0, 0]; weld.set(k, a); }
      a[0] += nrm[i * 3]; a[1] += nrm[i * 3 + 1]; a[2] += nrm[i * 3 + 2];
    }
    for (let i = 0; i < vc; i++) {
      const k = `${Math.round(pos[i * 3] * 400)},${Math.round(pos[i * 3 + 1] * 400)},${Math.round(pos[i * 3 + 2] * 400)}`;
      const a = weld.get(k);
      const l = Math.hypot(a[0], a[1], a[2]);
      if (l > 1e-5) {
        smooth[i * 3] = a[0] / l; smooth[i * 3 + 1] = a[1] / l; smooth[i * 3 + 2] = a[2] / l;
      } else {
        smooth[i * 3] = nrm[i * 3]; smooth[i * 3 + 1] = nrm[i * 3 + 1]; smooth[i * 3 + 2] = nrm[i * 3 + 2];
      }
    }
    geo.setAttribute('aSmoothNorm', new T.BufferAttribute(smooth, 3));
  }

  if (barycentric) {
    const bary = new Float32Array(vc * 3);
    for (let i = 0; i < vc; i += 3) {
      bary[i * 3] = 1;
      if (i + 1 < vc) bary[(i + 1) * 3 + 1] = 1;
      if (i + 2 < vc) bary[(i + 2) * 3 + 2] = 1;
    }
    geo.setAttribute('aBary', new T.BufferAttribute(bary, 3));
  }

  geo.computeBoundingSphere();
  if (geo.boundingSphere && padBounds > 0) geo.boundingSphere.radius = geo.boundingSphere.radius * 1.35 + padBounds;
  return geo;
}

/**
 * Turns parsed `glb-rig.js` groups into a shared-geometry 3D rig factory for `Engine3D`.
 * Call `make()` for each character on the field; its geometries are shared and its bones move on their own.
 */
export function createRig3D(groups, { dress = null, shadow = true, smoothNormals = false, barycentric = false, cull = true } = {}) {
  const geometries = groups.map((g) => buildRigGeometry(g, { smoothNormals, barycentric }));
  const bounds = computeRigBounds(groups);

  return {
    groups,
    geometries,
    bounds,
    make({ dress: instanceDress = null } = {}) {
      const { boneQr, boneQd, uniforms } = makeRigUniforms();
      const skin = {
        uniforms,
        glsl: RIG3D_SKIN_PARS,
        attach: (mat, opts) => attachRigSkin(mat, uniforms, opts),
      };
      const pickMat = instanceDress || dress;
      const root = new T.Group();
      root.rotation.order = 'YZX';
      const materials = [];
      const depthMat = shadow ? attachRigSkin(new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking }), uniforms, { cacheKey: 'artery-dq16-depth' }) : null;
      const lampDepthMat = shadow ? attachRigSkin(new T.MeshBasicMaterial({ fog: false, side: T.DoubleSide, colorWrite: false }), uniforms, { cacheKey: 'artery-dq16-lampdepth' }) : null;

      const meshes = groups.map((g, i) => {
        let mat;
        if (pickMat) {
          mat = pickMat(g, skin, i);
        } else {
          const c = g.baseCol || [0.75, 0.75, 0.75, 1];
          mat = new T.MeshStandardMaterial({ color: new T.Color(c[0], c[1], c[2]), roughness: 0.82, metalness: 0.12 });
          attachRigSkin(mat, uniforms);
        }
        materials.push(mat);
        const mesh = new T.Mesh(geometries[i], mat);
        mesh.frustumCulled = cull;
        mesh.userData.bone = g.bone;
        mesh.userData.mat = g.mat;
        mesh.userData.baseCol = g.baseCol;
        if (depthMat) mesh.customDepthMaterial = depthMat;
        if (lampDepthMat) mesh.userData.arteryShadowDepth = lampDepthMat;
        root.add(mesh);
        return mesh;
      });

      return new Rig3DInstance(root, meshes, materials, boneQr, boneQd, uniforms, depthMat, lampDepthMat);
    },
    dispose() {
      for (const geo of geometries) geo.dispose();
    },
  };
}

class Rig3DInstance {
  constructor(root, meshes, materials, boneQr, boneQd, uniforms, depthMat, lampDepthMat) {
    this.root = root;
    this.meshes = meshes;
    this.materials = materials;
    this.boneQr = boneQr;
    this.boneQd = boneQd;
    this.uniforms = uniforms;
    this._depthMat = depthMat;
    this._lampDepthMat = lampDepthMat;
  }

  /** Evaluates the procedural 16-bone pose for `unit` at `time` (seconds) with zero heap allocations. */
  pose(unit, time) {
    const rigType = unit ? evalArteryCharacterDQs(unit, time, this.boneQr, this.boneQd) : 0;
    this.uniforms.uRigType.value = rigType;
    return rigType;
  }

  /** Supplies custom 16-bone dual quaternions directly (`qr` and `qd` are 64-float arrays). */
  setBones(qr, qd, rigType = 1) {
    this.boneQr.set(qr);
    this.boneQd.set(qd);
    this.uniforms.uRigType.value = rigType;
  }

  /** Positions and turns the character on the field (`yaw` in Artery's +X forward convention, optional `pitch` and `scale`). */
  place(x, y, z, yaw = 0, pitch = 0, scale = 1) {
    this.root.position.set(x, y, z);
    this.root.rotation.set(0, -yaw, pitch, 'YZX');
    this.root.scale.setScalar(scale);
    return this;
  }

  dispose() {
    this.root.removeFromParent();
    for (const m of this.materials) m.dispose();
    this._depthMat?.dispose();
    this._lampDepthMat?.dispose();
  }
}

/**
 * Loads a GLB file with `loadRiggedGlb` (and optional held weapon `{ url, rest }`) and returns a `createRig3D` factory.
 */
export async function loadRig3D(url, { rotateZtoX = false, skipPrefixes = [], rigId = null, weapon = null, ...opts } = {}) {
  const base = await loadRiggedGlb(url, { rotateZtoX, skipPrefixes, rigId });
  if (!weapon) return createRig3D(base, opts);
  const raw = await loadRiggedGlb(weapon.url, weapon.opts || {});
  const placed = placeWeaponGroups(raw, weapon.rest);
  return createRig3D([...base, ...placed], opts);
}
