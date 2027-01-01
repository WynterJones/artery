// What you see of a first-person game: the room, the people in it and your hands, drawn by the 3D engine from
// what the rules (artery-shooter.js) say. It only reads the game, so nothing in here can change who wins. You
// bring the room and the people, and this does the rest: the camera, whose shot goes where, bodies coming
// apart, and drawing everything once up front so the first look round a corner doesn't wait.
//   const view = new ShooterView(canvas, {
//     world, figures, make: (foe) => new Walker(figures.get('guard'), { arms: ARMS.pistol }),
//     look: { lines: 400, fog: 0.045 }, lamps: LAMPS, roomAt, calm, noise,
//   })
//   view.reset(game)                                    a new run, or back to a checkpoint
//   view.event(what, x, z, who, game)                   everything the rules report
//   view.draw(game, dt, alpha, run.turn)                once per picture
// `world` needs `root`, and can have `cast(engine)`, `step(dt, time, game)` and `glow`, a picture from halo().
import { Engine3D, T } from './artery-engine3d.js';
import { Gore } from './artery-gore.js';
import { Hands } from './artery-hands.js';
import { Cast } from './artery-walker.js';

export class ShooterView {
  /**
   * `look` is anything in LOOK_3D. `roomAt(x, z)` returns the room somebody is in, with its `id` and `ceiling`.
   * `noise(what, x, z)` hears what only the picture knows: 'burst' and 'land'. `hands` and `gore` are the options
   * those two take, and `hands: null` leaves your hands out. `belt` is how much of your own light falls on them.
   */
  constructor(canvas, { world, figures, make, look = {}, lamps = [], roomAt = () => null, calm = false, noise, hands = {}, gore = {}, belt = 0.25 }) {
    const engine = this.engine = new Engine3D(canvas, { ...look, lamps, roomAt: (x, z) => roomAt(x, z)?.id, calm });
    this.world = world, this.belt = belt, this.gl = engine.gl;
    engine.add(world.root, { casts: false });
    world.cast?.(engine);
    this.cast = new Cast(engine, make);
    /** Bodies that come apart. Nothing is fetched for it until bursting() is called. */
    this.gore = new Gore(engine, this.cast, figures, { noise, ceiling: (x, z) => roomAt(x, z)?.ceiling ?? Infinity, ...gore });
    this.now = { player: null };
    this.hands = hands && new Hands(world.glow, hands);
    this.front = this.hands?.front(() => this.now) ?? null;
    this.at = new T.Vector3();
  }

  calm(on) { this.engine.calm(on); }

  /** Half the width of the view, in radians. Anything further round than this is off the screen. */
  get halfView() { return this.engine.halfView; }

  /** Whether people can burst. Their pieces are only fetched once it's on. `game()` returns the run there is by then. */
  bursting(on, game) { return this.gore.turn(on, () => this.warm(game())); }

  /** A new run, or back to a checkpoint: the marks and sparks go, and everybody gets up again. */
  reset(game) {
    this.engine.space = game.space;
    this.engine.reset();
    this.gore.reset(game.space);
    this.cast.reset(game.foes);
  }

  /** Draw everything once, seen or not. */
  warm(game) { this.engine.warm(() => this.draw(game, 0, 0)); }

  /** What just happened, straight from the rules. */
  event(what, x, z, who, game) {
    const { engine } = this;
    if (what === 'fire') engine.fire();
    else if (what === 'miss' && who) engine.hit(who);
    else if (what === 'hit') engine.spark(x, game.space.floorAt(x, z) + 1.25, z);
    else if (what === 'shot') engine.shot(this.cast.get(who.id).muzzle.getWorldPosition(this.at), who.targetX, who.targetY, who.targetZ);
    else if (what === 'down') this.gore.down(who, game.p, { sure: who.head });
    else if (what === 'hurt') engine.hurt = 1;
  }

  /** One picture. `alpha` is how far we are into the next tick, `turn` is looking you've done since the last one, and `tour` is `{x, y, z, yaw, pitch}` for a camera of its own. */
  draw(game, dt, alpha, turn = null, tour = null) {
    const { engine, now } = this;
    engine.step(dt);
    if (tour) engine.look(tour.x, tour.y, tour.z, tour.yaw, tour.pitch);
    else engine.eyes(game.p, alpha, turn?.x, turn?.y);
    engine.beam(game.light && !tour);
    this.cast.draw(game, dt, alpha);
    this.world.step?.(dt, engine.time, game);
    this.gore.step(dt);
    now.player = game.p, now.reload = game.reload, now.flash = game.flash, now.hidden = game.over, now.dt = dt;
    now.light = game.light ? this.belt : 0;
    engine.front = tour ? null : this.front;
    engine.draw();
  }
}
