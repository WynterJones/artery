// Everything you see of this game: the keep, the guards and your hands, drawn by Artery's 3D engine.
// It only reads the game. Nothing in here can change who wins.
// The camera, light, shadows, sparks and marks are the engine's (../src/artery-engine3d.js), so they get
// better when you sync the SDK. Don't write your own: change the look with the options below.
import { Engine3D, T } from '../src/artery-engine3d.js';
import { burstKit } from '../src/artery-burst.js';
import { Guard, loadFigures } from './guards.js';
import { Hands } from './hands.js';
import { State } from './game.js';
import { LAMPS, roomAt } from './keep.js';
import { World } from './world.js';

/** How the keep looks. Everything you can set is in LOOK_3D, at the top of artery-engine3d.js. */
const LOOK = { lines: 400, background: 0x080a16, fog: 0.045 };
const CLOSE = 2.6; // metres. A last shot from nearer than this blows a guard apart
const mix = (a, b, t) => a + (b - a) * t;

export class View {
  static async load(canvas, options) {
    const [world, figures] = await Promise.all([World.load(), loadFigures()]);
    return new View(canvas, world, figures, options);
  }

  /** `noise(what, x, z)` hears what only the picture knows: a body bursting, and its pieces landing. */
  constructor(canvas, world, figures, { calm = false, noise = () => {} } = {}) {
    const engine = this.engine = new Engine3D(canvas, { ...LOOK, lamps: LAMPS, roomAt: (x, z) => roomAt(x, z)?.id, calm });
    this.world = world, this.figures = figures, this.noise = noise, this.gl = engine.gl;
    engine.add(world.root, { casts: false });
    world.cast(engine);
    this.hands = new Hands(world.glow);
    this.frame = { p: null, reload: 0, flash: 0 };
    this.guards = new Map();
    this.at = new T.Vector3();
    // Bodies that come apart. Nothing is fetched for it until gore() is called
    this.bursts = burstKit(T, engine.scene, { keep: 3, ceiling: (x, z) => roomAt(x, z)?.ceiling ?? Infinity, drops: engine.small ? 140 : 300, stains: engine.small ? 90 : 160, onLand: (c) => c.kilos > 4 && noise('land', c.pos.x, c.pos.z) });
    this.gory = this.cutting = false;
    this.cut = new Set(); // the kinds of guard whose pieces are here
  }

  calm(on) { this.engine.calm(on); }

  /** Half the width of the view, in radians. Anything further round than this is off the screen. */
  get halfView() { return this.engine.halfView; }

  /** Whether a guard can burst. The pieces are 2.4 MB, so they're only fetched once it's on. */
  async gore(on, game) {
    this.gory = on;
    if (!on) {
      // Whoever lies in pieces lies there whole instead, and the blood goes
      for (const g of this.guards.values()) g.whole();
      return this.bursts.reset();
    }
    if (this.cutting) return;
    this.cutting = true;
    try {
      for (const [kind, { file, pieces }] of this.figures) {
        if (this.cut.has(kind)) continue;
        const { bodies, materials } = await this.bursts.add(file, pieces);
        this.cut.add(kind);
        for (const m of materials) this.engine.shade(m);
        for (const b of bodies) this.engine.casts(b, { moving: true });
        this.bursts.warm(() => this.warm(game()));
      }
    } catch (e) {
      // They fall over instead, and the next time it's turned on tries again
      console.warn('No pieces for the guards', e);
    }
    this.cutting = false;
  }

  // A shot to the head, or one from close up, blows a guard apart. Any other way they just fall
  #down(a, game) {
    const g = this.guards.get(a.id), { p } = game, far = Math.hypot(a.x - p.x, a.z - p.z);
    if (!this.gory || !(a.head || far < CLOSE)) return;
    g.cool();
    // The blast is a step in front of them, on your side
    const k = Math.min(0.8, far * 0.6) / Math.max(far, 0.01), y = g.root.position.y + 1;
    if (this.bursts.blow(g.figure, { from: { x: a.x + (p.x - a.x) * k, y, z: a.z + (p.z - a.z) * k } })) this.noise('burst', a.x, a.z);
  }

  /** A new run, or back to a checkpoint: the marks and sparks go, and the guards get up again. */
  reset(game) {
    for (const a of game.guards) {
      if (this.guards.has(a.id)) continue;
      const g = new Guard(a.kind, this.figures, this.world.glow);
      this.guards.set(a.id, g);
      this.engine.add(g.root, { moving: true });
    }
    this.engine.space = this.bursts.space = game.space;
    this.engine.reset();
    this.bursts.reset();
    for (const g of this.guards.values()) g.reset();
  }

  /** Draw everything once, seen or not, so the first look round a corner doesn't wait for the graphics card. */
  warm(game) { this.engine.warm(() => this.draw(game, 0, 0)); }

  /** What just happened, straight from the game. */
  event(what, x, z, who, game) {
    const { engine } = this;
    if (what === 'fire') engine.fire();
    else if (what === 'miss' && who) engine.hit(who);
    else if (what === 'hit') engine.spark(x, game.space.floorAt(x, z) + 1.25, z);
    else if (what === 'shot') engine.shot(this.guards.get(who.id).muzzle.getWorldPosition(this.at), who.targetX, who.targetY, who.targetZ);
    else if (what === 'down') this.#down(who, game);
    else if (what === 'hurt') engine.hurt = 1;
  }

  /** One picture. `alpha` is how far we are into the next tick, `turn` is looking you've done since the last one. */
  draw(game, dt, alpha, turn = null, tour = null) {
    const { engine } = this;
    engine.step(dt);
    if (tour) engine.look(tour.x, tour.y, tour.z, tour.yaw, tour.pitch);
    else engine.eyes(game.p, alpha, turn?.x, turn?.y);
    engine.beam(game.light && !tour);

    for (const a of game.guards) {
      const g = this.guards.get(a.id), step = Math.hypot(a.x - a.px, a.z - a.pz) <= 0.5 && a.state !== State.DOWN;
      const x = step ? mix(a.px, a.x, alpha) : a.x, z = step ? mix(a.pz, a.z, alpha) : a.z;
      g.draw(a, x, z, game.space.floorAt(x, z), game.windup(a), engine.time, dt);
    }
    this.world.step(dt, engine.time, game);
    this.bursts.step(dt);
    engine.front = tour ? null : this.#front;
    this.game = game, this.dt = dt;
    engine.draw();
  }

  // Your hands go over the room, lit by whatever lamps are near you
  #front = (engine) => {
    const { game, frame: f } = this;
    const lit = (game.light ? 0.25 : 0) + engine.lampAt(engine.camera.position);
    f.p = game.p, f.reload = game.reload, f.flash = game.flash;
    this.hands.draw(engine.renderer, f, this.dt, engine.aspect, engine.still ? 0 : 1, Math.min(1, lit), game.over);
  };
}
