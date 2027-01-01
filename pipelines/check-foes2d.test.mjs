// 2D enemies play fair: they stay on their ledge, warn first, take turns and lose track of you.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ArteryTiles2D, body } from '../sdk/artery-tiles2d.js';
import { ArteryCrowd2D, ArteryFoe2D, FoeMood } from '../sdk/artery-foes2d.js';

const DT = 1 / 60;
const hall = new ArteryTiles2D([
  '..............................',
  '..............................',
  '..............................',
  '..............................',
  '#............................#',
  '#######..#####################',
]);
const FLOOR = 80;
const foe = (o = {}) => {
  const said = [];
  const f = new ArteryFoe2D(hall, { x: 300, y: FLOOR, on: (m) => said.push(m), ...o });
  f.said = said;
  return f;
};
const away = body({ x: 24, y: FLOOR, hidden: true });
const run = (f, steps, target = away, o) => {
  for (let i = 0; i < steps; i++) f.step(DT, target, typeof o === 'function' ? o(i) : o);
  return f;
};

test('walks its beat, turns at walls and never steps off a ledge', () => {
  const f = foe({ x: 200 });
  let left = Infinity, right = 0;
  for (let i = 0; i < 6000; i++) {
    f.step(DT, away);
    assert.equal(f.y, FLOOR, `fell at step ${i}`);
    left = Math.min(left, f.x);
    right = Math.max(right, f.x);
  }
  assert.ok(left < 160 && left > 140, `stopped at the gap, ${left}`);
  assert.ok(right > 455, `reached the wall, ${right}`);
});

test('notices what is in front of it, not what is far behind', () => {
  const t = body({ x: 380, y: FLOOR });
  assert.ok(foe({ turn: 1 }).canSee(t));
  assert.ok(!foe({ turn: -1 }).canSee(t));
  assert.ok(foe({ turn: -1 }).canSee(body({ x: 318, y: FLOOR })), 'hears you right behind');
  assert.ok(!foe().canSee(body({ x: 380, y: FLOOR, hidden: true })));
  assert.ok(!foe().canSee(t, 1, [{ x: 340, y: 30, w: 8, h: 50 }]), 'a door is in the way');
  assert.ok(!foe().canSee(body({ x: 420, y: FLOOR }), 0.1), 'too dark that far off');
  assert.ok(foe().canSee(body({ x: 420, y: FLOOR }), 1));
});

test('always warns before it strikes, for as long as it said it would', () => {
  const f = foe({ windup: 0.42 }), t = body({ x: 360, y: FLOOR });
  let warned = 0, struck = -1;
  for (let i = 0; i < 600 && struck < 0; i++) {
    f.step(DT, t);
    if (f.mood === FoeMood.Windup) warned += DT;
    if (f.striking(t)) struck = i;
  }
  assert.ok(struck > 0, 'it did reach you');
  assert.ok(warned >= 0.42 - DT, `${warned}s of warning`);
  assert.deepEqual(f.said.slice(0, 4), ['notice', 'chase', 'windup', 'lunge']);
  assert.ok(!f.striking(t), 'one lunge lands once');
});

test('stepping back during the warning makes it miss', () => {
  const f = foe({ x: 250 }), t = body({ x: 300, y: FLOOR });
  let hits = 0;
  for (let i = 0; i < 900; i++) {
    if (f.mood === FoeMood.Windup || f.mood === FoeMood.Lunge) t.x = Math.min(460, t.x + 118 * DT);
    f.step(DT, t);
    if (f.striking(t)) hits++;
    if (t.x >= 455) break;
  }
  assert.equal(hits, 0);
});

test('looks around after losing you, then goes back to its beat', () => {
  const f = foe(), t = body({ x: 360, y: FLOOR });
  run(f, 60, t);
  t.hidden = true;
  run(f, 60 * 8, t);
  assert.ok(f.said.includes('search'));
  assert.equal(f.mood, FoeMood.Patrol);
});

test('chasing stops at a gap, however fast they run', () => {
  for (const speed of [96, 320]) {
    const f = run(foe({ x: 200, turn: -1, run: speed }), 400, body({ x: 90, y: FLOOR }));
    assert.equal(f.y, FLOOR);
    assert.ok(f.x > 140);
  }
});

test('a lunge ends at the edge instead of going over', () => {
  for (let x = 150; x < 190; x += 3) {
    const f = foe({ x, turn: -1, lunge: 320, strike: 0.5 }), t = body({ x: 118, y: FLOOR });
    for (let i = 0; i < 300; i++) {
      f.step(DT, t);
      assert.equal(f.y, FLOOR, `fell after starting at ${x}`);
    }
    assert.ok(f.said.includes('lunge') || x > 175);
  }
});

test('waiting for a turn never means backing into a gap', () => {
  const f = foe({ x: 152 }), t = body({ x: 176, y: FLOOR });
  run(f, 600, t, { mayStrike: false });
  assert.equal(f.mood, FoeMood.Chase);
  assert.equal(f.y, FLOOR);
});

test('rides a lift sideways and up, and walks its beat on it', () => {
  const pit = new ArteryTiles2D(Array(14).fill('#..............................#'));
  const lift = { x: 120, y: 150, w: 90, h: 8, dx: 0, dy: 0 }, solids = [lift];
  const f = new ArteryFoe2D(pit, { x: 165, y: 150 });
  let low = Infinity, high = -Infinity;
  for (let i = 0; i < 1800; i++) {
    const x = 120 + Math.sin(i / 60) * 70, y = 150 + Math.sin(i / 45) * 40;
    Object.assign(lift, { dx: x - lift.x, dy: y - lift.y, x, y });
    f.step(DT, away, { solids });
    assert.ok(Math.abs(f.y - lift.y) < 0.01, `left the lift on step ${i}`);
    low = Math.min(low, f.x - lift.x);
    high = Math.max(high, f.x - lift.x);
  }
  assert.ok(low < 15 && high > 75, `walked from ${low} to ${high}`);
});

test('a hit interrupts it, and the last one puts it down for good', () => {
  const f = foe({ hp: 2 }), t = body({ x: 330, y: FLOOR });
  while (f.mood !== FoeMood.Windup) f.step(DT, t);
  assert.equal(f.hurt(-1), false);
  assert.equal(f.mood, FoeMood.Hurt);
  run(f, 60, t);
  assert.notEqual(f.mood, FoeMood.Hurt);
  assert.equal(f.hurt(-1), true);
  run(f, 120, t);
  assert.ok(f.down && !f.striking(t) && !f.hurt(1));
});

test('a crowd takes turns, and one that spots you wakes its neighbors', () => {
  const crowd = new ArteryCrowd2D({ atOnce: 1 }), t = body({ x: 330, y: FLOOR });
  const foes = [270, 280, 290].map((x) => crowd.add(foe({ x })));
  foes[2].facing = -1;
  let strikes = 0;
  for (let i = 0; i < 1800; i++) {
    crowd.step(DT, t);
    const busy = foes.filter((f) => f.mood === FoeMood.Windup || f.mood === FoeMood.Lunge).length;
    assert.ok(busy <= 1, `${busy} at once on step ${i}`);
    for (const f of foes) if (f.striking(t)) strikes++;
  }
  assert.ok(strikes > 3);
  assert.ok(foes.every((f) => f.said.includes('chase')));
  assert.ok(crowd.tension > 0.5);
  t.hidden = true;
  for (let i = 0; i < 600; i++) crowd.step(DT, t);
  assert.equal(crowd.tension, 0);
});

test('the same start gives the same fight', () => {
  const go = () => {
    const f = foe(), t = body({ x: 400, y: FLOOR });
    for (let i = 0; i < 900; i++) {
      t.x = 380 + Math.sin(i / 50) * 60;
      f.step(DT, t);
    }
    return [f.x, f.vx, f.mood, f.said.length];
  };
  assert.deepEqual(go(), go());
});
