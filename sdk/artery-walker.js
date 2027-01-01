// People in a 3D game: a figure made by `artery-figure`, moved by whatever your rules say about it. It picks
// the walk, jog, crouch or fall that fits how fast it's really going, so its feet don't slide, and lays the
// arms on top: winding up, striking, being hit. Only for games on the 3D engine.
//   const files = await loadFigures('./assets/models', ['guard'])
//   const cast = new Cast(engine, (foe) => new Walker(files.get('guard'), { paces: PACES, hold: gun, arms: ARMS.pistol }))
//   cast.reset(game.foes)
//   cast.draw(game, dt, alpha)        once per picture
import { T } from './artery-engine3d.js';
import { loadFigure } from './artery-figure.js';
import { FoeState } from './artery-fps.js';

/** How the arms go with what's in them. Each move is one a figure can be made with. */
export const ARMS = {
  pistol: { idle: 'Pistol_Idle_Loop', wind: 'Pistol_Aim_Neutral', strike: 'Pistol_Shoot' },
  // `lands` is how far into the swing it hits, in seconds, so it can be timed to the rules
  swing: { idle: 'Sword_Idle', wind: 'Sword_Attack', strike: 'Sword_Attack', lands: 0.43 },
  none: { idle: 'Idle_Loop' },
};

// A move can only be sped up or slowed down so far before it looks wrong, and a minus sign walks it backwards
const rate = (v, least, most) => Math.sign(v) * Math.min(most, Math.max(least, Math.abs(v)));
const mix = (a, b, t) => a + (b - a) * t;

/** The figures, by name. `pieces` is where the file with each one cut into pieces is, for `Gore`. */
export async function loadFigures(base, names) {
  const files = await Promise.all(names.map((n) => loadFigure(T, `${base}/${n}.glb`)));
  return new Map(names.map((name, i) => [name, { name, file: files[i], pieces: `${base}/${name}-pieces.glb` }]));
}

export class Walker {
  /**
   * `figure` is one from loadFigures. `paces` is how fast its walk, jog and creep cover the ground at their own
   * speed, in metres a second. `hold` is `{root, tip, materials}`: what's in its hand, and where shots leave it.
   * `eyes` is `{forward, high, apart}` on the standing figure, for eyes that glow in the dark. `wind` is how many
   * seconds its attack takes to land. `without` names a material to leave off, and `tint` colors the rest.
   */
  constructor(figure, { scale = 1, paces = {}, arms = ARMS.none, hold = null, eyes = null, wind = 1, tint = null, without = null, glow = null, flare = 0.5 } = {}) {
    Object.assign(this, { source: figure, scale, paces, arms, wind, flare });
    const f = this.figure = figure.file.make({ own: true });
    // What moves about the room. The figure inside it can be swapped for its pieces
    this.root = new T.Group();
    this.root.add(f.root);
    for (const m of f.meshes) if (without && m.material.name === without) m.visible = false;
    if (tint !== null) for (const m of f.materials) m.color.multiply(new T.Color(tint));
    /** Where its shots leave from. */
    this.muzzle = new T.Object3D();
    if (hold) {
      f.hold(hold.root);
      this.muzzle.position.set(...(hold.tip ?? [0, 0, 0]));
      hold.root.add(this.muzzle);
    } else this.root.add(this.muzzle);
    if (eyes) this.#eyes(eyes);
    // A glint on the weapon that grows while it winds up
    if (glow) {
      this.glint = new T.Sprite(new T.SpriteMaterial({ map: glow, color: 0xff5a2a, blending: T.AdditiveBlending, depthWrite: false }));
      this.muzzle.add(this.glint);
    }
    this.skin = f.materials;
    this.materials = [...f.materials, ...(hold?.materials ?? [])];
    this.root.scale.setScalar(scale);
    this.reset();
  }

  // Eyes you can see in the dark. They turn from amber to white-hot during a wind-up
  #eyes({ forward, high, apart }) {
    this.eyes = new T.MeshBasicMaterial({ color: 0xffa040 });
    for (const s of [-1, 1]) {
      const eye = new T.Mesh(new T.BoxGeometry(0.02, 0.009, 0.006), this.eyes);
      eye.position.set(s * apart, high, forward);
      this.figure.root.add(eye);
      this.figure.bones.Head.attach(eye);
    }
  }

  /** Back on its feet, or wherever the game says it is now. */
  reset() {
    this.flash = this.shake = this.pace = 0;
    this.held = this.seen = false;
    this.figure.release(0);
  }

  /** Lets go of everything that glows, for the moment it comes apart. */
  cool() {
    for (const m of this.skin) m.emissive.setRGB(0, 0, 0);
    if (this.glint) this.glint.visible = false;
  }

  /** Called before its pieces are put back together: it's lying there then, and doesn't fall a second time. */
  whole() { if (!this.figure.root.visible) this.seen = false; }

  /**
   * Once per picture. `a` is who it is in the rules: `{x, heading, state, low, running, wavers, release, flash}`.
   * `at` is where it is in this picture, `wound` how far an attack has wound up, 0 to 1.
   */
  draw(a, { x, y = 0, z }, wound, time, dt) {
    if (!this.figure.root.visible) return; // in pieces
    const down = a.state === FoeState.DOWN, held = a.state === FoeState.WIND;
    this.shake += ((a.wavers && !down ? 1 : 0) - this.shake) * (1 - Math.exp(-dt * 8));
    // How fast it's really going, and less than nothing while it backs away from you
    if (this.seen && dt > 0) {
      const dx = (x - this.root.position.x) / dt, dz = (z - this.root.position.z) / dt, fast = Math.min(4, Math.hypot(dx, dz));
      this.pace += ((dx * Math.sin(a.heading) - dz * Math.cos(a.heading) < -0.3 ? -fast : fast) - this.pace) * (1 - Math.exp(-dt * 12));
    }
    this.root.position.set(x, y, z);
    this.root.rotation.set(0, Math.PI - a.heading + Math.sin(time * 31 + a.x) * 0.03 * this.shake, 0);
    this.#legs(a, down);
    this.#arms(a, down, held);
    this.figure.step(dt);
    for (const m of this.skin) m.emissive.setRGB(a.flash * 1.6, a.flash * 0.5, a.flash * 0.3);
    const hot = held ? wound : 0;
    this.eyes?.color.setRGB(down ? 0 : 1 + hot * 2.4, down ? 0 : 0.36 + hot * 0.5, down ? 0 : 0.08 + hot * 0.3);
    if (this.glint) {
      this.glint.visible = hot > 0.05;
      this.glint.scale.setScalar(hot * hot * this.flare);
    }
    this.flash = a.flash, this.seen = true;
  }

  #legs(a, down) {
    const f = this.figure, { walk = 1, jog, creep } = this.paces, pace = this.pace / this.scale, moving = Math.abs(pace) > 0.25;
    // One who was down before you came in is already lying there
    if (down) f.play('Death01', this.seen ? { fade: 0.12, speed: 1.5 } : { fade: 0, at: 99 });
    else if (a.low && creep) f.play(moving ? 'Crouch_Fwd_Loop' : 'Crouch_Idle_Loop', { speed: moving ? rate(pace / creep, 0.5, 1.7) : 1 });
    else if (moving && a.running && jog) f.play('Jog_Fwd_Loop', { speed: rate(pace / jog, 0.62, 1.2) });
    else if (moving) f.play('Walk_Loop', { speed: rate(pace / walk, 0.5, 1.7) });
    else if (a.wavers) f.play('Idle_Loop', { speed: 2.4, fade: 0.3 });
    else f.play(this.arms.idle, { fade: 0.25 });
  }

  #arms(a, down, held) {
    const f = this.figure, { wind, strike, lands } = this.arms;
    if (down) return f.release(0.1);
    if (held && !this.held && wind) f.play(wind, lands ? { upper: true, again: true, speed: lands / this.wind } : { upper: true, fade: 0.25 });
    else if (!held && this.held) {
      if (strike && a.release > 0) f.play(strike, lands ? { upper: true } : { upper: true, fade: 0.04 });
      else f.release(0.25);
    } else if (!held && a.flash > this.flash) f.play('Hit_Chest', { upper: true, fade: 0.04, again: true });
    else if (!held && f.done(true)) f.release(0.25);
    this.held = held;
  }
}

/** Everybody in the room, by id. It makes each one once, and draws them between two ticks of the rules. */
export class Cast {
  /** `make(foe)` returns a Walker for somebody in the game. */
  constructor(engine, make) {
    this.engine = engine, this.make = make;
    this.all = new Map();
  }

  get(id) { return this.all.get(id); }
  values() { return this.all.values(); }

  /** A new run, or back to a checkpoint. */
  reset(foes) {
    for (const a of foes) {
      if (this.all.has(a.id)) continue;
      const w = this.make(a);
      this.all.set(a.id, w);
      this.engine.add(w.root, { moving: true });
    }
    for (const w of this.all.values()) w.reset();
  }

  /** `game` needs `foes`, `space` and `windup(foe)`. `alpha` is how far the picture is into the next tick. */
  draw(game, dt, alpha) {
    for (const a of game.foes) {
      // Somebody put somewhere else goes there at once, instead of sliding over
      const step = Math.hypot(a.x - a.px, a.z - a.pz) <= 0.5 && a.state !== FoeState.DOWN;
      const x = step ? mix(a.px, a.x, alpha) : a.x, z = step ? mix(a.pz, a.z, alpha) : a.z;
      this.all.get(a.id).draw(a, { x, y: game.space.floorAt(x, z), z }, game.windup(a), this.engine.time, dt);
    }
  }
}
