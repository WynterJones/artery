// The three guards, built from simple shapes on the SDK's skeleton and moved by its poses.
// To use models of your own, keep Guard's shape: `root`, `muzzle`, `materials` and `draw(a, time, dt)`.
// docs/characters/load-models.md says how to load one.
import * as T from '../vendor/three.js';
import { Action, biped, costume } from '../src/artery-actors.js';
import { State } from './game.js';

const cyl = (top, bottom, h, sides = 10) => new T.CylinderGeometry(top, bottom, h, sides);
const ball = (r, w = 1, h = 1, d = 1) => new T.SphereGeometry(r, 12, 9).scale(w, h, d);
const block = (w, h, d) => new T.BoxGeometry(w, h, d);
// A body of rounds, from [radius, height] pairs, flattened front to back
const turned = (rows, deep = 0.7) => new T.LatheGeometry(rows.map(([r, y]) => new T.Vector2(r, y)), 14).scale(1, 1, deep);

const LOOKS = {
  gunner: { scale: 1, cloth: 0x2f4a70, trim: 0xc9a24a, mail: 0x6f7787, leather: 0x3a2a22, wide: 1, eyes: [0.1, 0.108] },
  brute: { scale: 1.14, cloth: 0x7a2026, trim: 0x2a1a1c, mail: 0x565b68, leather: 0x2c201c, wide: 1.18, eyes: [0.115, 0.142] },
  scout: { scale: 0.96, cloth: 0x2f4a3a, trim: 0x8b6f45, mail: 0x3d3a3a, leather: 0x46331f, wide: 0.86, eyes: [0.085, 0.1] },
};

function dress(kind, bones) {
  const look = LOOKS[kind], { cloth, trim, mail, leather, wide } = look, { part, finish } = costume(T, bones);
  for (const s of ['L', 'R']) {
    const m = s === 'R' ? -1 : 1;
    part(`thigh${s}`, cyl(0.092 * wide, 0.07, 0.44), leather, 0, -0.2);
    part(`shin${s}`, cyl(0.068, 0.056, 0.38), mail, 0, -0.18, 0, undefined, 0.5);
    part(`shin${s}`, ball(0.072), mail, 0, 0.01, 0.02, undefined, 0.7);
    part(`shin${s}`, block(0.11, 0.1, 0.27), leather, 0, -0.433, 0.05);
    part(`arm${s}`, ball(0.1 * wide, 1, 0.9, 1), kind === 'scout' ? cloth : mail, m * 0.015, 0, 0, undefined, kind === 'scout' ? 0 : 0.8);
    part(`arm${s}`, cyl(0.066 * wide, 0.052 * wide, 0.33), cloth, 0, -0.16);
    part(`elbow${s}`, cyl(0.054 * wide, 0.043, 0.29), mail, 0, -0.15, 0, undefined, 0.6);
    part(`hand${s}`, ball(0.055, 0.9, 1, 1.1), leather, 0, -0.03, 0.01);
  }
  part('pelvis', turned([[0.02, -0.12], [0.16 * wide, -0.1], [0.175 * wide, 0.02], [0.16 * wide, 0.14]], 0.78), leather);
  part('pelvis', cyl(0.178 * wide, 0.178 * wide, 0.06, 14).scale(1, 1, 0.8), trim, 0, 0.1, 0, undefined, 0.4);
  part('chest', turned([[0.15 * wide, -0.02], [0.17 * wide, 0.1], [0.215 * wide, 0.28], [0.2 * wide, 0.4], [0.07, 0.47], [0.05, 0.5]]), mail, 0, 0, 0, undefined, 0.5);
  part('head', cyl(0.05, 0.06, 0.1), leather, 0, -0.02);
  part('head', ball(0.108, 0.9, 1.1, 1), 0x1b1416, 0, 0.1, 0.005);
  // A tabard, front, back and hanging over the belt
  if (kind !== 'scout') {
    for (const z of [1, -1]) {
      part('chest', block(0.27 * wide, 0.44, 0.02), cloth, 0, 0.19, z * 0.15 * wide, [z * -0.06, 0, 0]);
      part('pelvis', block(0.25 * wide, 0.42, 0.018), cloth, 0, -0.16, z * 0.14 * wide, [z * -0.1, 0, 0]);
      part('pelvis', block(0.25 * wide, 0.03, 0.022), trim, 0, -0.35, z * 0.16 * wide, [z * -0.1, 0, 0], 0.5);
    }
  }
  if (kind === 'gunner') {
    part('head', cyl(0.225, 0.235, 0.022, 16), mail, 0, 0.15, 0, [0.06, 0, 0], 0.9);
    part('head', turned([[0.13, 0], [0.125, 0.05], [0.085, 0.12], [0.02, 0.145], [0, 0.146]], 1), mail, 0, 0.155, 0, [0.06, 0, 0], 0.9);
  } else if (kind === 'brute') {
    part('head', cyl(0.132, 0.14, 0.27, 12), mail, 0, 0.1, 0.01, undefined, 0.9);
    part('head', cyl(0.1, 0.132, 0.03, 12), mail, 0, 0.25, 0.01, undefined, 0.9);
    part('head', block(0.03, 0.24, 0.012), LOOKS.gunner.trim, 0, 0.1, 0.147, undefined, 0.9);
    part('head', block(0.19, 0.035, 0.012), 0x0a0709, 0, 0.115, 0.14);
    for (const s of [-1, 1]) for (const a of [0, 1]) part('chest', ball(0.135 - a * 0.02, 1.15, 0.6, 1), mail, s * (0.25 + a * 0.04), 0.44 - a * 0.05, 0, [0, 0, s * -0.35], 0.9);
  } else {
    part('head', turned([[0.17, -0.06], [0.15, 0.06], [0.135, 0.17], [0.07, 0.27], [0, 0.3]], 1.08), cloth, 0, 0, -0.022, [-0.16, 0, 0]);
    part('chest', new T.CylinderGeometry(0.2, 0.34, 0.95, 12, 3, true, Math.PI * 0.55, Math.PI * 0.9).scale(1, 1, 0.8), cloth, 0, -0.03, -0.02);
    part('chest', block(0.3, 0.05, 0.03), leather, 0, 0.22, 0.155, [0, 0, 0.7]);
  }
  return finish();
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
  return { g, tip: kind === 'brute' ? [0, 0, 0.6] : kind === 'gunner' ? [0, 0.085, 0.4] : [0, 0.085, 0.29], materials: [steel, wood] };
}

export class Guard {
  constructor(kind, glow) {
    const { root, bones, pose } = biped(T), { scale, eyes } = LOOKS[kind];
    this.root = root, this.pose = pose, this.kind = kind;
    this.cloth = dress(kind, bones);
    const held = arm(kind);
    this.item = held.g;
    bones.handR.add(held.g);
    /** Where its shots leave from. */
    this.muzzle = new T.Object3D();
    this.muzzle.position.set(...held.tip);
    held.g.add(this.muzzle);
    // Eyes you can see in the dark. They turn from amber to white-hot while a guard winds up
    this.eyes = new T.MeshBasicMaterial({ color: 0xffa040 });
    for (const s of [-1, 1]) {
      const eye = new T.Mesh(block(0.03, 0.013, 0.01), this.eyes);
      eye.position.set(s * 0.04, ...eyes);
      bones.head.add(eye);
    }
    // And a glint on the weapon that grows with it
    this.glint = new T.Sprite(new T.SpriteMaterial({ map: glow, color: 0xff5a2a, blending: T.AdditiveBlending, depthWrite: false }));
    this.muzzle.add(this.glint);
    this.materials = [this.cloth, ...held.materials];
    root.scale.setScalar(scale);
    root.rotation.order = 'YXZ';
    this.duck = this.shake = this.down = 0;
    this.feet = new T.Vector3();
    this.frame = { action: Action.READY, phase: 0, recovery: 0, release: 0, stride: 0, walking: 0, breath: 0, hit: 0, crouch: 0, run: 0 };
  }

  /** `a` is the guard in game.js, `x z` where it is this picture, `floor` the height under it. */
  draw(a, x, z, floor, wound, time, dt) {
    const f = this.frame, down = a.state === State.DOWN, held = a.state === State.WIND, easing = (rate) => 1 - Math.exp(-dt * rate);
    const recovery = Math.min(1, a.since / 0.44), attack = this.kind === 'brute' ? Action.SWING : Action.AIM;
    f.phase = held ? wound : recovery < 1 ? 1 : 0;
    f.action = down ? Action.FALL : f.phase ? attack : a.wavers ? Action.WAVER : Action.READY;
    this.duck += ((a.low && !down ? 1 : 0) - this.duck) * easing(11);
    this.shake += ((a.wavers ? 1 : 0) - this.shake) * easing(8);
    this.down = down ? Math.min(1, this.down + dt / 0.5) : 0;
    f.recovery = held || down || recovery === 1 ? 0 : recovery;
    f.release = Math.max(0, a.release / 0.19);
    f.stride = a.travel * 4.6, f.walking = down ? 0 : a.gait;
    f.crouch = this.duck, f.run = a.running ? 1 : 0, f.hit = a.flash * 3;
    f.breath = down ? 0 : Math.sin(time * (2.9 + this.shake * 4) + a.x) * (0.57 + this.shake * 0.5);
    this.pose(f);
    const fall = this.down * this.down;
    this.root.position.set(x, floor + fall * 0.17, z);
    this.root.rotation.set(-1.49 * fall, Math.PI - a.heading, 0);
    this.cloth.emissive.setRGB(a.flash * 1.6, a.flash * 0.5, a.flash * 0.3);
    const hot = held ? wound : 0;
    this.eyes.color.setRGB(down ? 0 : 1 + hot * 2.4, down ? 0 : 0.36 + hot * 0.5, down ? 0 : 0.08 + hot * 0.3);
    this.glint.visible = hot > 0.05;
    this.glint.scale.setScalar(hot * hot * (this.kind === 'brute' ? 0.7 : 0.5));
  }
}
