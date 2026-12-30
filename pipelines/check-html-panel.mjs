#!/usr/bin/env node
// Artery Engine — In-World HTML Panel Contract Check (`check-html-panel.mjs`)
// Runs the parts of `sdk/artery-html.js` that need no browser: the feature gate, the projective
// hit-test matrix (against the reference formula from the HTML-in-Canvas docs and against an
// independent corner projection), the view classifier, the lifecycle state machine, and the
// upload and geometry bookkeeping of `ArteryHtmlPanel` driven through a fake canvas and fake GL.
// `check-html-panel-lifecycle.mjs` covers the ways a panel hands its element back.

import {
  ARTERY_PANEL_EVENT,
  ARTERY_PANEL_REASON,
  ARTERY_PANEL_STATE,
  ARTERY_PANEL_VIEW,
  ArteryHtmlPanel,
  classifyArteryPanelView,
  isArteryPanelArmed,
  isArteryPanelEvent,
  nextArteryPanelState,
  shouldArteryPanelUpload,
  supportsHtmlInCanvas,
  writeArteryPanelMvp,
  writeArteryPanelTransform,
} from '../sdk/artery-html.js';
import {
  apply,
  createReporter,
  deg,
  fakeDocument,
  installClock,
  makeHost,
  mul,
  mulberry32,
  perspective,
  referenceTransform,
  rotateY,
  scale,
  sceneMvp,
  translate,
} from './html-panel-kit.mjs';

const S = ARTERY_PANEL_STATE;
const E = ARTERY_PANEL_EVENT;
const R = ARTERY_PANEL_REASON;
const V = ARTERY_PANEL_VIEW;
const { check, eq, finish } = createReporter();
installClock();

// ---------------------------------------------------------------- 1. feature gate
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
eq('view: fully behind the camera is BEHIND', classifyArteryPanelView(sceneMvp(0, { z: 4 })), V.BEHIND);
eq('view: far off to the side is OFFSCREEN', classifyArteryPanelView(sceneMvp(0, { x: 40 })), V.OFFSCREEN);
eq('view: far above is OFFSCREEN', classifyArteryPanelView(sceneMvp(0, { y: 30 })), V.OFFSCREEN);
eq('view: half off the edge is still FRONT', classifyArteryPanelView(sceneMvp(0, { x: 2.1 })), V.FRONT);
// A panel the camera stands beside: one edge is behind the camera plane, the rest is in view.
eq('view: a facing panel with a corner behind the camera plane is CROSSING', classifyArteryPanelView(sceneMvp(75, { z: -0.3 })), V.CROSSING);
eq('view: the same panel turned the other way is CROSSING too', classifyArteryPanelView(sceneMvp(-75, { z: -0.3 })), V.CROSSING);
eq('view: its back face is BACK, corner behind or not', classifyArteryPanelView(sceneMvp(105, { z: -0.3 })), V.BACK);
eq('view: crossing the plane far outside the viewport is OFFSCREEN', classifyArteryPanelView(sceneMvp(80, { z: -0.3, x: -30, w: 12 })), V.OFFSCREEN);
// One for each side of the viewport: the part in front of the camera is past that side, and the
// part behind the camera sits close to the view axis, where a wrong sign in the test would show.
eq('view: crossing and wholly past the right edge is OFFSCREEN', classifyArteryPanelView(sceneMvp(-145.4, { x: 3.1, z: 1, w: 7.046 })), V.OFFSCREEN);
eq('view: crossing and wholly past the left edge is OFFSCREEN', classifyArteryPanelView(sceneMvp(145.4, { x: -3.1, z: 1, w: 7.046 })), V.OFFSCREEN);
eq('view: crossing and wholly above the top edge is OFFSCREEN', classifyArteryPanelView(sceneMvp(74.1, { x: -1, z: 2.5, y: 2, w: 7.28 })), V.OFFSCREEN);
eq('view: crossing and wholly below the bottom edge is OFFSCREEN', classifyArteryPanelView(sceneMvp(74.1, { x: -1, z: 2.5, y: -2, w: 7.28 })), V.OFFSCREEN);
eq('view: the same panel at eye level is in view, so CROSSING', classifyArteryPanelView(sceneMvp(74.1, { x: -1, z: 2.5, w: 7.28 })), V.CROSSING);
{
  // Ground truth with no projection at all. The camera is at the origin, the quad's normal is
  // (sin yaw, 0, cos yaw), and its front is seen when the camera is on the normal's side.
  const rand = mulberry32(0xc0551);
  let crossing = 0;
  const wrong = [];
  for (let i = 0; i < 4000; i++) {
    const yaw = rand() * 360 - 180;
    const x = rand() * 3 - 1.5;
    const z = rand() * 3 - 1.5;
    const w = 0.5 + rand() * 3;
    const mvp = sceneMvp(yaw, { x, z, w });
    let behind = 0;
    for (const [qx, qy] of [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]]) {
      if (apply(mvp, qx, qy, 0, 1)[3] <= 1e-5) behind++;
    }
    if (behind === 0 || behind === 4) continue;
    const side = -(Math.sin(deg(yaw)) * x + Math.cos(deg(yaw)) * z);
    if (Math.abs(side) < 1e-3) continue; // edge-on within float noise: either answer is fine
    crossing++;
    const got = classifyArteryPanelView(mvp);
    const facing = got === V.CROSSING || got === V.OFFSCREEN;
    if (got === V.FRONT || got === V.BEHIND || facing !== side > 0) wrong.push(`yaw ${yaw.toFixed(1)} x ${x.toFixed(2)} z ${z.toFixed(2)} w ${w.toFixed(2)} -> ${got}`);
  }
  check(`view: facing is right for ${crossing} random panels that straddle the camera plane`, crossing > 500 && wrong.length === 0, wrong.slice(0, 3).join(' | '));
}

// ---------------------------------------------------------------- 4. state machine
{
  const exits = { [E.FAIL]: S.UNSUPPORTED, [E.CONTEXT_LOST]: S.LOST, [E.DISPOSE]: S.DISPOSED };
  const table = {
    [S.UNSUPPORTED]: { [E.DISPOSE]: S.DISPOSED },
    [S.PENDING]: { [E.PAINTED]: S.CONCEALED, ...exits },
    [S.HIDDEN]: { [E.PAINTED]: S.CONCEALED, ...exits },
    [S.CONCEALED]: { [E.EXPOSE]: S.LIVE, [E.CROSS]: S.DRAWN, [E.HIDE]: S.HIDDEN, ...exits },
    [S.DRAWN]: { [E.EXPOSE]: S.LIVE, [E.CONCEAL]: S.CONCEALED, [E.HIDE]: S.HIDDEN, ...exits },
    [S.LIVE]: { [E.CROSS]: S.DRAWN, [E.CONCEAL]: S.CONCEALED, [E.HIDE]: S.HIDDEN, ...exits },
    [S.LOST]: { [E.CONTEXT_RESTORED]: S.PENDING, [E.FAIL]: S.UNSUPPORTED, [E.DISPOSE]: S.DISPOSED },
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
  eq('state: a hidden panel cannot be exposed', nextArteryPanelState(S.HIDDEN, E.EXPOSE), S.HIDDEN);
  eq('state: a lost context cannot be exposed', nextArteryPanelState(S.LOST, E.EXPOSE), S.LOST);
  eq('state: a panel that gave up stays overlay DOM when the context comes back', nextArteryPanelState(S.UNSUPPORTED, E.CONTEXT_RESTORED), S.UNSUPPORTED);
  eq('state: disposed is final', nextArteryPanelState(S.DISPOSED, E.CONTEXT_RESTORED), S.DISPOSED);
  eq('state: unknown input keeps the current state', nextArteryPanelState(S.LIVE, 'nonsense'), S.LIVE);
  eq('state: an inherited property name is not an event', nextArteryPanelState(S.LIVE, 'constructor'), S.LIVE);
  const armed = Object.values(S).filter(isArteryPanelArmed).sort().join(' ');
  eq('state: the element is in the canvas in exactly five states', armed, [S.PENDING, S.HIDDEN, S.CONCEALED, S.DRAWN, S.LIVE].sort().join(' '));
  eq('reason: five reasons, all different', new Set(Object.values(R)).size, 5);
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
const FRONT = sceneMvp(40);
const FRONT_MOVED = sceneMvp(25);
const BACK = sceneMvp(150);

{
  // Fallback path: the gate is forced off, so nothing about the page may change.
  const host = makeHost();
  const panel = new ArteryHtmlPanel(host.gl, host.element, { enabled: false });
  eq('fallback: forced off reports UNSUPPORTED', panel.state, S.UNSUPPORTED);
  eq('fallback: and says it was switched off', panel.reason, R.DISABLED);
  eq('fallback: it is not in the scene', panel.inScene, false);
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
  eq('fallback: and says the API is missing', panel.reason, R.NO_API);
  eq('fallback: no context listeners are attached', host.canvas.listenerCount('webglcontextlost') + host.canvas.listenerCount('webglcontextrestored'), 0);
  panel.dispose();
  eq('fallback: dispose is quiet', panel.state, S.DISPOSED);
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
  eq('boot: no reason to report', panel.reason, R.NONE);
  eq('boot: the element is in the scene', panel.inScene, true);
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
  eq('no snapshot: the panel stops drawing its last picture', panel.state, S.HIDDEN);
  panel.update(FRONT);
  panel.update(FRONT);
  eq('no snapshot: the panel does not spin on requestPaint()', calls.requestPaint, asked + 1);
  canvas.throwOnSize = false;
  canvas.dispatch('paint', { changedElements: [element] });
  eq('no snapshot: uploads again when the browser lists the element', calls.upload.length, uploadsBefore + 1);
  panel.update(FRONT);
  eq('no snapshot: and is LIVE again', panel.state, S.LIVE);

  // Context loss and restore.
  const textureBeforeLoss = panel.texture;
  const clearsBefore = calls.clear;
  gl.state.lost = true;
  canvas.dispatch('webglcontextlost', {});
  eq('lost: panel is LOST', panel.state, S.LOST);
  eq('lost: geometry cleared', calls.clear, clearsBefore + 1);
  eq('lost: the element is overlay DOM again, controls and all', element.parentNode === host.overlay && element.inert === false, true);
  const askedWhileLost = calls.requestPaint;
  panel.update(FRONT);
  eq('lost: no paint is requested while the context is gone', calls.requestPaint, askedWhileLost);
  eq('lost: draw() draws nothing', panel.draw(), false);
  canvas.dispatch('paint', { changedElements: [element] });
  eq('lost: paints are ignored', calls.upload.length, uploadsBefore + 1);

  gl.state.lost = false;
  canvas.dispatch('webglcontextrestored', {});
  eq('restored: panel is PENDING again', panel.state, S.PENDING);
  eq('restored: the element is back in the canvas', element.parentNode, canvas);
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

  const deletedBefore = calls.deleted;
  panel.dispose();
  eq('dispose: panel is DISPOSED', panel.state, S.DISPOSED);
  eq('dispose: element handed back to its overlay parent', element.parentNode, host.overlay);
  eq('dispose: in its original position', host.overlay.children.indexOf(element), 0);
  eq('dispose: drawable removed', element.hasAttribute('drawable'), false);
  eq('dispose: element is interactive overlay DOM again', element.inert, false);
  eq('dispose: paint listener removed', canvas.listenerCount('paint'), 0);
  eq('dispose: context listeners removed', canvas.listenerCount('webglcontextlost') + canvas.listenerCount('webglcontextrestored'), 0);
  eq('dispose: GL objects released', calls.deleted, deletedBefore + 4);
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

finish('Artery HTML Panel Check', 'feature gate, transform maths, view, state machine, upload and geometry bookkeeping');
