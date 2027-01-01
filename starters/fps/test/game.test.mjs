// Plays whole runs with no screen. Change a room, a guard or a rule, run `just test`, and you'll know
// in a few seconds whether the game can still be finished.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Autoplay, drive } from '../site/game/autoplay.js';
import { Game, HEALTH, Phase, ROUNDS, State } from '../site/game/game.js';
import { BANDAGES, CHECKPOINTS, GUARDS, KEY, LAMPS, roomAt } from '../site/game/keep.js';
import { Run, playBack } from '../site/game/run.js';

const LONGEST = 60 * 240; // ticks. Nobody should need more than this to finish

/** Play to the end, trying again after every loss. */
function finish(run, player) {
  const pilot = new Autoplay(player);
  while (run.game.phase !== Phase.Won && run.game.tick < LONGEST) {
    drive(pilot, run.game, run.send);
    run.game.step();
  }
  return run.game;
}

test('the keep can be finished, and not only on a good day', () => {
  for (let seed = 1; seed <= 8; seed++) {
    const game = finish(new Run({ seed }));
    assert.equal(game.phase, Phase.Won, `seed ${seed} got as far as ${CHECKPOINTS[game.checkpoint].id}`);
    assert.ok(game.key && game.guards.every((a) => a.state === State.DOWN));
  }
});

test('a slow player with a shaky aim gets there too', () => {
  for (let seed = 1; seed <= 2; seed++) {
    const game = finish(new Run({ seed }), { react: 0.8, rest: 0.9, drift: 0.09 });
    assert.equal(game.phase, Phase.Won, `seed ${seed} tried ${game.tries + 1} times`);
  }
});

test('you can start from every checkpoint', () => {
  for (let from = 0; from < CHECKPOINTS.length; from++) {
    const run = new Run({ seed: 5, from });
    assert.equal(finish(run).phase, Phase.Won, CHECKPOINTS[from].id);
    assert.equal(playBack(run.token()).same, true, CHECKPOINTS[from].id);
  }
});

test('a recording plays back to the same ending', () => {
  const run = new Run({ seed: 7 });
  finish(run);
  const { game, same } = playBack(run.token());
  assert.ok(same);
  assert.deepEqual(game.digest(), run.game.digest());
});

test('standing still in a room full of guards costs you the run, and retry goes back to the checkpoint', () => {
  const game = new Game({ seed: 1, from: 1 }), { p } = game;
  p.x = p.px = 0, p.z = p.pz = -12;
  while (!game.over && game.tick < LONGEST) game.step();
  assert.equal(game.phase, Phase.Lost);
  game.retry();
  assert.equal(game.phase, Phase.Play);
  assert.equal(game.hp, HEALTH);
  assert.equal(game.ammo, ROUNDS);
  assert.equal(game.p.z, CHECKPOINTS[1].z);
});

test('the vault stays shut until the guardroom is quiet, and the gate needs the key', () => {
  const game = new Game({ seed: 1 });
  const at = (x, z, yaw) => { Object.assign(game.p, { x, z, px: x, pz: z, yaw }); game.press('interact'); game.step(); };
  at(0, -21, 0);
  assert.equal(game.open.has('vault-door'), false);
  for (const a of game.guards) if (a.group === 'guardroom') a.state = State.DOWN;
  at(0, -21, 0);
  assert.ok(game.open.has('vault-door'));
  at(0, 2, Math.PI);
  assert.equal(game.open.has('gate'), false);
  at(KEY.x, KEY.z + 1.2, 0);
  assert.ok(game.key);
  at(0, 2, Math.PI);
  assert.ok(game.open.has('gate'));
});

test('everything in keep.js is somewhere you can stand', () => {
  const { space } = new Game({ seed: 1, from: 3 });
  for (const [name, list, radius] of [['guard', GUARDS, 0.3], ['bandage', BANDAGES, 0.1], ['checkpoint', CHECKPOINTS, 0.27]]) {
    for (const { x, z } of list) {
      assert.ok(roomAt(x, z), `${name} at ${x}, ${z} is outside the keep`);
      assert.equal(space.blocked(x, z, radius), false, `${name} at ${x}, ${z} is inside something`);
    }
  }
  for (const l of LAMPS) assert.ok(roomAt(l.x, l.z), `lamp at ${l.x}, ${l.z} is outside the keep`);
});
