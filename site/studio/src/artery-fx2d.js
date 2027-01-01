// Particles, weather, ghosts and springs for 2D games. The pool is made once and never grows.
//
//   const fx = new ArteryFx2D(stage);
//   fx.emit('dust', hero.x, hero.y, 6);
//   fx.step(dt);
//   fx.draw(stage);              // or fx.paint(ctx, left, top) on a canvas of your own

const TAU = Math.PI * 2;
const CELL = 16;
const SHAPES = ['dot', 'square', 'puff', 'streak', 'leaf', 'ring'];

/**
 * What each effect looks like. Copy one and change it: `fx.kinds.gold = { ...fx.kinds.spark, tint: [1, 0.8, 0.2] }`.
 * `way` is the middle of the spray in radians with up at `-PI / 2`, `fan` is how wide it is.
 */
export const FX_KINDS = {
  dust: { shape: 'puff', tint: [0.75, 0.68, 0.6], speed: [10, 36], way: -Math.PI / 2, fan: 2.6, life: [0.25, 0.5], size: [3, 6], grow: 1.4, gravity: -20, drag: 4, alpha: 0.5 },
  smoke: { shape: 'puff', tint: [0.5, 0.5, 0.55], speed: [6, 18], way: -Math.PI / 2, fan: 1, life: [0.8, 1.6], size: [5, 10], grow: 2.2, gravity: -26, drag: 1.5, alpha: 0.35 },
  spark: { shape: 'streak', tint: [1, 0.8, 0.45], speed: [60, 190], way: 0, fan: TAU, life: [0.12, 0.35], size: [3, 7], grow: 0.3, gravity: 380, drag: 2, alpha: 1, glow: 1, add: true, turn: true, bounce: 0.4 },
  ember: { shape: 'square', tint: [1, 0.5, 0.18], speed: [4, 22], way: -Math.PI / 2, fan: 1.2, life: [0.8, 1.9], size: [1, 2], grow: 0.4, gravity: -22, drag: 0.6, alpha: 1, glow: 1, add: true, sway: 14 },
  flame: { shape: 'puff', tint: [1, 0.55, 0.16], speed: [8, 22], way: -Math.PI / 2, fan: 0.7, life: [0.18, 0.42], size: [4, 7], grow: 0.2, gravity: -60, drag: 1, alpha: 0.8, glow: 1, add: true },
  chip: { shape: 'square', tint: [0.6, 0.55, 0.5], speed: [40, 130], way: -Math.PI / 2, fan: 2.4, life: [0.4, 0.9], size: [1, 3], grow: 0.8, gravity: 620, drag: 0.4, alpha: 1, bounce: 0.35, spin: 9 },
  splash: { shape: 'dot', tint: [0.65, 0.82, 1], speed: [30, 110], way: -Math.PI / 2, fan: 1.6, life: [0.25, 0.5], size: [1, 3], grow: 0.6, gravity: 560, drag: 0.3, alpha: 0.8 },
  twinkle: { shape: 'dot', tint: [1, 0.92, 0.6], speed: [14, 50], way: 0, fan: TAU, life: [0.3, 0.7], size: [2, 4], grow: 0.1, gravity: 0, drag: 3, alpha: 1, glow: 1, add: true },
  ring: { shape: 'ring', tint: [1, 1, 1], speed: [0, 0], way: 0, fan: 0, life: [0.25, 0.3], size: [10, 12], grow: 3.4, gravity: 0, drag: 0, alpha: 0.7, glow: 0.7, add: true },
  mote: { shape: 'dot', tint: [1, 0.9, 0.7], speed: [2, 9], way: 0, fan: TAU, life: [3, 6], size: [1, 2], grow: 1, gravity: 0, drag: 0, alpha: 0.4, sway: 6, fade: 'both' },
  rain: { shape: 'streak', tint: [0.6, 0.72, 0.95], speed: [330, 430], way: Math.PI / 2 + 0.18, fan: 0.04, life: [2, 2], size: [7, 11], grow: 1, gravity: 0, drag: 0, alpha: 0.42, turn: true, hit: 'splash' },
  snow: { shape: 'dot', tint: [0.95, 0.97, 1], speed: [16, 34], way: Math.PI / 2, fan: 0.5, life: [14, 14], size: [1, 3], grow: 1, gravity: 0, drag: 0, alpha: 0.85, sway: 16, hit: 'rest' },
  leaf: { shape: 'leaf', tint: [0.85, 0.5, 0.22], speed: [22, 46], way: Math.PI / 2 - 0.6, fan: 0.6, life: [12, 12], size: [4, 6], grow: 1, gravity: 0, drag: 0, alpha: 1, sway: 30, spin: 2.4, hit: 'rest' },
};

// Past the sides of a level counts as wall for a hero, but rain has to blow in from there
const wallAt = (tiles, x, y) => x >= 0 && x < tiles.w && tiles.at(x, y) === 1;

// The few shapes everything is made of, in one strip, drawn white so a tint can color them
function shapes() {
  const c = document.createElement('canvas');
  c.width = CELL * SHAPES.length;
  c.height = CELL;
  const g = c.getContext('2d'), mid = CELL / 2;
  const disc = (i, r) => {
    for (let y = 0; y < CELL; y++) for (let x = 0; x < CELL; x++) if (Math.hypot(x + 0.5 - mid, y + 0.5 - mid) < r) g.fillRect(i * CELL + x, y, 1, 1);
  };
  g.fillStyle = '#fff';
  disc(0, 7.4);
  g.fillRect(CELL + 1, 1, CELL - 2, CELL - 2);
  const soft = g.createRadialGradient(2 * CELL + mid, mid, 1, 2 * CELL + mid, mid, mid - 0.5);
  soft.addColorStop(0, 'rgba(255,255,255,1)');
  soft.addColorStop(0.55, 'rgba(255,255,255,.75)');
  soft.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = soft;
  g.fillRect(2 * CELL, 0, CELL, CELL);
  const line = g.createLinearGradient(3 * CELL, 0, 4 * CELL, 0);
  line.addColorStop(0, 'rgba(255,255,255,0)');
  line.addColorStop(1, 'rgba(255,255,255,1)');
  g.fillStyle = line;
  g.fillRect(3 * CELL, 6, CELL, 4);
  g.fillStyle = '#fff';
  g.beginPath();
  g.ellipse(4 * CELL + mid, mid, 7, 3.4, -0.6, 0, TAU);
  g.fill();
  g.strokeStyle = '#fff';
  g.lineWidth = 1.2;
  g.beginPath();
  g.arc(5 * CELL + mid, mid, mid - 1.2, 0, TAU);
  g.stroke();
  return c;
}

export class ArteryFx2D {
  /** Never pass your run's seeded random as `random`: a phone with fewer specks would use it up differently and the replay would drift. */
  constructor(stage = null, { size = 600, random = Math.random, calm = null } = {}) {
    this.random = random;
    this.calm = calm ?? Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    this.kinds = { ...FX_KINDS };
    this.weather = null; // { kind, amount, wind }
    this.live = 0;
    this.time = 0;
    this._pool = Array.from({ length: size }, () => ({ kind: null, x: 0, y: 0, vx: 0, vy: 0, t: 0, life: 0, size: 0, rot: 0, spin: 0, phase: 0, still: false, tint: null }));
    this._src = Object.fromEntries(SHAPES.map((s, i) => [s, { x: i * CELL, y: 0, w: CELL, h: CELL }]));
    this._o = { x: 0, y: 0, w: 0, h: 0, src: null, rot: 0, alpha: 1, tint: null, add: false, glow: 0, relief: 0 };
    this._ghosts = Array.from({ length: 12 }, () => ({ key: null, t: 1, life: 1, o: {}, flash: [0, 0, 0, 1], alpha: 0 }));
    this._ghost = 0;
    this._due = 0;
    this._art = null;
    this._tinted = new Map();
    if (stage) this.attach(stage);
  }

  attach(stage) {
    this._art ||= shapes();
    stage.addImage('artery-fx', this._art);
    return this;
  }

  /** Throw `n` of a kind from a spot. `way`, `fan`, `speed`, `tint`, `size` and `area` override it. */
  emit(kind, x, y, n = 1, o = null) {
    const k = this.kinds[kind];
    if (!k) throw new Error(`No effect called ${kind}`);
    const r = this.random, much = this.calm ? Math.ceil(n / 3) : n;
    for (let i = 0; i < much && this.live < this._pool.length; i++) {
      const p = this._pool[this.live++];
      const way = (o?.way ?? k.way) + (r() - 0.5) * (o?.fan ?? k.fan);
      const speed = (k.speed[0] + (k.speed[1] - k.speed[0]) * r()) * (o?.speed ?? 1);
      const area = o?.area ?? 0;
      p.kind = k;
      p.x = x + (r() - 0.5) * area;
      p.y = y + (r() - 0.5) * (o?.areaY ?? 0);
      p.vx = Math.cos(way) * speed + (o?.vx ?? 0);
      p.vy = Math.sin(way) * speed + (o?.vy ?? 0);
      p.life = k.life[0] + (k.life[1] - k.life[0]) * r();
      p.t = 0;
      p.size = (k.size[0] + (k.size[1] - k.size[0]) * r()) * (o?.size ?? 1);
      p.spin = k.spin ? (r() - 0.5) * 2 * k.spin : 0;
      p.rot = k.spin ? r() * TAU : 0;
      p.phase = r() * TAU;
      p.still = false;
      p.tint = o?.tint || k.tint;
    }
  }

  /** A copy of an image that stays behind and fades, for a dash. */
  ghost(key, o, { tint = [0.5, 0.8, 1], alpha = 0.5, seconds = 0.25 } = {}) {
    if (this.calm) return;
    const g = this._ghosts[this._ghost];
    this._ghost = (this._ghost + 1) % this._ghosts.length;
    Object.assign(g.o, { src: null, flip: false, rot: 0, skew: 0, ox: 0.5, oy: 0.5 }, o);
    g.key = key;
    g.t = 0;
    g.life = seconds;
    g.alpha = alpha;
    g.flash[0] = tint[0];
    g.flash[1] = tint[1];
    g.flash[2] = tint[2];
    g.o.flash = g.flash;
    g.o.glow = 0.6;
  }

  /** `tiles` makes rain splash, sparks bounce and snow settle. `view` is `{ x, y, w, h }`, for weather. */
  step(dt, { tiles = null, view = null } = {}) {
    this.time += dt;
    for (const g of this._ghosts) g.t += dt;
    if (this.weather && view && !this.calm) this._sky(dt, view);
    const wind = this.weather?.wind || 0;
    for (let i = this.live - 1; i >= 0; i--) {
      const p = this._pool[i], k = p.kind;
      p.t += dt;
      const gone = p.t >= p.life || (view && k.hit && (p.y > view.y + view.h + 30 || p.x < view.x - 90 || p.x > view.x + view.w + 90));
      if (gone) {
        this._pool[i] = this._pool[--this.live];
        this._pool[this.live] = p;
        continue;
      }
      if (p.still) continue;
      const slow = Math.exp(-k.drag * dt);
      p.vx *= slow;
      p.vy = p.vy * slow + k.gravity * dt;
      const sway = k.sway ? Math.sin(this.time * 1.7 + p.phase) * k.sway : 0;
      const nx = p.x + (p.vx + sway + (k.hit ? wind : 0)) * dt, ny = p.y + p.vy * dt;
      p.rot += p.spin * dt;
      if (tiles && (k.bounce || k.hit) && wallAt(tiles, nx, ny)) {
        if (k.hit === 'splash') {
          p.t = p.life;
          if (this.random() < 0.35) this.emit('splash', p.x, p.y - 1, 2, { speed: 0.5, size: 0.7 });
        } else if (k.hit) {
          p.still = true;
          p.life = Math.min(p.life, p.t + 2.5);
        } else {
          if (wallAt(tiles, p.x, ny)) p.vy *= -k.bounce;
          else p.vx *= -k.bounce;
          p.vx *= 0.7;
        }
        continue;
      }
      p.x = nx;
      p.y = ny;
    }
  }

  _sky(dt, view) {
    const { kind, amount = 60 } = this.weather;
    const k = this.kinds[kind], fall = k.hit ? (k.speed[0] + k.speed[1]) / 2 : 0;
    // Enough each second to keep about `amount` on screen
    this._due += fall ? (dt * amount * fall) / view.h : (dt * amount) / ((k.life[0] + k.life[1]) / 2);
    while (this._due >= 1) {
      this._due -= 1;
      if (fall) this.emit(kind, view.x + view.w / 2, view.y - 12, 1, { area: view.w + 160 });
      else this.emit(kind, view.x + view.w / 2, view.y + view.h / 2, 1, { area: view.w, areaY: view.h });
    }
  }

  clear() {
    this.live = 0;
    for (const g of this._ghosts) g.t = g.life;
  }

  _look(p, o) {
    const k = p.kind, part = p.t / p.life, size = p.size * (1 + (k.grow - 1) * part);
    const fade = k.fade === 'both' ? Math.sin(part * Math.PI) : k.hit && !p.still ? 1 : 1 - part * part;
    o.w = size;
    o.h = k.shape === 'streak' ? Math.max(1, size * 0.35) : size;
    o.x = p.x - o.w / 2;
    o.y = p.y - o.h / 2;
    o.rot = k.turn ? Math.atan2(p.vy, p.vx) : p.rot;
    o.alpha = k.alpha * fade;
    o.tint = p.tint;
    o.add = Boolean(k.add);
    o.glow = k.glow || 0;
    o.src = this._src[k.shape];
  }

  /** Call between `stage.begin()` and `stage.end()`. All particles are one batch. */
  draw(stage) {
    for (const g of this._ghosts) {
      if (g.t >= g.life || !g.key) continue;
      g.o.alpha = g.alpha * (1 - g.t / g.life);
      stage.image(g.key, g.o);
    }
    const o = this._o;
    for (let i = 0; i < this.live; i++) {
      this._look(this._pool[i], o);
      stage.image('artery-fx', o);
    }
  }

  /** The same particles on a 2D canvas, for a game that paints its own. */
  paint(g, left = 0, top = 0) {
    const o = this._o;
    g.save();
    for (let i = 0; i < this.live; i++) {
      this._look(this._pool[i], o);
      const art = this._tint(o.tint), s = o.src;
      g.globalAlpha = o.alpha;
      g.globalCompositeOperation = o.add ? 'lighter' : 'source-over';
      const x = Math.round(o.x - left), y = Math.round(o.y - top), w = Math.max(1, Math.round(o.w)), h = Math.max(1, Math.round(o.h));
      if (!o.rot) {
        g.drawImage(art, s.x, s.y, s.w, s.h, x, y, w, h);
        continue;
      }
      g.translate(x + w / 2, y + h / 2);
      g.rotate(o.rot);
      g.drawImage(art, s.x, s.y, s.w, s.h, -w / 2, -h / 2, w, h);
      g.rotate(-o.rot);
      g.translate(-(x + w / 2), -(y + h / 2));
    }
    g.restore();
  }

  // A canvas can't tint, so each color is painted once and kept
  _tint(tint) {
    let c = this._tinted.get(tint);
    if (c) return c;
    this._art ||= shapes();
    c = document.createElement('canvas');
    c.width = this._art.width;
    c.height = this._art.height;
    const g = c.getContext('2d');
    g.drawImage(this._art, 0, 0);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = `rgb(${tint.map((v) => Math.round(v * 255)).join(' ')})`;
    g.fillRect(0, 0, c.width, c.height);
    this._tinted.set(tint, c);
    return c;
  }
}

/** Squash and stretch: `kick(1.3, 0.7)` on landing, then draw at `w * x, h * y` from the feet. */
export class ArterySquash {
  constructor({ stiff = 260, damp = 17 } = {}) {
    Object.assign(this, { stiff, damp, x: 1, y: 1, _vx: 0, _vy: 0 });
  }

  kick(x, y) {
    this.x = x;
    this.y = y;
    this._vx = this._vy = 0;
  }

  step(dt) {
    // In small parts, so a slow frame can't blow the spring up
    const n = Math.max(1, Math.ceil(dt * 120)), h = dt / n;
    for (let i = 0; i < n; i++) {
      this._vx += ((1 - this.x) * this.stiff - this._vx * this.damp) * h;
      this._vy += ((1 - this.y) * this.stiff - this._vy * this.damp) * h;
      this.x += this._vx * h;
      this.y += this._vy * h;
    }
  }
}
