// One description of space for feet, eyes, bullets, cameras and pathfinding.
// Load the file artery-level-pack writes and ask it everything. Metres, +Y up.
//
// Each solid says what it stops: `move`, `sight` and `shot`. Its height decides the rest, so a low
// table stops feet while eyes and a high throw go over it.

export const LEVEL_SCHEMA = 'artery.level.v2';
const BODY_HEIGHT = 1.8;
const EPS = 1e-7;
// The steepest climb the core allows (HeightField3D.max_grade_q), and the tallest kerb or ramp side
// a body steps onto. Every walking question uses both, however long the step is.
const MAX_GRADE = 0.85;
const STEP_UP = 0.2;
// A body that slides along walls can cross a ramp's side this far from the line it was planned on.
const SIDE_ROOM = 0.14;
// The eight ways out of a grid square, and the bit each has in a node's `ways`
const WAYS = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]].map(([dc, dr]) => ({ dc, dr, far: Math.hypot(dc, dr) }));

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// Two yaw conventions meet in this SDK. The field kit (artery-fps.js, and Three.js cameras) faces -Z
// at yaw zero. ArteryFpsLoop, the genre loops and the core face +X. Both turn right as yaw grows and
// look up as pitch grows. Convert once, where a pose crosses from one to the other.
export const loopToFieldYaw = (yaw) => wrap(yaw + Math.PI / 2);
export const fieldToLoopYaw = (yaw) => wrap(yaw - Math.PI / 2);
export const fieldForward = (yaw, pitch = 0) => ({ x: Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: -Math.cos(yaw) * Math.cos(pitch) });
export const loopForward = (yaw, pitch = 0) => ({ x: Math.cos(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: Math.sin(yaw) * Math.cos(pitch) });

// Each shape is a list of planes [nx, ny, nz, d] with the solid on the side where n·p <= d.
const boxPlanes = (s) => [
  [-1, 0, 0, -s.minX], [1, 0, 0, s.maxX],
  [0, -1, 0, -s.floor], [0, 1, 0, s.top],
  [0, 0, -1, -s.minZ], [0, 0, 1, s.maxZ],
];
function rampPlanes(r) {
  const planes = [[0, 1, 0, r.yTop], [0, 0, -1, -r.zMin], [0, 0, 1, r.zMax]];
  const slope = (run, nx, edge) => {
    if (run <= 0) return [nx, 0, 0, nx * edge];
    const k = r.yTop / run, len = Math.hypot(k, 1);
    return [(nx * k) / len, 1 / len, 0, (nx * k * edge) / len];
  };
  return [...planes, slope(r.x1 - r.x0, -1, r.x0), slope(r.x3 - r.x2, 1, r.x3)];
}
const GROUND = [[0, 1, 0, 0]];

export class ArterySpace {
  constructor(level) {
    if (level?.schema !== LEVEL_SCHEMA) {
      throw new Error(`Expected ${LEVEL_SCHEMA}, got ${level?.schema}. Compile the level again with artery-level-pack.`);
    }
    this.id = level.id;
    this.grid = level.grid;
    this.cells = level.cells;
    [this.minX, this.minZ, this.maxX, this.maxZ] = level.manifest.boundsXZ;
    this.ramps = (level.manifest.ramps || []).filter((r) => r.yTop > 0).map((r) => ({
      ...r, planes: rampPlanes(r), xEdges: [r.x0, r.x1, r.x2, r.x3], zEdges: [r.zMin, r.zMax],
      // Slopes too steep to climb. An end with no length is a ledge, not a slope.
      steep: [[r.x0, r.x1], [r.x2, r.x3]].filter(([from, to]) => to > from && r.yTop > (to - from) * MAX_GRADE),
    }));
    this.solids = level.solids.map((s) => ({ ...s, on: true, planes: boxPlanes(s) }));
    this._byId = new Map(this.solids.map((s) => [s.id, s]));
    this._nav = new Map();
    this._plane = null;
  }

  // Open a door or break a crate. Every query sees the change.
  setSolid(id, on) {
    const s = this._byId.get(id);
    if (!s) throw new Error(`No solid called ${id} in ${this.id}`);
    if (s.on !== Boolean(on)) {
      s.on = Boolean(on);
      for (const g of this._nav.values()) this._refresh(g, s);
    }
  }

  // Ground height, the same as nav_sample_height_q in the core.
  floorAt(x, z) {
    let best = 0;
    for (const r of this.ramps) {
      if (z < r.zMin || z > r.zMax || x < r.x0 || x > r.x3) continue;
      const h = x < r.x1 ? r.yTop * (x - r.x0) / (r.x1 - r.x0) : x <= r.x2 ? r.yTop : r.yTop * (r.x3 - x) / (r.x3 - r.x2);
      if (h > best) best = h;
    }
    return best;
  }

  // Can feet get from a to b without climbing something too steep or too tall? Heights only change
  // where a line crosses the edge of a ramp, so it looks there and nowhere else.
  _climbs(ax, az, bx, bz, room = 0) {
    const dx = bx - ax, dz = bz - az;
    let marks = null, steep = false;
    for (const r of this.ramps) {
      if (Math.max(ax, bx) < r.x0 - room || Math.min(ax, bx) > r.x3 + room || Math.max(az, bz) < r.zMin || Math.min(az, bz) > r.zMax) continue;
      if (r.steep.length) steep = true;
      for (const [edges, from, run] of [[r.xEdges, ax, dx], [r.zEdges, az, dz]]) {
        if (!run) continue;
        for (const edge of edges) {
          const t = (edge - from) / run;
          if (t >= 0 && t <= 1) (marks ??= [0, 1]).push(t);
        }
      }
    }
    if (!marks && !steep) return true;
    const at = (marks || [0, 1]).sort((m, n) => m - n);
    const near = Math.min(1e-5 / (Math.hypot(dx, dz) || 1), 0.25);
    const floor = (t, side = 0) => this.floorAt((t === 1 ? bx : ax + dx * t) + side, t === 1 ? bz : az + dz * t);
    for (let i = 0; i < at.length; i++) {
      const t = at[i], before = Math.max(0, t - near), after = Math.min(1, t + near);
      for (let side = 0; side < (room && dz ? 3 : 1); side++) {
        const off = side === 0 ? 0 : side === 1 ? room : -room, y = floor(t, off);
        if (y - floor(before, off) > STEP_UP + EPS || floor(after, off) - y > STEP_UP + EPS) return false;
      }
      if (!steep || i + 1 === at.length || at[i + 1] - t < near * 4) continue;
      // Between two marks the ground is straight, or bends upward where two ramps meet
      const end = at[i + 1] - near, back = Math.max(after, end - Math.max(near * 2, (at[i + 1] - t) * 0.01));
      if (end > back && floor(end) - floor(back) > Math.abs(dx) * (end - back) * MAX_GRADE + EPS) return false;
    }
    return true;
  }

  // How far a standing body overlaps the worst wall. Zero means it fits. A body is round, like in the
  // core, so it can stand closer to a corner than to a face. `square` keeps full distance from both,
  // which path nodes use so the walk between two of them never clips a corner.
  _depth(x, z, radius, square = false) {
    let worst = Math.max(0, this.minX + radius - x, x + radius - this.maxX, this.minZ + radius - z, z + radius - this.maxZ);
    if (worst < EPS) worst = 0;
    const feet = this.floorAt(x, z);
    for (const s of this.solids) {
      if (!s.on || !s.move || s.top <= feet + EPS || s.floor >= feet + BODY_HEIGHT) continue;
      const dx = Math.max(s.minX - x, x - s.maxX), dz = Math.max(s.minZ - z, z - s.maxZ);
      const d = radius - (dx > 0 && dz > 0 && !square ? Math.hypot(dx, dz) : Math.max(dx, dz));
      if (d > worst + EPS) worst = d;
    }
    return worst;
  }

  blocked(x, z, radius = 0.27) {
    return this._depth(x, z, radius) > 0;
  }

  // Walk a body, sliding along walls. A body that starts inside something can always walk out.
  move(body, dx, dz, radius = 0.27) {
    const length = Math.hypot(dx, dz);
    const steps = Math.max(1, Math.ceil(length / Math.max(0.05, radius * 0.5)));
    const { x, z } = body;
    for (let i = 0; i < steps; i++) {
      this._slide(body, dx / steps, 0, radius);
      this._slide(body, 0, dz / steps, radius);
    }
    return Math.hypot(body.x - x, body.z - z);
  }

  _slide(body, dx, dz, radius) {
    const x = body.x + dx, z = body.z + dz;
    if ((!dx && !dz) || !this._climbs(body.x, body.z, x, z)) return;
    const depth = this._depth(x, z, radius);
    if (depth === 0 || depth < this._depth(body.x, body.z, radius)) {
      body.x = x;
      body.z = z;
    }
  }

  // Where a segment enters a convex shape grown by radius, from 0 to 1. Infinity when it misses.
  _enter(planes, a, b, radius) {
    let enter = 0, exit = 1, face = null;
    for (const p of planes) {
      const from = p[0] * a.x + p[1] * a.y + p[2] * a.z - p[3] - radius;
      const to = p[0] * b.x + p[1] * b.y + p[2] * b.z - p[3] - radius;
      if (from >= -EPS && to >= -EPS) return Infinity;
      if (from <= 0 && to <= 0) continue;
      const t = from / (from - to);
      if (from > to) {
        if (t > enter) { enter = t; face = p; }
      } else if (t < exit) exit = t;
    }
    if (enter > exit) return Infinity;
    this._plane = face;
    return enter;
  }

  // The first thing a moving point or ball touches between two positions, or null.
  // `t` runs from 0 to 1. The normal is null when it starts inside the thing it hit.
  sweep(from, to, { radius = 0, rule = 'shot' } = {}) {
    let t = Infinity, solid = null, plane = null;
    const test = (planes, owner) => {
      const at = this._enter(planes, from, to, radius);
      if (at < t) { t = at; solid = owner; plane = this._plane; }
    };
    test(GROUND, null);
    for (const r of this.ramps) test(r.planes, null);
    for (const s of this.solids) if (s.on && s[rule]) test(s.planes, s);
    if (t > 1) return null;
    return {
      t, id: solid?.id ?? 'ground', material: solid?.material ?? 'ground',
      x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t, z: from.z + (to.z - from.z) * t,
      normal: plane && { x: plane[0], y: plane[1], z: plane[2] },
    };
  }

  // Can one point see another? Give both a height. Something you touch at the far end is still seen.
  sight(a, b) {
    const near = 1 - 1e-4;
    for (const r of this.ramps) if (this._enter(r.planes, a, b, 0) < near) return false;
    for (const s of this.solids) if (s.on && s.sight && this._enter(s.planes, a, b, 0) < near) return false;
    return true;
  }

  // Where a chase camera should sit so nothing comes between it and its subject.
  camera(subject, wanted, radius = 0.15) {
    const hit = this.sweep(subject, wanted, { radius, rule: 'sight' });
    return hit ? { x: hit.x, y: hit.y, z: hit.z } : { x: wanted.x, y: wanted.y, z: wanted.z };
  }

  // Can a body walk straight there?
  clearWalk(a, b, radius = 0.27) {
    if (!this._climbs(a.x, a.z, b.x, b.z, SIDE_ROOM)) return false;
    let low = 0, high = 0;
    if (this.ramps.length) {
      const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.2));
      low = Infinity;
      for (let i = 0; i <= steps; i++) {
        const y = this.floorAt(a.x + (b.x - a.x) * i / steps, a.z + (b.z - a.z) * i / steps);
        low = Math.min(low, y);
        high = Math.max(high, y);
      }
    }
    for (const s of this.solids) {
      if (!s.on || !s.move || s.top <= low + EPS || s.floor >= high + BODY_HEIGHT) continue;
      let enter = 0, exit = 1;
      for (const [from, to, lo, hi] of [[a.x, b.x, s.minX, s.maxX], [a.z, b.z, s.minZ, s.maxZ]]) {
        const min = lo - radius + EPS, max = hi + radius - EPS, d = to - from;
        if (Math.abs(d) < EPS) {
          if (from <= min || from >= max) exit = -1;
          continue;
        }
        const t0 = (min - from) / d, t1 = (max - from) / d;
        enter = Math.max(enter, Math.min(t0, t1));
        exit = Math.min(exit, Math.max(t0, t1));
      }
      if (enter >= exit) continue;
      // Inside the grown box. That's a hit unless it only crosses the space around a rounded corner.
      const inX = (t) => a.x + (b.x - a.x) * t, inZ = (t) => a.z + (b.z - a.z) * t;
      const x0 = inX(enter), z0 = inZ(enter), x1 = inX(exit), z1 = inZ(exit);
      const beside = (x0 < s.minX && x1 < s.minX) || (x0 > s.maxX && x1 > s.maxX);
      const past = (z0 < s.minZ && z1 < s.minZ) || (z0 > s.maxZ && z1 > s.maxZ);
      if (!beside || !past) return false;
      const cx = x0 < s.minX ? s.minX : s.maxX, cz = z0 < s.minZ ? s.minZ : s.maxZ;
      const dx = x1 - x0, dz = z1 - z0, t = Math.max(0, Math.min(1, ((cx - x0) * dx + (cz - z0) * dz) / (dx * dx + dz * dz || 1)));
      if (Math.hypot(x0 + dx * t - cx, z0 + dz * t - cz) < radius - EPS) return false;
    }
    return true;
  }

  // Nodes a body of this radius can stand on, and which of them connect. Built once for each size of
  // body, then only touched where a solid changes. Nodes sit no further apart than the body is wide,
  // so a thin wall can't hide between two.
  _graph(radius, size) {
    const key = `${radius}:${size}`;
    const known = this._nav.get(key);
    if (known) return known;
    const cols = Math.ceil((this.maxX - this.minX) / size - EPS), rows = Math.ceil((this.maxZ - this.minZ) / size - EPS);
    const n = cols * rows;
    const g = {
      radius, size, cols, rows, open: new Uint8Array(n).fill(1), ways: new Uint8Array(n).fill(255), area: new Int32Array(n), drops: null,
      cost: new Float32Array(n), from: new Int32Array(n), stamp: new Uint32Array(n), run: 0, heap: [],
      x: (i) => this.minX + (i % cols + 0.5) * size,
      z: (i) => this.minZ + (Math.floor(i / cols) + 0.5) * size,
    };
    const { minX, minZ, maxX, maxZ } = this;
    for (const s of this.solids) {
      if (!s.on || !s.move) continue;
      this._nodesIn(g, s.minX, s.minZ, s.maxX, s.maxZ, radius, (i) => {
        if (!g.open[i]) return;
        const x = g.x(i), z = g.z(i), feet = this.floorAt(x, z);
        if (s.top <= feet + EPS || s.floor >= feet + BODY_HEIGHT) return;
        if (Math.max(s.minX - x, x - s.maxX, s.minZ - z, z - s.maxZ) < radius - EPS) g.open[i] = 0;
      });
    }
    // And the rim, where a body would lean out of the level
    const rim = (i) => { if (g.open[i] && this._depth(g.x(i), g.z(i), radius, true) > 0) g.open[i] = 0; };
    for (const box of [[minX, minZ, maxX, minZ], [minX, maxZ, maxX, maxZ], [minX, minZ, minX, maxZ], [maxX, minZ, maxX, maxZ]]) this._nodesIn(g, ...box, radius, rim);
    // Away from the edge of a ramp there's nothing to trip on
    const step = (i) => {
      let ways = 0;
      for (let w = 0; w < 8; w++) {
        const { dc, dr } = WAYS[w];
        if (this._climbs(g.x(i), g.z(i), g.x(i) + dc * size, g.z(i) + dr * size, SIDE_ROOM)) ways |= 1 << w;
      }
      g.ways[i] = ways;
    };
    const reach = size + SIDE_ROOM;
    for (const r of this.ramps) {
      for (const x of new Set(r.xEdges)) this._nodesIn(g, x, r.zMin, x, r.zMax, reach, step);
      for (const z of r.zEdges) this._nodesIn(g, r.x0, z, r.x3, z, reach, step);
      for (const [from, to] of r.steep) this._nodesIn(g, from, r.zMin, to, r.zMax, reach, step);
    }
    this._nav.set(key, g);
    return g;
  }

  _nodesIn(g, minX, minZ, maxX, maxZ, grow, visit) {
    const col = (x) => (x - this.minX) / g.size - 0.5, row = (z) => (z - this.minZ) / g.size - 0.5;
    const c0 = Math.max(0, Math.ceil(col(minX - grow))), c1 = Math.min(g.cols - 1, Math.floor(col(maxX + grow)));
    const r0 = Math.max(0, Math.ceil(row(minZ - grow))), r1 = Math.min(g.rows - 1, Math.floor(row(maxZ + grow)));
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) visit(r * g.cols + c);
  }

  // One solid came or went
  _refresh(g, s) {
    if (!s.move) return;
    this._nodesIn(g, s.minX, s.minZ, s.maxX, s.maxZ, g.radius, (i) => { g.open[i] = this._depth(g.x(i), g.z(i), g.radius, true) === 0 ? 1 : 0; });
    g.drops = null;
  }

  // Number the areas you can walk around in freely, and note the ledges that lead from one down to
  // another. Then a target nobody can reach is known without a search.
  _areas(g) {
    if (g.drops) return;
    g.area.fill(0);
    g.drops = [new Set()];
    const { cols, rows, open, ways } = g, n = open.length, queue = g.from, ledges = [];
    for (let i = 0, area = 0; i < n; i++) {
      if (!g.open[i] || g.area[i]) continue;
      g.area[i] = ++area;
      g.drops.push(new Set());
      let head = 0, tail = 0;
      queue[tail++] = i;
      while (head < tail) {
        const at = queue[head++], c = at % cols, r = (at - c) / cols;
        // The same rules as _around, written out because every node of the level comes through here
        for (let w = 0; w < 8; w++) {
          const { dc, dr } = WAYS[w], nc = c + dc, nr = r + dr;
          if (!(ways[at] & (1 << w)) || nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue;
          const to = nr * cols + nc;
          if (!open[to] || g.area[to] === area || (dc && dr && !(open[r * cols + nc] && open[nr * cols + c]))) continue;
          if (!(ways[to] & (1 << (7 - w)))) ledges.push(at, to);
          else if (!g.area[to]) { g.area[to] = area; queue[tail++] = to; }
        }
      }
    }
    for (let i = 0; i < ledges.length; i += 2) if (g.area[ledges[i]] !== g.area[ledges[i + 1]]) g.drops[g.area[ledges[i]]].add(g.area[ledges[i + 1]]);
    // Follow every drop to the bottom, so one look answers it
    for (let a = 1; a < g.drops.length; a++) for (const down of g.drops[a]) for (const next of g.drops[down]) if (next !== a) g.drops[a].add(next);
  }

  _around(g, at, visit) {
    const { cols, rows, open } = g, c = at % cols, r = (at - c) / cols, ways = g.ways[at];
    for (let w = 0; w < 8; w++) {
      const { dc, dr, far } = WAYS[w], nc = c + dc, nr = r + dr;
      if (!(ways & (1 << w)) || nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue;
      const to = nr * cols + nc;
      // No cutting a corner between two blocked squares
      if (!open[to] || (dc && dr && !(open[r * cols + nc] && open[nr * cols + c]))) continue;
      visit(to, far * g.size, w);
    }
  }

  // The open node nearest a point that passes `fits`, no more than 1.5 m away
  _nearest(g, p, fits) {
    const c = Math.floor((p.x - this.minX) / g.size), r = Math.floor((p.z - this.minZ) / g.size);
    let best = -1, bestD = Infinity;
    for (let ring = 0; ring <= Math.ceil(1.5 / g.size) && (best < 0 || (ring - 0.5) * g.size < bestD); ring++) {
      for (let dr = -ring; dr <= ring; dr++) for (let dc = -ring; dc <= ring; dc += Math.abs(dr) === ring || !ring ? 1 : 2 * ring) {
        const nc = c + dc, nr = r + dr, i = nr * g.cols + nc;
        if (nc < 0 || nr < 0 || nc >= g.cols || nr >= g.rows || !g.open[i]) continue;
        const d = Math.hypot(g.x(i) - p.x, g.z(i) - p.z);
        if (d < bestD && fits({ x: g.x(i), z: g.z(i) }, i)) { bestD = d; best = i; }
      }
    }
    return best;
  }

  _sizes(radius) {
    const size = Math.min(0.5, Math.max(0.1, radius * 2)), span = Math.max(this.maxX - this.minX, this.maxZ - this.minZ);
    return [size, size / 2, size / 4].filter((s) => span / s < 1200);
  }

  // The first path for a size of body builds its grids. Do that while the level loads instead.
  prepare(radius = 0.27) {
    for (const size of this._sizes(radius)) this._areas(this._graph(radius, size));
  }

  // Corners to walk through, ending at the target or the nearest place the body fits. Null when
  // there's no way there. `avoid` lists circles {x, z, r} worth going around if possible.
  findPath(from, to, radius = 0.27, avoid = []) {
    if (this.clearWalk(from, to, radius) && !this.blocked(to.x, to.z, radius) && !avoid.length) return [{ x: to.x, z: to.z }];
    // First all the way to the target. If the body doesn't fit there, as close as it can get on the
    // target's side of the wall.
    for (const near of this.blocked(to.x, to.z, radius) ? [0] : [radius, 0]) {
      // Start coarse. A doorway barely wider than the body needs the finer grids.
      for (const size of this._sizes(radius)) {
        const path = this._search(this._graph(radius, size), from, to, radius, avoid, near);
        if (path) return path;
      }
    }
    return null;
  }

  _search(g, from, to, radius, avoid, near) {
    let start = this._nearest(g, from, (p) => this.clearWalk(from, p, radius));
    // Pushed into a wall, or beside one. Any way out will do.
    if (start < 0) start = this._nearest(g, from, (p) => this.clearWalk(from, p, 0));
    if (start < 0) start = this._nearest(g, from, () => true);
    if (start < 0) return null;
    this._areas(g);
    const home = g.area[start], drops = g.drops[home];
    const inside = this.blocked(to.x, to.z, 0);
    const goal = this._nearest(g, to, (p, i) => (g.area[i] === home || drops.has(g.area[i])) && (inside || this.clearWalk(p, to, near)));
    if (goal < 0) return null;
    const run = ++g.run, { cost, stamp, heap } = g;
    const gx = g.x(goal), gz = g.z(goal);
    const guess = (i) => {
      const dx = Math.abs(g.x(i) - gx), dz = Math.abs(g.z(i) - gz);
      return Math.max(dx, dz) + (Math.SQRT2 - 1) * Math.min(dx, dz);
    };
    heap.length = 0;
    const push = (f, i) => {
      let at = heap.push([f, i]) - 1;
      while (at) {
        const up = (at - 1) >> 1;
        if (heap[up][0] <= heap[at][0]) break;
        [heap[up], heap[at]] = [heap[at], heap[up]];
        at = up;
      }
    };
    const pop = () => {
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
    };
    cost[start] = 0;
    stamp[start] = run;
    g.from[start] = -1;
    push(guess(start), start);
    while (heap.length) {
      const [f, at] = pop();
      if (at === goal) break;
      if (f > cost[at] + guess(at) + 1e-3) continue;
      this._around(g, at, (next, length) => {
        let c = cost[at] + length;
        for (const a of avoid) if (Math.hypot(g.x(next) - a.x, g.z(next) - a.z) < a.r) c += 6 * length;
        if (stamp[next] === run && c >= cost[next] - 1e-6) return;
        cost[next] = c;
        stamp[next] = run;
        g.from[next] = at;
        push(c + guess(next), next);
      });
    }
    if (stamp[goal] !== run) return null;
    const nodes = [];
    for (let i = goal; i >= 0; i = g.from[i]) nodes.push({ x: g.x(i), z: g.z(i) });
    nodes.reverse();
    if (this.clearWalk(nodes[nodes.length - 1], to, radius) && !this.blocked(to.x, to.z, radius)) nodes.push({ x: to.x, z: to.z });
    // Pull the string tight, so nobody zigzags from node to node
    // Inside a circle to avoid, the way out is fine and the way deeper isn't.
    const deeper = (a, b) => avoid.some((o) => {
      const dx = b.x - a.x, dz = b.z - a.z, len = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((o.x - a.x) * dx + (o.z - a.z) * dz) / len));
      return Math.hypot(a.x + dx * t - o.x, a.z + dz * t - o.z) < Math.min(o.r, Math.hypot(a.x - o.x, a.z - o.z)) - EPS;
    });
    // The grid square nearest the actor can be behind it. Skip it when the next one is open.
    if (nodes.length > 1 && this.clearWalk(from, nodes[1], radius)) nodes.shift();
    const path = [];
    let at = { x: from.x, z: from.z };
    for (let i = 0; i < nodes.length;) {
      const open = (j) => j < nodes.length && this.clearWalk(at, nodes[j], radius) && !deeper(at, nodes[j]);
      // The end if it's in reach, or stride ahead for as long as the way stays open
      let far = i, stride = 1;
      if (open(nodes.length - 1)) far = nodes.length - 1;
      else {
        for (; open(far + stride); stride *= 2) far += stride;
        for (; stride >= 1; stride /= 2) if (open(far + stride)) far += stride;
      }
      at = nodes[far];
      path.push(at);
      i = far + 1;
    }
    return path;
  }

  // The callbacks artery-fps.js asks for, all reading this level. `player` returns the walking player.
  fieldKit({ player, radius = 0.27, eyeHeight = 1.4 }) {
    this.prepare(radius);
    const chasers = new WeakMap();
    return {
      floor: (z) => this.floorAt(player().x, z),
      solid: (_g, x, z, r = radius) => this.blocked(x, z, r),
      move: (_g, body, dx, dz) => { this.move(body, dx, dz, radius); },
      sight: (_g, eye, actor) => this.sight(eye, { x: actor.x, y: this.floorAt(actor.x, actor.z) + eyeHeight, z: actor.z }),
      seek: (_g, actor, eye, dt) => {
        if (!chasers.has(actor)) chasers.set(actor, new ArteryPursuer(this, { radius }));
        return chasers.get(actor).step(actor, eye, dt);
      },
    };
  }
}

export const Pursuit = Object.freeze({ ARRIVED: 'arrived', DIRECT: 'direct', ROUTE: 'route', DETOUR: 'detour', BLOCKED: 'blocked' });

// Walks one actor to a target. Straight when it can, around corners when it can't. When it stops
// getting anywhere it treats the spot ahead as taken and finds another way. After three tries in a
// row it says BLOCKED, so the game can have the actor do something else.
export class ArteryPursuer {
  constructor(space, { radius = 0.27, speed = 2.4, reach = 0.1, repath = 0.4, stall = 0.6 } = {}) {
    Object.assign(this, { space, radius, speed, reach, repath, stall });
    this.reset();
  }

  reset() {
    this.state = Pursuit.ARRIVED;
    this.path = [];
    this._wait = 0;
    this._goal = null;
    this._avoid = [];
    this._anchor = null;
    this._clock = 0;
    this._stalls = 0; // how wide the next detour goes
    this._stuck = 0; // tries in a row that got nowhere
  }

  step(actor, target, dt, speed = this.speed) {
    const { space, radius } = this;
    const gap = Math.hypot(target.x - actor.x, target.z - actor.z);
    if (gap <= this.reach) {
      this.reset();
      return this.state;
    }
    this._watch(actor, dt, speed);
    this._wait -= dt;
    this._avoid = this._avoid.filter((a) => (a.left -= dt) > 0);

    if (!this._avoid.length && space.clearWalk(actor, target, radius)) {
      this.state = Pursuit.DIRECT;
      this.path.length = 0;
      this._goal = null;
      this._walk(actor, target, speed * dt);
      return this.state;
    }
    const moved = !this._goal || Math.hypot(target.x - this._goal.x, target.z - this._goal.z) > 0.5;
    if (this._wait <= 0 && (moved || !this.path.length)) {
      this.path = space.findPath(actor, target, radius, this._avoid) || [];
      this._goal = { x: target.x, z: target.z };
      this._wait = this.repath;
    }
    let left = speed * dt;
    while (left > EPS && this.path.length) {
      const went = this._walk(actor, this.path[0], left);
      if (Math.hypot(this.path[0].x - actor.x, this.path[0].z - actor.z) > 0.02) break;
      left -= went;
      this.path.shift();
    }
    this.state = this._stuck >= 3 || !this.path.length ? Pursuit.BLOCKED : this._avoid.length ? Pursuit.DETOUR : Pursuit.ROUTE;
    return this.state;
  }

  _walk(actor, to, length) {
    const dx = to.x - actor.x, dz = to.z - actor.z, d = Math.hypot(dx, dz);
    if (d < EPS) return 0;
    const k = Math.min(1, length / d);
    this._heading = { x: dx / d, z: dz / d };
    return this.space.move(actor, dx * k, dz * k, this.radius);
  }

  // Compare where the actor is with where it was, so being shoved back counts as stuck too.
  _watch(actor, dt, speed) {
    this._anchor ??= { x: actor.x, z: actor.z };
    this._clock += dt;
    if (this._clock < this.stall) return;
    const went = Math.hypot(actor.x - this._anchor.x, actor.z - this._anchor.z);
    if (went < speed * this._clock * 0.2) {
      this._stalls++;
      this._stuck++;
      const ahead = this._heading || { x: 0, z: 0 };
      const reach = this.radius + 0.2, tries = Math.min(4, this._stalls);
      this._avoid.push({ x: actor.x + ahead.x * reach, z: actor.z + ahead.z * reach, r: this.radius + 0.35 * tries, left: 2.5 + tries * 0.5 });
      this.path = [];
      this._goal = null;
      this._wait = 0;
    } else {
      this._stuck = 0;
      if (!this._avoid.length) this._stalls = 0;
    }
    this._anchor = { x: actor.x, z: actor.z };
    this._clock = 0;
  }
}
