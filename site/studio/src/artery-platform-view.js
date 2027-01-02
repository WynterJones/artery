// Draws a side-scroller made with artery-platformer.js, on Artery's 2D engine: the hero and their lantern, the
// enemies, lamps, fires, coins and lifts, and what happens on screen when someone jumps, lands, hits or gets hit.
// It reads the game and never changes it. You bring the pictures, and the parts that make the place yours:
//   class View extends PlatformView {
//     constructor(canvas, options) { super(canvas, { paint, figures: { hero: HERO, foe: GUARD }, looks: LOOKS, ...options }); }
//     behind(room) { ... }       the sky and the far hills
//     standing(room) { ... }     the door, the lamps and the gate
//   }
//
// Pictures it looks for, by name: `flames` (4 across, 12 by 16), `coin` (6 across, 9 by 9), `lantern` (7 by 9),
// `marks` (? and !, 9 by 11), `lift` (32 by 12), `spot` (4 by 4, white), `pieces` and one sheet of rock for each look.
import { Engine2D } from './artery-engine2d.js?v=b5b7ea07f8';
import { FoeMood } from './artery-foes2d.js?v=b5b7ea07f8';
import { Move } from './artery-move2d.js?v=b5b7ea07f8';
import { Phase2D } from './artery-platformer.js?v=b5b7ea07f8';
import { Tile } from './artery-tiles2d.js?v=b5b7ea07f8';

/** Everything you can set here. Anything in LOOK_2D works too, like `height` or `particles`. */
export const PLATFORM_LOOK = Object.freeze({
  // One for each kind of place, by level id: `{ambient, haze, tint}`. A level with no look of its own gets the first
  looks: { place: { ambient: [0.27, 0.29, 0.45], haze: 0.07, tint: [1, 1, 1] } },
  rock: { variants: 1 }, // for `engine.stone`
  pieces: { [Tile.Ledge]: 0, [Tile.Ladder]: 16, [Tile.Hurt]: 32 }, // where each one is on the `pieces` sheet
  fire: [1, 0.62, 0.28], lantern: [1, 0.8, 0.5], post: [1, 0.74, 0.42], blood: [1, 0.22, 0.16], // the colors of things
  carry: 128, // how far your own light reaches
});

/**
 * `figures.hero` and `figures.foe` say where things are on a sheet of animation frames:
 *   {sheet, w, h, x, y, clips}        the size of one frame, where the feet are in it, and which frames are which
 * The hero's clips are idle, run, climb, dash, hurt, wall, rise, top and fall. A foe's are stand, walk, windup,
 * lunge, recover, hurt and down. Foes can also have `eyes` and `tips`, one `{x, y}` per frame from the feet.
 */
const HERO = { sheet: 'hero', rest: 4, stride: 6.5 }; // frames a second standing still, and pixels to a step
const FOE = { sheet: 'guard', mark: 42 }; // how high the ? and ! float
// Round and round a clip of any length, and the right way round left of zero too
const nth = (clip, n) => clip[((Math.floor(n) % clip.length) + clip.length) % clip.length];
const CLIPS = { hero: ['idle', 'run', 'climb', 'dash', 'hurt', 'wall', 'rise', 'top', 'fall'], foe: ['stand', 'walk', 'windup', 'lunge', 'recover', 'hurt', 'down'] };

export class PlatformView {
  /** `paint(engine)` adds your pictures. `calm` turns off shaking and flashing. */
  constructor(canvas, { paint, figures = {}, calm = false, ...look } = {}) {
    for (const [who, needs] of Object.entries(CLIPS)) {
      const missing = needs.filter((c) => !figures[who]?.clips?.[c]?.length);
      if (missing.length) throw new Error(`PlatformView needs clips for the ${who}: ${missing.join(', ')}`);
    }
    const mine = {}, engines = {};
    for (const [k, value] of Object.entries(look)) (k in PLATFORM_LOOK ? mine : engines)[k] = value;
    this.look = { ...PLATFORM_LOOK, ...mine };
    this.figures = { hero: { ...HERO, ...figures.hero }, foe: { ...FOE, ...figures.foe } };
    const engine = this.engine = new Engine2D(canvas, { ...engines, calm });
    this.stage = engine.stage, this.light = engine.light, this.fx = engine.fx;
    paint?.(engine);
    this.stride = 0;
    this.hanging = { x: 0, y: 0 }; // the lantern swings a little behind you
    this.room = null;
    this._flash = [1, 1, 1, 0];
    this._dark = [0.4, 0.38, 0.46];
    this._pool = [0.12, 0.3, 0.36];
    this._eye = [0, 0, 0];
  }

  calm(on) { this.engine.calm(on); }

  /** Under 1 while a hit holds everything still. */
  get rate() { return this.engine.rate; }

  // --- What a game draws itself ---

  /** Behind the rock: sky, hills, a back wall. */
  behind() {}
  /** Standing on the rock: the door, lamps, fires and the gate. */
  standing() {}
  /** In front of everyone. */
  front() {}

  lift(l, x, y) { this.engine.put('lift', x, y, 32, 12); }

  // --- A new room ---

  _enter(game) {
    const { engine, light } = this, { room } = game, { tiles, level, solids } = room, { looks, fire, post, lantern, carry } = this.look;
    this.room = room;
    this.theme = level.id in looks ? level.id : Object.keys(looks)[0];
    const look = looks[this.theme];
    this._hang(game.hero, Infinity);
    engine.enter({
      tiles, solids, ambient: look.ambient, haze: look.haze, tint: look.tint,
      water: level.water ? { y: level.water * tiles.size, h: 70, tint: [0.1, 0.5, 0.58], ripple: 1.6, reflect: 0.36, pools: true, ...look.water } : null,
      weather: level.weather ? { kind: level.weather, amount: 110, wind: 26, ...look.weather } : null,
    }, game.hero);
    this.lantern = light.lamp({ radius: carry, color: lantern, power: 1.05, flicker: 0.12, z: 30 });
    this.fires = room.lamps.map((l) => light.lamp({ x: l.x, y: l.y, radius: l.radius * 1.25, color: l.post ? post : fire, power: 1.15, flicker: l.post ? 0.05 : 0.35, z: 26 }));
    this.pots = room.beacons.map((b) => light.lamp({ x: b.x, y: b.y - 25, radius: 200, color: fire, power: b.lit ? 1.4 : 0, flicker: 0.35, z: 30 }));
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

  /** Call after the tick. */
  step(dt, game) {
    const { hero } = game;
    if (this.room !== game.room) this._enter(game);
    if (hero.grounded) this.stride += Math.abs(hero.vx) * dt;
    this._hang(hero, dt);
    if (hero.state === Move.Dash && game.tick % 2 === 0) this._ghost(hero);
    if (hero.state === Move.Wall && game.tick % 6 === 0) this.fx.emit('dust', hero.x + hero.wall * 5, hero.y - 6, 1);
    game.room.beacons.forEach((b, i) => {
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
    this.fx.ghost(this.figures.hero.sheet, { x, y, w, h, flip, src: { ...src } }, { tint: [0.35, 0.85, 0.95], alpha: 0.45, seconds: 0.22 });
  }

  /** What just happened, from the game's `on`. This is where a hit gets its weight. Add your own and call super. */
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
      light.burst(x, y, { radius: 260, color: this.look.fire, power: 1.6, seconds: 0.6, shadows: true });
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
    else if (what === 'hurt' && who === this.hero) { engine.hit(120, who.vx * 0.03, 0.55); light.flash(this.look.blood, 0.35, 0.3); fx.emit('spark', x, y - 12, 10, { tint: this.look.blood }); }
    else if (what === 'splash') { fx.emit('splash', x, y - 4, 26, { area: 10, speed: 1.7, size: 1.4 }); light.shock(x, y, { size: 70, power: 4 }); }
    else if (what === 'spiked') { engine.hit(90, 0, 0.5); light.flash(this.look.blood, 0.3, 0.3); }
  }

  // --- Every frame ---

  /** `alpha` is how far we are into the next tick, 0 to 1. */
  draw(game, dt, alpha = 1) {
    if (this.room !== game.room) this._enter(game);
    const { engine, light } = this, { room, hero } = game;
    this.hero = hero;
    engine.step(dt, hero, alpha);
    const hx = engine.at(hero.x, hero.wasX), hy = engine.at(hero.y, hero.wasY);
    this.lantern.on = game.lamp && game.phase !== Phase2D.Lost;
    this.lantern.x = room.tiles.at(this.hanging.x, this.hanging.y) === Tile.Solid ? hx : this.hanging.x;
    this.lantern.y = this.hanging.y;
    light.saturation = game.phase === Phase2D.Lost ? 0.25 : 1;
    engine.iris(game.wipe, hx, hy - 12);
    if (!engine.begin()) return;
    this.behind(room);
    engine.stone(this.theme, this.look.rock);
    engine.pieces('pieces', this.look.pieces);
    this.standing(room);
    for (const l of room.lifts) this.lift(l, engine.at(l.x, l.wasX), engine.at(l.y, l.wasY));
    this.coins(room);
    for (const foe of room.crowd.foes) this.foe(foe, engine.at(foe.x, foe.wasX), engine.at(foe.y, foe.wasY));
    this.person(game, hx, hy);
    this.fx.draw(engine.stage);
    this.front(room);
    engine.end();
  }

  // --- Pieces to draw with ---

  /** One picture of its own, standing on x, y. A chain hangs from there instead. `depth` under 1 is further away. */
  prop(key, x, y, depth) {
    const t = this.stage.textures.get(key), hangs = key === 'chain';
    const o = this.engine.cell(Math.round(x - t.w / 2), hangs ? y : y - t.h, t.w, t.h, 0, 0, t.w, t.h);
    o.depth = depth;
    this.stage.image(key, o);
  }

  /** A flame from the `flames` sheet, its foot on x, y. */
  flame(x, y, size, frame) {
    const o = this.engine.cell(x - 6 * size, y - 16 * size, 12 * size, 16 * size, (frame % 4) * 12, 0, 12, 16);
    o.glow = 1;
    o.relief = 0;
    this.stage.image('flames', o);
  }

  /** The top of the water, seen from behind it. Call it at the end of `behind`. */
  water() {
    const { stage } = this, wide = stage.viewW;
    if (!this.light.water) return;
    const o = this.engine.cell(stage.camera.x - 8, this.light.water.y, wide + 16, 90, 0, 0, 4, 4);
    o.wet = 1;
    o.relief = 0;
    o.tint = this._pool;
    stage.image('spot', o);
  }

  /** Everything to pick up, turning and bobbing. */
  coins(room) {
    const turn = Math.floor(this.engine.time * 9);
    for (const c of room.coins) {
      if (c.taken) continue;
      const o = this.engine.cell(c.x - 4, c.y - 9 + Math.sin(this.engine.time * 3 + c.x) * 1.5, 9, 9, ((turn + Math.floor(c.x / 16)) % 6) * 9, 0, 9, 9);
      o.glow = 0.45;
      this.stage.image('coin', o);
    }
  }

  /** An enemy, feet on x, y. Its eyes glow, and its blade catches the light just before it swings. */
  foe(foe, x, y) {
    const { stage } = this, { mood, t } = foe, spec = this.figures.foe, { clips } = spec;
    if (foe.down && t > 2.4) return;
    let frame = nth(clips.stand, this.engine.time * 1.6);
    if (foe.down) frame = t < 0.16 ? clips.hurt[0] : clips.down[0];
    else if (mood === FoeMood.Windup) frame = nth(clips.windup, t * 14);
    else if (mood === FoeMood.Lunge) frame = clips.lunge[0];
    else if (mood === FoeMood.Recover) frame = clips.recover[0];
    else if (mood === FoeMood.Hurt) frame = clips.hurt[0];
    else if (Math.abs(foe.vx) > 6) frame = nth(clips.walk, (foe.facing * x) / 5);
    const back = foe.facing < 0, left = back ? x - (spec.w - spec.x) : x - spec.x;
    const o = this.engine.cell(left, y - spec.h, spec.w, spec.h, frame * spec.w, 0, spec.w, spec.h);
    o.flip = back;
    o.alpha = foe.down ? Math.min(1, (2.4 - t) * 2) : 1;
    if (mood === FoeMood.Hurt && t < 0.09) o.flash = this._tone(1, 1, 1, 0.85);
    else if (mood === FoeMood.Windup) o.flash = this._tone(1, 0.25, 0.15, 0.12 + 0.3 * Math.min(1, t / foe.windup) * (Math.floor(t * 20) % 2));
    stage.image(spec.sheet, o);
    if (foe.down) return;
    const eye = spec.eyes?.[frame], tip = spec.tips?.[frame];
    if (eye) this._look(foe, x + foe.facing * eye.x - 1, y + eye.y);
    if (tip && mood === FoeMood.Windup) {
      const big = 2 + 5 * Math.min(1, t / foe.windup);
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
    const m = this.engine.cell(x - 4, y - spec.mark - Math.max(0, 0.15 - t) * 40, 9, 11, mark, 0, 9, 11);
    m.glow = 1;
    stage.image('marks', m);
  }

  _look({ mood }, x, y) {
    const angry = mood !== FoeMood.Patrol && mood !== FoeMood.Search, e = this._eye;
    e[0] = 1;
    e[1] = angry ? 0.25 : 0.8;
    e[2] = angry ? 0.12 : 0.35;
    const g = this.engine.cell(x, y, 3, 1, 0, 0, 4, 4);
    g.glow = 1;
    g.tint = e;
    this.stage.image('spot', g);
  }

  _tone(r, g, b, much) {
    const f = this._flash;
    f[0] = r; f[1] = g; f[2] = b; f[3] = much;
    return f;
  }

  // Where the hero's picture goes, feet on x, y
  _hero(hero, x, y) {
    const spec = this.figures.hero, { clips } = spec, { state, vy } = hero;
    let frame = nth(clips.idle, this.engine.time * spec.rest);
    if (state === Move.Dash) frame = clips.dash[0];
    else if (state === Move.Hurt) frame = clips.hurt[0];
    else if (state === Move.Climb) frame = nth(clips.climb, Math.abs(y) / 7);
    else if (state === Move.Wall) frame = clips.wall[0];
    else if (state === Move.Air) frame = vy < -70 ? clips.rise[0] : vy < 70 ? clips.top[0] : clips.fall[0];
    else if (Math.abs(hero.vx) > 14) frame = nth(clips.run, this.stride / spec.stride);
    const back = (state === Move.Wall ? hero.wall : hero.facing) < 0, w = spec.w * this.engine.squash.x, h = spec.h * this.engine.squash.y;
    const o = this.engine.cell(x - (back ? spec.w - spec.x : spec.x) * this.engine.squash.x, y - h, w, h, frame * spec.w, 0, spec.w, spec.h);
    o.flip = back;
    return o;
  }

  /** You, blinking while nothing can hurt you, with the lantern swinging a little behind. */
  person(game, x, y) {
    const { hero } = game, { stage } = this;
    if (hero.safe > 0 && hero.state !== Move.Hurt && Math.floor(hero.safe * 14) % 2) return;
    const lx = this.lantern.x, ly = this.lantern.y, o = this._hero(hero, x, y);
    if (hero.state === Move.Hurt && hero.t < 0.1) o.flash = this._tone(1, 1, 1, 0.9);
    stage.image(this.figures.hero.sheet, o);
    const l = this.engine.cell(lx - 3, ly - 4, 7, 9, 0, 0, 7, 9);
    l.rot = (x + hero.facing * 8 - this.hanging.x) * 0.06;
    l.oy = 0;
    l.glow = game.lamp ? 1 : 0;
    l.tint = game.lamp ? null : this._dark;
    stage.image('lantern', l);
    l.oy = 1;
  }
}
