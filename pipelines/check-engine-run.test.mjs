// The two engines, run without a graphics card: cameras, weather, lamps and lenses, where a mistake is a
// wrong number. How they look is what `just engines` plays on a real one.
import test from 'node:test';
import assert from 'node:assert/strict';

// A WebGL that says yes to everything
const numbers = { VERSION: 7938, SCISSOR_BOX: 3088, VIEWPORT: 2978, ACTIVE_UNIFORMS: 5, ACTIVE_ATTRIBUTES: 6 };
const answers = {
  isContextLost: () => false, getExtension: () => ({}), getShaderInfoLog: () => '', getProgramInfoLog: () => '', getContextAttributes: () => ({}), getError: () => 0, checkFramebufferStatus: () => 1,
  getParameter: (k) => (k === 7938 ? 'WebGL 2.0' : k === 3088 || k === 2978 ? [0, 0, 1600, 900] : 16384),
  getShaderPrecisionFormat: () => ({ precision: 23, rangeMin: 127, rangeMax: 127 }), getProgramParameter: (p, k) => (k === 5 || k === 6 ? 0 : 1),
};
const gl = () => new Proxy({ drawingBufferWidth: 1600, drawingBufferHeight: 900 }, { get: (t, k) => t[k] ?? numbers[k] ?? (/^[A-Z0-9_]+$/.test(String(k)) ? 1 : answers[k] ?? (() => ({}))) });
const brush = () => new Proxy({}, { get: (t, k) => t[k] ?? (() => (String(k).startsWith('create') ? { addColorStop() {} } : undefined)), set: (t, k, v) => (t[k] = v, true) });
const canvas = (w = 1600, h = 900) => { const g = gl(); return { clientWidth: w, clientHeight: h, width: w, height: h, style: {}, getContext: () => g, addEventListener() {}, removeEventListener() {} }; };
Object.assign(globalThis, {
  self: globalThis, window: globalThis, innerWidth: 1600, innerHeight: 900, devicePixelRatio: 1, matchMedia: () => ({ matches: false }), addEventListener() {}, removeEventListener() {},
  requestAnimationFrame: () => 0, cancelAnimationFrame() {}, document: { createElement: () => ({ width: 1, height: 1, style: {}, getContext: brush }) },
});
const { Engine2D } = await import('../sdk/artery-engine2d.js');
const { Engine3D, LOOK_3D, T } = await import('../sdk/artery-engine3d.js');

const solid = (look) => {
  const e = new Engine3D(canvas(), { torch: null, fog: 0, lines: 0, lit: 1, ...look });
  e.renderer.render = e.renderer.clear = e.renderer.setRenderTarget = () => {};
  e.shadows.render = () => {};
  return e;
};
const frame = (e) => { e.step(1 / 60); e.draw(); };
const near = (a, b, why) => assert.ok(Math.abs(a - b) < 0.02, `${why}: ${a}, not ${b}`);

test('rain falls in a place with no hero, and a first tick of nothing does not stop it', () => {
  for (const first of [1 / 60, 0]) {
    const e = new Engine2D(canvas());
    e.enter({ w: 640, h: 360, weather: { kind: 'rain', amount: 60 } });
    e.tick(first);
    for (let i = 0; i < 60; i++) e.tick(1 / 60);
    assert.ok(Number.isFinite(e.fx._due));
  }
});

test('height is what a wide screen shows, and a tall phone gets up to twice that', () => {
  for (const height of [120, 180, 400]) {
    const seen = (w, h) => { const e = new Engine2D(canvas(w, h), { height }); e.enter({ w: 9000, h: 9000 }, { x: 4000, y: 4000 }); return e.frame.h; };
    assert.equal(seen(1600, 900), height);
    assert.equal(seen(375, 812), height * 2);
  }
});

test('the camera copes with a hero who only has a place, or faces "down"', () => {
  for (const facing of [undefined, 'down']) {
    const e = new Engine2D(canvas()), hero = { x: 900, y: 500, facing };
    e.enter({ w: 2000, h: 1000 }, hero);
    e.step(1 / 60, hero);
    assert.ok(Number.isFinite(e.stage.camera.x) && Number.isFinite(e.stage.camera.y));
  }
});

test('a mood that changes in one place stays there', () => {
  const ambient = [0.2, 0.2, 0.3], a = new Engine2D(canvas()), b = new Engine2D(canvas());
  a.enter({ w: 400, h: 200, ambient });
  a.light.ambient[0] = 1;
  assert.equal(ambient[0], 0.2);
  a.enter({ w: 400, h: 200 });
  a.light.ambient[0] = 0;
  b.enter({ w: 400, h: 200 });
  assert.equal(b.light.ambient[0], 1);
});

test('the iris closes on the right spot of a painted picture, and a strip waits for its own', () => {
  const e = new Engine2D(canvas());
  e.enter({ w: 960, h: 540 });
  let spot = null;
  e.light.wipe = (kind, much, at) => { spot = at; };
  e.light.show = () => {};
  e.show({}, { x: 0, y: 0, w: 480, h: 270 });
  e.iris(0.5, 240, 135);
  assert.deepEqual(spot, { x: 0.5, y: 0.5 });
  assert.doesNotThrow(() => e.strip('not-here-yet', 40));
});

test('a camera straight overhead has the same way up as one almost overhead', () => {
  const e = solid(), up = new T.Vector3();
  for (const z of [3, 3.001]) {
    e.watch(5, 20, z, 5, 0, 3);
    up.set(0, 1, 0).applyQuaternion(e.camera.quaternion);
    near(up.z, -1, `from z ${z}`);
  }
});

test('a lens is told the size of the picture whenever it goes on', () => {
  const e = solid(), sizes = [];
  e.lens = { open() {}, close() {}, resize: (w, h) => sizes.push([w, h]) };
  assert.deepEqual(sizes, [[1600, 900]]);
  e.lens = null;
});

test('the flash is at the muzzle in third person, and in front of your eyes in first', () => {
  const e = solid();
  e.chase(0, 1.5, 0, 0, 0);
  e.fire({ x: 1, y: 1.4, z: -2 });
  frame(e);
  near(e.flash.position.z, -2, 'muzzle');
  e.kick = 0;
  e.look(0, 1.6, 0, 0, 0);
  e.fire();
  frame(e);
  near(e.flash.position.z, -0.6, 'eyes');
});

test('a lamp takes its light with it', () => {
  const lamps = [{ x: 0, y: 2, z: 0 }], e = solid({ lamps });
  e.look(0, 1.6, 2, 0, 0);
  for (let i = 0; i < 30; i++) frame(e);
  lamps[0].x = 3, lamps[0].color = 0x3366ff;
  frame(e);
  near(e.slots[0].light.position.x, 3, 'moved');
  assert.equal(e.slots[0].light.color.getHex(), 0x3366ff);
  e.lamps = [{ x: -4, y: 2, z: 0 }];
  frame(e);
  near(e.slots[0].light.position.x, -4, 'another list');
});

test('a torch in somebody’s hand still turns off, and goes back to the camera', () => {
  const e = solid({ torch: LOOK_3D.torch });
  e.beam(true);
  e.beamFrom(4, 1, 4, 4, 1, 0);
  frame(e);
  near(e.torch.position.x, 4, 'held');
  assert.ok(e.torch.intensity > 0);
  e.beam(false);
  e.beamFrom(4, 1, 4, 4, 1, 0);
  frame(e);
  assert.equal(e.torch.intensity, 0);
  e.beam(true);
  e.beamFrom(null);
  e.look(0, 1.6, 0, 0, 0);
  frame(e);
  assert.ok(Math.abs(e.torch.position.x) < 1);
});

test('a shot that met nothing leaves no mark, and letting go twice is fine', () => {
  const e = solid();
  assert.doesNotThrow(() => e.hit(null));
  e.add(new T.Mesh(new T.BoxGeometry(), new T.MeshStandardMaterial()));
  let freed = 0;
  e.scene.traverse((o) => o.geometry?.addEventListener('dispose', () => freed++));
  e.destroy();
  assert.ok(freed > 0);
});
