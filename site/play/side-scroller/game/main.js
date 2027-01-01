// Puts the game together. Artery's app shell runs the clock, the screens, saving and the pausing
// (../src/artery-app.js), and the files here are what make it this game:
//
//   game.js      the rules, on top of Artery's own (../src/artery-platformer.js)
//   level.js     the levels, as maps you can read
//   view.js      how the place looks        pixels.js    the art, drawn in code
//   hud.js       hearts, coins and fires   sound.js     everything you hear
//   controls.js  keys, pad and touch       run.js       one attempt, recorded
//   autoplay.js  plays by itself, for the tests and behind the title
import { ArteryApp, clockOf } from '../src/artery-app.js';
import { moveControls } from '../src/artery-controls.js';
import { autoplay } from './autoplay.js';
import { KEYS } from './controls.js';
import { Hud } from './hud.js';
import { LEVELS } from './level.js';
import { Run } from './run.js';
import { Sound } from './sound.js';
import { View } from './view.js';

const RUMBLE = { stomp: [0.4, 80], bash: [0.4, 80], ignite: [0.5, 220] };

class Lamplighter extends ArteryApp {
  constructor() {
    super({
      id: 'night-lamp', Run, Sound, confirm: 'jump', keep: { coins: 0 },
      totals: ['seconds', 'coins', 'falls'], // what Continue carries over, clock first
      boot: { tips: ['Guards see you less in the dark', 'Fire gives you your hearts back', 'Hold jump to go higher'] },
      bot: autoplay,
      demo: true, // the title plays the game by itself
    });
  }

  controls(hands) { return moveControls({ ...hands, actions: KEYS, holds: ['jump'] }); }

  async load() {
    this.view = new View(this.canvas, { calm: this.still });
    this.hud = new Hud(this.el('hud'));
    this.el('icon').href = this.view.stage.textures.get('lantern').image.toDataURL();
    return this.view.stage.gl;
  }

  calm(on) { this.view.calm(on); }
  began(game) { if (!this.demo) this.say(game.room.level.name, 2.2); }
  remember(game) { this.view.before(game); }
  stepped(game, dt) { this.view.step(dt, game); }

  heard(what, x, y, who) {
    const { game } = this, { stage } = this.view, half = stage.viewW / 2, mine = who === game.hero;
    this.view.event(what, x, y, who);
    if (this.demo) return;
    this.sound.event(what, x, stage.camera.x + half, half, mine);
    if (what === 'hurt' && mine) this.input.rumble(0.8, 160);
    else if (RUMBLE[what]) this.input.rumble(...RUMBLE[what]);
    else if (what === 'enter') {
      this.say(game.room.level.name, 2.2);
      this.checkpoint(game.at);
    }
  }

  draw(game, dt, alpha) { this.view.draw(game, dt, alpha); }
  /** A hard hit holds the whole game still for a moment. */
  rate() { return this.view.rate; }
  heat(game) { return game.room.crowd.tension; }

  drawHud(game) {
    this.hud.draw(game, this.total('coins'));
    const at = game.hero.x / 16;
    this.hint(game.room.level.signs?.findLast(([from, to]) => at >= from && at < to)?.[2]);
  }

  won() {
    const { state } = this.save, coins = this.total('coins');
    state.coins = Math.max(state.coins, coins);
    return `${clockOf(this.total('seconds'))}, ${coins} coins, ${this.total('falls')} hearts lost`;
  }

  bestWords(best) { return `${super.bestWords(best)}, ${this.save.state.coins} coins`; }
  report(game) { return { falls: game.falls }; }
  inspect() { return { LEVELS }; }
}

new Lamplighter().start();
