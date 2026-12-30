#!/usr/bin/env node
// Artery Engine — In-World HTML Panel Contract Check (`check-html-panel.mjs`)
// Runs the parts of `sdk/artery-html.js` that need no browser: the feature gate, the projective
// hit-test matrix (against the reference formula from the HTML-in-Canvas docs and against an
// independent corner projection), the view classifier, the lifecycle state machine, and the
// upload and geometry bookkeeping of `ArteryHtmlPanel` driven through a fake canvas and fake GL.

import {
  ARTERY_PANEL_EVENT,
  ARTERY_PANEL_STATE,
  ARTERY_PANEL_VIEW,
  ArteryHtmlPanel,
  classifyArteryPanelView,
  isArteryPanelEvent,
  nextArteryPanelState,
  shouldArteryPanelUpload,
  supportsHtmlInCanvas,
  writeArteryPanelMvp,
  writeArteryPanelTransform,
} from '../sdk/artery-html.js';

const S = ARTERY_PANEL_STATE;
const E = ARTERY_PANEL_EVENT;
const V = ARTERY_PANEL_VIEW;

let failures = 0;
let passes = 0;

function check(name, ok, detail = '') {
  if (ok) {
    passes++;
    console.log(`PASS ${name}`);
  } else {
    failures++;
    console.error(`FAIL ${name}${detail ? `: ${detail}` : ''}`);
  }
}

// Fake DOM nodes point at each other, so describe objects by name instead of serialising them.
function describe(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  return `[${value.kind || 'object'} ${value.id ?? '?'}]`;
}

function eq(name, actual, expected) {
  check(name, actual === expected, actual === expected ? '' : `expected ${describe(expected)}, got ${describe(actual)}`);
}

// ---------------------------------------------------------------- column-major 4x4 helpers
function mul(a, b) {
  const out = new Float64Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) sum += a[k * 4 + r] * b[c * 4 + k];
      out[c * 4 + r] = sum;
    }
  }
  return out;
}
const translate = (x, y, z) => new Float64Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]);
const scale = (x, y, z) => new Float64Array([x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1]);
function rotateY(a) {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return new Float64Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]);
}
function perspective(fovy, aspect, near, far) {
  const f = 1 / Math.tan(fovy / 2);
  const out = new Float64Array(16);
  out[0] = f / aspect;
  out[5] = f;
  out[10] = (far + near) / (near - far);
  out[11] = -1;
  out[14] = (2 * far * near) / (near - far);
  return out;
}
function apply(m, x, y, z, w) {
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12] * w,
    m[1] * x + m[5] * y + m[9] * z + m[13] * w,
    m[2] * x + m[6] * y + m[10] * z + m[14] * w,
    m[3] * x + m[7] * y + m[11] * z + m[15] * w,
  ];
}
const deg = (d) => (d * Math.PI) / 180;

// The matrix exactly as the HTML-in-Canvas docs build it with DOMMatrix:
//   toGLModel            = scale(1/w, -1/h, 1/h) · translate(-w/2, -h/2)
//   clipToCanvasViewport = translate(cw/2, ch/2) · scale(cw/2, -ch/2, ch/2)
//   canvasTransform      = clipToCanvasViewport · mvp · toGLModel
function referenceTransform(mvp, w, h, cw, ch) {
  const toGLModel = mul(scale(1 / w, -1 / h, 1 / h), translate(-w / 2, -h / 2, 0));
  const clipToCanvas = mul(translate(cw / 2, ch / 2, 0), scale(cw / 2, -ch / 2, ch / 2));
  return mul(clipToCanvas, mul(mvp, toGLModel));
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sceneMvp(yawDeg, { z = -3, x = 0, y = 0, w = 1.5, h = 1, aspect = 1.5 } = {}) {
  const vp = perspective(deg(50), aspect, 0.1, 100);
  return mul(vp, mul(translate(x, y, z), mul(rotateY(deg(yawDeg)), scale(w, h, 1))));
}

// ---------------------------------------------------------------- 1. feature gate
function fakeDocument(mode) {
  return {
    createElement() {
      const attrs = new Map();
      const canvas = {
        setAttribute: (k, v) => attrs.set(k, String(v)),
        getAttribute: (k) => (attrs.has(k) ? attrs.get(k) : null),
      };
      if (mode === 'supported') {
        Object.defineProperty(canvas, 'content', { get: () => (attrs.get('content') === 'drawable' ? 'drawable' : 'fallback') });
      } else if (mode === 'fallback-only') {
        Object.defineProperty(canvas, 'content', { get: () => 'fallback' });
      }
      return canvas;
    },
  };
}

eq('gate: no document (Node, workers) is unsupported', supportsHtmlInCanvas(undefined), false);
eq('gate: canvas without a reflected `content` attribute is unsupported', supportsHtmlInCanvas(fakeDocument('legacy')), false);
eq('gate: `content` that will not take "drawable" is unsupported', supportsHtmlInCanvas(fakeDocument('fallback-only')), false);
eq('gate: `content` reflecting "drawable" is supported', supportsHtmlInCanvas(fakeDocument('supported')), true);

// ---------------------------------------------------------------- 2. transform maths
{
  const rand = mulberry32(0xa27e7);
  let worst = 0;
  const out = new Float64Array(16);
  for (let i = 0; i < 400; i++) {
    const mvp = new Float64Array(16);
    for (let k = 0; k < 16; k++) mvp[k] = rand() * 8 - 4;
    const w = 40 + rand() * 900;
    const h = 40 + rand() * 700;
    const cw = 200 + rand() * 1800;
    const ch = 200 + rand() * 1200;
    writeArteryPanelTransform(out, mvp, w, h, cw, ch);
    const ref = referenceTransform(mvp, w, h, cw, ch);
    for (let k = 0; k < 16; k++) worst = Math.max(worst, Math.abs(out[k] - ref[k]) / (1 + Math.abs(ref[k])));
  }
  check('transform: matches the docs formula on 400 random matrices', worst < 1e-12, `worst relative error ${worst}`);

  // Independent route: element px -> quad -> clip -> NDC -> canvas px, perspective divide included.
  const mvp = sceneMvp(40);
  const w = 300;
  const h = 200;
  const cw = 600;
  const ch = 400;
  writeArteryPanelTransform(out, mvp, w, h, cw, ch);
  let worstPx = 0;
  for (const [ex, ey] of [[0, 0], [300, 0], [300, 200], [0, 200], [150, 100], [90, 80], [110, 125]]) {
    const viaMatrix = apply(out, ex, ey, 0, 1);
    const clip = apply(mvp, ex / w - 0.5, 0.5 - ey / h, 0, 1);
    const px = ((clip[0] / clip[3] + 1) / 2) * cw;
    const py = ((1 - clip[1] / clip[3]) / 2) * ch;
    worstPx = Math.max(worstPx, Math.abs(viaMatrix[0] / viaMatrix[3] - px), Math.abs(viaMatrix[1] / viaMatrix[3] - py));
  }
  check('transform: element corners land on the projected quad corners (perspective, yaw 40)', worstPx < 1e-9, `worst ${worstPx} px`);

  // Numbers measured in Chrome 159 with the docs' DOMMatrix code for this exact scene.
  const button = apply(out, 90, 80, 0, 1);
  check(
    'transform: reproduces the button centre Chrome hit-tested (264.887, 184.721)',
    Math.abs(button[0] / button[3] - 264.8872424035423) < 1e-6 && Math.abs(button[1] / button[3] - 184.7211841398176) < 1e-6,
    `got ${button[0] / button[3]}, ${button[1] / button[3]}`,
  );

  // A quad that exactly fills the viewport, drawn from an element the size of the canvas, is 1:1.
  writeArteryPanelTransform(out, scale(2, 2, 1), 640, 360, 640, 360);
  const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, out[10], 0, 0, 0, 0, 1];
  let identityError = 0;
  for (let k = 0; k < 16; k++) identityError = Math.max(identityError, Math.abs(out[k] - identity[k]));
  check('transform: full-viewport quad maps element pixels 1:1 onto canvas pixels', identityError < 1e-12, `error ${identityError}`);

  const vp = perspective(deg(50), 16 / 9, 0.1, 100);
  const expected = mul(vp, mul(translate(0.4, 1.2, -5), mul(rotateY(deg(33)), scale(2.2, 1.4, 1))));
  const composed = writeArteryPanelMvp(new Float64Array(16), vp, 0.4, 1.2, -5, deg(33), 2.2, 1.4);
  let mvpError = 0;
  for (let k = 0; k < 16; k++) mvpError = Math.max(mvpError, Math.abs(composed[k] - expected[k]));
  check('mvp: writeArteryPanelMvp equals vp * translate * rotateY * scale', mvpError < 1e-12, `error ${mvpError}`);

  const aliased = new Float64Array(vp);
  writeArteryPanelMvp(aliased, aliased, 0.4, 1.2, -5, deg(33), 2.2, 1.4);
  let aliasError = 0;
  for (let k = 0; k < 16; k++) aliasError = Math.max(aliasError, Math.abs(aliased[k] - expected[k]));
  check('mvp: safe when the output is the view-projection matrix itself', aliasError < 1e-12, `error ${aliasError}`);
}

// ---------------------------------------------------------------- 3. view classification
eq('view: facing the camera is FRONT', classifyArteryPanelView(sceneMvp(0)), V.FRONT);
eq('view: yaw 40 is FRONT', classifyArteryPanelView(sceneMvp(40)), V.FRONT);
eq('view: yaw -80 is still FRONT', classifyArteryPanelView(sceneMvp(-80)), V.FRONT);
eq('view: edge-on (yaw 90) is BACK', classifyArteryPanelView(sceneMvp(90)), V.BACK);
eq('view: yaw 150 is BACK', classifyArteryPanelView(sceneMvp(150)), V.BACK);
eq('view: yaw 180 is BACK', classifyArteryPanelView(sceneMvp(180)), V.BACK);
eq('view: a corner behind the camera plane is BEHIND', classifyArteryPanelView(sceneMvp(75, { z: -0.3 })), V.BEHIND);
eq('view: fully behind the camera is BEHIND', classifyArteryPanelView(sceneMvp(0, { z: 4 })), V.BEHIND);
eq('view: far off to the side is OFFSCREEN', classifyArteryPanelView(sceneMvp(0, { x: 40 })), V.OFFSCREEN);
eq('view: far above is OFFSCREEN', classifyArteryPanelView(sceneMvp(0, { y: 30 })), V.OFFSCREEN);
eq('view: half off the edge is still FRONT', classifyArteryPanelView(sceneMvp(0, { x: 2.1 })), V.FRONT);

// ---------------------------------------------------------------- 4. state machine
{
  const table = {
    [S.UNSUPPORTED]: { [E.DISPOSE]: S.DISPOSED },
    [S.PENDING]: { [E.PAINTED]: S.CONCEALED, [E.CONTEXT_LOST]: S.LOST, [E.DISPOSE]: S.DISPOSED },
    [S.CONCEALED]: { [E.EXPOSE]: S.LIVE, [E.CONTEXT_LOST]: S.LOST, [E.DISPOSE]: S.DISPOSED },
    [S.LIVE]: { [E.CONCEAL]: S.CONCEALED, [E.CONTEXT_LOST]: S.LOST, [E.DISPOSE]: S.DISPOSED },
    [S.LOST]: { [E.CONTEXT_RESTORED]: S.PENDING, [E.DISPOSE]: S.DISPOSED },
    [S.DISPOSED]: {},
  };
  let wrong = [];
  let pairs = 0;
  for (const state of Object.values(S)) {
    for (const event of Object.values(E)) {
      pairs++;
      const expected = table[state][event] || state;
      const actual = nextArteryPanelState(state, event);
      if (actual !== expected) wrong.push(`${state} + ${event} -> ${actual} (expected ${expected})`);
    }
  }
  check(`state: all ${pairs} state/event pairs follow the guarded table`, wrong.length === 0, wrong.join(', '));
  eq('state: a panel with no pixels cannot be exposed', nextArteryPanelState(S.PENDING, E.EXPOSE), S.PENDING);
  eq('state: a lost context cannot be exposed', nextArteryPanelState(S.LOST, E.EXPOSE), S.LOST);
  eq('state: disposed is final', nextArteryPanelState(S.DISPOSED, E.CONTEXT_RESTORED), S.DISPOSED);
  eq('state: unknown input keeps the current state', nextArteryPanelState(S.LIVE, 'nonsense'), S.LIVE);
}

// ---------------------------------------------------------------- 5. upload decision
{
  const el = { id: 'panel' };
  const other = { id: 'other' };
  eq('upload: clean panel, forced paint with nothing changed', shouldArteryPanelUpload(false, [], el), false);
  eq('upload: clean panel, a different element changed', shouldArteryPanelUpload(false, [other], el), false);
  eq('upload: clean panel, its element changed', shouldArteryPanelUpload(false, [other, el], el), true);
  eq('upload: dirty panel uploads even when the browser lists nothing', shouldArteryPanelUpload(true, [], el), true);
  eq('upload: missing list and clean panel', shouldArteryPanelUpload(false, undefined, el), false);
  const canvas = { id: 'gl' };
  eq('input: event on the canvas itself is world input', isArteryPanelEvent({ target: canvas }, canvas), false);
  eq('input: event that started on drawn page content is panel input', isArteryPanelEvent({ target: el }, canvas), true);
}

// ---------------------------------------------------------------- 6. ArteryHtmlPanel against fakes
function makeHost({ size = { width: 300, height: 200 } } = {}) {
  const calls = { requestPaint: 0, update: [], clear: 0, texImage2D: [], upload: [], deleted: 0 };
  const listeners = new Map();
  const attrs = new Map();
  const canvas = {
    width: 600,
    height: 400,
    clientWidth: 600,
    clientHeight: 400,
    children: [],
    size,
    throwOnSize: false,
    setAttribute: (k, v) => attrs.set(k, String(v)),
    getAttribute: (k) => (attrs.has(k) ? attrs.get(k) : null),
    get content() {
      return attrs.get('content') === 'drawable' ? 'drawable' : 'fallback';
    },
    appendChild(node) {
      if (node.parentNode) node.parentNode.removeChild(node);
      canvas.children.push(node);
      node.parentNode = canvas;
      node.nextSibling = null;
      return node;
    },
    removeChild(node) {
      canvas.children.splice(canvas.children.indexOf(node), 1);
      node.parentNode = null;
    },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener(type, fn) {
      if (listeners.has(type)) listeners.get(type).delete(fn);
    },
    dispatch(type, event = {}) {
      for (const fn of [...(listeners.get(type) || [])]) fn(event);
    },
    listenerCount: (type) => (listeners.get(type) || new Set()).size,
    requestPaint() {
      calls.requestPaint++;
    },
    getElementImageDefaultSize() {
      if (canvas.throwOnSize) {
        const err = new Error('No cached paint record for element.');
        err.name = 'InvalidStateError';
        throw err;
      }
      return { width: canvas.size.width, height: canvas.size.height };
    },
    updateElementGeometry(element, options) {
      calls.update.push({ element, options, transform: options.canvasTransform, copy: { ...options.canvasTransform }, preserve: options.preserveHitTestOrder === true });
    },
    clearElementGeometry() {
      calls.clear++;
    },
  };

  let nextId = 1;
  const state = { texture: null, program: null, vao: null, buffer: null, flipY: false, premultiply: false, lost: false };
  const gl = {
    canvas,
    state,
    TEXTURE_2D: 0x0de1,
    TEXTURE_BINDING_2D: 0x8069,
    CURRENT_PROGRAM: 0x8b8d,
    VERTEX_ARRAY_BINDING: 0x85b5,
    ARRAY_BUFFER_BINDING: 0x8894,
    ARRAY_BUFFER: 0x8892,
    UNPACK_FLIP_Y_WEBGL: 0x9240,
    UNPACK_PREMULTIPLY_ALPHA_WEBGL: 0x9241,
    RGBA8: 0x8058,
    SRGB8_ALPHA8: 0x8c43,
    RGBA: 0x1908,
    UNSIGNED_BYTE: 0x1401,
    LINK_STATUS: 0x8b82,
    getParameter(p) {
      if (p === gl.TEXTURE_BINDING_2D) return state.texture;
      if (p === gl.CURRENT_PROGRAM) return state.program;
      if (p === gl.VERTEX_ARRAY_BINDING) return state.vao;
      if (p === gl.ARRAY_BUFFER_BINDING) return state.buffer;
      if (p === gl.UNPACK_FLIP_Y_WEBGL) return state.flipY;
      if (p === gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL) return state.premultiply;
      return null;
    },
    pixelStorei(p, v) {
      if (p === gl.UNPACK_FLIP_Y_WEBGL) state.flipY = !!v;
      if (p === gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL) state.premultiply = !!v;
    },
    createTexture: () => ({ kind: 'texture', id: nextId++ }),
    bindTexture: (_t, tex) => {
      state.texture = tex;
    },
    texParameteri() {},
    texImage2D(_target, _level, format, w, h) {
      calls.texImage2D.push({ format, w, h, texture: state.texture });
    },
    texElementSubImage2D(_target, _level, _x, _y, element) {
      if (gl.throwOnUpload) throw new Error('No cached paint record for element.');
      calls.upload.push({ element, texture: state.texture, flipY: state.flipY, premultiply: state.premultiply });
    },
    createShader: () => ({ kind: 'shader' }),
    shaderSource() {},
    compileShader() {},
    deleteShader() {},
    createProgram: () => ({ kind: 'program', id: nextId++ }),
    attachShader() {},
    linkProgram() {},
    getProgramParameter: () => true,
    getProgramInfoLog: () => '',
    getUniformLocation: (_p, name) => ({ name }),
    useProgram: (p) => {
      state.program = p;
    },
    uniform1i() {},
    uniform1f() {},
    uniformMatrix4fv() {},
    createVertexArray: () => ({ kind: 'vao', id: nextId++ }),
    bindVertexArray: (v) => {
      state.vao = v;
    },
    createBuffer: () => ({ kind: 'buffer', id: nextId++ }),
    bindBuffer: (_t, b) => {
      state.buffer = b;
    },
    bufferData() {},
    enableVertexAttribArray() {},
    vertexAttribPointer() {},
    activeTexture() {},
    enable() {},
    blendFunc() {},
    drawArrays() {
      calls.draws = (calls.draws || 0) + 1;
    },
    deleteTexture() {
      calls.deleted++;
    },
    deleteProgram() {
      calls.deleted++;
    },
    deleteVertexArray() {
      calls.deleted++;
    },
    deleteBuffer() {
      calls.deleted++;
    },
    isContextLost: () => state.lost,
  };

  const overlay = {
    children: [],
    removeChild(node) {
      overlay.children.splice(overlay.children.indexOf(node), 1);
      node.parentNode = null;
    },
    insertBefore(node, ref) {
      if (node.parentNode) node.parentNode.removeChild(node);
      const at = ref ? overlay.children.indexOf(ref) : overlay.children.length;
      overlay.children.splice(at, 0, node);
      node.parentNode = overlay;
      node.nextSibling = ref || null;
    },
  };
  const sibling = { id: 'sibling', parentNode: overlay, nextSibling: null };
  const elementAttrs = new Map();
  const element = {
    id: 'terminal',
    inert: false,
    offsetWidth: 300,
    offsetHeight: 200,
    parentNode: overlay,
    nextSibling: sibling,
    ownerDocument: fakeDocument('supported'),
    setAttribute: (k, v) => elementAttrs.set(k, String(v)),
    removeAttribute: (k) => elementAttrs.delete(k),
    hasAttribute: (k) => elementAttrs.has(k),
  };
  overlay.children.push(element, sibling);
  return { canvas, gl, calls, element, overlay, sibling };
}

const FRONT = sceneMvp(40);
const FRONT_MOVED = sceneMvp(25);
const BACK = sceneMvp(150);

{
  // Fallback path: the gate is forced off, so nothing about the page may change.
  const host = makeHost();
  const panel = new ArteryHtmlPanel(host.gl, host.element, { enabled: false });
  eq('fallback: forced off reports UNSUPPORTED', panel.state, S.UNSUPPORTED);
  eq('fallback: element stays where the game put it', host.element.parentNode, host.overlay);
  eq('fallback: element is not marked drawable', host.element.hasAttribute('drawable'), false);
  eq('fallback: element stays interactive overlay DOM', host.element.inert, false);
  eq('fallback: canvas is not opted in', host.canvas.getAttribute('content'), null);
  eq('fallback: no paint listener is attached', host.canvas.listenerCount('paint'), 0);
  eq('fallback: update() is a no-op', panel.update(FRONT), S.UNSUPPORTED);
  eq('fallback: draw() draws nothing', panel.draw(), false);
  eq('fallback: no browser calls were made', host.calls.requestPaint + host.calls.update.length + host.calls.clear, 0);
  panel.dispose();
  eq('fallback: dispose leaves the element alone', host.element.parentNode, host.overlay);
}

{
  const host = makeHost();
  host.element.ownerDocument = fakeDocument('legacy');
  const panel = new ArteryHtmlPanel(host.gl, host.element);
  eq('fallback: a browser without the API reports UNSUPPORTED', panel.state, S.UNSUPPORTED);
  eq('fallback: and keeps the overlay in place', host.element.parentNode, host.overlay);
}

{
  const host = makeHost();
  delete host.gl.texElementSubImage2D;
  const panel = new ArteryHtmlPanel(host.gl, host.element);
  eq('fallback: a context without texElementSubImage2D reports UNSUPPORTED', panel.state, S.UNSUPPORTED);
}

{
  const host = makeHost();
  const { canvas, gl, calls, element } = host;
  // The host renderer keeps its own unpack state and bindings. The panel must hand them back.
  gl.state.flipY = true;
  const hostTexture = { kind: 'texture', id: 'host' };
  const hostProgram = { kind: 'program', id: 'host' };
  gl.state.texture = hostTexture;
  gl.state.program = hostProgram;

  let uploadsSeen = 0;
  const panel = new ArteryHtmlPanel(gl, element, { onUpload: () => uploadsSeen++ });
  eq('boot: supported browser starts PENDING', panel.state, S.PENDING);
  eq('boot: canvas opted in with content="drawable"', canvas.getAttribute('content'), 'drawable');
  eq('boot: element moved into the canvas', element.parentNode, canvas);
  eq('boot: element marked drawable', element.hasAttribute('drawable'), true);
  eq('boot: element is inert until it is seen', element.inert, true);
  eq('boot: host program binding restored', gl.state.program, hostProgram);
  eq('boot: host texture binding restored', gl.state.texture, hostTexture);

  panel.update(FRONT);
  panel.update(FRONT);
  eq('dirty: requestPaint() is re-armed every frame while an upload is owed', calls.requestPaint, 2);
  eq('dirty: nothing is hit-testable before the first pixels', calls.update.length, 0);
  eq('dirty: draw() draws nothing before the first pixels', panel.draw(), false);

  canvas.dispatch('paint', { changedElements: [] });
  eq('dirty: a forced paint with an empty list still uploads', calls.upload.length, 1);
  eq('dirty: storage allocated once', calls.texImage2D.length, 1);
  eq('dirty: storage sized from getElementImageDefaultSize', `${calls.texImage2D[0].w}x${calls.texImage2D[0].h}`, '300x200');
  eq('dirty: upload ran unflipped', calls.upload[0].flipY, false);
  eq('dirty: upload ran premultiplied', calls.upload[0].premultiply, true);
  eq('dirty: host UNPACK_FLIP_Y_WEBGL restored', gl.state.flipY, true);
  eq('dirty: host UNPACK_PREMULTIPLY_ALPHA_WEBGL restored', gl.state.premultiply, false);
  eq('dirty: host texture binding restored after upload', gl.state.texture, hostTexture);
  eq('dirty: onUpload fired', uploadsSeen, 1);
  eq('state: first pixels move PENDING to CONCEALED', panel.state, S.CONCEALED);

  panel.update(FRONT);
  eq('dirty: requestPaint() stops once the upload landed', calls.requestPaint, 2);
  eq('state: a front-facing panel goes LIVE', panel.state, S.LIVE);
  eq('live: element becomes interactive', element.inert, false);
  eq('live: geometry registered once', calls.update.length, 1);
  eq('live: first registration takes the top of the hit order', calls.update[0].preserve, false);
  const ref = referenceTransform(FRONT, 300, 200, 600, 400);
  const keys = ['m11', 'm12', 'm13', 'm14', 'm21', 'm22', 'm23', 'm24', 'm31', 'm32', 'm33', 'm34', 'm41', 'm42', 'm43', 'm44'];
  let geoError = 0;
  // The panel keeps the MVP in a Float32Array for the uniform, so compare at float precision.
  for (let k = 0; k < 16; k++) geoError = Math.max(geoError, Math.abs(calls.update[0].copy[keys[k]] - ref[k]) / (1 + Math.abs(ref[k])));
  check('live: DOMMatrixInit sent to the browser matches the docs formula', geoError < 1e-5, `relative error ${geoError}`);
  eq('live: draw() draws the quad', panel.draw(), true);

  panel.update(FRONT);
  panel.update(FRONT);
  eq('live: a camera at rest makes zero geometry calls', calls.update.length, 1);

  panel.update(FRONT_MOVED);
  eq('live: a moved panel updates geometry once', calls.update.length, 2);
  eq('live: later updates keep the hit order', calls.update[1].preserve, true);
  eq('live: the same matrix object is reused every frame', calls.update[1].transform, calls.update[0].transform);
  panel.update(FRONT);
  eq('live: the same options object is reused every frame', calls.update[2].options, calls.update[1].options);

  canvas.dispatch('paint', { changedElements: [] });
  eq('clean: forced paint with nothing changed does not upload', calls.upload.length, 1);
  canvas.dispatch('paint', { changedElements: [{ id: 'someone-else' }] });
  eq('clean: another element changing does not upload', calls.upload.length, 1);
  canvas.dispatch('paint', { changedElements: [element] });
  eq('clean: the element changing uploads', calls.upload.length, 2);
  eq('clean: same size reuses the storage', calls.texImage2D.length, 1);

  canvas.size = { width: 599.5, height: 400 };
  canvas.dispatch('paint', { changedElements: [element] });
  eq('resize: a new snapshot size re-allocates once', calls.texImage2D.length, 2);
  eq('resize: fractional sizes round up', `${calls.texImage2D[1].w}x${calls.texImage2D[1].h}`, '600x400');
  canvas.dispatch('paint', { changedElements: [element] });
  eq('resize: and then holds', calls.texImage2D.length, 2);

  // The host resizes its backing store (a new window size or pixel ratio) and the browser stays
  // silent about it. The panel has to notice on its own and ask for a fresh snapshot.
  const askedBeforeResize = calls.requestPaint;
  panel.update(FRONT);
  eq('backing store: a steady canvas asks for nothing', calls.requestPaint, askedBeforeResize);
  canvas.width = 1200;
  canvas.height = 800;
  canvas.size = { width: 1200, height: 800 };
  panel.update(FRONT);
  eq('backing store: a resized canvas re-arms requestPaint()', calls.requestPaint, askedBeforeResize + 1);
  const uploadsBeforeResize = calls.upload.length;
  canvas.dispatch('paint', { changedElements: [] });
  eq('backing store: uploads though the browser lists nothing', calls.upload.length, uploadsBeforeResize + 1);
  eq('backing store: storage re-allocated at the new scale', `${calls.texImage2D[calls.texImage2D.length - 1].w}x${calls.texImage2D[calls.texImage2D.length - 1].h}`, '1200x800');
  panel.update(FRONT);
  panel.update(FRONT);
  eq('backing store: and then asks for nothing more', calls.requestPaint, askedBeforeResize + 1);

  panel.update(BACK);
  eq('back-face: panel is CONCEALED', panel.state, S.CONCEALED);
  eq('back-face: view reports BACK', panel.view, V.BACK);
  eq('back-face: geometry cleared', calls.clear, 1);
  eq('back-face: element is inert', element.inert, true);
  eq('back-face: draw() draws nothing', panel.draw(), false);
  panel.update(BACK);
  eq('back-face: staying turned away makes no further calls', calls.clear, 1);

  const before = calls.update.length;
  panel.update(FRONT);
  eq('front again: panel is LIVE', panel.state, S.LIVE);
  eq('front again: geometry registered again', calls.update.length, before + 1);
  eq('front again: as a first registration', calls.update[before].preserve, false);
  eq('front again: element is interactive', element.inert, false);

  panel.visible = false;
  panel.update(FRONT);
  eq('hidden: a hidden panel is CONCEALED', panel.state, S.CONCEALED);
  eq('hidden: geometry cleared', calls.clear, 2);
  eq('hidden: element is inert', element.inert, true);
  panel.visible = true;
  panel.update(FRONT);
  eq('hidden: showing it again goes LIVE', panel.state, S.LIVE);

  // A display:none element has no snapshot. One failed attempt, then wait for the browser.
  canvas.throwOnSize = true;
  panel.invalidate();
  const asked = calls.requestPaint;
  panel.update(FRONT);
  eq('no snapshot: invalidate() re-arms requestPaint()', calls.requestPaint, asked + 1);
  const uploadsBefore = calls.upload.length;
  canvas.dispatch('paint', { changedElements: [] });
  eq('no snapshot: the upload is skipped without throwing', calls.upload.length, uploadsBefore);
  panel.update(FRONT);
  panel.update(FRONT);
  eq('no snapshot: the panel does not spin on requestPaint()', calls.requestPaint, asked + 1);
  canvas.throwOnSize = false;
  canvas.dispatch('paint', { changedElements: [element] });
  eq('no snapshot: uploads again when the browser lists the element', calls.upload.length, uploadsBefore + 1);

  // Context loss and restore.
  const textureBeforeLoss = panel.texture;
  const clearsBefore = calls.clear;
  gl.state.lost = true;
  canvas.dispatch('webglcontextlost', {});
  eq('lost: panel is LOST', panel.state, S.LOST);
  eq('lost: geometry cleared', calls.clear, clearsBefore + 1);
  eq('lost: element is inert', element.inert, true);
  const askedWhileLost = calls.requestPaint;
  panel.update(FRONT);
  eq('lost: no paint is requested while the context is gone', calls.requestPaint, askedWhileLost);
  eq('lost: draw() draws nothing', panel.draw(), false);
  canvas.dispatch('paint', { changedElements: [element] });
  eq('lost: paints are ignored', calls.upload.length, uploadsBefore + 1);

  gl.state.lost = false;
  canvas.dispatch('webglcontextrestored', {});
  eq('restored: panel is PENDING again', panel.state, S.PENDING);
  check('restored: a new texture was created', panel.texture !== textureBeforeLoss);
  panel.update(FRONT);
  eq('restored: the dirty flag re-arms requestPaint()', calls.requestPaint, askedWhileLost + 1);
  const allocationsBefore = calls.texImage2D.length;
  // The browser reports nothing changed after a restore. Only the dirty flag brings pixels back.
  canvas.dispatch('paint', { changedElements: [] });
  eq('restored: re-uploads on an empty changedElements list', calls.upload.length, uploadsBefore + 2);
  eq('restored: storage allocated for the new texture', calls.texImage2D.length, allocationsBefore + 1);
  eq('restored: upload went to the new texture', calls.upload[calls.upload.length - 1].texture, panel.texture);
  panel.update(FRONT);
  eq('restored: panel is LIVE again', panel.state, S.LIVE);
  eq('restored: element is interactive again', element.inert, false);

  panel.dispose();
  eq('dispose: panel is DISPOSED', panel.state, S.DISPOSED);
  eq('dispose: element handed back to its overlay parent', element.parentNode, host.overlay);
  eq('dispose: in its original position', host.overlay.children.indexOf(element), 0);
  eq('dispose: drawable removed', element.hasAttribute('drawable'), false);
  eq('dispose: element is interactive overlay DOM again', element.inert, false);
  eq('dispose: paint listener removed', canvas.listenerCount('paint'), 0);
  eq('dispose: context listeners removed', canvas.listenerCount('webglcontextlost') + canvas.listenerCount('webglcontextrestored'), 0);
  eq('dispose: GL objects released', calls.deleted, 4);
  const uploadsAtDispose = calls.upload.length;
  canvas.dispatch('paint', { changedElements: [element] });
  eq('dispose: later paints do nothing', calls.upload.length, uploadsAtDispose);
  eq('dispose: update() is a no-op', panel.update(FRONT), S.DISPOSED);
}

{
  // sRGB storage for hosts that render in linear space.
  const host = makeHost();
  const panel = new ArteryHtmlPanel(host.gl, host.element, { srgb: true });
  panel.update(FRONT);
  host.canvas.dispatch('paint', { changedElements: [host.element] });
  eq('srgb: storage uses SRGB8_ALPHA8 when asked', host.calls.texImage2D[0].format, host.gl.SRGB8_ALPHA8);
}

if (failures > 0) {
  console.error(`\nArtery HTML Panel Check FAILED: ${failures} of ${passes + failures} checks.`);
  process.exit(1);
}
console.log(`\nArtery HTML Panel Check PASSED: ${passes} checks (feature gate, transform maths, view, state machine, upload and geometry bookkeeping).`);
