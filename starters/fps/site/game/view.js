// Everything you see: the camera, the light, the shadows and what a shot leaves behind.
// It only reads the game. Nothing in here can change who wins.
import * as T from '../vendor/three.js';
import { impactMarks } from '../src/artery-impacts.js';
import { shadowKit } from '../src/artery-shadows.js';
import { burstKit } from '../src/artery-burst.js';
import { Guard, loadFigures } from './guards.js';
import { Hands } from './hands.js';
import { State } from './game.js';
import { LAMPS, roomAt } from './keep.js';
import { World } from './world.js';

/** Rows of pixels in the picture. Smaller is chunkier and faster, and 0 is as sharp as the screen. */
const LINES = 400;
const FOG = 0x080a16;
const PEEK = 0.42; // metres a full lean moves your eye, as in artery-fps.js
const TORCH = 19, LAMP = 26, FLASH = 30; // how strong each light is
const CLOSE = 2.6; // metres. A last shot from nearer than this blows a guard apart
const STRAIGHT = { x: 0, y: 0 };
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);

export class View {
  static async load(canvas, options) {
    const [world, figures] = await Promise.all([World.load(), loadFigures()]);
    return new View(canvas, world, figures, options);
  }

  /** `noise(what, x, z)` hears what only the picture knows: a body bursting, and its pieces landing. */
  constructor(canvas, world, figures, { calm = false, noise = () => {}, light = matchMedia('(pointer: coarse)').matches } = {}) {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('no WebGL2');
    this.canvas = canvas, this.gl = gl, this.world = world, this.figures = figures, this.small = light;
    this.renderer = new T.WebGLRenderer({ canvas, context: gl });
    this.renderer.autoClear = false;
    this.renderer.toneMapping = T.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    this.scene = new T.Scene();
    this.scene.background = new T.Color(FOG);
    this.scene.fog = new T.FogExp2(FOG, 0.045);
    this.camera = new T.PerspectiveCamera(68, 1, 0.035, 70);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(world.root);
    this.hands = new Hands(world.glow);
    this.guards = new Map();
    this.#lights();
    this.#effects(noise);
    this.calm(calm);
    this.time = this.kick = this.hurt = this.shown = 0;
    this.eye = new T.Vector3(), this.at = new T.Vector3(), this.way = new T.Vector3(), this.side = new T.Vector3();
    this.frame = { p: null, reload: 0, flash: 0 };
    this.lost = false;
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; });
    canvas.addEventListener('webglcontextrestored', () => { this.lost = false; this.shadows.refresh(); });
    addEventListener('resize', () => this.resize());
    this.resize();
  }

  // Three lights cast light and two kinds of them cast shadows: your torch, and the two nearest lamps.
  #lights() {
    const { scene, world } = this, map = this.small ? 512 : 1024;
    this.sky = new T.HemisphereLight(0x8ea4d8, 0x4a3438, 1.5);
    this.torch = new T.SpotLight(0xffe6c0, 0, 26, 0.5, 0.55, 0.85);
    this.torch.target = new T.Object3D();
    this.flash = new T.PointLight(0xffb060, 0, 11, 1.6);
    this.slots = [0, 1].map(() => ({ light: new T.PointLight(0xff9c50, 0, 12, 1.5), lamp: null, next: null, on: 0 }));
    scene.add(this.sky, this.torch, this.torch.target, ...this.slots.map((s) => s.light), this.flash);
    this.shadows = shadowKit(T, this.renderer);
    world.cast(this.shadows);
    this.torchShade = this.shadows.lamp({ name: 'torch', size: map, fov: 66, near: 0.2, far: 26, radius: 0.03 });
    this.slots.forEach((s, i) => { s.shade = this.shadows.lamp({ name: `lamp${i}`, size: map, fov: 150, near: 0.25, far: 12, radius: 0.04, fixed: true }); });
    for (const m of world.materials) this.#shade(m);
  }

  // Each shadow takes away its own lamp and nothing else, so two lamps fill in each other's dark
  #shade(material) {
    this.shadows.receive(material, this.torchShade, { spot: 0 });
    this.slots.forEach((s, i) => this.shadows.receive(material, s.shade, { point: i }));
  }

  #effects(noise) {
    this.noise = noise;
    // Bodies that come apart. Nothing is fetched for it until gore() is called
    this.bursts = burstKit(T, this.scene, { keep: 3, ceiling: (x, z) => roomAt(x, z)?.ceiling ?? Infinity, drops: this.small ? 140 : 300, stains: this.small ? 90 : 160, onLand: (c) => c.kilos > 4 && noise('land', c.pos.x, c.pos.z) });
    this.gory = this.cutting = false;
    this.cut = new Set(); // the kinds of guard whose pieces are here
    this.marks = impactMarks(T, this.scene, { marks: 40, bits: this.small ? 30 : 60 });
    // Sparks and dust: one cloud of points each, made once
    this.sparks = this.#points(this.small ? 60 : 120, 0.05, 0xffb45c);
    this.dust = this.#points(this.small ? 40 : 90, 0.022, 0x9fb0d8);
    this.dust.cloud.material.opacity = 0.5;
    for (let i = 0; i < this.dust.n; i++) this.dust.pos.set([(Math.random() - 0.5) * 9, Math.random() * 3, (Math.random() - 0.5) * 9], i * 3);
    this.nextSpark = 0;
    this.tracers = [0, 1, 2, 3].map(() => {
      const m = new T.Mesh(new T.BoxGeometry(0.014, 0.014, 1).translate(0, 0, -0.5), new T.MeshBasicMaterial({ color: new T.Color(3, 1.8, 0.7), transparent: true, blending: T.AdditiveBlending, depthWrite: false }));
      m.visible = false;
      this.scene.add(m);
      return { mesh: m, life: 0 };
    });
    this.nextTracer = 0;
  }

  #points(n, size, color) {
    const pos = new Float32Array(n * 3).fill(-99), g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(pos, 3).setUsage(T.DynamicDrawUsage));
    const cloud = new T.Points(g, new T.PointsMaterial({ color, size, transparent: true, blending: T.AdditiveBlending, depthWrite: false }));
    cloud.frustumCulled = false;
    this.scene.add(cloud);
    return { n, pos, cloud, move: new Float32Array(n * 3), life: new Float32Array(n) };
  }

  calm(on) { this.still = on; }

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
        for (const m of materials) this.#shade(m);
        for (const b of bodies) this.shadows.casts(b, { moving: true });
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

  resize() {
    const w = innerWidth, h = innerHeight, rows = LINES || h * Math.min(2, devicePixelRatio);
    this.renderer.setSize(Math.round((rows * w) / h), Math.round(rows), false);
    this.aspect = w / h;
  }

  /** A new run, or back to a checkpoint: the marks and sparks go, and the guards get up again. */
  reset(game) {
    for (const a of game.guards) {
      if (this.guards.has(a.id)) continue;
      const g = new Guard(a.kind, this.figures, this.world.glow);
      this.guards.set(a.id, g);
      for (const m of g.materials) this.#shade(m);
      this.shadows.casts(g.root, { moving: true });
      this.scene.add(g.root);
    }
    this.bursts.space = game.space;
    this.bursts.reset();
    for (const g of this.guards.values()) g.reset();
    this.marks.reset();
    for (const t of this.tracers) { t.life = 0; t.mesh.visible = false; }
    for (const s of this.slots) { s.lamp = s.next = null; s.on = 0; }
    this.kick = this.hurt = 0;
  }

  /** Draw everything once, seen or not, so the first look round a corner doesn't wait for the graphics card. */
  warm(game) {
    const culled = [];
    this.scene.traverse((o) => { if (o.frustumCulled) { culled.push(o); o.frustumCulled = false; } });
    this.draw(game, 0, 0);
    for (const o of culled) o.frustumCulled = true;
  }

  /** What just happened, straight from the game. */
  event(what, x, z, who, game) {
    if (what === 'fire') this.kick = 1;
    else if (what === 'miss' && who) {
      this.marks.hit(who, { floor: game.space.floorAt(who.x, who.z) });
      this.#burst(who, who.normal, 9);
    } else if (what === 'hit') this.#burst(this.at.set(x, game.space.floorAt(x, z) + 1.25, z), null, 12);
    else if (what === 'shot') this.#trace(who, game);
    else if (what === 'down') this.#down(who, game);
    else if (what === 'hurt') this.hurt = 1;
  }

  #burst(at, way, n) {
    const s = this.sparks;
    for (let i = 0; i < n; i++) {
      const k = this.nextSpark++ % s.n;
      s.pos.set([at.x, at.y, at.z], k * 3);
      s.move.set([(Math.random() - 0.5) * 3.4 + (way?.x ?? 0) * 2, Math.random() * 2.8 + (way?.y ?? 0), (Math.random() - 0.5) * 3.4 + (way?.z ?? 0) * 2], k * 3);
      s.life[k] = 0.2 + Math.random() * 0.3;
    }
  }

  #trace(a, game) {
    const t = this.tracers[this.nextTracer++ % this.tracers.length], from = this.guards.get(a.id).muzzle.getWorldPosition(this.at);
    this.flash.position.copy(from), this.flash.userData.life = 0.07;
    this.way.set(a.targetX - from.x, a.targetY - from.y, a.targetZ - from.z);
    const far = Math.min(30, this.way.length() + 2);
    t.mesh.position.copy(from);
    t.mesh.lookAt(this.way.add(from));
    t.mesh.rotateY(Math.PI);
    t.mesh.scale.set(1, 1, far);
    t.life = 0.09;
  }

  // The two nearest lamps light the room. One that's replaced fades out before the next comes up
  #lamps(dt, x, z) {
    const here = roomAt(x, z)?.id, [a, b] = this.slots;
    let first = -1, second = -1, d1 = Infinity, d2 = Infinity;
    for (let i = 0; i < LAMPS.length; i++) {
      const l = LAMPS[i], far = Math.hypot(l.x - x, l.z - z) + (l.room === here ? 0 : 3) - (a.lamp === i || b.lamp === i ? 0.6 : 0);
      if (far < d1) second = first, d2 = d1, first = i, d1 = far;
      else if (far < d2) second = i, d2 = far;
    }
    // Whoever already has one of them keeps it
    if (a.lamp === second || b.lamp === first) a.next = second, b.next = first;
    else a.next = first, b.next = second;
    for (let i = 0; i < 2; i++) {
      const s = this.slots[i];
      if (s.next === s.lamp) s.on = Math.min(1, s.on + dt * 5);
      else if ((s.on = s.lamp === null ? 0 : Math.max(0, s.on - dt * 5)) === 0) {
        const l = LAMPS[s.lamp = s.next];
        s.light.position.set(l.x, l.y - 0.05, l.z);
        s.shade.aim(s.light.position, this.at.set(l.x, l.y - 3, l.z + 0.001));
      }
      const flicker = this.still ? 1 : 0.93 + 0.05 * Math.sin(this.time * 9 + i * 2.4) + 0.04 * Math.sin(this.time * 23 + i);
      s.light.intensity = LAMP * s.on * flicker;
      s.shade.on = s.on > 0;
    }
  }

  /** One picture. `alpha` is how far we are into the next tick, `turn` is looking you've done since the last one. */
  draw(game, dt, alpha, turn = STRAIGHT, tour = null) {
    if (this.lost) return;
    const { p } = game, { camera, scene, renderer, eye } = this, near = Math.hypot(p.x - p.px, p.z - p.pz) <= 0.5;
    this.time += dt;
    this.kick = Math.max(0, this.kick - dt * 7), this.hurt = Math.max(0, this.hurt - dt * 2.4);
    const aim = smooth(p.aim), weight = Math.min(1.3, p.pace / 3.7) * (1 - 0.8 * aim) * (this.still ? 0 : 1);
    eye.set(near ? mix(p.px, p.x, alpha) : p.x, 0, near ? mix(p.pz, p.z, alpha) : p.z);
    // Eye height is measured from the floor, so stairs carry you down. The floor eases, so a step isn't a jolt.
    const floor = game.space.floorAt(eye.x, eye.z);
    this.ground = near && Math.abs(floor - this.ground) < 0.6 ? this.ground + (floor - this.ground) * Math.min(1, dt * 14) : floor;
    eye.y = this.ground + (near ? mix(p.peye, p.eye, alpha) : p.eye);
    eye.y += Math.sin(p.stride * 2 * Math.PI) * 0.023 * weight;
    let yaw = p.yaw + turn.x, pitch = p.pitch + turn.y, roll = -p.lean * 0.09;
    if (tour) ({ yaw, pitch } = tour), roll = 0, eye.set(tour.x, tour.y, tour.z);
    else {
      // A lean moves the eye too, the same distance the rules use
      eye.x += Math.cos(yaw) * p.lean * PEEK, eye.z += Math.sin(yaw) * p.lean * PEEK;
      if (!this.still) roll += this.hurt * 0.05 * Math.sin(this.time * 31), pitch += this.kick * this.kick * 0.012;
    }
    camera.position.copy(eye);
    camera.rotation.set(pitch, -yaw, roll);
    const narrow = (2 * Math.atan(0.61 / this.aspect) * 180) / Math.PI;
    camera.fov = Math.max(69, Math.min(108, narrow)) - 16 * aim;
    camera.aspect = this.aspect;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    /** Half the width of the view, in radians. Anything further round than this is off the screen. */
    this.halfView = Math.atan(Math.tan((camera.fov * Math.PI) / 360) * this.aspect);

    for (const a of game.guards) {
      const g = this.guards.get(a.id), step = Math.hypot(a.x - a.px, a.z - a.pz) <= 0.5 && a.state !== State.DOWN;
      const x = step ? mix(a.px, a.x, alpha) : a.x, z = step ? mix(a.pz, a.z, alpha) : a.z;
      g.draw(a, x, z, game.space.floorAt(x, z), game.windup(a), this.time, dt);
    }
    this.world.step(dt, this.time, game);
    this.#lamps(dt, eye.x, eye.z);

    // The torch sits at your shoulder, so things throw shadows to one side where you can see them
    camera.getWorldDirection(this.way);
    this.side.set(1, 0, 0).applyQuaternion(camera.quaternion);
    this.torch.position.copy(eye).addScaledVector(this.side, -0.22);
    this.torch.position.y -= 0.16;
    this.torch.target.position.copy(eye).addScaledVector(this.way, 8);
    this.torch.target.updateMatrixWorld();
    const beam = game.light && !tour;
    this.torch.intensity = beam ? TORCH : 0;
    this.torchShade.on = beam;
    if (beam) this.torchShade.aim(this.torch.position, this.torch.target.position);

    const life = this.flash.userData;
    life.life = Math.max(0, (life.life ?? 0) - dt);
    if (this.kick > 0.4) this.flash.position.copy(eye).addScaledVector(this.way, 0.6);
    this.flash.intensity = FLASH * (this.kick > 0.4 ? this.kick : life.life > 0 ? 0.6 : 0) * (this.still ? 0.5 : 1);
    this.#drift(dt, eye, game);

    renderer.clear();
    this.shadows.render(scene);
    renderer.render(scene, camera);
    if (tour) return;
    let lit = game.light ? 0.25 : 0;
    for (const s of this.slots) if (s.lamp !== null) lit += s.on * Math.max(0, 1 - s.light.position.distanceTo(eye) / 7);
    const f = this.frame;
    f.p = p, f.reload = game.reload, f.flash = game.flash;
    this.hands.draw(renderer, f, dt, this.aspect, this.still ? 0 : 1, Math.min(1, lit), game.over);
  }

  #drift(dt, eye, game) {
    this.marks.step(dt);
    this.bursts.step(dt);
    for (const t of this.tracers) {
      t.life = Math.max(0, t.life - dt);
      t.mesh.visible = t.life > 0;
      t.mesh.material.opacity = t.life / 0.09;
    }
    const s = this.sparks, d = this.dust;
    for (let i = 0; i < s.n; i++) {
      if (s.life[i] <= 0) continue;
      const k = i * 3;
      s.life[i] -= dt, s.move[k + 1] -= dt * 9;
      for (let c = 0; c < 3; c++) s.pos[k + c] += s.move[k + c] * dt;
      if (s.life[i] <= 0) s.pos[k + 1] = -99;
    }
    s.cloud.geometry.attributes.position.needsUpdate = true;
    d.cloud.visible = !this.still;
    if (this.still) return;
    // Dust wraps round you, so there's always some in the beam
    const floor = game.space.floorAt(eye.x, eye.z);
    for (let i = 0; i < d.n; i++) {
      const k = i * 3, t = this.time * 0.3 + i;
      d.pos[k] += Math.sin(t) * dt * 0.06, d.pos[k + 1] += Math.cos(t * 1.3) * dt * 0.04, d.pos[k + 2] += Math.cos(t) * dt * 0.06;
      d.pos[k] = eye.x + wrapped(d.pos[k] - eye.x, 9), d.pos[k + 2] = eye.z + wrapped(d.pos[k + 2] - eye.z, 9);
      d.pos[k + 1] = floor + 1.5 + wrapped(d.pos[k + 1] - floor - 1.5, 3);
    }
    d.cloud.geometry.attributes.position.needsUpdate = true;
  }
}

const wrapped = (v, size) => v - Math.round(v / size) * size;
