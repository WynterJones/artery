// Puts the game together: the clock, the screens, the controls, the picture and the sound.
//
//   game.js      the rules, and nothing else. No screen, no browser.
//   keep.js      who and what is where     the-keep.js  the walls, made from level/ by `just level`
//   view.js      the camera and the light  world.js, guards.js, hands.js  what there is to see
//   hud.js       health, rounds, the sight and the warnings round the edge
//   sound.js     everything you hear       controls.js  keys, mouse, pad and touch
//   run.js       one attempt, recorded     autoplay.js  plays by itself, for the tests
import { ArteryBootLoader } from '../src/artery-loader.js';
import { ArteryFixedClock } from '../src/artery-clock.js';
import { ArteryFrameHealth } from '../src/artery-perf.js';
import { ArterySaveManager } from '../src/artery-save.js';
import { onPress } from '../src/artery-touch.js';
import { Autoplay, drive } from './autoplay.js';
import { controls } from './controls.js';
import { Phase } from './game.js';
import { Hud, icon } from './hud.js';
import { CHECKPOINTS, DOORS, KEY } from './keep.js';
import { dress, label } from './lettering.js';
import { Menus } from './menu.js';
import { Run } from './run.js';
import { Sound } from './sound.js';
import { View } from './view.js';

const Mode = Object.freeze({ Title: 'title', Play: 'play', Pause: 'pause', Over: 'over' });
const $ = (id) => document.getElementById(id);
const asked = new URLSearchParams(location.search).get('seed');
const canvas = $('gl');
const NEW = Object.freeze({ time: 0, shots: 0, hits: 0 });

const save = new ArterySaveManager({ gameId: 'ember-keep', defaults: { reached: 0, before: NEW, best: 0, settings: {} } });
const boot = ArteryBootLoader.attach({
  title: document.title, saveManager: save, brandBasePath: './assets/brand', engineLabel: 'Made with Artery', initialStage: 'Lighting the lamps',
  accent: '#e0893f', accentBright: '#ffd766', highlight: '#ffe9b0', tips: ['Crouch and they won\'t hear you', 'They see your flashlight before they see you', 'Step behind a pillar to reload'],
});
const clock = new ArteryFixedClock({ maxCatchUpMs: 120 });
const sound = new Sound(save);
const hud = new Hud({ strip: $('hud'), sight: $('sight'), edge: $('edge') });
let mode = Mode.Title, view = null, run = null, pilot = null, previous = 0, before = NEW, sign = '', signed = 0, health = null, pausedAt = -1;

const pad = controls({
  canvas, save, press,
  look: (yaw, pitch) => run.look(yaw, pitch),
  playing: () => mode === Mode.Play,
  aiming: () => run.game.p.aim,
});
const { input } = pad;
const menus = new Menus({
  input, save, go, change, label,
  settings: { sound: true, music: true, motion: !matchMedia('(prefers-reduced-motion: reduce)').matches, gore: true },
});

// --- Starting, stopping and everything between ---

function change(name, on) {
  if (name === 'sound') sound.setSound(on);
  else if (name === 'music') sound.setMusic(on);
  else if (name === 'motion') {
    document.body.classList.toggle('calm', !on);
    view?.calm(!on);
  } else if (name === 'gore') view?.gore(on, () => run.game);
}

// Continue picks up the time and the shots from before, so a best time is always a whole run
const total = (name) => before[name] + run.game[name];

function begin(from) {
  const seed = asked === null ? (Math.random() * 2 ** 32) >>> 0 : asked >>> 0;
  run = new Run({ seed, from, on: heard });
  pilot = null;
  before = from ? save.state.before : NEW;
  clock.reset(performance.now());
  input.releaseKeys();
  view.reset(run.game);
  hud.reset();
  say('');
}

// Attribute first, so the style sheet and the tests both know where you are
function to(next, screen = next) {
  mode = next;
  document.body.dataset.mode = next;
  for (const id of ['hud', 'sight', 'edge', 'pause', 'touch']) $(id).hidden = next !== Mode.Play;
  if (next === Mode.Play) { menus.show(null); helped = null; clock.resume(performance.now()); pad.lock(); }
  else { input.releaseKeys(); menus.show(screen); pad.unlock(); }
  if (next === Mode.Pause || next === Mode.Over) clock.pause();
  health?.skip();
}

function title() {
  begin(0);
  const { reached, best } = save.state;
  $('continue').hidden = !reached;
  $('best').hidden = !best;
  if (best) label($('best'), `Best ${clockOf(best)}`);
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
  } else if (mode === Mode.Play) {
    if (['fire', 'reload', 'interact', 'light'].includes(name)) clock.input(name, [], at);
  } else if (name === 'interact') menus.confirm();
}

function ended() {
  const { game } = run, won = game.phase === Phase.Won;
  if (won) {
    const time = total('time'), shots = total('shots');
    save.state.best = save.state.best ? Math.min(save.state.best, time) : time;
    save.state.reached = 0;
    save.markDirty('won');
    save.flush('won');
    label($('score'), `${clockOf(time)}, ${shots ? Math.round((total('hits') / shots) * 100) : 0}% of shots hit`);
  }
  to(Mode.Over, won ? 'won' : 'lost');
}

const clockOf = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

// --- What the game tells us ---

const LOCKED = { key: 'It needs a key', guardroom: 'Beat the guards first' };

function heard(what, x, z, who) {
  const game = run?.game;
  if (!game) return;
  view.event(what, x, z, who, game);
  hud.event(what, who);
  sound.event(what, x, z, who, game);
  if (what === 'fire') input.rumble(0.45, 70);
  else if (what === 'hurt') input.rumble(0.9, 180);
  else if (what === 'locked') say(LOCKED[who.needs], 2);
  else if (what === 'key') say('Now get out', 2.5);
  else if (what === 'retry') { view.reset(game); hud.reset(); }
  else if (what === 'checkpoint') {
    save.state.reached = game.checkpoint;
    save.state.before = { time: total('time'), shots: total('shots'), hits: total('hits') };
    save.markDirty('checkpoint');
    save.flush('checkpoint');
  }
}

function tick(_, inputs) {
  const { game } = run;
  if (pilot) drive(pilot, game, run.send);
  else {
    run.hold(pad.read());
    for (const { name } of inputs) run.send(name);
  }
  game.step();
  if (game.over) ended();
}

// The title looks across the guardroom and sways a little, so you see the light before you play
const tour = { x: -4.9, y: 1.5, z: -9.6, yaw: 0.55, pitch: 0.02 };

function frame(now) {
  const dt = Math.min(0.08, Math.max(0, (now - previous) / 1000));
  previous = now;
  health.frame(now);
  input.poll();
  if (menus.at) menus.poll();
  if (mode === Mode.Play) clock.advance(now, tick);
  const { game } = run, playing = mode === Mode.Play;
  if (mode === Mode.Title) {
    tour.yaw = 0.55 + (menus.settings.motion ? Math.sin(now / 9000) * 0.16 : 0);
    view.draw(game, dt, 0, undefined, tour);
  } else view.draw(game, mode === Mode.Pause ? 0 : dt, playing ? clock.alpha : 1, run.turn);
  sound.listen(game.p);
  sound.tension(playing ? game.heat() : 0);
  if (playing) {
    hud.draw(game, dt, view.halfView, !menus.settings.motion);
    hint(game, dt);
  }
  input.endFrame();
  requestAnimationFrame(frame);
}

// --- One line of help, only when it's useful ---

function say(words, seconds = 0) {
  signed = seconds;
  helped = null;
  if (words === sign) return;
  sign = words;
  $('sign').hidden = !words;
  if (words) label($('sign'), words);
}

const LOOK = { keyboard: 'WASD to walk, mouse to look', touch: 'Drag the right side to look' };
const HELP = {
  none: () => '',
  key: () => `${input.getGlyph('interact')}  Take the key`,
  door: () => `${input.getGlyph('interact')}  Open`,
  reload: () => `${input.getGlyph('reload')}  Reload`,
  look: () => LOOK[input.device] || 'Right stick to look',
};
let helped = null, helpedOn = ''; // which line is up, and for which device

function hint(game, dt) {
  if ((signed -= dt) > 0) return;
  const near = game.focus();
  const want = near === KEY ? 'key' : near ? 'door' : !game.ammo && !game.reload ? 'reload' : game.time < 6 && !game.checkpoint ? 'look' : 'none';
  if (want === helped && input.device === helpedOn) return;
  say(HELP[want]());
  helped = want;
  helpedOn = input.device;
}

// --- Go ---

async function start() {
  dress($('name'), document.title);
  $('icon').href = icon();
  view = await View.load(canvas, { calm: !menus.settings.motion, noise: (what, x, z) => sound.event(what, x, z, null, run.game) });
  health = new ArteryFrameHealth({ gl: view.gl });
  input.mountTouchDeck($('touch'));
  onPress($('pause'), (e) => press('pause', e.timeStamp));
  addEventListener('pointerdown', () => sound.start(), { once: true });
  addEventListener('blur', () => mode === Mode.Play && to(Mode.Pause));
  // The browser gives the pointer back on Escape, and that's a pause too
  document.addEventListener('pointerlockchange', () => !document.pointerLockElement && mode === Mode.Play && to(Mode.Pause));
  document.addEventListener('visibilitychange', () => { health.skip(); if (document.hidden && mode === Mode.Play) to(Mode.Pause); });
  document.addEventListener('click', (e) => e.target.closest('[data-screen] button') && sound.press());
  title();
  view.warm(run.game);
  previous = performance.now();
  requestAnimationFrame(frame);
  change('gore', menus.settings.gore); // the pieces load behind the title
  await boot.finish('Ready');
  health.reset();
  if (mode === Mode.Title) menus.show('title'); // the title cards had the focus until now
}

// For artery-playtest. Lower is better for every number, and `replay` plays the run back
window.__ARTERY_PLAYTEST__ = () => {
  const { p95, stallCount, textureMB } = health.report();
  return { p95, stalls: stallCount, textureMB, tries: run.game.tries, replay: run.token() };
};
window.__GAME__ = {
  get run() { return run; }, get before() { return before; }, get mode() { return mode; }, get view() { return view; }, save, input, DOORS, CHECKPOINTS,
  /** Hand the controls to the bot, in the middle of a real game. */
  auto(on = true) { pilot = on ? new Autoplay() : null; },
  /** Play on without waiting for it, until `done(game)` says so. */
  ahead(done, seconds = 150) {
    for (let i = 0; i < seconds * 60 && !done(run.game) && !run.game.over; i++) tick(0, []);
  },
  begin,
};

start().catch((e) => {
  console.error(e);
  boot.fail("This browser can't run WebGL2");
});
