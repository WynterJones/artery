#!/usr/bin/env node
// Artery Engine — In-World HTML Panel Lifecycle Check (`check-html-panel-lifecycle.mjs`)
// Every way `ArteryHtmlPanel` stops drawing an element and what happens to the element then: the
// page hides it, the WebGL context is lost (or was never there), the panel is disposed, part of it
// goes behind the camera plane, the first snapshot never comes, it outgrows one texture, or other
// code moves it. Also what a host hears through `onChange`. Driven through the fakes in `html-panel-kit.mjs`, with the
// frame clock moved by hand.

import { ARTERY_PANEL_REASON, ARTERY_PANEL_STATE, ARTERY_PANEL_VIEW, ArteryHtmlPanel } from '../sdk/artery-html.js';
import { createReporter, installClock, installMutationObserver, makeHost, sceneMvp } from './html-panel-kit.mjs';

const S = ARTERY_PANEL_STATE;
const R = ARTERY_PANEL_REASON;
const V = ARTERY_PANEL_VIEW;
const { check, eq, finish } = createReporter();
const clock = installClock();
const observers = installMutationObserver();

const FRONT = sceneMvp(40);
const BACK = sceneMvp(150);
const CROSSING = sceneMvp(75, { z: -0.3 });
const FRAME_MS = 16;

function frames(panel, mvp, count) {
  for (let i = 0; i < count; i++) {
    clock.now += FRAME_MS;
    panel.update(mvp);
  }
  return panel.state;
}

// A panel that has its first pixels and faces the camera.
function livePanel(options) {
  const host = makeHost(options);
  const panel = new ArteryHtmlPanel(host.gl, host.element);
  frames(panel, FRONT, 1);
  host.canvas.dispatch('paint', { changedElements: [] });
  frames(panel, FRONT, 1);
  return { host, panel };
}

const isOverlay = (host) => host.element.parentNode === host.overlay && host.overlay.children.indexOf(host.element) === 0;

// ---------------------------------------------------------------- 1. the page hides the element
{
  const { host, panel } = livePanel();
  const { canvas, calls, element } = host;
  eq('hide: starts LIVE', panel.state, S.LIVE);
  const uploads = calls.upload.length;
  const clears = calls.clear;

  // What Chrome does in the frame an element gets `hidden` or `display: none`: a paint that does not
  // list the element, and no snapshot behind it.
  canvas.throwOnSize = true;
  canvas.dispatch('paint', { changedElements: [] });
  eq('hide: a paint with no snapshot makes the panel HIDDEN', panel.state, S.HIDDEN);
  eq('hide: draw() draws nothing, so no ghost is left in the scene', panel.draw(), false);
  eq('hide: nothing was uploaded', calls.upload.length, uploads);
  eq('hide: geometry cleared', calls.clear, clears + 1);
  eq('hide: element is inert', element.inert, true);
  eq('hide: the element stays in the canvas', element.parentNode, canvas);
  eq('hide: still supported and in the scene', panel.supported && panel.inScene, true);

  const asked = calls.requestPaint;
  frames(panel, FRONT, 62);
  eq('hide: 992 ms of frames ask the browser for nothing', calls.requestPaint, asked);
  frames(panel, FRONT, 1);
  eq('hide: at one second it asks once, in case the element came back without an event', calls.requestPaint, asked + 1);
  canvas.dispatch('paint', { changedElements: [] });
  const askedAfterPoll = calls.requestPaint;
  frames(panel, FRONT, 30);
  eq('hide: one answer per poll, no spinning', calls.requestPaint, askedAfterPoll);
  eq('hide: a hidden panel never gives up', frames(panel, FRONT, 2000), S.HIDDEN);

  canvas.throwOnSize = false;
  canvas.dispatch('paint', { changedElements: [element] });
  eq('show: the paint that lists the element uploads it', calls.upload.length, uploads + 1);
  eq('show: pixels are back, nobody has looked yet', panel.state, S.CONCEALED);
  eq('show: storage was kept, not allocated again', calls.texImage2D.length, 1);
  eq('show: the next frame is LIVE', frames(panel, FRONT, 1), S.LIVE);
  eq('show: element is interactive again', element.inert, false);
  eq('show: draw() draws', panel.draw(), true);

  // Shown again by something that raises no paint for it (content-visibility on a parent).
  canvas.throwOnSize = true;
  canvas.dispatch('paint', { changedElements: [] });
  canvas.throwOnSize = false;
  frames(panel, FRONT, 70);
  canvas.dispatch('paint', { changedElements: [] });
  eq('show: the poll brings it back though the browser lists nothing', panel.state, S.CONCEALED);

  // `visibility: hidden` raises no paint in Chrome. A change to the element's own attributes does.
  frames(panel, FRONT, 1);
  const watcher = observers.at(-1);
  eq('visibility: the element is watched for attribute changes', watcher.targets.get(element)?.attributes, true);
  const askedBefore = calls.requestPaint;
  watcher.callback([]);
  frames(panel, FRONT, 1);
  eq('visibility: an attribute change asks for one paint', calls.requestPaint, askedBefore + 1);
  canvas.throwOnSize = true;
  canvas.dispatch('paint', { changedElements: [] });
  eq('visibility: that paint finds no snapshot and the panel is HIDDEN', panel.state, S.HIDDEN);
  frames(panel, FRONT, 5);
  eq('visibility: and it asks only once', calls.requestPaint, askedBefore + 1);

  // Any paint that finds a picture again brings a hidden panel back, whether or not the browser
  // lists the element and with no poll due.
  canvas.throwOnSize = false;
  canvas.dispatch('paint', { changedElements: [] });
  eq('show: a hidden panel takes the first paint that has a picture, listed or not', panel.state, S.CONCEALED);
  frames(panel, FRONT, 1);

  // The texture upload itself can refuse the element too.
  host.gl.throwOnUpload = true;
  canvas.dispatch('paint', { changedElements: [element] });
  eq('hide: a refused upload counts as no picture', panel.state, S.HIDDEN);
  host.gl.throwOnUpload = false;
  panel.dispose();
  eq('hide: dispose from HIDDEN hands the element back', isOverlay(host) && element.inert === false, true);
}

{
  // Turned away, then hidden: the same rule, and no DOM calls it does not need.
  const { host, panel } = livePanel();
  frames(panel, BACK, 1);
  const clears = host.calls.clear;
  host.canvas.throwOnSize = true;
  host.canvas.dispatch('paint', { changedElements: [] });
  eq('hide: a concealed panel becomes HIDDEN too', panel.state, S.HIDDEN);
  eq('hide: with no geometry left to clear', host.calls.clear, clears);
}

{
  // Hidden when the panel is built (a closed menu). It waits as long as it takes.
  const host = makeHost();
  host.canvas.throwOnSize = true;
  host.element.rendered = false;
  const panel = new ArteryHtmlPanel(host.gl, host.element);
  frames(panel, FRONT, 1);
  host.canvas.dispatch('paint', { changedElements: [] });
  eq('boot hidden: stays PENDING', panel.state, S.PENDING);
  eq('boot hidden: 30 seconds of frames later it is still waiting', frames(panel, FRONT, 1900), S.PENDING);
  host.element.rendered = true;
  host.canvas.throwOnSize = false;
  host.canvas.dispatch('paint', { changedElements: [host.element] });
  eq('boot hidden: shown, it uploads', panel.state, S.CONCEALED);
  eq('boot hidden: and goes LIVE', frames(panel, FRONT, 1), S.LIVE);
}

{
  // The menu opens at any moment, however long it was closed. The wait for a picture starts then.
  let gaveUp = 0;
  let asked = 0;
  for (let closed = 1; closed <= 260; closed++) {
    const host = makeHost();
    host.canvas.throwOnSize = true;
    host.element.rendered = false;
    const panel = new ArteryHtmlPanel(host.gl, host.element);
    frames(panel, FRONT, 1);
    host.canvas.dispatch('paint', { changedElements: [] });
    frames(panel, FRONT, closed);
    host.element.rendered = true;
    const before = host.calls.requestPaint;
    if (frames(panel, FRONT, 124) !== S.PENDING) gaveUp++;
    if (host.calls.requestPaint > before) asked++;
  }
  eq('boot hidden: opened after 1 to 260 frames, it never gives up early', gaveUp, 0);
  eq('boot hidden: and each time the opening asks for a paint', asked, 260);

  // On screen for a while, hidden for a moment, shown again: that is a new wait, not the rest of the
  // old one. A paint with no picture is answered once, not every frame.
  const host = makeHost();
  host.canvas.throwOnSize = true;
  const panel = new ArteryHtmlPanel(host.gl, host.element);
  frames(panel, FRONT, 1);
  host.canvas.dispatch('paint', { changedElements: [] });
  const quiet = host.calls.requestPaint;
  frames(panel, FRONT, 99);
  eq('boot: waiting on screen does not spin', host.calls.requestPaint, quiet);
  host.element.rendered = false;
  frames(panel, FRONT, 1);
  host.element.rendered = true;
  eq('boot hidden: hidden for one frame, the 2 seconds start over', frames(panel, FRONT, 124), S.PENDING);
  eq('boot hidden: and then they do run out', frames(panel, FRONT, 1), S.UNSUPPORTED);
  eq('boot hidden: visibility and skipped content-visibility both count as hidden', host.calls.visibility.visibilityProperty && host.calls.visibility.contentVisibilityAuto, true);
}

// ---------------------------------------------------------------- 2. a first snapshot that never comes
{
  const host = makeHost();
  const { canvas, calls, element } = host;
  canvas.throwOnSize = true;
  const panel = new ArteryHtmlPanel(host.gl, element);
  eq('watchdog: one second of frames is not enough to give up', frames(panel, FRONT, 60), S.PENDING);
  // A background tab draws no frames. However long it sleeps, one frame adds 100 ms at most.
  clock.now += 60000;
  eq('watchdog: a minute in a background tab does not run the clock out', frames(panel, FRONT, 1), S.PENDING);
  host.doc.visibilityState = 'hidden';
  eq('watchdog: a hidden document never counts as a failure', frames(panel, FRONT, 300), S.PENDING);
  host.doc.visibilityState = 'visible';
  eq('watchdog: on screen for 2 seconds of frames with no snapshot, it gives up', frames(panel, FRONT, 130), S.UNSUPPORTED);
  eq('watchdog: and says why', panel.reason, R.NO_SNAPSHOT);
  eq('watchdog: the element is overlay DOM again, in its place', isOverlay(host), true);
  eq('watchdog: interactive, not drawable', element.inert === false && element.hasAttribute('drawable') === false, true);
  eq('watchdog: supported and inScene are false', panel.supported || panel.inScene, false);
  eq('watchdog: GL objects released', calls.deleted, 4);
  eq('watchdog: every listener is gone', canvas.listenerCount('paint') + canvas.listenerCount('webglcontextlost') + canvas.listenerCount('webglcontextrestored'), 0);
  eq('watchdog: the attribute watcher is off', observers.at(-1).targets.size, 0);
  const asked = calls.requestPaint;
  eq('watchdog: update() is a no-op now', frames(panel, FRONT, 3), S.UNSUPPORTED);
  eq('watchdog: and asks for nothing', calls.requestPaint, asked);
  eq('watchdog: draw() draws nothing', panel.draw(), false);
  canvas.dispatch('webglcontextrestored', {});
  eq('watchdog: a restored context does not bring it back', panel.state, S.UNSUPPORTED);
  panel.dispose();
  eq('watchdog: dispose afterwards is quiet', panel.state === S.DISPOSED && isOverlay(host), true);
}

{
  // The clock starts when the wait starts and counts each frame at its real length.
  const host = makeHost();
  host.canvas.throwOnSize = true;
  const panel = new ArteryHtmlPanel(host.gl, host.element);
  eq('watchdog: 124 frames of 16 ms are 1984 ms, still waiting', frames(panel, FRONT, 124), S.PENDING);
  const asked = host.calls.requestPaint;
  eq('watchdog: frame 125 makes 2000 ms and ends it', frames(panel, FRONT, 1), S.UNSUPPORTED);
  eq('watchdog: the frame that gives up asks the browser for nothing more', host.calls.requestPaint, asked);
}

{
  // A browser without checkVisibility(): the layout box answers instead.
  const host = makeHost();
  delete host.element.checkVisibility;
  host.canvas.throwOnSize = true;
  host.element.offsetWidth = 0;
  host.element.offsetHeight = 0;
  const panel = new ArteryHtmlPanel(host.gl, host.element);
  eq('watchdog: no box means hidden on purpose', frames(panel, FRONT, 400), S.PENDING);
  host.element.offsetWidth = 300;
  host.element.offsetHeight = 200;
  eq('watchdog: with a box and no snapshot it gives up', frames(panel, FRONT, 130), S.UNSUPPORTED);
}

// ---------------------------------------------------------------- 3. bigger than one texture
{
  const host = makeHost({ maxTexture: 4096 });
  host.element.offsetHeight = 4097;
  const panel = new ArteryHtmlPanel(host.gl, host.element);
  eq('too large: declined when it is built', panel.state, S.UNSUPPORTED);
  eq('too large: with the reason', panel.reason, R.TOO_LARGE);
  eq('too large: the element never moved', isOverlay(host) && host.calls.moves + host.calls.inserts === 0, true);
  eq('too large: not inert, not drawable', host.element.inert === false && host.element.hasAttribute('drawable') === false, true);
  eq('too large: the canvas was not opted in', host.canvas.getAttribute('content'), null);
  eq('too large: no GL object was created', host.calls.created, 0);
  eq('too large: no listener is left', host.canvas.listenerCount('paint') + host.canvas.listenerCount('webglcontextlost') + host.canvas.listenerCount('webglcontextrestored'), 0);
}

{
  // The snapshot is in backing-store pixels: at 2x a 2100 px element needs 4200.
  const host = makeHost({ maxTexture: 4096 });
  host.canvas.width = 1200;
  host.canvas.height = 800;
  host.element.offsetHeight = 2100;
  eq('too large: the backing-store scale counts', new ArteryHtmlPanel(host.gl, host.element).reason, R.TOO_LARGE);
  const fits = makeHost({ maxTexture: 4096 });
  fits.element.offsetHeight = 4096;
  eq('too large: exactly the limit fits', new ArteryHtmlPanel(fits.gl, fits.element).state, S.PENDING);
}

{
  // Width counts as much as height, before the move and after.
  const wide = makeHost({ maxTexture: 4096 });
  wide.element.offsetWidth = 4097;
  eq('too large: a too-wide element is declined when it is built', new ArteryHtmlPanel(wide.gl, wide.element).reason, R.TOO_LARGE);
  const { host, panel } = livePanel({ maxTexture: 4096 });
  host.canvas.size = { width: 4097, height: 200 };
  host.canvas.dispatch('paint', { changedElements: [host.element] });
  eq('too large: growing too wide while live ends as overlay DOM', panel.reason === R.TOO_LARGE && isOverlay(host), true);
}

{
  // It grows past the limit later (a long log). The paint that reports the new size ends it.
  const { host, panel } = livePanel({ maxTexture: 4096 });
  const uploads = host.calls.upload.length;
  host.canvas.size = { width: 300, height: 4096.5 };
  host.canvas.dispatch('paint', { changedElements: [host.element] });
  eq('too large: outgrowing the limit while live ends as overlay DOM', panel.state, S.UNSUPPORTED);
  eq('too large: reason', panel.reason, R.TOO_LARGE);
  eq('too large: nothing was uploaded at that size', host.calls.upload.length, uploads);
  eq('too large: the element is back in its place and interactive', isOverlay(host) && host.element.inert === false, true);
  eq('too large: draw() draws nothing', panel.draw(), false);
}

// ---------------------------------------------------------------- 4. the WebGL context is lost
{
  const { host, panel } = livePanel();
  const { canvas, gl, calls, element, doc, input } = host;
  doc.activeElement = input; // the player is typing in the terminal
  const clears = calls.clear;
  const moves = calls.moves;
  gl.state.lost = true;
  canvas.dispatch('webglcontextlost', {});
  eq('lost: panel is LOST', panel.state, S.LOST);
  eq('lost: the element is overlay DOM again, in its place', isOverlay(host), true);
  eq('lost: its controls work: not inert, not drawable', element.inert === false && element.hasAttribute('drawable') === false, true);
  eq('lost: it moved with moveBefore, which keeps focus and the typed text', calls.moves === moves + 1 && calls.inserts === 0, true);
  eq('lost: geometry cleared', calls.clear, clears + 1);
  eq('lost: the paint listener is off', canvas.listenerCount('paint'), 0);
  eq('lost: still waiting for the context', canvas.listenerCount('webglcontextrestored'), 1);
  eq('lost: supported, but not in the scene', panel.supported === true && panel.inScene === false, true);
  const asked = calls.requestPaint;
  eq('lost: update() changes nothing', frames(panel, FRONT, 200), S.LOST);
  eq('lost: and asks for nothing', calls.requestPaint, asked);
  eq('lost: draw() draws nothing', panel.draw(), false);

  // A host that never calls preventDefault() gets no restore. The overlay just keeps working.
  canvas.dispatch('webglcontextrestored', {});
  eq('lost: a restore event while the context is still gone changes nothing', panel.state, S.LOST);

  // The game re-lays-out its overlay while the context is gone.
  host.overlay.appendChild(element);
  calls.inserts = 0;
  gl.state.lost = false;
  canvas.dispatch('webglcontextrestored', {});
  eq('restored: panel is PENDING', panel.state, S.PENDING);
  eq('restored: the element is back in the canvas', element.parentNode, canvas);
  eq('restored: inert until it is seen, and drawable', element.inert === true && element.hasAttribute('drawable'), true);
  eq('restored: new GL objects', calls.created > 0 && panel.texture !== null, true);
  doc.activeElement = doc.body; // what `inert` does to focus
  frames(panel, FRONT, 1);
  canvas.dispatch('paint', { changedElements: [] });
  eq('restored: LIVE again', frames(panel, FRONT, 1), S.LIVE);
  eq('restored: focus went back to the field the player was typing in', calls.focus.length === 1 && doc.activeElement === input, true);
  eq('restored: without scrolling the page', calls.focus[0] && calls.focus[0].preventScroll, true);
  frames(panel, BACK, 1);
  frames(panel, FRONT, 1);
  eq('restored: focus is given back once, not on every later turn', calls.focus.length, 1);
  panel.dispose();
  eq('restored: dispose puts the element where the game last had it', element.parentNode === host.overlay && host.overlay.children.indexOf(element) === 1, true);
}

{
  // Given back once, then forgotten: a player who clicks away keeps it that way.
  const { host, panel } = livePanel();
  host.doc.activeElement = host.input;
  host.gl.state.lost = true;
  host.canvas.dispatch('webglcontextlost', {});
  host.gl.state.lost = false;
  host.canvas.dispatch('webglcontextrestored', {});
  host.doc.activeElement = host.doc.body;
  frames(panel, FRONT, 1);
  host.canvas.dispatch('paint', { changedElements: [] });
  frames(panel, FRONT, 1);
  eq('restored: the field has focus again', host.doc.activeElement, host.input);
  host.doc.activeElement = host.doc.body;
  panel.dispose();
  eq('restored: disposing the panel later does not grab it', host.calls.focus.length, 1);
}

{
  // Focus is only given back to someone who is still waiting for it.
  const { host, panel } = livePanel();
  host.doc.activeElement = host.input;
  host.gl.state.lost = true;
  host.canvas.dispatch('webglcontextlost', {});
  host.gl.state.lost = false;
  host.canvas.dispatch('webglcontextrestored', {});
  host.doc.activeElement = { kind: 'node', id: 'pause-menu' };
  frames(panel, FRONT, 1);
  host.canvas.dispatch('paint', { changedElements: [] });
  frames(panel, FRONT, 1);
  eq('restored: a player who moved on keeps their focus', host.calls.focus.length, 0);
}

{
  // And never into a terminal that came back facing away.
  const { host, panel } = livePanel();
  host.doc.activeElement = host.input;
  host.gl.state.lost = true;
  host.canvas.dispatch('webglcontextlost', {});
  host.gl.state.lost = false;
  host.canvas.dispatch('webglcontextrestored', {});
  host.doc.activeElement = host.doc.body;
  frames(panel, BACK, 1);
  host.canvas.dispatch('paint', { changedElements: [] });
  frames(panel, BACK, 1);
  eq('restored: facing away it is CONCEALED', panel.state, S.CONCEALED);
  frames(panel, FRONT, 1);
  eq('restored: turning back later does not grab focus', host.calls.focus.length, 0);
}

{
  // A wait that a lost context cut short starts over when the context is back.
  const host = makeHost();
  host.canvas.throwOnSize = true;
  const panel = new ArteryHtmlPanel(host.gl, host.element);
  frames(panel, FRONT, 100);
  host.gl.state.lost = true;
  host.canvas.dispatch('webglcontextlost', {});
  host.gl.state.lost = false;
  host.canvas.dispatch('webglcontextrestored', {});
  eq('restored: the first-snapshot clock starts over', frames(panel, FRONT, 100), S.PENDING);
  eq('restored: and still runs out after 2 seconds of frames', frames(panel, FRONT, 25), S.UNSUPPORTED);
}

{
  // Someone is typing when the panel is torn down before its first picture. `inert` blurred the
  // field, so each way out has to give the focus back.
  const typing = () => {
    const host = makeHost();
    host.canvas.throwOnSize = true;
    host.doc.activeElement = host.input;
    const panel = new ArteryHtmlPanel(host.gl, host.element);
    host.doc.activeElement = host.doc.body; // what `inert` does to focus
    frames(panel, FRONT, 1);
    return { host, panel };
  };
  const gotItBack = ({ host }) => isOverlay(host) && host.doc.activeElement === host.input && host.calls.focus.length === 1 && host.calls.focus[0].preventScroll === true;

  const lost = typing();
  lost.host.gl.state.lost = true;
  lost.host.canvas.dispatch('webglcontextlost', {});
  eq('pending: a context lost before the first picture gives focus back', gotItBack(lost), true);

  const stuck = typing();
  frames(stuck.panel, FRONT, 125);
  eq('pending: so does giving up after 2 seconds', stuck.panel.reason === R.NO_SNAPSHOT && gotItBack(stuck), true);

  const disposed = typing();
  disposed.panel.dispose();
  eq('pending: and dispose()', gotItBack(disposed), true);

  const elsewhere = typing();
  elsewhere.host.doc.activeElement = { kind: 'node', id: 'pause-menu' };
  elsewhere.panel.dispose();
  eq('pending: but not to a player who moved on', elsewhere.host.calls.focus.length, 0);
}

// ---------------------------------------------------------------- 5. built while the context is lost
{
  const host = makeHost();
  const { canvas, gl, calls, element } = host;
  gl.state.lost = true;
  let panel = null;
  let threw = '';
  try {
    panel = new ArteryHtmlPanel(gl, element);
  } catch (error) {
    threw = String(error);
  }
  check('lost at boot: the constructor does not throw', panel !== null, threw);
  eq('lost at boot: panel is LOST', panel.state, S.LOST);
  eq('lost at boot: the element was never touched', isOverlay(host) && element.inert === false && element.hasAttribute('drawable') === false, true);
  eq('lost at boot: nothing moved', calls.moves + calls.inserts, 0);
  eq('lost at boot: no GL object was asked for', calls.created, 0);
  eq('lost at boot: the canvas was not opted in', canvas.getAttribute('content'), null);
  eq('lost at boot: update() and draw() are no-ops', frames(panel, FRONT, 3) === S.LOST && panel.draw() === false, true);
  gl.state.lost = false;
  canvas.dispatch('webglcontextrestored', {});
  eq('lost at boot: it arms when the context arrives', panel.state === S.PENDING && element.parentNode === canvas, true);
  frames(panel, FRONT, 1);
  canvas.dispatch('paint', { changedElements: [] });
  eq('lost at boot: and goes LIVE', frames(panel, FRONT, 1), S.LIVE);

  const second = makeHost();
  second.gl.state.lost = true;
  const never = new ArteryHtmlPanel(second.gl, second.element);
  never.dispose();
  eq('lost at boot: dispose before any context leaves the element alone', isOverlay(second) && second.calls.moves + second.calls.inserts === 0, true);
  eq('lost at boot: and removes its listeners', second.canvas.listenerCount('webglcontextlost') + second.canvas.listenerCount('webglcontextrestored'), 0);
}

// ---------------------------------------------------------------- 6. dispose
{
  const { host, panel } = livePanel();
  const moves = host.calls.moves;
  panel.dispose();
  eq('dispose: moveBefore carries the element home, so a focused field stays focused', host.calls.moves === moves + 1 && host.calls.inserts === 0, true);
  eq('dispose: before the sibling it sat in front of', isOverlay(host), true);
  eq('dispose: the attribute watcher is off', observers.at(-1).targets.size, 0);
}

{
  const { host, panel } = livePanel({ atomicMove: false });
  panel.dispose();
  eq('dispose: a browser without moveBefore falls back to insertBefore', isOverlay(host) && host.calls.inserts === 2, true);
}

{
  // The sibling it sat in front of is gone by the time it comes home.
  const { host, panel } = livePanel();
  host.overlay.removeChild(host.sibling);
  panel.dispose();
  eq('dispose: with its old neighbour gone it goes to the end of its parent', host.element.parentNode === host.overlay && host.overlay.children.length === 1, true);
}

{
  // An element that was in no document when the panel took it.
  const host = makeHost({ loose: true });
  const panel = new ArteryHtmlPanel(host.gl, host.element);
  eq('dispose: a loose element is taken with insertBefore', host.element.parentNode === host.canvas && host.calls.inserts === 1, true);
  panel.dispose();
  eq('dispose: and leaves as a loose node, never as a hidden canvas child', host.element.parentNode, null);
  eq('dispose: not drawable, not inert', host.element.hasAttribute('drawable') === false && host.element.inert === false, true);
}

{
  // The game had the element inert before the panel took it (a locked terminal).
  const host = makeHost();
  host.element.inert = true;
  const panel = new ArteryHtmlPanel(host.gl, host.element);
  frames(panel, FRONT, 1);
  host.canvas.dispatch('paint', { changedElements: [] });
  frames(panel, FRONT, 1);
  panel.dispose();
  eq('dispose: an element that came inert goes home inert', host.element.inert, true);
}

{
  // Other code took the element out of the canvas. dispose() leaves it where that code put it.
  const { host, panel } = livePanel();
  host.canvas.removeChild(host.element);
  panel.dispose();
  eq('dispose: an element someone else already moved is not dragged back', host.element.parentNode, null);
  eq('dispose: and nobody asks the canvas about a node it no longer has', host.calls.clear, 0);
}

// ---------------------------------------------------------------- 6b. other code moves the element
{
  // The game's own flat mode moves the terminal back into its overlay without telling the panel.
  const { host, panel } = livePanel();
  const { calls, canvas, element, overlay } = host;
  const heard = [];
  panel.onChange = (p) => heard.push(`${p.state}:${p.reason}@${element.parentNode.id}:${element.inert ? 'inert' : 'usable'}`);
  const watcher = observers.at(-1);
  eq('moved: the canvas is watched for children coming and going', watcher.targets.get(canvas)?.childList, true);
  overlay.appendChild(element);
  // The browser may paint before it reports the move, and it has no picture of the element any more.
  canvas.throwOnSize = true;
  canvas.dispatch('paint', { changedElements: [] });
  const moves = calls.moves + calls.inserts;
  watcher.callback([]);
  eq('moved: the panel ends', panel.state, S.UNSUPPORTED);
  eq('moved: and says why', panel.reason, R.DETACHED);
  eq('moved: the element stays where the game put it', element.parentNode === overlay && overlay.children.indexOf(element) === 1 && calls.moves + calls.inserts === moves, true);
  eq('moved: with its controls working', element.inert === false && element.hasAttribute('drawable') === false, true);
  eq('moved: the host hears it once the element is usable', heard.at(-1), 'unsupported:detached@overlay:usable');
  eq('moved: GL objects released', calls.deleted, 4);
  eq('moved: every listener is gone', canvas.listenerCount('paint') + canvas.listenerCount('webglcontextlost') + canvas.listenerCount('webglcontextrestored') + watcher.targets.size, 0);
  eq('moved: update() and draw() are no-ops now', frames(panel, FRONT, 3) === S.UNSUPPORTED && panel.draw() === false, true);
}

{
  // Moved while nobody could see it, and an element that was locked before the panel took it.
  const { host, panel } = livePanel();
  frames(panel, BACK, 1);
  host.overlay.appendChild(host.element);
  observers.at(-1).callback([]);
  eq('moved: a concealed panel lets go of a usable element too', panel.reason === R.DETACHED && host.element.inert === false, true);

  const locked = makeHost();
  locked.element.inert = true;
  const lockedPanel = new ArteryHtmlPanel(locked.gl, locked.element);
  locked.overlay.appendChild(locked.element);
  observers.at(-1).callback([]);
  eq('moved: an element that came inert stays inert', lockedPanel.reason === R.DETACHED && locked.element.inert === true, true);
}

{
  // Out and back in before the browser reports anything (a framework re-ordering its nodes), and a
  // second panel arriving on the same canvas. Neither ends this one.
  const { host, panel } = livePanel();
  const { calls, canvas, element, overlay } = host;
  frames(panel, FRONT, 3);
  const updates = calls.update.length;
  const asked = calls.requestPaint;
  overlay.appendChild(element);
  canvas.appendChild(element);
  observers.at(-1).callback([]);
  eq('moved back: still LIVE', frames(panel, FRONT, 1), S.LIVE);
  eq('moved back: its geometry is sent again with the camera at rest', calls.update.length, updates + 1);
  eq('moved back: and it asks for one paint', calls.requestPaint, asked + 1);
  frames(panel, FRONT, 5);
  eq('moved back: then rests again', calls.update.length, updates + 1);
}

// ---------------------------------------------------------------- 7. crossing the camera plane
{
  const { host, panel } = livePanel();
  const { calls, element } = host;
  const clears = calls.clear;
  frames(panel, CROSSING, 1);
  eq('crossing: view reports CROSSING', panel.view, V.CROSSING);
  eq('crossing: the panel is DRAWN, not gone', panel.state, S.DRAWN);
  eq('crossing: draw() still draws it', panel.draw(), true);
  eq('crossing: its controls rest: geometry cleared, element inert', calls.clear === clears + 1 && element.inert === true, true);
  eq('crossing: interactive is false', panel.interactive, false);
  const updates = calls.update.length;
  frames(panel, CROSSING, 5);
  eq('crossing: staying there makes no DOM calls', calls.clear === clears + 1 && calls.update.length === updates, true);
  const uploads = calls.upload.length;
  host.canvas.dispatch('paint', { changedElements: [element] });
  eq('crossing: the picture stays current', calls.upload.length, uploads + 1);

  eq('crossing: back in front it is LIVE', frames(panel, FRONT, 1), S.LIVE);
  eq('crossing: interactive again, registered as new', element.inert === false && calls.update[updates].preserve === false, true);

  frames(panel, BACK, 1);
  const clearsTurned = calls.clear;
  eq('crossing: from CONCEALED it becomes DRAWN', frames(panel, CROSSING, 1), S.DRAWN);
  eq('crossing: with no DOM call at all', calls.clear === clearsTurned && element.inert === true, true);
  eq('crossing: turned away it is CONCEALED and not drawn', frames(panel, BACK, 1) === S.CONCEALED && panel.draw() === false, true);

  frames(panel, CROSSING, 1);
  panel.visible = false;
  eq('crossing: visible = false conceals it', frames(panel, CROSSING, 1), S.CONCEALED);
  panel.visible = true;
  frames(panel, CROSSING, 1);
  host.canvas.throwOnSize = true;
  host.canvas.dispatch('paint', { changedElements: [] });
  eq('crossing: hidden by the page it is HIDDEN and not drawn', panel.state === S.HIDDEN && panel.draw() === false, true);
}

// ---------------------------------------------------------------- 8. what a host hears through onChange
{
  const host = makeHost();
  const { canvas, gl, element } = host;
  const heard = [];
  // What the host can see at the moment it is told: the state, and where the element is.
  const panel = new ArteryHtmlPanel(gl, element, {
    onUpload: () => heard.push('upload'),
    onChange: (p) => heard.push(`${p.state}@${element.parentNode.id}`),
  });
  eq('onChange: building the panel calls nothing', heard.length, 0);
  frames(panel, FRONT, 1);
  canvas.dispatch('paint', { changedElements: [] });
  eq('onChange: first pixels, after onUpload and with the state already moved on', heard.join(' '), 'upload concealed@stage');
  frames(panel, FRONT, 1);
  frames(panel, BACK, 1);
  frames(panel, CROSSING, 1);
  frames(panel, FRONT, 1);
  eq('onChange: turning the camera is the host moving, and calls nothing', heard.length, 2);
  canvas.dispatch('paint', { changedElements: [] });
  eq('onChange: a paint that uploads nothing calls nothing', heard.length, 2);
  canvas.dispatch('paint', { changedElements: [element] });
  eq('onChange: new pixels', heard.slice(2).join(' '), 'upload live@stage');
  canvas.throwOnSize = true;
  canvas.dispatch('paint', { changedElements: [] });
  eq('onChange: the page hid the element', heard.slice(4).join(' '), 'hidden@stage');
  canvas.dispatch('paint', { changedElements: [] });
  eq('onChange: still hidden is not news', heard.length, 5);
  canvas.throwOnSize = false;
  canvas.dispatch('paint', { changedElements: [element] });
  eq('onChange: shown again', heard.slice(5).join(' '), 'upload concealed@stage');
  gl.state.lost = true;
  canvas.dispatch('webglcontextlost', {});
  eq('onChange: context lost, told once the element is back in the overlay', heard.slice(7).join(' '), 'lost@overlay');
  gl.state.lost = false;
  canvas.dispatch('webglcontextrestored', {});
  eq('onChange: context restored, told once the element is back in the canvas', heard.slice(8).join(' '), 'pending@stage');
  panel.dispose();
  eq('onChange: dispose() is the host calling, and is not echoed', heard.length, 9);
}

{
  // Giving up tells the host too, once the element is overlay DOM again.
  const host = makeHost();
  const heard = [];
  host.canvas.throwOnSize = true;
  const panel = new ArteryHtmlPanel(host.gl, host.element, { onChange: (p) => heard.push(`${p.state}:${p.reason}@${host.element.parentNode.id}`) });
  frames(panel, FRONT, 125);
  eq('onChange: the watchdog giving up', heard.join(' '), 'unsupported:no-snapshot@overlay');

  const grown = livePanel({ maxTexture: 4096 });
  const told = [];
  grown.panel.onChange = (p) => told.push(`${p.state}:${p.reason}@${grown.host.element.parentNode.id}`);
  grown.host.canvas.size = { width: 300, height: 5000 };
  grown.host.canvas.dispatch('paint', { changedElements: [grown.host.element] });
  eq('onChange: outgrowing one texture', told.join(' '), 'unsupported:too-large@overlay');

  // A panel declined while it is built has no `panel` variable to hand the host yet.
  const big = makeHost({ maxTexture: 4096 });
  big.element.offsetHeight = 4097;
  const early = [];
  const declined = new ArteryHtmlPanel(big.gl, big.element, { onChange: () => early.push(1) });
  eq('onChange: a panel declined while it is built calls nothing', declined.state === S.UNSUPPORTED && early.length === 0, true);
}

finish('Artery HTML Panel Lifecycle Check', 'hidden elements, first-snapshot watchdog, texture limit, lost and missing contexts, dispose, moves by other code, camera-plane crossing, onChange');
