// Plays whole runs with no screen. Change a level or a rule, run `just test`, and you'll know in a
// second or two whether the game can still be finished.
import test from 'node:test';
import assert from 'node:assert/strict';
import { Autoplay, drive } from '../site/game/autoplay.js';
import { Game, HEARTS, Phase } from '../site/game/game.js';
import { LEVELS } from '../site/game/level.js';
import { Run, playBack } from '../site/game/run.js';

const LONGEST = 60 * 150; // ticks. Nobody should need more than this to finish

function finish(run) {
  const pilot = new Autoplay();
  while (!run.game.over && run.game.tick < LONGEST) {
    drive(pilot, run.game, run.send);
    run.game.step();
  }
  return run.game;
}

test('every level can be finished', () => {
  for (let seed = 1; seed <= 12; seed++) {
    const game = finish(new Run({ seed }));
    assert.equal(game.phase, Phase.Won, `seed ${seed} got as far as ${game.room.level.id}, column ${Math.round(game.hero.x / 16)}`);
    for (const room of game.rooms) assert.equal(room.lit, room.braziers.length);
  }
});

test('a recording plays back to the same ending', () => {
  const run = new Run({ seed: 7 });
  finish(run);
  const { game, same } = playBack(run.token());
  assert.ok(same);
  assert.deepEqual(game.digest(), run.game.digest());
});

test('a recording can start in any level', () => {
  const run = new Run({ seed: 3, from: LEVELS.length - 1 });
  finish(run);
  assert.equal(playBack(run.token()).same, true);
});

test('standing next to a guard costs you the run, and retry goes back to the last fire', () => {
  const game = new Game({ seed: 1 }), [guard] = game.room.crowd.foes, fire = { ...game.back };
  game.hero.place(guard.x - 20, guard.y);
  while (!game.over && game.tick < LONGEST) game.step();
  assert.equal(game.phase, Phase.Lost);
  assert.equal(game.hearts, 0);
  game.retry();
  assert.equal(game.phase, Phase.Play);
  assert.equal(game.hearts, HEARTS);
  assert.equal(game.hero.x, fire.x);
});

test('falling costs one heart and puts you back on solid ground', () => {
  const game = new Game({ seed: 1 }), { hero } = game;
  for (let i = 0; i < 30; i++) game.step();
  const { x } = hero;
  hero.place(hero.x, game.room.tiles.h + 40);
  while (game.phase !== Phase.Slip) game.step();
  while (game.phase === Phase.Slip) game.step();
  assert.equal(game.hearts, HEARTS - 1);
  assert.ok(Math.abs(hero.x - x) < 2);
});

test('putting the lantern out makes you harder to see', () => {
  const game = new Game({ seed: 1, from: 1 }), { hero } = game, lit = game.brightness(hero.x, hero.y);
  game.press('lamp');
  assert.ok(game.brightness(hero.x, hero.y) < lit);
});
