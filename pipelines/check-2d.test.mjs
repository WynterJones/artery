// The 2D stage's rules: camera bounds, clips, and a walker that lands, falls and jumps late.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ArteryWalker2D, clampCamera, clipFrame } from '../sdk/artery-2d.js';
import { ArteryJuiceDirector } from '../sdk/artery-juice.js';

const DT = 1 / 60;
const world = { x: 0, w: 1000 };
const floor = { x: 0, y: 500, w: 1000 };
const ledge = { x: 400, y: 380, w: 200 };
const make = (at = {}) => {
  const w = new ArteryWalker2D(new ArteryJuiceDirector({ coyoteTimeMs: 135, inputBufferMs: 155 }), { x: 100, y: 500, half: 20, jump: 1000, gravity: 2500, ...at });
  w.step(DT, {}, [floor, ledge], world);
  return w;
};
const run = (w, frames, input, tops = [floor, ledge]) => {
  let high = w.y;
  for (let i = 0; i < frames; i++) {
    w.step(DT, typeof input === 'function' ? input(i) : input, tops, world);
    high = Math.min(high, w.y);
  }
  return high;
};

test('the camera stays in the world and centers a small one', () => {
  assert.deepEqual(clampCamera(-50, 900, 400, 300, { w: 1000, h: 600 }), { x: 0, y: 300 });
  assert.deepEqual(clampCamera(10, 10, 400, 300, { w: 200, h: 100 }), { x: -100, y: -100 });
});

test('clips loop or hold their last frame', () => {
  const clip = { frames: ['a', 'b', 'c'], fps: 10 };
  assert.equal(clipFrame(clip, 0.35), 'a');
  assert.equal(clipFrame({ ...clip, loop: false }, 9), 'c');
});

test('walks, stops at the edge of the world and stays on the floor', () => {
  const w = make();
  run(w, 400, { moveX: 1 });
  assert.equal(w.x, 980);
  assert.equal(w.y, 500);
  assert.ok(w.grounded);
});

test('a held jump goes higher than a tap, and both land', () => {
  const held = make();
  const tap = make();
  const hi = run(held, 90, (i) => ({ jumpJustPressed: i === 0, jumpHeld: true }));
  const lo = run(tap, 90, (i) => ({ jumpJustPressed: i === 0, jumpHeld: i < 3 }));
  assert.ok(hi < lo - 40, `held ${hi}, tap ${lo}`);
  assert.ok(held.grounded && tap.grounded);
});

test('jumps up through a ledge and lands on top of it', () => {
  const w = make({ x: 500 });
  run(w, 90, (i) => ({ jumpJustPressed: i === 0, jumpHeld: true }));
  assert.equal(w.y, 380);
});

test('a jump just after leaving a ledge still counts, a late one does not', () => {
  for (const [wait, jumps] of [[4, true], [14, false]]) {
    const w = make({ x: 590, y: 380 });
    while (w.grounded) w.step(DT, { moveX: 1 }, [floor, ledge], world);
    run(w, wait, { moveX: 1 });
    w.step(DT, { moveX: 1, jumpHeld: true, jumpJustPressed: true }, [floor, ledge], world);
    assert.equal(w.vy < 0, jumps, `after ${wait} frames`);
  }
});
