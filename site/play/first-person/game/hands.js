// Your hands and pistol. They're drawn after the room, in a little scene of their own, so they never poke through a wall.
// The SDK's pistolRig makes the gloves and moves everything. The pistol itself is a few boxes: swap in your own model here.
import { T } from '../src/artery-engine3d.js';
import { pistolRig } from '../src/artery-viewmodel.js';

// Only part metal. There's nothing in here to reflect, and a full metal would come out black
const metal = (color, roughness = 0.4) => new T.MeshStandardMaterial({ color, roughness, metalness: 0.4 });

export class Hands {
  constructor(glow) {
    this.scene = new T.Scene();
    this.camera = new T.PerspectiveCamera(62, 1, 0.012, 2);
    // The room's light, kept here too: the lantern on your belt, the cold dark behind you, and the muzzle flash
    this.warm = new T.DirectionalLight(0xffc68a, 2.2), this.warm.position.set(-3, 5, 1);
    this.cold = new T.DirectionalLight(0x86b4ff, 2.6), this.cold.position.set(3, 2, -4);
    this.scene.add(this.warm, this.cold, new T.HemisphereLight(0xb6c8f2, 0x4a2a20, 0.8));

    const gun = new T.Group(), slide = new T.Group(), mag = new T.Group(), steel = metal(0x59607a), dark = metal(0x23252f, 0.55), brass = metal(0xd9a04a, 0.3);
    const wood = new T.MeshStandardMaterial({ color: 0x5b3220, roughness: 0.6 });
    const add = (to, mat, w, h, d, x, y, z, tilt = 0) => {
      const m = new T.Mesh(new T.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z), m.rotation.x = tilt;
      to.add(m);
      return m;
    };
    // Metres, muzzle toward -z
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
    this.flash = new T.Sprite(new T.SpriteMaterial({ map: glow, color: new T.Color(3, 1.9, 0.9), blending: T.AdditiveBlending, depthWrite: false }));
    this.flash.position.set(0, 0.014, -0.25);
    this.flash.scale.setScalar(0.22);
    gun.add(slide, barrel, mag, this.flash);
    this.scene.add(gun);

    const rig = pistolRig(T);
    this.pose = rig.animate({
      gun, mag, slide, support: rig.gloves(gun), flash: this.flash, flashTime: 0.13,
      light: (p, kick, lit) => { this.warm.intensity = 0.5 + lit * 1.9 + kick * 8; },
    });
  }

  /** `frame` is `{p, reload, flash}` from the game, `lit` is how bright it is where you stand, 0 to 1. */
  draw(renderer, frame, dt, aspect, motion, lit, hidden) {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.cold.intensity = 1.2 + lit;
    if (!this.pose(frame, true, dt, aspect, motion, lit, hidden)) return;
    this.flash.material.rotation = frame.flash * 90;
    renderer.clearDepth();
    renderer.render(this.scene, this.camera);
  }
}
