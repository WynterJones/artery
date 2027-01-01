// Effects for a 3D game: bursts of sparks, smoke and embers, beams, rings on the ground, glows, rain, soft dark
// patches under things, and a painted sky.
//
//   const fx = new Effects3D(engine);
//   fx.burst({ x, y, z }, { n: 20, color: 0xffb45c, glow: true, speed: 3, fall: 9 });
//   fx.beam(hand, target, { color: 0x66ccff });
//   fx.ring(x, y, z, { color: 0xffd060, to: 3 });
//   const lamp = fx.halo(x, y, z, { color: 0xff8030, size: 1.2 });
//   ...each frame, after engine.step(dt): fx.step(dt);
//
// Nothing here changes the game, so it doesn't belong in a replay. Every burst comes out of one pool that's
// drawn in two goes, however many there are, and the oldest specks make room when it's full.
import { T } from './artery-engine3d.js';

const TAU = Math.PI * 2;

// A soft round dot, painted once and shared
function dot(stops, pixels, size = 64) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const c = canvas.getContext('2d'), g = c.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [at, color] of stops) g.addColorStop(at, color);
  c.fillStyle = g;
  c.fillRect(0, 0, size, size);
  const t = new T.CanvasTexture(canvas);
  t.colorSpace = T.SRGBColorSpace;
  if (pixels) t.magFilter = T.NearestFilter;
  return t;
}

// Flat squares that always face you, all in one drawing
class Specks {
  constructor(n, glow) {
    const shape = new T.InstancedBufferGeometry();
    shape.setAttribute('position', new T.BufferAttribute(new Float32Array([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0]), 3));
    shape.setIndex([0, 1, 2, 0, 2, 3]);
    this.spot = new T.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(T.DynamicDrawUsage); // where, and how big
    this.tone = new T.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(T.DynamicDrawUsage); // its color, and how solid
    shape.setAttribute('spot', this.spot);
    shape.setAttribute('tone', this.tone);
    shape.instanceCount = 0;
    this.mesh = new T.Mesh(shape, new T.ShaderMaterial({
      uniforms: T.UniformsUtils.clone(T.UniformsLib.fog), fog: true, transparent: true, depthWrite: false, blending: glow ? T.AdditiveBlending : T.NormalBlending,
      vertexShader: `attribute vec4 spot, tone; varying vec4 paint; varying vec2 at;
        #include <fog_pars_vertex>
        void main() {
          paint = tone; at = position.xy * 2.;
          vec4 mvPosition = modelViewMatrix * vec4(spot.xyz, 1.);
          mvPosition.xy += position.xy * spot.w;
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `varying vec4 paint; varying vec2 at;
        #include <common>
        #include <fog_pars_fragment>
        void main() {
          float far = dot(at, at);
          if (far > 1.) discard;
          gl_FragColor = vec4(paint.rgb, paint.a * ${glow ? '(1. - far) * (1. - far)' : 'smoothstep(1., .35, far)'});
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          ${glow ? `#ifdef USE_FOG
            gl_FragColor.a *= exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
          #endif` : '#include <fog_fragment>'}
        }`,
      defines: {},
    }));
    this.mesh.frustumCulled = this.mesh.visible = false;
    this.mesh.renderOrder = glow ? 3 : 2;
  }
}

export class Effects3D {
  #color = new T.Color();
  #way = new T.Vector3();
  #mid = new T.Vector3();
  #moments = [];
  #dark = null;
  #soft = null;
  #weather = [];

  /**
   * `most` specks at once, of each kind. A phone gets half. `pixels` keeps the soft edges blocky, for pixel art.
   * `random` can be a seeded one, so two pictures of the same moment match.
   */
  constructor(engine, { most = 600, pixels = false, random = Math.random } = {}) {
    this.engine = engine, this.pixels = pixels, this.random = random;
    const n = this.most = engine.small ? most >> 1 : most;
    this.pools = [false, true].map((glow) => {
      const draw = new Specks(n, glow);
      engine.scene.add(draw.mesh);
      return { draw, n: 0, next: 0, list: Array.from({ length: n }, () => ({ life: 0, all: 1, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, fall: 0, drag: 0, from: 0, to: 0, r: 1, g: 1, b: 1, a: 1, floor: -Infinity })) };
    });
  }

  /**
   * Throws out `n` specks from a place.
   * `glow` adds light, for sparks, embers and magic. Without it they're solid, for smoke, dust and blood.
   * `way` is where they head as `{ x, y, z }`, and `spread` how far they stray from it: 0 is a jet and 1 is every way.
   * `speed`, `size`, `life` and `n` take a number or `[least, most]`. `grow` is their size at the end, next to the start.
   * `fall` is gravity, and less than 0 rises like smoke. `drag` slows them in the air. `floor` is a height they stop at.
   */
  burst(at, { n = 12, color = 0xffffff, glow = false, way = null, spread = way ? 0.35 : 1, speed = [1, 3], size = 0.06, grow = 0, life = [0.3, 0.7], fall = 0, drag = 0, solid = 1, wide = 0, floor = -Infinity } = {}) {
    const pool = this.pools[glow ? 1 : 0], c = this.#color, colors = [].concat(color), { random } = this;
    const some = (v) => (typeof v === 'number' ? v : v[0] + random() * (v[1] - v[0]));
    const long = way ? Math.hypot(way.x, way.y, way.z) || 1 : 1;
    // Calm people still see where something happened, with less flying about
    for (let i = Math.round(some(n) * (this.engine.still ? 0.4 : 1)); i > 0; i--) {
      const s = pool.list[pool.next];
      pool.next = (pool.next + 1) % this.most;
      const up = random() * 2 - 1, turn = random() * TAU, out = Math.sqrt(1 - up * up), fast = some(speed), keep = way ? 1 - spread : 0;
      s.x = at.x + (random() - 0.5) * wide, s.y = at.y + (random() - 0.5) * wide, s.z = at.z + (random() - 0.5) * wide;
      s.vx = ((way?.x ?? 0) / long * keep + Math.cos(turn) * out * spread) * fast;
      s.vy = ((way?.y ?? 0) / long * keep + up * spread) * fast;
      s.vz = ((way?.z ?? 0) / long * keep + Math.sin(turn) * out * spread) * fast;
      s.life = s.all = Math.max(0.01, some(life));
      s.from = some(size), s.to = s.from * grow;
      s.fall = fall, s.drag = drag, s.a = solid, s.floor = floor;
      c.set(colors[i % colors.length]);
      s.r = c.r, s.g = c.g, s.b = c.b;
    }
  }

  /** A puff of smoke that rises, spreads and thins out. */
  smoke(at, more = {}) { this.burst(at, { n: 6, color: 0x6a6a72, speed: [0.1, 0.5], size: [0.15, 0.3], grow: 3, life: [0.8, 1.6], fall: -0.5, drag: 1, solid: 0.35, wide: 0.1, ...more }); }

  /** A line of light between two places for a moment: a laser, a spell, a tracer. */
  beam(from, to, { color = 0xffe0a0, wide = 0.03, life = 0.12 } = {}) {
    const m = this.#moment('beam', () => new T.Mesh(new T.CylinderGeometry(0.5, 0.5, 1, 6, 1, true).rotateX(Math.PI / 2), new T.MeshBasicMaterial({ transparent: true, blending: T.AdditiveBlending, depthWrite: false })), life);
    const long = this.#way.set(to.x - from.x, to.y - from.y, to.z - from.z).length() || 0.001;
    m.object.position.set((from.x + to.x) / 2, (from.y + to.y) / 2, (from.z + to.z) / 2);
    m.object.lookAt(this.#mid.set(to.x, to.y, to.z));
    m.object.material.color.set(color);
    m.wide = wide, m.long = long;
    this.#show(m, 0);
  }

  /** A ring that opens out on the ground: a landing, a blast, a spell, the reach of an attack. */
  ring(x, y, z, { color = 0xffffff, from = 0.2, to = 2, life = 0.45 } = {}) {
    const m = this.#moment('ring', () => new T.Mesh(new T.RingGeometry(0.86, 1, 48).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ transparent: true, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide })), life);
    m.object.position.set(x, y + 0.03, z);
    m.object.material.color.set(color);
    m.from = from, m.to = to;
    this.#show(m, 0);
  }

  // Beams and rings are used again once they've faded
  #moment(kind, make, life) {
    let m = this.#moments.find((o) => o.kind === kind && o.left <= 0);
    if (!m) {
      m = { kind, object: make(), left: 0, all: 1 };
      m.object.frustumCulled = false;
      m.object.renderOrder = 3;
      this.engine.scene.add(m.object);
      this.#moments.push(m);
    }
    m.left = m.all = life;
    return m;
  }
  #show(m, t) {
    m.object.visible = t < 1;
    if (t >= 1) return;
    m.object.material.opacity = (1 - t) * (1 - t);
    if (m.kind === 'beam') m.object.scale.set(m.wide * (1 - t * 0.6), m.wide * (1 - t * 0.6), m.long);
    else { const k = m.from + (m.to - m.from) * (1 - (1 - t) ** 3); m.object.scale.set(k, 1, k); }
  }

  /** A soft glow that stays, for a bulb, a headlamp or a candle. Change its `material.opacity` to dim it. */
  halo(x, y, z, { color = 0xffffff, size = 1, tall = size, strength = 1 } = {}) {
    this.#soft ??= dot([[0, '#fff'], [0.28, '#ffffff60'], [1, '#ffffff00']], this.pixels);
    const s = new T.Sprite(new T.SpriteMaterial({ map: this.#soft, color, opacity: strength, blending: T.AdditiveBlending, depthWrite: false }));
    s.position.set(x, y, z);
    s.scale.set(size, tall, 1);
    this.engine.scene.add(s);
    return s;
  }

  /** A soft dark patch on the floor that pins something to it, where a lamp's shadow wouldn't reach. */
  contact(x, y, z, wide, deep = wide, strength = 0.86) {
    this.#dark ??= dot([[0, '#000e'], [1, '#0000']], this.pixels);
    const m = new T.Mesh(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ map: this.#dark, transparent: true, opacity: strength, depthWrite: false }));
    m.position.set(x, y + 0.04, z);
    m.scale.set(wide, 1, deep);
    this.engine.scene.add(m);
    return m;
  }

  /** A painted sky all the way round, that stays with you. `picture` is a Three.js texture, twice as wide as it's tall. */
  sky(picture, { drop = 0 } = {}) {
    const dome = new T.Mesh(new T.SphereGeometry(this.engine.set.far * 0.75, 48, 24), new T.MeshBasicMaterial({ map: picture, side: T.BackSide, fog: false, depthWrite: false, toneMapped: false }));
    dome.renderOrder = -2;
    dome.frustumCulled = false;
    dome.onBeforeRender = (_, __, camera) => { dome.position.set(camera.position.x, camera.position.y - drop, camera.position.z); dome.updateMatrixWorld(); };
    this.engine.scene.add(dome);
    return dome;
  }

  /**
   * Rain in a box round you. Give the box a `place` of `{ x, y, z }` to keep it out in the street instead, and turn
   * it off with `visible` when you're indoors. `slant` leans it, in metres across for every metre it falls. A phone
   * gets `small` drops, which is half of them unless you say.
   */
  rain({ drops = 700, small = drops >> 1, wide = 24, tall = 9, deep = wide, speed = 8, long = 0.15, slant = 0.27, color = 0xc5dbfa, strength = 0.32, place = null } = {}) {
    const n = this.engine.small ? small : drops, at = new Float32Array(n * 6), { random } = this;
    for (let i = 0; i < at.length; i += 6) {
      at[i] = (random() - 0.5) * wide, at[i + 1] = random() * tall, at[i + 2] = (random() - 0.5) * deep;
      at[i + 3] = at[i] + long * slant, at[i + 4] = at[i + 1] - long, at[i + 5] = at[i + 2];
    }
    const shape = new T.BufferGeometry();
    shape.setAttribute('position', new T.BufferAttribute(at, 3).setUsage(T.DynamicDrawUsage));
    const lines = new T.LineSegments(shape, new T.LineBasicMaterial({ color, transparent: true, opacity: strength, depthWrite: false }));
    lines.frustumCulled = false;
    if (place) lines.position.set(place.x, place.y ?? 0, place.z);
    this.engine.scene.add(lines);
    this.#weather.push({ lines, at, tall, speed, long, follow: !place });
    return lines;
  }

  /** Each frame. 0 while the game's paused. */
  step(dt) {
    for (const pool of this.pools) {
      const { spot, tone, mesh } = pool.draw;
      let k = 0;
      for (const s of pool.list) {
        if (s.life <= 0) continue;
        s.life -= dt;
        if (s.life <= 0) continue;
        const slow = Math.exp(-s.drag * dt);
        s.vx *= slow, s.vz *= slow, s.vy = s.vy * slow - s.fall * dt;
        s.x += s.vx * dt, s.y += s.vy * dt, s.z += s.vz * dt;
        if (s.y < s.floor) s.y = s.floor, s.vx = s.vy = s.vz = 0;
        const t = 1 - s.life / s.all;
        spot.setXYZW(k, s.x, s.y, s.z, s.from + (s.to - s.from) * t);
        tone.setXYZW(k, s.r, s.g, s.b, s.a * (1 - t * t));
        k++;
      }
      mesh.geometry.instanceCount = k;
      mesh.visible = k > 0;
      if (k) spot.needsUpdate = tone.needsUpdate = true;
    }
    for (const m of this.#moments) if (m.left > 0) { m.left -= dt; this.#show(m, 1 - Math.max(0, m.left) / m.all); }
    const eye = this.engine.camera.position;
    for (const r of this.#weather) {
      if (!r.lines.visible) continue;
      if (r.follow) r.lines.position.set(eye.x, eye.y - r.tall / 2, eye.z);
      for (let i = 0; i < r.at.length; i += 6) {
        r.at[i + 1] = (r.at[i + 1] + r.tall - (dt * r.speed) % r.tall) % r.tall;
        r.at[i + 4] = r.at[i + 1] - r.long;
      }
      r.lines.geometry.attributes.position.needsUpdate = true;
    }
  }

  /** A new run, or back to a checkpoint. What you made with halo, contact, sky and rain stays. */
  reset() {
    for (const pool of this.pools) { for (const s of pool.list) s.life = 0; pool.draw.mesh.geometry.instanceCount = 0; }
    for (const m of this.#moments) m.left = 0, m.object.visible = false;
  }
}
