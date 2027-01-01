// Puts the game together: the clock, the screens, the controls, the picture and the sound.
//
//   game.js      the rules, and nothing else. No screen, no browser.
//   level.js     the levels, typed as pictures
//   view.js      everything you see         pixels.js    the art, painted in code until yours is ready
//   sound.js     everything you hear        controls.js  keys, pad and touch
//   run.js       one attempt, recorded      autoplay.js  plays by itself, for the title and the tests
import { ArteryBootLoader } from '../src/artery-loader.js';
import { ArteryFixedClock } from '../src/artery-clock.js';
import { ArteryFrameHealth } from '../src/artery-perf.js';
import { ArterySaveManager } from '../src/artery-save.js';
import { onPress } from '../src/artery-touch.js';
import { Autoplay, drive } from './autoplay.js';
import { controls } from './controls.js';
import { HEARTS, Phase } from './game.js';
import { dress, label, write } from './lettering.js';
import { LEVELS } from './level.js';
import { Menus } from './menu.js';
import { icons } from './pixels.js';
import { Run } from './run.js';
import { Sound } from './sound.js';
import { View } from './view.js';

const Mode = Object.freeze({ Title: 'title', Play: 'play', Pause: 'pause', Over: 'over' });
const $ = (id) => document.getElementById(id);
const asked = new URLSearchParams(location.search).get('seed');
const NEW = Object.freeze({ seconds: 0, coins: 0, falls: 0 });

const save = new ArterySaveManager({ gameId: 'night-lamp', defaults: { reached: 0, before: NEW, best: 0, coins: 0, settings: {} } });
const boot = ArteryBootLoader.attach({
  title: document.title, saveManager: save, brandBasePath: './assets/brand', engineLabel: 'Made with Artery', initialStage: 'Loading',
  accent: '#e0893f', accentBright: '#ffd766', highlight: '#ffe9b0', tips: ['Guards see you less in the dark', 'Fire gives you your hearts back', 'Hold jump to go higher'],
});
const clock = new ArteryFixedClock({ maxCatchUpMs: 120 });
const sound = new Sound(save);
let mode = Mode.Title, view = null, run = null, pilot = null, demo = false, previous = 0, before = NEW, entered = -9, health = null, pausedAt = -1;

const pad = controls({ save, press });
const { input } = pad;
const menus = new Menus({
  input, save, go, change, label,
  settings: { sound: true, music: true, motion: !matchMedia('(prefers-reduced-motion: reduce)').matches },
});

// --- Starting, stopping and everything between ---

function change(name, on) {
  if (name === 'sound') sound.setSound(on);
  else if (name === 'music') sound.setMusic(on);
  else if (name === 'motion') {
    document.body.classList.toggle('calm', !on);
    view?.calm(!on);
  }
}

// Continue picks up the time, coins and lost hearts from before, so a best time is always a whole run
const total = (name) => before[name] + run.game[name];

function begin(from, show = false) {
  demo = show;
  const seed = asked === null || demo ? (Math.random() * 2 ** 32) >>> 0 : asked >>> 0;
  run = new Run({ seed, from, on: heard });
  pilot = demo ? new Autoplay() : null;
  before = from ? save.state.before : NEW;
  clock.reset(performance.now());
  input.releaseKeys();
  entered = 0;
}

// Attribute first, so the style sheet and the tests both know where you are
function to(next, screen = next) {
  mode = next;
  document.body.dataset.mode = next;
  $('hud').hidden = $('pause').hidden = next !== Mode.Play;
  $('touch').hidden = next !== Mode.Play;
  if (next === Mode.Play) { menus.show(null); shown.sign = undefined; clock.resume(performance.now()); }
  else { input.releaseKeys(); menus.show(screen); }
  if (next === Mode.Pause || next === Mode.Over) clock.pause();
  health?.skip();
}

function title() {
  begin(0, true);
  const { reached, best, coins } = save.state;
  $('continue').hidden = !reached;
  $('best').hidden = !best;
  if (best) label($('best'), `Best ${clockOf(best)}, ${coins} coins`);
  to(Mode.Title);
}

function go(name) {
  sound.start();
  if (name === 'play' || name === 'continue') { begin(name === 'play' ? 0 : save.state.reached); to(Mode.Play); }
  else if (name === 'resume') to(Mode.Play);
  else if (name === 'retry') { run.send('retry'); to(Mode.Play); }
  else if (name === 'quit') title();
}

function press(name, at) {
  if (name === 'pause') {
    if (at === pausedAt) return;
    pausedAt = at;
    if (mode === Mode.Play) to(Mode.Pause);
    else if (!menus.back() && mode === Mode.Pause) to(Mode.Play);
  } else if (mode === Mode.Play) clock.input(name, [], at);
  else if (name === 'jump') menus.confirm();
}

function ended() {
  const { game } = run, won = game.phase === Phase.Won;
  if (won) {
    const time = total('seconds'), coins = total('coins');
    save.state.best = save.state.best ? Math.min(save.state.best, time) : time;
    save.state.coins = Math.max(save.state.coins, coins);
    save.state.reached = 0;
    save.markDirty('won');
    save.flush('won');
    label($('score'), `${clockOf(time)}, ${coins} coins, ${total('falls')} hearts lost`);
  }
  to(Mode.Over, won ? 'won' : 'lost');
}

const clockOf = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

// --- What the game tells us ---

function heard(what, x, y, who) {
  view?.event(what, x, y, who);
  if (demo) return;
  const { stage } = view, half = stage.viewW / 2;
  sound.event(what, x, stage.camera.x + half, half, who === run.game.hero);
  if (what === 'hurt' && who === run.game.hero) input.rumble(0.8, 160);
  else if (what === 'stomp' || what === 'bash') input.rumble(0.4, 80);
  else if (what === 'ignite') input.rumble(0.5, 220);
  if (what === 'enter') {
    entered = run.game.seconds;
    save.state.reached = run.game.at;
    save.state.before = { seconds: total('seconds'), coins: total('coins'), falls: total('falls') };
    save.markDirty('level');
    save.flush('level');
  }
}

function tick(_, inputs) {
  const { game } = run;
  view.before(game);
  if (pilot) drive(pilot, game, run.send);
  else {
    run.hold(pad.read());
    for (const { name } of inputs) run.send(name);
  }
  game.step();
  view.step(1 / 60, game);
  if (game.over && !demo) ended();
}

function frame(now) {
  const dt = Math.min(0.08, Math.max(0, (now - previous) / 1000));
  previous = now;
  health.frame(now);
  input.poll();
  if (menus.at) menus.poll();
  if (mode !== Mode.Over) clock.advance(now, tick);
  if (demo && run.game.over) begin(0, true);
  view.draw(run.game, mode === Mode.Pause ? 0 : dt, clock.alpha);
  clock.setRate(view.rate, now); // a hard hit holds the whole game still for a moment
  sound.tension(mode === Mode.Play ? run.game.room.crowd.tension : 0);
  if (mode === Mode.Play) hud(run.game);
  input.endFrame();
  requestAnimationFrame(frame);
}

// --- The strip along the top, redrawn only when a number changes ---

const strip = icons();
const shown = { hearts: -1, coins: -1, lit: -1, all: -1, sign: undefined, device: '' };
function hud(game) {
  const { hearts, room } = game, coins = total('coins'), { lit } = room, all = room.braziers.length;
  if (hearts !== shown.hearts || coins !== shown.coins || lit !== shown.lit || all !== shown.all) {
    Object.assign(shown, { hearts, coins, lit, all });
    const c = $('hud'), g = c.getContext('2d');
    c.setAttribute('aria-label', `${hearts} of ${HEARTS} hearts, ${coins} coins, ${lit} of ${all} fires lit`);
    g.clearRect(0, 0, c.width, c.height);
    for (let i = 0; i < HEARTS; i++) g.drawImage(strip, i < hearts ? 0 : 10, 0, 10, 10, 1 + i * 11, 1, 10, 10);
    for (let i = 0; i < all; i++) {
      g.globalAlpha = i < lit ? 1 : 0.3;
      g.drawImage(strip, 30, 0, 10, 10, 40 + i * 10, 1, 10, 10);
    }
    g.globalAlpha = 1;
    g.drawImage(strip, 20, 0, 10, 10, 44 + all * 10, 1, 10, 10);
    write(g, String(coins), 56 + all * 10, 3, '#ffe9b0');
  }
  const { level } = room, col = game.hero.x / 16;
  let sign = null;
  if (game.seconds - entered < 2.2) sign = level.name;
  else if (level.signs) for (const s of level.signs) if (col >= s[0] && col < s[1]) sign = s[2];
  if (sign === shown.sign && input.device === shown.device) return;
  shown.sign = sign;
  shown.device = input.device;
  $('sign').hidden = !sign;
  if (sign) label($('sign'), sign.replace(/\{(\w+)\}/g, (_, name) => key(name)));
}

const key = (name) => (name !== 'move' ? input.getGlyph(name) : { keyboard: 'WASD or arrows', touch: 'Stick' }[input.device] || 'Left stick');

// --- Go ---

async function start() {
  dress($('name'), document.title);
  view = new View($('gl'), { calm: !menus.settings.motion });
  $('icon').href = view.stage.textures.get('lantern').image.toDataURL();
  health = new ArteryFrameHealth({ gl: view.stage.gl });
  input.mountTouchDeck($('touch'));
  onPress($('pause'), (e) => press('pause', e.timeStamp));
  addEventListener('pointerdown', () => sound.start(), { once: true });
  addEventListener('blur', () => mode === Mode.Play && to(Mode.Pause));
  document.addEventListener('visibilitychange', () => { health.skip(); if (document.hidden && mode === Mode.Play) to(Mode.Pause); });
  document.addEventListener('click', (e) => e.target.closest('[data-screen] button') && sound.press());
  title();
  previous = performance.now();
  requestAnimationFrame(frame);
  await boot.finish('Ready');
  health.reset();
  if (mode === Mode.Title) menus.show('title'); // the title cards had the focus until now
}

// For artery-playtest. Lower is better for every number, and `replay` plays the run back
window.__ARTERY_PLAYTEST__ = () => {
  const { p95, stallCount, textureMB } = health.report();
  return { p95, stalls: stallCount, textureMB, falls: run.game.falls, replay: run.token() };
};
window.__GAME__ = {
  get run() { return run; }, get before() { return before; }, get mode() { return mode; }, get view() { return view; }, save, input, LEVELS,
  /** Hand the controls to the bot, in the middle of a real game. */
  auto(on = true) { pilot = on ? new Autoplay() : null; },
  /** Play on without waiting for it, until `done(game)` says so. */
  ahead(done, seconds = 150) {
    for (let i = 0; i < seconds * 60 && !done(run.game) && !run.game.over; i++) tick(0, []);
  },
};

start().catch((e) => {
  console.error(e);
  boot.fail("This browser can't run WebGL2");
});
