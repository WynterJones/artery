// Everything you see. It reads the game and never changes it, so you can redraw the whole thing
// without touching a rule. The order in `draw` is the order things sit in, back to front.
import { ArteryStage2D, clipFrame } from '../src/artery-2d.js';
import { ArteryLight2D } from '../src/artery-light2d.js';
import { ArteryFx2D, ArterySquash } from '../src/artery-fx2d.js';
import { ArteryCameraLead, Move } from '../src/artery-move2d.js';
import { ArteryJuiceDirector } from '../src/artery-juice.js';
import { FoeMood } from '../src/artery-foes2d.js';
import { Tile } from '../src/artery-tiles2d.js';
import { Phase } from './game.js';
import { CLIPS, GUARD, GUARD_EYES, GUARD_TIP, HERO, VARIANTS, noise, paintAll } from './pixels.js';

const TALLEST = 190; // world pixels from top to bottom on a wide screen
const FIRE = [1, 0.62, 0.28], LANTERN = [1, 0.8, 0.5], SODIUM = [1, 0.74, 0.42], BLOOD = [1, 0.22, 0.16];
const LOOKS = {
  yard: { ambient: [0.27, 0.29, 0.45], haze: 0.07, tint: [1, 1, 1.03], foot: 'dust' },
  cistern: { ambient: [0.13, 0.17, 0.25], haze: 0.09, tint: [0.98, 1.02, 1.02], foot: 'dust' },
};
// Rock gets darker the deeper you look into it
const DEEP = [[1, 1, 1], [0.78, 0.78, 0.82], [0.52, 0.52, 0.6], [0.33, 0.33, 0.42], [0.2, 0.2, 0.28]];
const PIECE = { [Tile.Ledge]: 0, [Tile.Ladder]: 16, [Tile.Hurt]: 32 };
const HERO_CLIPS = Object.fromEntries(Object.entries({ idle: 4, run: 14, climb: 8 }).map(([k, fps]) => [k, { frames: CLIPS.hero[k], fps }]));

export class View {
  constructor(canvas, { calm = false } = {}) {
    const stage = this.stage = new ArteryStage2D(canvas, { world: { w: 1280, h: 256 }, viewHeight: TALLEST, clear: [0.02, 0.02, 0.05, 1] });
    paintAll(stage);
    this.light = stage.light = new ArteryLight2D(stage.gl, { pixel: true, bloom: 0.45, vignette: 0.34, soft: 4, seep: 9, relief: 0.8 });
    this.fx = new ArteryFx2D(stage, { size: 700 });
    this.juice = new ArteryJuiceDirector();
    this.squash = new ArterySquash();
    this.lead = new ArteryCameraLead({ ahead: 34, rise: 22 });
    this.calm(calm);
    this.t = 0;
    this.stride = 0;
    this.hanging = { x: 0, y: 0 }; // the lantern swings a little behind you
    this.room = null;
    this.rate = 1;
    this._o = { x: 0, y: 0, w: 0, h: 0, src: { x: 0, y: 0, w: 0, h: 0 }, depth: 1, alpha: 1, tint: null, flip: false, rot: 0, ox: 0.5, oy: 1, add: false, glow: 0, relief: 1, wet: 0, flash: null };
    this._flash = [1, 1, 1, 0];
    this._dark = [0.4, 0.38, 0.46];
    this._pool = [0.12, 0.3, 0.36];
    this._night = [0.025, 0.025, 0.05];
    this._eye = [0, 0, 0];
    this._frame = { x: 0, y: 0, w: 0, h: 0 };
    this._sky = { tiles: null, view: this._frame };
  }

  /** Less motion: no shake, no flashes, no weather. The light stays. */
  calm(on) {
    this.quiet = on;
    this.light.calm = this.fx.calm = on;
  }

  // --- A new room ---

  _enter(game) {
    const { room } = game, { tiles, level } = room, { light, stage } = this, look = LOOKS[level.id] || LOOKS.yard;
    this.room = room;
    this.theme = level.id in LOOKS ? level.id : 'yard';
    stage.world = { w: tiles.w, h: tiles.h };
    light.ambient = look.ambient;
    light.haze = look.haze;
    light.tint = look.tint;
    light.setWalls(tiles.outlines());
    light.solids = room.solids;
    light.water = level.water ? { y: level.water * tiles.size, h: 70, tint: [0.1, 0.5, 0.58], ripple: 1.6, reflect: 0.36, pools: true } : null;
    light.lamps.length = 0;
    this.lantern = light.lamp({ radius: 128, color: LANTERN, power: 1.05, flicker: 0.12, z: 30 });
    this.fires = room.lamps.map((l) => light.lamp({ x: l.x, y: l.y, radius: l.radius * 1.25, color: l.post ? SODIUM : FIRE, power: 1.15, flicker: l.post ? 0.05 : 0.35, z: 26 }));
    this.pots = room.braziers.map((b) => light.lamp({ x: b.x, y: b.y - 25, radius: 200, color: FIRE, power: b.lit ? 1.4 : 0, flicker: 0.35, z: 30 }));
    this.out = room.door && light.lamp({ x: room.door.x, y: room.door.y - 16, radius: 86, color: [1, 0.82, 0.5], power: 0.9, z: 20 });
    this.fx.clear();
    this.fx.weather = level.weather ? { kind: level.weather, amount: 110, wind: 26 } : null;
    this._sky.tiles = tiles;
    this._build(tiles);
    this.lead.snap(game.hero);
    this.juice.reset();
    this._hang(game.hero, Infinity);
    this._follow(game.hero, Infinity);
  }

  // Work out once which picture each block of stone needs
  _build(tiles) {
    const { cols, rows } = tiles, solid = (x, y) => tiles.cell(x, Math.max(0, Math.min(rows - 1, y))) === Tile.Solid;
    this.cells = new Uint8Array(cols * rows);
    this.depths = new Uint8Array(cols * rows);
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        if (!solid(x, y)) continue;
        const i = y * cols + x;
        this.cells[i] = (solid(x, y - 1) ? 1 : 0) | (solid(x + 1, y) ? 2 : 0) | (solid(x, y + 1) ? 4 : 0) | (solid(x - 1, y) ? 8 : 0);
        let deep = 0;
        while (deep < DEEP.length - 1) {
          const r = deep + 1;
          let shut = true;
          for (let a = -r; a <= r && shut; a++) shut = solid(x + a, y - r) && solid(x + a, y + r) && solid(x - r, y + a) && solid(x + r, y + a);
          if (!shut) break;
          deep++;
        }
        this.depths[i] = deep;
      }
    }
  }

  // --- Every tick, with the rules ---

  /** Call before the tick, so the picture can sit between two of them on a fast screen. */
  before(game) {
    this.hero = game.hero;
    const keep = (b) => { b.wasX = b.x; b.wasY = b.y; };
    keep(game.hero);
    game.room.crowd.foes.forEach(keep);
    game.room.lifts.forEach(keep);
  }

  step(dt, game) {
    const { hero } = game;
    if (this.room !== game.room) this._enter(game);
    this.t += dt;
    this.squash.step(dt);
    this.lead.step(dt, hero);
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
    this.fx.step(dt, this._sky);
  }

  _hang(hero, dt) {
    const x = hero.x + hero.facing * 8, y = hero.y - (hero.state === Move.Climb ? 18 : 11);
    const k = dt === Infinity ? 1 : 1 - Math.exp(-20 * dt), h = this.hanging;
    h.x += (x - h.x) * k;
    h.y += (y - h.y) * k;
  }

  _ghost(hero) {
    this._hero(hero, hero.x, hero.y);
    const { x, y, w, h, flip, src } = this._o;
    this.fx.ghost('hero', { x, y, w, h, flip, src: { ...src } }, { tint: [0.35, 0.85, 0.95], alpha: 0.45, seconds: 0.22 });
  }

  /** What just happened, from the game's `on`. This is where a hit gets its weight. */
  event(what, x, y, who) {
    const { fx, light, juice, squash } = this, still = this.quiet;
    const hit = (ms, kick, power) => {
      juice.triggerHitStop(ms);
      if (!still) juice.kickCamera(kick, 0, power);
    };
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
      if (!still) juice.kickCamera(0, 2, 0.25);
    } else if (what === 'gate') { if (!still) juice.kickCamera(0, 3, 0.45); fx.emit('dust', x + 4, y, 14, { area: 16 }); }
    else if (what === 'stomp' || what === 'bash') {
      hit(70, who.facing * -2, 0.3);
      fx.emit('spark', x, y + 6, 12);
      fx.emit('ring', x, y + 6, 1);
      fx.emit('chip', x, y + 8, 5, { tint: [0.55, 0.55, 0.7] });
      light.burst(x, y, { radius: 90, color: [1, 0.9, 0.7], power: 1, seconds: 0.12 });
    } else if (what === FoeMood.Lunge) fx.emit('dust', x - who.facing * 8, y, 5);
    else if (what === FoeMood.Down) { hit(110, 0, 0.35); fx.emit('smoke', x, y - 6, 8, { area: 16 }); fx.emit('chip', x, y - 12, 10, { tint: [0.55, 0.55, 0.7] }); }
    else if (what === 'hurt' && who === this.hero) { hit(120, who.vx * 0.03, 0.55); light.flash(BLOOD, 0.35, 0.3); fx.emit('spark', x, y - 12, 10, { tint: BLOOD }); }
    else if (what === 'splash') { fx.emit('splash', x, y - 4, 26, { area: 10, speed: 1.7, size: 1.4 }); light.shock(x, y, { size: 70, power: 4 }); }
    else if (what === 'spiked') { hit(90, 0, 0.5); light.flash(BLOOD, 0.3, 0.3); }
  }

  // --- Every frame ---

  _follow(hero, dt) {
    const { stage, lead } = this, { h } = this.room.tiles;
    const shape = stage.canvas.clientHeight / Math.max(1, stage.canvas.clientWidth);
    // A tall phone shows more sky and more rock, with the floor just above the buttons
    stage.viewH = Math.max(180, TALLEST * Math.min(1.9, shape));
    stage.resize(Math.min(2, globalThis.devicePixelRatio || 1));
    const free = stage.viewH > h * 0.9;
    stage.room = free ? { x: 0, y: -400, w: this.room.tiles.w, h: h + 800 } : null;
    const y = free ? lead.y + lead.rise + stage.viewH * -0.07 : lead.y;
    stage.follow(lead.x, y, dt === Infinity ? 1 : dt, dt === Infinity ? Infinity : 7);
    Object.assign(this._frame, { x: stage.camera.x, y: stage.camera.y, w: stage.viewW, h: stage.viewH });
  }

  /** `alpha` is how far we are into the next tick, 0 to 1. */
  draw(game, dt, alpha = 1) {
    if (this.room !== game.room) this._enter(game);
    const { stage, light, juice } = this, { room, hero } = game;
    this.hero = hero;
    const at = (now, was) => (Math.abs(now - was) > 40 || was === undefined ? now : was + (now - was) * alpha);
    this._follow(hero, dt);
    const left = juice.step(dt);
    this.rate = dt > 0 ? Math.max(0.05, Math.min(1, left / dt)) : 1; // under 1 while a hit holds everything still
    stage.shake.x = this.quiet ? 0 : juice.shakeOffset[0] * 24;
    stage.shake.y = this.quiet ? 0 : juice.shakeOffset[1] * 24;
    light.step(dt);
    const hx = at(hero.x, hero.wasX), hy = at(hero.y, hero.wasY);
    this.lantern.on = game.lamp && game.phase !== Phase.Lost;
    this.lantern.x = room.tiles.at(this.hanging.x, this.hanging.y) === Tile.Solid ? hx : this.hanging.x;
    this.lantern.y = this.hanging.y;
    light.saturation = game.phase === Phase.Lost ? 0.25 : 1;
    light.wipe('iris', game.wipe, { x: (hx - stage.camera.x) / stage.viewW, y: (hy - 12 - stage.camera.y) / stage.viewH });
    if (!stage.begin()) return;
    this._behind(room);
    this._stone(room.tiles);
    this._standing(room);
    for (const l of room.lifts) this._put('lift', at(l.x, l.wasX), at(l.y, l.wasY), 32, 12);
    this._coins(room);
    for (const foe of room.crowd.foes) this._guard(foe, at(foe.x, foe.wasX), at(foe.y, foe.wasY));
    this._person(game, hx, hy);
    this.fx.draw(stage);
    this._front(room);
    stage.end();
  }

  // One picture, with everything else set back to plain. Change `_o` after it and draw again for more
  _put(key, x, y, w, h, sx = 0, sy = 0, sw = w, sh = h) {
    this._set(x, y, w, h, sx, sy, sw, sh);
    this.stage.image(key, this._o);
  }

  _set(x, y, w, h, sx, sy, sw, sh) {
    const o = this._o, s = o.src;
    o.x = x; o.y = y; o.w = w; o.h = h;
    s.x = sx; s.y = sy; s.w = sw; s.h = sh;
    o.depth = o.alpha = o.relief = 1;
    o.glow = o.rot = o.wet = 0;
    o.tint = o.flash = null;
    o.flip = o.add = false;
    return o;
  }

  // The same picture side by side, all the way across. `depth` below 1 is far away
  _strip(key, y, depth, glow = 0, tint = null) {
    const { stage } = this, { w, h } = stage.textures.get(key), left = stage.camera.x * depth;
    for (let x = Math.floor(left / w) * w - w; x < left + stage.viewW + w; x += w) {
      const o = this._set(x, y, w, h, 0, 0, w, h);
      o.depth = depth;
      o.glow = glow;
      o.tint = tint;
      o.relief = depth === 1 ? 1 : 0;
      stage.image(key, o);
    }
  }

  _behind(room) {
    const { stage } = this, { level, tiles } = room, top = stage.camera.y, high = stage.viewH, wide = stage.viewW;
    if (this.theme === 'yard') {
      const o = this._set(-8, top - 8, wide + 16, high + 16, 0, 0, 1, 24);
      o.depth = o.relief = 0;
      o.glow = 1;
      stage.image('sky', o);
      this._strip('stars', top, 0.02, 1);
      const m = this._set(wide * 0.68, top + high * 0.1, 44, 44, 0, 0, 44, 44);
      m.depth = 0.03;
      m.relief = 0;
      m.glow = 1;
      stage.image('moon', m);
      this._strip('clouds', top + high * 0.12, 0.1, 0.8);
      // These sit on the land, so they move up and down with it, only less
      const land = tiles.h - 48;
      this._strip('far', land - 134 + (top - (land - high * 0.7)) * 0.6, 0.22, 0.85);
      this._strip('woods', land - 112 + (top - (land - high * 0.7)) * 0.3, 0.45, 0.6);
      for (let i = 0; i < 4; i++) { // a hole in the ground gets darker on the way down
        const pit = this._set(stage.camera.x - 8, land + i * 6, wide + 16, high, 0, 0, 4, 4);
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
        this._put('backWall', x, y, w, h);
      }
    }
    for (const [key, col, row, near] of level.props) if (!near) this._prop(key, col * s, row * s, 1);
    if (this.light.water) {
      const o = this._set(stage.camera.x - 8, this.light.water.y, wide + 16, 90, 0, 0, 4, 4);
      o.wet = 1;
      o.relief = 0;
      o.tint = this._pool;
      stage.image('spot', o);
    }
  }

  _prop(key, x, y, depth) {
    const t = this.stage.textures.get(key), hangs = key === 'chain';
    const o = this._set(Math.round(x - t.w / 2), hangs ? y : y - t.h, t.w, t.h, 0, 0, t.w, t.h);
    o.depth = depth;
    this.stage.image(key, o);
  }

  _stone(tiles) {
    const { stage } = this, { size, cols, rows } = tiles;
    const x0 = Math.floor((stage.camera.x + stage.shake.x) / size) - 1, x1 = x0 + Math.ceil(stage.viewW / size) + 3;
    const y0 = Math.floor((stage.camera.y + stage.shake.y) / size) - 1, y1 = y0 + Math.ceil(stage.viewH / size) + 3;
    const o = this._set(0, 0, size, size, 0, 0, size, size);
    // Past the edge of the level the last block just carries on
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const cx = Math.max(0, Math.min(cols - 1, x)), cy = Math.max(0, Math.min(rows - 1, y)), i = cy * cols + cx;
        if (tiles.kinds[i] !== Tile.Solid) continue;
        const beyond = y - cy;
        o.x = x * size;
        o.y = y * size;
        o.src.x = (beyond || x !== cx ? 15 : this.cells[i]) * size;
        o.src.y = Math.floor(noise(x, y) * VARIANTS) * size;
        o.tint = DEEP[Math.min(DEEP.length - 1, this.depths[i] + Math.max(0, beyond))];
        stage.image(this.theme, o);
      }
    }
    o.tint = null;
    o.src.y = 0;
    for (let y = Math.max(0, y0); y < Math.min(rows, y1); y++) {
      for (let x = Math.max(0, x0); x < Math.min(cols, x1); x++) {
        const kind = tiles.kinds[y * cols + x];
        if (!(kind in PIECE)) continue;
        o.x = x * size;
        o.y = y * size;
        o.src.x = PIECE[kind];
        stage.image('pieces', o);
      }
    }
  }

  _standing(room) {
    const { stage } = this, beat = Math.floor(this.t * 10);
    if (room.door) {
      this._put('door', room.door.x - 15, room.door.y - 38, 30, 38);
      const o = this._set(room.door.x - 7, room.door.y - 29, 14, 29, 8, 9, 14, 29);
      o.glow = 0.75 + Math.sin(this.t * 2) * 0.1;
      stage.image('door', o);
    }
    for (const l of room.lamps) {
      if (l.post) {
        this._put('lampPost', l.x - 9, l.y - 7, 18, 44);
        const o = this._set(l.x - 4, l.y - 3, 8, 7, 5, 4, 8, 7);
        o.glow = 1;
        stage.image('lampPost', o);
      } else {
        this._put('torch', l.x - 5, l.y + 1, 10, 16);
        this._flame(l.x, l.y + 7, 0.75, beat + Math.floor(l.x));
      }
    }
    room.braziers.forEach((b, i) => {
      this._put('brazier', b.x - 12, b.y - 24, 24, 24, b.lit ? 24 : 0, 0);
      const much = this.pots[i].power / 1.4;
      if (much > 0.05) this._flame(b.x, b.y - 17, 0.6 + much * 0.75, beat + i);
    });
    if (room.gate) for (let y = room.gate.y; y < room.gate.y + room.gate.h; y += 16) if (y > room.gate.top - 16) this._put('pieces', room.gate.x, y, 9, 16, 47);
  }

  _flame(x, y, size, frame) {
    const o = this._set(x - 6 * size, y - 16 * size, 12 * size, 16 * size, (frame % 4) * 12, 0, 12, 16);
    o.glow = 1;
    o.relief = 0;
    this.stage.image('flames', o);
  }

  _coins(room) {
    const turn = Math.floor(this.t * 9);
    for (const c of room.coins) {
      if (c.taken) continue;
      const o = this._set(c.x - 4, c.y - 9 + Math.sin(this.t * 3 + c.x) * 1.5, 9, 9, ((turn + Math.floor(c.x / 16)) % 6) * 9, 0, 9, 9);
      o.glow = 0.45;
      this.stage.image('coin', o);
    }
  }

  _guard(foe, x, y) {
    const clips = CLIPS.guard, { stage } = this, { mood, t } = foe;
    if (foe.down && t > 2.4) return;
    let frame = clips.stand[Math.floor(this.t * 1.6) % 2];
    if (foe.down) frame = t < 0.16 ? clips.hurt[0] : clips.down[0];
    else if (mood === FoeMood.Windup) frame = clips.windup[Math.floor(t * 14) % 2];
    else if (mood === FoeMood.Lunge) frame = clips.lunge[0];
    else if (mood === FoeMood.Recover) frame = clips.recover[0];
    else if (mood === FoeMood.Hurt) frame = clips.hurt[0];
    else if (Math.abs(foe.vx) > 6) frame = clips.walk[Math.floor(((foe.facing * x) / 5 + 600) % 6)];
    const back = foe.facing < 0, left = back ? x - (GUARD.w - GUARD.x) : x - GUARD.x;
    const o = this._set(left, y - GUARD.h, GUARD.w, GUARD.h, frame * GUARD.w, 0, GUARD.w, GUARD.h);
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
    const g = this._set(x + foe.facing * eye.x - 1, y + eye.y, 3, 1, 0, 0, 4, 4);
    g.glow = 1;
    g.tint = e;
    stage.image('spot', g);
    if (mood === FoeMood.Windup) {
      // The blade catches the light just before it comes down
      const tip = GUARD_TIP[frame], big = 2 + 5 * Math.min(1, t / foe.windup);
      const s = this._set(x + foe.facing * tip.x - big / 2, y + tip.y - big / 2, big, big, 0, 0, 4, 4);
      s.rot = this.t * 9;
      s.oy = 0.5;
      s.glow = 1;
      s.add = true;
      stage.image('spot', s);
      s.oy = 1;
    }
    const mark = mood === FoeMood.Notice || mood === FoeMood.Search ? 0 : mood === FoeMood.Chase && t < 0.7 ? 9 : -1;
    if (mark < 0) return;
    const m = this._set(x - 4, y - 42 - Math.max(0, 0.15 - t) * 40, 9, 11, mark, 0, 9, 11);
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
    let frame = clipFrame(HERO_CLIPS.idle, this.t);
    if (state === Move.Dash) frame = clips.dash[0];
    else if (state === Move.Hurt) frame = clips.hurt[0];
    else if (state === Move.Climb) frame = clips.climb[Math.floor(Math.abs(y) / 7) % 2];
    else if (state === Move.Wall) frame = clips.wall[0];
    else if (state === Move.Air) frame = vy < -70 ? clips.rise[0] : vy < 70 ? clips.top[0] : clips.fall[0];
    else if (Math.abs(hero.vx) > 14) frame = clips.run[Math.floor(this.stride / 6.5) % 8];
    const back = (state === Move.Wall ? hero.wall : hero.facing) < 0, w = HERO.w * this.squash.x, h = HERO.h * this.squash.y;
    const o = this._set(x - (back ? HERO.w - HERO.x : HERO.x) * this.squash.x, y - h, w, h, frame * HERO.w, 0, HERO.w, HERO.h);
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
    const l = this._set(lx - 3, ly - 4, 7, 9, 0, 0, 7, 9);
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
