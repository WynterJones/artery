// The three guards. Two figures come with Artery, and the scout is the first one in other clothes.
// To use figures of your own, make them with `artery-figure` and change FILES and LOOKS.
// docs/characters/figures.md says how. The game itself only needs `root`, `muzzle`, `materials` and `draw`.
import { T } from '../src/artery-engine3d.js';
import { loadFigure } from '../src/artery-figure.js';
import { State } from './game.js';
import { KINDS } from './keep.js';

const FILES = ['guard', 'knight'];
// `eyes` is how far forward and how high they are on the standing figure, and `apart` how far from the middle
const LOOKS = {
  gunner: { file: 'guard', scale: 1.02, eyes: [0.09, 1.677], apart: 0.031 },
  brute: { file: 'knight', scale: 1.06, eyes: [0.172, 2.052], apart: 0.036 },
  scout: { file: 'guard', scale: 0.95, eyes: [0.09, 1.677], apart: 0.031, tint: 0x8fa884, without: 'hat' },
};
// How fast each move covers the ground at its own speed, in metres a second. It's why feet don't slide
const PACES = { guard: { walk: 0.87, jog: 5.3, creep: 0.64 }, knight: { walk: 1.08, jog: 6.5 } };

// A move can only be sped up or slowed down so far before it looks wrong, and a minus sign walks it backwards
const rate = (v, least, most) => Math.sign(v) * Math.min(most, Math.max(least, Math.abs(v)));
const cyl = (top, bottom, h, sides = 10) => new T.CylinderGeometry(top, bottom, h, sides);
const ball = (r) => new T.SphereGeometry(r, 12, 9);
const block = (w, h, d) => new T.BoxGeometry(w, h, d);

/** The models, by name. `pieces` is where the file with each one cut into pieces is. */
export async function loadFigures() {
  const files = await Promise.all(FILES.map((f) => loadFigure(T, `./assets/models/${f}.glb`)));
  return new Map(FILES.map((name, i) => [name, { file: files[i], pieces: `./assets/models/${name}-pieces.glb` }]));
}

function arm(kind) {
  const g = new T.Group(), steel = new T.MeshStandardMaterial({ color: 0x7c8394, roughness: 0.38, metalness: 0.75 });
  const wood = new T.MeshStandardMaterial({ color: 0x4a2d1a, roughness: 0.8 }), add = (shape, mat, x, y, z) => g.add(new T.Mesh(shape.translate(x, y, z), mat));
  if (kind === 'brute') {
    add(cyl(0.02, 0.023, 0.72, 8).rotateX(Math.PI / 2), wood, 0, -0.03, 0.22);
    add(ball(0.085), steel, 0, -0.03, 0.62);
    for (let i = 0; i < 6; i++) add(block(0.016, 0.13, 0.15).translate(0, 0.075, 0).rotateZ((i * Math.PI) / 3), steel, 0, -0.03, 0.62);
  } else {
    const long = kind === 'gunner' ? 1 : 0.72;
    add(block(0.032, 0.05, 0.3 * long), wood, 0, 0.05, 0.13 * long);
    add(block(0.034, 0.15, 0.055).rotateX(0.24), wood, 0, -0.02, -0.02);
    add(cyl(0.017, 0.02, 0.36 * long, 8).rotateX(Math.PI / 2), steel, 0, 0.085, 0.2 * long);
  }
  // A figure holds a shaft upright and a barrel level
  if (kind === 'brute') g.rotation.x = -Math.PI / 2;
  return { g, tip: kind === 'brute' ? [0, 0, 0.6] : kind === 'gunner' ? [0, 0.085, 0.4] : [0, 0.085, 0.29], materials: [steel, wood] };
}

export class Guard {
  constructor(kind, figures, glow) {
    const { file, scale, eyes, apart, tint, without } = LOOKS[kind];
    const figure = figures.get(file).file.make({ own: true });
    this.figure = figure, this.kind = kind, this.paces = PACES[file], this.scale = scale;
    // What moves about the room. The figure inside it can be swapped for its pieces
    this.root = new T.Group();
    this.root.add(figure.root);
    for (const m of figure.meshes) if (without && m.material.name === without) m.visible = false;
    if (tint) for (const m of figure.materials) m.color.multiply(new T.Color(tint));
    const held = arm(kind);
    figure.hold(held.g);
    /** Where its shots leave from. */
    this.muzzle = new T.Object3D();
    this.muzzle.position.set(...held.tip);
    held.g.add(this.muzzle);
    // Eyes you can see in the dark. They turn from amber to white-hot while a guard winds up
    this.eyes = new T.MeshBasicMaterial({ color: 0xffa040 });
    for (const s of [-1, 1]) {
      const eye = new T.Mesh(block(0.02, 0.009, 0.006), this.eyes);
      eye.position.set(s * apart, eyes[1], eyes[0]);
      figure.root.add(eye);
      figure.bones.Head.attach(eye);
    }
    // And a glint on the weapon that grows with it
    this.glint = new T.Sprite(new T.SpriteMaterial({ map: glow, color: 0xff5a2a, blending: T.AdditiveBlending, depthWrite: false }));
    this.muzzle.add(this.glint);
    this.skin = figure.materials;
    this.materials = [...figure.materials, ...held.materials];
    this.root.scale.setScalar(scale);
    this.reset();
  }

  /** Back on its feet, or wherever the game says it is now. */
  reset() {
    this.wound = this.flash = this.shake = this.pace = 0;
    this.held = this.seen = false;
    this.figure.release(0);
  }

  /** Lets go of everything that glows, for the moment it comes apart. */
  cool() {
    for (const m of this.skin) m.emissive.setRGB(0, 0, 0);
    this.glint.visible = false;
  }

  /** Called before its pieces are put back together: it's lying there then, and doesn't fall a second time. */
  whole() { if (!this.figure.root.visible) this.seen = false; }

  /** `a` is the guard in game.js, `x z` where it is this picture, `floor` the height under it. */
  draw(a, x, z, floor, wound, time, dt) {
    if (!this.figure.root.visible) return; // in pieces
    const down = a.state === State.DOWN, held = a.state === State.WIND;
    this.shake += ((a.wavers && !down ? 1 : 0) - this.shake) * (1 - Math.exp(-dt * 8));
    // How fast it's really going, and less than nothing while it backs away from you
    if (this.seen && dt > 0) {
      const dx = (x - this.root.position.x) / dt, dz = (z - this.root.position.z) / dt, fast = Math.min(4, Math.hypot(dx, dz));
      this.pace += ((dx * Math.sin(a.heading) - dz * Math.cos(a.heading) < -0.3 ? -fast : fast) - this.pace) * (1 - Math.exp(-dt * 12));
    }
    this.root.position.set(x, floor, z);
    this.root.rotation.set(0, Math.PI - a.heading + Math.sin(time * 31 + a.x) * 0.03 * this.shake, 0);
    this.#legs(a, down);
    this.#arms(a, down, held);
    this.figure.step(dt);
    for (const m of this.skin) m.emissive.setRGB(a.flash * 1.6, a.flash * 0.5, a.flash * 0.3);
    const hot = held ? wound : 0;
    this.eyes.color.setRGB(down ? 0 : 1 + hot * 2.4, down ? 0 : 0.36 + hot * 0.5, down ? 0 : 0.08 + hot * 0.3);
    this.glint.visible = hot > 0.05;
    this.glint.scale.setScalar(hot * hot * (this.kind === 'brute' ? 0.7 : 0.5));
    this.wound = wound, this.flash = a.flash, this.seen = true;
  }

  #legs(a, down) {
    const f = this.figure, { walk, jog, creep } = this.paces, pace = this.pace / this.scale, moving = Math.abs(pace) > 0.25;
    // One who was down before you came in is already lying there
    if (down) f.play('Death01', this.seen ? { fade: 0.12, speed: 1.5 } : { fade: 0, at: 99 });
    else if (a.low && creep) f.play(moving ? 'Crouch_Fwd_Loop' : 'Crouch_Idle_Loop', { speed: moving ? rate(pace / creep, 0.5, 1.7) : 1 });
    else if (moving && a.running) f.play('Jog_Fwd_Loop', { speed: rate(pace / jog, 0.62, 1.2) });
    else if (moving) f.play('Walk_Loop', { speed: rate(pace / walk, 0.5, 1.7) });
    else if (a.wavers) f.play('Idle_Loop', { speed: 2.4, fade: 0.3 });
    else f.play(this.kind === 'brute' ? 'Sword_Idle' : 'Pistol_Idle_Loop', { fade: 0.25 });
  }

  #arms(a, down, held) {
    const f = this.figure, brute = this.kind === 'brute';
    if (down) return f.release(0.1);
    if (held && !this.held) {
      // The swing is timed so that it lands when the game says it does
      if (brute) f.play('Sword_Attack', { upper: true, again: true, speed: 0.43 / KINDS.brute.attack.wind });
      else f.play('Pistol_Aim_Neutral', { upper: true, fade: 0.25 });
    } else if (!held && this.held) {
      if (brute && a.since < 0.1) f.play('Sword_Attack', { upper: true });
      else if (a.release > 0) f.play('Pistol_Shoot', { upper: true, fade: 0.04 });
      else f.release(0.25);
    } else if (!held && a.flash > this.flash) f.play('Hit_Chest', { upper: true, fade: 0.04, again: true });
    else if (!held && f.done(true)) f.release(0.25);
    this.held = held;
  }
}
