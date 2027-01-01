// What a game puts over and into the picture: places on the page, a canvas of one fixed size, names and health
// bars, sparks and smoke, and sound. None of it needs a graphics card. `just engines` looks at it on a real one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { canvas, element } from './fake-page.mjs';

const { Engine2D } = await import('../sdk/artery-engine2d.js');
const { Engine3D, T } = await import('../sdk/artery-engine3d.js');
const { ArteryBars } = await import('../sdk/artery-bars.js');
const { Effects3D } = await import('../sdk/artery-fx3d.js');
const { GameSound } = await import('../studio/src/artery-sound.js');
const { sideOf } = await import('../sdk/artery-sight.js');
const { PlatformView } = await import('../sdk/artery-platform-view.js');
const { ArteryApp } = await import('../studio/src/artery-app.js');
const { joinModel } = await import('../sdk/artery-model.js');

const near = (a, b, why, by = 0.5) => assert.ok(Math.abs(a - b) < by, `${why}: ${a}, not ${b}`);
const solid = (look) => {
  const e = new Engine3D(canvas(), { torch: null, fog: 0, lines: 0, lit: 1, ...look });
  e.renderer.render = e.renderer.clear = e.renderer.setRenderTarget = () => {};
  e.shadows.render = () => {};
  return e;
};

test('a painted game gets exactly the pixels it asked for, at any size on the page', () => {
  for (const [w, h] of [[1600, 900], [375, 812]]) {
    const c = canvas(w, h), e = new Engine2D(c, { size: { w: 640, h: 360 }, lead: null });
    e.enter({ w: 640, h: 360 });
    e.step(0);
    assert.deepEqual([c.width, c.height, e.stage.viewW, e.stage.viewH], [640, 360, 640, 360]);
    const at = e.over(320, 90);
    near(at.x, w / 2, 'across'), near(at.y, h / 4, 'down');
    e.resize(360, 640);
    assert.deepEqual([c.width, c.height, e.frame.w, e.frame.h], [360, 640, 360, 640]);
  }
});

test('zoom shows less of the level, and the middle stays in the middle', () => {
  const e = new Engine2D(canvas(), { height: 180, lead: null }), hero = { x: 400, y: 300 };
  e.enter({ w: 2000, h: 2000 }, hero);
  e.step(1 / 60, hero);
  const wide = e.frame.w;
  e.zoom = 2;
  for (let i = 0; i < 300; i++) e.step(1 / 60, hero);
  near(e.frame.w, wide / 2, 'the width of the view', 1);
  const at = e.over(hero.x, hero.y);
  near(at.x, 800, 'the hero across', 40);
});

test('a place in 3D lands on the page where the camera sees it, and behind you counts as out of sight', () => {
  const e = solid();
  e.look(0, 1.6, 0, 0, 0);
  const ahead = e.over(0, 1.6, -5);
  near(ahead.x, 800, 'across'), near(ahead.y, 450, 'down');
  assert.ok(ahead.seen);
  assert.ok(!e.over(0, 1.6, 5).seen);
  assert.ok(e.over(1, 1.6, -5).x > 800);
  // Turning right moves it left, in the same frame
  e.look(0, 1.6, 0, 0.3, 0);
  assert.ok(e.over(0, 1.6, -5).x < 800);
});

test('a tap finds the ground and the thing that was tapped, and the sky is nobody', () => {
  const e = solid(), crate = new T.Group();
  crate.add(new T.Mesh(new T.BoxGeometry(1, 1, 1)));
  crate.position.set(0, 1.6, -5);
  crate.updateMatrixWorld(true);
  e.look(0, 1.6, 0, 0, 0);
  const hit = e.pick(800, 450, [crate]);
  assert.equal(hit.object, crate);
  near(hit.far, 4.5, 'how far', 0.01);
  assert.equal(e.pick(20, 20, [crate]), null);
  const floor = e.ground(800, 700);
  assert.ok(floor.z < 0 && Math.abs(floor.x) < 0.01 && floor.y === 0);
  assert.equal(e.ground(800, 100), null);
});

test('a bar follows somebody, shrinks with them and goes when it is told', () => {
  const host = element(), c = canvas(), e = new Engine2D(c, { lead: null, height: 180 });
  e.enter({ w: 640, h: 360 });
  e.step(0);
  const bars = new ArteryBars(e, { host }), foe = { x: 100, y: 90, hp: 50 };
  const bar = bars.follow(foe, { name: 'Butcher', full: 100, lift: 10 });
  bars.step(0);
  assert.equal(bar.fill.style.transform, 'scaleX(0.5)');
  assert.equal(bar.el.style.visibility, 'visible');
  const at = e.over(100, 80); // y points down in 2D, so up is less
  assert.ok(bar.el.style.transform.startsWith(`translate(${at.x.toFixed(1)}px,${at.y.toFixed(1)}px)`));
  foe.hp = -20;
  foe.x = 9999;
  bars.step(0.1);
  assert.equal(bar.fill.style.transform, 'scaleX(0)');
  assert.equal(bar.el.style.visibility, 'hidden');
  bar.remove();
  foe.x = 100;
  bars.step(0.1);
  assert.equal(bar.el.style.visibility, 'hidden');
  bars.destroy();
  assert.equal(host.children.length, 0);
});

test('a number floats off and is gone, and too many at once reuse the oldest', () => {
  const e = new Engine2D(canvas(), { lead: null, height: 180 });
  e.enter({ w: 640, h: 360 });
  e.step(0);
  const bars = new ArteryBars(e, { host: element(), most: 3 }), at = { x: 100, y: 90 };
  const first = bars.pop(at, 12);
  bars.step(0.1);
  assert.deepEqual([first.el.textContent, first.el.style.visibility], [12, 'visible']);
  bars.step(1);
  assert.equal(first.el.style.visibility, 'hidden');
  for (let i = 0; i < 9; i++) bars.pop(at, i);
  assert.equal(bars.layer.children.length, 3);
  bars.step(0.1);
  bars.clear();
  assert.ok(bars.layer.children.every((n) => n.style.visibility === 'hidden'));
});

test('sparks live as long as they should, land on the floor and never outgrow their pool', () => {
  const e = solid(), fx = new Effects3D(e, { most: 40, random: () => 0.5 }), [dull, glow] = fx.pools;
  fx.burst({ x: 0, y: 1, z: 0 }, { n: 10, life: 0.5, fall: 30, floor: 0, glow: true });
  fx.step(0.01);
  assert.equal(glow.draw.mesh.geometry.instanceCount, 10);
  assert.equal(dull.draw.mesh.visible, false);
  for (let i = 0; i < 24; i++) fx.step(1 / 60);
  assert.ok(glow.list.slice(0, 10).every((s) => s.y === 0), 'one fell through the floor');
  for (let i = 0; i < 12; i++) fx.step(1 / 60);
  assert.equal(glow.draw.mesh.visible, false);
  fx.burst({ x: 0, y: 1, z: 0 }, { n: 500, life: 1 });
  fx.step(0.01);
  assert.equal(dull.draw.mesh.geometry.instanceCount, 40);
  fx.reset();
  assert.equal(dull.draw.mesh.geometry.instanceCount, 0);
});

test('a game is silent until the first press, and remembers what the settings said before it', () => {
  const sound = new GameSound(), did = [];
  sound.sfx = new Proxy({}, { get: (_, k) => (...a) => did.push([k, ...a]) });
  sound.music = new Proxy({}, { get: (_, k) => (...a) => did.push([`music ${String(k)}`, ...a]) });
  sound.mine('shot');
  sound.at('door', { x: 1, z: 2 });
  sound.tension(1);
  sound.setMusic(false);
  assert.deepEqual(did, []);
  sound.start();
  sound.start();
  assert.deepEqual(did.map(([k]) => k), ['init', 'unlock']);
  sound.setMusic(true);
  sound.setMusic(true);
  sound.mine('shot');
  sound.at('door', null);
  assert.deepEqual(did.map(([k]) => k).slice(2), ['music start', 'playUi']);
});

test('a warning knows which side it is on', () => {
  const p = { x: 0, z: 0, yaw: 0 };
  const [ahead, right, behind, left] = [[0, -3], [3, 0], [0, 3], [-3, 0]].map(([x, z]) => sideOf(p, { x, z }));
  assert.equal(new Set([ahead, right, behind, left]).size, 4);
  assert.equal(sideOf({ ...p, yaw: Math.PI / 2 }, { x: 3, z: 0 }), ahead);
});

test('a walk goes round and round a long way left of where it began, however many pictures it has', () => {
  for (const walk of [[2, 3, 4, 5, 6, 7], [2, 3, 4]]) {
    const seen = new Set(), clips = { stand: [0, 1], walk };
    const view = Object.assign(Object.create(PlatformView.prototype), {
      stage: { image() {} }, figures: { foe: { sheet: 'guard', w: 10, h: 20, x: 5, mark: 30, clips } },
      engine: { time: 1, cell: (...c) => (seen.add(c[4] / 10), {}) },
    });
    for (let x = 9000; x > 8800; x--) view.foe({ facing: -1, vx: -40, mood: 'patrol', t: 1 }, x, 0);
    assert.deepEqual([...seen].sort(), walk);
  }
});

test('the title playing by itself never saves over where you got to', () => {
  const app = (demo) => Object.assign(Object.create(ArteryApp.prototype), { demo, totals: ['coins'], total: () => 9, save: { state: { reached: 2, before: { coins: 4 } }, markDirty() {}, flush() {} } });
  const title = app(true), played = app(false);
  title.checkpoint(0);
  played.checkpoint(3);
  assert.deepEqual(title.save.state, { reached: 2, before: { coins: 4 } });
  assert.deepEqual(played.save.state, { reached: 3, before: { coins: 9 } });
});

test('fog can roll into a place that began with clear air', () => {
  const e = solid();
  assert.ok(!e.scene.fog);
  e.air(0x102030);
  assert.ok(!e.scene.fog, 'changing the colour brought fog with it');
  e.air(0x405060, 0.08);
  assert.equal(e.scene.fog.density, 0.08);
  e.air(0x000000);
  assert.equal(e.scene.fog.density, 0.08);
  assert.equal(e.scene.fog.color.getHex(), 0);
});

test('a part that glows is left out of a join, so it keeps its glow', () => {
  const part = (material) => ({ name: 'part', node: 0, material, attributes: { position: { array: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]) }, normal: { array: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]) } }, index: new Uint16Array([0, 1, 2]) });
  const model = { moves: new Map(), bones: [{ name: 'root' }], above: [-1], world: [new T.Matrix4().toArray()], materials: [{}, { emissiveFactor: [0, 0, 0] }, { emissiveFactor: [1, 0.4, 0] }], meshes: [part(0), part(1), part(2)] };
  const joined = joinModel(model);
  assert.equal(joined.meshes.length, 2);
  assert.ok(joined.meshes.includes(model.meshes[2]));
});
