// Artery SDK v0.6 — In-World HTML Panels, the browser-free half (`artery-html-core.js`)
// Everything `artery-html.js` needs that touches neither the DOM nor WebGL: the panel's lifecycle
// state machine, the feature gate, the upload decision, and the pure maths (0 heap allocs) that
// turn a column-major MVP into the 4x4 the browser hit-tests with. `artery-html.js` re-exports all
// of it, so games import from there. `pipelines/check-html-panel.mjs` runs it under Node.

export const ARTERY_PANEL_STATE = Object.freeze({
  UNSUPPORTED: 'unsupported', // API missing, switched off, or the panel gave up (see `reason`): overlay DOM
  PENDING: 'pending', // inside the canvas, waiting for its first painted snapshot
  HIDDEN: 'hidden', // the page hid the element, so the browser has no picture of it: nothing is drawn
  CONCEALED: 'concealed', // texture is current but nobody can see the panel: no hit testing, inert
  DRAWN: 'drawn', // drawn with its controls at rest: part of it is behind the camera plane
  LIVE: 'live', // drawn in the scene and interactive in place
  LOST: 'lost', // no usable WebGL context: the element is overlay DOM until the context is back
  DISPOSED: 'disposed',
});

export const ARTERY_PANEL_EVENT = Object.freeze({
  PAINTED: 'painted',
  HIDE: 'hide',
  EXPOSE: 'expose',
  CROSS: 'cross',
  CONCEAL: 'conceal',
  FAIL: 'fail',
  CONTEXT_LOST: 'context-lost',
  CONTEXT_RESTORED: 'context-restored',
  DISPOSE: 'dispose',
});

// Why the element is overlay DOM for good. `panel.reason` holds one while the state is UNSUPPORTED.
export const ARTERY_PANEL_REASON = Object.freeze({
  NONE: '',
  DISABLED: 'disabled', // `enabled: false`
  NO_API: 'no-api', // the browser or the context has no HTML-in-Canvas
  TOO_LARGE: 'too-large', // bigger than MAX_TEXTURE_SIZE in backing-store pixels
  NO_SNAPSHOT: 'no-snapshot', // on screen for 2 seconds of frames and the browser never painted it
  DETACHED: 'detached', // other code moved the element out of the canvas
});

export const ARTERY_PANEL_VIEW = Object.freeze({
  FRONT: 'front', // facing the camera with every corner in front of it
  CROSSING: 'crossing', // facing the camera with 1 to 3 corners at or behind the camera plane
  BACK: 'back', // turned away or edge-on
  BEHIND: 'behind', // every corner at or behind the camera plane
  OFFSCREEN: 'offscreen', // facing the camera but entirely outside the viewport
});

const S = ARTERY_PANEL_STATE;
const E = ARTERY_PANEL_EVENT;
const V = ARTERY_PANEL_VIEW;

// Every state that has the element in the canvas can lose the context, give up or be disposed.
const ARMED_EXITS = { [E.FAIL]: S.UNSUPPORTED, [E.CONTEXT_LOST]: S.LOST, [E.DISPOSE]: S.DISPOSED };

// Every legal move. Anything not listed keeps the current state, so a stray event can never
// resurrect a disposed panel or expose one that has no pixels yet.
const TRANSITIONS = Object.freeze({
  [S.UNSUPPORTED]: Object.freeze({ [E.DISPOSE]: S.DISPOSED }),
  [S.PENDING]: Object.freeze({ [E.PAINTED]: S.CONCEALED, ...ARMED_EXITS }),
  [S.HIDDEN]: Object.freeze({ [E.PAINTED]: S.CONCEALED, ...ARMED_EXITS }),
  [S.CONCEALED]: Object.freeze({ [E.EXPOSE]: S.LIVE, [E.CROSS]: S.DRAWN, [E.HIDE]: S.HIDDEN, ...ARMED_EXITS }),
  [S.DRAWN]: Object.freeze({ [E.EXPOSE]: S.LIVE, [E.CONCEAL]: S.CONCEALED, [E.HIDE]: S.HIDDEN, ...ARMED_EXITS }),
  [S.LIVE]: Object.freeze({ [E.CROSS]: S.DRAWN, [E.CONCEAL]: S.CONCEALED, [E.HIDE]: S.HIDDEN, ...ARMED_EXITS }),
  [S.LOST]: Object.freeze({ [E.CONTEXT_RESTORED]: S.PENDING, [E.FAIL]: S.UNSUPPORTED, [E.DISPOSE]: S.DISPOSED }),
  [S.DISPOSED]: Object.freeze({}),
});

export function nextArteryPanelState(state, event) {
  const row = TRANSITIONS[state];
  return (row && Object.hasOwn(row, event) && row[event]) || state;
}

// True while the element lives inside the canvas. In every other state it is overlay DOM.
export function isArteryPanelArmed(state) {
  return state === S.PENDING || state === S.HIDDEN || state === S.CONCEALED || state === S.DRAWN || state === S.LIVE;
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
  // The four corners in clip space, before any divide.
  const cx0 = ox - ax - bx;
  const cy0 = oy - ay - by;
  const cx1 = ox + ax - bx;
  const cy1 = oy + ay - by;
  const cx2 = ox + ax + bx;
  const cy2 = oy + ay + by;
  const cx3 = ox - ax + bx;
  const cy3 = oy - ay + by;
  const behind = (w0 <= W_EPSILON) + (w1 <= W_EPSILON) + (w2 <= W_EPSILON) + (w3 <= W_EPSILON);
  if (behind === 4) return V.BEHIND;
  if (behind > 0) {
    // A divide mirrors a corner that is behind the camera plane. So facing comes from the sign of
    // the homogeneous area of corners 0, 1, 2, and the viewport test stays in clip space.
    const facing = cx0 * (cy1 * w2 - cy2 * w1) - cy0 * (cx1 * w2 - cx2 * w1) + w0 * (cx1 * cy2 - cx2 * cy1);
    if (facing <= 0) return V.BACK;
    if (
      (cx0 < -w0 && cx1 < -w1 && cx2 < -w2 && cx3 < -w3) ||
      (cx0 > w0 && cx1 > w1 && cx2 > w2 && cx3 > w3) ||
      (cy0 < -w0 && cy1 < -w1 && cy2 < -w2 && cy3 < -w3) ||
      (cy0 > w0 && cy1 > w1 && cy2 > w2 && cy3 > w3)
    ) {
      return V.OFFSCREEN;
    }
    return V.CROSSING;
  }
  const x0 = cx0 / w0;
  const y0 = cy0 / w0;
  const x1 = cx1 / w1;
  const y1 = cy1 / w1;
  const x2 = cx2 / w2;
  const y2 = cy2 / w2;
  const x3 = cx3 / w3;
  const y3 = cy3 / w3;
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
