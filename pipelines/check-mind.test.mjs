// Enemies that notice, decide and work together: node --test pipelines/check-mind.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { ArterySpace } from '../sdk/artery-space.js';
import { ArterySquad, Mood, Tactic } from '../sdk/artery-mind.js';
import { threats } from '../sdk/artery-fps.js';

// Built here instead of with the Go packer, so this file runs in a second.
const solid = (id, minX, minZ, maxX, maxZ, top = 3) => ({ id, minX, minZ, maxX, maxZ, floor: 0, top, material: 'brick', move: true, sight: true, shot: true });
const space = (...solids) => new ArterySpace({
  schema: 'artery.level.v3', id: 'yard', groundY: 0, ramps: [], cells: [], solids,
  grid: { origin: [-15, -15], cellSize: 0.5, cols: 60, rows: 60 }, manifest: { boundsXZ: [-15, -15, 15, 15] },
});
const DT = 1 / 60, SOUTH = Math.PI;
const player = (x, z, more) => ({ x, y: 1.55, z, yaw: 0, aiming: false, low: false, lit: 1, ...more });
const gap = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const run = (squad, seconds, target, each) => {
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    squad.step(DT, typeof target === 'function' ? target(i * DT) : target);
    if (each?.(i * DT)) return i * DT;
  }
  return seconds;
};
const noticed = (more, actor = { x: 0, z: 0, heading: SOUTH }, solids = []) => {
  const squad = new ArterySquad(space(...solids)), mind = squad.add(actor, {});
  return run(squad, 20, player(0, 7, more), () => mind.knows);
};

test('they notice what is in front of them, sooner when it is lit, standing and close', () => {
  const plain = noticed({});
  assert.ok(plain < 0.8, `took ${plain}`);
  assert.ok(noticed({ low: true }) > plain * 1.6);
  assert.ok(noticed({ lit: 0 }) > plain * 2);
  assert.equal(noticed({}, { x: 0, z: 0, heading: 0 }), 20, 'nobody has eyes in the back of their head');
  assert.equal(noticed({}, { x: 0, z: 0, heading: SOUTH }, [solid('wall', -9, 3, 9, 3.2)]), 20, 'or sees through a wall');
});

test('a patrol walks its posts, skips one it can’t reach, and goes back to it after a scare', () => {
  const box = solid('box', 3, 3, 6, 6), squad = new ArterySquad(space(box)), actor = { x: 0, z: 0, heading: SOUTH };
  const mind = squad.add(actor, {}), posts = [{ x: 0, z: 0, wait: 1 }, { x: 4.5, z: 4.5 }, { x: 6, z: 0, look: SOUTH, wait: 1 }, { x: 6, z: 0, look: 0, wait: 1 }];
  const visits = (seconds) => {
    const seen = [];
    run(squad, seconds, null, () => {
      const at = posts.findIndex((p) => gap(actor, p) < 0.35 && (p.look === undefined || Math.cos(mind.look - p.look) > 0.95));
      if (at >= 0 && at !== seen.at(-1)) seen.push(at);
    });
    return seen.join('');
  };
  mind.patrol(posts);
  assert.match(visits(40), /^0?230230/);
  squad.noise({ x: 0, z: -7 }, 30);
  assert.equal(mind.mood, Mood.CURIOUS);
  assert.match(visits(40), /230/, 'back on the beat');
  assert.throws(() => mind.patrol([]), /at least one post/);
  mind.patrol([{ x: -5, z: 0, look: 0 }]);
  run(squad, 20, null);
  assert.ok(gap(actor, { x: -5, z: 0 }) < 0.6 && Math.cos(mind.look) > 0.95, 'one post is a guard who stands there');
});

test('a noise turns heads, walls muffle it, and an empty spot is looked at and left', () => {
  const wall = solid('wall', -9, -2.1, 9, -2);
  for (const [solids, hears] of [[[], true], [[wall], false]]) {
    const squad = new ArterySquad(space(...solids)), actor = { x: 0, z: 0, heading: SOUTH }, mind = squad.add(actor, {});
    squad.noise({ x: 0, z: -7 }, 9);
    assert.equal(mind.mood, hears ? Mood.CURIOUS : Mood.CALM);
    if (!hears) continue;
    let closest = Infinity;
    run(squad, 30, null, () => { closest = Math.min(closest, gap(actor, { x: 0, z: -7 })); });
    assert.ok(closest < 0.6, `came within ${closest}`);
    assert.equal(mind.mood, Mood.CALM);
    assert.ok(gap(actor, { x: 0, z: 0 }) < 0.4, 'and went back to where they were');
  }
});

test('one sees you and tells the rest, a moment later', () => {
  const squad = new ArterySquad(space());
  const lookout = squad.add({ x: 0, z: 0, heading: SOUTH }), other = squad.add({ x: 5, z: -5, heading: 0 });
  let first = 0, second = 0;
  run(squad, 5, player(0, 7), (t) => { if (lookout.knows) first ||= t; if (other.knows) second ||= t; });
  assert.ok(second - first > 0.15 && second - first < 0.8, `${first} then ${second}`);
});

test('no more than two attack at once, never on the same beat, and everyone gets a go', () => {
  const squad = new ArterySquad(space(), { seed: 3, turns: 2, gap: 0.3 });
  const minds = [-6, -3, 0, 3, 6].map((x) => squad.add({ x, z: 0, heading: SOUTH }, { nerve: 1 }));
  const tries = minds.map(() => 0), starts = [];
  const rest = minds.map(() => 0);
  run(squad, 30, player(0, 8), (t) => {
    minds.forEach((m, i) => {
      if ((rest[i] -= DT) > 0 || !squad.takeTurn(m, 0.9)) return;
      tries[i]++;
      rest[i] = 2.5;
      starts.push(t);
    });
    assert.ok(minds.filter((m) => m.turn > 0).length <= 2);
  });
  assert.ok(Math.min(...tries) >= 4, `turns taken: ${tries}`);
  for (let i = 1; i < starts.length; i++) assert.ok(starts[i] - starts[i - 1] >= 0.3 - DT * 1.5);
});

test('someone behind the player lets the ones in view go first', () => {
  const squad = new ArterySquad(space(), { turns: 2 });
  const back = squad.add({ x: 0, z: 9, heading: 0 }), front = squad.add({ x: 0, z: -5, heading: SOUTH });
  const order = [];
  run(squad, 4, player(0, 2), () => { for (const m of [back, front]) if (order.length < 2 && squad.takeTurn(m, 0.8)) order.push(m); });
  assert.deepEqual(order.map((m) => m === front), [true, false]);
});

test('held at gunpoint, one freezes and then finds their nerve again', () => {
  const squad = new ArterySquad(space()), mind = squad.add({ x: 0, z: 0, heading: SOUTH }, { nerve: 0.4, freeze: 1.5, steady: 3 });
  run(squad, 1, player(0, 5));
  const moods = [];
  const t = run(squad, 6, player(0, 5, { aiming: true }), () => { if (moods.at(-1) !== mind.mood) moods.push(mind.mood); return moods.length > 2; });
  assert.deepEqual(moods, [Mood.FIGHT, Mood.HESITATE, Mood.FIGHT]);
  assert.ok(t > 1.5 && t < 3, `${t} seconds`);
  run(squad, 2.5, player(0, 5, { aiming: true }), () => { assert.equal(mind.mood, Mood.FIGHT, 'and holds it for a while'); });
});

test('another runs behind something solid, crouches out of sight, and comes back out to fight', () => {
  const yard = space(solid('furnace', 3, -5, 5, -3.5)), squad = new ArterySquad(yard);
  const actor = { x: 0, z: -2, heading: SOUTH }, mind = squad.add(actor, { nerve: 0.4, breaks: 'cover', steady: 30 });
  const me = player(0, 6);
  run(squad, 1, me);
  const seen = new Set();
  let hidden = false;
  run(squad, 9, (t) => ({ ...me, aiming: t < 2 }), () => {
    seen.add(mind.mood);
    if (mind.mood === Mood.COVER) {
      hidden = true;
      assert.ok(mind.low);
      assert.equal(yard.sight(me, { x: actor.x, y: 0.85, z: actor.z }), false, 'out of sight while down');
    }
    return hidden && mind.mood === Mood.FIGHT && mind.ready;
  });
  assert.deepEqual([...seen].sort(), [Mood.COVER, Mood.FIGHT, Mood.RETREAT].sort());
  assert.ok(mind.ready, 'leaned out and ready again');
});

test('the nervous give up when told, and the stubborn need telling twice', () => {
  for (const [nerve, orders] of [[0.5, 1], [0.95, 2]]) {
    const squad = new ArterySquad(space()), mind = squad.add({ x: 0, z: 0, heading: SOUTH }, { nerve });
    run(squad, 1, player(0, 5));
    let told = 1;
    while (!mind.order()) {
      told++;
      assert.equal(mind.mood, Mood.HESITATE);
      run(squad, 0.5, player(0, 5));
    }
    assert.equal(told, orders);
  }
});

test('a flanker comes out beside the player without being seen on the way', () => {
  // A long wall between them, open at both ends, and a friend holding the player's eye
  const yard = space(solid('wall', -6, -1, 6, -0.8), solid('gap_west', -6, 4, -5.8, 9)), squad = new ArterySquad(yard, { seed: 5 });
  const holder = squad.add({ x: 8, z: -3, heading: SOUTH }, { nerve: 1 });
  const actor = { x: -2, z: -4, heading: SOUTH }, mind = squad.add(actor, { tactic: Tactic.FLANK, nerve: 1, range: [1, 12] });
  const me = player(3, 6, { yaw: Math.atan2(5, 9) });
  holder.alert();
  let walked = 0, exposed = 0, out = null;
  run(squad, 25, me, () => {
    if (mind.mood !== Mood.FLANK) return walked > 60 && (out = { ...actor });
    walked++;
    if (yard.sight(me, { x: actor.x, y: 1.5, z: actor.z })) exposed++;
    return false;
  });
  assert.ok(walked > 60, 'took the long way');
  assert.ok(exposed / walked < 0.15, `seen for ${exposed} of ${walked} steps`);
  const off = Math.abs(Math.atan2(Math.sin(Math.atan2(out.x - me.x, me.z - out.z) - me.yaw), Math.cos(Math.atan2(out.x - me.x, me.z - out.z) - me.yaw)));
  assert.ok(off > 1, `came out ${off.toFixed(2)} radians off where the player looks`);
});

test('they lose you, look around, give up and go home', () => {
  const yard = space(solid('wall', -4, 2, 4, 2.2)), squad = new ArterySquad(yard);
  const actor = { x: 0, z: 0, heading: SOUTH }, mind = squad.add(actor, { memory: 6 });
  run(squad, 1, player(9, 4));
  assert.ok(mind.knows);
  const seen = new Set(), places = new Set();
  run(squad, 40, null, () => { seen.add(mind.mood); if (mind.mood === Mood.SEARCH) places.add(`${Math.round(actor.x)},${Math.round(actor.z)}`); });
  assert.ok(seen.has(Mood.SEARCH) && places.size > 3, `looked in ${places.size} places`);
  assert.equal(mind.mood, Mood.CALM);
  assert.ok(gap(actor, { x: 0, z: 0 }) < 0.5);
});

test('nobody leaves the ground they were given', () => {
  const squad = new ArterySquad(space()), actor = { x: 0, z: -4, heading: SOUTH };
  squad.add(actor, { tactic: Tactic.RUSH, nerve: 1, within: (x, z) => z < 0 });
  run(squad, 8, player(0, 7), () => { assert.ok(actor.z < 0); });
  assert.ok(actor.z > -0.2, 'they come right up to the line');
});

const brawl = (seed, count = 8) => {
  const yard = space(solid('a', -4, -1, -2, 1), solid('b', 2, -1, 4, 1), solid('c', -1, 4, 1, 4.4)), squad = new ArterySquad(yard, { seed });
  const kinds = Object.values(Tactic), log = [];
  for (let i = 0; i < count; i++) squad.add({ x: -9 + i * 2.4, z: -8, heading: SOUTH }, { tactic: kinds[i % 4], nerve: 0.4 + (i % 5) * 0.15, breaks: i % 2 ? 'cover' : 'freeze' });
  return { yard, squad, log };
};

test('the same seed plays the same fight, and another seed does not', () => {
  const play = (seed) => {
    const { squad } = brawl(seed);
    run(squad, 25, (t) => player(Math.sin(t * 0.5) * 6, 4, { yaw: Math.sin(t), aiming: t % 6 > 3 }), () => { for (const m of squad.minds) squad.takeTurn(m, 0.8); });
    return JSON.stringify(squad.report());
  };
  assert.equal(play(4), play(4));
  assert.notEqual(play(4), play(5));
});

test('a crowd never stands in walls or in each other, and costs next to nothing', () => {
  const { yard, squad } = brawl(9);
  let close = 0, pairs = 0;
  run(squad, 40, (t) => player(Math.sin(t * 0.7) * 7, 5 + Math.cos(t * 0.4) * 4, { yaw: Math.sin(t) * 2, aiming: t % 5 > 2 }), () => {
    for (const m of squad.minds) squad.takeTurn(m, 0.8);
    for (const m of squad.minds) assert.ok(!yard.blocked(m.actor.x, m.actor.z, 0.26));
    for (let i = 0; i < 8; i++) for (let j = i + 1; j < 8; j++) { pairs++; if (gap(squad.minds[i].actor, squad.minds[j].actor) < 0.4) close++; }
  });
  assert.ok(close / pairs < 0.002, `${close} of ${pairs} pairs overlapped`);
  // The same fight three times, keeping each tick's best. A tick that's really slow is slow in all three,
  // and one where the computer went off to do something else isn't.
  const cost = new Array(2400).fill(Infinity);
  for (let go = 0; go < 3; go++) {
    const { squad: timed } = brawl(9);
    for (let i = 0; i < cost.length; i++) {
      const t = i * DT, from = performance.now();
      timed.step(DT, player(Math.sin(t * 0.7) * 7, 5 + Math.cos(t * 0.4) * 4, { yaw: Math.sin(t) * 2, aiming: t % 5 > 2 }));
      cost[i] = Math.min(cost[i], performance.now() - from);
    }
  }
  cost.sort((a, b) => a - b);
  const mean = cost.reduce((a, b) => a + b) / cost.length;
  assert.ok(mean < 0.5 && cost[Math.floor(cost.length * 0.99)] < 4, `mean ${mean.toFixed(3)} ms, 99th ${cost[Math.floor(cost.length * 0.99)].toFixed(2)} ms`);
});

test('someone who hides between shots gets the shot off first', () => {
  const crate = solid('crate', -1, -6.6, 1, -6.2, 1.3), level = space(crate);
  for (const [x, z] of [[2, -6.4], [-2.4, -7], [0, -9]]) {
    const squad = new ArterySquad(level, { seed: 3 }), foe = { x, z, delay: 0, state: 1, heading: SOUTH }, fired = [];
    const mind = squad.add(foe, { tactic: Tactic.COVER, range: [2, 13] });
    mind.alert();
    const { attack } = threats({
      profile: () => ({ reach: 14, wind: 1, rest: 2, start: 0 }),
      sight: (g, eye, a) => level.sight(eye, { x: a.x, y: 1.4, z: a.z }),
      mind: () => mind, release: () => fired.push(mind.mood),
    });
    let hid = false;
    run(squad, 9, player(0, 0), () => {
      attack({}, foe, player(0, 0), DT, { ACTIVE: 1, WIND: 2 });
      hid ||= fired.length > 0 && mind.low;
    });
    assert.ok(fired.length >= 2, `${fired.length} shots from ${x},${z}`);
    assert.ok(fired.every((m) => m === Mood.FIGHT) && hid);
  }
});

test('told there is trouble but not where, they go and look', () => {
  const wall = solid('wall', -3, -4.1, 3, -4), found = (at) => {
    const squad = new ArterySquad(space(wall), { seed: 5 }), foe = { x: 0, z: -6, heading: 0 }, mind = squad.add(foe, { memory: 40 });
    mind.alert(at);
    return run(squad, 40, player(0, -1), () => mind.sees);
  };
  const told = found(player(0, -1)), guessing = found();
  assert.ok(told < 5, `told: ${told}`);
  assert.ok(guessing < 40, `guessing: ${guessing}`);
});

test('a crowd never shoves anyone off the ground they keep to, and someone outside walks back in', () => {
  for (let seed = 1; seed <= 10; seed++) {
    const squad = new ArterySquad(space(), { seed }), within = (x, z) => z < 0;
    for (let i = 0; i < 5; i++) squad.add({ x: i - 2, z: -4, heading: SOUTH }, { tactic: Tactic.RUSH, nerve: 1, within });
    run(squad, 8, player(0, 3), () => { for (const m of squad.minds) assert.ok(m.actor.z < 0, `seed ${seed} got to ${m.actor.z}`); });
  }
  const squad = new ArterySquad(space()), stray = { x: 0, z: -4, heading: SOUTH };
  squad.add(stray, { nerve: 1, within: (x, z) => z < 0 }).alert();
  stray.z = 2;
  run(squad, 6, player(0, 9));
  assert.ok(stray.z < 0);
});

test('two on the same spot step apart, without a jump', () => {
  for (const radius of [0.27, 0.45]) {
    const squad = new ArterySquad(space()), a = { x: 0, z: 0 }, b = { x: 0, z: 0 };
    squad.add(a, { radius });
    squad.add(b, { radius });
    squad.step(DT, null);
    assert.ok(gap(a, b) < 0.06, `jumped ${gap(a, b)}`);
    run(squad, 3, null);
    assert.ok(gap(a, b) > radius * 2, `still ${gap(a, b)} apart`);
  }
});

test('an order to someone who had not noticed you starts the fight, and they get over it', () => {
  const squad = new ArterySquad(space()), mind = squad.add({ x: 0, z: 0, heading: 0 }, { nerve: 0.95 });
  assert.equal(mind.order(), false);
  assert.equal(mind.mood, Mood.HESITATE);
  assert.ok(mind.knows);
  run(squad, 5, player(0, 9));
  assert.notEqual(mind.mood, Mood.HESITATE);
});

test('an enemy with a mind takes turns without being told how', () => {
  const squad = new ArterySquad(space(), { turns: 1 }), states = { ACTIVE: 1, WIND: 2 };
  const foes = [-2, 0, 2].map((x) => ({ x, z: 0, heading: SOUTH, delay: 0, state: 1 }));
  for (const foe of foes) (foe.mind = squad.add(foe, { nerve: 1, react: 0 })).alert({ x: 0, z: 5 });
  const { attack } = threats({ profile: () => ({ reach: 9, wind: 0.5, rest: 1, speedOfApproach: 1 }), sight: () => true, move() {}, release() {} });
  let most = 0;
  run(squad, 5, player(0, 5), () => {
    for (const foe of foes) attack({}, foe, { x: 0, y: 1.5, z: 5 }, DT, states);
    most = Math.max(most, foes.filter((f) => f.state === 2).length);
  });
  assert.equal(most, 1);
});
