// The search behind artery-space.js. Games ask ArterySpace, not this file.

// The eight ways out of a grid square, and the bit each has in a node's `ways`
export const WAYS = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]].map(([dc, dr]) => ({ dc, dr, far: Math.hypot(dc, dr) }));

// The shortest way first, kept as a binary heap of [length, node]
export function push(heap, f, i) {
  let at = heap.push([f, i]) - 1;
  while (at) {
    const up = (at - 1) >> 1;
    if (heap[up][0] <= heap[at][0]) break;
    [heap[up], heap[at]] = [heap[at], heap[up]];
    at = up;
  }
}
export function pop(heap) {
  const top = heap[0], last = heap.pop();
  if (heap.length) {
    heap[0] = last;
    for (let at = 0; ;) {
      let next = at * 2 + 1;
      if (next + 1 < heap.length && heap[next + 1][0] < heap[next][0]) next++;
      if (next >= heap.length || heap[at][0] <= heap[next][0]) break;
      [heap[next], heap[at]] = [heap[at], heap[next]];
      at = next;
    }
  }
  return top;
}

// Doorways too narrow to hold a node of a coarse grid. The finest grid spreads out from every coarse
// node at once, and where two parts of the level meet there's a door. Gives back, for each node beside
// one, where it leads: { to, length, x, z }, with a point in the doorway.
export function findDoors(coarse, fine) {
  const doors = new Map(), step = Math.round(coarse.size / fine.size);
  if (step < 2) return doors;
  // Which coarse area does each fine one hold? More than one means there's a door to find.
  const seeds = [], holds = new Map(), torn = new Set();
  for (let i = 0; i < coarse.open.length; i++) {
    if (!coarse.open[i]) continue;
    const c = (i % coarse.cols) * step + (step >> 1), r = Math.floor(i / coarse.cols) * step + (step >> 1);
    for (const [dc, dr] of [[0, 0], [-1, 0], [0, -1], [-1, -1]]) {
      const at = (r + dr) * fine.cols + c + dc;
      if (c + dc >= fine.cols || !fine.open[at]) continue;
      const room = fine.area[at];
      if (!holds.has(room)) holds.set(room, coarse.area[i]);
      else if (holds.get(room) !== coarse.area[i]) torn.add(room);
      seeds.push([at, i]);
      break;
    }
  }
  if (!torn.size) return doors;
  const n = fine.open.length, owner = new Int32Array(n).fill(-1), far = new Float32Array(n), queue = new Int32Array(n), best = new Map();
  let head = 0, tail = 0;
  for (const [at, i] of seeds) if (torn.has(fine.area[at]) && owner[at] < 0) { owner[at] = i; queue[tail++] = at; }
  while (head < tail) {
    const at = queue[head++], c = at % fine.cols, r = (at - c) / fine.cols;
    for (let w = 0; w < 8; w++) {
      const { dc, dr, far: length } = WAYS[w], nc = c + dc, nr = r + dr;
      if (nc < 0 || nr < 0 || nc >= fine.cols || nr >= fine.rows) continue;
      const to = nr * fine.cols + nc;
      if (!fine.open[to] || !(fine.ways[at] & (1 << w)) || !(fine.ways[to] & (1 << (7 - w)))) continue;
      if (dc && dr && !(fine.open[r * fine.cols + nc] && fine.open[nr * fine.cols + c])) continue;
      const walk = far[at] + length * fine.size;
      if (owner[to] < 0) { owner[to] = owner[at]; far[to] = walk; queue[tail++] = to; continue; }
      const a = owner[at], b = owner[to];
      if (coarse.area[a] === coarse.area[b]) continue;
      const key = a < b ? `${a}:${b}` : `${b}:${a}`, whole = walk + far[to] + coarse.size * 0.25;
      if (!(best.get(key)?.length <= whole)) best.set(key, { a, b, length: whole, x: fine.x(to), z: fine.z(to) });
    }
  }
  for (const { a, b, length, x, z } of best.values()) for (const [from, to] of [[a, b], [b, a]]) {
    if (!doors.has(from)) doors.set(from, []);
    doors.get(from).push({ to, length, x, z });
  }
  return doors;
}
