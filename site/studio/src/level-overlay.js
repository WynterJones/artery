// Draws the compiled level the game loads over the scene it renders: what's blocked, how tall it is,
// the way from one unit to another, and whether they can see and shoot each other.

import { ArterySpace } from './artery-space.js?v=ec38af387e';

const BLOCKED = [1.0, 0.26, 0.18], EDGE = [1.0, 0.55, 0.2], RAMP = [0.3, 0.8, 1.0], ROUTE = [0.29, 0.87, 0.5];
const SEEN = [0.55, 1.0, 0.6], HIDDEN = [1.0, 0.2, 0.16];
const ROUTE_LINES = 12;

const line = (x0, y0, z0, x1, y1, z1, col, w = 0.045) => ({ x0, y0, z0, x1, y1, z1, col, w, on: true });

function boxLines(s) {
  const out = [], { minX: a, maxX: b, minZ: c, maxZ: d } = s;
  for (const y of [s.floor + 0.05, s.top]) out.push(line(a, y, c, b, y, c, EDGE), line(b, y, c, b, y, d, EDGE), line(b, y, d, a, y, d, EDGE), line(a, y, d, a, y, c, EDGE));
  for (const [x, z] of [[a, c], [b, c], [b, d], [a, d]]) out.push(line(x, s.floor, z, x, s.top, z, EDGE));
  return out;
}

function rampLines(r) {
  const out = [], low = r.base + 0.05, top = r.top + 0.05, marks = [[r.c0, low], [r.c1, top], [r.c2, top], [r.c3, low]];
  const seg = (u0, y0, v0, u1, y1, v1) => (r.alongZ ? line(v0, y0, u0, v1, y1, u1, RAMP) : line(u0, y0, v0, u1, y1, v1, RAMP));
  for (const v of [r.lo, r.hi]) for (let i = 0; i < 3; i++) out.push(seg(marks[i][0], marks[i][1], v, marks[i + 1][0], marks[i + 1][1], v));
  for (const [u, y] of marks) out.push(seg(u, y, r.lo, u, y, r.hi));
  return out;
}

export class LevelOverlay {
  constructor() {
    this.on = false;
    this.space = null;
    this.error = '';
    this.sees = false;
    this.steps = 0;
    this.view = { cells: [], lines: [] };
  }

  async load(url) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`${url} answered ${res.status}`);
      this.space = new ArterySpace(await res.json());
      this._build();
    } catch (e) {
      this.error = e.message;
    }
    return this.space;
  }

  _build() {
    const { space } = this, { origin, cellSize } = space.grid;
    this.view.cells = space.cells.filter((c) => c.move).map((c) => {
      const x = origin[0] + (c.c + 0.5) * cellSize, z = origin[1] + (c.r + 0.5) * cellSize;
      return { x, y: space.floorAt(x, z) + 0.09, z, r: cellSize * 0.5, col: BLOCKED };
    });
    this._route = Array.from({ length: ROUTE_LINES }, () => ({ ...line(0, 0, 0, 0, 0, 0, ROUTE, 0.07), on: false }));
    this._near = line(0, 0, 0, 0, 0, 0, SEEN, 0.05);
    this._far = line(0, 0, 0, 0, 0, 0, HIDDEN, 0.05);
    this.view.lines = [...space.solids.flatMap(boxLines), ...space.ramps.flatMap(rampLines), ...this._route, this._near, this._far];
  }

  // Follow the pair you're watching. Returns what to draw, or null when it's off.
  update(from, to, radius = 0.9) {
    if (!this.on || !this.space) return null;
    const live = Boolean(from && to);
    this._near.on = this._far.on = live;
    for (const l of this._route) l.on = false;
    if (!live) return this.view;
    const eye = { x: from.x, y: (from.y || 0) + 1.5, z: from.z }, mark = { x: to.x, y: (to.y || 0) + 1.3, z: to.z };
    this.sees = this.space.sight(eye, mark);
    const hit = this.sees ? null : this.space.sweep(eye, mark, { rule: 'sight' });
    const stop = hit || mark;
    Object.assign(this._near, { x0: eye.x, y0: eye.y, z0: eye.z, x1: stop.x, y1: stop.y, z1: stop.z });
    Object.assign(this._far, { x0: stop.x, y0: stop.y, z0: stop.z, x1: mark.x, y1: mark.y, z1: mark.z, on: Boolean(hit) });
    // A path is a search, so look for it four times a second and not every frame
    if (this.steps++ % 15 === 0) this._path = this.space.findPath(from, to, radius) || [];
    let at = from;
    for (let i = 0; i < Math.min(ROUTE_LINES, this._path.length); i++) {
      const p = this._path[i];
      Object.assign(this._route[i], { x0: at.x, y0: this.space.floorAt(at.x, at.z) + 0.14, z0: at.z, x1: p.x, y1: this.space.floorAt(p.x, p.z) + 0.14, z1: p.z, on: true });
      at = p;
    }
    return this.view;
  }
}
