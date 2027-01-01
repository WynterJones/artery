// Puts the game together. Artery's app shell runs the clock, the screens, saving and the pausing
// (../src/artery-app.js), and the files here are what make it this game:
//
//   game.js      the rules, and nothing else. No screen, no browser.
//   keep.js      who and what is where     the-keep.js  the walls, made from level/ by `just level`
//   view.js      how it looks              world.js, guards.js  what there is to see
//   hud.js       health and rounds         sound.js     everything you hear
//   controls.js  which key does what       run.js       one attempt, recorded
//   autoplay.js  where to go next, for the bot that plays it in the tests
import { ArteryApp, Mode, clockOf } from '../src/artery-app.js';
import { lookControls } from '../src/artery-controls.js';
import { autoplay } from './autoplay.js';
import { KEYS } from './controls.js';
import { Hud, icon } from './hud.js';
import { CHECKPOINTS, DOORS, KEY } from './keep.js';
import { Run } from './run.js';
import { Sound } from './sound.js';
import { View } from './view.js';

const LOCKED = { key: 'It needs a key', guardroom: 'Beat the guards first' };
const LOOK = { keyboard: 'WASD to walk, mouse to look', touch: 'Drag the right side to look' };
// The title looks across the guardroom and sways a little, so you see the light before you play
const TOUR = { x: -4.9, y: 1.5, z: -9.6, yaw: 0.55, pitch: 0.02 };

class Keep extends ArteryApp {
  constructor() {
    super({
      id: 'ember-keep', Run, Sound, confirm: 'interact', settings: { gore: true },
      totals: ['time', 'shots', 'hits'], // what Continue carries over, clock first
      boot: { initialStage: 'Lighting the lamps', tips: ['Crouch and they won\'t hear you', 'They see your flashlight before they see you', 'Step behind a pillar to reload'] },
      bot: () => autoplay(),
    });
    this.tour = { ...TOUR };
  }

  controls(hands) {
    return lookControls({ ...hands, actions: KEYS, aiming: () => this.game.p.aim });
  }

  async load() {
    this.hud = new Hud({ strip: this.el('hud'), sight: this.el('sight'), edge: this.el('edge') });
    this.el('icon').href = icon();
    this.view = await View.load(this.canvas, { calm: this.still, noise: (what, x, z) => this.sound.event(what, x, z, null, this.game) });
    return this.view.gl;
  }

  ready(game) { this.view.warm(game); }
  calm(on) { this.view.calm(on); }
  /** The pieces load behind the title, and only if you want them. */
  changed(name, on) { if (name === 'gore') this.view.bursting(on, () => this.game); }

  began(game) {
    this.view.reset(game);
    this.hud.reset();
  }

  heard(what, x, z, who) {
    const { game } = this;
    this.view.event(what, x, z, who, game);
    this.hud.event(what, who);
    this.sound.event(what, x, z, who, game);
    if (what === 'fire') this.input.rumble(0.45, 70);
    else if (what === 'hurt') this.input.rumble(0.9, 180);
    else if (what === 'locked') this.say(LOCKED[who.needs], 2);
    else if (what === 'key') this.say('Now get out', 2.5);
    else if (what === 'retry') this.began(game);
    else if (what === 'checkpoint') this.checkpoint(game.checkpoint);
  }

  draw(game, dt, alpha) {
    if (this.mode === Mode.Title) {
      this.tour.yaw = TOUR.yaw + (this.still ? 0 : Math.sin(performance.now() / 9000) * 0.16);
      this.view.draw(game, dt, 0, undefined, this.tour);
    } else this.view.draw(game, dt, this.playing ? alpha : 1, this.run.turn);
    this.sound.listen(game.p);
  }

  drawHud(game, dt) {
    this.hud.draw(game, dt, this.view.halfView, this.still);
    const near = game.focus();
    if (near === KEY) this.hint('{interact}  Take the key');
    else if (near) this.hint('{interact}  Open');
    else if (!game.ammo && !game.reload) this.hint('{reload}  Reload');
    else this.hint(game.time < 6 && !game.checkpoint ? LOOK[this.input.device] || 'Right stick to look' : '');
  }

  heat(game) { return game.heat(); }

  won() {
    const shots = this.total('shots');
    return `${clockOf(this.total('time'))}, ${shots ? Math.round((this.total('hits') / shots) * 100) : 0}% of shots hit`;
  }

  report(game) { return { tries: game.tries }; }
  inspect() { return { DOORS, CHECKPOINTS }; }
}

new Keep().start();
