import test from 'node:test';
import assert from 'node:assert/strict';
import { T } from '../sdk/artery-engine3d.js';
import { attachRigSkin, buildRigGeometry, createRig3D, makeRigUniforms, RIG3D_SKIN_PARS } from '../sdk/artery-rig3d.js';

function sampleGroup(withSkin = true) {
  const g = {
    bone: 'root',
    mat: 'tex_marine',
    baseCol: [0.8, 0.85, 0.8, 1],
    positions: new Float32Array([
      0, 0, 0,  1, 0, 0,  0, 1, 0,
      0, 0, 0,  0, 1, 0,  0, 0, 1,
    ]),
    normals: new Float32Array([
      0, 0, 1,  0, 0, 1,  0, 0, 1,
      1, 0, 0,  1, 0, 0,  1, 0, 0,
    ]),
    uvs: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 0, 1, 1, 1]),
    vertexCount: 6,
  };
  if (withSkin) {
    g.joints = new Uint16Array(6 * 4);
    g.weights = new Float32Array(6 * 4);
    for (let i = 0; i < 6; i++) {
      g.joints[i * 4] = i < 3 ? 1 : 9;
      g.weights[i * 4] = 1;
    }
  }
  return g;
}

test('buildRigGeometry wires skin, welded smooth normals, barycentrics and padded bounds', () => {
  const geo = buildRigGeometry(sampleGroup(true), { smoothNormals: true, barycentric: true });
  assert.equal(geo.getAttribute('position').count, 6);
  assert.equal(geo.getAttribute('aJoints').count, 6);
  assert.equal(geo.getAttribute('aWeights').count, 6);
  assert.equal(geo.getAttribute('aSmoothNorm').count, 6);
  assert.equal(geo.getAttribute('aBary').count, 6);
  // Shared vertex (0,0,0) gets averaged smooth normal from (0,0,1) + (1,0,0)
  const sn = geo.getAttribute('aSmoothNorm');
  assert.ok(Math.abs(sn.getX(0) - Math.SQRT1_2) < 1e-4);
  assert.ok(Math.abs(sn.getZ(0) - Math.SQRT1_2) < 1e-4);
  assert.ok(geo.boundingSphere.radius > 1.0);
  geo.dispose();
});

test('createRig3D shares geometry, evaluates 16-bone DQ poses and wires sun + lamp shadow materials', () => {
  const rig = createRig3D([sampleGroup(true)], { smoothNormals: true });
  const a = rig.make();
  const b = rig.make();
  assert.equal(a.meshes[0].geometry, b.meshes[0].geometry);
  assert.notEqual(a.boneQr, b.boneQr);
  assert.ok(a.meshes[0].customDepthMaterial?.isMeshDepthMaterial);
  assert.ok(a.meshes[0].userData.arteryShadowDepth?.isMeshBasicMaterial);

  const marine = { id: 1, kind: 0, alive: true, x: 2, y: 0, z: -1, yaw: 0.4, animState: 1, animT: 0.3, recoil: 0 };
  const rigType = a.pose(marine, 1.25);
  assert.ok(rigType > 0);
  assert.equal(a.uniforms.uRigType.value, rigType);
  // Pelvis / limb quaternions are unit length
  for (let j = 0; j < 16; j++) {
    const o = j * 4;
    const len = Math.hypot(a.boneQr[o], a.boneQr[o + 1], a.boneQr[o + 2], a.boneQr[o + 3]);
    assert.ok(Math.abs(len - 1) < 1e-4, `bone ${j} qr len=${len}`);
  }
  a.place(3, 0.5, -2, 0.7, -0.1, 1.2);
  assert.equal(a.root.position.x, 3);
  assert.equal(a.root.rotation.order, 'YZX');
  assert.ok(Math.abs(a.root.rotation.y + 0.7) < 1e-6);
  assert.ok(Math.abs(a.root.rotation.z + 0.1) < 1e-6);
  a.dispose();
  b.dispose();
  rig.dispose();
});

test('attachRigSkin hooks both lit materials and depth materials without breaking prior onBeforeCompile', () => {
  const { uniforms } = makeRigUniforms();
  let priorRan = 0;
  const std = new T.MeshStandardMaterial();
  std.onBeforeCompile = () => { priorRan++; };
  attachRigSkin(std, uniforms);
  const stdShader = {
    uniforms: {},
    vertexShader: '#include <common>\n#include <beginnormal_vertex>\n#include <begin_vertex>',
  };
  std.onBeforeCompile(stdShader, {});
  assert.equal(priorRan, 1);
  assert.equal(stdShader.uniforms.uBoneQr, uniforms.uBoneQr);
  assert.ok(stdShader.vertexShader.includes('arteryDqSkin(position, normal, _arteryDqP0, _arteryDqN0)'));
  assert.ok(stdShader.vertexShader.includes('vec3 transformed = _arteryDqP1;'));

  const depth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking });
  attachRigSkin(depth, uniforms);
  const depthShader = {
    uniforms: {},
    vertexShader: '#include <common>\n#include <begin_vertex>',
  };
  depth.onBeforeCompile(depthShader, {});
  assert.ok(depthShader.vertexShader.includes('arteryDqSkin(position, vec3(0.0, 1.0, 0.0)'));
  assert.ok(RIG3D_SKIN_PARS.includes('uBoneQr[16]'));
  std.dispose();
  depth.dispose();
});
