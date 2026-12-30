// Artery SDK v0.6 — In-World HTML Panels (`artery-html.js`)
// Draws a live page element (text, a form, buttons, links) onto a quad inside the WebGL2 scene with
// the browser's HTML-in-Canvas API, and keeps it clickable, focusable and readable by assistive tech
// exactly where it is drawn.
//
// Provides:
//   1. `supportsHtmlInCanvas()` — the feature gate. Browsers without the API keep today's behaviour:
//      the element stays ordinary overlay DOM where the game put it, and the panel does nothing.
//   2. `writeArteryPanelMvp`, `writeArteryPanelTransform`, `classifyArteryPanelView` — pure maths with
//      0 heap allocs that turn a column-major MVP into the 4x4 the browser hit-tests with. These and
//      the state machine live in `artery-html-core.js` and are re-exported from here.
//   3. `ArteryHtmlPanel` — owns one texture, uploads the element only when it repainted (or after a
//      resize or context loss), syncs hit-test geometry once per frame, and takes the element out of
//      hit testing, focus order and the accessibility tree while nobody can see it. Whenever it
//      cannot draw the element (a lost context, an element too big for one texture, a first
//      snapshot that never comes, other code moving it) it is overlay DOM again, controls and all.
//
// Verified on Chrome 159 (Metal). Any browser without the API takes the overlay fallback.

import {
  ARTERY_PANEL_EVENT,
  ARTERY_PANEL_REASON,
  ARTERY_PANEL_STATE,
  ARTERY_PANEL_VIEW,
  classifyArteryPanelView,
  isArteryPanelArmed,
  nextArteryPanelState,
  shouldArteryPanelUpload,
  supportsHtmlInCanvas,
  writeArteryPanelTransform,
} from './artery-html-core.js?v=71acdb901f';

export * from './artery-html-core.js?v=71acdb901f';

const S = ARTERY_PANEL_STATE;
const E = ARTERY_PANEL_EVENT;
const R = ARTERY_PANEL_REASON;
const V = ARTERY_PANEL_VIEW;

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

const PENDING_LIMIT_MS = 2000; // a first snapshot normally lands within a frame or two
const HIDDEN_POLL_MS = 1000;
const WATCH_STEP_MS = 100; // the most one frame adds to those clocks, so a background tab cannot run them out
const PAINTABLE = Object.freeze({ visibilityProperty: true, contentVisibilityAuto: true });

// `moveBefore` keeps focus, selection and field values across the move. It throws for nodes that
// are not in the document, and older browsers do not have it.
function moveNode(parent, node, before) {
  try {
    parent.moveBefore(node, before);
  } catch {
    parent.insertBefore(node, before);
  }
}

export class ArteryHtmlPanel {
  // `element` is ordinary DOM the game already shows as an overlay. When the API is there the panel
  // moves it into the canvas and draws it in the scene. When it is not, nothing is touched.
  // Options: `enabled` (false forces the overlay fallback), `visible`, `srgb` (store as
  // SRGB8_ALPHA8 for linear pipelines), `onUpload(panel)` (new pixels landed) and `onChange(panel)`
  // (the panel changed on its own: new pixels, an element the page hid, a context lost or
  // restored, a fallback to the overlay). A render-on-demand host draws again from `onChange`.
  constructor(gl, element, opts = {}) {
    this.gl = gl;
    this.canvas = gl.canvas;
    this.element = element;
    this.visible = opts.visible !== false;
    this.opacity = 1;
    this.onUpload = typeof opts.onUpload === 'function' ? opts.onUpload : null;
    this.onChange = null;
    this.reason = R.NONE;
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
    this._probe = false;
    this._geometryStale = true;
    this._registered = false;
    this._canvasW = 0;
    this._canvasH = 0;
    this._gridW = 0;
    this._gridH = 0;
    this._maxTexture = 0;
    this._waited = 0;
    this._tick = 0;
    this._expected = false; // the browser had every reason to paint the element last frame
    this._mvp = new Float32Array(16);
    this._next = new Float64Array(16);
    this._sent = new Float64Array(16);
    this._transform = { m11: 1, m12: 0, m13: 0, m14: 0, m21: 0, m22: 1, m23: 0, m24: 0, m31: 0, m32: 0, m33: 1, m34: 0, m41: 0, m42: 0, m43: 0, m44: 1 };
    this._geometryFirst = { canvasTransform: this._transform };
    // After the first registration, keep the hit order stable so two overlapping panels do not
    // swap places every frame.
    this._geometryKeep = { canvasTransform: this._transform, preserveHitTestOrder: true };
    this._home = null;
    this._wasInert = false;
    this._refocus = null;
    this._resizeObserver = null;
    this._mutationObserver = null;
    this._program = null;
    this._vao = null;
    this._buffer = null;
    this._uMVP = null;
    this._uOpacity = null;

    const canvas = this.canvas;
    this._doc = opts.document || (element && element.ownerDocument) || globalThis.document;
    const hasApi =
      !!canvas &&
      typeof canvas.appendChild === 'function' &&
      typeof canvas.updateElementGeometry === 'function' &&
      typeof gl.texElementSubImage2D === 'function' &&
      supportsHtmlInCanvas(this._doc);
    this._state = S.UNSUPPORTED;
    if (opts.enabled === false || !hasApi) {
      this.reason = opts.enabled === false ? R.DISABLED : R.NO_API;
      return;
    }

    this._onPaint = (event) => this._handlePaint(event);
    this._onLost = () => this._handleLost();
    this._onRestored = () => this._handleRestored();
    this._onResize = () => this._measureCanvas();
    this._onMutate = () => this._handleMutation();
    canvas.addEventListener('webglcontextlost', this._onLost);
    canvas.addEventListener('webglcontextrestored', this._onRestored);
    // A panel starts with no context to draw on. With a live one it arms right away. Built while
    // the context is lost, it leaves the element alone and arms when the context is back.
    this._state = S.LOST;
    if (!gl.isContextLost()) this._arm();
    // Attached last, so nothing calls back into a host whose `panel` variable is not assigned yet.
    this.onChange = typeof opts.onChange === 'function' ? opts.onChange : null;
  }

  get state() {
    return this._state;
  }

  get supported() {
    return this._state !== S.UNSUPPORTED && this._state !== S.DISPOSED;
  }

  // True while the element lives in the canvas. False means it is overlay DOM and yours to lay out.
  get inScene() {
    return isArteryPanelArmed(this._state);
  }

  get interactive() {
    return this._state === S.LIVE;
  }

  // Ask for a fresh upload on the next frame, for a change the browser does not report.
  invalidate() {
    if (this.inScene) this._dirty = true;
  }

  // Call once per frame from the existing loop with the panel's column-major MVP.
  update(mvp) {
    const state = this._state;
    if (!isArteryPanelArmed(state)) return state;
    const m = this._mvp;
    for (let i = 0; i < 16; i++) m[i] = mvp[i];
    // The snapshot is measured in backing-store pixels, so a resized canvas needs a new upload. The
    // browser does not always say so: resizing inside requestAnimationFrame raised no `paint` for
    // the element on Chrome 159. Two integer reads per frame catch it.
    const canvas = this.canvas;
    if (canvas.width !== this._gridW || canvas.height !== this._gridH) {
      this._gridW = canvas.width;
      this._gridH = canvas.height;
      this._dirty = true;
    }
    const waiting = state === S.PENDING || state === S.HIDDEN;
    if (waiting && !this._watch(state)) return this._state;
    // `requestPaint()` is one-shot. Re-arm it here until the upload lands.
    if (this._dirty || this._probe) canvas.requestPaint();
    this.view = classifyArteryPanelView(m);
    if (!waiting) this._settle(state);
    if (this._state === S.LIVE) this._syncGeometry();
    return this._state;
  }

  // Draws the quad with premultiplied alpha. Leaves blending on, texture unit 0 active and its own
  // program bound, like every other Artery pass. Returns false when there is nothing to draw.
  draw() {
    if (this._state !== S.LIVE && this._state !== S.DRAWN) return false;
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
    // An unsupported panel never listened, or stopped listening when it gave up.
    if (state === S.UNSUPPORTED) return;
    if (isArteryPanelArmed(state)) this._disarm();
    this._unlisten();
  }

  // Moves the element into the canvas and builds the GL objects: at boot, and again each time a
  // lost context comes back.
  _arm() {
    const gl = this.gl;
    const canvas = this.canvas;
    const element = this.element;
    this._measureCanvas();
    this._maxTexture = gl.getParameter(gl.MAX_TEXTURE_SIZE) || 0;
    // The snapshot is measured in backing-store pixels. An element that cannot fit one texture is
    // declined here, before anything moves.
    const scale = this._canvasW > 0 ? canvas.width / this._canvasW : 1;
    if (this._tooLarge(element.offsetWidth * scale, element.offsetHeight * scale)) {
      this._fail(R.TOO_LARGE);
      return;
    }
    const active = this._doc ? this._doc.activeElement : null;
    // Someone typing in the overlay keeps their place: focus goes back once the panel is live.
    this._refocus = active && typeof element.contains === 'function' && element.contains(active) ? active : null;
    this._home = { parent: element.parentNode, next: element.nextSibling };
    this._wasInert = element.inert === true;
    // Opting in after the WebGL2 context exists works, so the game's markup does not have to change.
    if (canvas.getAttribute('content') !== 'drawable') canvas.setAttribute('content', 'drawable');
    // Inert until it is actually seen: no clicks, no Tab stop and no screen-reader entry for
    // something that has no pixels on screen yet.
    element.inert = true;
    element.setAttribute('drawable', '');
    moveNode(canvas, element, null);
    canvas.addEventListener('paint', this._onPaint);
    if (typeof ResizeObserver === 'function') {
      this._resizeObserver = new ResizeObserver(this._onResize);
      this._resizeObserver.observe(canvas);
    }
    if (typeof MutationObserver === 'function') {
      // Neither a change to the element's own attributes nor its removal has to raise a `paint`.
      this._mutationObserver = new MutationObserver(this._onMutate);
      this._mutationObserver.observe(element, { attributes: true });
      this._mutationObserver.observe(canvas, { childList: true });
    }
    this._createGpu();
    this._dirty = true;
    this._probe = false;
    this._waited = 0;
    this._tick = performance.now();
    this._expected = false;
    this._state = nextArteryPanelState(this._state, E.CONTEXT_RESTORED);
    this._changed();
  }

  // Hands the element back as overlay DOM, where the game had it, and lets go of everything else.
  _disarm() {
    const gl = this.gl;
    const canvas = this.canvas;
    const element = this.element;
    canvas.removeEventListener('paint', this._onPaint);
    if (this._resizeObserver) this._resizeObserver.disconnect();
    if (this._mutationObserver) this._mutationObserver.disconnect();
    this._resizeObserver = null;
    this._mutationObserver = null;
    this._unregister();
    element.removeAttribute('drawable');
    element.inert = this._wasInert;
    const home = this._home;
    if (element.parentNode === canvas) {
      if (home && home.parent) moveNode(home.parent, element, home.next && home.next.parentNode === home.parent ? home.next : null);
      // It came with no parent, so it leaves as a loose node and never as a hidden canvas child.
      else canvas.removeChild(element);
    }
    this._restoreFocus();
    // On a lost context these are no-ops: the objects died with it.
    gl.deleteTexture(this.texture);
    gl.deleteProgram(this._program);
    gl.deleteVertexArray(this._vao);
    gl.deleteBuffer(this._buffer);
    this.texture = null;
    this._program = null;
    this._vao = null;
    this._buffer = null;
    this.textureWidth = 0;
    this.textureHeight = 0;
  }

  // Gives up for good: the element is overlay DOM again and the panel reads as unsupported.
  _fail(reason) {
    const state = this._state;
    this._state = nextArteryPanelState(state, E.FAIL);
    if (this._state !== S.UNSUPPORTED) return;
    this.reason = reason;
    if (isArteryPanelArmed(state)) this._disarm();
    this._unlisten();
    this._changed();
  }

  // Runs after the element and the state are settled, never part-way through a change.
  _changed() {
    if (this.onChange) this.onChange(this);
  }

  _unlisten() {
    this.canvas.removeEventListener('webglcontextlost', this._onLost);
    this.canvas.removeEventListener('webglcontextrestored', this._onRestored);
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

  // PENDING and HIDDEN wait on the browser. Their clocks only run while frames are drawn. Returns
  // false when the panel gave up.
  _watch(state) {
    const now = performance.now();
    const step = Math.min(WATCH_STEP_MS, now - this._tick);
    this._tick = now;
    if (state === S.HIDDEN) {
      // Something may have shown it again without an event. Ask once a second for as long as it takes.
      this._waited += step;
      if (this._waited >= HIDDEN_POLL_MS) {
        this._waited = 0;
        this._dirty = true;
      }
      return true;
    }
    // Time only counts while the browser should be painting the element. The clock starts over in
    // the frame the page shows it, and that frame asks for a paint, in case nothing else does.
    const expected = this._rendered();
    if (expected && !this._expected) this._dirty = true;
    this._expected = expected;
    this._waited = expected ? this._waited + step : 0;
    if (this._waited < PENDING_LIMIT_MS) return true;
    // On screen all this time and the browser never painted it. Overlay DOM always works.
    this._fail(R.NO_SNAPSHOT);
    return false;
  }

  // False while the page hides the element (display, visibility, content-visibility) or the tab is
  // in the background. No picture is expected then, however long it takes.
  _rendered() {
    const element = this.element;
    if (this._doc && this._doc.visibilityState === 'hidden') return false;
    if (typeof element.checkVisibility === 'function') return element.checkVisibility(PAINTABLE);
    return element.offsetWidth > 0 && element.offsetHeight > 0;
  }

  _handleMutation() {
    if (this.element.parentNode !== this.canvas) {
      // Other code moved it: a flat mode, a framework re-ordering its nodes. It stays where that
      // code put it, with its controls working, and this panel is done.
      this._fail(R.DETACHED);
      return;
    }
    // An attribute may have hidden it (`visibility: hidden` raises no `paint` in Chrome), or it left
    // and came back. The next paint tells whether there still is a picture.
    this._probe = true;
    this._geometryStale = true;
  }

  _tooLarge(width, height) {
    return this._maxTexture > 0 && (width > this._maxTexture || height > this._maxTexture);
  }

  _handlePaint(event) {
    const state = this._state;
    if (!isArteryPanelArmed(state)) return;
    this._probe = false;
    const waiting = state === S.PENDING || state === S.HIDDEN;
    let w = 0;
    let h = 0;
    try {
      const size = this.canvas.getElementImageDefaultSize(this.element);
      w = Math.ceil(size.width);
      h = Math.ceil(size.height);
    } catch {
      // No snapshot: the page hid the element, or the browser has not painted it yet.
    }
    if (!(w >= 1 && h >= 1)) {
      // One attempt per request. The browser lists the element in `changedElements` again the
      // moment it can paint, so there is no reason to spin. Chrome raises this paint in the same
      // frame a `hidden` or `display: none` element goes away, so the next frame draws nothing.
      this._dirty = false;
      if (!waiting) this._hide();
      return;
    }
    if (this._tooLarge(w, h)) {
      this._fail(R.TOO_LARGE);
      return;
    }
    if (!waiting && !shouldArteryPanelUpload(this._dirty, event.changedElements, this.element)) return;
    this._dirty = false;
    if (!this._upload(w, h)) {
      if (!waiting) this._hide();
      return;
    }
    if (waiting) this._state = nextArteryPanelState(state, E.PAINTED);
    if (this.onUpload) this.onUpload(this);
    this._changed();
  }

  _upload(w, h) {
    const gl = this.gl;
    const element = this.element;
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
    return true;
  }

  // Where a painted panel belongs this frame: LIVE in plain view, DRAWN while it crosses the camera
  // plane (the browser cannot hit-test that, so its controls rest), CONCEALED when nobody sees it.
  _settle(state) {
    const view = this.view;
    const target = !this.visible ? S.CONCEALED : view === V.FRONT ? S.LIVE : view === V.CROSSING ? S.DRAWN : S.CONCEALED;
    // Focus only goes back to a panel that comes up in plain view.
    if (target !== S.LIVE) this._refocus = null;
    if (target === state) return;
    this._state = nextArteryPanelState(state, target === S.LIVE ? E.EXPOSE : target === S.DRAWN ? E.CROSS : E.CONCEAL);
    const element = this.element;
    if (target === S.LIVE) {
      element.inert = false;
      this._geometryStale = true;
      this._restoreFocus();
    } else if (state === S.LIVE) {
      // Clearing geometry stops clicks. `inert` also drops keyboard focus and the Tab stop, so
      // nobody types into a form on the far side of a wall.
      this._unregister();
      element.inert = true;
    }
  }

  // Arming took focus away until the first picture. Give it back, unless the player moved on.
  _restoreFocus() {
    const refocus = this._refocus;
    this._refocus = null;
    if (!refocus) return;
    const active = this._doc.activeElement;
    if (!active || active === this._doc.body || active === refocus) refocus.focus({ preventScroll: true });
  }

  // The browser has no picture of the element any more. Stop drawing the old one and wait.
  _hide() {
    this._state = nextArteryPanelState(this._state, E.HIDE);
    this._unregister();
    this.element.inert = true;
    this._waited = 0;
    this._tick = performance.now();
    this._changed();
  }

  _unregister() {
    if (!this._registered) return;
    // An element that already left the canvas took its geometry with it.
    if (this.element.parentNode === this.canvas) this.canvas.clearElementGeometry(this.element);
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
    if (!isArteryPanelArmed(state)) return;
    this._state = nextArteryPanelState(state, E.CONTEXT_LOST);
    // The canvas shows nothing now. Back in the overlay, the controls work until it returns.
    this._disarm();
    this._changed();
  }

  _handleRestored() {
    // Every GL object died with the old context, and the browser will not list the element as
    // changed. Arming again builds them and sets the dirty flag that gets the pixels back.
    if (this._state === S.LOST && !this.gl.isContextLost()) this._arm();
  }
}
