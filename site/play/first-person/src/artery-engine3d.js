// Artery's 3D engine. Every 3D game draws through this one, so a better light or a fixed shadow here reaches
// all of them with the next SDK sync. It owns the canvas, the camera, the light, the shadows and what a shot
// leaves behind. Your game owns the rules, the world and the cast, and tells it where to look.
//
//   import { Engine3D, T } from '../src/artery-engine3d.js';   // T is Three.js, which comes with the engine
//
//   const engine = new Engine3D(canvas, { lamps: LAMPS, roomAt: (x, z) => roomAt(x, z)?.id });
//   engine.space = game.space;                // an ArterySpace, for floors, marks and the chase camera
//   engine.add(world.root);
//   engine.add(guard.root, { moving: true });
//
//   each frame:
//     engine.step(dt);
//     engine.eyes(player, alpha);             // or chase() for third person, or watch() for a fixed shot
//     ...move your world and your cast...
//     engine.draw();
//
// Distances are in metres. A yaw of 0 looks down -z and grows to the right, as in artery-fps.js.
// Bodies that burst stay out of it, because their pieces are a download a game has to choose (artery-burst.js).
import * as T from './vendor/three.js';
import { impactMarks } from './artery-impacts.js';
import { shadowKit } from './artery-shadows.js';

export { T };

const PEEK = 0.42; // metres a full lean moves your eye, as in artery-fps.js
const DEG = Math.PI / 180;
const UP = new T.Vector3(0, 1, 0);
const mix = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);
const wrapped = (v, size) => v - Math.round(v / size) * size;

/** What a game gets when it doesn't ask for anything else: a dark indoor place with a torch. */
export const LOOK_3D = Object.freeze({
  /**
   * Rows of pixels in the picture. Smaller is chunkier and faster, and 0 is as sharp as the screen.
   * `{ least, most, wide }` follows the screen between two limits, and never goes over `wide` pixels across.
   */
  lines: 400,
  background: 0x080a16,
  fog: 0.045, // how fast things fade into the background. 0 is clear air
  exposure: 1.15,
  film: true, // bright light rolls off like film. false shows colors exactly as they're painted
  near: 0.035,
  far: 70,
  /** Degrees top to bottom. A tall phone gets more of it, so it still sees `across` to each side. */
  view: Object.freeze({ least: 69, most: 108, across: 0.61 }),
  aimed: 16, // degrees the view closes in when a player from artery-fps.js takes aim
  /** Third person: metres behind, metres to the right, and how far to stay off walls. */
  chase: Object.freeze({ far: 3.6, side: 0, room: 0.18 }),
  sky: Object.freeze({ top: 0x8ea4d8, ground: 0x4a3438, power: 1.5 }),
  /** Daylight, or moonlight: `{ color, power, from: { x, y, z }, reach }`. It casts shadows `reach` metres round the camera. */
  sun: null,
  /**
   * For a place with its light painted into its textures. The engine's lights stay off, and a shadow takes away
   * this share of what's there: `{ torch: 0.6, lamp: 0.4 }`. Your own shaders can read the lamps from `engine.light`.
   */
  painted: null,
  /**
   * The light you carry. `side` and `drop` are where it sits from your eye. null for none. `shade` here and on
   * `lamp` changes how its shadows are drawn: `{ size, fov, near, far, radius, grid }`, as in artery-shadows.js.
   */
  torch: Object.freeze({ color: 0xffe6c0, power: 19, far: 26, angle: 0.5, soft: 0.55, decay: 0.85, side: -0.22, drop: 0.16 }),
  /** Lamps that are lit at once. The nearest ones get the lights, and each casts its own shadows. */
  lit: 2,
  /** More lamps after those, without shadows. They're cheap, so a big hall can have a few. */
  glows: 0,
  /** `through` is how many metres a wall between you and a lamp counts for, when lamps are chosen. */
  lamp: Object.freeze({ color: 0xff9c50, power: 26, far: 12, decay: 1.5, through: 3 }),
  flash: Object.freeze({ color: 0xffb060, power: 30, far: 11, decay: 1.6 }),
  sparks: 120,
  dust: 90,
  marks: 40, // or `{ marks, bits, looks, material }`, as in artery-impacts.js
});

export class Engine3D {
  #shaded = new WeakSet();
  #at = new T.Vector3();
  #way = new T.Vector3();
  #side = new T.Vector3();
  #lens = null;
  #drawn = [1, 1];
  #muzzle = new T.Vector3();
  #aimed = false;
  #beam = { on: false, held: false, from: new T.Vector3(), to: new T.Vector3() };
  #ray = null;
  #near = null;
  #who = { x: 0, y: 0, z: 0 };
  #want = { x: 0, y: 0, z: 0 };
  #picks = [];
  #far = [];
  #dt = 0;
  #ground = null;
  #boom = null;
  #undo;

  /**
   * `look` is any of LOOK_3D, plus:
   * `lamps` `[{ x, y, z, room?, color?, power?, aim? }]`, and `roomAt(x, z)` so a lamp through a wall loses to one in
   * the room. Shadows fall straight down from a lamp, or toward `aim: { x, y, z }`,
   * `small` for a phone (smaller shadows and fewer sparks), `calm` for people who've asked for less motion, and
   * `meter`, from artery-perf.js, to count every texture and shader from the first one.
   */
  constructor(canvas, { lamps = [], roomAt = () => undefined, small = matchMedia('(pointer: coarse)').matches, calm = false, meter = null, ...look } = {}) {
    for (const k of Object.keys(look)) if (!(k in LOOK_3D)) throw new Error(`Engine3D has no option called ${k}`);
    const set = { ...LOOK_3D, ...look };
    for (const k of ['view', 'chase', 'sky', 'torch', 'lamp', 'flash']) if (set[k]) set[k] = { ...LOOK_3D[k], ...set[k] };
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('no WebGL2');
    meter?.watch(gl);
    this.set = set, this.canvas = canvas, this.gl = gl, this.small = small;
    this.lamps = lamps, this.roomAt = roomAt;
    /** The level, an ArterySpace. Set it whenever a run starts. */
    this.space = null;
    /** Where lamps are chosen from: `{ x, z }`. null is where the camera is, or whoever chase() follows. */
    this.focus = null;
    /** Vertical lens shift in NDC (-0.35..0.45). Positive lifts the scene up above a bottom HUD bar. */
    this.shift = 0;
    this.renderer = new T.WebGLRenderer({ canvas, context: gl });
    this.renderer.autoClear = false;
    if (set.film) this.renderer.toneMapping = T.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = set.exposure;
    this.scene = new T.Scene();
    this.scene.background = new T.Color(set.background);
    if (set.fog) this.scene.fog = new T.FogExp2(set.background, set.fog);
    this.camera = new T.PerspectiveCamera(set.view.least, 1, set.near, set.far);
    this.camera.rotation.order = 'YXZ';
    /** Seconds since the start. `kick` is your own last shot and `hurt` the last hit you took, each fading from 1. */
    this.time = this.kick = this.hurt = 0;
    /** Half the width of the view, in radians. Anything further round than this is off the screen. */
    this.halfView = 0;
    /** Drawn last, nearer than everything: a function, for hands or a weapon with its own camera. */
    this.front = null;
    this.calm(calm);
    this.#lights();
    this.#effects();
    const lost = (e) => { e.preventDefault(); this.lost = true; };
    const back = () => { this.lost = false; this.shadows.refresh(); };
    const resize = () => this.resize();
    canvas.addEventListener('webglcontextlost', lost);
    canvas.addEventListener('webglcontextrestored', back);
    addEventListener('resize', resize);
    this.#undo = () => {
      canvas.removeEventListener('webglcontextlost', lost);
      canvas.removeEventListener('webglcontextrestored', back);
      removeEventListener('resize', resize);
    };
    this.lost = false;
    this.resize();
  }

  #lights() {
    const { scene, set } = this, size = this.small ? 512 : 1024;
    this.shadows = shadowKit(T, this.renderer);
    // A painted place has its light already, so the lamps only say where the shadows go
    const shine = (...lights) => { if (!set.painted) scene.add(...lights); };
    this.sky = new T.HemisphereLight(set.sky.top, set.sky.ground, set.sky.power);
    shine(this.sky);
    // Your torch and the nearest lamps each cast their own shadows
    const t = set.torch;
    if (t) {
      this.torch = new T.SpotLight(t.color, 0, t.far, t.angle, t.soft, t.decay);
      this.torch.target = new T.Object3D();
      this.torchShade = this.shadows.lamp({ name: 'torch', size, fov: Math.min(150, (2 * t.angle) / DEG + 8.7), near: 0.2, far: t.far, radius: 0.03, ...t.shade });
      shine(this.torch, this.torch.target);
    }
    const l = set.lamp, slot = (shade) => ({ light: new T.PointLight(l.color, 0, l.far, l.decay), lamp: null, next: null, on: 0, level: { value: 0 }, shade });
    this.slots = Array.from({ length: set.lit }, (_, i) => slot(this.shadows.lamp({
      name: `lamp${i}`, size, fov: 150, near: 0.25, far: l.far, radius: 0.04, fixed: true, ...l.shade,
    })));
    this.glows = Array.from({ length: set.glows }, () => slot(null));
    this.flash = new T.PointLight(set.flash.color, 0, set.flash.far, set.flash.decay);
    this.flashed = 0;
    // The lamps come first, so a material's point light i is lamp slot i
    shine(...this.slots.map((s) => s.light), this.flash, ...this.glows.map((s) => s.light));
    if (set.sun) this.#sunlight({ color: 0xfff1d8, power: 3, from: { x: 6, y: 12, z: 4 }, reach: 22, ...set.sun });
  }

  /**
   * The lamps, for a shader of your own: add `uniforms` to yours and put `glsl` in front of the fragment shader.
   * `torchShade(place, normal)` and `lamp0Shade(place, normal)` are 1 in the light and 0 in the dark, for a
   * place in the world, and `lamp0Level` is how far lamp 0 has faded up.
   */
  get light() {
    const uniforms = { ...this.torchShade?.uniforms }, glsl = [this.torchShade?.glsl ?? ''];
    this.slots.forEach((s, i) => {
      Object.assign(uniforms, s.shade.uniforms, { [`lamp${i}Level`]: s.level });
      glsl.push(s.shade.glsl, `uniform float lamp${i}Level;\n`);
    });
    return { uniforms, glsl: glsl.join('') };
  }

  // One light for the whole sky. Its shadow map follows the camera in whole texels, so edges don't crawl
  #sunlight({ color, power, from, reach }) {
    const sun = this.sun = new T.DirectionalLight(color, power), cam = sun.shadow.camera;
    sun.castShadow = true;
    sun.shadow.mapSize.setScalar(this.small ? 1024 : 2048);
    cam.left = cam.bottom = -reach, cam.right = cam.top = reach;
    cam.near = 1, cam.far = reach * 4;
    sun.shadow.normalBias = reach / 500;
    sun.shadow.bias = -0.0004;
    const map = this.renderer.shadowMap;
    map.enabled = true;
    map.type = T.PCFSoftShadowMap;
    this.sunWay = new T.Vector3(from.x, from.y, from.z).normalize().multiplyScalar(reach * 2);
    this.sunTurn = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().lookAt(this.sunWay, new T.Vector3(), UP));
    this.sunBack = this.sunTurn.clone().invert();
    this.sunStep = (reach * 2) / sun.shadow.mapSize.x;
    this.scene.add(sun, sun.target);
  }

  /** Change the sun's colour, brightness, direction or shadow reach while the game is running. */
  sunlight({ color, power, from, reach } = {}) {
    if (!this.sun) return;
    if (color !== undefined) this.sun.color.set(color);
    if (power !== undefined) this.sun.intensity = power;
    const cam = this.sun.shadow.camera;
    if (reach !== undefined) {
      cam.left = cam.bottom = -reach, cam.right = cam.top = reach;
      cam.far = reach * 4;
      cam.updateProjectionMatrix();
      this.sun.shadow.normalBias = reach / 500;
      this.sunStep = (reach * 2) / this.sun.shadow.mapSize.x;
    }
    if (from || reach !== undefined) {
      const r = cam.right;
      if (from) this.sunWay.set(from.x, from.y, from.z);
      this.sunWay.normalize().multiplyScalar(r * 2);
      this.sunTurn.setFromRotationMatrix(new T.Matrix4().lookAt(this.sunWay, new T.Vector3(), UP));
      this.sunBack.copy(this.sunTurn).invert();
    }
  }

  #shine() {
    // Center on focus when given (battle cameras), otherwise just ahead of you
    const at = this.focus
      ? this.#at.set(this.focus.x, this.focus.y ?? 0, this.focus.z)
      : this.#at.copy(this.camera.position).addScaledVector(this.camera.getWorldDirection(this.#way), this.sun.shadow.camera.right * 0.6);
    at.applyQuaternion(this.sunBack);
    at.x = Math.round(at.x / this.sunStep) * this.sunStep, at.y = Math.round(at.y / this.sunStep) * this.sunStep;
    at.applyQuaternion(this.sunTurn);
    this.sun.target.position.copy(at);
    this.sun.position.copy(at).add(this.sunWay);
  }

  #effects() {
    const { set, small } = this;
    this.marks = impactMarks(T, this.scene, { bits: small ? 30 : 60, ...(typeof set.marks === 'number' ? { marks: set.marks } : set.marks) });
    if (set.marks.material) this.shade(set.marks.material);
    // Sparks and dust: one cloud of points each, made once
    this.cloud = this.#points(small ? set.sparks >> 1 : set.sparks, 0.05, 0xffb45c);
    this.motes = this.#points(small ? (set.dust * 4 / 9) | 0 : set.dust, 0.022, 0x9fb0d8);
    this.motes.cloud.material.opacity = 0.5;
    for (let i = 0; i < this.motes.n; i++) this.motes.pos.set([(Math.random() - 0.5) * 9, Math.random() * 3, (Math.random() - 0.5) * 9], i * 3);
    this.nextSpark = this.nextTracer = 0;
    this.tracers = [0, 1, 2, 3].map(() => {
      const m = new T.Mesh(new T.BoxGeometry(0.014, 0.014, 1).translate(0, 0, -0.5), new T.MeshBasicMaterial({ color: new T.Color(3, 1.8, 0.7), transparent: true, blending: T.AdditiveBlending, depthWrite: false }));
      m.visible = false;
      this.scene.add(m);
      return { mesh: m, life: 0 };
    });
  }

  #points(n, size, color) {
    const pos = new Float32Array(n * 3).fill(-99), g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(pos, 3).setUsage(T.DynamicDrawUsage));
    const cloud = new T.Points(g, new T.PointsMaterial({ color, size, transparent: true, blending: T.AdditiveBlending, depthWrite: false }));
    cloud.frustumCulled = false;
    this.scene.add(cloud);
    return { n, pos, cloud, move: new Float32Array(n * 3), life: new Float32Array(n) };
  }

  // --- What's in the picture ---

  /**
   * Put something in the picture. It casts shadows and takes them, unless you say otherwise.
   * `moving` for anything that isn't nailed down. `casts` can be the one part of it that should cast.
   */
  add(object, { moving = false, casts = true } = {}) {
    this.scene.add(object);
    if (casts) this.casts(casts === true ? object : casts, { moving });
    object.traverse((o) => {
      if (this.sun && o.isMesh) o.receiveShadow = true;
      for (const m of [].concat(o.material ?? [])) this.shade(m);
    });
    return object;
  }

  /** Take it out again. Its geometry and materials are still yours to dispose of. */
  remove(object) {
    this.scene.remove(object);
    this.shadows.release(object);
  }

  /** Let something cast shadows, when it isn't what you gave add(). */
  casts(object, { moving = false } = {}) {
    this.shadows.casts(object, { moving });
    if (this.sun) object.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  }

  /**
   * Let a material take shadows. add() does this for you, so it's for materials that turn up later.
   * Each shadow takes away its own lamp and nothing else, so two lamps fill in each other's dark.
   */
  shade(material) {
    const takes = material.isMeshStandardMaterial || material.isMeshLambertMaterial || material.isMeshPhongMaterial || material.isMeshToonMaterial;
    if (!takes || this.#shaded.has(material)) return;
    this.#shaded.add(material);
    const { painted } = this.set;
    if (this.torch) this.shadows.receive(material, this.torchShade, painted ? painted.torch : { spot: 0 });
    this.slots.forEach((s, i) => this.shadows.receive(material, s.shade, painted ? painted.lamp : { point: i }));
  }

  /** The air changes: a room full of smoke, or going outside. `fog` is how fast things fade into `color`. */
  air(color, fog = this.scene.fog?.density ?? 0) {
    this.scene.background.set(color);
    if (!this.scene.fog) {
      if (fog) this.scene.fog = new T.FogExp2(color, fog);
      return;
    }
    this.scene.fog.color.set(color);
    this.scene.fog.density = fog;
  }

  /** Less motion: no dust, no flicker, no shake, and a muzzle flash at half strength. */
  calm(on) { this.still = on; }

  resize() {
    const w = this.canvas.clientWidth || innerWidth, h = this.canvas.clientHeight || innerHeight;
    const { lines } = this.set, { least = 0, most = Infinity, wide = Infinity } = lines;
    const rows = Math.round(typeof lines === 'object' ? Math.min(most, Math.max(least, Math.min(h, (wide * h) / w))) : lines || h * Math.min(2, devicePixelRatio));
    const width = Math.round((rows * w) / h);
    this.renderer.setSize(width, rows, false);
    this.aspect = w / h;
    this.#drawn[0] = width, this.#drawn[1] = rows;
    this.#lens?.resize?.(...this.#drawn);
  }

  /** An effect over the finished picture: `{ open(engine), close(engine), resize?(width, height) }`. */
  get lens() { return this.#lens; }
  set lens(lens) {
    this.#lens = lens;
    lens?.resize?.(...this.#drawn);
  }

  /** A new run, or back to a checkpoint: the marks, the sparks and the lamps start again. */
  reset() {
    this.marks.reset();
    this.cloud.life.fill(0);
    this.cloud.pos.fill(-99);
    for (const t of this.tracers) { t.life = 0; t.mesh.visible = false; }
    for (const s of [...this.slots, ...this.glows]) { s.lamp = s.next = null; s.on = 0; }
    this.kick = this.hurt = this.flashed = 0;
    this.#ground = this.#boom = null;
  }

  /** Draw everything once, seen or not, so the first look round a corner doesn't wait for the graphics card. */
  warm(frame) {
    const culled = [];
    this.scene.traverse((o) => { if (o.frustumCulled) { culled.push(o); o.frustumCulled = false; } });
    try {
      frame();
    } finally {
      for (const o of culled) o.frustumCulled = true;
    }
  }

  // --- Where you're looking from ---

  /** Shift the picture up or down to leave room for HUD bars at the top and bottom, in CSS pixels. */
  inset(top = 0, bottom = 0) {
    const h = this.canvas.clientHeight || innerHeight;
    this.shift = h > 120 ? Math.max(-0.35, Math.min(0.45, (bottom - top) / h)) : 0;
  }

  /** Put the camera somewhere. `zoom` is degrees to take off the view, `roll` tips your head. */
  look(x, y, z, yaw, pitch, roll = 0, zoom = 0) {
    const { camera, aspect, set: { view } } = this;
    camera.position.set(x, y, z);
    camera.rotation.set(pitch, -yaw, roll);
    camera.fov = Math.max(view.least, Math.min(view.most, (2 * Math.atan(view.across / aspect)) / DEG)) - zoom;
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    if (this.shift) {
      camera.projectionMatrix.elements[9] = -this.shift;
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    }
    camera.updateMatrixWorld();
    this.#near = camera.position;
    this.halfView = Math.atan(Math.tan((camera.fov * DEG) / 2) * aspect);
  }

  /** Look at one place from another: a fixed camera, or a shot in a scene. */
  watch(x, y, z, tx, ty, tz, zoom = 0) {
    const dx = tx - x, dy = ty - y, dz = tz - z;
    this.look(x, y, z, Math.atan2(dx, 0 - dz), Math.atan2(dy, Math.hypot(dx, dz)), 0, zoom);
  }

  /**
   * First person, from a player made by artery-fps.js. `alpha` is how far we are into the next tick,
   * and `turnX` and `turnY` are looking you've done since the last one.
   */
  eyes(p, alpha = 1, turnX = 0, turnY = 0) {
    const near = Math.hypot(p.x - p.px, p.z - p.pz) <= 0.5; // further than that is a jump, not a step
    const aim = smooth(p.aim), weight = Math.min(1.3, p.pace / 3.7) * (1 - 0.8 * aim) * (this.still ? 0 : 1);
    let x = near ? mix(p.px, p.x, alpha) : p.x, z = near ? mix(p.pz, p.z, alpha) : p.z;
    // Eye height is measured from the floor, so stairs carry you down. The floor eases, so a step isn't a jolt.
    const floor = this.space ? this.space.floorAt(x, z) : 0;
    this.#ground = near && Math.abs(floor - (this.#ground ?? Infinity)) < 0.6 ? this.#ground + (floor - this.#ground) * Math.min(1, this.#dt * 14) : floor;
    const y = this.#ground + (near ? mix(p.peye, p.eye, alpha) : p.eye) + Math.sin(p.stride * 2 * Math.PI) * 0.023 * weight;
    const yaw = p.yaw + turnX;
    let pitch = p.pitch + turnY, roll = -p.lean * 0.09;
    // A lean moves the eye too, the same distance the rules use
    x += Math.cos(yaw) * p.lean * PEEK, z += Math.sin(yaw) * p.lean * PEEK;
    if (!this.still) roll += this.hurt * 0.05 * Math.sin(this.time * 31), pitch += this.kick * this.kick * 0.012;
    this.look(x, y, z, yaw, pitch, roll, this.set.aimed * aim);
  }

  /**
   * Third person: behind and above whoever's at x, y, z, facing the way you look. Nothing in the level gets
   * between you and them. How far back it sits is `set.chase`, and you can change that as you play.
   */
  chase(x, y, z, yaw, pitch, zoom = 0) {
    const { far, side, room } = this.set.chase, flat = Math.cos(pitch) * far, who = this.#who, want = this.#want;
    who.x = x, who.y = y, who.z = z;
    want.x = x - Math.sin(yaw) * flat + Math.cos(yaw) * side;
    want.y = y - Math.sin(pitch) * far;
    want.z = z + Math.cos(yaw) * flat + Math.sin(yaw) * side;
    const whole = Math.hypot(want.x - x, want.y - y, want.z - z), got = this.space && whole > 0 ? this.space.camera(who, want, room) : want;
    const reach = whole > 0 ? Math.hypot(got.x - x, got.y - y, got.z - z) / whole : 1;
    // A wall pulls it in at once. Once the way is clear it drifts back out
    this.#boom = this.#boom === null || reach < this.#boom ? reach : mix(this.#boom, reach, Math.min(1, this.#dt * 5));
    const b = this.#boom, shake = this.still ? 0 : this.hurt * 0.05 * Math.sin(this.time * 31);
    this.look(mix(x, want.x, b), mix(y, want.y, b), mix(z, want.z, b), yaw, pitch, shake, zoom);
    this.#near = who;
  }

  // --- From the world to the screen, and back ---

  /** Where a place in the world is on the canvas, for a name or a health bar: `{ x, y, seen }` in CSS pixels from its corner. */
  over(x, y, z, out = {}) {
    const v = this.#at.set(x, y, z).project(this.camera), { clientWidth: w, clientHeight: h } = this.canvas;
    out.x = (v.x * 0.5 + 0.5) * w, out.y = (0.5 - v.y * 0.5) * h;
    out.seen = v.z < 1 && Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1;
    return out;
  }

  /** The first of `objects` under a place on the page: `{ object, x, y, z, far }`, or null. For taps and clicks. */
  pick(px, py, objects) {
    const hit = this.#aim(px, py).intersectObjects(objects, true)[0];
    if (!hit) return null;
    let object = hit.object;
    while (!objects.includes(object)) object = object.parent;
    return { object, x: hit.point.x, y: hit.point.y, z: hit.point.z, far: hit.distance };
  }

  /** Where a place on the page meets flat ground at `height`: `{ x, y, z }`, or null when it's looking at the sky. */
  ground(px, py, height = 0) {
    const { origin, direction } = this.#aim(px, py).ray, far = (height - origin.y) / direction.y;
    return far > 0 && Number.isFinite(far) ? { x: origin.x + direction.x * far, y: height, z: origin.z + direction.z * far } : null;
  }

  #aim(px, py) {
    const ray = (this.#ray ??= new T.Raycaster()), { left, top, width, height } = this.canvas.getBoundingClientRect();
    ray.setFromCamera(new T.Vector2(((px - left) / width) * 2 - 1, 1 - ((py - top) / height) * 2), this.camera);
    return ray;
  }

  /** Stand something on the floor, turned to `yaw`. */
  place(object, x, z, yaw = 0) {
    object.position.set(x, this.space ? this.space.floorAt(x, z) : 0, z);
    object.rotation.y = -yaw;
    return object;
  }

  // --- Light and what shots do ---

  /** Turn the torch you carry on or off. It points where the camera does. */
  beam(on) {
    this.#beam.on = on;
  }

  /**
   * A torch somebody else holds, for third person: where it is and what it points at. Call it each frame.
   * beam() still turns it on and off, and `beamFrom(null)` gives it back to the camera.
   */
  beamFrom(x, y, z, tx, ty, tz) {
    const b = this.#beam;
    if (!(b.held = x !== null)) return;
    b.from.set(x, y, z);
    b.to.set(tx, ty, tz);
  }

  /** You fired. eyes() feels the kick, and the flash comes from just in front of it, or from `muzzle` in third person. */
  fire(muzzle = null) {
    this.kick = 1;
    this.#aimed = muzzle !== null;
    if (muzzle) this.#muzzle.set(muzzle.x, muzzle.y, muzzle.z);
  }

  /** Somebody else did: a line to what they shot at and a flash where they stand. */
  shot(from, x, y, z) {
    const t = this.tracers[this.nextTracer++ % this.tracers.length], way = this.#way.set(x - from.x, y - from.y, z - from.z);
    this.flash.position.copy(from), this.flashed = 0.07;
    t.mesh.position.copy(from);
    t.mesh.scale.set(1, 1, Math.min(30, way.length() + 2));
    t.mesh.lookAt(way.add(from));
    t.mesh.rotateY(Math.PI);
    t.life = 0.09;
  }

  /** A shot met something solid: a mark that stays, bits and sparks. `at` is what ArterySpace sweep() returned, and a miss is nothing. */
  hit(at, sparks = 9) {
    if (!at) return;
    this.marks.hit(at, { floor: this.space ? this.space.floorAt(at.x, at.z) : 0 });
    this.spark(at.x, at.y, at.z, at.normal, sparks);
  }

  /** Just the sparks, thrown along `way` if you give one. */
  spark(x, y, z, way = null, n = 12) {
    const s = this.cloud;
    for (let i = 0; i < n && s.n > 0; i++) {
      const k = this.nextSpark++ % s.n, j = k * 3;
      s.pos[j] = x, s.pos[j + 1] = y, s.pos[j + 2] = z;
      s.move[j] = (Math.random() - 0.5) * 3.4 + (way?.x ?? 0) * 2;
      s.move[j + 1] = Math.random() * 2.8 + (way?.y ?? 0);
      s.move[j + 2] = (Math.random() - 0.5) * 3.4 + (way?.z ?? 0) * 2;
      s.life[k] = 0.2 + Math.random() * 0.3;
    }
  }

  /** How much lamplight falls on a place, from 0. For lighting hands, or for guards who can't see in the dark. */
  lampAt(v) {
    let lit = 0;
    for (const s of [...this.slots, ...this.glows]) if (s.lamp !== null) lit += s.on * Math.max(0, 1 - s.light.position.distanceTo(v) / 7);
    return lit;
  }

  // --- Each frame ---

  /** First thing each frame. 0 while the game's paused. */
  step(dt) {
    this.#dt = dt;
    this.time += dt;
    this.kick = Math.max(0, this.kick - dt * 7), this.hurt = Math.max(0, this.hurt - dt * 2.4);
  }

  /** Last thing each frame. */
  draw() {
    if (this.lost) return;
    const { renderer, scene, camera } = this, dt = this.#dt, eye = camera.position;
    const near = this.focus ?? this.#near ?? eye;
    this.#lamplight(dt, near.x, near.z);
    camera.getWorldDirection(this.#way);
    this.#carry(eye);
    this.flashed = Math.max(0, this.flashed - dt);
    if (this.kick > 0.4) this.#aimed ? this.flash.position.copy(this.#muzzle) : this.flash.position.copy(eye).addScaledVector(this.#way, 0.6);
    this.flash.intensity = this.set.flash.power * (this.kick > 0.4 ? this.kick : this.flashed > 0 ? 0.6 : 0) * (this.still ? 0.5 : 1);
    this.#drift(dt, eye);
    this.lens?.open(this);
    renderer.clear();
    this.shadows.render(scene);
    if (this.sun) this.#shine();
    renderer.render(scene, camera);
    this.front?.(this);
    this.lens?.close(this);
  }

  // The torch sits at your shoulder, so things throw shadows to one side where you can see them
  #carry(eye) {
    const t = this.torch, b = this.#beam, { torch } = this.set;
    if (!t) return;
    if (b.held) t.position.copy(b.from), t.target.position.copy(b.to);
    else {
      this.#side.set(torch.side, torch.head ? -torch.drop : 0, 0).applyQuaternion(this.camera.quaternion);
      t.position.copy(eye).add(this.#side);
      if (!torch.head) t.position.y -= torch.drop;
      t.target.position.copy(eye).addScaledVector(this.#way, 8);
    }
    t.target.updateMatrixWorld();
    t.intensity = b.on ? torch.power : 0;
    this.torchShade.on = b.on;
    if (b.on) this.torchShade.aim(t.position, t.target.position);
  }

  // The nearest lamps light the room. One that's replaced fades out before the next comes up
  #lamplight(dt, x, z) {
    const { slots, glows } = this, near = this.#nearest(x, z);
    this.#share(slots, near, 0, dt);
    if (glows.length) this.#share(glows, near, slots.length, dt);
  }

  // Hand the lamps in `near`, from `start` on, to these lights
  #share(slots, near, start, dt) {
    const { lamps, set: { lamp } } = this, end = start + slots.length;
    // Whoever already has one of the nearest keeps it, and the rest share what's left
    for (const s of slots) {
      let k = end;
      while (k-- > start && near[k] !== s.lamp);
      s.next = s.lamp === null || k < start ? null : s.lamp;
      if (s.next !== null) near[k] = -1;
    }
    for (const s of slots) {
      if (s.next !== null) continue;
      let k = start;
      while (k < end && near[k] < 0) k++;
      if (k < end) s.next = near[k], near[k] = -1;
    }
    for (let i = 0; i < slots.length; i++) {
      const s = slots[i], n = start + i;
      if (s.next === s.lamp && s.lamp !== null) s.on = Math.min(1, s.on + dt * 5);
      else if ((s.on = s.lamp === null ? 0 : Math.max(0, s.on - dt * 5)) === 0 && (s.lamp = s.next) !== null) s.color = undefined;
      const l = lamps[s.lamp];
      if (l) this.#hang(s, l);
      const flicker = this.still ? 1 : 0.93 + 0.05 * Math.sin(this.time * 9 + n * 2.4) + 0.04 * Math.sin(this.time * 23 + n);
      s.light.intensity = (l?.power ?? lamp.power) * s.on * flicker;
      s.level.value = s.on;
      // Still on while it's dark between two lamps, or whatever it shades would flash for a frame
      if (s.shade) s.shade.on = s.lamp !== null;
    }
  }

  // Put a light where its lamp is. A lamp can swing or be carried, and that costs one shadow drawing a frame
  #hang(s, l) {
    const p = s.light.position, color = l.color ?? this.set.lamp.color;
    if (s.color !== color) s.light.color.set(s.color = color);
    else if (p.x === l.x && p.y === l.y - 0.05 && p.z === l.z) return;
    p.set(l.x, l.y - 0.05, l.z);
    const to = l.aim;
    s.shade?.aim(p, to ? this.#at.set(to.x, to.y, to.z) : this.#at.set(l.x, l.y - 3, l.z + 0.001));
  }

  // The lamps nearest to you, one for each light, nearest first. -1 where there aren't enough
  #nearest(x, z) {
    const { slots, glows, lamps, set: { lamp: { through } } } = this, all = slots.length + glows.length, here = this.roomAt(x, z), picks = this.#picks, far = this.#far;
    picks.length = far.length = all;
    picks.fill(-1), far.fill(Infinity);
    for (let i = 0; i < lamps.length; i++) {
      const l = lamps[i];
      let d = Math.hypot(l.x - x, l.z - z) + (l.room === here ? 0 : through), lit = false;
      for (const s of slots) if (s.lamp === i) lit = true;
      for (const s of glows) if (s.lamp === i) lit = true;
      if (lit) d -= 0.6; // so two at the same distance don't take turns
      let k = all;
      while (k > 0 && d < far[k - 1]) k--;
      for (let j = all - 1; j > k; j--) far[j] = far[j - 1], picks[j] = picks[j - 1];
      if (k < all) far[k] = d, picks[k] = i;
    }
    return picks;
  }

  #drift(dt, eye) {
    this.marks.step(dt);
    for (const t of this.tracers) {
      t.life = Math.max(0, t.life - dt);
      t.mesh.visible = t.life > 0;
      t.mesh.material.opacity = t.life / 0.09;
    }
    const s = this.cloud, d = this.motes;
    for (let i = 0; i < s.n; i++) {
      if (s.life[i] <= 0) continue;
      const k = i * 3;
      s.life[i] -= dt, s.move[k + 1] -= dt * 9;
      for (let c = 0; c < 3; c++) s.pos[k + c] += s.move[k + c] * dt;
      if (s.life[i] <= 0) s.pos[k + 1] = -99;
    }
    s.cloud.geometry.attributes.position.needsUpdate = true;
    d.cloud.visible = !this.still && d.n > 0;
    if (!d.cloud.visible) return;
    // Dust wraps round you, so there's always some in the beam
    const floor = this.space ? this.space.floorAt(eye.x, eye.z) : eye.y - 1.5;
    for (let i = 0; i < d.n; i++) {
      const k = i * 3, t = this.time * 0.3 + i;
      d.pos[k] += Math.sin(t) * dt * 0.06, d.pos[k + 1] += Math.cos(t * 1.3) * dt * 0.04, d.pos[k + 2] += Math.cos(t) * dt * 0.06;
      d.pos[k] = eye.x + wrapped(d.pos[k] - eye.x, 9), d.pos[k + 2] = eye.z + wrapped(d.pos[k + 2] - eye.z, 9);
      d.pos[k + 1] = floor + 1.5 + wrapped(d.pos[k + 1] - floor - 1.5, 3);
    }
    d.cloud.geometry.attributes.position.needsUpdate = true;
  }

  /** The game's over and the page isn't: let go of the canvas and the graphics memory. */
  destroy() {
    this.#undo();
    this.shadows.dispose();
    this.sun?.shadow?.map?.dispose();
    this.scene.traverse((o) => {
      o.geometry?.dispose();
      for (const m of [].concat(o.material ?? [])) {
        for (const k in m) if (m[k]?.isTexture) m[k].dispose();
        m.dispose();
      }
    });
    this.renderer.dispose();
  }
}
