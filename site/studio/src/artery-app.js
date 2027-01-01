// Everything round a game that isn't the game: loading, the title, pause and settings, saving, Continue, a
// steady clock, keys, pads and thumbs, pausing when you look away, and the numbers the tests read. Your
// rules, your picture and your sounds plug into it, so every game starts, stops and saves the same way.
//
//   class MyGame extends ArteryApp {
//     constructor() { super({ id: 'my-game', Run, totals: ['time', 'coins'] }); }
//     controls(hands) { return moveControls({ ...hands, actions: KEYS, holds: ['jump'] }); }
//     async load() { this.view = new View(this.canvas); return this.view.engine.stage.gl; }
//     remember(game) { this.view.before(game); }        // just before a step: keep where everybody was
//     stepped(game, dt) { this.view.step(dt, game); }   // just after it: move sparks, water and the camera
//     draw(game, dt, alpha) { this.view.draw(game, dt, alpha); }
//     heard(what, x, y, who) { this.view.event(what, x, y, who); }
//   }
//   new MyGame().start();
//
// `Run` comes from artery-run.js, and its game also needs `won`. The page needs a canvas with the id `gl` and the
// screens from artery-menus.js, called title, pause, won and lost. These are filled in when they're there:
// #name the title, #continue and #best on it, #score on the ending, #sign one line over the game, #pause a
// button, #touch the thumb controls. Anything marked `data-playing` only shows while you play.
import { ArteryBootLoader } from './artery-loader.js?v=451007a2f7';
import { ArteryFixedClock } from './artery-clock.js?v=451007a2f7';
import { ArteryFrameHealth } from './artery-perf.js?v=451007a2f7';
import { ArterySaveManager } from './artery-save.js?v=451007a2f7';
import { GameSound } from './artery-sound.js?v=451007a2f7';
import { dress, label } from './artery-lettering.js?v=451007a2f7';
import { Menus } from './artery-menus.js?v=451007a2f7';
import { onPress } from './artery-touch.js?v=451007a2f7';

export const Mode = Object.freeze({ Title: 'title', Play: 'play', Pause: 'pause', Over: 'over' });

const LOOK = { engineLabel: 'Made with Artery', initialStage: 'Loading', brandBasePath: './assets/brand', accent: '#e0893f', accentBright: '#ffd766', highlight: '#ffe9b0' };
const MOVE = { keyboard: 'WASD or arrows', touch: 'Stick' };
const TICK = 1 / 60;

/** Seconds as people say them: 1:07. */
export const clockOf = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

export class ArteryApp {
  #pausedAt = -1;
  #previous = 0;
  #held = 0; // seconds the line on screen still has to itself
  #words = '';
  #device = null;
  #boot = null;

  /**
   * `totals` are the game's own numbers that Continue carries over. The first is its clock, in seconds, and the least of
   * it is the best time. `keep` is anything else you save, with its value in a new save. `bot()` returns `(game, send)`,
   * which plays by itself for the tests, and behind the title too if you ask for `demo`. `confirm` is the action that
   * presses a menu button on a controller. `boot` is how the loading screen looks, and its `tips`.
   */
  constructor({ id, Run, Sound = GameSound, totals = ['time'], keep = {}, settings = {}, bot = null, demo = false, confirm = '', boot = {}, catchUp = 120 }) {
    if (!id || !Run) throw new TypeError('ArteryApp needs an id and a Run');
    Object.assign(this, { Run, bot, totals, confirmWith: confirm, demoTitle: demo, ownSettings: settings, bootLook: boot });
    this.fresh = Object.freeze(Object.fromEntries(totals.map((name) => [name, 0])));
    this.mode = Mode.Title;
    /** True while the title is playing the game by itself. */
    this.demo = false;
    this.run = this.pilot = this.health = null;
    this.before = this.fresh;
    this.save = new ArterySaveManager({ gameId: id, defaults: { reached: 0, before: this.fresh, best: 0, ...keep, settings: {} } });
    this.sound = new Sound({ save: this.save });
    this.clock = new ArteryFixedClock({ maxCatchUpMs: catchUp });
  }

  // --- What your game fills in. Only the first two have to be there ---

  /** Return controls from artery-controls.js. `hands` is most of what they ask for. */
  controls() { throw new Error('Your game needs controls()'); }
  /** Make the picture and load what it needs. Return its WebGL context, and slow frames get counted. */
  async load() { throw new Error('Your game needs load()'); }
  /** Once, when the title is up. A good time for anything that can arrive late. */
  ready() {}
  /** A new run is about to start. `this.demo` says if it's only the title's. */
  began() {}
  /** Just before and after each tick of the rules. */
  remember() {}
  stepped() {}
  /** The game's `on`. */
  heard() {}
  /** Every frame, whatever's on screen. `dt` is 0 while it's paused. */
  draw() {}
  /** Every frame you're playing: the numbers on top, and `this.hint(words)` for a line of help. */
  drawHud() {}
  /** Under 1 slows the game down for a moment, for a hit that lands hard. */
  rate() { return 1; }
  /** How tense the music is while you play, 0 to 1. */
  heat() { return 0; }
  /** A setting of your own changed. `calm` is the motion setting, turned round. */
  changed() {}
  calm() {}
  /** You won. Put anything of yours in `this.save.state`, and return the line under the heading. */
  won() { return clockOf(this.total(this.totals[0])); }
  /** What the title says about your best time. */
  bestWords(best) { return `Best ${clockOf(best)}`; }
  /** Numbers for the playtests, where lower is better, and things for tests to reach through __GAME__. */
  report() { return {}; }
  inspect() { return {}; }
  /** How words get on the page. Both use the letters in artery-lettering.js. */
  label(el, words) { label(el, words); }
  dress(el, words) { dress(el, words); }

  // --- What your game can use ---

  get game() { return this.run?.game ?? null; }
  get playing() { return this.mode === Mode.Play; }
  get still() { return !this.menus.settings.motion; }
  el(id) { return document.getElementById(id); }

  /** One of `totals`, over the whole run, including the part before Continue. */
  total(name) { return (this.before[name] ?? 0) + this.game[name]; }

  /** You got somewhere. Continue starts at `from` with the totals so far. */
  checkpoint(from) {
    if (this.demo) return; // the title playing by itself is nobody's progress
    const { state } = this.save;
    state.reached = from;
    state.before = Object.fromEntries(this.totals.map((name) => [name, this.total(name)]));
    this.save.markDirty('checkpoint');
    this.save.flush('checkpoint');
  }

  /** Put a line up for some seconds. `{jump}` becomes the key, button or thumb that jumps. */
  say(words, seconds = 2) {
    this.#held = words ? seconds : 0;
    this.#show(words);
  }

  /** The line that's up when nothing else has to be said. Call it every frame if you like. */
  hint(words) {
    if (this.#held <= 0) this.#show(words || '');
  }

  #show(words) {
    const { device } = this.input;
    if (words === this.#words && device === this.#device) return;
    this.#words = words;
    this.#device = device;
    const sign = this.el('sign');
    if (!sign) return;
    sign.hidden = !words;
    if (words) this.label(sign, words.replace(/\{(\w+)\}/g, (_, name) => this.glyph(name)));
  }

  /** What a player calls an action on the device they're holding. */
  glyph(name) {
    return name === 'move' ? MOVE[this.input.device] || 'Left stick' : this.input.getGlyph(name);
  }

  // --- Starting, stopping and everything between ---

  /** Start a run from checkpoint or level `from`. */
  begin(from = 0, demo = false) {
    const asked = new URLSearchParams(location.search).get('seed');
    const seed = asked === null || demo ? (Math.random() * 2 ** 32) >>> 0 : asked >>> 0;
    this.demo = demo;
    this.run = null; // whatever a game says while it's being made is nobody's business yet
    this.run = new this.Run({ seed, from, on: (...what) => this.run && this.heard(...what) });
    this.pilot = demo && this.bot ? this.bot() : null;
    this.before = from ? this.save.state.before : this.fresh;
    this.clock.reset(performance.now());
    this.input.releaseKeys();
    this.say('');
    this.began(this.game);
  }

  /** Change what's going on, and the screen that's up. The attribute is for style sheets and tests. */
  to(mode, screen = mode) {
    const playing = mode === Mode.Play;
    this.mode = mode;
    document.body.dataset.mode = mode;
    for (const el of document.querySelectorAll('[data-playing]')) el.hidden = !playing;
    if (playing) {
      this.menus.show(null);
      this.#device = null; // the keys may have changed
      this.clock.resume(performance.now());
      this.pad.lock?.();
    } else {
      this.input.releaseKeys();
      this.menus.show(screen);
      this.pad.unlock?.();
      if (mode !== Mode.Title) this.clock.pause();
    }
    this.health?.skip();
  }

  /** Back to the title. */
  title() {
    this.begin(0, this.demoTitle && !!this.bot);
    const { reached, best } = this.save.state, words = this.el('best');
    if (this.el('continue')) this.el('continue').hidden = !reached;
    if (words) {
      words.hidden = !best;
      if (best) this.label(words, this.bestWords(best));
    }
    this.to(Mode.Title);
  }

  /** A menu button that doesn't name a screen. Add your own, and call this for the rest. */
  go(name) {
    this.sound.start();
    if (name === 'play' || name === 'continue') {
      this.begin(name === 'play' ? 0 : this.save.state.reached);
      this.to(Mode.Play);
    } else if (name === 'resume') this.to(Mode.Play);
    else if (name === 'retry') {
      this.run.send('retry');
      this.to(Mode.Play);
    } else if (name === 'quit') this.title();
  }

  #press(name, at) {
    if (name === 'pause') {
      // A pad and a key can report the same press
      if (at === this.#pausedAt) return;
      this.#pausedAt = at;
      if (this.playing) this.to(Mode.Pause);
      else if (!this.menus.back() && this.mode === Mode.Pause) this.to(Mode.Play);
    } else if (this.playing) {
      if (this.Run.presses.includes(name)) this.clock.input(name, [], at);
    } else if (name === this.confirmWith) this.menus.confirm();
  }

  #change(name, on) {
    if (name === 'sound') this.sound.setSound(on);
    else if (name === 'music') this.sound.setMusic(on);
    else if (name === 'motion') {
      document.body.classList.toggle('calm', !on);
      if (this.health) this.calm(!on);
    } else if (this.health) this.changed(name, on);
  }

  #ended() {
    const { won } = this.game;
    if (won) {
      const { state } = this.save, time = this.total(this.totals[0]), words = this.won(this.game), score = this.el('score');
      state.best = state.best ? Math.min(state.best, time) : time;
      state.reached = 0;
      this.save.markDirty('won');
      this.save.flush('won');
      if (score) this.label(score, words);
    }
    this.to(Mode.Over, won ? 'won' : 'lost');
  }

  #tick(inputs) {
    const { run, game } = this;
    this.remember(game);
    if (this.pilot) this.pilot(game, run.send);
    else {
      run.hold(this.pad.read());
      for (const { name } of inputs) run.send(name);
    }
    game.step();
    this.stepped(game, TICK);
    if (game.over && !this.demo) this.#ended();
  }

  #frame = (now) => {
    const dt = Math.min(0.08, Math.max(0, (now - this.#previous) / 1000));
    this.#previous = now;
    this.health.frame(now);
    this.input.poll();
    if (this.menus.at) this.menus.poll();
    if (this.playing || (this.demo && this.mode === Mode.Title)) this.clock.advance(now, (_, inputs) => this.#tick(inputs));
    if (this.demo && this.game.over) this.begin(0, true);
    this.draw(this.game, this.mode === Mode.Pause ? 0 : dt, this.clock.alpha);
    this.clock.setRate(this.rate(), now);
    this.sound.tension(this.playing ? this.heat(this.game) : 0);
    if (this.playing) {
      if (this.#held > 0 && (this.#held -= dt) <= 0) this.#show('');
      this.drawHud(this.game, dt);
    }
    this.input.endFrame();
    requestAnimationFrame(this.#frame);
  };

  // --- Go ---

  /** Load, show the title and run. If the picture can't be made, the loading screen says so. */
  async start() {
    try {
      await this.#start();
    } catch (e) {
      console.error(e);
      this.#boot?.fail("This browser can't run WebGL2");
    }
  }

  async #start() {
    const { save } = this;
    this.canvas = this.el('gl');
    this.#boot = ArteryBootLoader.attach({ ...LOOK, title: document.title, saveManager: save, ...this.bootLook });
    const press = (name, at) => this.#press(name, at);
    // A pad whose battery died. This has to be added before the input's own listener, which forgets you were using one
    addEventListener('gamepaddisconnected', () => ['xbox', 'dualsense'].includes(this.input?.device) && this.playing && this.to(Mode.Pause));
    this.pad = this.controls({
      canvas: this.canvas, save, press,
      look: (yaw, pitch) => this.run.look(yaw, pitch),
      playing: () => this.playing,
    });
    this.input = this.pad.input;
    this.menus = new Menus({
      input: this.input, save, label: (el, words) => this.label(el, words),
      go: (name, event) => this.go(name, event), change: (name, on) => this.#change(name, on),
      settings: { sound: true, music: true, motion: !matchMedia('(prefers-reduced-motion: reduce)').matches, ...this.ownSettings },
    });
    if (this.el('name')) this.dress(this.el('name'), document.title);
    const gl = await this.load();
    this.health = new ArteryFrameHealth({ gl });
    this.calm(this.still);
    this.#listen(press);
    this.title();
    this.#expose();
    this.#previous = performance.now();
    requestAnimationFrame(this.#frame);
    this.ready(this.game);
    for (const name of Object.keys(this.ownSettings)) this.changed(name, this.menus.settings[name]);
    await this.#boot.finish('Ready');
    this.health.reset();
    // The title cards had the focus until now, unless the player has already moved about the menu
    if (this.mode === Mode.Title && !this.menus.screens.get(this.menus.at)?.contains(document.activeElement)) this.menus.show('title');
  }

  #listen(press) {
    const away = () => this.playing && this.to(Mode.Pause);
    if (this.el('touch')) this.input.mountTouchDeck(this.el('touch'));
    if (this.el('pause')) onPress(this.el('pause'), (e) => press('pause', e.timeStamp));
    addEventListener('pointerdown', () => this.sound.start(), { once: true });
    addEventListener('blur', away);
    // The browser gives the pointer back on Escape, and that's a pause too
    document.addEventListener('pointerlockchange', () => !document.pointerLockElement && away());
    document.addEventListener('visibilitychange', () => {
      this.health.skip();
      if (document.hidden) away();
    });
    document.addEventListener('click', (e) => e.target.closest('[data-screen] button') && this.sound.press());
  }

  // For artery-playtest. Lower is better for every number, and `replay` plays the run back
  #expose() {
    const app = this;
    window.__ARTERY_PLAYTEST__ = () => {
      const { p95, stallCount, textureMB } = this.health.report();
      return { p95, stalls: stallCount, textureMB, ...this.report(this.game), replay: this.run.token() };
    };
    window.__GAME__ = {
      get run() { return app.run; }, get before() { return app.before; }, get mode() { return app.mode; }, get view() { return app.view; },
      save: this.save, input: this.input, app, ...this.inspect(),
      /** Hand the controls to the bot, in the middle of a real game. */
      auto: (on = true) => { this.pilot = on ? this.bot() : null; },
      /** Play on without waiting for it, until `done(game)` says so. */
      ahead: (done, seconds = 150) => {
        for (let i = 0; i < seconds * 60 && !done(this.game) && !this.game.over; i++) this.#tick([]);
      },
      begin: (from, demo) => this.begin(from, demo),
    };
  }
}
