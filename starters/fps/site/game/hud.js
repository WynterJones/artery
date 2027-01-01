// What's drawn over the picture: your health and rounds. The sight, and the edges of the screen that tell you
// where trouble is, are Artery's (../src/artery-sight.js).
import { Sight } from '../src/artery-sight.js';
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
    this.strip = strip;
    this.sight = new Sight({ sight, edge });
    this.drawn = { hp: -1, ammo: -1, key: null, busy: null };
  }

  reset() { this.sight.reset(); }

  event(what, who) {
    if (what === 'warn') this.sight.warn(who.id, who, KINDS[who.kind].attack.wind);
    else if (what === 'hit' || what === 'down') this.sight.struck(what === 'down');
    else if (what === 'hurt') this.sight.hurt();
    if (who && (what === 'shot' || what === 'swing' || what === 'down')) this.sight.clear(who.id);
  }

  /** `half` is half the width of the view in radians: a threat past that is off the screen. */
  draw(game, dt, half, calm) {
    this.#strip(game);
    this.sight.draw(game.p, dt, { half, calm, health: game.hp / HEALTH, over: game.over });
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
}

/** A small picture for the browser tab, until you've painted one. */
export function icon() {
  const c = document.createElement('canvas'), g = (c.width = c.height = 16, c.getContext('2d'));
  g.fillStyle = COLORS.o;
  g.fillRect(0, 0, 16, 16);
  stamp(g, art.key, 2, 5);
  return c.toDataURL();
}
