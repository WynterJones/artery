// The rules a game gets from Artery: a recorded run, a first-person place and a side-scrolling one. Each
// starter plays a whole game on these, so what's here is the edges a starter doesn't reach.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { recorded } from '../sdk/artery-run.js';
import { Phase, PLACE, Shooter } from '../sdk/artery-shooter.js';
import { FoeState } from '../sdk/artery-fps.js';
import { nearestFoe, shooterBot } from '../sdk/artery-bot.js';
import { Phase2D, PLATFORM, Platformer } from '../sdk/artery-platformer.js';
import { platformBot } from '../sdk/artery-bot2d.js';

const starters = join(import.meta.dirname, '..', 'starters');
const keep = readFileSync(join(starters, 'fps/site/game/the-keep.js'), 'utf8');
const level = (await import(`data:text/javascript,${encodeURIComponent(keep)}`)).default;
const { KINDS, GUARDS, DOORS, CHECKPOINTS, BANDAGES } = await import('../starters/fps/site/game/keep.js');

// ---- a recorded run

/** The smallest game there is: a number you hold, a button, and dice. */
class Dice {
  constructor({ seed, from, on }) { Object.assign(this, { seed, from, on, tick: 0, over: false, total: 0, input: { push: 0 } }); }
  hold(push) { this.input.push = push; }
  press(what) { this.total += what === 'roll' ? this.seed % 7 : 100; }
  nudge(by) { this.total += by; }
  step() { this.tick++; this.total += this.input.push; }
  digest() { return [this.tick, this.total, this.from]; }
}
const dice = (build = 'dice-1') => recorded({ id: 'dice', build, maps: ['green', 'red'], make: (o) => new Dice(o), held: ['push'], presses: ['roll'], commands: { nudge: (g, by) => g.nudge(by) } });

test('a run plays back to the same ending, from the same place', () => {
  const { Run, playBack } = dice(), run = new Run({ seed: 5, from: 1, on() {} });
  for (let i = 0; i < 200; i++) {
    run.hold({ push: i > 50 && i < 90 ? 1 : 0 });
    if (i === 20) run.send('roll');
    if (i === 130) run.send('nudge', 2.5);
    run.game.step();
  }
  const { game, same } = playBack(run.token());
  assert.ok(same);
  assert.deepEqual(game.digest(), [200, 39 + 5 + 2.5, 1]);
});

test('a save from when the game had more levels starts at the last one it has', () => {
  const { Run, playBack } = dice(), run = new Run({ seed: 2, from: 9, on() {} });
  run.game.step();
  assert.equal(run.game.from, 1);
  assert.ok(playBack(run.token()).same);
});

test('a hold is only written down when it changes', () => {
  const { Run } = dice(), run = new Run({ seed: 1, on() {} }), quiet = new Run({ seed: 1, on() {} });
  for (let i = 0; i < 300; i++) { run.hold({ push: 1 }); run.game.step(); quiet.game.step(); }
  assert.ok(run.token().length < quiet.token().length + 40);
});

test('a run from another build is refused, and so is a command the game has never heard of', () => {
  const { Run } = dice(), run = new Run({ seed: 1, on() {} });
  run.hold({ push: 1 });
  run.game.step();
  assert.throws(() => dice('dice-2').playBack(run.token()), /another version/);
  assert.throws(() => dice().playBack('nonsense'));
  assert.throws(() => run.send('cheat'), /no "cheat" command/);
  assert.throws(() => recorded({ id: 'x', build: 'y', make() {} }), /needs an id, a build, its maps/);
});

// ---- first person

const place = ({ foes = GUARDS, doors = DOORS, ...more } = {}) => ({
  level, kinds: KINDS, foes, checkpoints: CHECKPOINTS, pickups: BANDAGES,
  doors: doors.filter((d) => !d.needs || foes.some((f) => f.group === d.needs)), ...more, // the key is the starter's own rule
});
const heard = (rules, o = {}) => { const all = []; return { game: new Shooter(rules, { seed: 3, on: (what) => all.push(what), ...o }), all }; };

test('a place with a mistake in it says which one', () => {
  assert.throws(() => new Shooter(place({ helth: 3 })), /no setting called helth.*health/s);
  assert.throws(() => new Shooter({}), /needs a level/);
  assert.throws(() => new Shooter(place({ foes: [{ id: 'x', kind: 'ghost', x: 0, z: 0 }] })), /no kind of foe called "ghost"/);
  assert.throws(() => new Shooter(place()).unlock('cellar'), /no door called "cellar"/);
});

test('a door that needs a group nobody is in says so on the first step, and never stands open', () => {
  const { game } = heard({ ...place(), doors: [{ ...DOORS[0], needs: 'gaurdroom' }] });
  assert.ok(!game.open.has(DOORS[0].id));
  assert.throws(() => game.step(), /nobody in a group called "gaurdroom"/);
});

test('everybody has a name of their own, given or not', () => {
  const [a, b] = GUARDS, bare = ({ id, ...rest }) => rest;
  const { game } = heard(place({ foes: [bare(a), bare(b), { ...bare(a), id: `${b.kind}-2` }], doors: [] }));
  assert.equal(new Set(game.foes.map((f) => f.id)).size, 3);
  assert.ok(game.foes.every((f) => f.id));
  assert.throws(() => new Shooter(place({ foes: [a, { ...b, id: a.id }], doors: [] })), new RegExp(`Two foes are called "${a.id}"`));
});

test('of two things in reach, you use the nearer one', () => {
  const { x, z } = CHECKPOINTS[0], { game } = heard(place({ foes: [], doors: [] }));
  const far = { id: 'far', x, z: z - 1.5 }, near = { id: 'near', x, z: z - 0.9 }, behind = { id: 'behind', x, z: z + 0.3 };
  game.p.yaw = 0;
  game.things = () => [far, behind, near];
  assert.equal(game.focus(), near);
  game.things = () => [behind];
  assert.equal(game.focus(), null);
});

test('an empty gun clicks and reloads itself, which takes as long as it says', () => {
  const { game, all } = heard(place({ foes: [], gun: { rounds: 2, reload: 0.5, interval: 0.1 } }));
  const fire = (then) => { game.press('fire'); for (let i = 0; i < then * 60; i++) game.step(); };
  fire(0.2);
  fire(0.2);
  fire(0.3);
  assert.ok(all.includes('out'));
  fire(0.3);
  assert.equal(game.shots, 2, 'it fired with nothing in it');
  fire(0);
  assert.equal(game.shots, 3);
  assert.equal(PLACE.gun.rounds, 8, 'one game changed the numbers for every other');
});

test('somebody asleep does nothing until their group is woken', () => {
  const far = { id: 'a', kind: GUARDS[0].kind, x: CHECKPOINTS[0].x, z: CHECKPOINTS[0].z - 2.5, heading: 0, group: 'late', asleep: true };
  const { game } = heard(place({ foes: [far] })), a = game.foes[0];
  for (let i = 0; i < 300; i++) game.step();
  assert.equal(a.state, FoeState.ASLEEP);
  assert.equal(nearestFoe(game), null);
  assert.equal(game.hp, 100);
  game.wake('late');
  for (let i = 0; i < 600 && game.hp === 100; i++) game.step();
  assert.ok(game.hp < 100, 'nobody came');
});

test('a locked door stays shut until its group is beaten', () => {
  const door = DOORS.find((d) => d.needs && d.needs !== 'key' && GUARDS.some((g) => g.group === d.needs)) ?? { ...DOORS[0], needs: GUARDS[0].group };
  const { game, all } = heard(place({ doors: DOORS.map((d) => (d.id === door.id ? door : d)) }));
  game.handle(door);
  assert.ok(!game.open.has(door.id) && all.includes('locked'));
  for (const a of game.foes) if (a.group === door.needs) game.wound(a, 99);
  game.handle(door);
  assert.ok(game.open.has(door.id) && all.includes('door'));
});

test('losing ends the run, retry goes back to the checkpoint, and a checkpoint never goes backwards', () => {
  const { game, all } = heard(place({ foes: [] }));
  game.save(2);
  game.save(1);
  assert.equal(game.checkpoint, 2);
  game.retry();
  assert.equal(game.tries, 0, 'retry worked on somebody who was fine');
  game.hp = 1;
  game.phase = Phase.Lost;
  const tick = game.tick;
  game.step();
  assert.equal(game.tick, tick);
  game.retry();
  assert.deepEqual([game.phase, game.hp, game.p.x, game.p.z], [Phase.Play, 100, CHECKPOINTS[2].x, CHECKPOINTS[2].z]);
  assert.ok(all.includes('retry'));
});

test('the bot walks where it is sent', () => {
  const { game } = heard(place({ foes: [] })), start = { ...game.p }, to = { x: start.x, z: start.z - 4 };
  const bot = shooterBot(() => to), send = (name, ...args) => (name === 'hold' || name === 'look' || name === 'retry' ? game[name](...args) : game.press(name));
  for (let i = 0; i < 600; i++) { bot(game, send); game.step(); }
  assert.ok(Math.hypot(game.p.x - to.x, game.p.z - to.z) < 1.2, `it's at ${game.p.x}, ${game.p.z}`);
});

// ---- from the side

const { LEVELS } = await import('../starters/2d/site/game/level.js');

test('a side-scroller says what it does not understand', () => {
  assert.throws(() => new Platformer({ levels: LEVELS, harts: 3 }), /no "harts"/);
  assert.throws(() => new Platformer({ levels: [] }), /at least one level/);
  assert.ok(Object.isFrozen(PLATFORM));
});

test('every level can start a run, and the last door wins it', () => {
  LEVELS.forEach((_, from) => {
    const all = [], game = new Platformer({ levels: LEVELS }, { from, on: (what) => all.push(what) });
    assert.equal(game.at, from);
    for (let i = 0; i < 30; i++) game.step();
    game.hero.place(game.room.door.x, game.room.door.y);
    game.step();
    assert.equal(game.phase, from === LEVELS.length - 1 ? Phase2D.Won : Phase2D.Door);
    assert.ok(all.includes('door'));
    for (let i = 0; i < 90; i++) game.step();
    assert.equal(game.at, Math.min(from + 1, LEVELS.length - 1));
  });
});

test('the last heart ends it, and retry goes back to the last beacon with all of them', () => {
  const game = new Platformer({ levels: LEVELS, hearts: 2 }), fire = game.room.beacons[0];
  game.hero.place(fire.x, fire.y);
  game.step();
  assert.ok(fire.lit);
  game.lose(1);
  assert.ok(!game.over);
  game.lose(5);
  assert.deepEqual([game.hearts, game.phase], [0, Phase2D.Lost]);
  game.press('jump');
  game.retry();
  assert.deepEqual([game.hearts, game.phase, game.hero.x], [2, Phase2D.Play, fire.x]);
});

test('the gate waits for a rule of your own', () => {
  class Shut extends Platformer { opens() { return super.opens() && this.coins >= 999; } }
  for (const [Kind, opens] of [[Platformer, true], [Shut, false]]) {
    const game = new Kind({ levels: LEVELS });
    for (const b of game.room.beacons) b.lit = true;
    for (let i = 0; i < 240; i++) game.step();
    assert.equal(game.room.gate.open === 1, opens);
  }
});

test('the side-scrolling bot finishes, whatever the seed', () => {
  for (const seed of [1, 7]) {
    const game = new Platformer({ levels: LEVELS }, { seed }), bot = platformBot();
    const send = (name, ...args) => (name === 'hold' || name === 'retry' ? game[name](...args) : game.press(name));
    for (let i = 0; i < 60 * 240 && !game.won; i++) { bot(game, send); game.step(); }
    assert.ok(game.won, `seed ${seed} never got out`);
  }
});
