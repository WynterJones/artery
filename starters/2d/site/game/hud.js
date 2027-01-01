// The strip along the top: your hearts, the fires, and your coins. It's only drawn again when one changes.
import { write } from '../src/artery-lettering.js';
import { HEARTS } from './game.js';
import { icons } from './pixels.js';

export class Hud {
  constructor(canvas) {
    this.canvas = canvas;
    this.art = icons();
    this.shown = '';
  }

  draw({ hearts, room }, coins) {
    const { lit } = room, all = room.beacons.length, now = `${hearts} ${coins} ${lit} ${all}`;
    if (now === this.shown) return;
    this.shown = now;
    const { canvas, art } = this, g = canvas.getContext('2d');
    canvas.setAttribute('aria-label', `${hearts} of ${HEARTS} hearts, ${coins} coins, ${lit} of ${all} fires lit`);
    g.clearRect(0, 0, canvas.width, canvas.height);
    for (let i = 0; i < HEARTS; i++) g.drawImage(art, i < hearts ? 0 : 10, 0, 10, 10, 1 + i * 11, 1, 10, 10);
    for (let i = 0; i < all; i++) {
      g.globalAlpha = i < lit ? 1 : 0.3;
      g.drawImage(art, 30, 0, 10, 10, 40 + i * 10, 1, 10, 10);
    }
    g.globalAlpha = 1;
    g.drawImage(art, 20, 0, 10, 10, 44 + all * 10, 1, 10, 10);
    write(g, String(coins), 56 + all * 10, 3, '#ffe9b0');
  }
}
