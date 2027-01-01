// Bodies that come apart, with the pieces that come with Artery: node --test pipelines/check-burst.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import v8 from 'node:v8';
import vm from 'node:vm';
import * as T from '../starters/fps/site/vendor/three.js';
import { loadFigure } from '../sdk/artery-figure.js';
import { burstKit } from '../sdk/artery-burst.js';
import { ArterySpace } from '../sdk/artery-space.js';

const shipped = new URL('../studio/assets/models/figures/', import.meta.url);
globalThis.createImageBitmap ??= async () => ({ width: 1, height: 1, close() {} });
// `steel-` in front of a name is the same file, cut from a machine, and `spoiled-` is one with something wrong with a piece
let spoiled = null;
globalThis.fetch = async (name) => {
  const raw = fs.readFileSync(new URL(name.replace(/^(steel|spoiled)-/, ''), shipped));
  if (!/^(steel|spoiled)-/.test(name)) return new Response(raw);
  const long = raw.readUInt32LE(12), words = JSON.parse(raw.subarray(20, 20 + long));
  if (name.startsWith('steel-')) words.scenes[0].extras.inside = 'steel';
  else spoiled(words.scenes[0].extras.pieces[3]);
  // Shorter or longer, the text is filled up to where the rest begins
  const text = Buffer.from(JSON.stringify(words)), pad = Buffer.alloc((4 - (text.length % 4)) % 4, ' '), head = Buffer.from(raw.subarray(0, 20));
  head.writeUInt32LE(text.length + pad.length, 12);
  head.writeUInt32LE(raw.length - long + text.length + pad.length, 8);
  return new Response(Buffer.concat([head, text, pad, raw.subarray(20 + long)]));
};

const level = JSON.parse(fs.readFileSync(new URL('../demos/cellar-ref/cellar.alevel.json', import.meta.url), 'utf8'));
const solid = (id, minX, maxX, minZ, maxZ, top, floor = 0) => ({ id, minX, maxX, minZ, maxZ, floor, top, material: 'stone', move: true, sight: true, shot: true, camera: true });
// A closed room round a spot in the cellar where the ground is flat and at 0
const AT = { x: 14, z: 3 };
const room = (wide, more = []) => {
  const { x, z } = AT, far = wide + 1;
  return new ArterySpace({ ...level, solids: [solid('west', x - far, x - wide, z - far, z + far, 4), solid('east', x + wide, x + far, z - far, z + far, 4), solid('north', x - far, x + far, z - far, z - wide, 4), solid('south', x - far, x + far, z + wide, z + far, 4), ...more] });
};

async function stage(name = 'guard', options = {}, { at = { x: 0, z: 0 }, pieces = `${name}-pieces.glb` } = {}) {
  const scene = new T.Scene(), file = await loadFigure(T, `${name}.glb`), landed = [];
  const kit = burstKit(T, scene, { onLand: (chunk, speed) => landed.push([chunk.name, speed]), ...options });
  const stand = (x = at.x, z = at.z, own = false) => {
    const one = file.make({ own });
    one.root.position.set(x, 0, z);
    scene.add(one.root);
    one.play('Jog_Fwd_Loop', { fade: 0 });
    one.step(0.3);
    return one;
  };
  const added = pieces && (await kit.add(file, pieces));
  return { scene, file, kit, landed, stand, added };
}
const flesh = (kit) => kit.root.children.filter((c) => c.isSkinnedMesh && c.visible);
const spots = (kit) => kit.root.children.filter((c) => c.isInstancedMesh);
const settle = (kit, each = () => {}) => {
  let t = 0;
  for (; !kit.still && t < 12; t += 1 / 60) { kit.step(1 / 60); each(t); }
  assert.ok(kit.still, 'it never comes to rest');
  return t;
};
// Where the skin is, in the world
function box(meshes, every = 3) {
  const all = new T.Box3(), p = new T.Vector3();
  for (const m of meshes) {
    m.updateWorldMatrix(true, true);
    m.skeleton.update();
    for (let i = 0; i < m.geometry.attributes.position.count; i += every) all.expandByPoint(m.getVertexPosition(i, p).applyMatrix4(m.matrixWorld));
  }
  return all;
}
const close = (a, b, slack, why) => { for (const end of ['min', 'max']) for (const k of ['x', 'y', 'z']) assert.ok(Math.abs(a[end][k] - b[end][k]) < slack, `${why}: ${end} ${k} is ${a[end][k]} and not ${b[end][k]}`); };

for (const name of ['guard', 'knight', 'marine']) {
  test(`the ${name} comes apart where it stood, lands and lies still`, async () => {
    assert.ok(fs.statSync(new URL(`${name}-pieces.glb`, shipped)).size < 1.4e6, 'its pieces are too heavy for a browser game');
    const { scene, kit, landed, stand } = await stage(name), one = stand();
    one.root.rotation.y = 0.7;
    one.root.updateMatrixWorld(true);
    const before = box(one.meshes, 1);
    assert.equal(kit.blow(one, { from: { x: 0, y: 1, z: 1.5 } }), true);
    assert.equal(one.root.visible, false);
    assert.equal(kit.busy, 1);
    close(box(flesh(kit), 1), before, 0.06, 'the first frame jumps');
    const t = settle(kit), after = box(flesh(kit), 1);
    assert.ok(t < 8.5, `it takes ${t.toFixed(1)} s`);
    assert.ok(after.min.y > -0.06 && after.max.y < 0.75, `it lies between ${after.min.y} and ${after.max.y}`);
    assert.ok(after.min.z < -1.2, 'nothing flew away from the blast');
    assert.ok(landed.length > 8 && landed.every(([, speed]) => speed > 1.5), `${landed.length} pieces were heard`);
    assert.equal(new Set(landed.map(([piece]) => piece)).size, landed.length, 'a piece thuds only once');

    kit.reset();
    assert.equal(one.root.visible, true);
    assert.equal(kit.busy, 0);
    assert.equal(flesh(kit).length, 0);
    kit.dispose();
    assert.equal(scene.children.length, 1, 'something is left in the scene');
  });
}

test('a body nothing was loaded for is left to fall over', async () => {
  const { kit, stand } = await stage('guard', {}, { pieces: null }), one = stand();
  assert.equal(kit.blow(one), false);
  assert.equal(one.root.visible, true);
  kit.step(0.1), kit.reset();
});

test('a piece no game could throw is refused, and its pictures go with it', async () => {
  let open = 0;
  const before = globalThis.createImageBitmap;
  globalThis.createImageBitmap = async () => { open++; return { width: 1, height: 1, close() { open--; } }; };
  try {
    const { kit, file } = await stage('guard', {}, { pieces: null });
    for (const [spoil, why] of [[(p) => { p.meshes = []; }, /nothing in it/], [(p) => { p.bone = 'tail'; }, /no such bone/], [(p) => { delete p.axes; }, /no axes/]]) {
      const held = open;
      spoiled = spoil;
      await assert.rejects(kit.add(file, 'spoiled-guard-pieces.glb'), why);
      assert.equal(open, held, 'its pictures stay open');
    }
    // The same names on its bones, and another body
    for (const other of ['knight', 'marine']) await assert.rejects(kit.add(file, `${other}-pieces.glb`), /another figure/);
    assert.equal(kit.blow(file.make()), false);
  } finally { globalThis.createImageBitmap = before; }
});

test('files that do not fit are refused with a reason', async () => {
  const { kit, file } = await stage('guard', {}, { pieces: null });
  await assert.rejects(kit.add(file, 'guard.glb'), /guard\.glb has no pieces in it/);
  const other = { ...file, figure: { ...file.figure, bones: file.figure.bones.filter((b) => b.name !== 'head' && b.name !== 'Head') } };
  await assert.rejects(kit.add(other, 'guard-pieces.glb'), /another figure.*[Hh]ead/);
});

test('walls hold the pieces and wear the blood, and a table catches some', async () => {
  const wide = 1.1, table = solid('table', AT.x - 0.9, AT.x + 0.9, AT.z - 1.05, AT.z - 0.35, 0.8);
  const { kit, stand } = await stage('guard', { space: room(wide, [table]) }, { at: AT }), one = stand();
  kit.blow(one, { from: { x: AT.x, y: 0.4, z: AT.z + 0.8 }, power: 1.3 });
  settle(kit);
  const { min, max } = box(flesh(kit));
  for (const [far, k] of [[min, 'x'], [max, 'x'], [min, 'z'], [max, 'z']]) assert.ok(Math.abs(far[k] - AT[k]) < wide + 0.25, `a piece went ${Math.abs(far[k] - AT[k]).toFixed(2)} m through the wall`);
  assert.ok(max.y > 0.85, 'nothing lies on the table');
  // The stains are the second of the two: some of them stand upright, which only happens on a wall
  const marks = spots(kit)[1], m = new T.Matrix4(), face = new T.Vector3();
  let upright = 0;
  for (let i = 0; i < marks.count; i++) { marks.getMatrixAt(i, m); face.setFromMatrixColumn(m, 2); if (face.length() > 1e-4 && Math.abs(face.y / face.length()) < 0.3) upright++; }
  assert.ok(upright > 0, 'the walls stayed clean');
});

test('a ceiling stops them, and floors can be a rule of your own', async () => {
  for (const ceiling of [2, () => 2]) {
    const { kit, stand } = await stage('guard', { ceiling, floor: (x) => (x > 0.6 ? -1 : 0) }), one = stand();
    let high = 0;
    kit.blow(one, { from: { x: -0.6, y: 0, z: 0 }, power: 2 });
    settle(kit, () => { high = Math.max(high, flesh(kit)[0].boundingSphere.center.y); });
    assert.ok(high < 2, `they went up to ${high}`);
    assert.ok(box(flesh(kit)).min.y < -0.8, 'nothing fell down the step');
  }
});

test('the next run can bring its own level', async () => {
  const { kit, stand } = await stage('guard', { space: room(1) }, { at: AT }), one = stand(), next = room(6);
  kit.space = next;
  kit.reset();
  kit.blow(one, { from: { x: AT.x, y: 1, z: AT.z + 0.6 }, power: 1.4 });
  settle(kit);
  assert.equal(kit.space, next);
  assert.ok(box(flesh(kit)).min.z < AT.z - 1.5, 'they still bounce off the old walls');
});

test('the oldest body makes room, and comes back whole after a restart', async () => {
  const { kit, stand } = await stage('guard', { keep: 2 }), all = [0, 3, 6].map((x) => stand(x));
  for (const one of all) { assert.equal(kit.blow(one), true); kit.step(0.02); }
  assert.equal(kit.busy, 2);
  assert.ok(box(flesh(kit)).min.x > 1.5, 'the first one still lies there');
  assert.equal(all[0].root.visible, false, 'a body that was cleared away stood up again');
  assert.equal(kit.blow(all[2]), true, 'twice is the same as once');
  assert.equal(kit.busy, 2);
  kit.mend(all[2]);
  assert.deepEqual([all[2].root.visible, kit.busy], [true, 1]);
  kit.reset();
  assert.deepEqual(all.map((one) => one.root.visible), [true, true, true]);
});

test('steel has sparks and no blood, and a game can do without blood', async () => {
  const robot = await stage('knight', {}, { pieces: 'steel-knight-pieces.glb' }), plain = await stage('guard', { blood: false });
  robot.kit.blow(robot.stand());
  robot.kit.step(0.05);
  assert.deepEqual(spots(robot.kit).map((m) => m.visible), [false, false, true], 'only the sparks fly');
  assert.ok(spots(robot.kit)[2].material.isMeshBasicMaterial, 'sparks glow in the dark');
  plain.kit.blow(plain.stand());
  settle(plain.kit);
  assert.equal(spots(plain.kit).length, 0);
  assert.ok(flesh(plain.kit).every((m) => !m.material.vertexColors), 'the cuts are still painted red');
  const few = await stage('guard', { drops: 0, stains: 0 });
  few.kit.blow(few.stand());
  settle(few.kit);
});

test('what it held flies too, and is back in its hand afterwards', async () => {
  const { kit, landed, stand } = await stage(), one = stand();
  const gun = new T.Mesh(new T.BoxGeometry(0.05, 0.15, 0.3)), glow = new T.PointLight();
  gun.layers.enable(6);
  gun.name = 'gun';
  gun.add(glow);
  one.hold(gun);
  kit.blow(one, { from: { x: 0, y: 1, z: 1 } });
  const flying = kit.root.children.find((c) => c.name === 'gun');
  assert.ok(flying && flying !== gun);
  flying.traverse((o) => assert.ok(!o.isLight, 'a second lamp would make every material build its shader again'));
  // Only the shadow kit knows how to draw something for a lamp, and it has never heard of this one
  flying.traverse((o) => assert.equal(o.layers.mask, 1, 'it would be drawn into a lamp map with its own paint'));
  settle(kit);
  assert.ok(landed.some(([piece]) => piece === 'gun'));
  flying.updateWorldMatrix(true, true);
  assert.ok(new T.Box3().setFromObject(flying).min.y > -0.05, 'the gun sank into the floor');
  kit.reset();
  assert.equal(flying.parent, null);
  assert.ok(gun.parent && gun.children.includes(glow));
});

test('a figure keeps its own colour, and what it did not wear stays away', async () => {
  const { file, kit, stand } = await stage('guard'), one = stand(0, 0, true), other = stand(3);
  one.materials[0].color.set(0x224466);
  kit.blow(one), kit.blow(other);
  const worn = flesh(kit).filter((m) => m.userData.worn === 0);
  assert.deepEqual(worn.map((m) => m.material.color.getHex()), [0x224466, other.materials[0].color.getHex()]);
  kit.reset();
  const last = file.figure.meshes.at(-1).material;
  one.meshes.forEach((m, i) => { if (file.figure.meshes[i].material === last) m.visible = false; });
  kit.blow(one);
  assert.ok(flesh(kit).every((m) => m.userData.worn !== last));
});

test('a faded figure comes apart faded', async () => {
  const { kit, stand } = await stage(), one = stand(0, 0, true);
  Object.assign(one.materials[0], { transparent: true, opacity: 0.4 });
  kit.blow(one);
  const skin = () => flesh(kit).find((m) => m.userData.worn === 0).material;
  assert.deepEqual([skin().transparent, skin().opacity], [true, 0.4]);
  kit.reset();
  Object.assign(one.materials[0], { transparent: false, opacity: 1 });
  kit.blow(one);
  assert.deepEqual([skin().transparent, skin().opacity], [false, 1]);
});

test('nobody stays hidden when the pieces go or come anew', async () => {
  const { kit, file, stand } = await stage('guard', { keep: 1 }), a = stand(), b = stand(3);
  kit.blow(a), kit.blow(b);
  assert.equal(kit.busy, 1, 'the first made room for the second');
  await kit.add(file, 'guard-pieces.glb');
  assert.ok(a.root.visible && b.root.visible);
  kit.blow(a);
  assert.ok(kit.busy === 1 && !a.root.visible, 'it bursts with the new pieces');
  kit.blow(b);
  kit.dispose();
  assert.ok(a.root.visible && b.root.visible);
});

test('a game can throw its dead away without telling', async () => {
  v8.setFlagsFromString('--expose-gc');
  const gc = vm.runInNewContext('gc'), { kit, scene, stand } = await stage('guard', { keep: 2 }), dead = [];
  for (let i = 0; i < 8; i++) (() => {
    const one = stand(i * 3);
    kit.blow(one);
    scene.remove(one.root), one.dispose?.();
    dead.push(new WeakRef(one));
  })();
  for (let i = 0; i < 5; i++) { await new Promise((r) => setTimeout(r, 10)); gc(); }
  const held = dead.filter((r) => r.deref()).length;
  assert.ok(held <= 3, `${held} of 8 are still held`);
  kit.reset();
  assert.equal(kit.busy, 0);
});

test('blood stays on its side of a wall, however long a frame takes', async () => {
  // Too tall for anything to fly over
  const wall = solid('wall', AT.x + 0.5, AT.x + 0.7, AT.z - 9, AT.z + 9, 60), space = new ArterySpace({ ...level, solids: [wall] });
  for (const slow of [0, 2]) {
    const { kit, stand } = await stage('guard', { space }, { at: AT }), m = new T.Matrix4(), p = new T.Vector3();
    kit.blow(stand(), { power: 1.5 });
    if (slow) kit.step(slow), kit.step(NaN), kit.step(-1);
    settle(kit);
    const marks = spots(kit)[1];
    let here = 0;
    for (let i = 0; i < marks.count; i++) {
      marks.getMatrixAt(i, m);
      if (!m.elements[0] && !m.elements[1]) continue;
      here++;
      assert.ok(p.setFromMatrixPosition(m).x < AT.x + 0.52, `a stain at ${p.x - AT.x} m, behind the wall`);
    }
    assert.ok(here > 20, `only ${here} stains`);
  }
});

test('the blood is handed out once, so a lamp never lights it twice', async () => {
  const { kit, added } = await stage('guard'), file = await loadFigure(T, 'marine.glb'), more = await kit.add(file, 'marine-pieces.glb');
  const wet = spots(kit)[0].material;
  assert.ok(added.materials.includes(wet));
  assert.ok(!more.materials.includes(wet));
  const all = [...added.materials, ...more.materials];
  assert.equal(new Set(all).size, all.length);
  assert.ok([...added.bodies, ...more.bodies].every((m) => m.isSkinnedMesh && !m.visible));
});

test('warming up draws everything once and leaves nothing showing', async () => {
  const { kit } = await stage();
  // Looking the other way, as a game does when it starts
  const eye = new T.PerspectiveCamera(), view = new T.Frustum();
  eye.position.set(0, 1.6, -7), eye.updateMatrixWorld();
  view.setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse));
  const drawn = () => kit.root.children.filter((c) => c.visible && (!c.frustumCulled || view.intersectsObject(c))).length;
  let seen = 0;
  kit.warm(() => { seen = drawn(); });
  // One of its three bodies, the drops and the stains
  const skins = kit.root.children.filter((c) => c.isSkinnedMesh).length;
  assert.equal(seen, skins / 3 + 2, 'some of it is left for the first burst to build');
  assert.ok(kit.root.children.some((c) => c.frustumCulled), 'it would be drawn behind your back from now on');
  assert.equal(kit.root.children.filter((c) => c.visible).length, 0);
  assert.throws(() => kit.warm(() => { throw new Error('lost'); }), /lost/);
  assert.equal(kit.root.children.filter((c) => c.visible).length, 0);
});

test('the same seed falls the same way, and a slow frame never throws them through the floor', async () => {
  const run = async () => {
    const { kit, stand } = await stage('guard', { seed: 5 });
    kit.blow(stand(), { from: { x: 0, y: 1, z: 1 } });
    for (let i = 0; i < 60; i++) kit.step(1 / 60);
    return box(flesh(kit)).max.toArray();
  };
  assert.deepEqual(await run(), await run());
  const { kit, stand } = await stage();
  kit.blow(stand());
  for (let i = 0; i < 40; i++) { kit.step(2); assert.ok(box(flesh(kit), 40).min.y > -0.15); }
});

test('leaving while the pieces still load leaves nothing behind', async () => {
  const { scene, file, kit } = await stage('guard', {}, { pieces: null }), late = kit.add(file, 'guard-pieces.glb');
  kit.dispose();
  assert.deepEqual(await late, { materials: [], bodies: [] });
  assert.equal(scene.children.length, 0);
});
