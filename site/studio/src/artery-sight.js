// What a first-person game draws over the picture to tell you how it's going: the sight, the cross when you
// hit somebody, and the edges of the screen, which glow on the side an attack is coming from and go red when
// you're hurt. Two small canvases, each redrawn only when something in it changes.
//   const sight = new Sight({ sight: canvasInTheMiddle, edge: canvasOverEverything })
//   sight.warn(foe.id, foe, 0.9)      an attack that lands in 0.9 seconds
//   sight.struck(true)                you hit somebody, and they're down
//   sight.draw(player, dt, { half: engine.halfView, calm, health: 0.6, over })

const SHOWN = 0.16; // seconds the cross stays up

/** Which way something is from where you're looking, in radians. 0 is straight ahead and positive is to your right. */
export function sideOf(player, at) {
  const turn = Math.atan2(at.x - player.x, player.z - at.z) - player.yaw;
  return Math.atan2(Math.sin(turn), Math.cos(turn));
}

/** A round patch of color, painted once and stretched to fit. Each stop is `[how far out, color]`. */
export function patch(...stops) {
  const c = document.createElement('canvas'), g = (c.width = c.height = 64, c.getContext('2d')), round = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (const [at, color] of stops) round.addColorStop(at, color);
  g.fillStyle = round;
  g.fillRect(0, 0, 64, 64);
  return c;
}

export class Sight {
  /** `sight` is a small square canvas with an odd width. `edge` covers the picture and is resized to an eighth of it. */
  constructor({ sight, edge, colors = {} }) {
    const { line = '#ffe9b0', back = 'rgb(20 16 28 / 0.7)', hit = '#fff6d8', down = '#ff5a3c' } = colors;
    Object.assign(this, { sight, edge, colors: { line, back, hit, down } });
    this.glow = patch([0, 'rgb(255 110 50 / 0.95)'], [1, 'rgb(255 60 30 / 0)']);
    this.blood = patch([0.5, 'rgb(150 20 20 / 0)'], [1, 'rgb(150 20 20 / 1)']);
    /** Attacks on their way, by id. */
    this.threats = new Map();
    this.cross = NaN;
    this.clean = false;
    this.reset();
  }

  /** A new run: nothing's coming and nothing hurts. */
  reset() {
    this.threats.clear();
    this.mark = this.pain = 0;
    this.killed = false;
  }

  /** Something at `who` (anything with x and z, read every frame) hits in this many seconds. */
  warn(id, who, seconds) { this.threats.set(id, { who, left: seconds, all: seconds }); }

  /** It landed, or whoever it was is gone. */
  clear(id) { this.threats.delete(id); }

  /** You hit somebody. */
  struck(killed = false) { this.mark = SHOWN, this.killed = killed; }

  /** You were hit. */
  hurt() { this.pain = 1; }

  /**
   * Once per picture. `half` is half the width of the view in radians: what's past that is off the screen and
   * needs a warning. `health` is 0 to 1, and the edges redden as it runs out.
   */
  draw(player, dt, { half = 0.7, calm = false, health = 1, over = false, hidden = false } = {}) {
    this.mark = Math.max(0, this.mark - dt);
    this.pain = Math.max(0, this.pain - dt * 1.8);
    this.#ticks(player, over || hidden);
    this.#edges(player, dt, half, calm, over ? 0 : 0.45 - health * 1.25);
  }

  // Four ticks that open up while you move and close when you aim, and a cross when you hit somebody
  #ticks({ pace = 0, aim = 0 }, over) {
    const gap = Math.round(3 + Math.min(4, pace) * 1.2 * (1 - aim)), off = over || (aim > 0.9 && !this.mark);
    const cross = off ? -1 : gap * 4 + (this.mark > 0 ? 2 : 0) + (this.killed ? 1 : 0);
    if (cross === this.cross) return;
    this.cross = cross;
    const c = this.sight, g = c.getContext('2d'), m = (c.width - 1) / 2, { line, back, hit, down } = this.colors;
    g.clearRect(0, 0, c.width, c.height);
    if (off) return;
    for (const [fill, grow] of [[back, 1], [line, 0]]) {
      g.fillStyle = fill;
      g.fillRect(m - gap - 3 - grow, m - grow, 3 + grow * 2, 1 + grow * 2);
      g.fillRect(m + gap + 1 - grow, m - grow, 3 + grow * 2, 1 + grow * 2);
      g.fillRect(m - grow, m + gap + 1 - grow, 1 + grow * 2, 3 + grow * 2);
      g.fillRect(m - grow, m - gap - 3 - grow, 1 + grow * 2, 3 + grow * 2);
    }
    if (!this.mark) return;
    g.fillStyle = this.killed ? down : hit;
    for (let i = 2; i < 6; i++) for (const [x, y] of [[i, i], [-i, i], [i, -i], [-i, -i]]) g.fillRect(m + x, m + y, 1, 1);
  }

  // It stays out of the middle, and somebody you can already see doesn't need a warning
  #edges(player, dt, half, calm, low) {
    const c = this.edge, g = c.getContext('2d'), w = innerWidth >> 3, h = innerHeight >> 3;
    const round = Math.max(low, this.pain * (calm ? 0.35 : 0.6));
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
      const side = sideOf(player, t.who);
      if (Math.abs(side) < half * 0.9) continue;
      // Ahead is the top of the screen and behind you is the bottom. It grows until the attack lands
      const size = Math.min(w, h) * (0.3 + 0.25 * (1 - Math.max(0, t.left) / t.all));
      g.globalAlpha = 1;
      g.drawImage(this.glow, w / 2 + Math.sin(side) * w * 0.56 - size, h / 2 - Math.cos(side) * h * 0.56 - size, size * 2, size * 2);
    }
    g.globalAlpha = 1;
  }
}
