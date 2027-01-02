// Light for 2D games: lamps, shadows behind walls, bloom, water and screen effects.
//
//   const light = stage.light = new ArteryLight2D(stage.gl, { ambient: [0.2, 0.22, 0.35] });
//   const torch = light.lamp({ x: 300, y: 200, radius: 220, color: [1, 0.6, 0.25], flicker: 0.4 });
//   light.setWalls(tiles.outlines());     // what blocks it
//   light.step(dt);                       // once a frame, then draw the stage as usual
//
// A game that paints its own canvas calls light.show(canvas, view) instead.
// Positions are world pixels with y pointing down, the same as the stage.
// For a floor seen at an angle, like an isometric map, set `tilt`. Lamps and shadows then lie flat on it,
// and artery-iso2d.js turns tiles into places.
import { BLUR, BRIGHT, COMPOSE, GLOW_FRAG, GLOW_VERT, SCREEN, SHADE_FRAG, SHADE_VERT } from './artery-light2d-shaders.js?v=b5b7ea07f8';

const RAYS = 1024; // how many directions each lamp looks in
const LAMP_FLOATS = 12;
const WALL_FLOATS = 5;
const SPARKS = 12;
const WIPES = { fade: 1, iris: 2, pixels: 3 };

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const mix = (a, b, t) => a + (b - a) * t;

/** How bright a flame is right now, 1 on average. The same lamp always flickers the same way. */
export function flickerAt(time, amount, seed = 0) {
  if (!amount) return 1;
  const s = seed * 12.9898;
  const wave = Math.sin(time * 9.1 + s) * 0.5 + Math.sin(time * 23.7 + s * 1.7) * 0.3 + Math.sin(time * 4.3 + s * 0.6) * 0.4;
  return Math.max(0, 1 + wave * amount * 0.5);
}

/** How much of a lamp's beam falls on a spot, 0 to 1. A lamp with no beam lights every side. Same shape as the picture. */
export function beamAt(lamp, x, y, tilt = 1) {
  const spread = lamp.spread ?? Math.PI;
  if (spread >= Math.PI) return 1;
  const dx = x - lamp.x, dy = (y - lamp.y) / tilt, far = Math.hypot(dx, dy), low = Math.cos(spread), angle = lamp.angle || 0;
  const facing = (dx * Math.cos(angle) + dy * Math.sin(angle)) / Math.max(far, 0.001);
  const t = clamp((facing - low) / (mix(low, 1, 0.4) - low), 0, 1), close = clamp(1 - far / 10, 0, 1);
  return Math.max(t * t * (3 - 2 * t), close * close * (3 - 2 * close) * 0.6);
}

/**
 * The shadow a standing figure throws on the ground, for games seen from above. `x, y` are its
 * feet. Hand the result to `stage.castShadow`, or lean your own drawing with it: the top of the
 * figure lands `skew` heights to the side and `squash` heights up (down when it's negative).
 */
export function castFrom(lamp, x, y, { strength = 0.5, longest = 1.3, tilt = 0.55, out = {} } = {}) {
  const dx = x - lamp.x, dy = (y - lamp.y) / tilt;
  const far = Math.hypot(dx, dy) || 0.001;
  const near = clamp(1 - far / lamp.radius, 0, 1);
  // Close to the lamp the light comes from above, so the shadow is short
  const long = Math.min(longest, far / (lamp.z || 90));
  out.skew = (dx / far) * long;
  out.squash = (-dy / far) * long * tilt;
  // Straight to the side it would have no height at all
  if (Math.abs(out.squash) < 0.09) out.squash = out.squash < 0 ? -0.09 : 0.09;
  out.alpha = lamp.on === false ? 0 : strength * Math.min(1, near * 2.2) * Math.min(1, lamp.power ?? 1);
  return out;
}

// Hour, ambient light, warmth on top
const SKY = [
  [0, 0.16, 0.19, 0.38], [5, 0.2, 0.22, 0.42], [6.5, 0.72, 0.52, 0.5], [8, 0.95, 0.9, 0.82], [12, 1, 1, 1],
  [16.5, 1, 0.94, 0.82], [18.5, 0.86, 0.52, 0.4], [20, 0.36, 0.3, 0.5], [22, 0.18, 0.2, 0.4], [24, 0.16, 0.19, 0.38],
];

/** The light outside at an hour from 0 to 24, ready for `light.ambient`. */
export function skyAt(hour, out = [0, 0, 0]) {
  const h = ((hour % 24) + 24) % 24;
  let i = 1;
  while (SKY[i][0] < h) i++;
  const a = SKY[i - 1], b = SKY[i], t = (h - a[0]) / (b[0] - a[0] || 1);
  for (let c = 0; c < 3; c++) out[c] = mix(a[c + 1], b[c + 1], t);
  return out;
}

/**
 * Write the walls near a lamp into `out` as seen from it, and return how many. Everything is
 * divided by the radius, so 1 is as far as the lamp reaches. `tilt` lays a slanted floor flat first.
 */
export function wallsNear(lamp, walls, row, out, at, tilt = 1) {
  const { x, y, radius: r } = lamp;
  const room = Math.floor(out.length / WALL_FLOATS);
  let n = at;
  for (let i = 0; i + 3 < walls.length && n < room; i += 4) {
    const ax = walls[i] - x, ay = (walls[i + 1] - y) / tilt, bx = walls[i + 2] - x, by = (walls[i + 3] - y) / tilt;
    if ((ax > r && bx > r) || (ax < -r && bx < -r) || (ay > r && by > r) || (ay < -r && by < -r)) continue;
    const ex = bx - ax, ey = by - ay, len = ex * ex + ey * ey;
    if (!len) continue;
    const t = clamp(-(ax * ex + ay * ey) / len, 0, 1);
    if ((ax + ex * t) ** 2 + (ay + ey * t) ** 2 > r * r) continue;
    const o = n++ * WALL_FLOATS;
    out[o] = ax / r;
    out[o + 1] = ay / r;
    out[o + 2] = bx / r;
    out[o + 3] = by / r;
    out[o + 4] = row;
  }
  return n;
}

export class ArteryLight2D {
  /**
   * Pass the stage's `gl`. `pixel: true` draws the whole scene at one texel per world pixel and
   * scales it up sharp, so light, shadows and turned sprites all sit on the same grid as the art.
   */
  constructor(gl, opts = {}) {
    this.gl = gl;
    this.pixel = Boolean(opts.pixel);
    this.ambient = opts.ambient || [0.22, 0.24, 0.36];
    this.haze = opts.haze ?? 0.05; // how much the air itself lights up
    this.relief = opts.relief ?? 0.6; // how much painted shading answers to a lamp
    this.soft = opts.soft ?? 5; // size of a flame in world pixels. Bigger means softer shadows
    this.seep = opts.seep ?? 7; // how far light gets into a wall, so its face shows
    this.tilt = opts.tilt ?? 1; // how tall a circle on the floor looks next to its width. 0.5 for an isometric map
    this.tall = opts.tall ?? 64; // the tallest thing standing on a tilted floor, in world pixels, up to 127
    this.bands = opts.bands ?? 0; // steps of brightness, for a dithered pixel look. 0 is smooth
    this.bloom = opts.bloom ?? 0.5;
    this.bloomFrom = opts.bloomFrom ?? 0.75;
    this.aura = opts.aura ?? 0.35; // how much of what glows by itself spills over its edges
    this.vignette = opts.vignette ?? 0.25;
    this.saturation = opts.saturation ?? 1;
    this.contrast = opts.contrast ?? 1;
    this.tint = opts.tint || [1, 1, 1];
    // Nothing flashes, flickers or shakes the picture for players who asked for less motion
    this.calm = opts.calm ?? Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    this.maxLamps = opts.lamps ?? 32;
    this.maxShadows = opts.shadows ?? 16;
    this.lamps = [];
    this.solids = []; // { x, y, w, h, on } that move, like doors and crates
    this.water = null; // { y, h, tint, ripple, reflect, pools }. With `pools` only images drawn with `wet: 1` are water
    this.time = 0;
    this.lit = 0; // lamps drawn last frame

    this._walls = new Float32Array(0);
    this._lampData = new Float32Array(this.maxLamps * LAMP_FLOATS);
    this._wallData = new Float32Array((opts.walls ?? 4096) * WALL_FLOATS);
    this._box = new Float32Array(16);
    this._picked = new Array(this.maxLamps).fill(null);
    this._own = { scene: null, info: null, over: null, step: 1 };
    this._sparks = Array.from({ length: SPARKS }, () => ({ x: 0, y: 0, radius: 0, color: [1, 1, 1], base: 0, power: 0, left: 0, span: 1, shadows: false, z: 36, on: false }));
    this._spark = 0;
    this._flash = [1, 1, 1, 0];
    this._flashFade = 1;
    this._shock = { x: 0, y: 0, t: 1, size: 0, power: 0 };
    this._wipe = { kind: 0, t: 0, x: 0.5, y: 0.5, color: [0, 0, 0] };
    this._water = [0, 0, 0, 0];
    this._size = { w: 0, h: 0, viewW: 0, viewH: 0, step: 1 };
    this._seed = 0;
    this._setup();
  }

  // --- What the game calls ---

  /** Add a lamp and keep it. Change its fields any time, and set `on: false` to switch it off. */
  lamp(o) {
    const l = {
      x: 0, y: 0, radius: 160, color: [1, 0.85, 0.6], power: 1, z: 36, shadows: true, flicker: 0,
      angle: 0, spread: Math.PI, on: true, seed: this._seed++, ...o,
    };
    this.lamps.push(l);
    return l;
  }

  remove(lamp) {
    const i = this.lamps.indexOf(lamp);
    if (i >= 0) this.lamps.splice(i, 1);
  }

  /** A short burst of light: a muzzle flash, a hit, an explosion. */
  burst(x, y, { radius = 120, color = [1, 0.8, 0.5], power = 1.4, seconds = 0.16, shadows = false } = {}) {
    const s = this._sparks[this._spark];
    this._spark = (this._spark + 1) % SPARKS;
    s.x = x;
    s.y = y;
    s.radius = radius;
    s.color = color;
    s.base = power * (this.calm ? 0.4 : 1);
    s.power = s.base;
    s.left = s.span = seconds;
    s.shadows = shadows;
    s.on = true;
  }

  /** The edges that stop light, as `[x0, y0, x1, y1, ...]`. Call it again when the level changes. */
  setWalls(segments) {
    this._walls = segments instanceof Float32Array ? segments : Float32Array.from(segments);
  }

  /** One colour over the whole screen, fading out. */
  flash(color = [1, 1, 1], power = 0.6, seconds = 0.18) {
    this._flash[0] = color[0];
    this._flash[1] = color[1];
    this._flash[2] = color[2];
    this._flash[3] = this.calm ? Math.min(power, 0.12) : power;
    this._flashFade = this._flash[3] / seconds;
  }

  /** A ring that bends the picture as it spreads. */
  shock(x, y, { size = 140, power = 7 } = {}) {
    if (!this.calm) Object.assign(this._shock, { x, y, t: 0, size, power });
  }

  /**
   * Cover the screen. `t` runs from 0, all visible, to 1, all covered. `kind` is `fade`, `iris`
   * (closing on `x, y`, given as parts of the screen) or `pixels`.
   */
  wipe(kind, t, { x = 0.5, y = 0.5, color = null } = {}) {
    const w = this._wipe;
    w.kind = this.calm && t > 0 ? 1 : WIPES[kind] || 0;
    w.t = clamp(t, 0, 1);
    w.x = x;
    w.y = y;
    if (color) w.color = color;
  }

  step(dt) {
    this.time += dt;
    this._flash[3] = Math.max(0, this._flash[3] - this._flashFade * dt);
    this._shock.t = Math.min(1, this._shock.t + dt * 2.2);
    for (const s of this._sparks) {
      if (!s.on) continue;
      s.left -= dt;
      s.power = s.base * Math.max(0, s.left / s.span) ** 1.5;
      s.on = s.left > 0;
    }
  }

  /** How bright a spot is, 0 to about 1. Good for enemies who see less in the dark. Follows a beam, ignores walls. */
  brightnessAt(x, y) {
    let sum = (this.ambient[0] + this.ambient[1] + this.ambient[2]) / 3;
    for (const l of this.lamps) {
      if (!l.on) continue;
      const q = Math.hypot(x - l.x, (y - l.y) / this.tilt) / l.radius;
      if (q < 1) sum += (1 - q * q) ** 2 * l.power * beamAt(l, x, y, this.tilt);
    }
    return Math.min(1, sum);
  }

  /** The lamp that matters most to something at `x, y`, or null when none reaches it. */
  strongestAt(x, y) {
    let best = null, most = 0;
    for (const l of this.lamps) {
      if (!l.on) continue;
      const q = Math.hypot(x - l.x, (y - l.y) / this.tilt) / l.radius;
      const much = q < 1 ? (1 - q) * l.power * beamAt(l, x, y, this.tilt) : 0;
      if (much > most) {
        most = much;
        best = l;
      }
    }
    return best;
  }

  /**
   * Light a canvas the game painted itself. `view` is the part of the world it shows, and `over`
   * is an optional second canvas for text and markers, which stay as bright as you drew them.
   * `guide` is an optional third, from ArteryGuide2D, saying which pixels stand up and which glow.
   */
  show(frame, view, over = null, guide = null) {
    const gl = this.gl;
    if (gl.isContextLost()) return;
    this.open(view.w, view.h, gl.drawingBufferWidth, gl.drawingBufferHeight, frame);
    this._upload(this._frame, frame);
    if (over) this._upload(this._over, over);
    const own = this._own;
    own.scene = this._frame;
    if (guide) this._upload(this._marks, guide.canvas || guide);
    own.info = guide ? this._marks : this._plain;
    // A guide counts height in its own pixels, which aren't the world's when the view is zoomed
    own.step = guide ? view.h / (guide.canvas || guide).height : 1;
    own.over = over;
    this.close(view.x, view.y, own);
  }

  // --- What the stage calls ---

  open(viewW, viewH, canvasW, canvasH, own = null) {
    const s = this._size;
    s.viewW = viewW;
    s.viewH = viewH;
    s.canvasW = canvasW;
    s.canvasH = canvasH;
    const w = Math.max(1, own ? own.width : this.pixel ? Math.ceil(viewW) : canvasW);
    const h = Math.max(1, own ? own.height : this.pixel ? Math.ceil(viewH) : canvasH);
    if (w !== s.w || h !== s.h || own !== s.own) {
      s.w = w;
      s.h = h;
      s.own = own;
      this._resize();
    }
    if (own) return;
    // A whole number of world pixels in the texture, with the edge trimmed when it's shown
    s.trimW = this.pixel ? viewW / w : 1;
    s.trimH = this.pixel ? viewH / h : 1;
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this._scene.fbo);
    gl.viewport(0, 0, w, h);
  }

  /** Width and height to draw with, which is a little more than the screen on a pixel grid. */
  get drawW() {
    return this.pixel ? Math.ceil(this._size.viewW) : this._size.viewW;
  }

  get drawH() {
    return this.pixel ? Math.ceil(this._size.viewH) : this._size.viewH;
  }

  close(camX, camY, from = null) {
    const gl = this.gl, s = this._size;
    const x = this.pixel && !from ? Math.round(camX) : camX, y = this.pixel && !from ? Math.round(camY) : camY;
    const viewW = from ? s.viewW : this.drawW, viewH = from ? s.viewH : this.drawH;
    const scene = from ? from.scene : this._scene.color, info = from ? from.info : this._scene.info;
    if (from) s.trimW = s.trimH = 1;
    s.step = from ? from.step : 1;
    const count = this._gather(x, y, viewW, viewH);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    this._drawShadows();
    this._drawLamps(count, viewW, viewH, scene, info, from);

    const half = this._halo, bright = this._bright, blur = this._blur;
    if (this.bloom > 0) {
      this._use(bright, half[0].fbo, half[0].w, half[0].h);
      this._look(bright, scene, info, from);
      gl.uniform1f(bright.uFrom, this.bloomFrom);
      gl.uniform1f(bright.uAura, this.aura);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      for (let i = 0; i < 4; i++) {
        const to = half[(i + 1) % 2], src = half[i % 2];
        this._use(blur, to.fbo, to.w, to.h);
        this._bind(0, src.color, blur.uTex);
        const step = i < 2 ? 1 : 2.2;
        gl.uniform2f(blur.uStep, i % 2 ? 0 : step / src.w, i % 2 ? step / src.h : 0);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
    }
    const c = this._compose;
    this._use(c, null, s.canvasW, s.canvasH);
    this._look(c, scene, info, from);
    this._bind(3, half[0].color, c.uHalo);
    this._bind(4, from?.over ? this._over : this._none, c.uOver);
    gl.uniform1f(c.uBloom, this.bloom);
    gl.uniform3f(c.uFinish, this.vignette, this.saturation, this.contrast);
    gl.uniform3f(c.uTint, this.tint[0], this.tint[1], this.tint[2]);
    gl.uniform4fv(c.uFlash, this._flash);
    gl.uniform1f(c.uTime, this.calm ? 0 : this.time);
    gl.uniform2f(c.uView, viewW, viewH);
    const k = this._shock;
    gl.uniform4f(c.uShock, k.x - x, k.y - y, k.t, k.t < 1 ? k.power : 0);
    gl.uniform1f(c.uShockSize, k.size);
    const w = this.water;
    this._water[0] = w ? w.y - y : 1e6;
    this._water[1] = w ? w.h || 60 : 1;
    this._water[2] = w ? w.ripple ?? 1.5 : 0;
    this._water[3] = w ? w.reflect ?? 0.55 : 0;
    gl.uniform4fv(c.uWater, this._water);
    gl.uniform1f(c.uWaterX, x);
    gl.uniform1f(c.uPools, w?.pools && !from ? 1 : 0);
    const wt = w?.tint;
    gl.uniform3f(c.uWaterTint, wt ? wt[0] : 0.1, wt ? wt[1] : 0.2, wt ? wt[2] : 0.32);
    const wipe = this._wipe;
    gl.uniform4f(c.uWipe, wipe.t > 0 ? wipe.kind : 0, wipe.t, wipe.x, wipe.y);
    gl.uniform3f(c.uWipeColor, wipe.color[0], wipe.color[1], wipe.color[2]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
    gl.activeTexture(gl.TEXTURE0);
  }

  // --- Inside ---

  _use(prog, target, w, h) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.viewport(0, 0, w, h);
    gl.useProgram(prog.id);
    gl.bindVertexArray(this._empty);
  }

  _look(prog, scene, info, from) {
    const gl = this.gl, s = this._size;
    this._bind(0, scene, prog.uScene);
    this._bind(1, info, prog.uInfo);
    this._bind(2, this._glow.color, prog.uGlow);
    gl.uniform1f(prog.uUp, from ? 1 : 0);
    gl.uniform1f(prog.uBare, info === this._plain ? 1 : 0);
    gl.uniform3f(prog.uAmbient, this.ambient[0], this.ambient[1], this.ambient[2]);
    gl.uniform2f(prog.uSize, s.w, s.h);
    gl.uniform2f(prog.uTrim, s.trimW, s.trimH);
    gl.uniform1f(prog.uGain, this._float ? 1 : 2);
    gl.uniform1f(prog.uBands, this.bands);
    gl.uniform1f(prog.uHaze, this.haze);
    gl.uniform1f(prog.uSharp, this.pixel || from ? Math.max(1, (s.canvasH * s.trimH) / s.h) : 0);
  }

  // Keep a lamp if it's on screen. When the list is full it takes the weakest one's place.
  _offer(l, n, camX, camY, viewW, viewH) {
    if (!l.on || l.power <= 0 || l.radius <= 0) return n;
    const deep = l.radius * this.tilt;
    if (l.x + l.radius < camX || l.x - l.radius > camX + viewW || l.y + deep < camY || l.y - deep - this._rise > camY + viewH) return n;
    const picked = this._picked;
    if (n < this.maxLamps) {
      picked[n] = l;
      return n + 1;
    }
    let weak = 0;
    for (let i = 1; i < n; i++) if (picked[i].radius * picked[i].power < picked[weak].radius * picked[weak].power) weak = i;
    if (picked[weak].radius * picked[weak].power < l.radius * l.power) picked[weak] = l;
    return n;
  }

  // Pick the lamps on screen, strongest first when there are too many, and lay out their data.
  _gather(camX, camY, viewW, viewH) {
    const picked = this._picked;
    let n = 0;
    for (const l of this.lamps) n = this._offer(l, n, camX, camY, viewW, viewH);
    for (const l of this._sparks) n = this._offer(l, n, camX, camY, viewW, viewH);

    const d = this._lampData;
    let rows = 0, walls = 0;
    for (let i = 0; i < n; i++) {
      const l = picked[i], o = i * LAMP_FLOATS;
      const now = this.calm ? 1 : flickerAt(this.time, l.flicker || 0, l.seed || 0);
      const row = l.shadows && rows < this.maxShadows ? rows++ : -1;
      if (row >= 0) walls = this._wallsFor(l, row, walls);
      const spread = l.spread ?? Math.PI;
      d[o] = l.x - camX;
      d[o + 1] = l.y - camY;
      d[o + 2] = l.radius * mix(1, now, 0.3);
      d[o + 3] = l.z;
      d[o + 4] = l.color[0] * l.power * now;
      d[o + 5] = l.color[1] * l.power * now;
      d[o + 6] = l.color[2] * l.power * now;
      d[o + 7] = row;
      d[o + 8] = Math.cos(l.angle || 0);
      d[o + 9] = Math.sin(l.angle || 0);
      d[o + 10] = spread >= Math.PI ? -2 : Math.cos(spread);
      d[o + 11] = l.radius;
      picked[i] = null;
    }
    this._wallCount = walls;
    this.lit = n;
    return n;
  }

  _wallsFor(l, row, at) {
    let n = wallsNear(l, this._walls, row, this._wallData, at, this.tilt);
    const b = this._box;
    for (const s of this.solids) {
      if (s.on === false) continue;
      const r = s.x + s.w, u = s.y + s.h;
      b[0] = s.x; b[1] = s.y; b[2] = r; b[3] = s.y;
      b[4] = r; b[5] = s.y; b[6] = r; b[7] = u;
      b[8] = r; b[9] = u; b[10] = s.x; b[11] = u;
      b[12] = s.x; b[13] = u; b[14] = s.x; b[15] = s.y;
      n = wallsNear(l, b, row, this._wallData, n, this.tilt);
    }
    return n;
  }

  _drawShadows() {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this._rows.fbo);
    gl.viewport(0, 0, RAYS, this.maxShadows);
    gl.depthMask(true);
    gl.clearDepth(1);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    if (!this._wallCount) return;
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LESS);
    gl.useProgram(this._shade.id);
    gl.uniform1f(this._shade.uRows, this.maxShadows);
    gl.bindVertexArray(this._wallVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this._wallBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this._wallData, 0, this._wallCount * WALL_FLOATS);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 12, this._wallCount);
    gl.disable(gl.DEPTH_TEST);
  }

  /** How far up the picture a lamp on the floor can reach. Only a tilted floor has things standing on it. */
  get _rise() {
    return this.tilt < 1 ? Math.min(127 * this._size.step, this.tall) : 0;
  }

  _drawLamps(count, viewW, viewH, scene, info, from) {
    const gl = this.gl, p = this._glowProg;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this._glow.fbo);
    gl.viewport(0, 0, this._glow.w, this._glow.h);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (!count) return;
    gl.useProgram(p.id);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    this._bind(0, scene, p.uScene);
    this._bind(1, info, p.uInfo);
    this._bind(2, this._rows.depth, p.uRowsTex);
    gl.uniform2f(p.uView, viewW, viewH);
    gl.uniform2f(p.uTexel, 1 / this._size.w, 1 / this._size.h);
    gl.uniform1f(p.uUp, from ? 1 : 0);
    gl.uniform1f(p.uBare, info === this._plain ? 1 : 0);
    gl.uniform1f(p.uTilt, this.tilt);
    gl.uniform1f(p.uTall, this._rise);
    gl.uniform1f(p.uStep, this._size.step);
    gl.uniform1f(p.uRows, this.maxShadows);
    gl.uniform1f(p.uGain, this._float ? 1 : 0.5);
    gl.uniform1f(p.uRelief, this.relief);
    gl.uniform2f(p.uSoft, this.soft, Math.max(0.01, this.seep));
    gl.bindVertexArray(this._lampVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this._lampBuf);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this._lampData, 0, count * LAMP_FLOATS);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
    gl.disable(gl.BLEND);
  }

  _bind(unit, tex, at) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(at, unit);
  }

  _upload(tex, image) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
  }

  /** Build everything again, after the browser gives the graphics back. The stage does this itself. */
  restore() {
    this._size.w = 0;
    this._scene = this._glow = this._halo = null;
    this._setup();
  }

  _setup() {
    const gl = this.gl;
    // Light adds up past white, so it wants more room than a byte. Without it, it stops at double.
    this._float = Boolean(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
    this._shade = this._program(SHADE_VERT, SHADE_FRAG);
    this._glowProg = this._program(GLOW_VERT, GLOW_FRAG);
    this._bright = this._program(SCREEN, BRIGHT);
    this._blur = this._program(SCREEN, BLUR);
    this._compose = this._program(SCREEN, COMPOSE);
    this._empty = gl.createVertexArray();

    const instanced = (data, stride, sizes) => {
      const vao = gl.createVertexArray(), buf = gl.createBuffer();
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
      let at = 0;
      sizes.forEach((size, i) => {
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, size, gl.FLOAT, false, stride * 4, at);
        gl.vertexAttribDivisor(i, 1);
        at += size * 4;
      });
      gl.bindVertexArray(null);
      return [vao, buf];
    };
    [this._wallVao, this._wallBuf] = instanced(this._wallData, WALL_FLOATS, [4, 1]);
    [this._lampVao, this._lampBuf] = instanced(this._lampData, LAMP_FLOATS, [4, 4, 4]);

    const depth = this._texture(gl.NEAREST, gl.REPEAT);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, RAYS, this.maxShadows);
    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, depth, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    this._rows = { fbo, depth };

    const dot = (r, g, b, a) => {
      const t = this._texture(gl.NEAREST);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([r, g, b, a]));
      return t;
    };
    this._plain = dot(0, 255, 0, 255); // lit by lamps, with full relief
    this._none = dot(0, 0, 0, 0);
    this._frame = this._texture(gl.LINEAR);
    this._over = this._texture(gl.LINEAR);
    this._marks = this._texture(gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  _program(vert, frag) {
    const gl = this.gl, id = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]]) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(id, s);
    }
    gl.linkProgram(id);
    if (!gl.getProgramParameter(id, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(id));
    const out = { id };
    for (const [, name] of (vert + frag).matchAll(/uniform \w+ (\w+);/g)) out[name] = gl.getUniformLocation(id, name);
    return out;
  }

  _texture(filter, wrap = this.gl.CLAMP_TO_EDGE) {
    const gl = this.gl, t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  _target(w, h, formats) {
    const gl = this.gl, fbo = gl.createFramebuffer(), tex = [];
    for (const format of formats) {
      tex.push(this._texture(gl.LINEAR));
      gl.texStorage2D(gl.TEXTURE_2D, 1, format, w, h);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    tex.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0));
    if (tex.length > 1) gl.drawBuffers(tex.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
    return { fbo, w, h, color: tex[0], info: tex[1] || null, tex };
  }

  _drop(target) {
    if (!target) return;
    for (const t of target.tex) this.gl.deleteTexture(t);
    this.gl.deleteFramebuffer(target.fbo);
  }

  _resize() {
    const gl = this.gl, { w, h, own } = this._size;
    this._drop(this._scene);
    this._drop(this._glow);
    this._halo?.forEach((t) => this._drop(t));
    this._scene = own ? null : this._target(w, h, [gl.RGBA8, gl.RGBA8]);
    // On a pixel grid, light every pixel. Otherwise half size is plenty, light has no hard edges.
    const scale = this.pixel || own ? 1 : 0.5;
    const light = this._float ? gl.RGBA16F : gl.RGBA8;
    this._glow = this._target(Math.ceil(w * scale), Math.ceil(h * scale), [light]);
    const small = clamp(270 / h, 0.125, 0.5);
    const hw = Math.max(1, Math.ceil(w * small)), hh = Math.max(1, Math.ceil(h * small));
    this._halo = [this._target(hw, hh, [gl.RGBA8]), this._target(hw, hh, [gl.RGBA8])];
  }

  destroy() {
    const gl = this.gl;
    this._drop(this._scene);
    this._drop(this._glow);
    this._halo?.forEach((t) => this._drop(t));
    gl.deleteFramebuffer(this._rows.fbo);
    for (const t of [this._rows.depth, this._plain, this._none, this._frame, this._over, this._marks]) gl.deleteTexture(t);
    for (const p of [this._shade, this._glowProg, this._bright, this._blur, this._compose]) gl.deleteProgram(p.id);
    for (const b of [this._wallBuf, this._lampBuf]) gl.deleteBuffer(b);
    for (const v of [this._wallVao, this._lampVao, this._empty]) gl.deleteVertexArray(v);
    this.lamps.length = 0;
  }
}
