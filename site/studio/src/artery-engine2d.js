// Artery's 2D engine. Every 2D game draws through this one, so a better lamp or a smoother camera here reaches
// all of them with the next SDK sync. It owns the canvas, the camera, the light, the particles, the weather
// and the weight of a hit. Your game owns the rules and the pictures, and puts them in back to front.
//
//   const engine = new Engine2D(canvas, { height: 180 });       // world pixels from top to bottom
//   engine.addImage('hero', heroSheet);
//   engine.enter({ w, h, tiles, solids, ambient: [0.3, 0.3, 0.45] }, hero);
//
//   each tick, with the rules:   engine.remember(hero); ...rules...; engine.tick(dt, hero);
//   each frame:
//     engine.step(dt, hero);                                    // the camera, the shake and the lamps
//     if (!engine.begin()) return;
//     engine.strip('hills', y, 0.3);                            // far away, side by side, all the way across
//     engine.stone('rock', ROCK);                               // the level's own blocks
//     engine.put('hero', x, y, 24, 32, frame * 24, 0);
//     engine.fx.draw(engine.stage);
//     engine.end();
//
// A game that paints its own 2D canvas asks for a fixed `size`, skips begin() and end(), and calls show(frame)
// to have it lit.
// Distances are world pixels with y pointing down. The parts are in `stage`, `light`, `fx`, `juice`, `squash`
// and `lead`, and each has its own notes at the top of its file.
import { ArteryStage2D } from './artery-2d.js?v=451007a2f7';
import { ArteryFx2D, ArterySquash } from './artery-fx2d.js?v=451007a2f7';
import { ArteryJuiceDirector } from './artery-juice.js?v=451007a2f7';
import { ArteryLight2D } from './artery-light2d.js?v=451007a2f7';
import { ArteryCameraLead } from './artery-move2d.js?v=451007a2f7';
import { Tile } from './artery-tiles2d.js?v=451007a2f7';

/** What a game gets when it doesn't ask for anything else: lit pixel art, seen from the side. */
export const LOOK_2D = Object.freeze({
  /** World pixels from top to bottom on a wide screen. A tall phone gets up to `stretch` times as many. */
  height: 180,
  stretch: 2,
  /** `{ w, h }` for a game painted at one size: that many pixels on the canvas, however big the page shows it. */
  size: null,
  /** False for smooth pictures, which then get smooth light too. */
  pixel: true,
  clear: Object.freeze([0.02, 0.02, 0.05, 1]),
  light: Object.freeze({ bloom: 0.45, vignette: 0.34, soft: 4, seep: 9, relief: 0.8 }),
  /**
   * 1 looks straight at the wall, or straight down. For a map seen at an angle it's the height of a floor tile
   * over its width, which `ArteryIso2D.tilt` gives you: lamps and shadows then lie flat on the floor.
   */
  tilt: 1,
  /** How far the camera looks ahead of a running hero. null keeps them in the middle, for games seen from above. */
  lead: Object.freeze({ ahead: 34, rise: 22 }),
  ease: 7, // how quickly the camera catches up
  particles: 700,
  shake: 24, // world pixels at full strength
});

const PLAIN = { ambient: [1, 1, 1], haze: 0, tint: [1, 1, 1] };
const grain = (x, y) => {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
};

export class Engine2D {
  /** `look` is any of LOOK_2D. `calm` is for people who've asked for less motion. */
  constructor(canvas, { calm = false, ...look } = {}) {
    for (const k of Object.keys(look)) if (!(k in LOOK_2D)) throw new Error(`Engine2D has no option called ${k}`);
    const set = this.set = { ...LOOK_2D, ...look };
    const stage = this.stage = new ArteryStage2D(canvas, { world: { w: set.height, h: set.height }, viewHeight: set.height, pixelArt: set.pixel, clear: set.clear });
    this.canvas = canvas, this.gl = stage.gl;
    this.light = stage.light = new ArteryLight2D(stage.gl, { pixel: set.pixel, tilt: set.tilt, ...LOOK_2D.light, ...set.light });
    this.fx = new ArteryFx2D(stage, { size: set.particles });
    this.juice = new ArteryJuiceDirector();
    this.squash = new ArterySquash();
    this.lead = set.lead && new ArteryCameraLead({ ...LOOK_2D.lead, ...set.lead });
    /** Seconds of play. `rate` drops under 1 while a hit holds everything still: give it to your clock. */
    this.time = 0;
    this.rate = 1;
    /** 2 shows half as much of the place, twice as big. Change it whenever you like. */
    this.zoom = 1;
    /** What the camera can see, in world pixels. */
    this.frame = { x: 0, y: 0, w: 0, h: 0 };
    this.tiles = null;
    this._alpha = 1;
    this._sky = { tiles: null, view: this.frame };
    this._o = { x: 0, y: 0, w: 0, h: 0, src: { x: 0, y: 0, w: 0, h: 0 }, depth: 1, alpha: 1, tint: null, flip: false, rot: 0, ox: 0.5, oy: 1, add: false, glow: 0, relief: 1, wet: 0, stand: 0, flash: null };
    this.calm(calm);
  }

  /** Less motion: no shake, no flashes, no weather. The light stays. */
  calm(on) {
    this.still = on;
    this.light.calm = this.fx.calm = on;
  }

  /** A picture to draw with: an image, or a canvas you painted. */
  addImage(key, image) { return this.stage.addImage(key, image); }

  /** The same, from a file. Wait for it. */
  load(key, url) { return this.stage.load(key, url); }

  // --- A new place ---

  /**
   * Start somewhere new. `w` and `h` are its size, or come from `tiles` (an ArteryTiles2D). `solids` cast shadows,
   * `walls` are outlines if you don't have tiles, and `ambient`, `haze` and `tint` set the mood.
   * `water` is `{ y, h, tint, ripple, reflect, pools }` and `weather` is `{ kind, amount, wind }`.
   * Every lamp goes, so add this place's with `engine.lamp()` after it.
   */
  enter({ tiles = null, w = tiles?.w, h = tiles?.h, walls = tiles?.outlines() ?? [], solids = [], water = null, weather = null, ambient = PLAIN.ambient, haze = PLAIN.haze, tint = PLAIN.tint }, hero = null) {
    if (!(w > 0 && h > 0)) throw new Error('Engine2D.enter needs the size of the place, or its tiles');
    const { light, fx } = this;
    this.stage.world = { w, h };
    // Copies, so a mood that fades in one place doesn't change the next one
    Object.assign(light, { ambient: [...ambient], haze, tint: [...tint], solids, water });
    light.setWalls(walls);
    light.lamps.length = 0;
    fx.clear();
    fx.weather = weather;
    this.tiles = this._sky.tiles = tiles;
    if (tiles) this._build(tiles);
    this.juice.reset();
    this.rate = 1;
    if (hero) this.cut(hero);
    else { this._size(); this._seen(); } // the weather needs to know how much sky there is
  }

  /** Put the camera on somebody at once, with no glide. */
  cut(hero) {
    this.lead?.snap(hero);
    this._follow(hero, Infinity);
  }

  /** A light: `{ x, y, radius, color, power, flicker, z, on, shadows }`. Keep it, and change those as you like. */
  lamp(opts) { return this.light.lamp(opts); }

  // --- Each tick, with the rules ---

  /** Before the tick, for everything that moves, so at() can sit between two ticks on a fast screen. */
  remember(body) {
    body.wasX = body.x;
    body.wasY = body.y;
  }

  tick(dt, hero = null) {
    this.time += dt;
    this.squash.step(dt);
    if (hero) this.lead?.step(dt, hero);
    this.fx.step(dt, this._sky);
  }

  /** A hit with some weight to it: hold still for `ms`, then shove the camera. */
  hit(ms, kick = 0, power = 0.3) {
    this.juice.triggerHitStop(ms);
    this.shove(kick, 0, power);
  }

  /** Just the shove. */
  shove(x, y, power = 0.2) { if (!this.still) this.juice.kickCamera(x, y, power); }

  // --- Each frame ---

  _follow(hero, dt) {
    const { stage, lead, set } = this, { world } = stage;
    this._size();
    const free = lead && stage.viewH > world.h * 0.9;
    stage.room = free ? { x: 0, y: -400, w: world.w, h: world.h + 800 } : null;
    const x = lead ? lead.x : hero.x, y = !lead ? hero.y : free ? lead.y + lead.rise + stage.viewH * -0.07 : lead.y;
    stage.follow(x, y, dt === Infinity ? 1 : dt, dt === Infinity ? Infinity : set.ease);
    this._seen();
  }

  _size() {
    const { stage, set, zoom } = this, { size } = set;
    if (size) {
      stage.viewH = size.h / zoom;
      stage.fit(size.w, size.h);
      return;
    }
    // A tall phone shows more sky and more ground, with the floor just above the buttons
    const shape = stage.canvas.clientHeight / Math.max(1, stage.canvas.clientWidth);
    stage.viewH = set.height * Math.max(1, Math.min(set.stretch, shape)) / zoom;
    stage.resize(Math.min(2, globalThis.devicePixelRatio || 1));
  }

  /** A new fixed size, for a painted game that has one shape for a phone and another for a desk. */
  resize(w, h) {
    this.set.size = { w, h };
    this._size();
    this._seen();
  }

  _seen() {
    const { stage, frame: f } = this;
    f.x = stage.camera.x, f.y = stage.camera.y, f.w = stage.viewW, f.h = stage.viewH;
  }

  /**
   * First thing each frame. 0 while the game's paused. `alpha` is how far we are into the next tick, for at().
   * Without a hero the camera stays where you put it, in `stage.camera`.
   */
  step(dt, hero = null, alpha = 1) {
    const { stage, juice, set } = this;
    this._alpha = alpha;
    if (hero) this._follow(hero, dt);
    else { this._size(); this._seen(); }
    const left = juice.step(dt);
    this.rate = dt > 0 ? Math.max(0.05, Math.min(1, left / dt)) : 1;
    stage.shake.x = this.still ? 0 : juice.shakeOffset[0] * set.shake;
    stage.shake.y = this.still ? 0 : juice.shakeOffset[1] * set.shake;
    this.light.step(dt);
  }

  /** Where something is between two ticks: `engine.at(foe.x, foe.wasX)`. A long way in one tick is a jump, not a step. */
  at(now, was) { return was === undefined || Math.abs(now - was) > 40 ? now : was + (now - was) * this._alpha; }

  /**
   * Where a place in the world is on the canvas, for a name or a health bar: `{ x, y, seen }` in CSS pixels from
   * the corner of the canvas. `z` is only there so the same call works in the 3D engine.
   */
  over(x, y, z = 0, out = {}) {
    const v = this._shown || this.frame, { clientWidth: w, clientHeight: h } = this.canvas;
    const px = (x - v.x) / v.w, py = (y - v.y) / v.h;
    out.x = px * w, out.y = py * h;
    out.seen = px >= 0 && px <= 1 && py >= 0 && py <= 1;
    return out;
  }

  /** Close the picture in to a circle round a place, 0 to 1. */
  iris(much, x, y) {
    const v = this._shown || this.frame;
    this.light.wipe('iris', much, { x: (x - v.x) / v.w, y: (y - v.y) / v.h });
  }

  /** False when the graphics card is away, so skip the frame. */
  begin() {
    this._shown = null;
    return this.stage.begin();
  }

  end() { this.stage.end(); }

  /**
   * Light a canvas the game painted itself, showing `view` of the world. `over` is a second one that stays bright,
   * for words. `guide` is an ArteryGuide2D that says which pixels stand up from the floor and which shine.
   */
  show(painted, view, over = null, guide = null) {
    this._shown = view;
    this.light.show(painted, view, over, guide);
  }

  // --- Pictures ---

  /** Queue one picture, with everything else set back to plain. */
  put(key, x, y, w, h, sx = 0, sy = 0, sw = w, sh = h) { this.stage.image(key, this.cell(x, y, w, h, sx, sy, sw, sh)); }

  /**
   * The same, for a picture that needs more. It hands you the one set of options there is, so change it,
   * give it to draw(), and don't keep it: depth, alpha, tint, flip, rot, ox, oy, add, glow, relief, wet, stand, flash.
   */
  cell(x, y, w, h, sx = 0, sy = 0, sw = w, sh = h) {
    const o = this._o, s = o.src;
    o.x = x; o.y = y; o.w = w; o.h = h;
    s.x = sx; s.y = sy; s.w = sw; s.h = sh;
    o.depth = o.alpha = o.relief = o.oy = 1;
    o.ox = 0.5;
    o.glow = o.rot = o.wet = o.stand = o.skew = 0;
    o.tint = o.flash = null;
    o.flip = o.add = false;
    return o;
  }

  draw(key, cell = this._o) { this.stage.image(key, cell); }

  /** The same picture side by side, all the way across. A `depth` below 1 is further away, so it moves less. */
  strip(key, y, depth = 1, glow = 0, tint = null) {
    const { stage } = this, picture = stage.textures.get(key);
    if (!picture) return; // still loading
    const { w, h } = picture, left = stage.camera.x * depth;
    for (let x = Math.floor(left / w) * w - w; x < left + stage.viewW + w; x += w) {
      const o = this.cell(x, y, w, h);
      o.depth = depth;
      o.glow = glow;
      o.tint = tint;
      o.relief = depth === 1 ? 1 : 0;
      stage.image(key, o);
    }
  }

  // Work out once which picture each block needs, and how deep in the rock it is
  _build(tiles) {
    const { cols, rows } = tiles, solid = (x, y) => tiles.cell(x, Math.max(0, Math.min(rows - 1, y))) === Tile.Solid;
    this._edges = new Uint8Array(cols * rows);
    this._depths = new Uint8Array(cols * rows);
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        if (!solid(x, y)) continue;
        const i = y * cols + x;
        this._edges[i] = (solid(x, y - 1) ? 1 : 0) | (solid(x + 1, y) ? 2 : 0) | (solid(x, y + 1) ? 4 : 0) | (solid(x - 1, y) ? 8 : 0);
        let deep = 0;
        while (deep < 7) {
          const r = deep + 1;
          let shut = true;
          for (let a = -r; a <= r && shut; a++) shut = solid(x + a, y - r) && solid(x + a, y + r) && solid(x - r, y + a) && solid(x + r, y + a);
          if (!shut) break;
          deep++;
        }
        this._depths[i] = deep;
      }
    }
  }

  /**
   * The level's solid blocks, and past its edge the last one carries on. The sheet has 16 pictures across, one for
   * each set of neighbours (1 above, 2 right, 4 below, 8 left, added up), and `variants` rows picked at random.
   * `deep` is a list of tints from the surface inwards.
   */
  stone(key, { variants = 1, deep = null } = {}) {
    const { stage, tiles } = this, { size, cols, rows } = tiles;
    const x0 = Math.floor((stage.camera.x + stage.shake.x) / size) - 1, x1 = x0 + Math.ceil(stage.viewW / size) + 3;
    const y0 = Math.floor((stage.camera.y + stage.shake.y) / size) - 1, y1 = y0 + Math.ceil(stage.viewH / size) + 3;
    const o = this.cell(0, 0, size, size);
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const cx = Math.max(0, Math.min(cols - 1, x)), cy = Math.max(0, Math.min(rows - 1, y)), i = cy * cols + cx;
        if (tiles.kinds[i] !== Tile.Solid) continue;
        const beyond = y - cy;
        o.x = x * size;
        o.y = y * size;
        o.src.x = (beyond || x !== cx ? 15 : this._edges[i]) * size;
        o.src.y = Math.floor(grain(x, y) * variants) * size;
        o.tint = deep ? deep[Math.min(deep.length - 1, this._depths[i] + Math.max(0, beyond))] : null;
        stage.image(key, o);
      }
    }
  }

  /** The other kinds of tile, from one sheet. `where` is `{ [Tile.Ledge]: 0, [Tile.Ladder]: 16 }`, x in the sheet. */
  pieces(key, where) {
    const { stage, tiles, frame } = this, { size, cols, rows } = tiles;
    const x0 = Math.max(0, Math.floor((frame.x + stage.shake.x) / size) - 1), x1 = Math.min(cols, x0 + Math.ceil(frame.w / size) + 4);
    const y0 = Math.max(0, Math.floor((frame.y + stage.shake.y) / size) - 1), y1 = Math.min(rows, y0 + Math.ceil(frame.h / size) + 4);
    const o = this.cell(0, 0, size, size);
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const at = where[tiles.kinds[y * cols + x]];
        if (at === undefined) continue;
        o.x = x * size;
        o.y = y * size;
        o.src.x = at;
        stage.image(key, o);
      }
    }
  }

  /** The game's over and the page isn't: let go of the canvas and the graphics memory. */
  destroy() { this.stage.destroy(); }
}
