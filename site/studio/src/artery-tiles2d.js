// A 2D level typed as rows of text. It gives you collision, wall edges for the lights, sight and
// drawing from the one grid, so what you see, what stops you and what makes a shadow always agree.
//
//   const tiles = new ArteryTiles2D(['#......#', '#..--..#', '#.P....#', '########'], { size: 16 });
//   tiles.spots('P');               // where you typed a P: { x: center, y: feet }
//   light.setWalls(tiles.outlines());
//   slide(body, vx * dt, vy * dt, tiles);

export const Tile = Object.freeze({ Empty: 0, Solid: 1, Ledge: 2, Ladder: 3, Hurt: 4 });

const LETTERS = { '#': Tile.Solid, '-': Tile.Ledge, H: Tile.Ladder, '^': Tile.Hurt };
const EPS = 0.001;
const NONE = Object.freeze([]);

export class ArteryTiles2D {
  /** `kinds` adds letters of your own: `{ B: Tile.Solid }`. Any other letter is a marker. */
  constructor(rows, { size = 16, kinds = null } = {}) {
    const known = { ...LETTERS, ...kinds };
    this.size = size;
    this.cols = Math.max(...rows.map((r) => r.length));
    this.rows = rows.length;
    this.w = this.cols * size;
    this.h = this.rows * size;
    this.kinds = new Uint8Array(this.cols * this.rows);
    this.letters = new Uint8Array(this.cols * this.rows); // what was typed, to pick art by
    this._spots = new Map();
    rows.forEach((row, cy) => {
      for (let cx = 0; cx < row.length; cx++) {
        const c = row[cx], i = cy * this.cols + cx;
        this.letters[i] = c.charCodeAt(0);
        this.kinds[i] = known[c] || Tile.Empty;
        if (known[c] || c === '.' || c === ' ') continue;
        if (!this._spots.has(c)) this._spots.set(c, []);
        this._spots.get(c).push({ x: (cx + 0.5) * size, y: (cy + 1) * size });
      }
    });
  }

  /** Every place a letter was typed, as the middle of the cell and its floor. */
  spots(letter) {
    return this._spots.get(letter) || NONE;
  }

  /** The kind in a cell. The sides of the level are solid, above and below it is open. */
  cell(cx, cy) {
    if (cx < 0 || cx >= this.cols) return Tile.Solid;
    if (cy < 0 || cy >= this.rows) return Tile.Empty;
    return this.kinds[cy * this.cols + cx];
  }

  at(x, y) {
    return this.cell(Math.floor(x / this.size), Math.floor(y / this.size));
  }

  letter(cx, cy) {
    return cx < 0 || cy < 0 || cx >= this.cols || cy >= this.rows ? 0 : this.letters[cy * this.cols + cx];
  }

  /** Change a cell while playing, like a wall that breaks. Call `outlines()` again for the lights. */
  set(cx, cy, kind) {
    if (cx >= 0 && cy >= 0 && cx < this.cols && cy < this.rows) this.kinds[cy * this.cols + cx] = kind;
  }

  /** Which neighbors match, for picking an edge tile: up 1, right 2, down 4, left 8. */
  mask(cx, cy) {
    const k = this.cell(cx, cy);
    const same = (x, y) => (y < 0 || y >= this.rows ? k === Tile.Solid : this.cell(x, y) === k);
    return (same(cx, cy - 1) ? 1 : 0) | (same(cx + 1, cy) ? 2 : 0) | (same(cx, cy + 1) ? 4 : 0) | (same(cx - 1, cy) ? 8 : 0);
  }

  /** The edges of everything solid, joined into long lines, as `[x0, y0, x1, y1, ...]`. */
  outlines() {
    const out = [], s = this.size;
    const solid = (cx, cy) => cx >= 0 && cy >= 0 && cx < this.cols && cy < this.rows && this.kinds[cy * this.cols + cx] === Tile.Solid;
    const scan = (lines, length, edge, push) => {
      for (let a = 0; a <= lines; a++) {
        for (const side of [0, 1]) {
          let from = -1;
          for (let b = 0; b <= length; b++) {
            const on = b < length && edge(a, b, side);
            if (on && from < 0) from = b;
            if (!on && from >= 0) {
              push(a, from, b);
              from = -1;
            }
          }
        }
      }
    };
    scan(this.rows, this.cols, (y, x, side) => (side ? solid(x, y) && !solid(x, y - 1) : solid(x, y - 1) && !solid(x, y)), (y, x0, x1) => out.push(x0 * s, y * s, x1 * s, y * s));
    scan(this.cols, this.rows, (x, y, side) => (side ? solid(x, y) && !solid(x - 1, y) : solid(x - 1, y) && !solid(x, y)), (x, y0, y1) => out.push(x * s, y0 * s, x * s, y1 * s));
    return Float32Array.from(out);
  }

  /** Can one point see another? Only solid cells and closed `solids` are in the way. */
  sees(ax, ay, bx, by, solids = NONE) {
    const s = this.size;
    let cx = Math.floor(ax / s), cy = Math.floor(ay / s);
    const ex = Math.floor(bx / s), ey = Math.floor(by / s);
    const dx = bx - ax, dy = by - ay, sx = Math.sign(dx), sy = Math.sign(dy);
    const tx = sx ? s / Math.abs(dx) : Infinity, ty = sy ? s / Math.abs(dy) : Infinity;
    let nx = sx ? ((sx > 0 ? (cx + 1) * s - ax : ax - cx * s) / Math.abs(dx)) : Infinity;
    let ny = sy ? ((sy > 0 ? (cy + 1) * s - ay : ay - cy * s) / Math.abs(dy)) : Infinity;
    for (let left = Math.abs(ex - cx) + Math.abs(ey - cy); left >= 0; left--) {
      if (this.cell(cx, cy) === Tile.Solid) return false;
      if (nx < ny) {
        cx += sx;
        nx += tx;
      } else {
        cy += sy;
        ny += ty;
      }
    }
    for (const b of solids) if (b.on !== false && !b.ledge && crosses(ax, ay, dx, dy, b)) return false;
    return true;
  }

  /** Is there something to stand on just under this point? */
  floorUnder(x, y) {
    const k = this.at(x, y + 1);
    return k === Tile.Solid || k === Tile.Ledge;
  }

  /** Call `draw(cx, cy, kind, letter)` for each filled cell on screen. */
  eachVisible(stage, draw) {
    const s = this.size, x0 = Math.max(0, Math.floor((stage.camera.x + stage.shake.x) / s) - 1), y0 = Math.max(0, Math.floor((stage.camera.y + stage.shake.y) / s) - 1);
    const x1 = Math.min(this.cols - 1, Math.ceil(x0 + stage.viewW / s + 3)), y1 = Math.min(this.rows - 1, Math.ceil(y0 + stage.viewH / s + 3));
    for (let cy = y0; cy <= y1; cy++) {
      for (let cx = x0; cx <= x1; cx++) {
        const i = cy * this.cols + cx;
        if (this.kinds[i]) draw(cx, cy, this.kinds[i], this.letters[i]);
      }
    }
  }
}

// Does the line from x, y pass through a box?
function crosses(x, y, dx, dy, b) {
  const ax = dx ? (b.x - x) / dx : b.x < x && x < b.x + b.w ? -Infinity : Infinity, bx = dx ? (b.x + b.w - x) / dx : Infinity;
  const ay = dy ? (b.y - y) / dy : b.y < y && y < b.y + b.h ? -Infinity : Infinity, by = dy ? (b.y + b.h - y) / dy : Infinity;
  const from = Math.max(0, Math.min(ax, bx), Math.min(ay, by)), to = Math.min(1, Math.max(ax, bx), Math.max(ay, by));
  return from < to;
}

/** A body for `slide`: `x` is its middle, `y` its feet. `ride` is the moving box it stands on. */
export function body(o) {
  return { x: 0, y: 0, half: 5, tall: 20, ride: null, touch: { left: false, right: false, up: false, down: false }, ...o };
}

/**
 * Move a body and stop at whatever is in the way. Fast bodies are moved in small parts, so nothing
 * passes through a wall. `solids` are moving boxes `{ x, y, w, h, on, ledge }`. A `ledge` can be
 * jumped up through, and `drop: true` falls through it.
 */
export function slide(b, dx, dy, tiles, solids = NONE, drop = false) {
  const t = b.touch, s = tiles.size;
  t.left = t.right = t.up = t.down = false;
  b.ride = null;
  const parts = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / (Math.min(s, b.half * 2, b.tall) * 0.45)));
  const px = dx / parts, py = dy / parts;
  for (let i = 0; i < parts; i++) {
    if (px && !(px > 0 ? t.right : t.left)) sideways(b, px, tiles, solids);
    if (py >= 0 ? !t.down : !t.up) upright(b, py, tiles, solids, drop);
  }
  return b;
}

function sideways(b, dx, tiles, solids) {
  const s = tiles.size, before = b.x;
  b.x += dx;
  const top = Math.floor((b.y - b.tall + EPS) / s), low = Math.floor((b.y - EPS) / s);
  const edge = dx > 0 ? Math.floor((b.x + b.half - EPS) / s) : Math.floor((b.x - b.half + EPS) / s);
  for (let cy = top; cy <= low; cy++) {
    if (tiles.cell(edge, cy) !== Tile.Solid) continue;
    b.x = dx > 0 ? edge * s - b.half : (edge + 1) * s + b.half;
    b.touch[dx > 0 ? 'right' : 'left'] = true;
    break;
  }
  for (const o of solids) {
    if (o.on === false || o.ledge || b.y <= o.y + EPS || b.y - b.tall >= o.y + o.h - EPS) continue;
    if (b.x + b.half <= o.x + EPS || b.x - b.half >= o.x + o.w - EPS) continue;
    if (dx > 0 && before + b.half <= o.x + 2) {
      b.x = o.x - b.half;
      b.touch.right = true;
    } else if (dx < 0 && before - b.half >= o.x + o.w - 2) {
      b.x = o.x + o.w + b.half;
      b.touch.left = true;
    }
  }
}

function upright(b, dy, tiles, solids, drop) {
  const s = tiles.size, before = b.y;
  b.y += dy;
  const from = Math.floor((b.x - b.half + EPS) / s), to = Math.floor((b.x + b.half - EPS) / s);
  if (dy >= 0) {
    const row = Math.floor((b.y - EPS) / s), top = row * s;
    for (let cx = from; cx <= to; cx++) {
      const k = tiles.cell(cx, row);
      // The top of a ladder holds you, so you can walk across it
      const step = k === Tile.Ledge || (k === Tile.Ladder && tiles.cell(cx, row - 1) !== Tile.Ladder);
      if (k !== Tile.Solid && !(step && !drop && before <= top + EPS)) continue;
      b.y = top;
      b.touch.down = true;
      break;
    }
  } else {
    const row = Math.floor((b.y - b.tall + EPS) / s);
    for (let cx = from; cx <= to; cx++) {
      if (tiles.cell(cx, row) !== Tile.Solid) continue;
      b.y = (row + 1) * s + b.tall;
      b.touch.up = true;
      break;
    }
  }
  for (const o of solids) {
    if (o.on === false || b.x + b.half <= o.x + EPS || b.x - b.half >= o.x + o.w - EPS) continue;
    if (dy >= 0) {
      if (b.y < o.y || before > o.y + 2 + Math.abs(o.dy || 0) || (o.ledge && drop)) continue;
      b.y = o.y;
      b.touch.down = true;
      b.ride = o;
    } else if (!o.ledge && b.y - b.tall < o.y + o.h && before - b.tall >= o.y + o.h - 2) {
      b.y = o.y + o.h + b.tall;
      b.touch.up = true;
    }
  }
}

/** Do two bodies overlap? `grow` makes the first one bigger, which feels fairer for pickups. */
export function overlaps(a, b, grow = 0) {
  return Math.abs(a.x - b.x) < a.half + b.half + grow && a.y - a.tall - grow < b.y && b.y - b.tall < a.y + grow;
}
