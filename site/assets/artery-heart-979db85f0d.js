// The armoured heart on the homepage. It beats, and its three pipes breathe smoke across the hero.
// The smoke is a small fluid simulation on the GPU. Your pointer stirs it, pointing at the main
// button speeds the heart up, and clicking the hero or firing a salvo makes it roar.
// Without WebGL2 the heart still beats. With reduced motion the painting stays still.

const ART = { w: 1586, h: 992 };
// Mouths of the three exhaust pipes, in painting pixels.
const PIPES = [
  [1217, 201],
  [1363, 203],
  [1498, 214],
];
const VEL = [176, 112];
const DYE = [512, 320];
const turn = ([w, h], tall) => (tall ? [h, w] : [w, h]);
const PRESSURE_STEPS = 12;
const FRAME_MS = 1000 / 31;
const EMBERS = 72;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const bump = (x, at, width) => Math.exp(-(((x - at) / width) ** 2));

/* ------------------------------- shaders ------------------------------- */

const QUAD = `#version 300 es
out vec2 uv;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  uv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const HEAD = `#version 300 es
precision highp float;
precision highp sampler2D;
in vec2 uv;
out vec4 o;
uniform float aspect, dt, time;
`;

// Velocity is in hero heights per second on both axes.
const FORCES = `${HEAD}
uniform sampler2D vel, dye;
uniform vec2 texel, pointer, pointerVel;
uniform vec3 pipes[3];
uniform float jet, pipeSize;
float curl(vec2 p) {
  float l = texture(vel, p - vec2(texel.x, 0.0)).y, r = texture(vel, p + vec2(texel.x, 0.0)).y;
  float b = texture(vel, p - vec2(0.0, texel.y)).x, t = texture(vel, p + vec2(0.0, texel.y)).x;
  return (r - l) - (t - b);
}
void main() {
  vec2 v = texture(vel, uv - texture(vel, uv).xy * dt / vec2(aspect, 1.0)).xy;
  vec2 d = texture(dye, uv).xy;
  float body = min(d.x, 1.0);

  float l = abs(curl(uv - vec2(texel.x, 0.0))), r = abs(curl(uv + vec2(texel.x, 0.0)));
  float b = abs(curl(uv - vec2(0.0, texel.y))), t = abs(curl(uv + vec2(0.0, texel.y)));
  vec2 g = vec2(t - b, l - r);
  v += g / (length(g) + 1e-4) * curl(uv) * 5.5 * dt;

  // Hot smoke climbs. Once it cools, a slow draught carries it back across the page.
  v.y += (d.y * 0.56 + body * 0.04) * dt;
  float sway = sin(time * 0.23 + uv.y * 5.0) * 0.5 + sin(time * 0.11 - uv.x * 4.0) * 0.5;
  vec2 draught = vec2(-0.15 - 0.05 * sway, 0.012 + 0.035 * sway);
  v += (draught - v) * body * (1.0 - min(d.y * 1.6, 0.9)) * 0.9 * dt;

  for (int i = 0; i < 3; i++) {
    vec2 q = (uv - pipes[i].xy) * vec2(aspect, 1.0);
    v = mix(v, vec2(0.3, 0.95) * jet * (0.55 + pipes[i].z), exp(-dot(q, q) / (pipeSize * pipeSize)) * 0.6);
  }
  vec2 m = (uv - pointer) * vec2(aspect, 1.0);
  v += pointerVel * exp(-dot(m, m) / 0.0045);

  v *= exp(-0.35 * dt);
  vec2 edge = smoothstep(vec2(0.0), vec2(0.03), uv) * smoothstep(vec2(0.0), vec2(0.03), 1.0 - uv);
  v.y *= mix(1.0, edge.y, step(uv.y, 0.5));
  o = vec4(clamp(v, -2.5, 2.5), 0.0, 1.0);
}`;

const DIVERGENCE = `${HEAD}
uniform sampler2D vel;
uniform vec2 texel;
void main() {
  float l = texture(vel, uv - vec2(texel.x, 0.0)).x, r = texture(vel, uv + vec2(texel.x, 0.0)).x;
  float b = texture(vel, uv - vec2(0.0, texel.y)).y, t = texture(vel, uv + vec2(0.0, texel.y)).y;
  o = vec4((r - l) / (2.0 * texel.x * aspect) + (t - b) / (2.0 * texel.y), 0.0, 0.0, 1.0);
}`;

const PRESSURE = `${HEAD}
uniform sampler2D prs, div;
uniform vec2 texel;
void main() {
  vec2 k = 1.0 / vec2(texel.x * aspect * texel.x * aspect, texel.y * texel.y);
  float x = texture(prs, uv - vec2(texel.x, 0.0)).x + texture(prs, uv + vec2(texel.x, 0.0)).x;
  float y = texture(prs, uv - vec2(0.0, texel.y)).x + texture(prs, uv + vec2(0.0, texel.y)).x;
  o = vec4((x * k.x + y * k.y - texture(div, uv).x) / (2.0 * (k.x + k.y)), 0.0, 0.0, 1.0);
}`;

const PROJECT = `${HEAD}
uniform sampler2D vel, prs;
uniform vec2 texel;
void main() {
  float l = texture(prs, uv - vec2(texel.x, 0.0)).x, r = texture(prs, uv + vec2(texel.x, 0.0)).x;
  float b = texture(prs, uv - vec2(0.0, texel.y)).x, t = texture(prs, uv + vec2(0.0, texel.y)).x;
  vec2 g = vec2((r - l) / (2.0 * texel.x * aspect), (t - b) / (2.0 * texel.y));
  o = vec4(texture(vel, uv).xy - g, 0.0, 1.0);
}`;

// x is how much smoke there is, y is how hot it still is.
const SMOKE = `${HEAD}
uniform sampler2D vel, dye;
uniform vec3 pipes[3];
uniform float heat, pipeSize;
void main() {
  vec2 from = uv - texture(vel, uv).xy * dt / vec2(aspect, 1.0);
  vec2 d = texture(dye, from).xy;
  d *= step(0.0, from.x) * step(from.x, 1.0) * step(0.0, from.y) * step(from.y, 1.0);
  d *= exp(-vec2(0.085, 0.8) * dt);
  for (int i = 0; i < 3; i++) {
    vec2 q = (uv - pipes[i].xy) * vec2(aspect, 1.0);
    float puff = pipes[i].z * exp(-dot(q, q) / (pipeSize * pipeSize));
    d += vec2(7.5, 7.5 * heat) * puff * dt;
  }
  o = vec4(min(d, vec2(2.4)), 0.0, 1.0);
}`;

// The sheet is lit from the heart: each point looks back through the smoke toward it, so thick
// parts shade what's behind them. Fine noise rides along with the flow to fray the edges.
const DRAW = `${HEAD}
uniform sampler2D dye, vel;
uniform vec2 core;
uniform float glow;
uniform vec4 quiet;
float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float billow(vec2 p) {
  float n = noise(p * 7.0) * 0.5;
  n += noise(p * 15.0 + 4.7) * 0.28;
  n += noise(p * 33.0 + 9.1) * 0.15;
  return n + noise(p * 70.0 + 2.3) * 0.07;
}
void main() {
  vec2 q = uv * vec2(aspect, 1.0);
  vec2 flow = texture(vel, uv).xy;
  float a0 = fract(time * 0.45), a1 = fract(time * 0.45 + 0.5);
  float n = mix(billow(q - flow * a0 * 2.2), billow(q - flow * a1 * 2.2 + 31.7), abs(a0 * 2.0 - 1.0));
  vec2 p = uv + (n - 0.5) * vec2(0.022, -0.016) / vec2(aspect, 1.0);
  vec2 d = texture(dye, p).xy;
  float thick = max(d.x * (0.25 + 1.5 * n) - 0.16 * (1.0 - n), 0.0);

  vec2 toCore = (core - uv) * vec2(aspect, 1.0);
  float away = length(toCore);
  vec2 stride = toCore / (away + 1e-4) * 0.026 / vec2(aspect, 1.0);
  float shade = 0.0;
  for (int i = 1; i <= 5; i++) shade += texture(dye, p + stride * float(i) * (0.8 + 0.5 * n)).x;
  float lit = exp(-shade * 0.42) * (0.35 + 0.65 * exp(-away * away * 1.5));

  float a = 1.0 - exp(-thick * 1.5);
  float h = clamp(d.y * (0.5 + n), 0.0, 1.0);
  vec3 c = vec3(0.155, 0.040, 0.046) + vec3(0.92, 0.17, 0.12) * lit * (0.8 + 0.35 * glow);
  c += vec3(0.10, 0.030, 0.030) * (n - 0.4);
  c = mix(c, vec3(1.0, 0.27, 0.10), h * h * (0.4 + 0.35 * glow));
  float grain = (hash(gl_FragCoord.xy + floor(fract(time) * 61.0)) - 0.5) / 128.0;
  // The smoke is dimmer behind the words.
  float dim = mix(0.5, 1.0, smoothstep(quiet.z, quiet.w, dot(uv, quiet.xy)));
  c = clamp(c * a + grain * a, 0.0, 1.0);
  // Colour may never exceed alpha, or WebKit overflows on bright pixels underneath.
  o = vec4(c, max(a * 0.82, max(c.r, max(c.g, c.b)))) * dim;
}`;

const EMBER_V = `#version 300 es
in vec4 ember;
out float life;
uniform float scale;
void main() {
  life = ember.w;
  gl_Position = vec4(ember.xy * 2.0 - 1.0, 0.0, 1.0);
  gl_PointSize = ember.z * scale;
}`;
const EMBER_F = `#version 300 es
precision highp float;
in float life;
out vec4 o;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  float a = (exp(-r * r * 14.0) + 0.28 * exp(-r * r * 3.0)) * smoothstep(1.0, 0.7, r) * life;
  vec3 c = min(mix(vec3(0.9, 0.10, 0.04), vec3(1.0, 0.62, 0.30), life) * a, 1.0);
  o = vec4(c, c.r);
}`;

/* ------------------------------ simulation ----------------------------- */

function createSmoke(canvas, tall) {
  const velSize = turn(VEL, tall);
  const dyeSize = turn(DYE, tall);
  const gl = canvas.getContext('webgl2', {
    alpha: true,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: 'low-power',
  });
  if (!gl) return null;
  if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) return null;

  const program = (vs, fs) => {
    const p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      const logs = gl.getAttachedShaders(p).map((s) => gl.getShaderInfoLog(s)).join(' ');
      if (gl.isContextLost()) return null;
      throw new Error(`smoke shader: ${gl.getProgramInfoLog(p)} ${logs}`);
    }
    const at = {};
    const count = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < count; i++) {
      const name = gl.getActiveUniform(p, i).name.replace('[0]', '');
      at[name] = gl.getUniformLocation(p, name);
    }
    return { p, at };
  };

  const target = ([w, h]) => {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16F, w, h, 0, gl.RG, gl.HALF_FLOAT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    return { tex, fbo, w, h, ok };
  };

  const progs = {
    forces: program(QUAD, FORCES),
    divergence: program(QUAD, DIVERGENCE),
    pressure: program(QUAD, PRESSURE),
    project: program(QUAD, PROJECT),
    smoke: program(QUAD, SMOKE),
    draw: program(QUAD, DRAW),
    ember: program(EMBER_V, EMBER_F),
  };
  if (Object.values(progs).some((p) => !p)) return null;

  let vel = [target(velSize), target(velSize)];
  let prs = [target(velSize), target(velSize)];
  let dye = [target(dyeSize), target(dyeSize)];
  const div = target(velSize);
  if (!vel[0].ok) return null;

  const empty = gl.createVertexArray();
  const emberArray = gl.createVertexArray();
  const emberBuffer = gl.createBuffer();
  const emberData = new Float32Array(EMBERS * 4);
  gl.bindVertexArray(emberArray);
  gl.bindBuffer(gl.ARRAY_BUFFER, emberBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, emberData.byteLength, gl.DYNAMIC_DRAW);
  const slot = gl.getAttribLocation(progs.ember.p, 'ember');
  gl.enableVertexAttribArray(slot);
  gl.vertexAttribPointer(slot, 4, gl.FLOAT, false, 0, 0);

  let f = null;
  const pass = (prog, out, textures, extra) => {
    gl.useProgram(prog.p);
    gl.bindFramebuffer(gl.FRAMEBUFFER, out ? out.fbo : null);
    gl.viewport(0, 0, out ? out.w : canvas.width, out ? out.h : canvas.height);
    let unit = 0;
    for (const name in textures) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, textures[name].tex);
      gl.uniform1i(prog.at[name], unit++);
    }
    const { at } = prog;
    if (at.aspect) gl.uniform1f(at.aspect, f.aspect);
    if (at.dt) gl.uniform1f(at.dt, f.dt);
    if (at.time) gl.uniform1f(at.time, f.time);
    if (at.pipes) gl.uniform3fv(at.pipes, f.pipes);
    if (at.pipeSize) gl.uniform1f(at.pipeSize, f.pipeSize);
    extra?.(at);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
  const texel = (size) => (at) => gl.uniform2f(at.texel, 1 / size[0], 1 / size[1]);

  return {
    gl,
    step(next) {
      f = next;
      gl.disable(gl.BLEND);
      gl.bindVertexArray(empty);
      pass(progs.forces, vel[1], { vel: vel[0], dye: dye[0] }, (at) => {
        texel(velSize)(at);
        gl.uniform2f(at.pointer, f.pointer[0], f.pointer[1]);
        gl.uniform2f(at.pointerVel, f.pointer[2], f.pointer[3]);
        gl.uniform1f(at.jet, f.jet);
      });
      vel.reverse();
      pass(progs.divergence, div, { vel: vel[0] }, texel(velSize));
      for (let i = 0; i < PRESSURE_STEPS; i++) {
        pass(progs.pressure, prs[1], { prs: prs[0], div }, texel(velSize));
        prs.reverse();
      }
      pass(progs.project, vel[1], { vel: vel[0], prs: prs[0] }, texel(velSize));
      vel.reverse();
      pass(progs.smoke, dye[1], { vel: vel[0], dye: dye[0] }, (at) => gl.uniform1f(at.heat, f.heat));
      dye.reverse();
    },
    draw(embers) {
      pass(progs.draw, null, { dye: dye[0], vel: vel[0] }, (at) => {
        gl.uniform2f(at.core, f.core[0], f.core[1]);
        gl.uniform1f(at.glow, f.glow);
        gl.uniform4fv(at.quiet, f.quiet);
      });
      let n = 0;
      for (const e of embers) {
        if (e.life <= 0) continue;
        const near = e.x * f.quiet[0] + e.y * f.quiet[1] < f.quiet[3] ? 0.45 : 1; // dimmer behind the words
        const flicker = 0.7 + 0.3 * Math.sin(e.seed + f.time * 9);
        emberData.set([e.x, e.y, e.size, Math.min(1, e.life * 1.6) * flicker * near], n * 4);
        n++;
      }
      if (!n) return;
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.useProgram(progs.ember.p);
      gl.uniform1f(progs.ember.at.scale, canvas.height / f.height);
      gl.bindVertexArray(emberArray);
      gl.bindBuffer(gl.ARRAY_BUFFER, emberBuffer);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, emberData, 0, n * 4);
      gl.drawArrays(gl.POINTS, 0, n);
    },
  };
}

/* --------------------------------- heart -------------------------------- */

const scene = document.querySelector('.heart-scene');
const still = matchMedia('(prefers-reduced-motion: reduce)');
// The same width where artery-home.css puts the words above the heart.
const stacked = matchMedia('(max-width: 900px)');
if (scene) startHeart(scene, scene.closest('.hero'));

function startHeart(scene, hero) {
  const heart = scene.querySelector('.heart');
  const hot = scene.querySelector('.heart-hot');
  const dpad = scene.querySelector('.heart-dpad');
  const toggle = hero.querySelector('.heart-toggle');

  const size = { w: 0, h: 0 };
  const art = { x: 0, y: 0, w: 0, h: 0 };
  const pointer = { x: 0, y: 0, vx: 0, vy: 0, at: 0 };
  const embers = Array.from({ length: EMBERS }, () => ({ life: 0 }));
  const pipes = new Float32Array(9);
  let smoke = null;
  let canvas = null;
  let tall = false;
  let smokeWorks = true;
  let onScreen = true;
  let paused = false;
  let looping = false;
  let last = 0;
  let clock = 0;
  let beatAt = 0;
  let pace = 0;
  let eager = false;
  let effort = 0;
  let surge = 0;
  let owed = 0;
  let slow = 0;

  function dropSmoke() {
    smoke?.gl.getExtension('WEBGL_lose_context')?.loseContext();
    smoke = null;
    canvas?.remove();
    canvas = null;
  }

  function makeSmoke() {
    dropSmoke();
    if (!smokeWorks) return;
    tall = size.h > size.w;
    const fresh = document.createElement('canvas');
    fresh.className = 'heart-smoke';
    try {
      smoke = createSmoke(fresh, tall);
    } catch (err) {
      console.warn('The smoke is off.', err);
    }
    if (!smoke) {
      smokeWorks = false;
      return;
    }
    canvas = fresh;
    canvas.addEventListener('webglcontextlost', () => {
      if (canvas !== fresh) return;
      smoke = null;
      dropSmoke();
      smokeWorks = false;
    });
    scene.append(canvas);
    fit();
  }

  function fit() {
    if (!canvas) return;
    const scale = Math.min(0.75, 900 / Math.max(size.w, size.h));
    canvas.width = Math.round(size.w * scale);
    canvas.height = Math.round(size.h * scale);
  }

  new ResizeObserver(() => {
    size.w = scene.clientWidth;
    size.h = scene.clientHeight;
    Object.assign(art, { x: heart.offsetLeft, y: heart.offsetTop, w: heart.offsetWidth, h: heart.offsetHeight });
    if (smoke && size.h > size.w !== tall) makeSmoke();
    fit();
    wake();
  }).observe(scene);

  const awake = () => Boolean(size.h) && onScreen && !paused && !document.hidden && !still.matches;

  function wake() {
    if (looping || !awake()) return;
    looping = true;
    last = 0;
    requestAnimationFrame(tick);
  }

  function spawnEmber(x, y, kick) {
    const e = embers.find((one) => one.life <= 0);
    if (!e) return;
    Object.assign(e, {
      x,
      y,
      vx: 0.05 + Math.random() * 0.13 * kick,
      vy: 0.12 + Math.random() * 0.24 * kick,
      life: 0.7 + Math.random() * 0.5,
      size: 5 + Math.random() * 8,
      seed: Math.random() * 40,
    });
  }

  function tick(now) {
    const on = awake();
    // Pausing slows the heart to a stop instead of cutting it dead.
    if (!size.h || document.hidden || (!on && pace < 0.02)) {
      looping = false;
      pace = 0;
      if (still.matches) rest();
      return;
    }
    requestAnimationFrame(tick);
    if (last && now - last < FRAME_MS - 3) return;
    const gap = last ? Math.min((now - last) / 1000, 0.25) : 1 / 30;
    const real = Math.min(gap, 0.05);
    last = now;
    pace += ((on ? 1 : 0) - pace) * (1 - Math.exp(-gap * (on ? 5 : 3.5)));
    const dt = real * pace;
    clock += dt;

    // A machine that can't keep up keeps the beating heart and drops the smoke.
    slow = gap > 0.12 ? slow + 1 : Math.max(0, slow - 2);
    if (smoke && slow > 40) {
      dropSmoke();
      smokeWorks = false;
    }

    effort += ((eager ? 1 : 0.3) - effort) * (1 - Math.exp(-dt * 2.2));
    surge *= Math.exp(-dt * 1.5);
    const bpm = 42 + effort * 50 + surge * 46;
    beatAt = (beatAt + (dt * bpm) / 60) % 1;
    const beat = bump(beatAt, 0.1, 0.055) + 0.6 * bump(beatAt, 0.3, 0.06);

    heart.style.transform = `scale(${(1 + beat * (0.017 + 0.01 * effort + 0.016 * surge)).toFixed(4)})`;
    hot.style.opacity = clamp(0.05 + effort * 0.12 + beat * (0.34 + effort * 0.32) + surge * 0.5, 0, 1).toFixed(3);
    dpad.style.opacity = clamp(0.12 + 0.3 * beat + 0.4 * surge, 0, 1).toFixed(3);
    if (!smoke) return;

    const place = (x, y) => [(art.x + (x / ART.w) * art.w) / size.w, 1 - (art.y + (y / ART.h) * art.h) / size.h];
    PIPES.forEach(([x, y], i) => {
      // The pipes fire one after another, like cylinders.
      const phase = (beatAt - 0.1 - i * 0.11 + 1) % 1;
      const puff = bump(phase, 0.06, 0.09);
      pipes.set([...place(x, y), 0.16 + puff * (0.5 + effort * 0.75) + effort * 0.22 + surge * 1.9], i * 3);
    });

    pointer.vx *= Math.exp(-real * 9);
    pointer.vy *= Math.exp(-real * 9);
    smoke.step({
      aspect: size.w / size.h,
      height: size.h,
      dt,
      time: clock,
      pipes,
      pipeSize: (art.h / size.h) * 0.046,
      jet: 0.2 + effort * 0.13 + surge * 0.5,
      heat: clamp(0.34 + effort * 0.34 + surge * 0.6, 0, 1),
      pointer: [pointer.x, pointer.y, pointer.vx * dt * 6, pointer.vy * dt * 6],
      quiet: stacked.matches ? [0, -1, -0.62, -0.4] : [1, 0, 0.44, 0.64],
      core: place(1235, 560),
      glow: clamp(0.25 + beat * 0.5 + effort * 0.3 + surge * 0.5, 0, 1.4),
    });

    owed += dt * (effort * 5 + surge * 46);
    while (owed >= 1) {
      owed -= 1;
      const i = Math.floor(Math.random() * 3);
      spawnEmber(pipes[i * 3], pipes[i * 3 + 1], 0.7 + surge);
    }
    for (const e of embers) {
      if (e.life <= 0) continue;
      e.life -= dt * 0.42;
      e.vx += (-0.07 - e.vx) * dt * 0.8 + Math.sin(e.seed + clock * 3.1) * dt * 0.16;
      e.vy += (0.1 - e.vy) * dt * 0.7 + Math.cos(e.seed * 1.7 + clock * 2.3) * dt * 0.1;
      e.x += (e.vx * dt * size.h) / size.w;
      e.y += e.vy * dt;
    }
    smoke.draw(embers);
  }

  function rest() {
    heart.style.transform = '';
    hot.style.opacity = '';
    dpad.style.opacity = '';
    dropSmoke();
  }

  const roar = () => {
    surge = 1;
    wake();
  };
  const passive = { passive: true };
  hero.addEventListener('pointerdown', (e) => {
    if (!e.target.closest('a, button')) roar();
  }, passive);
  document.querySelector('[data-trigger]')?.addEventListener('click', roar);
  const main = hero.querySelector('.btn-primary');
  for (const type of ['pointerenter', 'focus']) main?.addEventListener(type, () => { eager = true; }, passive);
  for (const type of ['pointerleave', 'blur']) main?.addEventListener(type, () => { eager = false; }, passive);

  hero.addEventListener('pointermove', (e) => {
    if (!size.h) return;
    const box = scene.getBoundingClientRect();
    const x = (e.clientX - box.left) / box.width;
    const y = 1 - (e.clientY - box.top) / box.height;
    const gap = (e.timeStamp - pointer.at) / 1000;
    if (gap > 0.004 && gap < 0.12) {
      pointer.vx = clamp(((x - pointer.x) * size.w) / size.h / gap, -2.2, 2.2);
      pointer.vy = clamp((y - pointer.y) / gap, -2.2, 2.2);
    }
    if (gap > 0.004) Object.assign(pointer, { x, y, at: e.timeStamp });
  }, passive);

  toggle?.addEventListener('click', () => {
    paused = !paused;
    toggle.setAttribute('aria-pressed', String(paused));
    wake();
  });

  new IntersectionObserver(([entry]) => {
    onScreen = entry.isIntersecting;
    wake();
  }).observe(scene);
  document.addEventListener('visibilitychange', wake);

  // The painting and the words come first. The shaders compile once the page has settled.
  const begin = () => {
    if (still.matches) return;
    if (toggle) toggle.hidden = false;
    if (!smoke) makeSmoke();
    surge = 0.8;
    wake();
  };
  const settle = () => ('requestIdleCallback' in window ? requestIdleCallback(begin, { timeout: 1500 }) : setTimeout(begin, 200));
  still.addEventListener('change', () => {
    if (toggle) toggle.hidden = still.matches;
    if (!still.matches) begin();
    else if (!looping) rest();
  });
  if (document.readyState === 'complete') settle();
  else window.addEventListener('load', settle, { once: true });
}
