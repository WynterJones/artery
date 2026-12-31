// First-person shooter rules that decide whether it's playable: node --test pipelines/check-fps.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { ArteryFpsLoop } from '../sdk/artery-loops.js';

const DEG = 180 / Math.PI;
const idle = { moveX: 0, moveZ: 0, lookDX: 0, lookDY: 0 };
const foe = (x, z = 0) => ({
  id: 1, team: 1, kind: 2, alive: true, x, y: 0, z, yaw: 0, turretYaw: 0,
  hp: 9999, maxHp: 9999, aimHeight: 1.32, headHeight: 1.78, animT: 0, flash: 0, aiCd: 99,
});
const game = (...units) => {
  const g = new ArteryFpsLoop({ seed: 7 });
  g.x = 0;
  g.pitch = 0;
  g.units.length = 0;
  g.units.push(...units);
  return g;
};
const facing = (g) => g.firstPersonCam.target.map((v, i) => v - g.firstPersonCam.eye[i]);
const run = (g, sec, input, fps = 60) => { for (let t = 0; t < sec; t += 1 / fps) g.step(1 / fps, input); };

test('mouse right turns right, the same right that D strafes to', () => {
  const g = game(foe(40));
  g.step(1 / 60, { ...idle, lookDX: 0.2 });
  const view = facing(g);
  const s = game(foe(40));
  run(s, 0.5, { ...idle, moveX: 1 });
  assert.ok(s.z > 1, 'D moves toward +z when facing +x');
  assert.ok(view[2] > 0.15, 'so the view has to swing toward +z too');
  assert.equal(g.roll, 0, 'and looking around never tilts the horizon');
});

test('mouse down looks down', () => {
  const g = game(foe(40));
  g.step(1 / 60, { ...idle, lookDY: 0.2 });
  assert.ok(facing(g)[1] < -0.15);
});

test('a long burst stays near the crosshair and settles by itself', () => {
  const g = game(foe(-40));
  run(g, 2, { ...idle, fireHeld: true });
  assert.ok(g.firstPersonCam.pitch * DEG < 1.8, `climbed ${(g.firstPersonCam.pitch * DEG).toFixed(2)} degrees`);
  run(g, 0.8, idle);
  assert.ok(Math.abs(g.firstPersonCam.pitch * DEG) < 0.05);
});

test('the round goes where the crosshair points: heads, chests and near misses', () => {
  for (const d of [4, 10, 20, 30]) {
    const at = (h, z = 0) => {
      const g = game(foe(d, z));
      g.pitch = Math.atan2(h - 1.66, d);
      g.step(1 / 60, { ...idle, fireHeld: true });
      return g.events.find((e) => e.kind === 'popup')?.text || 'miss';
    };
    assert.match(at(1.7), /^HEADSHOT/, `head at ${d} m`);
    assert.equal(at(1.1), '-34', `chest at ${d} m`);
    if (d >= 20) assert.equal(at(1.3, 1), '-34', `just off the shoulder at ${d} m gets aim help`);
    assert.equal(at(1.3, 0.78 + d * 0.2), 'miss', `well wide at ${d} m`);
  }
});

test('aiming narrows the view and slows the look with it', () => {
  const g = game(foe(40));
  run(g, 0.6, { ...idle, aimHeld: true });
  const { fovY } = g.firstPersonCam;
  assert.ok(fovY < 0.58);
  const yaw = g.yaw;
  g.step(1 / 60, { ...idle, aimHeld: true, lookDX: 0.1 });
  assert.ok(g.yaw - yaw < 0.06 && g.yaw - yaw > 0.04);
  run(g, 0.6, idle);
  assert.ok(g.firstPersonCam.fovY > 0.94);
});

test('slow or uneven frames never throw the camera', () => {
  for (const fps of [144, 60, 20, 12, 10]) {
    const g = game(foe(8));
    for (let t = 0; t < 3; t += 1 / fps) {
      Object.assign(g.units[0], { x: 8, z: 0, hp: 9999 });
      g.step(1 / fps, { ...idle, fireHeld: true });
      const y = g.firstPersonCam.eye[1];
      assert.ok(y > 1.5 && y < 1.8, `eye at ${y.toFixed(2)} m, ${fps} fps`);
    }
  }
});

test('every wave starts a run away, on the bridge, after a breath', () => {
  for (const x of [-27, -18, 0, 4, 5, 15, 27]) {
    const g = game();
    g.x = x;
    run(g, 1, idle);
    assert.equal(g.units.length, 0, 'nobody for the first second');
    run(g, 0.4, idle);
    assert.ok(g.units.length >= 5);
    for (const u of g.units) {
      assert.ok(Math.abs(u.x) <= 27 && Math.hypot(u.x - g.x, u.z - g.z) > 14.5, `player ${x}, enemy ${u.x.toFixed(1)}`);
    }
  }
});
