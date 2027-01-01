// Your own hands in a first-person game. They're drawn after the room, in a little scene of their own, so they
// never poke through a wall, and they're lit by whatever is near you. `pistolRig` (artery-viewmodel.js) makes the
// gloves and moves everything. Comes with a pistol made of boxes until you have a model of your own.
//   const hands = new Hands(glow)                       or new Hands(glow, { gun: (T) => ({ gun, slide, mag }) })
//   engine.front = hands.front(() => ({ player, reload, flash, light, hidden, dt }))
// Only for games on the 3D engine.
import { T } from './artery-engine3d.js';
import { pistolRig } from './artery-viewmodel.js';

// Only part metal. There's nothing in here to reflect, and a full metal would come out black
const metal = (color, roughness = 0.4) => new T.MeshStandardMaterial({ color, roughness, metalness: 0.4 });

/** A pistol of boxes, in metres, muzzle toward -z. `tip` is where the flash goes. */
export function boxPistol() {
  const gun = new T.Group(), slide = new T.Group(), mag = new T.Group();
  const steel = metal(0x59607a), dark = metal(0x23252f, 0.55), brass = metal(0xd9a04a, 0.3), wood = new T.MeshStandardMaterial({ color: 0x5b3220, roughness: 0.6 });
  const add = (to, mat, w, h, d, x, y, z, tilt = 0) => {
    const m = new T.Mesh(new T.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z), m.rotation.x = tilt;
    to.add(m);
  };
  add(slide, steel, 0.03, 0.028, 0.208, 0, 0.014, -0.096);
  add(slide, brass, 0.031, 0.006, 0.19, 0, 0.0, -0.1);
  for (let i = 0; i < 5; i++) add(slide, dark, 0.032, 0.022, 0.003, 0, 0.014, -0.014 + i * 0.007 - 0.01);
  add(slide, brass, 0.004, 0.009, 0.008, 0, 0.032, -0.192);
  for (const s of [-1, 1]) add(slide, dark, 0.007, 0.009, 0.009, s * 0.008, 0.032, -0.004);
  const barrel = new T.Mesh(new T.CylinderGeometry(0.0085, 0.0085, 0.05, 10).rotateX(Math.PI / 2), brass);
  barrel.position.set(0, 0.015, -0.21);
  add(gun, dark, 0.027, 0.026, 0.19, 0, -0.014, -0.088);
  add(gun, dark, 0.024, 0.03, 0.05, 0, -0.032, -0.022);
  // The gloves close round a grip that leans back toward you
  add(gun, wood, 0.03, 0.092, 0.05, 0, -0.072, -0.03, -0.2);
  add(gun, brass, 0.032, 0.012, 0.054, 0, -0.119, -0.02, -0.2);
  add(gun, dark, 0.008, 0.004, 0.058, 0, -0.052, -0.086);
  add(gun, dark, 0.008, 0.03, 0.004, 0, -0.038, -0.115);
  add(gun, brass, 0.005, 0.018, 0.005, 0, -0.036, -0.084);
  add(mag, steel, 0.022, 0.1, 0.038, 0, -0.076, -0.029, -0.2);
  gun.add(slide, barrel, mag);
  return { gun, slide, mag, tip: [0, 0.014, -0.25] };
}

export class Hands {
  /** `glow` is a soft round picture for the flash, from `halo()`. `gun()` makes what they hold. */
  constructor(glow, { gun: make = boxPistol, fov = 62, flashTime = 0.13 } = {}) {
    this.scene = new T.Scene();
    this.camera = new T.PerspectiveCamera(fov, 1, 0.012, 2);
    // The room's light, kept here too: the lantern on your belt, the cold dark behind you, and the muzzle flash
    this.warm = new T.DirectionalLight(0xffc68a, 2.2), this.warm.position.set(-3, 5, 1);
    this.cold = new T.DirectionalLight(0x86b4ff, 2.6), this.cold.position.set(3, 2, -4);
    this.scene.add(this.warm, this.cold, new T.HemisphereLight(0xb6c8f2, 0x4a2a20, 0.8));
    const { gun, slide, mag, tip = [0, 0, -0.25] } = make();
    this.flash = new T.Sprite(new T.SpriteMaterial({ map: glow, color: new T.Color(3, 1.9, 0.9), blending: T.AdditiveBlending, depthWrite: false }));
    this.flash.position.set(...tip);
    this.flash.scale.setScalar(0.22);
    gun.add(this.flash);
    this.scene.add(gun);
    const rig = pistolRig(T);
    this.pose = rig.animate({
      gun, mag, slide, support: rig.gloves(gun), flash: this.flash, flashTime,
      light: (p, kick, lit) => { this.warm.intensity = 0.5 + lit * 1.9 + kick * 8; },
    });
    this.frame = { p: null, reload: 0, flash: 0 };
  }

  /** What to give `engine.front`. `now()` returns `{player, reload, flash, light, hidden, dt}`, where `light` is how much of your own light falls on them. */
  front(now) {
    return (engine) => {
      const { player, reload = 0, flash = 0, light = 0, hidden = false, dt = 0 } = now(), f = this.frame;
      f.p = player, f.reload = reload, f.flash = flash;
      this.draw(engine, f, dt, Math.min(1, light + engine.lampAt(engine.camera.position)), hidden);
    };
  }

  /** `lit` is how bright it is where you stand, 0 to 1. */
  draw(engine, frame, dt, lit, hidden) {
    const { renderer, aspect } = engine, motion = engine.still ? 0 : 1;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.cold.intensity = 1.2 + lit;
    if (!this.pose(frame, true, dt, aspect, motion, lit, hidden)) return;
    this.flash.material.rotation = frame.flash * 90;
    renderer.clearDepth();
    renderer.render(this.scene, this.camera);
  }
}
