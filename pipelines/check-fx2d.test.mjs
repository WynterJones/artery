// Particles stay inside their pool, end when they should and never touch the level.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ArteryFx2D, ArterySquash, FX_KINDS } from '../sdk/artery-fx2d.js';
import { ArteryTiles2D } from '../sdk/artery-tiles2d.js';

const DT = 1 / 60;
const steady = () => {
  let s = 11;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
};
const make = (o) => new ArteryFx2D(null, { random: steady(), calm: false, ...o });
const seen = (fx) => {
  const out = [];
  fx.draw({ image: (key, o) => out.push({ key, ...o }) });
  return out;
};

test('every kind can be thrown, drawn with real numbers, and ends', () => {
  for (const kind of Object.keys(FX_KINDS)) {
    const fx = make();
    fx.emit(kind, 50, 50, 20);
    assert.equal(fx.live, 20, kind);
    for (let i = 0; i < 6; i++) fx.step(DT);
    for (const o of seen(fx)) assert.ok([o.x, o.y, o.w, o.h, o.rot, o.alpha].every(Number.isFinite) && o.w > 0 && o.alpha <= 1, kind);
    for (let i = 0; i < 60 * 15; i++) fx.step(DT);
    assert.equal(fx.live, 0, `${kind} never ended`);
  }
  assert.throws(() => make().emit('nothing', 0, 0), /nothing/);
});

test('a full pool stops, it does not grow', () => {
  const fx = make({ size: 50 });
  fx.emit('dust', 0, 0, 500);
  assert.equal(fx.live, 50);
  assert.equal(fx._pool.length, 50);
  assert.equal(new Set(fx._pool).size, 50);
  for (let i = 0; i < 200; i++) {
    fx.emit('spark', 0, 0, 7);
    fx.step(DT);
    assert.equal(new Set(fx._pool).size, 50, 'the same objects, each once');
  }
});

test('weather keeps about the amount you asked for and follows the view', () => {
  const view = { x: 1000, y: 0, w: 480, h: 270 };
  for (const kind of ['rain', 'snow', 'mote']) {
    const fx = make();
    fx.weather = { kind, amount: 80 };
    for (let i = 0; i < 60 * 25; i++) fx.step(DT, { view });
    const on = seen(fx).filter((o) => o.x > view.x && o.x < view.x + view.w && o.y > 0 && o.y < view.h).length;
    assert.ok(on > 40 && on < 130, `${kind}: ${on} on screen`);
  }
});

test('rain stops at the floor, and nothing falls into a wall', () => {
  const tiles = new ArteryTiles2D(['....................', '....................', '....................', '####################', '####################']);
  const fx = make();
  fx.weather = { kind: 'rain', amount: 80 };
  for (let i = 0; i < 600; i++) {
    fx.step(DT, { view: { x: 0, y: 0, w: 320, h: 80 }, tiles });
    for (const p of fx._pool.slice(0, fx.live)) if (p.kind.hit && p.x > 0 && p.x < 320) assert.notEqual(tiles.at(p.x, p.y), 1);
  }
});

test('less motion means no weather, no ghosts and far fewer particles', () => {
  const fx = make({ calm: true });
  fx.weather = { kind: 'rain', amount: 80 };
  fx.ghost('hero', { x: 0, y: 0, w: 9, h: 9 });
  fx.step(DT, { view: { x: 0, y: 0, w: 320, h: 80 } });
  assert.equal(seen(fx).length, 0);
  fx.emit('dust', 0, 0, 9);
  assert.equal(fx.live, 3);
});

test('a ghost fades out and keeps nothing from the image before it', () => {
  const fx = make();
  fx.ghost('hero', { x: 5, y: 6, w: 10, h: 20, rot: 1, flip: true });
  for (let i = 0; i < 12; i++) fx.ghost('hero', { x: 5, y: 6, w: 10, h: 20 });
  assert.ok(seen(fx).every((o) => o.rot === 0 && !o.flip && o.alpha > 0));
  for (let i = 0; i < 20; i++) fx.step(DT);
  assert.equal(seen(fx).length, 0);
});

test('a squash springs back to normal, even on a terrible frame', () => {
  const s = new ArterySquash();
  s.kick(1.4, 0.6);
  s.step(0.4);
  assert.ok(s.x > 0.5 && s.x < 1.5);
  for (let i = 0; i < 60; i++) s.step(DT);
  assert.ok(Math.abs(s.x - 1) < 0.01 && Math.abs(s.y - 1) < 0.01);
});
