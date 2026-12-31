// Positional sound, ducking and paired threat cues: node --test pipelines/check-audio.test.mjs
// Reads Studio's copy, because the sprite list comes from each game's own sound pack.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fieldForward } from '../sdk/artery-space.js';

globalThis.window ??= globalThis; // Howler looks for one while it loads
const { ArteryAudioDirector, placeSound } = await import('../studio/src/artery-audio.js');

const close = (a, b, what) => assert.ok(Math.abs(a - b) < 1e-9, `${what}: ${a} is not ${b}`);

test('sounds come from where they are, whichever way you face', () => {
  for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2, 0.7]) {
    const ear = { x: 40, z: -7, yaw }, f = fieldForward(yaw), r = fieldForward(yaw + Math.PI / 2);
    const at = (ahead, right) => placeSound(ear, { x: 40 + f.x * ahead + r.x * right, z: -7 + f.z * ahead + r.z * right });
    close(at(5, 0).pan, 0, 'ahead');
    close(at(5, 0).angle, 0, 'ahead');
    close(at(0, 5).angle, Math.PI / 2, 'right');
    assert.ok(at(0, 5).pan > 0.8 && at(0, -5).pan < -0.8);
    assert.ok(at(-5, 0).gain < at(5, 0).gain, 'behind is a little quieter');
    assert.ok(at(3, 0).gain > at(8, 0).gain && at(8, 0).gain > at(20, 0).gain);
    assert.equal(at(28, 0).gain, 0);
  }
  assert.deepEqual(placeSound({ x: 1, z: 1, yaw: 0 }, { x: 1, z: 1 }), { distance: 0, angle: 0, pan: 0, gain: 1 });
  assert.ok(Math.abs(placeSound({ x: 0, z: 0, yaw: 0 }, { x: 0.1, z: 0 }).pan) < 0.1, 'no jump between ears up close');
});

// Records what would reach the speakers
function director() {
  const played = [], volumes = new Map();
  let next = 1000;
  const howl = () => ({
    play(cue) { const id = next++; played.push({ id, cue }); return id; },
    playing: () => true, stop() {}, pause() {}, rate() {},
    stereo(pan, id) { played.find((p) => p.id === id).pan = pan; },
    volume(v, id) {
      if (id === undefined) return volumes.get(v) ?? 0.14;
      volumes.set(id, v);
      const p = played.find((q) => q.id === id);
      if (p) p.volume = v;
    },
    fade(_from, to, _ms, id) { volumes.set(id, to); },
  });
  const audio = new ArteryAudioDirector();
  audio.sfxHowl = howl();
  audio.ambienceHowl = howl();
  audio.ambienceId = 1;
  return { audio, played, room: () => audio.ambienceHowl.volume(1) };
}

test('the room stays down for as long as someone is talking', () => {
  const { audio, room } = director();
  audio.duck('radio', { ambience: 0.3, effects: 0.5 });
  close(room(), 0.14 * 0.3, 'radio');
  audio.duck('scene', { ambience: 0.1 });
  close(room(), 0.14 * 0.1, 'the quieter one wins');
  audio.duck('radio', null);
  close(room(), 0.14 * 0.1, 'the scene is still going');
  audio.duck('scene', null);
  close(room(), 0.14, 'back up');
  audio.duck('scene', null);
  audio.duckAmbience(0.05, 5);
  close(room(), 0.05, 'a short dip');
});

test('every threat has something to see, even when nothing can be heard', () => {
  const { audio, played } = director();
  const seen = [];
  audio.onThreat = (t) => seen.push(t);
  audio.setListener(0, 0, 0);
  audio.duck('radio', { effects: 0.1 });
  audio.warnThreat({ id: 1, x: 4, z: 0, cue: 'demon_axe', seconds: 0.7 });
  audio.warnThreat({ id: 2, x: -4, z: 0, cue: 'demon_axe', seconds: 0.9 });
  assert.equal(played.length, 2, 'two attackers at once are two sounds');
  assert.ok(played[0].pan > 0.8 && played[1].pan < -0.8);
  audio.playAt('demon_axe', { x: 4, z: 0 });
  assert.ok(played[2].volume < played[0].volume / 5, 'dialogue lowers the fight and leaves the warning');
  audio.warnThreat({ id: 3, x: 0, z: 90, cue: 'demon_axe' });
  assert.ok(played.at(-1).volume > 0.15, 'a warning is never silent');
  audio.muted = true;
  assert.equal(audio.warnThreat({ id: 4, x: 0, z: 5, cue: 'demon_axe', seconds: 1 }), null);
  assert.deepEqual(seen.map((s) => s.id), [1, 2, 3, 4]);
  close(Math.abs(seen[3].angle), Math.PI, 'behind you');
  assert.equal(seen[3].seconds, 1);
});
