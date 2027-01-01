// Maps seen at an angle, for the 2D engine: isometric tactics, city builders, dungeon boards.
//
//   const iso = new ArteryIso2D({ tileW: 40, tileH: 20, x: 320, y: 60 });   // x, y is the map's far corner
//   const engine = new Engine2D(canvas, { tilt: iso.tilt, lead: null });    // light now lies flat on the floor
//   engine.enter({ w: 640, h: 360, walls: iso.walls(8, 8, (x, y) => map[y][x].high), ambient: [0.2, 0.2, 0.35] });
//   const p = iso.at(3.5, 2.5);                                             // the middle of tile 3, 2
//   engine.lamp({ x: p.x, y: p.y, radius: iso.reach(3), color: [1, 0.6, 0.3] });
//   const cell = iso.cell(pointer.x, pointer.y);                            // which tile was clicked
//
// Draw floor tiles first, then everything that stands, nearest last: `things.sort(iso.order)`. Give each
// standing sprite `stand: 1`. A game that paints its own canvas says the same thing with an ArteryGuide2D.
// Map places count in tiles. Tile 3, 2 runs from 3 to 4 and from 2 to 3, and x goes down to the right.

export class ArteryIso2D {
  constructor({ tileW = 40, tileH = 20, x = 0, y = 0 } = {}) {
    if (!(tileW > 0 && tileH > 0)) throw new Error('ArteryIso2D needs a tile with a width and a height');
    this.tileW = tileW;
    this.tileH = tileH;
    /** Where the map's far corner sits in the picture. Move it whenever the picture changes size. */
    this.x = x;
    this.y = y;
    /** Sorts things with map `x, y` back to front. */
    this.order = (a, b) => a.x + a.y - (b.x + b.y);
  }

  /** How flat the floor looks. Give it to the engine as `tilt`. */
  get tilt() {
    return this.tileH / this.tileW;
  }

  /** Where a place on the map is in the picture. `up` lifts it off the floor, in pixels. */
  at(x, y, up = 0, out = {}) {
    out.x = this.x + (x - y) * this.tileW * 0.5;
    out.y = this.y + (x + y) * this.tileH * 0.5 - up;
    return out;
  }

  /** The other way round: the place on the floor under a spot in the picture. */
  spot(px, py, out = {}) {
    const a = (px - this.x) / this.tileW, b = (py - this.y) / this.tileH;
    out.x = b + a;
    out.y = b - a;
    return out;
  }

  /** The tile under a spot in the picture, which may be off the map. */
  cell(px, py, out = {}) {
    this.spot(px, py, out);
    out.x = Math.floor(out.x);
    out.y = Math.floor(out.y);
    return out;
  }

  /** A lamp's `radius` that reaches this many tiles along a row. */
  reach(tiles) {
    return tiles * this.tileW * Math.SQRT1_2;
  }

  /** A lamp's `angle` that points along the map, so `angle(1, 0)` shines down a row. */
  angle(dx, dy) {
    return Math.atan2(dx + dy, dx - dy);
  }

  /** Add a tile's outline to a 2D canvas path, a little smaller if you like. */
  trace(g, x, y, { up = 0, size = 1 } = {}) {
    const cx = this.x + (x - y) * this.tileW * 0.5, cy = this.y + (x + y + 1) * this.tileH * 0.5 - up;
    const w = this.tileW * 0.5 * size, h = this.tileH * 0.5 * size;
    g.moveTo(cx, cy - h);
    g.lineTo(cx + w, cy);
    g.lineTo(cx, cy + h);
    g.lineTo(cx - w, cy);
    g.closePath();
  }

  /**
   * Add the outline of something standing anywhere on the map to a plain list of walls, like a person walking
   * between tiles. `size` is how much of a tile it fills. Give the list to `engine.light.setWalls()`.
   */
  post(x, y, size = 0.4, out = []) {
    const s = size / 2, corners = [[-s, -s], [s, -s], [s, s], [-s, s]].map(([dx, dy]) => this.at(x + dx, y + dy));
    corners.forEach((a, i) => {
      const b = corners[(i + 1) % 4];
      out.push(a.x, a.y, b.x, b.y);
    });
    return out;
  }

  /**
   * What stops light, for `engine.enter({ walls })`. `high(x, y)` says how much of a tile is filled: 0 for open
   * floor, 1 for a wall, and something like 0.4 for a tree or a post in the middle of it.
   */
  walls(cols, rows, high) {
    const out = [], full = (x, y) => x >= 0 && y >= 0 && x < cols && y < rows && high(x, y) >= 1;
    const line = (ax, ay, bx, by) => {
      const a = this.at(ax, ay), b = this.at(bx, by);
      out.push(a.x, a.y, b.x, b.y);
    };
    // Walls side by side share one long edge, so light never leaks between two tiles
    const runs = (lines, length, edge, draw) => {
      for (let l = 0; l <= lines; l++) {
        let from = -1;
        for (let i = 0; i <= length; i++) {
          const on = i < length && edge(l, i);
          if (on && from < 0) from = i;
          if (on || from < 0) continue;
          draw(l, from, i);
          from = -1;
        }
      }
    };
    runs(rows, cols, (y, x) => full(x, y) !== full(x, y - 1), (y, a, b) => line(a, y, b, y));
    runs(cols, rows, (x, y) => full(x, y) !== full(x - 1, y), (x, a, b) => line(x, a, x, b));
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const much = high(x, y);
      if (much > 0 && much < 1) this.post(x + 0.5, y + 0.5, much, out);
    }
    return Float32Array.from(out);
  }
}

const canvasOf = (w, h) => {
  const c = document.createElement('canvas');
  c.width = Math.max(1, w);
  c.height = Math.max(1, h);
  return c;
};

/**
 * For a game that paints its own canvas: a second picture the same size that tells the light what each pixel is.
 * Paint it in the same order, with the same numbers as `drawImage`, and hand it to `engine.show()`.
 *
 *   guide.clear({ glow: 1 });                          // the sky keeps its own colors
 *   guide.floor(ground, 0, 0);                         // flat, and lit by the lamps
 *   guide.stand(tree, x, y, 40);                       // row 40 of the tree touches the floor
 *   guide.stand(hero, x, y, 30, { glow: 0.5 });        // half lit, so they never vanish in the dark
 *   engine.show(painted, view, words, guide);
 */
export class ArteryGuide2D {
  constructor(w = 1, h = 1) {
    this.canvas = canvasOf(w, h);
    this.g = this.canvas.getContext('2d');
    this._made = new WeakMap();
  }

  resize(w, h) {
    if (this.canvas.width !== w || this.canvas.height !== h) Object.assign(this.canvas, { width: w, height: h });
  }

  /** Start again each frame. `glow` is 1 for a picture that stays as painted and 0 for one only the lamps light. */
  clear({ glow = 0, relief = 1 } = {}) {
    const { g, canvas } = this;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
    g.fillStyle = `rgb(${Math.round(glow * 255)},${Math.round(relief * 255)},0)`;
    g.fillRect(0, 0, canvas.width, canvas.height);
  }

  /** Something lying flat. */
  floor(image, x, y, { glow = 0, relief = 1 } = {}) {
    this.g.drawImage(this._shape(image, -1, glow, relief), x, y);
  }

  /** Something standing up. `feet` is the row of the image that touches the floor. */
  stand(image, x, y, feet = image.height, { glow = 0, relief = 1 } = {}) {
    this.g.drawImage(this._shape(image, feet, glow, relief), x, y);
  }

  // Each image's outline, filled with what it is. Made once per image, so don't repaint an image you hand in:
  // call forget() when you do.
  _shape(image, feet, glow, relief) {
    const r = Math.round(glow * 8) / 8, e = Math.round(relief * 8) / 8, key = `${feet}|${r}|${e}`;
    let had = this._made.get(image);
    if (!had) this._made.set(image, (had = new Map()));
    let c = had.get(key);
    if (!c) {
      const { width: w, height: h } = image;
      had.set(key, (c = canvasOf(w, h)));
      const g = c.getContext('2d');
      for (let row = 0; row < h; row++) {
        g.fillStyle = `rgb(${Math.round(r * 255)},${Math.round(e * 255)},${feet < 0 ? 0 : Math.max(0, Math.min(126, Math.round(feet - row)))})`;
        g.fillRect(0, row, w, 1);
      }
      g.globalCompositeOperation = 'destination-in';
      g.drawImage(image, 0, 0);
    }
    return c;
  }

  /** Forget an image's outline, after you've painted over it. */
  forget(image) {
    this._made.delete(image);
  }
}
