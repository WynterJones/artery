// Artery SDK v0.6 — In-World HTML Panels (`artery-html.js`)
// Draws a live page element (text, a form, buttons, links) onto a quad inside the WebGL2 scene with
// the browser's HTML-in-Canvas API, and keeps it clickable, focusable and readable by assistive tech
// exactly where it is drawn.
//
// Provides:
//   1. `supportsHtmlInCanvas()` — the feature gate. Browsers without the API keep today's behaviour:
//      the element stays ordinary overlay DOM where the game put it, and the panel does nothing.
//   2. `writeArteryPanelMvp`, `writeArteryPanelTransform`, `classifyArteryPanelView` — pure maths with
//      0 heap allocs that turn a column-major MVP into the 4x4 the browser hit-tests with.
//   3. `ArteryHtmlPanel` — owns one texture, uploads the element only when it repainted (or after a
//      resize or context loss), syncs hit-test geometry once per frame, and takes the element out of
//      hit testing, focus order and the accessibility tree while nobody can see it.
//
// Verified on Chrome 159 (Metal). Any browser without the API takes the overlay fallback.

export const ARTERY_PANEL_STATE = Object.freeze({
  UNSUPPORTED: 'unsupported', // API missing or switched off: the element stays overlay DOM
  PENDING: 'pending', // inside the canvas, waiting for its first painted snapshot
  CONCEALED: 'concealed', // texture is current but nobody can see the panel: no hit testing, inert
  LIVE: 'live', // drawn in the scene and interactive in place
  LOST: 'lost', // WebGL context lost, waiting for restore
  DISPOSED: 'disposed',
});

export const ARTERY_PANEL_EVENT = Object.freeze({
  PAINTED: 'painted',
  EXPOSE: 'expose',
  CONCEAL: 'conceal',
  CONTEXT_LOST: 'context-lost',
  CONTEXT_RESTORED: 'context-restored',
  DISPOSE: 'dispose',
});

export const ARTERY_PANEL_VIEW = Object.freeze({
  FRONT: 'front', // facing the camera with every corner in front of it
  BACK: 'back', // turned away or edge-on
  BEHIND: 'behind', // at least one corner at or behind the camera plane
  OFFSCREEN: 'offscreen', // facing the camera but entirely outside the viewport
});

const S = ARTERY_PANEL_STATE;
const E = ARTERY_PANEL_EVENT;
const V = ARTERY_PANEL_VIEW;

// Every legal move. Anything not listed keeps the current state, so a stray event can never
// resurrect a disposed panel or expose one that has no pixels yet.
const TRANSITIONS = Object.freeze({
  [S.UNSUPPORTED]: Object.freeze({ [E.DISPOSE]: S.DISPOSED }),
  [S.PENDING]: Object.freeze({ [E.PAINTED]: S.CONCEALED, [E.CONTEXT_LOST]: S.LOST, [E.DISPOSE]: S.DISPOSED }),
  [S.CONCEALED]: Object.freeze({ [E.EXPOSE]: S.LIVE, [E.CONTEXT_LOST]: S.LOST, [E.DISPOSE]: S.DISPOSED }),
  [S.LIVE]: Object.freeze({ [E.CONCEAL]: S.CONCEALED, [E.CONTEXT_LOST]: S.LOST, [E.DISPOSE]: S.DISPOSED }),
  [S.LOST]: Object.freeze({ [E.CONTEXT_RESTORED]: S.PENDING, [E.DISPOSE]: S.DISPOSED }),
  [S.DISPOSED]: Object.freeze({}),
});

export function nextArteryPanelState(state, event) {
  const row = TRANSITIONS[state];
  return (row && row[event]) || state;
}

export function supportsHtmlInCanvas(doc = globalThis.document) {
  if (!doc || typeof doc.createElement !== 'function') return false;
  const probe = doc.createElement('canvas');
  probe.setAttribute('content', 'drawable');
  return probe.content === 'drawable';
}

// The browser lists the top-level drawable element in `changedElements` when anything inside it
// repainted. It knows nothing about our texture, so a resize, a restored context or a first frame
// has to come in through the panel's own dirty flag.
export function shouldArteryPanelUpload(dirty, changedElements, element) {
  if (dirty) return true;
  if (!changedElements) return false;
  for (let i = 0; i < changedElements.length; i++) {
    if (changedElements[i] === element) return true;
  }
  return false;
}

// True when an event that bubbled to the canvas started on page content drawn inside it. The real
// element already handled it, so world input (selection, camera, fire) should ignore it.
export function isArteryPanelEvent(event, canvas) {
  return !!event && !!canvas && event.target !== canvas;
}

// Writes `vp * translate(x, y, z) * rotateY(yaw) * scale(width, height, 1)` into `out`.
// The panel is the unit quad (-0.5..0.5 on X and Y, facing +Z). `out` may be `vp` itself.
export function writeArteryPanelMvp(out, vp, x, y, z, yaw, width, height) {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  for (let r = 0; r < 4; r++) {
    const a0 = vp[r];
    const a1 = vp[4 + r];
    const a2 = vp[8 + r];
    const a3 = vp[12 + r];
    out[r] = (a0 * c - a2 * s) * width;
    out[4 + r] = a1 * height;
    out[8 + r] = a0 * s + a2 * c;
    out[12 + r] = a0 * x + a1 * y + a2 * z + a3;
  }
  return out;
}

// Writes the matrix that maps the element's own CSS pixels (origin at its top-left corner) to CSS
// pixels of the canvas, as 16 column-major numbers in the order `new DOMMatrix(array)` reads them.
// It is `viewport * mvp * pixelsToQuad` multiplied out by hand: the browser does the perspective
// divide, so the full projective matrix goes across untouched.
export function writeArteryPanelTransform(out, mvp, elementWidth, elementHeight, canvasWidth, canvasHeight) {
  const iw = 1 / elementWidth;
  const ih = 1 / elementHeight;
  const hw = canvasWidth * 0.5;
  const hh = canvasHeight * 0.5;
  // Column 0: one element pixel to the right.
  let x = mvp[0] * iw;
  let y = mvp[1] * iw;
  let z = mvp[2] * iw;
  let w = mvp[3] * iw;
  out[0] = hw * (x + w);
  out[1] = hh * (w - y);
  out[2] = hh * z;
  out[3] = w;
  // Column 1: one element pixel down, which is -Y on the quad.
  x = -mvp[4] * ih;
  y = -mvp[5] * ih;
  z = -mvp[6] * ih;
  w = -mvp[7] * ih;
  out[4] = hw * (x + w);
  out[5] = hh * (w - y);
  out[6] = hh * z;
  out[7] = w;
  // Column 2: depth, scaled like the docs' reference matrix so nested 3D CSS keeps its proportions.
  x = mvp[8] * ih;
  y = mvp[9] * ih;
  z = mvp[10] * ih;
  w = mvp[11] * ih;
  out[8] = hw * (x + w);
  out[9] = hh * (w - y);
  out[10] = hh * z;
  out[11] = w;
  // Column 3: the element's top-left corner, which is (-0.5, +0.5) on the quad.
  x = mvp[12] - 0.5 * mvp[0] + 0.5 * mvp[4];
  y = mvp[13] - 0.5 * mvp[1] + 0.5 * mvp[5];
  z = mvp[14] - 0.5 * mvp[2] + 0.5 * mvp[6];
  w = mvp[15] - 0.5 * mvp[3] + 0.5 * mvp[7];
  out[12] = hw * (x + w);
  out[13] = hh * (w - y);
  out[14] = hh * z;
  out[15] = w;
  return out;
}

const W_EPSILON = 1e-5;
const AREA_EPSILON = 1e-5;

// Where the unit quad sits relative to the camera. The browser hit-tests whatever matrix it is
// given: it does not cull a panel that is turned away, and one that crosses the camera plane stops
// being hit-testable anywhere (checked on Chrome 159). So the engine decides, here.
export function classifyArteryPanelView(mvp) {
  const ax = mvp[0] * 0.5;
  const ay = mvp[1] * 0.5;
  const aw = mvp[3] * 0.5;
  const bx = mvp[4] * 0.5;
  const by = mvp[5] * 0.5;
  const bw = mvp[7] * 0.5;
  const ox = mvp[12];
  const oy = mvp[13];
  const ow = mvp[15];
  const w0 = ow - aw - bw;
  const w1 = ow + aw - bw;
  const w2 = ow + aw + bw;
  const w3 = ow - aw + bw;
  if (w0 <= W_EPSILON || w1 <= W_EPSILON || w2 <= W_EPSILON || w3 <= W_EPSILON) return V.BEHIND;
  const x0 = (ox - ax - bx) / w0;
  const y0 = (oy - ay - by) / w0;
  const x1 = (ox + ax - bx) / w1;
  const y1 = (oy + ay - by) / w1;
  const x2 = (ox + ax + bx) / w2;
  const y2 = (oy + ay + by) / w2;
  const x3 = (ox - ax + bx) / w3;
  const y3 = (oy - ay + by) / w3;
  // Shoelace over the projected corners: counter-clockwise (positive) means we see the front.
  const area = x0 * y1 - x1 * y0 + (x1 * y2 - x2 * y1) + (x2 * y3 - x3 * y2) + (x3 * y0 - x0 * y3);
  if (area <= AREA_EPSILON) return V.BACK;
  if (
    (x0 < -1 && x1 < -1 && x2 < -1 && x3 < -1) ||
    (x0 > 1 && x1 > 1 && x2 > 1 && x3 > 1) ||
    (y0 < -1 && y1 < -1 && y2 < -1 && y3 < -1) ||
    (y0 > 1 && y1 > 1 && y2 > 1 && y3 > 1)
  ) {
    return V.OFFSCREEN;
  }
  return V.FRONT;
}

const MATRIX_KEYS = Object.freeze([
  'm11', 'm12', 'm13', 'm14',
  'm21', 'm22', 'm23', 'm24',
  'm31', 'm32', 'm33', 'm34',
  'm41', 'm42', 'm43', 'm44',
]);

const PANEL_VS = `#version 300 es
layout(location = 0) in vec2 aPos;
uniform mat4 uMVP;
out vec2 vUV;
void main() {
  // The element's top row is stored first, so v = 0 is the top edge of the quad.
  vUV = vec2(aPos.x + 0.5, 0.5 - aPos.y);
  gl_Position = uMVP * vec4(aPos, 0.0, 1.0);
}`;

const PANEL_FS = `#version 300 es
precision mediump float;
uniform sampler2D uTex;
uniform float uOpacity;
in vec2 vUV;
out vec4 outColor;
void main() {
  outColor = texture(uTex, vUV) * uOpacity;
}`;

function compilePanelShader(gl, type, source) {
  const shader = gl.createShader(type);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  return shader;
}

export class ArteryHtmlPanel {
  // `element` is ordinary DOM the game already shows as an overlay. When the API is there the panel
  // moves it into the canvas and draws it in the scene. When it is not, nothing is touched.
  // Options: `enabled` (false forces the overlay fallback), `visible`, `srgb` (store as
  // SRGB8_ALPHA8 for linear pipelines), `onUpload(panel)` (for render-on-demand hosts).
  constructor(gl, element, opts = {}) {
    this.gl = gl;
    this.canvas = gl.canvas;
    this.element = element;
    this.visible = opts.visible !== false;
    this.opacity = 1;
    this.onUpload = typeof opts.onUpload === 'function' ? opts.onUpload : null;
    this.texture = null;
    this.textureWidth = 0;
    this.textureHeight = 0;
    this.width = 0; // element size in CSS px, read each time it uploads
    this.height = 0;
    this.uploads = 0;
    this.allocations = 0;
    this.view = V.BEHIND;
    this._srgb = opts.srgb === true;
    this._dirty = false;
    this._geometryStale = true;
    this._registered = false;
    this._canvasW = 0;
    this._canvasH = 0;
    this._gridW = 0;
    this._gridH = 0;
    this._mvp = new Float32Array(16);
    this._next = new Float64Array(16);
    this._sent = new Float64Array(16);
    this._transform = { m11: 1, m12: 0, m13: 0, m14: 0, m21: 0, m22: 1, m23: 0, m24: 0, m31: 0, m32: 0, m33: 1, m34: 0, m41: 0, m42: 0, m43: 0, m44: 1 };
    this._geometryFirst = { canvasTransform: this._transform };
    // After the first registration, keep the hit order stable so two overlapping panels do not
    // swap places every frame.
    this._geometryKeep = { canvasTransform: this._transform, preserveHitTestOrder: true };
    this._home = null;
    this._resizeObserver = null;
    this._program = null;
    this._vao = null;
    this._buffer = null;
    this._uMVP = null;
    this._uOpacity = null;

    const canvas = this.canvas;
    const doc = opts.document || (element && element.ownerDocument) || globalThis.document;
    const supported =
      opts.enabled !== false &&
      !!canvas &&
      typeof canvas.appendChild === 'function' &&
      typeof canvas.updateElementGeometry === 'function' &&
      typeof gl.texElementSubImage2D === 'function' &&
      supportsHtmlInCanvas(doc);
    this._state = supported ? S.PENDING : S.UNSUPPORTED;
    if (!supported) return;

    this._onPaint = (event) => this._handlePaint(event);
    this._onLost = () => this._handleLost();
    this._onRestored = () => this._handleRestored();
    this._onResize = () => this._measureCanvas();

    this._home = { parent: element.parentNode, next: element.nextSibling };
    // Opting in after the WebGL2 context exists works, so the game's markup does not have to change.
    if (canvas.getAttribute('content') !== 'drawable') canvas.setAttribute('content', 'drawable');
    // Inert until it is actually seen: no clicks, no Tab stop and no screen-reader entry for
    // something that has no pixels on screen yet.
    element.inert = true;
    element.setAttribute('drawable', '');
    canvas.appendChild(element);
    canvas.addEventListener('paint', this._onPaint);
    canvas.addEventListener('webglcontextlost', this._onLost);
    canvas.addEventListener('webglcontextrestored', this._onRestored);
    if (typeof ResizeObserver === 'function') {
      this._resizeObserver = new ResizeObserver(this._onResize);
      this._resizeObserver.observe(canvas);
    }
    this._measureCanvas();
    this._createGpu();
    this._dirty = true;
  }

  get state() {
    return this._state;
  }

  get supported() {
    return this._state !== S.UNSUPPORTED && this._state !== S.DISPOSED;
  }

  get interactive() {
    return this._state === S.LIVE;
  }

  // Ask for a fresh upload on the next frame, for a change the browser does not report.
  invalidate() {
    if (this.supported) this._dirty = true;
  }

  // Call once per frame from the existing loop with the panel's column-major MVP.
  update(mvp) {
    const state = this._state;
    if (state === S.UNSUPPORTED || state === S.DISPOSED) return state;
    const m = this._mvp;
    for (let i = 0; i < 16; i++) m[i] = mvp[i];
    if (state === S.LOST) return state;
    // The snapshot is measured in backing-store pixels, so a resized canvas needs a new upload. The
    // browser does not always say so: resizing inside requestAnimationFrame raised no `paint` for
    // the element on Chrome 159. Two integer reads per frame catch it.
    const canvas = this.canvas;
    if (canvas.width !== this._gridW || canvas.height !== this._gridH) {
      this._gridW = canvas.width;
      this._gridH = canvas.height;
      this._dirty = true;
    }
    // `requestPaint()` is one-shot. Re-arm it here until the upload lands.
    if (this._dirty) canvas.requestPaint();
    this.view = classifyArteryPanelView(m);
    const seen = this.visible && this.view === V.FRONT;
    if (state === S.CONCEALED && seen) this._expose();
    else if (state === S.LIVE && !seen) this._conceal();
    if (this._state === S.LIVE) this._syncGeometry();
    return this._state;
  }

  // Draws the quad with premultiplied alpha. Leaves blending on, texture unit 0 active and its own
  // program bound, like every other Artery pass. Returns false when there is nothing to draw.
  draw() {
    if (this._state !== S.LIVE) return false;
    const gl = this.gl;
    gl.useProgram(this._program);
    gl.uniformMatrix4fv(this._uMVP, false, this._mvp);
    gl.uniform1f(this._uOpacity, this.opacity);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindVertexArray(this._vao);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.bindVertexArray(null);
    return true;
  }

  dispose() {
    const state = this._state;
    if (state === S.DISPOSED) return;
    this._state = nextArteryPanelState(state, E.DISPOSE);
    if (state === S.UNSUPPORTED) return;
    const canvas = this.canvas;
    const element = this.element;
    canvas.removeEventListener('paint', this._onPaint);
    canvas.removeEventListener('webglcontextlost', this._onLost);
    canvas.removeEventListener('webglcontextrestored', this._onRestored);
    if (this._resizeObserver) this._resizeObserver.disconnect();
    this._unregister();
    element.removeAttribute('drawable');
    element.inert = false;
    // Hand the element back as overlay DOM, where the game had it.
    const home = this._home;
    if (home && home.parent) {
      home.parent.insertBefore(element, home.next && home.next.parentNode === home.parent ? home.next : null);
    }
    const gl = this.gl;
    gl.deleteTexture(this.texture);
    gl.deleteProgram(this._program);
    gl.deleteVertexArray(this._vao);
    gl.deleteBuffer(this._buffer);
    this.texture = null;
  }

  _measureCanvas() {
    this._canvasW = this.canvas.clientWidth;
    this._canvasH = this.canvas.clientHeight;
    this._geometryStale = true;
  }

  _createGpu() {
    const gl = this.gl;
    // Built at boot and again after a restored context, never per frame. The host's bindings are
    // put back so creating a panel mid-session cannot disturb the renderer.
    const previous = gl.getParameter(gl.TEXTURE_BINDING_2D);
    const previousProgram = gl.getParameter(gl.CURRENT_PROGRAM);
    const previousVao = gl.getParameter(gl.VERTEX_ARRAY_BINDING);
    const previousBuffer = gl.getParameter(gl.ARRAY_BUFFER_BINDING);
    this.texture = gl.createTexture();
    this.textureWidth = 0;
    this.textureHeight = 0;
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    // Linear with no mips: the upload only ever writes level 0, and text reads better this way.
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.bindTexture(gl.TEXTURE_2D, previous);

    const vs = compilePanelShader(gl, gl.VERTEX_SHADER, PANEL_VS);
    const fs = compilePanelShader(gl, gl.FRAGMENT_SHADER, PANEL_FS);
    const program = gl.createProgram();
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.isContextLost() && !gl.getProgramParameter(program, gl.LINK_STATUS)) {
      console.error('[artery-html] panel shader failed to link:', gl.getProgramInfoLog(program));
    }
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    this._program = program;
    this._uMVP = gl.getUniformLocation(program, 'uMVP');
    this._uOpacity = gl.getUniformLocation(program, 'uOpacity');
    gl.useProgram(program);
    gl.uniform1i(gl.getUniformLocation(program, 'uTex'), 0);

    this._vao = gl.createVertexArray();
    this._buffer = gl.createBuffer();
    gl.bindVertexArray(this._vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this._buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-0.5, -0.5, 0.5, -0.5, -0.5, 0.5, 0.5, 0.5]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindVertexArray(previousVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, previousBuffer);
    gl.useProgram(previousProgram);
  }

  _handlePaint(event) {
    const state = this._state;
    if (state === S.UNSUPPORTED || state === S.LOST || state === S.DISPOSED) return;
    if (!shouldArteryPanelUpload(this._dirty, event.changedElements, this.element)) return;
    // One attempt per request. If the element has no snapshot (display: none), the browser lists it
    // in `changedElements` again the moment it can paint, so there is no reason to spin.
    this._dirty = false;
    if (this._upload() && state === S.PENDING) this._state = nextArteryPanelState(state, E.PAINTED);
  }

  _upload() {
    const gl = this.gl;
    const canvas = this.canvas;
    const element = this.element;
    let size;
    try {
      size = canvas.getElementImageDefaultSize(element);
    } catch {
      return false;
    }
    const w = Math.ceil(size.width);
    const h = Math.ceil(size.height);
    if (w < 1 || h < 1) return false;
    // The paint event fires between frames, so put back everything the host renderer may rely on.
    const previousTexture = gl.getParameter(gl.TEXTURE_BINDING_2D);
    const previousFlip = gl.getParameter(gl.UNPACK_FLIP_Y_WEBGL);
    const previousPremultiply = gl.getParameter(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    if (w !== this.textureWidth || h !== this.textureHeight) {
      // Storage is allocated once and again only when the element or the canvas grid changes size.
      gl.texImage2D(gl.TEXTURE_2D, 0, this._srgb ? gl.SRGB8_ALPHA8 : gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      this.textureWidth = w;
      this.textureHeight = h;
      this.allocations++;
    }
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    // Premultiplied to match Artery's unified `ONE, ONE_MINUS_SRC_ALPHA` blending, and so linear
    // filtering does not pull dark fringes in from transparent corners.
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    let uploaded = true;
    try {
      gl.texElementSubImage2D(gl.TEXTURE_2D, 0, 0, 0, element);
    } catch {
      uploaded = false;
    }
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, previousFlip);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, previousPremultiply);
    gl.bindTexture(gl.TEXTURE_2D, previousTexture);
    if (!uploaded) return false;
    this.width = element.offsetWidth;
    this.height = element.offsetHeight;
    this._geometryStale = true;
    this.uploads++;
    if (this.onUpload) this.onUpload(this);
    return true;
  }

  _expose() {
    this._state = nextArteryPanelState(this._state, E.EXPOSE);
    this.element.inert = false;
    this._geometryStale = true;
  }

  _conceal() {
    this._state = nextArteryPanelState(this._state, E.CONCEAL);
    this._unregister();
    // Clearing geometry stops clicks. `inert` also drops keyboard focus and the Tab stop, so
    // nobody types into a form on the far side of a wall.
    this.element.inert = true;
  }

  _unregister() {
    if (!this._registered) return;
    this.canvas.clearElementGeometry(this.element);
    this._registered = false;
  }

  _syncGeometry() {
    if (this.width < 1 || this.height < 1 || this._canvasW < 1 || this._canvasH < 1) return;
    const next = this._next;
    const sent = this._sent;
    writeArteryPanelTransform(next, this._mvp, this.width, this.height, this._canvasW, this._canvasH);
    let moved = this._geometryStale;
    for (let i = 0; i < 16; i++) {
      if (sent[i] !== next[i]) {
        sent[i] = next[i];
        moved = true;
      }
    }
    // A camera at rest costs zero DOM calls.
    if (!moved) return;
    const transform = this._transform;
    for (let i = 0; i < 16; i++) transform[MATRIX_KEYS[i]] = sent[i];
    this.canvas.updateElementGeometry(this.element, this._registered ? this._geometryKeep : this._geometryFirst);
    this._registered = true;
    this._geometryStale = false;
  }

  _handleLost() {
    const state = this._state;
    if (state !== S.PENDING && state !== S.CONCEALED && state !== S.LIVE) return;
    this._unregister();
    this.element.inert = true;
    this._state = nextArteryPanelState(state, E.CONTEXT_LOST);
  }

  _handleRestored() {
    if (this._state !== S.LOST) return;
    // Every GL object died with the old context. The browser will not list the element as changed,
    // so the dirty flag is what gets the pixels back.
    this._createGpu();
    this._dirty = true;
    this._state = nextArteryPanelState(this._state, E.CONTEXT_RESTORED);
  }
}
