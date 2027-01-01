// Everything you see of this game, drawn by Artery's 2D engine. It reads the game and never changes it, so you
// can redraw the whole thing without touching a rule. The order in `draw` is the order things sit in, back to front.
// The camera, light, shadows, particles and weather are the engine's (../src/artery-engine2d.js), so they get
// better when you sync the SDK. Don't write your own: change the look with the options below.
import { clipFrame } from '../src/artery-2d.js';
import { Engine2D } from '../src/artery-engine2d.js';
import { Move } from '../src/artery-move2d.js';
import { FoeMood } from '../src/artery-foes2d.js';
import { Tile } from '../src/artery-tiles2d.js';
import { Phase } from './game.js';
import { CLIPS, GUARD, GUARD_EYES, GUARD_TIP, HERO, VARIANTS, paintAll } from './pixels.js';

/** How it's drawn. Everything you can set is in LOOK_2D, at the top of artery-engine2d.js. */
const LOOK = { height: 180 };
const FIRE = [1, 0.62, 0.28], LANTERN = [1, 0.8, 0.5], SODIUM = [1, 0.74, 0.42], BLOOD = [1, 0.22, 0.16];
const LOOKS = {
  yard: { ambient: [0.27, 0.29, 0.45], haze: 0.07, tint: [1, 1, 1.03], foot: 'dust' },
  cistern: { ambient: [0.13, 0.17, 0.25], haze: 0.09, tint: [0.98, 1.02, 1.02], foot: 'dust' },
};
// Rock gets darker the deeper you look into it
const ROCK = { variants: VARIANTS, deep: [[1, 1, 1], [0.78, 0.78, 0.82], [0.52, 0.52, 0.6], [0.33, 0.33, 0.42], [0.2, 0.2, 0.28]] };
const PIECES = { [Tile.Ledge]: 0, [Tile.Ladder]: 16, [Tile.Hurt]: 32 };
const HERO_CLIPS = Object.fromEntries(Object.entries({ idle: 4, run: 14, climb: 8 }).map(([k, fps]) => [k, { frames: CLIPS.hero[k], fps }]));

export class View {
  constructor(canvas, { calm = false } = {}) {
    const engine = this.engine = new Engine2D(canvas, { ...LOOK, calm });
    this.stage = engine.stage, this.light = engine.light, this.fx = engine.fx;
    paintAll(engine);
    this.stride = 0;
    this.hanging = { x: 0, y: 0 }; // the lantern swings a little behind you
    this.room = null;
    this._flash = [1, 1, 1, 0];
    this._dark = [0.4, 0.38, 0.46];
    this._pool = [0.12, 0.3, 0.36];
    this._night = [0.025, 0.025, 0.05];
    this._eye = [0, 0, 0];
  }

  calm(on) { this.engine.calm(on); }

  /** Under 1 while a hit holds everything still. */
  get rate() { return this.engine.rate; }

  // --- A new room ---

  _enter(game) {
    const { engine, light } = this, { room } = game, { tiles, level, solids } = room, look = LOOKS[level.id] || LOOKS.yard;
    this.room = room;
    this.theme = level.id in LOOKS ? level.id : 'yard';
    this._hang(game.hero, Infinity);
    engine.enter({
      tiles, solids, ambient: look.ambient, haze: look.haze, tint: look.tint,
      water: level.water ? { y: level.water * tiles.size, h: 70, tint: [0.1, 0.5, 0.58], ripple: 1.6, reflect: 0.36, pools: true } : null,
      weather: level.weather ? { kind: level.weather, amount: 110, wind: 26 } : null,
    }, game.hero);
    this.lantern = light.lamp({ radius: 128, color: LANTERN, power: 1.05, flicker: 0.12, z: 30 });
    this.fires = room.lamps.map((l) => light.lamp({ x: l.x, y: l.y, radius: l.radius * 1.25, color: l.post ? SODIUM : FIRE, power: 1.15, flicker: l.post ? 0.05 : 0.35, z: 26 }));
    this.pots = room.braziers.map((b) => light.lamp({ x: b.x, y: b.y - 25, radius: 200, color: FIRE, power: b.lit ? 1.4 : 0, flicker: 0.35, z: 30 }));
    this.out = room.door && light.lamp({ x: room.door.x, y: room.door.y - 16, radius: 86, color: [1, 0.82, 0.5], power: 0.9, z: 20 });
  }

  // --- Every tick, with the rules ---

  /** Call before the tick, so the picture can sit between two of them on a fast screen. */
  before(game) {
    const { engine } = this, { hero } = game;
    this.hero = hero;
    engine.remember(hero);
    for (const foe of game.room.crowd.foes) engine.remember(foe);
    for (const l of game.room.lifts) engine.remember(l);
  }

  step(dt, game) {
    const { hero } = game;
    if (this.room !== game.room) this._enter(game);
    if (hero.grounded) this.stride += Math.abs(hero.vx) * dt;
    this._hang(hero, dt);
    if (hero.state === Move.Dash && game.tick % 2 === 0) this._ghost(hero);
    if (hero.state === Move.Wall && game.tick % 6 === 0) this.fx.emit('dust', hero.x + hero.wall * 5, hero.y - 6, 1);
    game.room.braziers.forEach((b, i) => {
      const pot = this.pots[i];
      pot.power += ((b.lit ? 1.4 : 0) - pot.power) * (1 - Math.exp(-5 * dt));
      if (b.lit && game.tick % 7 === i % 7) this.fx.emit('ember', b.x, b.y - 24, 1, { area: 10 });
    });
    if (game.tick % 5 === 0) for (const l of game.room.lamps) if (!l.post && Math.random() < 0.3) this.fx.emit('ember', l.x, l.y - 4, 1, { area: 3 });
    this.engine.tick(dt, hero);
  }

  _hang(hero, dt) {
    const x = hero.x + hero.facing * 8, y = hero.y - (hero.state === Move.Climb ? 18 : 11);
    const k = dt === Infinity ? 1 : 1 - Math.exp(-20 * dt), h = this.hanging;
    h.x += (x - h.x) * k;
    h.y += (y - h.y) * k;
  }

  _ghost(hero) {
    const { x, y, w, h, flip, src } = this._hero(hero, hero.x, hero.y);
    this.fx.ghost('hero', { x, y, w, h, flip, src: { ...src } }, { tint: [0.35, 0.85, 0.95], alpha: 0.45, seconds: 0.22 });
  }

  /** What just happened, from the game's `on`. This is where a hit gets its weight. */
  event(what, x, y, who) {
    const { engine, fx, light } = this, { squash } = engine;
    if (what === 'step') fx.emit('dust', x, y - 1, 1, { size: 0.7 });
    else if (what === 'jump') { squash.kick(0.72, 1.28); fx.emit('dust', x, y, 5); }
    else if (what === 'walljump') { squash.kick(0.75, 1.25); fx.emit('dust', x - who.facing * 6, y - 8, 6); }
    else if (what === 'land') {
      const hard = Math.min(1, who.fell / 340);
      squash.kick(1 + hard * 0.4, 1 - hard * 0.35);
      fx.emit('dust', x, y, 3 + Math.round(hard * 7), { area: 10, speed: 0.7 + hard });
    } else if (what === 'dash') { squash.kick(1.35, 0.7); fx.emit('dust', x, y - 6, 6, { way: who.facing > 0 ? Math.PI : 0, fan: 0.8, speed: 2 }); }
    else if (what === 'coin') { fx.emit('twinkle', x, y, 9); light.burst(x, y, { radius: 60, color: [1, 0.85, 0.4], power: 0.8, seconds: 0.25 }); }
    else if (what === 'ignite') {
      fx.emit('flame', x, y, 16, { area: 12, speed: 1.8 });
      fx.emit('spark', x, y, 18, { way: -Math.PI / 2, fan: 2 });
      light.burst(x, y, { radius: 260, color: FIRE, power: 1.6, seconds: 0.6, shadows: true });
      light.shock(x, y, { size: 150, power: 5 });
      engine.shove(0, 2, 0.25);
    } else if (what === 'gate') { engine.shove(0, 3, 0.45); fx.emit('dust', x + 4, y, 14, { area: 16 }); }
    else if (what === 'stomp' || what === 'bash') {
      engine.hit(70, who.facing * -2, 0.3);
      fx.emit('spark', x, y + 6, 12);
      fx.emit('ring', x, y + 6, 1);
      fx.emit('chip', x, y + 8, 5, { tint: [0.55, 0.55, 0.7] });
      light.burst(x, y, { radius: 90, color: [1, 0.9, 0.7], power: 1, seconds: 0.12 });
    } else if (what === FoeMood.Lunge) fx.emit('dust', x - who.facing * 8, y, 5);
    else if (what === FoeMood.Down) { engine.hit(110, 0, 0.35); fx.emit('smoke', x, y - 6, 8, { area: 16 }); fx.emit('chip', x, y - 12, 10, { tint: [0.55, 0.55, 0.7] }); }
    else if (what === 'hurt' && who === this.hero) { engine.hit(120, who.vx * 0.03, 0.55); light.flash(BLOOD, 0.35, 0.3); fx.emit('spark', x, y - 12, 10, { tint: BLOOD }); }
    else if (what === 'splash') { fx.emit('splash', x, y - 4, 26, { area: 10, speed: 1.7, size: 1.4 }); light.shock(x, y, { size: 70, power: 4 }); }
    else if (what === 'spiked') { engine.hit(90, 0, 0.5); light.flash(BLOOD, 0.3, 0.3); }
  }

  // --- Every frame ---

  /** `alpha` is how far we are into the next tick, 0 to 1. */
  draw(game, dt, alpha = 1) {
    if (this.room !== game.room) this._enter(game);
    const { engine, light } = this, { room, hero } = game;
    this.hero = hero;
    engine.step(dt, hero, alpha);
    const hx = engine.at(hero.x, hero.wasX), hy = engine.at(hero.y, hero.wasY);
    this.lantern.on = game.lamp && game.phase !== Phase.Lost;
    this.lantern.x = room.tiles.at(this.hanging.x, this.hanging.y) === Tile.Solid ? hx : this.hanging.x;
    this.lantern.y = this.hanging.y;
    light.saturation = game.phase === Phase.Lost ? 0.25 : 1;
    engine.iris(game.wipe, hx, hy - 12);
    if (!engine.begin()) return;
    this._behind(room);
    engine.stone(this.theme, ROCK);
    engine.pieces('pieces', PIECES);
    this._standing(room);
    for (const l of room.lifts) engine.put('lift', engine.at(l.x, l.wasX), engine.at(l.y, l.wasY), 32, 12);
    this._coins(room);
    for (const foe of room.crowd.foes) this._guard(foe, engine.at(foe.x, foe.wasX), engine.at(foe.y, foe.wasY));
    this._person(game, hx, hy);
    this.fx.draw(engine.stage);
    this._front(room);
    engine.end();
  }

  _behind(room) {
    const { stage } = this, { level, tiles } = room, top = stage.camera.y, high = stage.viewH, wide = stage.viewW;
    if (this.theme === 'yard') {
      const o = this.engine.cell(-8, top - 8, wide + 16, high + 16, 0, 0, 1, 24);
      o.depth = o.relief = 0;
      o.glow = 1;
      stage.image('sky', o);
      this.engine.strip('stars', top, 0.02, 1);
      const m = this.engine.cell(wide * 0.68, top + high * 0.1, 44, 44, 0, 0, 44, 44);
      m.depth = 0.03;
      m.relief = 0;
      m.glow = 1;
      stage.image('moon', m);
      this.engine.strip('clouds', top + high * 0.12, 0.1, 0.8);
      // These sit on the land, so they move up and down with it, only less
      const land = tiles.h - 48;
      this.engine.strip('far', land - 134 + (top - (land - high * 0.7)) * 0.6, 0.22, 0.85);
      this.engine.strip('woods', land - 112 + (top - (land - high * 0.7)) * 0.3, 0.45, 0.6);
      for (let i = 0; i < 4; i++) { // a hole in the ground gets darker on the way down
        const pit = this.engine.cell(stage.camera.x - 8, land + i * 6, wide + 16, high, 0, 0, 4, 4);
        pit.glow = 1;
        pit.alpha = 0.5;
        pit.tint = this._night;
        stage.image('spot', pit);
      }
    }
    const [cx, cy, cw, ch] = level.inside, s = tiles.size, all = ch === tiles.rows;
    const x0 = cx * s, y0 = all ? Math.floor(top / 64) * 64 : cy * s, x1 = x0 + cw * s, y1 = all ? top + high : y0 + ch * s;
    for (let y = y0; y < y1; y += 64) {
      for (let x = Math.max(x0, Math.floor(stage.camera.x / 64) * 64 - 64); x < Math.min(x1, stage.camera.x + wide + 64); x += 64) {
        const w = Math.min(64, x1 - x), h = Math.min(64, y1 - y);
        this.engine.put('backWall', x, y, w, h);
      }
    }
    for (const [key, col, row, near] of level.props) if (!near) this._prop(key, col * s, row * s, 1);
    if (this.light.water) {
      const o = this.engine.cell(stage.camera.x - 8, this.light.water.y, wide + 16, 90, 0, 0, 4, 4);
      o.wet = 1;
      o.relief = 0;
      o.tint = this._pool;
      stage.image('spot', o);
    }
  }

  _prop(key, x, y, depth) {
    const t = this.stage.textures.get(key), hangs = key === 'chain';
    const o = this.engine.cell(Math.round(x - t.w / 2), hangs ? y : y - t.h, t.w, t.h, 0, 0, t.w, t.h);
    o.depth = depth;
    this.stage.image(key, o);
  }

  _standing(room) {
    const { stage } = this, beat = Math.floor(this.engine.time * 10);
    if (room.door) {
      this.engine.put('door', room.door.x - 15, room.door.y - 38, 30, 38);
      const o = this.engine.cell(room.door.x - 7, room.door.y - 29, 14, 29, 8, 9, 14, 29);
      o.glow = 0.75 + Math.sin(this.engine.time * 2) * 0.1;
      stage.image('door', o);
    }
    for (const l of room.lamps) {
      if (l.post) {
        this.engine.put('lampPost', l.x - 9, l.y - 7, 18, 44);
        const o = this.engine.cell(l.x - 4, l.y - 3, 8, 7, 5, 4, 8, 7);
        o.glow = 1;
        stage.image('lampPost', o);
      } else {
        this.engine.put('torch', l.x - 5, l.y + 1, 10, 16);
        this._flame(l.x, l.y + 7, 0.75, beat + Math.floor(l.x));
      }
    }
    room.braziers.forEach((b, i) => {
      this.engine.put('brazier', b.x - 12, b.y - 24, 24, 24, b.lit ? 24 : 0, 0);
      const much = this.pots[i].power / 1.4;
      if (much > 0.05) this._flame(b.x, b.y - 17, 0.6 + much * 0.75, beat + i);
    });
    if (room.gate) for (let y = room.gate.y; y < room.gate.y + room.gate.h; y += 16) if (y > room.gate.top - 16) this.engine.put('pieces', room.gate.x, y, 9, 16, 47);
  }

  _flame(x, y, size, frame) {
    const o = this.engine.cell(x - 6 * size, y - 16 * size, 12 * size, 16 * size, (frame % 4) * 12, 0, 12, 16);
    o.glow = 1;
    o.relief = 0;
    this.stage.image('flames', o);
  }

  _coins(room) {
    const turn = Math.floor(this.engine.time * 9);
    for (const c of room.coins) {
      if (c.taken) continue;
      const o = this.engine.cell(c.x - 4, c.y - 9 + Math.sin(this.engine.time * 3 + c.x) * 1.5, 9, 9, ((turn + Math.floor(c.x / 16)) % 6) * 9, 0, 9, 9);
      o.glow = 0.45;
      this.stage.image('coin', o);
    }
  }

  _guard(foe, x, y) {
    const clips = CLIPS.guard, { stage } = this, { mood, t } = foe;
    if (foe.down && t > 2.4) return;
    let frame = clips.stand[Math.floor(this.engine.time * 1.6) % 2];
    if (foe.down) frame = t < 0.16 ? clips.hurt[0] : clips.down[0];
    else if (mood === FoeMood.Windup) frame = clips.windup[Math.floor(t * 14) % 2];
    else if (mood === FoeMood.Lunge) frame = clips.lunge[0];
    else if (mood === FoeMood.Recover) frame = clips.recover[0];
    else if (mood === FoeMood.Hurt) frame = clips.hurt[0];
    else if (Math.abs(foe.vx) > 6) frame = clips.walk[Math.floor(((foe.facing * x) / 5 + 600) % 6)];
    const back = foe.facing < 0, left = back ? x - (GUARD.w - GUARD.x) : x - GUARD.x;
    const o = this.engine.cell(left, y - GUARD.h, GUARD.w, GUARD.h, frame * GUARD.w, 0, GUARD.w, GUARD.h);
    o.flip = back;
    o.alpha = foe.down ? Math.min(1, (2.4 - t) * 2) : 1;
    if (mood === FoeMood.Hurt && t < 0.09) o.flash = this._tone(1, 1, 1, 0.85);
    else if (mood === FoeMood.Windup) o.flash = this._tone(1, 0.25, 0.15, 0.12 + 0.3 * Math.min(1, t / foe.windup) * (Math.floor(t * 20) % 2));
    stage.image('guard', o);
    if (foe.down || frame >= GUARD_EYES.length) return;
    const angry = mood !== FoeMood.Patrol && mood !== FoeMood.Search, eye = GUARD_EYES[frame], e = this._eye;
    e[0] = 1;
    e[1] = angry ? 0.25 : 0.8;
    e[2] = angry ? 0.12 : 0.35;
    const g = this.engine.cell(x + foe.facing * eye.x - 1, y + eye.y, 3, 1, 0, 0, 4, 4);
    g.glow = 1;
    g.tint = e;
    stage.image('spot', g);
    if (mood === FoeMood.Windup) {
      // The blade catches the light just before it comes down
      const tip = GUARD_TIP[frame], big = 2 + 5 * Math.min(1, t / foe.windup);
      const s = this.engine.cell(x + foe.facing * tip.x - big / 2, y + tip.y - big / 2, big, big, 0, 0, 4, 4);
      s.rot = this.engine.time * 9;
      s.oy = 0.5;
      s.glow = 1;
      s.add = true;
      stage.image('spot', s);
      s.oy = 1;
    }
    const mark = mood === FoeMood.Notice || mood === FoeMood.Search ? 0 : mood === FoeMood.Chase && t < 0.7 ? 9 : -1;
    if (mark < 0) return;
    const m = this.engine.cell(x - 4, y - 42 - Math.max(0, 0.15 - t) * 40, 9, 11, mark, 0, 9, 11);
    m.glow = 1;
    stage.image('marks', m);
  }

  _tone(r, g, b, much) {
    const f = this._flash;
    f[0] = r; f[1] = g; f[2] = b; f[3] = much;
    return f;
  }

  // Fill `_o` with the hero, feet on x, y
  _hero(hero, x, y) {
    const clips = CLIPS.hero, { state, vy } = hero;
    let frame = clipFrame(HERO_CLIPS.idle, this.engine.time);
    if (state === Move.Dash) frame = clips.dash[0];
    else if (state === Move.Hurt) frame = clips.hurt[0];
    else if (state === Move.Climb) frame = clips.climb[Math.floor(Math.abs(y) / 7) % 2];
    else if (state === Move.Wall) frame = clips.wall[0];
    else if (state === Move.Air) frame = vy < -70 ? clips.rise[0] : vy < 70 ? clips.top[0] : clips.fall[0];
    else if (Math.abs(hero.vx) > 14) frame = clips.run[Math.floor(this.stride / 6.5) % 8];
    const back = (state === Move.Wall ? hero.wall : hero.facing) < 0, w = HERO.w * this.engine.squash.x, h = HERO.h * this.engine.squash.y;
    const o = this.engine.cell(x - (back ? HERO.w - HERO.x : HERO.x) * this.engine.squash.x, y - h, w, h, frame * HERO.w, 0, HERO.w, HERO.h);
    o.flip = back;
    return o;
  }

  _person(game, x, y) {
    const { hero } = game, { stage } = this;
    // Blink while nothing can hurt you
    if (hero.safe > 0 && hero.state !== Move.Hurt && Math.floor(hero.safe * 14) % 2) return;
    const lx = this.lantern.x, ly = this.lantern.y, o = this._hero(hero, x, y);
    if (hero.state === Move.Hurt && hero.t < 0.1) o.flash = this._tone(1, 1, 1, 0.9);
    stage.image('hero', o);
    const l = this.engine.cell(lx - 3, ly - 4, 7, 9, 0, 0, 7, 9);
    l.rot = (x + hero.facing * 8 - this.hanging.x) * 0.06;
    l.oy = 0;
    l.glow = game.lamp ? 1 : 0;
    l.tint = game.lamp ? null : this._dark;
    stage.image('lantern', l);
    l.oy = 1;
  }

  _front(room) {
    for (const [key, col, row, near] of room.level.props) if (near) this._prop(key, col * 16 * near, row * 16, near);
  }
}
