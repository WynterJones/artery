import test from 'node:test';
import assert from 'node:assert/strict';
import { BattleCamera } from '../sdk/artery-battlecam.js';

function fakeEngine(w = 1280, h = 720, still = false) {
  const calls = [];
  return {
    canvas: { clientWidth: w, clientHeight: h },
    aspect: w / h,
    still,
    shift: 0,
    focus: null,
    set: { view: { least: 69, most: 108, across: 0.61 } },
    watch(...args) { calls.push(args); },
    calls,
  };
}

test('BattleCamera frames two sides, shifts for HUD insets, and calls Engine3D.watch()', () => {
  const cam = new BattleCamera({ bounds: [-32, 32] });
  const engine = fakeEngine(1280, 720);
  cam.insets(48, 160);
  cam.frame([{ x: -12, z: 0 }, { x: -8, z: 2 }], [{ x: 10, z: 0 }, { x: 14, z: -2 }], { snap: true });
  cam.apply(engine, 1 / 60);

  assert.equal(engine.calls.length, 1);
  const [ex, ey, ez, tx, ty, tz] = engine.calls[0];
  assert.ok(Math.abs(tx - 1) < 1e-4, `expected midpoint x=1, got ${tx}`);
  assert.ok(ey > ty && ez > tz, 'camera sits elevated and south of the battle lane');
  assert.ok(engine.shift > 0.1 && engine.shift < 0.25, `expected positive HUD shift, got ${engine.shift}`);
  assert.ok(Math.abs(engine.focus.x - 1) < 1e-4);
  assert.ok(cam.visibleHalfSpan > 8);
});

test('BattleCamera swings to an acting fighter on turn() and pulls back on release()', () => {
  const cam = new BattleCamera();
  const engine = fakeEngine();
  cam.frame({ x: -10, z: 0 }, { x: 10, z: 0 }, { snap: true });
  cam.turn({ x: 14, z: -1, team: 1 }, { x: 8, z: 0 }, { dist: 9, snap: true });
  cam.apply(engine, 1 / 60);
  assert.ok(cam.panX > 10 && cam.dist < 16);

  cam.release();
  for (let i = 0; i < 120; i++) cam.apply(engine, 1 / 60);
  assert.ok(Math.abs(cam.panX) < 1.5, `camera should glide back toward center, got ${cam.panX}`);
  assert.ok(cam.dist > 25, `camera should pull back to battle distance, got ${cam.dist}`);
});

test('BattleCamera tracks live clashes, honors manual pan auto-return, and respects reduced motion', () => {
  const cam = new BattleCamera();
  const units = [
    { team: 0, kind: 1, alive: true, x: 4, z: 0, animState: 2 },
    { team: 1, kind: 2, alive: true, x: 12, z: 0, animState: 2 },
  ];
  for (let i = 0; i < 90; i++) cam.track(units, 1 / 60, { fallbackX: 0 });
  assert.ok(cam.panX > 6 && cam.panX < 10, `expected clash tracking around x=8, got ${cam.panX}`);

  cam.pan(-15, { hold: 0.5 });
  assert.equal(cam.manual, true);
  assert.ok(cam.panX < -4);
  cam.track(units, 0.6, { fallbackX: 0 });
  assert.equal(cam.manual, false);

  const calmCam = new BattleCamera();
  const calmEngine = fakeEngine(1280, 720, true);
  calmCam.frame({ x: -8, z: 0 }, { x: 8, z: 0 }, { snap: true });
  calmCam.shake(1.0);
  calmCam.apply(calmEngine, 0);
  const [ex, ey, ez] = calmEngine.calls[0];
  calmCam.apply(calmEngine, 0);
  const [ex2, ey2, ez2] = calmEngine.calls[1];
  // With still=true, shake adds zero jitter
  assert.equal(Math.hypot(ex2 - ex, ey2 - ey, ez2 - ez), 0);
});
