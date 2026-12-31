// The fixed clock and the recordings that depend on it: node --test pipelines/check-replay.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { ArteryFixedClock } from '../sdk/artery-clock.js';
import { ArteryReplayRecorder } from '../sdk/artery-replay.js';
import { locomotion, firearm, threats } from '../sdk/artery-fps.js';

// A small case with a real shot, a real order and an ending. Everything it needs arrives as input.
const ACTIVE = 1, WIND = 2, UP = 3;
const moves = locomotion({ floor: () => 0, solid: () => false, move: (_g, p, x, z) => { p.x += x; p.z += z; } });
const gun = firearm();
const attacks = threats({
  profile: (a) => (a.id ? { start: 0.3, reach: 9, wind: 0.9, rest: 1.2, speedOfApproach: 2 } : { start: 0.6, reach: 30, wind: 0.7, rest: 1, speedOfApproach: 1 }),
  sight: () => true,
  move: (_g, a, x, z) => { a.x += x; a.z += z; },
  release: (g, a) => { g.p.hp -= 16; g.log.push(['hit', g.tick, a.id]); },
});
class Case {
  constructor(seed = 0) {
    Object.assign(this, gun.initial(), { seed, tick: 0, log: [], held: { f: 0, r: 0 }, light: false, over: false });
    this.p = { ...moves.body(), x: 0, z: 0, yaw: 0, pitch: 0, hp: 100 };
    this.actors = [{ id: 0, x: -2, z: -8, state: ACTIVE, delay: 0.6 }, { id: 1, x: 2, z: -11, state: ACTIVE, delay: 0.3 }];
  }
  apply(name, args) {
    if (name === 'walk') this.held = { f: args[0], r: args[1] };
    if (name === 'look') { this.p.yaw += args[0]; this.p.pitch += args[1]; }
    if (name === 'draw') gun.equip(this);
    if (name === 'fire' && gun.fire(this)) this.log.push(['shot', this.tick]);
    if (name === 'light') this.light = !this.light;
    if (name === 'order') {
      this.actors[args[0]].state = UP;
      this.log.push(['surrender', this.tick, args[0]]);
      if (this.actors.every((a) => a.state === UP)) { this.over = true; this.log.push(['end', this.tick]); }
    }
  }
  step() {
    moves.advance(this, 1 / 60, this.held.f, this.held.r);
    gun.tick(this, 1 / 60);
    for (const a of this.actors) attacks.attack(this, a, moves.eyes(this.p), 1 / 60, { ACTIVE, WIND });
    this.tick++;
  }
  checksum() {
    const { p } = this;
    const text = JSON.stringify([this.tick, p, this.ammo, this.light, this.log, this.actors]);
    let h = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
    return h >>> 0;
  }
}

const script = [
  [130.4, 'draw'], [212.9, 'walk', [1, 0]], [401.7, 'light'], [777.7, 'look', [0.113, -0.02]], [1203.3, 'walk', [0, 1]],
  [1660.01, 'fire'], [1990.6, 'fire'], [2417.2, 'walk', [0, 0]], [3350.8, 'order', [0]], [6120.5, 'order', [1]],
];
function play(frames, clock = new ArteryFixedClock(), sim = new Case(), record = null) {
  let next = 0;
  clock.reset(0);
  for (const now of frames) {
    // Events reach the page before the frame that follows them
    while (next < script.length && script[next][0] <= now) {
      const [at, name, args = []] = script[next++];
      clock.input(name, args, at);
    }
    clock.advance(now, (tick, inputs) => {
      for (const { name, args } of inputs) {
        record?.recordCommand(tick, name, args);
        sim.apply(name, args);
      }
      sim.step();
    });
  }
  return { sim, clock };
}
const steady = (hz, seconds) => Array.from({ length: Math.floor(hz * seconds) + 1 }, (_, i) => (i * 1000) / hz);

test('the same hits, surrenders and ending at 10, 30, 60, 144 Hz and on uneven frames', () => {
  const { sim } = play(steady(60, 8));
  const kinds = sim.log.map(([k]) => k);
  for (const k of ['hit', 'shot', 'surrender', 'end']) assert.ok(kinds.includes(k), `${k} happens`);
  assert.equal(sim.tick, 480);
  let jitter = 0, seed = 7;
  const uneven = [0];
  while (jitter < 8000) {
    seed = (seed * 16807) % 2147483647;
    jitter = Math.min(8000, jitter + 2 + (seed % 90));
    uneven.push(jitter);
  }
  for (const [name, frames] of [['10', steady(10, 8)], ['30', steady(30, 8)], ['144', steady(144, 8)], ['uneven', uneven]]) {
    const other = play(frames);
    assert.deepEqual(other.sim.log, sim.log, `${name} Hz`);
    assert.equal(other.sim.checksum(), sim.checksum(), `${name} Hz ends in the same state`);
    assert.equal(other.clock.droppedMs, 0);
  }
});

test('ten minutes never drifts by a tick', () => {
  for (const hz of [30, 59.94, 60, 144, 240]) {
    const clock = new ArteryFixedClock();
    let ticks = 0;
    for (const now of steady(hz, 600)) clock.advance(now + 12345.678, () => ticks++);
    assert.ok(Math.abs(ticks - 36000) <= 1, `${hz} Hz ran ${ticks}`);
    assert.equal(clock.tick, ticks);
  }
});

test('a long stall catches up by a fixed amount, says what it dropped and keeps every input', () => {
  const clock = new ArteryFixedClock({ maxCatchUpMs: 250 });
  clock.reset(0);
  clock.input('fire', [], 700);
  const seen = [];
  assert.equal(clock.advance(5000, (tick, inputs) => inputs.forEach((i) => seen.push([tick, i.name]))), 15);
  assert.equal(Math.round(clock.droppedMs), 4750);
  assert.deepEqual(seen, [[0, 'fire']]);
  assert.equal(clock.advance(5016.7, () => {}), 1, 'and then runs at normal speed');
});

test('pausing mid-throw stops on that tick and leaves the rest of the run unchanged', () => {
  const whole = play(steady(60, 8)).sim;
  for (const hz of [30, 144]) {
    const clock = new ArteryFixedClock(), sim = new Case();
    clock.reset(0);
    let shift = 0, next = 0, stopped = false;
    const windup = [];
    for (let now = 0; sim.tick < 480; now += 1000 / hz) {
      while (next < script.length && script[next][0] + shift <= now) {
        const [at, name, args = []] = script[next++];
        clock.input(name, args, at + shift);
      }
      clock.advance(now, (_tick, inputs) => {
        for (const i of inputs) sim.apply(i.name, i.args);
        sim.step();
        if (!stopped && sim.actors[0].state === WIND) { stopped = true; clock.pause(); }
      });
      if (clock.paused) {
        const at = sim.checksum();
        windup.push(sim.tick);
        assert.equal(clock.input('fire', [], now + 10), false, 'a click on the pause menu does nothing');
        assert.equal(clock.advance(now + 9000, () => assert.fail('ran while paused')), 0);
        assert.equal(sim.checksum(), at);
        // Later input keeps the distance it had from this tick
        now += 20000;
        shift = now - sim.tick * (1000 / 60);
        clock.resume(now);
      }
    }
    assert.equal(windup.length, 1);
    assert.deepEqual(sim.log, whole.log, `${hz} Hz`);
  }
});

test('slow motion changes how fast ticks come, not what they do', () => {
  const clock = new ArteryFixedClock();
  clock.reset(0);
  let n = 0;
  for (let t = 0; t <= 1000; t += 10) clock.advance(t, () => n++);
  clock.setRate(0.5, 1000);
  for (let t = 1000; t <= 3000; t += 10) clock.advance(t, () => n++);
  assert.ok(Math.abs(n - 120) <= 1, `${n} ticks`);
  assert.ok(clock.alpha >= 0 && clock.alpha < 1);
  assert.throws(() => clock.setRate(0), /pause/);
  assert.throws(() => new ArteryFixedClock({ maxCatchUpMs: 5 }), RangeError);
});

test('a recording plays back to the same state, with its seed, map and build', () => {
  const rec = new ArteryReplayRecorder({ gameId: 'case', map: 'bell', build: '1.2.0' });
  rec.startRecording(0, 3);
  const { sim } = play(steady(144, 8), undefined, undefined, rec);
  const token = rec.stopRecording(sim.tick, sim.checksum());
  assert.ok(token.length < 700, `${token.length} characters`);
  const back = new ArteryReplayRecorder({ gameId: 'case' });
  assert.equal(back.importToken(token), true, back.lastError);
  assert.deepEqual([back.seed, back.sliceId, back.map, back.build, back.finalTick], [0, 3, 'bell', '1.2.0', 480]);
  assert.equal(back.matches({ map: 'bell', build: '1.2.0' }), true);
  assert.equal(back.matches({ map: 'bell', build: '1.3.0' }), false);
  let again;
  assert.equal(back.startPlayback((seed) => { again = new Case(seed); }), true);
  while (back.playing) {
    back.stepPlayback(again.tick, (n, a) => again.apply(n, a), () => again.checksum());
    if (back.playing) again.step();
  }
  assert.equal(back.checksumOk, true);
  assert.deepEqual(again.log, sim.log);
  assert.equal(back.exportToken(), token);
});

test('2,100 commands come back as 2,100, and seed zero stays zero', () => {
  const a = new ArteryReplayRecorder(), b = new ArteryReplayRecorder();
  a.startRecording(0);
  for (let t = 1; t <= 2100; t++) a.recordCommand(t, 'move', [1, 0]);
  const held = a.stopRecording(2100);
  assert.equal(b.importToken(held), true);
  assert.equal(b.events.length, 2100);
  assert.equal(b.seed, 0);
  assert.equal(b.checksumOk, null);
  assert.ok(held.length < 250, `held input takes ${held.length} characters`);
  // An hour of a stick that never sits still, in parts that arrive in any order
  a.startRecording(9);
  for (let t = 0; t < 216000; t++) a.recordCommand(t, 'move', [Math.sin(t), Math.cos(t * 1.7)]);
  a.stopRecording(216000, 0);
  const parts = a.exportParts();
  assert.ok(parts.length > 100 && parts.every((p) => p.length < 8100));
  assert.equal(b.importToken(parts.toReversed()), true, b.lastError);
  assert.deepEqual(b.events, a.events);
  assert.equal(b.expectedChecksum, 0, 'zero is a checksum, not a missing one');
});

test('every argument comes back exactly', () => {
  const values = [0, -0, 1, -1, 0.1, -12.34, 1 / 3, Math.PI, Math.fround(0.1), 1e-9, 0.004, 1e300, -(2 ** 40), 2 ** 53, Number.MAX_SAFE_INTEGER, Infinity, NaN, true, false, null, '', 'naïve ★ ~.', { a: [1, { b: 2 }] }];
  const a = new ArteryReplayRecorder(), b = new ArteryReplayRecorder();
  a.startRecording(1);
  values.forEach((v, i) => a.recordCommand(i, 'v', [v]));
  a.recordCommand(99, 'all', values);
  a.recordCommand(99, 'none');
  assert.equal(b.importToken(a.stopRecording()), true, b.lastError);
  values.forEach((v, i) => assert.ok(typeof v === 'object' && v ? JSON.stringify(v) === JSON.stringify(b.events[i][2]) : Object.is(b.events[i][2], v), `${String(v)} became ${b.events[i][2]}`));
  assert.deepEqual(b.events, a.events);
  assert.throws(() => { a.startRecording(1); a.recordCommand(0, 'x', [() => {}]); }, /function/);
});

test('missing, damaged, mixed and foreign recordings are refused, with the reason', () => {
  const make = (seed, gameId) => {
    const r = new ArteryReplayRecorder({ gameId });
    r.startRecording(seed);
    for (let t = 0; t < 400; t++) r.recordCommand(t, 'aim', [Math.sin(t + seed)]);
    r.stopRecording(400, 5);
    return r;
  };
  const good = make(1), parts = good.exportParts(500);
  assert.ok(parts.length > 4);
  const b = new ArteryReplayRecorder();
  assert.equal(b.importToken(good.exportToken()), true);
  const before = JSON.stringify(b.events);
  const refuse = (token, why) => {
    assert.equal(b.importToken(token), false, String(why));
    assert.match(b.lastError, why);
    assert.equal(JSON.stringify(b.events), before, 'the recording it had is untouched');
  };
  refuse(parts.toSpliced(2, 1), /part 3 of \d+ is missing/);
  refuse(parts.slice(0, -1).join('~'), /is missing/);
  refuse(parts.with(1, `${parts[1].slice(0, -1)}${parts[1].endsWith('A') ? 'B' : 'A'}`), /part 2 of \d+ is damaged/);
  refuse([...parts.slice(0, -1), make(2).exportParts(500).at(-1)], /different recordings/);
  refuse(good.exportToken().slice(0, -40), /damaged/);
  refuse(make(1, 'chess').exportToken(), /belongs to chess/);
  for (const junk of ['', null, 'hello', 'AR2.', 'AR3.a.1.1.b.c', 'AR1.%%%', 'AR1.e30']) refuse(junk, /Can't open this replay/);
  // Cut short but resealed, so only the counts can tell
  b.maxEvents = 100;
  refuse(good.exportToken(), /more than this game accepts/);
});

test('a recording that lost something never exports as if it were whole', () => {
  const r = new ArteryReplayRecorder({ maxEvents: 3 });
  assert.equal(r.exportToken(), '');
  assert.match(r.lastError, /Nothing/);
  r.startRecording(1);
  for (let t = 0; t < 4; t++) assert.equal(r.recordCommand(t, 'a'), t < 3);
  assert.equal(r.exportToken(), '');
  assert.match(r.lastError, /Stop recording/);
  assert.equal(r.stopRecording(4), '');
  assert.match(r.lastError, /incomplete: it passed 3 commands/);
  assert.equal(r.startPlayback(), false);
  r.startRecording(1);
  r.recordCommand(50, 'a');
  r.recordCommand(2, 'a');
  assert.equal(r.stopRecording(60), '');
  assert.match(r.lastError, /restarted/);
});

test('links from the first format still open, unless they hit its silent limit', () => {
  const v1 = (o) => `AR1.${Buffer.from(JSON.stringify(o)).toString('base64url')}`;
  const r = new ArteryReplayRecorder();
  assert.equal(r.importToken(v1({ g: 'old', s: 0, l: 1, h: 77, e: [[3, 'spin'], [2, '_end']] })), true);
  assert.deepEqual([r.seed, r.sliceId, r.expectedChecksum, r.finalTick], [0, 1, 77, 5]);
  assert.equal(r.importToken(v1({ s: 5, h: 0, e: [[0, 'a']] })), true);
  assert.equal(r.expectedChecksum, null);
  assert.equal(r.importToken(v1({ s: 5, e: Array(2048).fill([1, 'move', 1, 0]) })), false);
  assert.match(r.lastError, /2,048/);
});

test('a command that runs on the wrong tick fails the check', () => {
  const r = new ArteryReplayRecorder();
  r.startRecording(1);
  r.recordCommand(3, 'a');
  r.importToken(r.stopRecording(10, 42));
  r.startPlayback();
  r.stepPlayback(5, () => {}, () => 42);
  r.stepPlayback(10, () => {}, () => 42);
  assert.equal(r.lateCommands, 1);
  assert.equal(r.checksumOk, false);
});

test('a run that restarts itself from inside a step starts clean, without repeating the last one', () => {
  const clock = new ArteryFixedClock();
  let steps = 0;
  clock.reset(0);
  for (let i = 1; i <= 600; i++) clock.advance(i * 1000 / 60, () => steps++);
  assert.equal(steps, 600);
  let ran = 0;
  clock.advance(10_100, () => { ran++; clock.reset(); });
  assert.deepEqual([ran, clock.tick], [1, 0]);
  clock.advance(10_116, () => ran++);
  clock.advance(10_216, () => ran++);
  assert.deepEqual([ran, clock.tick], [7, 6], 'and time carries on from there');
});

test('a snapshot is a whole recording, and the recording carries on', () => {
  const r = new ArteryReplayRecorder({ gameId: 'case' }), read = new ArteryReplayRecorder({ gameId: 'case' });
  r.startRecording(7);
  r.recordCommand(10, 'draw');
  const early = r.snapshot(40, 111);
  assert.equal(r.recording, true);
  r.recordCommand(50, 'fire', [0.25]);
  const late = r.snapshot(90, 222);
  assert.equal(r.stopRecording(90, 222), late);
  assert.ok(read.importToken(early));
  assert.deepEqual([read.seed, read.finalTick, read.expectedChecksum, read.events], [7, 40, 111, [[10, 'draw'], [30, '_end']]]);
  assert.ok(read.importToken(late));
  assert.deepEqual([read.finalTick, read.expectedChecksum, read.events], [90, 222, [[10, 'draw'], [40, 'fire', 0.25], [40, '_end']]]);
  // A broken recording says so here too
  r.startRecording(1);
  r.recordCommand(9, 'draw');
  r.recordCommand(3, 'draw');
  assert.equal(r.snapshot(20), '');
  assert.match(r.lastError, /restarted/);
});
