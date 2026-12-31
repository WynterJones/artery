// Studio's recordings against the real simulation: node --test pipelines/check-core-session.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ArteryBloodEngine } from '../studio/src/blood-bridge.js';
import { CoreSession } from '../studio/src/core-session.js';
import { ArteryReplayRecorder } from '../studio/src/artery-replay.js';

const module = new WebAssembly.Module(readFileSync(new URL('../studio/assets/artery.wasm', import.meta.url)));
const open = (more = {}) => {
  const blood = new ArteryBloodEngine(new WebAssembly.Instance(module, {}));
  const replay = new ArteryReplayRecorder({ gameId: 'studio' });
  return { blood, replay, session: new CoreSession({ blood, replay, ...more }) };
};
// Everything a player can do in the lane battle, one order of each kind, off the frame grid
const orders = [
  [210.3, 'mode', [2]], [390.1, 'move', [2.25, -1.4, 1]], [901.9, 'pick', [1]], [1240.5, 'move', [-6.1, 2.2, 0]],
  [1810.2, 'box', [0b111]], [2050.8, 'focus', [7]], [2600.4, 'strike', [6.5, 0.4]], [3333.3, 'mode', [1]], [3400.1, 'move', [1, 1, 1]],
];
function battle(session, { hz = 60, seconds = 12, particles = 0, script = orders } = {}) {
  const queue = script.slice();
  session.clock.reset(0);
  for (let i = 0; i <= hz * seconds; i++) {
    const now = (i * 1000) / hz;
    while (queue.length && queue[0][0] <= now) {
      const [at, name, args] = queue.shift();
      session.command(name, args, at);
    }
    session.advance(now);
    // Particles run at screen speed and must never reach the rules
    if (particles) session.blood.stepAndPackParticles(particles, [0, 6, 12]);
  }
}
const finish = ({ session, replay, blood }) => {
  while (replay.playing) session.stepOnce();
  return blood.tick();
};

test('selection, orders and strikes all come back, from a link opened in a fresh page', () => {
  const a = open();
  a.blood.reset(0, 0);
  a.session.startRecording();
  battle(a.session, { particles: 0.016 });
  const checksum = a.blood.checksum(), token = a.session.stopRecording();
  assert.ok(token, a.replay.lastError);
  assert.deepEqual(a.replay.events.map((e) => e[1]), [...orders.map((o) => o[1]), '_end']);
  const b = open();
  assert.equal(b.replay.importToken(token), true, b.replay.lastError);
  assert.equal(b.session.play(), true);
  assert.equal(b.blood.seed, 0, 'seed zero');
  assert.equal(b.session.command('mode', [0]), false, 'the live player waits');
  assert.equal(b.session.remote('strike', [0, 0]), false);
  finish(b);
  assert.equal(b.replay.checksumOk, true);
  assert.equal(b.replay.lastVerifiedChecksum, checksum);
  // And the test can tell: without the selections the battle ends differently
  const c = open();
  c.blood.reset(0, 0);
  battle(c.session, { script: orders.filter(([, name]) => !['mode', 'pick', 'box'].includes(name)) });
  assert.notEqual(c.blood.checksum(), checksum);
});

test('the same orders end the same way at 30, 60 and 144 frames a second', () => {
  const ends = [30, 60, 144].map((hz) => {
    const { blood, session } = open();
    session.reset(0, 77);
    battle(session, { hz });
    return [blood.tick(), blood.checksum()];
  });
  assert.deepEqual(ends[0], ends[1]);
  assert.deepEqual(ends[2], ends[1]);
});

test('driving is recorded when it changes, and plays back', () => {
  let t = 0;
  const a = open({ drive: () => { t++; return [t > 40 ? 1 : 0, t % 200 > 120 ? 1 : 0, t > 300, t % 90 < 30, 6 + Math.floor(t / 50), 0.37]; } });
  a.session.reset(1, 5);
  a.session.startRecording();
  battle(a.session, { seconds: 10, script: [[4000, 'strike', [8, 1]]] });
  const checksum = a.blood.checksum();
  const token = a.session.stopRecording();
  assert.ok(a.replay.events.length < 60, `${a.replay.events.length} commands for 600 ticks`);
  const b = open({ drive: () => assert.fail('live controls during playback') });
  b.replay.importToken(token);
  b.session.play();
  b.session.drive = () => (b.replay.playing ? assert.fail('live controls during playback') : null);
  finish(b);
  assert.deepEqual([b.replay.checksumOk, b.replay.lastVerifiedChecksum], [true, checksum]);
});

test('orders given on pause happen at once, and still replay', () => {
  const a = open();
  a.session.reset(0, 3);
  a.session.startRecording();
  a.session.clock.reset(0);
  for (let t = 0; t <= 500; t += 16) a.session.advance(t);
  a.session.advance(516, { paused: true });
  const tick = a.blood.tick();
  a.session.command('mode', [2], 700);
  a.session.command('strike', [5, 0], 800);
  assert.equal(a.blood.tick(), tick);
  assert.ok(a.blood.strikeCdSec() > 0);
  a.session.stepOnce();
  for (let t = 9000; t <= 12000; t += 16) a.session.advance(t);
  assert.ok(Math.abs(a.blood.tick() - tick - 181) <= 1, 'the pause adds no ticks');
  a.replay.importToken(a.session.stopRecording());
  a.session.play();
  finish(a);
  assert.equal(a.replay.checksumOk, true);
});

test('a new run finishes the recording of the last one and ends playback', () => {
  const a = open();
  a.session.reset(0, 9);
  a.session.startRecording();
  battle(a.session, { seconds: 3 });
  a.session.reset(0, 10);
  assert.equal(a.replay.recording, false);
  assert.deepEqual([a.replay.seed, a.replay.finalTick], [9, 180]);
  assert.ok(a.replay.exportToken());
  a.session.play();
  a.session.reset(0, 11);
  assert.equal(a.replay.playing, false);
  assert.equal(a.blood.seed, 11);
});

test('a link with an order or a game the core has never heard of cannot stop Studio', () => {
  for (const name of ['__defineGetter__', 'constructor', 'toString', 'fly']) {
    const { replay } = open();
    replay.startRecording(9, 1);
    replay.recordCommand(1, name, ['x', 'y']);
    replay.recordCommand(2, 'mode', [2]);
    const link = replay.stopRecording(20, null);
    const viewer = open();
    assert.equal(viewer.replay.importToken(link), true);
    assert.equal(viewer.session.play(), true);
    assert.ok(finish(viewer) >= 20, name);
    assert.equal(viewer.session.remote(name, []), false);
  }
  const { replay } = open();
  replay.startRecording(9, 4);
  replay.recordCommand(1, 'mode', [2]);
  const viewer = open();
  viewer.replay.importToken(replay.stopRecording(20, null));
  assert.equal(viewer.session.play(), false);
  assert.equal(viewer.replay.playing, false);
  assert.match(viewer.replay.lastError, /doesn't record/);
});
