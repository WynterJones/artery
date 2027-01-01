// One description of space, asked by feet, eyes, bullets and chasers: node --test pipelines/check-level.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ArterySpace, ArteryPursuer, Pursuit, loopToFieldYaw, fieldToLoopYaw, fieldForward, loopForward } from '../sdk/artery-space.js';
import { ArteryFpsLoop } from '../sdk/artery-loops.js';
import { locomotion, threats } from '../sdk/artery-fps.js';

const root = path.resolve(import.meta.dirname, '..');
const read = (p) => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'));
const CELLAR = 'demos/cellar-ref/cellar.alevel.json';
const cellar = () => new ArterySpace(read(CELLAR));
const near = (a, b, slack = 1e-6) => assert.ok(Math.abs(a - b) <= slack, `${a} should be ${b}`);

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'artery-level-'));
test.after(() => fs.rmSync(tmp, { recursive: true }));
execFileSync('go', ['build', '-o', path.join(tmp, 'pack'), 'pipelines/level-pack/main.go'], { cwd: root });
let n = 0;
const compile = (level) => {
  const file = path.join(tmp, `${n++}`);
  fs.writeFileSync(`${file}.in`, JSON.stringify(level));
  execFileSync(path.join(tmp, 'pack'), ['-in', `${file}.in`, '-out', `${file}.out`]);
  return JSON.parse(fs.readFileSync(`${file}.out`, 'utf8'));
};

test('the compiled files are current, and the canyon matches the boxes the core collides with', () => {
  assert.deepEqual(read(CELLAR), compile(read('demos/cellar-ref/cellar.level.json')));
  const canyon = read('studio/assets/levels/iron-canyon.alevel.json');
  execFileSync(path.join(tmp, 'pack'), ['-demo', '-out', path.join(tmp, 'demo')]);
  assert.deepEqual(canyon, JSON.parse(fs.readFileSync(path.join(tmp, 'demo'), 'utf8')));
  const core = fs.readFileSync(path.join(root, 'core/src/slices.blood'), 'utf8');
  const calls = (name) => [...core.matchAll(new RegExp(`${name}\\(mut w\\.\\w+,([^)]+)\\)`, 'g'))].map((m) => m[1].split(',').map((v) => Number(v) / 1000));
  assert.deepEqual(canyon.solids.map((s) => [s.minX, s.minZ, s.maxX, s.maxZ]), calls('nav_add_obstacle_milli'));
  assert.deepEqual(canyon.manifest.ramps.map((r) => [r.x0, r.x1, r.x2, r.x3, r.zMin, r.zMax, r.yTop]), calls('nav_add_ramp'));
});

test('an old compiled level is refused by name', () => {
  assert.throws(() => new ArterySpace({ schema: 'artery.level.v1' }), /v3, got artery\.level\.v1/);
});

test('a level compiled before ramps had an axis still loads, and answers the same', () => {
  for (const file of [CELLAR, 'studio/assets/levels/iron-canyon.alevel.json']) {
    const now = read(file), { ramps, groundY, ...rest } = now, a = new ArterySpace(now), b = new ArterySpace({ ...rest, schema: 'artery.level.v2' });
    assert.ok(ramps.length);
    for (let x = a.minX + 0.3; x < a.maxX; x += 0.83) for (let z = a.minZ + 0.3; z < a.maxZ; z += 0.79) {
      assert.equal(a.floorAt(x, z), b.floorAt(x, z));
      assert.equal(a.blocked(x, z), b.blocked(x, z));
    }
  }
});

test('looking around finds the room behind any doorway a body fits through, wherever the door is', () => {
  const wall = (minX, maxX) => ({ id: `w${minX}`, minX, maxX, minZ: -0.1, maxZ: 0.1, floor: 0, top: 3, material: 'brick', move: true, sight: true, shot: true });
  for (const width of [0.7, 0.8, 0.9]) for (let i = 0; i < 25; i++) {
    const at = -1 + i * 0.0837, door = { ...wall(at, at + width), id: 'door' };
    const space = new ArterySpace({
      schema: 'artery.level.v3', id: 'two rooms', groundY: 0, ramps: [], cells: [], solids: [wall(-6, at), door, wall(at + width, 6)],
      grid: { origin: [-6, -5], cellSize: 0.5, cols: 24, rows: 20 }, manifest: { boundsXZ: [-6, -5, 6, 5] },
    });
    const from = { x: 0, z: -3 }, across = () => space.explore(from, { radius: 0.27, reach: 12 }, (p) => p.z > 1);
    assert.equal(across(), null, 'closed');
    space.setSolid('door', false);
    const way = across();
    assert.ok(way, `${width} m at ${at}`);
    // It crosses the wall inside the doorway, and it's no detour
    const cross = way.path.findIndex((p) => p.z > -0.1), a = way.path[cross - 1] ?? from, b = way.path[cross];
    const x = b.z > 0.1 ? a.x + (b.x - a.x) * (0 - a.z) / (b.z - a.z) : b.x;
    assert.ok(x > at - 0.1 && x < at + width + 0.1, `through the wall at ${x}`);
    const walk = space.findPath(from, way, 0.27);
    const direct = [from, ...walk].reduce((n, p, k, all) => n + (k ? Math.hypot(p.x - all[k - 1].x, p.z - all[k - 1].z) : 0), 0);
    assert.ok(way.length > direct - 0.3 && way.length < direct * 1.2 + 0.7, `${way.length} against ${direct}`);
  }
});

test('every query gives the same answer after the whole level moves', () => {
  const source = read('demos/cellar-ref/cellar.level.json');
  const shift = (o, x, z) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, /^(minX|maxX|x\d)$/.test(k) ? v + x : /^(minZ|maxZ|zMin|zMax)$/.test(k) ? v + z : v]));
  for (const [dx, dz] of [[100, 100], [-412.5, 73.25]]) {
    const moved = compile({ ...source, boundsXZ: source.boundsXZ.map((v, i) => v + (i % 2 ? dz : dx)), ramps: source.ramps.map((r) => shift(r, dx, dz)), obstacles: source.obstacles.map((o) => shift(o, dx, dz)), zones: [] });
    const home = read(CELLAR);
    assert.deepEqual(moved.cells.map((c) => [c.c, c.r, c.solids]), home.cells.map((c) => [c.c, c.r, c.solids]));
    const a = new ArterySpace(home), b = new ArterySpace(moved);
    for (let x = 0.4; x < 16; x += 0.73) for (let z = 0.4; z < 12; z += 0.71) {
      assert.equal(a.blocked(x, z), b.blocked(x + dx, z + dz), `${x},${z}`);
      near(a.floorAt(x, z), b.floorAt(x + dx, z + dz), 1e-9);
      assert.equal(a.sight({ x, y: 1.5, z }, { x: 13, y: 1.4, z: 7 }), b.sight({ x: x + dx, y: 1.5, z: z + dz }, { x: 13 + dx, y: 1.4, z: 7 + dz }));
    }
  }
});

test('the furnace stops shots from both sides, and a high throw clears it', () => {
  const s = cellar();
  const west = { x: 9, y: 1.4, z: 5.7 }, east = { x: 13, y: 1.4, z: 5.7 };
  for (const [a, b, face] of [[west, east, 10], [east, west, 11.8]]) {
    const hit = s.sweep(a, b);
    assert.equal(hit.id, 'furnace');
    assert.equal(hit.material, 'iron');
    near(hit.x, face);
    assert.equal(Math.sign(hit.normal.x), Math.sign(a.x - b.x));
    assert.equal(s.sight(a, b), false);
  }
  // The same throw as a moving ball, one tick at a time
  const lob = (height) => {
    let at = { x: 9, y: 1.4, z: 5.7 };
    for (let i = 1; i <= 60; i++) {
      const t = i / 60, next = { x: 9 + 4 * t, y: 1.4 + height * 4 * t * (1 - t), z: 5.7 };
      const hit = s.sweep(at, next, { radius: 0.06 });
      if (hit) return hit.id;
      at = next;
    }
    return 'clear';
  };
  assert.equal(lob(0.2), 'furnace');
  assert.equal(lob(2.2), 'clear');
});

test('a low table stops feet and keeps sight, and glass stops shots and keeps sight', () => {
  const s = cellar();
  const a = { x: 13.6, y: 1.5, z: 7.2 }, b = { x: 13.6, y: 1.4, z: 9.8 };
  assert.equal(s.sight(a, b), true);
  assert.equal(s.sweep(a, b), null);
  assert.equal(s.clearWalk(a, b), false);
  assert.equal(s.blocked(13.6, 8.4), true);
  assert.equal(s.sweep({ ...a, y: 0.5 }, { ...b, y: 0.5 }).id, 'table');
  // The same answer written over an old one, which comes back itself
  const low = [{ ...a, y: 0.5 }, { ...b, y: 0.5 }], used = s.sweep(...low), down = [{ ...a, y: 3 }, { ...a, y: -3 }];
  assert.equal(s.sweep(...down, { into: used }), used);
  assert.deepEqual(used, s.sweep(...down));
  assert.deepEqual(s.sweep(...low, { into: used }), s.sweep(...low));
  const inside = { x: 7, y: 1.5, z: 11 }, outside = { x: 9, y: 1.5, z: 11 };
  assert.equal(s.sight(inside, outside), true);
  assert.equal(s.sweep(inside, outside).id, 'window');
});

test('the door is one thing: closed for feet, eyes and shots, then open for all three', () => {
  const s = cellar();
  const a = { x: 5, y: 1.5, z: 3.55 }, b = { x: 8, y: 1.4, z: 3.55 };
  assert.equal(s.sight(a, b), false);
  assert.equal(s.sweep(a, b).id, 'door');
  assert.equal(s.findPath(a, b), null, 'there is no other way in');
  s.setSolid('door', false);
  assert.equal(s.sight(a, b), true);
  assert.equal(s.sweep(a, b), null);
  assert.equal(s.findPath(a, b).length, 1);
  assert.throws(() => s.setSolid('dorr', true), /dorr/);
});

test('what falls lands on the highest thing under it', () => {
  const solid = (id, more) => ({ id, minX: 0, maxX: 2, minZ: 0, maxZ: 1, floor: 0, top: 0.8, material: 'wood', move: true, sight: false, shot: true, camera: false, ...more });
  const s = new ArterySpace({ ...read(CELLAR), solids: [solid('table'), solid('shelf', { minX: 1, floor: 1.8, top: 2 }), solid('fog', { minX: 3, maxX: 4, shot: false })] });
  near(s.topAt(0.5, 0.5), 0.8);
  near(s.topAt(1.5, 0.5), 2);
  near(s.topAt(1.5, 0.5, 1.5), 0.8);
  near(s.topAt(1.5, 0.5, 0.4), 0);
  near(s.topAt(3.5, 0.5), 0);
  near(s.topAt(2.5, 10), s.floorAt(2.5, 10));
  s.setSolid('table', false);
  near(s.topAt(0.5, 0.5), 0);
});

test('ground stops a shot, a ramp climbs from its foot and not from its side', () => {
  const s = cellar();
  near(s.floorAt(2.5, 10), 0.8);
  const hit = s.sweep({ x: 14, y: 1.5, z: 2 }, { x: 14, y: -1.5, z: 4 });
  assert.equal(hit.id, 'ground');
  near(hit.y, 0);
  assert.equal(s.sight({ x: 4.5, y: 1, z: 8 }, { x: 4.5, y: 1, z: 11.8 }), false, 'the landing hides what is behind it');
  const slope = s.sweep({ x: 2.5, y: 3, z: 10 }, { x: 2.5, y: 0, z: 10 });
  near(slope.y, 0.8);
  const walker = { x: 0.5, z: 10 };
  for (let i = 0; i < 160; i++) s.move(walker, 0.025, 0);
  near(s.floorAt(walker.x, walker.z), 1.6);
  const side = { x: 4.5, z: 8 };
  for (let i = 0; i < 240; i++) s.move(side, 0, 0.025);
  assert.ok(side.z < 9.01 && s.floorAt(side.x, side.z) === 0, 'nobody walks up a 1.6 m drop');
  for (let i = 0; i < 80; i++) s.move(walker, 0, -0.025);
  assert.ok(walker.z < 8.5, 'stepping off it is fine');
});

test('fast movers never pass through a thin wall, and slide along it', () => {
  const s = cellar();
  for (const step of [0.02, 0.5, 3, 9]) {
    const p = { x: 5, z: 6 };
    s.move(p, step * Math.ceil(4 / step), 0.4);
    assert.ok(p.x <= 6 - 0.27 + 1e-6, `${step} m at once ended at ${p.x}`);
    near(p.z, 6.4);
  }
  const wedged = { x: 6.1, z: 8 };
  for (let i = 0; i < 60; i++) s.move(wedged, 0.05, 0);
  assert.ok(wedged.x > 6.4, 'a body that starts inside a wall can walk out');
});

test('a chase camera stops in front of the wall', () => {
  const s = cellar();
  const cam = s.camera({ x: 7, y: 1.5, z: 6 }, { x: 4, y: 2, z: 6 });
  assert.ok(cam.x >= 6.2 + 0.15 - 1e-6 && cam.x < 6.5);
});

test('a chaser regains sight around the furnace from everywhere it can stand', () => {
  const s = cellar();
  let runs = 0;
  for (const target of [{ x: 10.9, y: 1.5, z: 4.3 }, { x: 10.9, y: 1.5, z: 7.1 }, { x: 9.3, y: 1.5, z: 5.7 }, { x: 12.5, y: 1.5, z: 5.7 }]) {
    for (let x = 6.75; x < 16; x += 1) for (let z = 0.5; z < 12; z += 1) {
      if (s.blocked(x, z, 0.35)) continue;
      const a = { x, z }, chase = new ArteryPursuer(s, { radius: 0.35, speed: 2.4 });
      let seen = -1;
      for (let i = 0; i < 60 * 12 && seen < 0; i++) {
        if (s.sight(target, { x: a.x, y: 1.4, z: a.z })) seen = i;
        chase.step(a, target, 1 / 60);
        assert.equal(s.blocked(a.x, a.z, 0.35), false, 'never inside anything');
      }
      runs++;
      assert.ok(seen >= 0, `from ${x},${z} to ${target.x},${target.z} it ended at ${a.x.toFixed(2)},${a.z.toFixed(2)}`);
    }
  }
  assert.ok(runs > 200);
});

test('a chaser squeezes through a doorway barely wider than it is', () => {
  const s = cellar();
  s.setSolid('door', false);
  const a = { x: 2, z: 1 }, target = { x: 14, z: 2 };
  const chase = new ArteryPursuer(s, { radius: 0.52, speed: 3 });
  for (let i = 0; i < 60 * 10 && chase.step(a, target, 1 / 60) !== Pursuit.ARRIVED; i++);
  assert.equal(chase.state, Pursuit.ARRIVED);
});

test('shoved back by something the level does not know about, it finds another way', () => {
  const s = cellar();
  const a = { x: 9, z: 8 }, target = { x: 15, z: 7.3 };
  const crowd = { x: 11.5, z: 7.6, r: 0.8 };
  const chase = new ArteryPursuer(s, { radius: 0.3, speed: 2.4 });
  const states = new Set();
  for (let i = 0; i < 60 * 15 && chase.state !== Pursuit.ARRIVED || i === 0; i++) {
    const { x, z } = a;
    states.add(chase.step(a, target, 1 / 60));
    if (Math.hypot(a.x - crowd.x, a.z - crowd.z) < crowd.r) { a.x = x; a.z = z; }
  }
  assert.ok(states.has(Pursuit.DETOUR));
  assert.equal(chase.state, Pursuit.ARRIVED);
});

test('with no way in, a chaser says so', () => {
  const s = cellar();
  const a = { x: 12, z: 2 }, chase = new ArteryPursuer(s);
  for (let i = 0; i < 300; i++) chase.step(a, { x: 2, z: 2 }, 1 / 60);
  assert.equal(chase.state, Pursuit.BLOCKED);
});

test('the field kit runs on the compiled level without its own copy of space', () => {
  const s = cellar();
  const player = { x: 10.9, z: 4.3, yaw: 0, pitch: 0 };
  const g = { p: player };
  const kit = s.fieldKit({ player: () => player });
  const { body, eyes, advance } = locomotion(kit);
  Object.assign(player, body(), { x: 10.9, z: 4.3 });
  const states = { ACTIVE: 1, WIND: 2 };
  const a = { x: 10.9, z: 7.4, state: 1, delay: 0 };
  let hits = 0;
  const { attack } = threats({ ...kit, profile: () => ({ reach: 6, wind: 0.5, rest: 1, start: 0, speedOfApproach: 2 }), release: () => { hits++; } });
  for (let i = 0; i < 60 * 8 && !hits; i++) { advance(g, 1 / 60, 0, 0); attack(g, a, eyes(player), 1 / 60, states); }
  assert.equal(hits, 1);
  assert.ok(s.sight(eyes(player), { x: a.x, y: 1.4, z: a.z }));
  Object.assign(player, { x: 0.6, z: 10, yaw: Math.PI / 2, vx: 0, vz: 0 });
  for (let i = 0; i < 90; i++) advance(g, 1 / 60, 1, 0);
  near(eyes(player).y, s.floorAt(player.x, player.z) + 1.55);
  assert.ok(player.x > 3, 'and it walks up the stair');
});

test('the shooter loop and the field kit agree on all four headings', () => {
  const idle = { moveX: 0, moveZ: 0, lookDX: 0, lookDY: 0 };
  const flat = { x: 0, z: 0 };
  const kit = locomotion({ floor: () => 0, solid: () => false, move: (_g, p, x, z) => { p.x += x; p.z += z; } });
  for (const [name, yaw] of [['east', 0], ['south', Math.PI / 2], ['west', Math.PI], ['north', -Math.PI / 2]]) {
    const loop = new ArteryFpsLoop({ seed: 7 });
    Object.assign(loop, { x: 0, z: 0, yaw, pitch: 0 });
    loop.units.length = 0;
    const field = loopToFieldYaw(yaw);
    near(Math.cos(fieldToLoopYaw(field) - yaw), 1);
    // One forward step
    const p = { ...kit.body(), ...flat, yaw: field, pitch: 0 };
    kit.advance({ p }, 1 / 60, 1, 0);
    loop.step(1 / 60, { ...idle, moveZ: -1 });
    const unit = (x, z) => [x / Math.hypot(x, z), z / Math.hypot(x, z)];
    const want = fieldForward(field);
    for (const got of [unit(p.x, p.z), unit(loop.x, loop.z), [loopForward(yaw).x, loopForward(yaw).z]]) {
      near(got[0], want.x, 1e-6);
      near(got[1], want.z, 1e-6);
    }
    // Muzzle ray and camera target
    loop.step(1 / 60, { ...idle, fireHeld: true });
    const shot = loop.events.find((e) => e.kind === 'shot');
    const ray = unit(shot.x1 - loop.x, shot.z1 - loop.z);
    const cam = loop.firstPersonCam, look = unit(cam.target[0] - cam.eye[0], cam.target[2] - cam.eye[2]);
    for (const got of [ray, look]) {
      near(got[0], want.x, 0.02);
      near(got[1], want.z, 0.02);
    }
    // Both turn right and look up the same way
    near(fieldForward(field + 0.1, 0.2).x, loopForward(yaw + 0.1, 0.2).x, 1e-9);
    near(fieldForward(field + 0.1, 0.2).z, loopForward(yaw + 0.1, 0.2).z, 1e-9);
    assert.ok(fieldForward(field, 0.2).y > 0, name);
  }
});

test('a round body stands where the core lets it, faces and corners alike', async () => {
  const { ArteryBloodEngine } = await import('../studio/src/blood-bridge.js');
  const core = new ArteryBloodEngine(new WebAssembly.Instance(new WebAssembly.Module(fs.readFileSync(new URL('../studio/assets/artery.wasm', import.meta.url)))));
  const canyon = new ArterySpace(read("studio/assets/levels/iron-canyon.alevel.json"));
  const tank = 2.05; // units.radius for the player's tank
  const hero = () => { const { buf } = core.readUnits(); return { x: buf[4], z: buf[5] }; };
  let touched = 0;
  for (let turn = 6; turn <= 60; turn += 3) for (const side of [-1, 1]) {
    core.reset(1, 2026);
    for (let i = 0; i < 260; i++) {
      core.setVehicleInput(1, i < turn ? side : 0, false, false, 0, side * 3);
      core.step();
      const h = hero();
      assert.equal(canyon.blocked(h.x, h.z, tank - 0.02), false, `the core allows ${h.x}, ${h.z}`);
      if (canyon.blocked(h.x, h.z, tank + 0.02)) touched++;
    }
  }
  assert.ok(touched > 500, `only ${touched} ticks against a wall`);
});

test('a straight walk is clear exactly when the body fits all the way along it', () => {
  const canyon = new ArterySpace(read("studio/assets/levels/iron-canyon.alevel.json"));
  let seed = 11, blocked = 0;
  const pick = (lo, hi) => { seed = (seed * 16807) % 2147483647; return lo + (seed / 2147483647) * (hi - lo); };
  for (let n = 0; n < 1500; n++) {
    const a = { x: pick(-7, 9), z: pick(-7, 1) }, b = { x: pick(-7, 9), z: pick(-7, 1) }, r = pick(0.2, 1);
    let worst = 0;
    for (let i = 0; i <= 800; i++) worst = Math.max(worst, canyon._depth(a.x + (b.x - a.x) * i / 800, a.z + (b.z - a.z) * i / 800, r));
    if (worst > 0) blocked++;
    if (worst > 0 && worst < 0.01) continue; // closer than the samples can tell
    assert.equal(canyon.clearWalk(a, b, r), worst === 0, JSON.stringify({ a, b, r, worst }));
  }
  assert.ok(blocked > 300 && blocked < 1400, String(blocked));
});

const walk = (space, from, to, radius = 0.27, seconds = 40) => {
  const chaser = new ArteryPursuer(space, { radius }), at = { ...from };
  let state;
  for (let i = 0; i < seconds * 60; i++) {
    state = chaser.step(at, to, 1 / 60);
    if (state === Pursuit.ARRIVED) break;
  }
  return { state, at };
};
const random = (seed) => () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const wall = (id, minX, minZ, maxX, maxZ) => ({ id, minX, minZ, maxX, maxZ });

test('someone hiding by the back wall of a room is found through its door, however narrow', () => {
  const roll = random(21);
  for (const width of [0.7, 0.8, 1]) for (let i = 0; i < 12; i++) {
    const x = 5 + roll() * 0.5, z = 5 + roll() * 0.5, door = x + 2 + roll() * 2, t = 0.2;
    const space = new ArterySpace(compile({
      id: 'room', title: 'Room', boundsXZ: [0, 0, 16, 14],
      obstacles: [wall('front_a', x, z, door, z + t), wall('front_b', door + width, z, x + 6, z + t), wall('left', x, z, x + t, z + 4), wall('right', x + 6 - t, z, x + 6, z + 4), wall('back', x, z + 4 - t, x + 6, z + 4)],
    }));
    const hiding = { x: x + 0.6 + roll() * 4.6, z: z + 3.35 + roll() * 0.1 };
    const { state, at } = walk(space, { x: 8, z: 13 }, hiding);
    assert.equal(state, Pursuit.ARRIVED, JSON.stringify({ width, door, hiding, at }));
  }
});

test('a route up a ramp goes to its foot, and never up its side', () => {
  const canyon = new ArterySpace(read('studio/assets/levels/iron-canyon.alevel.json')), roll = random(5);
  let climbed = 0;
  for (let i = 0; i < 160; i++) {
    const from = { x: -14 + roll() * 20, z: -2 + roll() * 12 }, to = { x: -9 + roll() * 11, z: 3.6 + roll() * 2.7 };
    if (canyon.blocked(from.x, from.z) || canyon.blocked(to.x, to.z) || canyon.floorAt(to.x, to.z) < 0.3) continue;
    climbed++;
    const { state, at } = walk(canyon, from, to);
    assert.equal(state, Pursuit.ARRIVED, JSON.stringify({ from, to, at }));
  }
  assert.ok(climbed > 60, String(climbed));
});

test('a kerb you can step onto is the same at every speed, and a ledge you cannot is refused by all', () => {
  const ledge = (height) => new ArterySpace(compile({ id: 'ledge', title: 'Ledge', boundsXZ: [-10, -10, 10, 10], ramps: [{ id: 'l', x0: -5, x1: -5, x2: 5, x3: 5, zMin: 0, zMax: 5, yTop: height }], obstacles: [] }));
  for (const [height, up] of [[0.12, true], [0.19, true], [0.21, false], [2, false]]) {
    const space = ledge(height), below = { x: 0.3, z: -2 }, above = { x: 0.3, z: 3 };
    assert.equal(space.clearWalk(below, above), up, `${height} straight`);
    assert.equal(Boolean(space.findPath(below, above)), up, `${height} route`);
    assert.equal(space.clearWalk(above, below), true, 'stepping down is fine');
    for (const fps of [20, 60, 144]) {
      const feet = { ...below };
      for (let i = 0; i < fps * 2; i++) space.move(feet, 0, 2 / fps);
      assert.equal(feet.z > 1, up, `${height} at ${fps} frames a second`);
    }
    assert.equal(walk(space, below, above, 0.27, 6).state, up ? Pursuit.ARRIVED : Pursuit.BLOCKED);
  }
});

test('knowing there is no way costs next to nothing after the first look', () => {
  const roll = random(3);
  const crates = Array.from({ length: 100 }, (_, i) => { const x = -30 + roll() * 46, z = -14 + roll() * 26; return wall(`c${i}`, x, z, x + 1, z + 1); });
  const space = new ArterySpace(compile({ id: 'yard', title: 'Yard', boundsXZ: [-32, -16, 32, 16], ramps: [{ id: 'l', x0: 20, x1: 20, x2: 30, x3: 30, zMin: 5, zMax: 15, yTop: 2 }], obstacles: crates }));
  space.prepare(0.27);
  const from = { x: -31, z: -15.5 }, to = { x: 25, z: 10 };
  // Count the squares it opens, since a clock would measure the machine
  let opened = 0;
  const around = space._around;
  space._around = function (...a) { opened++; return around.apply(this, a); };
  assert.equal(space.findPath(from, to), null);
  assert.equal(opened, 0);
  assert.ok(space.findPath(to, from), 'jumping down is a way out');
  assert.ok(opened > 0);
});

// The same cellar twice: once with stairs along X, once turned so they run along Z.
const turned = (axis) => {
  const box = (id, a, b, c, d, more) => (axis === 'z' ? { id, minX: b, minZ: a, maxX: d, maxZ: c, ...more } : { id, minX: a, minZ: b, maxX: c, maxZ: d, ...more });
  return compile({
    id: `cellar-${axis}`, groundY: -3.3, boundsXZ: axis === 'z' ? [-6, -27, 6, 6] : [-27, -6, 6, 6],
    ramps: [{ id: 'house', axis, climb: [-16, -10, 6, 6], across: [-6, 6], yTop: 0 }],
    obstacles: [
      box('stair_left', -16, -6, -10, -1), box('stair_right', -16, 1, -10, 6),
      box('wall_left', -16.1, -6, -15.9, -1, { floor: -3.3 }), box('wall_right', -16.1, 1, -15.9, 6, { floor: -3.3 }),
      box('lintel', -16.1, -1, -15.9, 1, { floor: -0.9, height: 0.9 }),
      box('furnace', -25, 1, -23, 3, { floor: -3.3, height: 2.2 }),
    ],
  });
};

test('stairs down to a cellar work the same along either axis', () => {
  const [byX, byZ] = ['x', 'z'].map((a) => new ArterySpace(turned(a)));
  const flip = (p) => ({ x: p.z, y: p.y, z: p.x });
  const rand = random(11);
  let hidden = 0, moved = 0;
  for (let i = 0; i < 400; i++) {
    const a = { x: -26 + rand() * 31, z: -5 + rand() * 10 }, b = { x: -26 + rand() * 31, z: -5 + rand() * 10 };
    near(byX.floorAt(a.x, a.z), byZ.floorAt(a.z, a.x));
    a.y = byX.floorAt(a.x, a.z) + 1.5;
    b.y = byX.floorAt(b.x, b.z) + 1.2;
    assert.equal(byX.blocked(a.x, a.z), byZ.blocked(a.z, a.x));
    assert.equal(byX.sight(a, b), byZ.sight(flip(a), flip(b)));
    assert.equal(byX.clearWalk(a, b), byZ.clearWalk(flip(a), flip(b)));
    if (!byX.sight(a, b)) hidden++;
    const one = { ...a }, two = flip(a);
    byX.move(one, 0.4, 0);
    byZ.move(two, 0, 0.4);
    near(one.x, two.z);
    if (one.x !== a.x) moved++;
  }
  assert.ok(hidden > 50 && moved > 100);
});

test('from the kitchen to the furnace: down the stairs, under the lintel, and nothing seen through the floor', () => {
  const space = new ArterySpace(turned('z'));
  near(space.floorAt(0, -13), -1.65);
  const at = { x: 0, z: 2 }, chaser = new ArteryPursuer(space, { speed: 3 });
  for (let i = 0; i < 1200 && Math.hypot(at.x - 2, at.z + 25.6) > 0.15; i++) chaser.step(at, { x: 2, z: -25.6 }, 1 / 60);
  near(Math.hypot(at.x - 2, at.z + 25.6), 0, 0.15);
  const eye = { x: 0, y: 1.55, z: -8 }, low = { x: 0, y: -1.8, z: -20 };
  assert.equal(space.sight(eye, low), false, 'the lintel and the floor above are in the way');
  assert.equal(space.sight({ x: 0, y: space.floorAt(0, -14.5) + 1, z: -14.5 }, low), true, 'and from low on the stairs it opens up');
  assert.equal(space.sweep({ x: 0, y: -1, z: -13 }, { x: 0, y: -4, z: -13 }).id, 'ground');
});
