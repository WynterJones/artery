// One description of space for feet, eyes, bullets, cameras and pathfinding.
// Load the file artery-level-pack writes and ask it everything. Metres, +Y up.
//
// Each solid says what it stops: `move`, `sight` and `shot`. Its height decides the rest, so a low
// table stops feet while eyes and a high throw go over it.

import { WAYS, findDoors, pop, push } from './artery-routes.js?v=fc40967c04';

export const LEVEL_SCHEMA = 'artery.level.v3';
const BODY_HEIGHT = 1.8;
const EPS = 1e-7;
// The steepest climb the core allows (HeightField3D.max_grade_q), and the tallest kerb or ramp side
// a body steps onto. Every walking question uses both, however long the step is.
const MAX_GRADE = 0.85;
const STEP_UP = 0.2;
// A body that slides along walls can cross a ramp's side this far from the line it was planned on.
const SIDE_ROOM = 0.14;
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
// A ramp climbs along one axis: `climb` holds the four marks where it starts, levels out, starts down
// and ends, and `across` its two sides. It's solid all the way down.
const oldRamp = ({ id, x0 = 0, x1 = 0, x2 = 0, x3 = 0, zMin = 0, zMax = 0, yTop }) => ({ id, axis: 'x', climb: [x0, x1, x2, x3], across: [zMin, zMax], base: 0, top: yTop });
function readRamp(r) {
  const alongZ = r.axis === 'z', [c0, c1, c2, c3] = r.climb, [lo, hi] = r.across, rise = r.top - r.base;
  const side = (n, d) => (alongZ ? [n, 0, 0, d] : [0, 0, n, d]);
  const slope = (run, n, edge) => {
    const k = run > 0 ? rise / run : 0, len = Math.hypot(k, 1);
    if (run <= 0) return alongZ ? [0, 0, n, n * edge] : [n, 0, 0, n * edge];
    const d = (n * k * edge + r.base) / len;
    return alongZ ? [0, 1 / len, (n * k) / len, d] : [(n * k) / len, 1 / len, 0, d];
  };
  return {
    id: r.id, alongZ, c0, c1, c2, c3, lo, hi, base: r.base, top: r.top, rise,
    minX: alongZ ? lo : c0, maxX: alongZ ? hi : c3, minZ: alongZ ? c0 : lo, maxZ: alongZ ? c3 : hi,
    xEdges: alongZ ? [lo, hi] : r.climb, zEdges: alongZ ? r.climb : [lo, hi],
    planes: [[0, 1, 0, r.top], side(-1, -lo), side(1, hi), slope(c1 - c0, -1, c0), slope(c3 - c2, 1, c3)],
    // Too steep to climb, on the way up from the start and from the end. An end with no length is a
    // ledge, not a slope.
    steepUp: c1 > c0 && rise > (c1 - c0) * MAX_GRADE, steepDown: c3 > c2 && rise > (c3 - c2) * MAX_GRADE,
  };
}

export class ArterySpace {
  constructor(level) {
    // v2 files hold the same thing, with ramps only as they were written
    if (level?.schema !== LEVEL_SCHEMA && level?.schema !== 'artery.level.v2') {
      throw new Error(`Expected ${LEVEL_SCHEMA}, got ${level?.schema}. Compile the level again with artery-level-pack.`);
    }
    this.id = level.id;
    this.grid = level.grid;
    this.cells = level.cells;
    [this.minX, this.minZ, this.maxX, this.maxZ] = level.manifest.boundsXZ;
    this.groundY = level.groundY ?? 0;
    this.ramps = (level.ramps || level.manifest.ramps.map(oldRamp)).map(readRamp);
    this._sides = [this.ramps.some((q) => !q.alongZ), this.ramps.some((q) => q.alongZ)];
    this._ground = [[0, 1, 0, this.groundY]];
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

  // Ground height. For ramps along X from zero it's the same as nav_sample_height_q in the core.
  floorAt(x, z) {
    let best = this.groundY;
    for (const r of this.ramps) {
      const u = r.alongZ ? z : x, v = r.alongZ ? x : z;
      if (v < r.lo || v > r.hi || u < r.c0 || u > r.c3) continue;
      const h = u < r.c1 ? r.base + r.rise * (u - r.c0) / (r.c1 - r.c0) : u <= r.c2 ? r.top : r.base + r.rise * (r.c3 - u) / (r.c3 - r.c2);
      if (h > best) best = h;
    }
    return best;
  }

  // The highest thing below `y` that something falling there would land on: the ground, a ramp or the top of a solid.
  topAt(x, z, y = Infinity) {
    let best = this.floorAt(x, z);
    for (const s of this.solids) {
      if (s.on && s.shot && s.top > best && s.top <= y + 0.02 && x >= s.minX && x <= s.maxX && z >= s.minZ && z <= s.maxZ) best = s.top;
    }
    return best;
  }

  // Would moving this way at this spot go up a slope too steep to climb?
  _tooSteep(x, z, dx, dz) {
    const y = this.floorAt(x, z);
    for (const r of this.ramps) {
      const u = r.alongZ ? z : x, v = r.alongZ ? x : z, du = r.alongZ ? dz : dx;
      if (v < r.lo || v > r.hi) continue;
      const up = r.steepUp && du > EPS && u > r.c0 && u < r.c1, down = r.steepDown && du < -EPS && u > r.c2 && u < r.c3;
      if (!up && !down) continue;
      const h = up ? r.base + r.rise * (u - r.c0) / (r.c1 - r.c0) : r.base + r.rise * (r.c3 - u) / (r.c3 - r.c2);
      if (h >= y - EPS) return true;
    }
    return false;
  }

  // Can feet get from a to b without climbing something too steep or too tall? Heights only change
  // where a line crosses the edge of a ramp, so it looks there and nowhere else.
  _climbs(ax, az, bx, bz, room = 0) {
    const dx = bx - ax, dz = bz - az;
    let marks = null, steep = false;
    for (const r of this.ramps) {
      const wideX = r.alongZ ? 0 : room, wideZ = r.alongZ ? room : 0;
      if (Math.max(ax, bx) < r.minX - wideX || Math.min(ax, bx) > r.maxX + wideX || Math.max(az, bz) < r.minZ - wideZ || Math.min(az, bz) > r.maxZ + wideZ) continue;
      if (r.steepUp || r.steepDown) steep = true;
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
    const floor = (t, sx = 0, sz = 0) => this.floorAt((t === 1 ? bx : ax + dx * t) + sx, (t === 1 ? bz : az + dz * t) + sz);
    const jumps = (t, before, after, sx, sz) => {
      const y = floor(t, sx, sz);
      return y - floor(before, sx, sz) > STEP_UP + EPS || floor(after, sx, sz) - y > STEP_UP + EPS;
    };
    // Crossing a ramp's side, the height depends on how far along it you are
    const besideX = room && dz && this._sides[0], besideZ = room && dx && this._sides[1];
    for (let i = 0; i < at.length; i++) {
      const t = at[i], before = Math.max(0, t - near), after = Math.min(1, t + near);
      if (jumps(t, before, after, 0, 0)) return false;
      if (besideX && (jumps(t, before, after, room, 0) || jumps(t, before, after, -room, 0))) return false;
      if (besideZ && (jumps(t, before, after, 0, room) || jumps(t, before, after, 0, -room))) return false;
      if (!steep || i + 1 === at.length || at[i + 1] - t < near * 4) continue;
      // Between two marks the ground is straight, or bends upward where two ramps meet
      const end = at[i + 1] - near;
      if (this._tooSteep(ax + dx * end, az + dz * end, dx, dz)) return false;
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
  // `into` is an answer from before to write this one over, for something that asks many times a frame.
  sweep(from, to, { radius = 0, rule = 'shot', into = null } = {}) {
    let t = this._enter(this._ground, from, to, radius), solid = null, plane = t <= 1 ? this._plane : null;
    for (const r of this.ramps) {
      const at = this._enter(r.planes, from, to, radius);
      if (at < t) { t = at; plane = this._plane; }
    }
    for (const s of this.solids) {
      if (!s.on || !s[rule]) continue;
      const at = this._enter(s.planes, from, to, radius);
      if (at < t) { t = at; solid = s; plane = this._plane; }
    }
    if (t > 1) return null;
    const hit = into || {};
    hit.t = t;
    hit.id = solid?.id ?? 'ground';
    hit.material = solid?.material ?? 'ground';
    hit.x = from.x + (to.x - from.x) * t;
    hit.y = from.y + (to.y - from.y) * t;
    hit.z = from.z + (to.z - from.z) * t;
    if (plane) {
      const n = hit.normal ||= { x: 0, y: 0, z: 0 };
      n.x = plane[0];
      n.y = plane[1];
      n.z = plane[2];
    } else hit.normal = null;
    return hit;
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
    let low = this.groundY, high = low;
    if (this.ramps.length) {
      const steps = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.2));
      low = Infinity;
      high = -Infinity;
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
      radius, size, cols, rows, open: new Uint8Array(n).fill(1), ways: new Uint8Array(n).fill(255), area: new Int32Array(n), drops: null, doors: null,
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
      for (const x of new Set(r.xEdges)) this._nodesIn(g, x, r.minZ, x, r.maxZ, reach, step);
      for (const z of new Set(r.zEdges)) this._nodesIn(g, r.minX, z, r.maxX, z, reach, step);
      for (const [steep, from, to] of [[r.steepUp, r.c0, r.c1], [r.steepDown, r.c2, r.c3]]) {
        if (steep) this._nodesIn(g, ...(r.alongZ ? [r.lo, from, r.hi, to] : [from, r.lo, to, r.hi]), reach, step);
      }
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
    g.drops = g.doors = null;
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
    this._doors(this._graph(radius, this._sizes(radius)[0]));
  }

  // Doorways only the finest grid can see, as links between the nodes of this one
  _doors(g) {
    if (g.doors) return g.doors;
    const fine = this._graph(g.radius, this._sizes(g.radius).at(-1));
    this._areas(g);
    this._areas(fine);
    return (g.doors = findDoors(g, fine));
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

  // Look around on foot: every place a body can walk to, nearest first. `visit` gets the place and
  // how far the walk is, and returns true to stop there. You get that place back with the corners to
  // walk through, or null. `through` can close places: they're visited, but nobody walks past them.
  explore(from, { radius = 0.27, reach = 10, through = null } = {}, visit) {
    const g = this._graph(radius, this._sizes(radius)[0]), doors = this._doors(g), start = this._entry(g, from, radius);
    if (start < 0) return null;
    const run = ++g.run, { cost, stamp, heap } = g, place = { x: 0, z: 0 };
    heap.length = 0;
    cost[start] = Math.hypot(g.x(start) - from.x, g.z(start) - from.z);
    stamp[start] = run;
    g.from[start] = -1;
    push(heap, cost[start], start);
    while (heap.length) {
      const [f, at] = pop(heap);
      if (f > cost[at] + 1e-3) continue;
      place.x = g.x(at);
      place.z = g.z(at);
      if (visit(place, f)) {
        const path = [];
        // Corners only. Straight runs of nodes say nothing new.
        for (let i = at, dx = 0, dz = 0; i >= 0; i = g.from[i]) {
          const up = g.from[i], ux = up < 0 ? 0 : g.x(up) - g.x(i), uz = up < 0 ? 0 : g.z(up) - g.z(i);
          if (i === at || Math.abs(ux - dx) > EPS || Math.abs(uz - dz) > EPS) path.push({ x: g.x(i), z: g.z(i) });
          const door = up >= 0 && doors.get(up)?.find((d) => d.to === i);
          if (door) path.push({ x: door.x, z: door.z });
          dx = ux;
          dz = uz;
        }
        return { x: g.x(at), z: g.z(at), length: f, path: path.reverse() };
      }
      if (through && !through(place, f)) continue;
      const reachNext = (next, length) => {
        const c = cost[at] + length;
        if (c > reach || (stamp[next] === run && c >= cost[next] - 1e-6)) return;
        cost[next] = c;
        stamp[next] = run;
        g.from[next] = at;
        push(heap, c, next);
      };
      this._around(g, at, reachNext);
      if (doors.size) for (const d of doors.get(at) || []) reachNext(d.to, d.length);
    }
    return null;
  }

  // The node a body standing here walks out from
  _entry(g, from, radius) {
    let start = this._nearest(g, from, (p) => this.clearWalk(from, p, radius));
    // Pushed into a wall, or beside one. Any way out will do.
    if (start < 0) start = this._nearest(g, from, (p) => this.clearWalk(from, p, 0));
    return start < 0 ? this._nearest(g, from, () => true) : start;
  }

  _search(g, from, to, radius, avoid, near) {
    const start = this._entry(g, from, radius);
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
    cost[start] = 0;
    stamp[start] = run;
    g.from[start] = -1;
    push(heap, guess(start), start);
    while (heap.length) {
      const [f, at] = pop(heap);
      if (at === goal) break;
      if (f > cost[at] + guess(at) + 1e-3) continue;
      this._around(g, at, (next, length) => {
        let c = cost[at] + length;
        for (const a of avoid) if (Math.hypot(g.x(next) - a.x, g.z(next) - a.z) < a.r) c += 6 * length;
        if (stamp[next] === run && c >= cost[next] - 1e-6) return;
        cost[next] = c;
        stamp[next] = run;
        g.from[next] = at;
        push(heap, c + guess(next), next);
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
