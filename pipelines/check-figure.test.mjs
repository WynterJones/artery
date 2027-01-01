import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as T from '../starters/fps/site/vendor/three.js';
import { readFigure, Motion, along, loadFigure } from '../sdk/artery-figure.js';

const turned = (degrees) => [0, 0, Math.sin((degrees * Math.PI) / 360), Math.cos((degrees * Math.PI) / 360)];
const angle = (m, bone, at = m.now) => { const i = m.figure.bones.findIndex((b) => b.name === bone) * 4; return Math.round((Math.atan2(at[1][i + 2], at[1][i + 3]) * 360) / Math.PI); };
const body = ['pelvis', 'spine_01', 'hand_r', 'thigh_l'];

// A whole GLB in memory: four bones, one triangle and the moves a test asks for
function model(moves, change = () => {}) {
  const chunks = [], views = [], accessors = [];
  let size = 0;
  const put = (array, type, extra = {}) => {
    const bytes = Buffer.from(array.buffer, array.byteOffset, array.byteLength), pad = Buffer.alloc((4 - (bytes.length % 4)) % 4);
    views.push({ buffer: 0, byteOffset: size, byteLength: bytes.length });
    chunks.push(bytes, pad);
    size += bytes.length + pad.length;
    accessors.push({ bufferView: views.length - 1, componentType: { Float32Array: 5126, Uint16Array: 5123, Uint8Array: 5121 }[array.constructor.name], count: array.length / { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[type], type, ...extra });
    return accessors.length - 1;
  };
  const primitive = { attributes: { POSITION: put(new Float32Array(9), 'VEC3'), JOINTS_0: put(new Uint8Array(12), 'VEC4'), WEIGHTS_0: put(Uint8Array.from([255, 0, 0, 0, 255, 0, 0, 0, 255, 0, 0, 0]), 'VEC4', { normalized: true }) }, indices: put(Uint16Array.from([0, 1, 2]), 'SCALAR') };
  const json = {
    asset: { version: '2.0' }, accessors, bufferViews: views, meshes: [{ name: 'body', primitives: [primitive] }],
    nodes: [{ name: 'pelvis', children: [1, 3], translation: [0, 1, 0] }, { name: 'spine_01', children: [2] }, { name: 'hand_r' }, { name: 'thigh_l' }, { name: 'body', mesh: 0, skin: 0 }],
    skins: [{ joints: [0, 1, 2, 3] }],
    animations: moves.map(({ name, times, extras, ...bones }) => {
      const samplers = [], channels = [];
      for (const [bone, angles] of Object.entries(bones)) {
        samplers.push({ input: put(Float32Array.from(times), 'SCALAR'), output: put(Float32Array.from(angles.flatMap(turned)), 'VEC4') });
        channels.push({ sampler: samplers.length - 1, target: { node: body.indexOf(bone), path: 'rotation' } });
      }
      return { name, samplers, channels, ...(extras && { extras }) };
    }),
  };
  change(json);
  let words = Buffer.from(JSON.stringify(json));
  words = Buffer.concat([words, Buffer.alloc((4 - (words.length % 4)) % 4, 32)]);
  const head = Buffer.alloc(20), mid = Buffer.alloc(8);
  head.writeUInt32LE(0x46546c67, 0), head.writeUInt32LE(2, 4), head.writeUInt32LE(28 + words.length + size, 8), head.writeUInt32LE(words.length, 12), head.writeUInt32LE(0x4e4f534a, 16);
  mid.writeUInt32LE(size, 0), mid.writeUInt32LE(0x004e4942, 4);
  const all = Buffer.concat([head, words, mid, ...chunks]);
  return all.buffer.slice(all.byteOffset, all.byteOffset + all.length);
}

const WALK = { name: 'Walk_Loop', times: [0, 1, 2], thigh_l: [0, 40, 0], spine_01: [0, 10, 0] };
const AIM = { name: 'Aim', times: [0, 1], spine_01: [60, 60], thigh_l: [-80, -80], hand_r: [30, 30], extras: { loop: false, hits: [0.5], path: [[0, 0, 0, 0], [1, 0, 0, 2]] } };
const fresh = (...moves) => new Motion(readFigure(model(moves)));
const run = (m, seconds, each = 1 / 60) => { let hits = 0; for (let i = 0; i < Math.round(seconds / each); i++) hits += m.step(each); return hits; };

test('a model file gives its bones, mesh and moves', () => {
  const f = readFigure(model([WALK, AIM]));
  assert.deepEqual(f.bones.slice(0, 4).map((b) => b.name), body);
  assert.equal(f.meshes.length, 1);
  assert.equal(f.meshes[0].attributes.skinWeight.normalized, true);
  assert.deepEqual([...f.moves.keys()], ['Walk_Loop', 'Aim']);
  assert.equal(f.moves.get('Walk_Loop').loop, true);
  assert.deepEqual([f.moves.get('Aim').loop, f.moves.get('Aim').hits], [false, [0.5]]);
});

test('a looping move comes round and a single one stops on its last pose', () => {
  const m = fresh(WALK, AIM);
  m.play('Walk_Loop');
  run(m, 1);
  assert.equal(angle(m, 'thigh_l'), 40);
  run(m, 2);
  assert.equal(angle(m, 'thigh_l'), 40);
  assert.equal(m.done(), false);
  m.play('Aim');
  run(m, 5);
  assert.equal(m.done(), true);
  assert.equal(angle(m, 'spine_01'), 60);
});

test('one move melts into the next with no jump', () => {
  const m = fresh(WALK, AIM);
  m.play('Walk_Loop');
  run(m, 1);
  m.play('Aim', { fade: 0.2 });
  let last = angle(m, 'thigh_l'), widest = 0;
  for (let i = 0; i < 30; i++) { m.step(1 / 60); const now = angle(m, 'thigh_l'); widest = Math.max(widest, Math.abs(now - last)); last = now; }
  assert.equal(last, -80);
  assert.ok(widest < 20, `it jumped ${widest} degrees in one frame`);
});

test('an upper-body move leaves the legs walking, and lets go again', () => {
  const m = fresh(WALK, AIM);
  m.play('Walk_Loop');
  m.play('Aim', { upper: true, fade: 0.1 });
  run(m, 1);
  assert.deepEqual([angle(m, 'spine_01'), angle(m, 'hand_r'), angle(m, 'thigh_l')], [60, 30, 40]);
  m.release(0.1);
  run(m, 2);
  assert.deepEqual([angle(m, 'spine_01'), angle(m, 'hand_r'), angle(m, 'thigh_l')], [10, 0, 40]);
});

test('a second shot plays after the first is let go, and is counted again', () => {
  const m = fresh(WALK, AIM);
  m.play('Walk_Loop');
  for (let shot = 0; shot < 3; shot++) {
    m.play('Aim', { upper: true, fade: 0.1 });
    assert.equal(run(m, 0.9), 1, `shot ${shot + 1}`);
    assert.equal(angle(m, 'hand_r'), 30);
    m.release(0.1);
    run(m, 0.3);
    assert.equal(angle(m, 'hand_r'), 0);
  }
});

test('changing moves in the middle of another change never makes a bone jump', () => {
  // POINT says nothing of the hand, so it has to go back to rest as smoothly as the rest of the body turns
  const POINT = { name: 'Point', times: [0, 1], spine_01: [-50, -50], extras: { loop: false } }, EASY = { fade: 0.2 }, TOP = { upper: true, fade: 0.2 };
  const changes = [
    [(m) => m.play('Aim', TOP), (m) => m.release(0.2), (m) => m.play('Aim', TOP), (m) => m.play('Point', TOP)],
    [(m) => m.play('Aim', TOP), (m) => m.play('Point', EASY), (m) => m.play('Walk_Loop', EASY), (m) => m.release(0.2)],
    [(m) => m.play('Aim', EASY), (m) => m.play('Point', EASY), (m) => m.play('Aim', { ...EASY, again: true }), (m) => m.play('Walk_Loop', EASY)],
  ];
  for (const [which, order] of changes.entries()) for (const gap of [1, 5, 9, 40]) {
    const m = fresh(WALK, AIM, POINT), dt = 1 / 240, last = {};
    m.play('Walk_Loop');
    run(m, 1, dt);
    for (const change of [...order, () => {}]) {
      change(m);
      for (let i = 0; i < gap * 4; i++) {
        m.step(dt);
        for (const bone of body) {
          const now = angle(m, bone);
          assert.ok(Math.abs(now - (last[bone] ?? now)) <= 7, `order ${which}, ${gap} frames apart: ${bone} went from ${last[bone]} to ${now} in one frame`);
          last[bone] = now;
        }
      }
    }
  }
});

test('a pose that is held and then switched shows its last key too', () => {
  const m = new Motion(readFigure(model([{ ...AIM, spine_01: [0, 60] }], (j) => { for (const s of j.animations[0].samplers) s.interpolation = 'STEP'; })));
  m.play('Aim');
  run(m, 0.5);
  assert.equal(angle(m, 'spine_01'), 0);
  run(m, 1);
  assert.equal(angle(m, 'spine_01'), 60);
});

test('moving a figure leaves nothing behind for the browser to clear up', () => {
  const m = fresh(WALK, AIM), frames = (n) => { for (let i = 0; i < n; i++) { if (i % 50 === 0) m.play('Aim', SHOW); if (i % 50 === 25) m.release(0.1); m.step(1 / 60); } }, SHOW = { upper: true, fade: 0.1 };
  m.play('Walk_Loop');
  frames(20000);
  const before = process.memoryUsage().heapUsed;
  frames(5000);
  const each = (process.memoryUsage().heapUsed - before) / 5000;
  assert.ok(each < 200, `${Math.round(each)} bytes a frame`);
});

test('each blow is counted once, whatever the frame rate', () => {
  for (const each of [1 / 144, 1 / 60, 1 / 20, 0.7]) {
    const m = fresh(AIM);
    m.play('Aim');
    assert.equal(run(m, 3, each), 1, `at steps of ${each}`);
  }
});

test('a looping move counts a blow on every round, even one right after the start', () => {
  const m = fresh({ ...AIM, extras: { loop: true, hits: [0.05] } });
  m.play('Aim');
  assert.equal(run(m, 3, 0.1), 3);
});

test('a looping blow on the very edge of a frame is counted once a round', () => {
  for (const each of [1 / 60, 1 / 50, 1 / 30, 0.1, 0.07]) for (let k = 0; k <= 60; k++) {
    // The time of the blow is one the clock lands on, give or take the last digit
    let edge = 0;
    for (let i = 0; i < k; i++) edge += each;
    if (edge <= 0 || edge > 1) continue;
    const m = fresh({ ...AIM, extras: { loop: true, hits: [edge] } });
    m.play('Aim');
    let all = 0, clock = 0;
    while (clock < 20 + each * 0.5) { const n = m.step(each); assert.ok(n === 0 || n === 1); all += n; clock += each; }
    assert.ok(Math.abs(all - (edge <= 0.5 ? 20.5 : 19.5)) <= 0.5 + each, `${all} blows in 20 rounds, at ${edge} with steps of ${each}`);
  }
  // Starting some rounds in, and a step that's longer than a round
  const late = fresh({ ...AIM, extras: { loop: true, hits: [0.5] } });
  late.play('Aim', { at: 3.6 });
  assert.equal(late.step(0.1), 0);
  assert.equal(late.step(3), 3);
});

test('asking for the same move every frame does not start it over', () => {
  const m = fresh(WALK);
  for (let i = 0; i < 60; i++) { m.play('Walk_Loop', { speed: 1 }); m.step(1 / 60); }
  assert.equal(angle(m, 'thigh_l'), 40);
});

test('the same steps always end in the same pose', () => {
  const end = () => { const m = fresh(WALK, AIM); m.play('Walk_Loop'); run(m, 0.7); m.play('Aim', { upper: true }); run(m, 0.4); return Buffer.from(m.now[1].buffer).toString('hex'); };
  assert.equal(end(), end());
});

test('the path in the file says where an attack carries the body', () => {
  const aim = readFigure(model([AIM])).moves.get('Aim');
  assert.deepEqual(along(aim, 0.5), [0, 0, 1]);
  assert.deepEqual(along(aim, 9), [0, 0, 2]);
  assert.deepEqual(along(readFigure(model([WALK])).moves.get('Walk_Loop'), 1), [0, 0, 0]);
  assert.throws(() => along('Aim', 0.5), /the move that play gives back/);
});

test('files it cannot show are refused with a reason', () => {
  assert.throws(() => readFigure(new ArrayBuffer(40)), /not a GLB/);
  assert.throws(() => readFigure(model([WALK], (j) => { delete j.skins; })), /no skeleton/);
  assert.throws(() => readFigure(model([WALK], (j) => { j.extensionsRequired = ['KHR_draco_mesh_compression']; })), /KHR_draco_mesh_compression/);
  assert.throws(() => readFigure(model([WALK], (j) => { j.animations[0].samplers[0].interpolation = 'CUBICSPLINE'; })), /Walk_Loop/);
  assert.throws(() => readFigure(model([WALK], (j) => { j.skins.push(j.skins[0]); j.nodes.push({ mesh: 0, skin: 1 }); })), /more than one skeleton/);
  assert.throws(() => readFigure(model([WALK], (j) => { j.nodes[1].matrix = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; })), /matrices/);
  assert.throws(() => readFigure(model([WALK], (j) => { delete j.accessors[0].bufferView; })), /sparse/);
  assert.throws(() => readFigure(model([WALK], (j) => { j.images = [{ uri: 'skin.png' }]; })), /files beside it/);
  assert.throws(() => fresh(WALK).play('Fly'), /no move called Fly.*Walk_Loop/);
});

// The characters that come with Artery, as a game loads them. Node has no pictures, so those are stood in for
const shipped = new URL('../studio/assets/models/figures/', import.meta.url);
globalThis.createImageBitmap ??= async () => ({ width: 1, height: 1, close() {} });
const load = async (name, bytes = fs.readFileSync(new URL(name, shipped))) => {
  const before = globalThis.fetch;
  globalThis.fetch = async () => new Response(bytes);
  try { return await loadFigure(T, name); } finally { globalThis.fetch = before; }
};
test('lined clothes cast shadows from the back, a cape from both sides', async () => {
  const seen = { body: [T.DoubleSide, T.BackSide], cape: [T.DoubleSide, null], eye: [T.FrontSide, null] };
  const { materials } = await load('dressed.glb', Buffer.from(model([WALK], (j) => { j.materials = Object.keys(seen).map((name) => ({ name, doubleSided: name !== 'eye' })); })));
  for (const [name, sides] of Object.entries(seen)) {
    const m = materials.find((one) => one.name === name);
    assert.deepEqual([m.side, m.shadowSide], sides, name);
  }
});

// What they come apart into is check-burst.test.mjs's business
const files = fs.readdirSync(shipped).filter((f) => f.endsWith('.glb') && !f.endsWith('-pieces.glb'));

test('every character that comes with Artery stands on the ground and has the moves a game needs', async () => {
  assert.deepEqual(files.sort(), ['guard.glb', 'knight.glb', 'marine.glb']);
  for (const file of files) {
    assert.ok(fs.statSync(new URL(file, shipped)).size < 1.4e6, `${file} is too heavy for a browser game`);
    const kind = await load(file), one = kind.make(), point = new T.Vector3();
    for (const move of ['Idle_Loop', 'Walk_Loop', 'Jog_Fwd_Loop', 'Hit_Chest', 'Death01']) assert.ok(kind.moves.includes(move), `${file} has no ${move}`);
    const span = () => {
      one.show();
      one.root.updateMatrixWorld(true);
      let low = 9, high = -9;
      for (const m of one.meshes) for (let i = 0; i < m.geometry.attributes.position.count; i += 7) { m.getVertexPosition(i, point); low = Math.min(low, point.y); high = Math.max(high, point.y); }
      return [low, high];
    };
    // Three.js leaves out what is outside its ball, so every move has to fit in it
    const ball = new T.Sphere();
    for (const move of kind.moves) for (const at of [0, 0.4, 9]) {
      one.play(move, { at, fade: 0 });
      one.show();
      one.root.updateMatrixWorld(true);
      for (const m of one.meshes) {
        ball.copy(m.boundingSphere).applyMatrix4(m.matrixWorld);
        for (let i = 0; i < m.geometry.attributes.position.count; i += 29) assert.ok(ball.containsPoint(m.getVertexPosition(i, point).applyMatrix4(m.matrixWorld)), `${file} reaches out of its ball in ${move}`);
      }
    }
    one.play('Idle_Loop', { fade: 0 });
    const [low, high] = span();
    assert.ok(Math.abs(low) < 0.05, `${file} stands ${low.toFixed(3)} m off the ground`);
    assert.ok(high > 1.6 && high < 2.3, `${file} is ${high.toFixed(2)} m tall`);
    one.play('Death01', { at: 9, fade: 0 });
    assert.ok(span()[1] < 0.75, `${file} doesn't end up lying down`);
    kind.dispose();
  }
});

test('a gun in the hand points where the figure aims, and a second figure is not moved by the first', async () => {
  const kind = await load('marine.glb'), one = kind.make(), other = kind.make({ own: true });
  one.play('Pistol_Aim_Neutral');
  one.show();
  const gun = one.hold(new T.Object3D()), was = other.nodes.map((n) => n.quaternion.toArray());
  one.root.updateMatrixWorld(true);
  const turn = gun.getWorldQuaternion(new T.Quaternion()), ahead = new T.Vector3(0, 0, 1).applyQuaternion(turn), up = new T.Vector3(0, 1, 0).applyQuaternion(turn);
  assert.ok(ahead.z > 0.95 && Math.abs(ahead.x) < 0.1, `it points ${ahead.toArray()}`);
  assert.ok(up.y > 0.95, `its top faces ${up.toArray()}`);
  const from = gun.getWorldPosition(new T.Vector3());
  assert.ok(from.z > 0.3 && from.y > 1.2, `it's held at ${from.toArray()}`);
  one.step(0.5);
  assert.deepEqual(other.nodes.map((n) => n.quaternion.toArray()), was);
  assert.notEqual(other.materials[0], one.materials[0]);
  // The pictures of the surface have green pointing up, which Three.js reads upside down unless it's told
  const bumpy = kind.materials.filter((m) => m.normalMap);
  assert.ok(bumpy.length > 0 && bumpy.every((m) => m.normalScale.y < 0 && m.normalScale.x > 0));
  assert.equal(one.hold(new T.Object3D()).parent, gun.parent);
  assert.throws(() => one.hold(new T.Object3D(), 'tail'), /no bone called tail/);
  let gone = 0;
  for (const m of [...one.materials, ...other.materials]) m.addEventListener('dispose', () => gone++);
  one.dispose();
  assert.equal(gone, 0, 'the materials it shares are still in use');
  other.dispose();
  assert.equal(gone, other.materials.length);
});
