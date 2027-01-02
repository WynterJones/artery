// Artery 2D stage: layered scenes, parallax, sprite sheets and a camera in one WebGL2 batch.
// Feed it a scene from `artery-art pack` (`SCENES.pier`) and draw your actors between the layers.
// It never owns the loop or the rules, so ArteryJuiceDirector and a Blood core plug in unchanged.

const VERT = `#version 300 es
layout(location=0) in vec2 aPos; layout(location=1) in vec2 aUv; layout(location=2) in vec4 aTint;
layout(location=3) in vec4 aFlash; layout(location=4) in vec3 aLook;
uniform vec2 uView; out vec2 vUv; out vec4 vTint; out vec4 vFlash; out vec3 vLook;
void main(){ vUv=aUv; vTint=aTint; vFlash=aFlash; vLook=aLook;
  gl_Position=vec4(aPos.x/uView.x*2.-1., 1.-aPos.y/uView.y*2., 0., 1.); }`;
// The second output only lands anywhere while a light is attached. It says how much a pixel shines by
// itself, how much its own shading should answer to the lamps, and whether it's water or how high it is off
// the floor, for lights with a tilt.
const FRAG = `#version 300 es
precision mediump float; in vec2 vUv; in vec4 vTint; in vec4 vFlash; in vec3 vLook; uniform sampler2D uTex;
layout(location=0) out vec4 o; layout(location=1) out vec4 info;
void main(){ vec4 t=texture(uTex,vUv); o=t*vTint;
  o.rgb=mix(o.rgb, vFlash.rgb*t.a*vTint.a, vFlash.a);
  info=vec4(vLook.x*max(o.a,max(o.r,max(o.g,o.b))), vLook.y*o.a, (vLook.z>50. ? vLook.z-99. : clamp(-vLook.z,0.,.498))*o.a, o.a); }`;

const FLOATS = 15; // x y, u v, r g b a, flash r g b amount, glow relief wet
const MAX_QUADS = 2048;

const INK = [0.05, 0.03, 0.08, 1];
// What outline() and castShadow() start from, so a field left by the last image never carries over
const BARE = { src: null, depth: 1, alpha: 1, tint: null, flip: false, rot: 0, skew: 0, ox: 0.5, oy: 0.5, add: false, glow: 0, relief: 1, wet: 0, stand: 0, flash: null };

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** Which frame of a clip to show after `t` seconds. A clip that doesn't loop holds its last frame. */
export function clipFrame(clip, t) {
  const n = Math.floor(Math.max(0, t) * (clip.fps || 8));
  return clip.frames[clip.loop === false ? Math.min(n, clip.frames.length - 1) : n % clip.frames.length];
}

/** Keep the camera inside the world, or one room of it. Anything smaller than the view sits centered. */
export function clampCamera(x, y, viewW, viewH, world) {
  const fit = (v, view, size, at = 0) => (size <= view ? at + (size - view) / 2 : clamp(v, at, at + size - view));
  return { x: fit(x, viewW, world.w, world.x), y: fit(y, viewH, world.h, world.y) };
}

export class ArteryStage2D {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {{ world: {w:number,h:number}, viewHeight?: number, pixelArt?: boolean, clear?: number[] }} opts
   *   `viewHeight` is how many world pixels fit top to bottom. The width follows the canvas shape.
   */
  constructor(canvas, opts) {
    this.canvas = canvas;
    this.world = opts.world;
    this.viewH = opts.viewHeight || opts.world.h;
    this.viewW = this.viewH;
    this.pixelArt = opts.pixelArt !== false;
    this.clear = opts.clear || [0.04, 0.05, 0.06, 1];
    this.camera = { x: 0, y: 0 };
    this.shake = { x: 0, y: 0 };
    this.room = null; // { x, y, w, h } holds the camera in one part of the world
    this.light = null; // an ArteryLight2D, to light everything drawn between begin() and end()
    this.textures = new Map(); // key -> { image, tex, w, h }
    this.layers = [];
    this._extra = { ...BARE, x: 0, y: 0, w: 0, h: 0 };
    this.drawCalls = 0;
    this.quads = 0;
    this.data = new Float32Array(MAX_QUADS * 4 * FLOATS);
    this.lost = false;
    this.gl = canvas.getContext('webgl2', { alpha: false, antialias: false });
    if (!this.gl) throw new Error('ArteryStage2D needs WebGL2');
    this._onLost = (e) => { e.preventDefault(); this.lost = true; };
    this._onBack = () => {
      this.lost = false;
      this._setup();
      this.light?.restore();
    };
    canvas.addEventListener('webglcontextlost', this._onLost);
    canvas.addEventListener('webglcontextrestored', this._onBack);
    this._setup();
  }

  _setup() {
    const gl = this.gl;
    const compile = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    this.prog = gl.createProgram();
    gl.attachShader(this.prog, compile(gl.VERTEX_SHADER, VERT));
    gl.attachShader(this.prog, compile(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(this.prog);
    this.uView = gl.getUniformLocation(this.prog, 'uView');
    this.vao = gl.createVertexArray();
    gl.bindVertexArray(this.vao);
    this.vbo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferData(gl.ARRAY_BUFFER, this.data.byteLength, gl.DYNAMIC_DRAW);
    [[2, 0], [2, 8], [4, 16], [4, 32], [3, 48]].forEach(([size, at], i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, size, gl.FLOAT, false, FLOATS * 4, at);
    });
    const index = new Uint16Array(MAX_QUADS * 6);
    for (let q = 0; q < MAX_QUADS; q++) index.set([0, 1, 2, 2, 1, 3].map((v) => v + q * 4), q * 6);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
    for (const [key, t] of this.textures) this.addImage(key, t.image);
  }

  /** Upload an image, canvas or ImageBitmap. The source is kept so a lost context can come back. */
  addImage(key, image) {
    const gl = this.gl;
    const old = this.textures.get(key);
    if (old && !this.lost) gl.deleteTexture(old.tex);
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); // straight alpha rings cutouts with a dark line
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    const filter = this.pixelArt ? gl.NEAREST : gl.LINEAR;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.textures.set(key, { image, tex, w: image.naturalWidth || image.width, h: image.naturalHeight || image.height });
    return this;
  }

  async load(key, url) {
    const img = new Image();
    img.crossOrigin = 'anonymous'; // a sandboxed frame has no origin of its own
    img.src = url;
    await img.decode();
    return this.addImage(key, img);
  }

  /** Load every layer of a packed scene, back to front. */
  async addScene(scene) {
    await Promise.all(scene.layers.map((l) => this.load(l.url, l.url)));
    for (const l of scene.layers) this.layers.push({ key: l.url, alpha: 1, ...l });
    return this;
  }

  layer(id) {
    return this.layers.find((l) => l.id === id);
  }

  /** Match the canvas to the room it has on the page. */
  resize(dpr = 1) { this.fit(this.canvas.clientWidth * dpr, this.canvas.clientHeight * dpr); }

  /** Give the canvas this many pixels, whatever room it has. */
  fit(width, height) {
    const w = Math.max(1, Math.round(width)), h = Math.max(1, Math.round(height));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.viewW = this.viewH * (w / h);
  }

  /** Ease the camera toward a point. `ease` is per second, so it feels the same at any frame rate. */
  follow(x, y, dt, ease = 6) {
    const k = ease === Infinity ? 1 : 1 - Math.exp(-ease * dt);
    const want = clampCamera(x - this.viewW / 2, y - this.viewH / 2, this.viewW, this.viewH, this.room || this.world);
    this.camera.x += (want.x - this.camera.x) * k;
    this.camera.y += (want.y - this.camera.y) * k;
  }

  /** Turn a pointer position into world pixels on a layer's plane. */
  toWorld(clientX, clientY, depth = 1) {
    const r = this.canvas.getBoundingClientRect();
    return {
      x: ((clientX - r.left) / r.width) * this.viewW + this.camera.x * depth,
      y: ((clientY - r.top) / r.height) * this.viewH + this.camera.y,
    };
  }

  begin() {
    if (this.lost) return false;
    const gl = this.gl;
    const light = this.light;
    if (light) light.open(this.viewW, this.viewH, this.canvas.width, this.canvas.height);
    else gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearColor(...this.clear);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(this.prog);
    gl.uniform2f(this.uView, light ? light.drawW : this.viewW, light ? light.drawH : this.viewH);
    gl.bindVertexArray(this.vao);
    this.drawCalls = 0;
    this.quads = 0;
    this.batchKey = null;
    this.n = 0;
    return true;
  }

  /**
   * Queue one image. `x, y, w, h` are world pixels, `src` is a cell of a sheet and `depth` is how
   * far it scrolls with the camera.
   *
   * `rot` turns it around the pivot `ox, oy`, given as a part of the image: 0.5, 1 is the feet.
   * `skew` leans the top to the right by that much of its height. `flash` is `[r, g, b, amount]` and
   * paints over the art in one color. `add` adds it to what's behind, for fire and sparks. `glow`
   * keeps it bright in the dark and `relief` is how much its shading answers to a lamp. `wet: 1` makes
   * it the surface of a pool, when the light has `water.pools`. `stand: 1` says it stands up from the
   * floor at its pivot, so a light with a `tilt` finds it by its feet.
   */
  image(key, o) {
    const { x, y, w, h, src, depth = 1, alpha = 1, tint, flash, ox = 0.5, oy = 0.5, glow = 0, relief = 1, wet = 0, stand = 0 } = o;
    const t = this.textures.get(key);
    if (!t || alpha <= 0) return;
    const crisp = this.light?.pixel; // on a pixel grid everything lands on whole pixels
    const camX = (this.camera.x + this.shake.x) * depth, camY = this.camera.y + this.shake.y * depth;
    const px = crisp ? Math.round(x) - Math.round(camX) : x - camX;
    const py = crisp ? Math.round(y) - Math.round(camY) : y - camY;
    const rot = o.rot || 0, skew = o.skew || 0;
    // Room for the corners once it's turned or leaning
    const grow = rot || skew ? Math.hypot(w, h) + Math.abs(h * skew) : 0;
    if (px - grow > this.viewW || py - grow > this.viewH || Math.max(px, px + w) + grow < 0 || Math.max(py, py + h) + grow < 0) return;
    if (key !== this.batchKey || this.n === MAX_QUADS) {
      this.flush();
      this.batchKey = key;
    }
    let u0 = 0, v0 = 0, u1 = 1, v1 = 1;
    if (src) {
      u0 = src.x / t.w;
      v0 = src.y / t.h;
      u1 = (src.x + src.w) / t.w;
      v1 = (src.y + src.h) / t.h;
    }
    const cos = rot ? Math.cos(rot) : 1, sin = rot ? Math.sin(rot) : 0;
    const d = this.data;
    let i = this.n * 4 * FLOATS;
    for (let c = 0; c < 4; c++) {
      const right = c & 1, low = c >> 1;
      const ly = (low - oy) * h, lx = (right - ox) * w - ly * skew;
      const up = lx * sin + ly * cos;
      d[i++] = px + ox * w + lx * cos - ly * sin;
      d[i++] = py + oy * h + up;
      d[i++] = (o.flip ? !right : right) ? u1 : u0;
      d[i++] = low ? v1 : v0;
      d[i++] = (tint ? tint[0] : 1) * alpha;
      d[i++] = (tint ? tint[1] : 1) * alpha;
      d[i++] = (tint ? tint[2] : 1) * alpha;
      d[i++] = o.add ? 0 : alpha;
      d[i++] = flash ? flash[0] : 0;
      d[i++] = flash ? flash[1] : 0;
      d[i++] = flash ? flash[2] : 0;
      d[i++] = flash ? flash[3] ?? 1 : 0;
      d[i++] = glow;
      d[i++] = relief;
      d[i++] = wet ? 99 + wet : stand ? up / 255 : 0; // minus is off the floor, and 99 and up is water
    }
    this.n++;
    this.quads++;
  }

  /** Four copies in one color, `width` pixels out. Draw the image itself on top. */
  outline(key, o, color = INK, width = 1) {
    const e = Object.assign(this._extra, BARE, o);
    e.flash = color;
    for (let i = 0; i < 4; i++) {
      e.x = o.x + (i === 0 ? width : i === 1 ? -width : 0);
      e.y = o.y + (i === 2 ? width : i === 3 ? -width : 0);
      this.image(key, e);
    }
  }

  /**
   * The outline of an image laid along the ground, for games seen from above. `cast` comes from
   * `castFrom()` in artery-light2d.js. The image has to stand on its bottom edge.
   */
  castShadow(key, o, cast, color = INK) {
    if (cast.alpha <= 0) return;
    const e = Object.assign(this._extra, BARE, o);
    e.flash = color;
    e.alpha = cast.alpha * (o.alpha ?? 1);
    e.h = o.h * cast.squash;
    e.y = o.y + o.h - e.h;
    e.skew = cast.skew / (cast.squash || 1);
    e.oy = 1;
    e.relief = e.stand = 0;
    this.image(key, e);
  }

  /** Load poses that `artery-art pack` wrote from one sheet: `loadSprite(ART, ['idle', 'walk-a'])`. */
  async loadSprite(art, ids) {
    await Promise.all(ids.map((id) => this.load(art[id].url, art[id].url)));
    return { height: art[ids[0]].h, frames: Object.fromEntries(ids.map((id) => [id, { ...art[id], key: art[id].url }])) };
  }

  /** Draw a pose standing on `x, y`. Every pose keeps the scale of the first one. */
  sprite(sheet, pose, { x, y, height, ...rest }) {
    const f = sheet.frames[pose];
    const k = height / sheet.height;
    this.image(f.key, { x: x - (f.w * k) / 2, y: y - f.h * k, w: f.w * k, h: f.h * k, ...rest });
  }

  /** Draw scene layers in order. Pass ids to draw some of them, so actors can stand between two. */
  drawLayers(...ids) {
    for (const l of this.layers) {
      if (ids.length && !ids.includes(l.id)) continue;
      this.image(l.key, l);
    }
  }

  flush() {
    if (!this.n) return;
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, this.textures.get(this.batchKey).tex);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vbo);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data, 0, this.n * 4 * FLOATS);
    gl.drawElements(gl.TRIANGLES, this.n * 6, gl.UNSIGNED_SHORT, 0);
    this.n = 0;
    this.drawCalls++;
  }

  end() {
    this.flush();
    this.light?.close(this.camera.x + this.shake.x, this.camera.y + this.shake.y);
  }

  destroy() {
    this.light?.destroy();
    this.canvas.removeEventListener('webglcontextlost', this._onLost);
    this.canvas.removeEventListener('webglcontextrestored', this._onBack);
    for (const t of this.textures.values()) this.gl.deleteTexture(t.tex);
    this.textures.clear();
    this.layers.length = 0;
  }
}

/**
 * Hold a run-and-jump body on 2D platforms, in world pixels with y pointing down. Coyote time and
 * the jump buffer come from the ArteryJuiceDirector you pass in.
 */
export class ArteryWalker2D {
  constructor(juice, { x = 0, y = 0, half = 20, speed = 300, jump = 760, gravity = 2100 } = {}) {
    Object.assign(this, { juice, x, y, half, speed, jump, gravity, vx: 0, vy: 0, facing: 1, grounded: false, t: 0 });
  }

  /** `platforms` are one-way tops: { x, y, w }. The ground is just a wide one. */
  step(rawDt, input, platforms, bounds) {
    if (input.jumpJustPressed) this.juice.bufferAction('jump');
    const dt = this.juice.step(rawDt);
    const want = (input.moveX || 0) * this.speed;
    const accel = this.speed * (this.grounded ? 9 : 5) * dt;
    this.vx += clamp(want - this.vx, -accel, accel);
    if (Math.abs(input.moveX || 0) > 0.1) this.facing = Math.sign(input.moveX);
    if (this.juice.canJumpWithCoyote() && this.juice.hasBuffered('jump')) {
      this.juice.consumeBuffered('jump');
      this.juice.consumeCoyote();
      this.vy = -this.jump;
    }
    // The director tunes its apex in metres per second with y up, where a jump leaves at 11.4.
    const lift = (-this.vy / this.jump) * 11.4;
    this.vy += this.juice.evalJumpGravity(lift, this.gravity, Boolean(input.jumpHeld)) * dt;
    const before = this.y;
    this.x = clamp(this.x + this.vx * dt, bounds.x + this.half, bounds.x + bounds.w - this.half);
    this.y += this.vy * dt;
    this.grounded = false;
    if (this.vy >= 0) {
      for (const p of platforms) {
        if (this.x + this.half < p.x || this.x - this.half > p.x + p.w || before > p.y + 0.5 || this.y < p.y) continue;
        this.y = p.y;
        this.vy = 0;
        this.grounded = true;
        break;
      }
    }
    this.juice.setGrounded(this.grounded);
    this.t = Math.abs(this.vx) > 12 ? this.t + dt : 0;
  }
}
