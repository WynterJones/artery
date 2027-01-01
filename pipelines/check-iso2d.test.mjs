import assert from 'node:assert/strict';
import test from 'node:test';
import { ArteryIso2D } from '../sdk/artery-iso2d.js';

const iso = new ArteryIso2D({ tileW: 40, tileH: 20, x: 320, y: 60 });
const near = (a, b, why) => assert.ok(Math.abs(a - b) < 1e-9, `${why ?? ''} ${a} is not ${b}`);

test('a tile goes to the picture and back', () => {
  assert.deepEqual(iso.at(0, 0), { x: 320, y: 60 });
  assert.deepEqual(iso.at(1, 0), { x: 340, y: 70 });
  assert.deepEqual(iso.at(0, 1), { x: 300, y: 70 });
  assert.deepEqual(iso.at(1, 1, 12), { x: 320, y: 68 });
  for (const [x, y] of [[0.5, 0.5], [3.25, 7.75], [-2, 4]]) {
    const p = iso.at(x, y), s = iso.spot(p.x, p.y);
    near(s.x, x);
    near(s.y, y);
  }
});

test('a click anywhere inside a tile finds that tile', () => {
  const mid = iso.at(3.5, 2.5);
  for (const [dx, dy] of [[0, 0], [18, 0], [-18, 0], [0, 9], [0, -9], [9, 4]]) assert.deepEqual(iso.cell(mid.x + dx, mid.y + dy), { x: 3, y: 2 });
  assert.deepEqual(iso.cell(mid.x + 12, mid.y + 6), { x: 4, y: 2 });
  assert.deepEqual(iso.cell(320, 50), { x: -1, y: -1 });
});

test('a lamp reaches the same number of tiles whichever way it looks', () => {
  const from = iso.at(4, 4), tiles = 3;
  for (const turn of [0, 0.4, Math.PI / 4, 1.2, 2, 3, 4.4]) {
    const dx = Math.cos(turn), dy = Math.sin(turn), to = iso.at(4 + dx * tiles, 4 + dy * tiles);
    near(Math.hypot(to.x - from.x, (to.y - from.y) / iso.tilt), iso.reach(tiles), 'reach');
    const a = iso.angle(dx, dy), b = Math.atan2((to.y - from.y) / iso.tilt, to.x - from.x);
    near(Math.cos(a - b), 1, 'angle');
  }
});

test('walls side by side share one edge, and a tree blocks less than a wall', () => {
  const grid = ['....', '.##.', '....'], high = (x, y) => (grid[y][x] === '#' ? 1 : 0);
  const walls = iso.walls(4, 3, high);
  assert.ok(walls instanceof Float32Array);
  assert.equal(walls.length / 4, 4);
  const top = iso.at(1, 1), end = iso.at(3, 1);
  assert.deepEqual([...walls.slice(0, 4)], [top.x, top.y, end.x, end.y]);
  const tree = iso.walls(1, 1, () => 0.4), mid = iso.at(0.5, 0.5);
  assert.equal(tree.length / 4, 4);
  for (let i = 0; i < tree.length; i += 2) assert.ok(Math.abs(tree[i] - mid.x) <= 8.001 && Math.abs(tree[i + 1] - mid.y) <= 4.001);
  assert.equal(iso.walls(3, 3, () => 0).length, 0);
  // A wall at the edge of the map is closed on its outside too
  assert.equal(iso.walls(1, 1, () => 1).length / 4, 4);
});

test('a person between two tiles blocks light where they stand', () => {
  const walls = iso.post(3.25, 2.5, 0.4, [1, 2, 3, 4]), at = [];
  assert.equal(walls.length, 4 + 16);
  for (let i = 4; i < walls.length; i += 4) at.push(iso.spot(walls[i], walls[i + 1]));
  near(at.reduce((n, p) => n + p.x, 0) / 4, 3.25);
  near(at.reduce((n, p) => n + p.y, 0) / 4, 2.5);
  near(Math.max(...at.map((p) => p.x)) - Math.min(...at.map((p) => p.x)), 0.4);
});

test('things are drawn far to near', () => {
  const things = [{ x: 3, y: 3 }, { x: 0, y: 1 }, { x: 2, y: 0 }].sort(iso.order);
  assert.deepEqual(things.map((t) => t.x + t.y), [1, 2, 6]);
});

test('a tile with no size is refused', () => {
  assert.throws(() => new ArteryIso2D({ tileW: 0 }), /width and a height/);
});
