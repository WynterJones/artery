// What's drawn over the picture: your health and rounds, the sight, and the edges of the screen that
// tell you where trouble is. Each one is redrawn only when something in it changes.
import { HEALTH, ROUNDS } from './game.js';
import { KINDS } from './keep.js';

const art = {
  heart: ['.oo.oo.', 'orrorro', 'orwrrro', 'orrrrro', '.orrro.', '..oro..', '...o...'],
  round: ['.o.', 'obo', 'obo', 'oyo', 'oyo', 'oyo', 'ooo'],
  key: ['.ooo.......', 'oyyyoooooo.', 'oyoyyyyyyyo', 'oyyyooyoyoo', '.ooo..o.o..'],
};
const COLORS = { o: '#14101c', r: '#d8423a', w: '#ffb8a0', b: '#ffe9b0', y: '#e0a03f' };
const BARS = 20; // the health bar is this many pixels long

function stamp(g, rows, x, y, color) {
  rows.forEach((row, cy) => [...row].forEach((c, cx) => {
    if (c === '.') return;
    g.fillStyle = color || COLORS[c];
    g.fillRect(x + cx, y + cy, 1, 1);
  }));
}

export class Hud {
  /** `strip`, `sight` and `edge` are canvases. */
  constructor({ strip, sight, edge }) {
    Object.assign(this, { strip, sight, edge });
    this.drawn = { hp: -1, ammo: -1, key: null, busy: null };
    this.cross = NaN;
    this.mark = this.pain = 0;
    this.threats = new Map();
    this.clean = false;
    this.glow = patch([0, 'rgb(255 110 50 / 0.95)'], [1, 'rgb(255 60 30 / 0)']);
    this.blood = patch([0.5, 'rgb(150 20 20 / 0)'], [1, 'rgb(150 20 20 / 1)']);
  }

  reset() {
    this.threats.clear();
    this.mark = this.pain = 0;
  }

  event(what, who) {
    if (what === 'warn') {
      const { wind } = KINDS[who.kind].attack;
      this.threats.set(who.id, { who, left: wind, all: wind });
    } else if (what === 'hit' || what === 'down') { this.mark = 0.16; this.killed = what === 'down'; }
    else if (what === 'hurt') this.pain = 1;
    if (who && (what === 'shot' || what === 'swing' || what === 'down')) this.threats.delete(who.id);
  }

  /** `half` is half the width of the view in radians: a threat past that is off the screen. */
  draw(game, dt, half, calm) {
    this.#strip(game);
    this.#sight(game, dt);
    this.#edges(game, dt, half, calm);
  }

  #strip({ hp, ammo, key, reload }) {
    const was = this.drawn, busy = reload > 0;
    if (hp === was.hp && ammo === was.ammo && key === was.key && busy === was.busy) return;
    Object.assign(was, { hp, ammo, key, busy });
    const g = this.strip.getContext('2d'), bar = Math.ceil((Math.max(0, hp) / HEALTH) * BARS);
    this.strip.setAttribute('aria-label', `${hp} health, ${busy ? 'reloading' : `${ammo} of ${ROUNDS} rounds`}${key ? ', you have the key' : ''}`);
    g.clearRect(0, 0, this.strip.width, this.strip.height);
    stamp(g, art.heart, 0, 0);
    g.fillStyle = COLORS.o, g.fillRect(9, 1, BARS + 2, 5);
    g.fillStyle = '#4a2230', g.fillRect(10, 2, BARS, 3);
    g.fillStyle = hp > 35 ? '#d8423a' : '#ff7a4a', g.fillRect(10, 2, bar, 3);
    for (let i = 0; i < ROUNDS; i++) {
      g.globalAlpha = i < ammo && !busy ? 1 : 0.28;
      stamp(g, art.round, 36 + i * 4, 0);
    }
    g.globalAlpha = 1;
    if (key) stamp(g, art.key, 72, 1);
  }

  // Four ticks that open up while you move and close when you aim, and a cross when you hit somebody
  #sight({ p, over }, dt) {
    this.mark = Math.max(0, this.mark - dt);
    const gap = Math.round(3 + Math.min(4, p.pace) * 1.2 * (1 - p.aim)), off = over || p.aim > 0.9 && !this.mark;
    const cross = off ? -1 : gap * 4 + (this.mark > 0 ? 2 : 0) + (this.killed ? 1 : 0);
    if (cross === this.cross) return;
    this.cross = cross;
    const c = this.sight, g = c.getContext('2d'), m = (c.width - 1) / 2;
    g.clearRect(0, 0, c.width, c.height);
    if (off) return;
    for (const [fill, grow] of [['rgb(20 16 28 / 0.7)', 1], ['#ffe9b0', 0]]) {
      g.fillStyle = fill;
      g.fillRect(m - gap - 3 - grow, m - grow, 3 + grow * 2, 1 + grow * 2);
      g.fillRect(m + gap + 1 - grow, m - grow, 3 + grow * 2, 1 + grow * 2);
      g.fillRect(m - grow, m + gap + 1 - grow, 1 + grow * 2, 3 + grow * 2);
      g.fillRect(m - grow, m - gap - 3 - grow, 1 + grow * 2, 3 + grow * 2);
    }
    if (!this.mark) return;
    g.fillStyle = this.killed ? '#ff5a3c' : '#fff6d8';
    for (let i = 2; i < 6; i++) for (const [x, y] of [[i, i], [-i, i], [i, -i], [-i, -i]]) g.fillRect(m + x, m + y, 1, 1);
  }

  // Red from the side an attack is coming from, and all round when you're hit. It stays out of the
  // middle, and a guard you can already see doesn't need one.
  #edges({ p, hp, over }, dt, half, calm) {
    this.pain = Math.max(0, this.pain - dt * 1.8);
    const c = this.edge, g = c.getContext('2d'), w = innerWidth >> 3, h = innerHeight >> 3;
    const round = Math.max(over ? 0 : 0.45 - hp / 80, this.pain * (calm ? 0.35 : 0.6));
    if (round <= 0 && !this.threats.size) {
      if (!this.clean) g.clearRect(0, 0, c.width, c.height);
      this.clean = true;
      return;
    }
    this.clean = false;
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    else g.clearRect(0, 0, w, h);
    if (round > 0) {
      g.globalAlpha = Math.min(1, round);
      g.drawImage(this.blood, 0, 0, w, h);
    }
    for (const [id, t] of this.threats) {
      t.left -= dt;
      if (t.left < -0.1) { this.threats.delete(id); continue; }
      const turn = Math.atan2(t.who.x - p.x, p.z - t.who.z) - p.yaw, angle = Math.atan2(Math.sin(turn), Math.cos(turn));
      if (Math.abs(angle) < half * 0.9) continue;
      // Ahead is the top of the screen and behind you is the bottom. It grows until the attack lands
      const size = Math.min(w, h) * (0.3 + 0.25 * (1 - Math.max(0, t.left) / t.all));
      g.globalAlpha = 1;
      g.drawImage(this.glow, w / 2 + Math.sin(angle) * w * 0.56 - size, h / 2 - Math.cos(angle) * h * 0.56 - size, size * 2, size * 2);
    }
    g.globalAlpha = 1;
  }
}

// A round patch of color, painted once and stretched to fit
function patch(...stops) {
  const c = document.createElement('canvas'), g = (c.width = c.height = 64, c.getContext('2d')), round = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (const [at, color] of stops) round.addColorStop(at, color);
  g.fillStyle = round;
  g.fillRect(0, 0, 64, 64);
  return c;
}

/** A small picture for the browser tab, until you've painted one. */
export function icon() {
  const c = document.createElement('canvas'), g = (c.width = c.height = 16, c.getContext('2d'));
  g.fillStyle = COLORS.o;
  g.fillRect(0, 0, 16, 16);
  stamp(g, art.key, 2, 5);
  return c.toDataURL();
}
