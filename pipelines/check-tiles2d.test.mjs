// The 2D level grid and what moves on it: nothing gets through a wall, and every move does what it says.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ArteryTiles2D, Tile, body, overlaps, slide } from '../sdk/artery-tiles2d.js';
import { ArteryCameraLead, ArteryHero2D, ArteryWalker4, Move, byFeet } from '../sdk/artery-move2d.js';

const DT = 1 / 60;
const room = new ArteryTiles2D([
  '####################',
  '#..................#',
  '#..................#',
  '#...........H......#',
  '#...----....H......#',
  '#...........H...#..#',
  '#...........H...#..#',
  '#.P.........H...#^^#',
  '####################',
]);
const play = (hero, steps, input = {}, solids) => {
  let top = hero.y;
  for (let i = 0; i < steps; i++) {
    hero.step(DT, typeof input === 'function' ? input(i, hero) : input, solids);
    top = Math.min(top, hero.y);
  }
  return top;
};
const at = (x, y = 128, more = {}) => {
  const said = [];
  const h = new ArteryHero2D(room, { x, y, on: (w) => said.push(w), ...more });
  h.said = said;
  play(h, 2);
  return h;
};
let seed = 7;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const inSolid = (tiles, b) => {
  for (let x = b.x - b.half + 0.01; ; x = Math.min(b.x + b.half - 0.01, x + 4)) {
    for (let y = b.y - b.tall + 0.01; ; y = Math.min(b.y - 0.01, y + 4)) {
      if (tiles.at(x, y) === Tile.Solid) return true;
      if (y >= b.y - 0.01) break;
    }
    if (x >= b.x + b.half - 0.01) return false;
  }
};

test('letters become cells and markers', () => {
  assert.deepEqual(room.spots('P'), [{ x: 40, y: 128 }]);
  assert.equal(room.cell(0, 0), Tile.Solid);
  assert.equal(room.at(70, 70), Tile.Ledge);
  assert.equal(room.cell(-1, 4), Tile.Solid);
  assert.equal(room.cell(4, 99), Tile.Empty);
  assert.deepEqual(room.spots('Z'), []);
});

test('outlines are joined, and every solid edge is on exactly one of them', () => {
  const box = new ArteryTiles2D(['....', '.##.', '.##.', '....']);
  assert.equal(box.outlines().length / 4, 4, 'a block has four sides however many cells it has');
  for (let run = 0; run < 40; run++) {
    const rows = Array.from({ length: 7 }, () => Array.from({ length: 9 }, () => (rand() < 0.4 ? '#' : '.')).join(''));
    const t = new ArteryTiles2D(rows);
    let edges = 0;
    const solid = (x, y) => rows[y]?.[x] === '#';
    for (let y = 0; y < 7; y++) for (let x = 0; x < 9; x++) if (solid(x, y)) edges += [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([a, b]) => !solid(x + a, y + b)).length;
    const o = t.outlines();
    let long = 0;
    for (let i = 0; i < o.length; i += 4) long += Math.abs(o[i + 2] - o[i]) + Math.abs(o[i + 3] - o[i + 1]);
    assert.equal(long / 16, edges);
  }
});

test('sight stops at walls and shut doors, not at ledges', () => {
  assert.ok(room.sees(40, 100, 180, 100));
  assert.ok(!room.sees(230, 100, 290, 100));
  assert.ok(room.sees(72, 30, 72, 120), 'through a ledge');
  assert.ok(!room.sees(40, 100, 180, 100, [{ x: 100, y: 90, w: 8, h: 40 }]));
  assert.ok(room.sees(40, 100, 180, 100, [{ x: 100, y: 90, w: 8, h: 40, on: false }]));
  assert.ok(room.sees(100, 100, 100, 100));
});

test('sight agrees with walking along the line in small steps', () => {
  for (let i = 0; i < 400; i++) {
    const a = [rand() * room.w, rand() * room.h], b = [rand() * room.w, rand() * room.h];
    let clear = true, near = false;
    for (let k = 0; k <= 4000; k++) {
      const x = a[0] + ((b[0] - a[0]) * k) / 4000, y = a[1] + ((b[1] - a[1]) * k) / 4000;
      if (room.at(x, y) === Tile.Solid) clear = false;
      for (const [ox, oy] of [[0.3, 0], [-0.3, 0], [0, 0.3], [0, -0.3]]) if ((room.at(x + ox, y + oy) === Tile.Solid) !== (room.at(x, y) === Tile.Solid) && clear) near = true;
    }
    if (clear && near) continue; // grazing a corner can go either way
    assert.equal(room.sees(...a, ...b), clear, `${a} to ${b}`);
  }
});

test('nothing ends up inside a wall, however fast it goes', () => {
  for (let run = 0; run < 60; run++) {
    const b = body({ x: 60 + rand() * 100, y: 60, half: 3 + rand() * 5, tall: 8 + rand() * 16 });
    for (let i = 0; i < 80; i++) {
      slide(b, (rand() - 0.5) * 120, (rand() - 0.5) * 120, room);
      assert.ok(!inSolid(room, b), `run ${run} step ${i} at ${b.x}, ${b.y}`);
    }
  }
});

test('a random player never leaves the room or gets into a wall', () => {
  for (let run = 0; run < 12; run++) {
    const h = at(40);
    let input = {};
    for (let i = 0; i < 1200; i++) {
      if (i % 7 === 0) input = { moveX: Math.floor(rand() * 3) - 1, moveY: Math.floor(rand() * 3) - 1, jumpHeld: rand() < 0.6 };
      h.step(DT, { ...input, jump: rand() < 0.05, dash: rand() < 0.02 });
      if (rand() < 0.003) h.hurt(rand() - 0.5);
      assert.ok(!inSolid(room, h), `run ${run} step ${i}: ${h.state} at ${h.x}, ${h.y}`);
      assert.ok(Number.isFinite(h.x + h.y + h.vx + h.vy));
    }
  }
});

test('jumps as high as you asked, and a tap is lower', () => {
  const high = at(200), low = at(200);
  const a = 128 - play(high, 60, (i) => ({ jump: i === 0, jumpHeld: true }));
  const b = 128 - play(low, 60, (i) => ({ jump: i === 0, jumpHeld: i < 3 }));
  assert.ok(a > 54 && a < 66, `held ${a}`);
  assert.ok(b < a * 0.7, `tap ${b}`);
});

test('a jump pressed a little early or a little late still happens', () => {
  const early = at(200, 112);
  while (early.y < 122) early.step(DT);
  early.step(DT, { jump: true, jumpHeld: true });
  play(early, 8, { jumpHeld: true });
  assert.ok(early.said.includes('jump'));
  const open = new ArteryTiles2D(['........', '........', '###.....', '........', '........', '........']);
  for (const [wait, jumps] of [[3, true], [12, false]]) {
    const said = [];
    const h = new ArteryHero2D(open, { x: 40, y: 32, on: (w) => said.push(w) });
    play(h, 2);
    while (h.grounded) h.step(DT, { moveX: 1 });
    play(h, wait, { moveX: 1 });
    h.step(DT, { moveX: 1, jump: true, jumpHeld: true });
    assert.equal(said.includes('jump'), jumps, `${wait} steps after the edge`);
  }
});

test('jumps up through a ledge, stands on it, and drops back down', () => {
  const h = at(90);
  play(h, 90, (i) => ({ jump: i === 0, jumpHeld: true }));
  assert.equal(h.y, 128, 'the ledge is 64 up, out of reach of one jump');
  h.place(90, 60);
  play(h, 30);
  assert.equal(h.y, 64);
  h.step(DT, { moveY: 1, jump: true });
  play(h, 40);
  assert.equal(h.y, 128);
  assert.ok(h.said.includes('drop'));
});

test('slides down a wall slowly and jumps away from it', () => {
  const h = at(24, 60);
  play(h, 20, { moveX: -1 });
  assert.equal(h.state, Move.Wall);
  assert.ok(h.vy <= 46.01);
  h.step(DT, { moveX: -1, jump: true, jumpHeld: true });
  play(h, 6, { moveX: -1, jumpHeld: true });
  assert.ok(h.x > 28 && h.vy < 0, 'pushed off even while holding toward the wall');
  const no = at(24, 60, { can: { wall: false } });
  play(no, 10, { moveX: -1 });
  assert.equal(no.state, Move.Air);
});

test('dashes flat, once in the air, and gets it back on the ground', () => {
  const h = at(60, 60);
  const y = h.y;
  h.step(DT, { dash: true });
  play(h, 5);
  assert.equal(h.y, y);
  assert.ok(h.x > 80);
  play(h, 6);
  h.said.length = 0;
  h.place(60, 40);
  h.step(DT, { dash: true });
  play(h, 25);
  if (!h.grounded) h.step(DT, { dash: true });
  assert.equal(h.said.filter((w) => w === 'dash').length, 1);
  play(h, 80);
  h.step(DT, { dash: true });
  assert.equal(h.said.filter((w) => w === 'dash').length, 2);
});

test('climbs a ladder to the top, stands there, and goes back down', () => {
  const h = at(200);
  play(h, 140, { moveY: -1 });
  play(h, 20);
  assert.equal(h.y, 48, 'standing on top of the ladder');
  assert.equal(h.state, Move.Ground);
  play(h, 90, { moveY: 1 });
  assert.equal(h.y, 128);
});

test('a gentle push on the stick still gets you off the top of a ladder', () => {
  for (const push of [0.51, 0.55, 0.7, 1]) {
    const h = at(200);
    play(h, 400, { moveY: -push });
    assert.equal(h.state, Move.Ground, `stuck with the stick at ${push}`);
    assert.equal(h.y, 48);
  }
});

test('switching one move off leaves the others on', () => {
  assert.deepEqual(at(40, 128, { can: { dash: false } }).can, { wall: true, dash: false, climb: true });
  assert.deepEqual(at(40).can, { wall: true, dash: true, climb: true });
});

test('rides a moving platform and jumps off it', () => {
  const lift = { x: 180, y: 118, w: 40, h: 8, ledge: true, dx: 0, dy: 0 };
  const h = at(200, 110);
  play(h, 20, {}, [lift]);
  assert.equal(h.ride, lift);
  for (let i = 0; i < 100; i++) {
    lift.dy = -0.5;
    lift.dx = 0.3;
    lift.y += lift.dy;
    lift.x += lift.dx;
    h.step(DT, {}, [lift]);
    assert.ok(Math.abs(h.y - lift.y) < 0.01, `step ${i}`);
  }
  assert.ok(Math.abs(h.x - 230) < 1);
  lift.dx = lift.dy = 0;
  h.step(DT, { jump: true, jumpHeld: true }, [lift]);
  play(h, 5, { jumpHeld: true }, [lift]);
  assert.ok(h.y < lift.y - 10);
});

test('getting hurt throws you back once, then you are safe for a moment', () => {
  const h = at(200);
  assert.ok(h.hurt(1));
  assert.ok(!h.hurt(1));
  play(h, 10, { moveX: -1 });
  assert.ok(h.x > 205);
  play(h, 80);
  assert.ok(h.hurt(-1));
  assert.ok(at(290, 120).spiked);
});

test('walks from above without catching on corners, no faster on a diagonal', () => {
  const w = new ArteryWalker4(room, { x: 180, y: 60 });
  play(w, 30, { moveX: 1, moveY: 1 });
  assert.ok(Math.hypot(w.vx, w.vy) < 86.5);
  play(w, 200, { moveX: -1, moveY: -0.2 });
  assert.equal(w.facing, 'left');
  assert.ok(!inSolid(room, w));
  assert.ok(w.touch.left);
});

test('sorts by feet, and keeps the order of two on the same line', () => {
  const list = [{ y: 5, n: 'a' }, { y: 1, n: 'b' }, { y: 5, n: 'c' }, { y: 0, n: 'd' }];
  assert.equal(byFeet(list).map((o) => o.n).join(''), 'dbac');
});

test('the camera looks ahead and stays level through a small jump', () => {
  const h = at(120), cam = new ArteryCameraLead().snap(h);
  const y = cam.y;
  for (let i = 0; i < 40; i++) {
    h.step(DT, { jump: i === 0, jumpHeld: i < 8 });
    cam.step(DT, h);
    assert.ok(Math.abs(cam.y - y) < 20);
  }
  for (let i = 0; i < 90; i++) cam.step(DT, h.step(DT, { moveX: -1 }));
  assert.ok(cam.x < h.x);
});

test('bodies overlap when they touch, with a little room for pickups', () => {
  const a = body({ x: 10, y: 30 }), b = body({ x: 22, y: 30 });
  assert.ok(!overlaps(a, b));
  assert.ok(overlaps(a, b, 3));
});
