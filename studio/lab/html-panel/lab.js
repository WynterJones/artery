// Field Terminal Lab — a real form drawn inside the scene with `ArteryHtmlPanel` (`artery-html.js`).
// Where the browser has HTML-in-Canvas the terminal is part of the 3D world: you type, click and
// tab into it where it stands. Where it does not, the same element stays on the deck as a flat
// console over the same slab, which is how Artery has always put controls over a canvas. It goes
// back to the deck the same way whenever the panel cannot draw it, such as a lost WebGL context.

import { ARTERY_PANEL_STATE, ArteryHtmlPanel, isArteryPanelEvent, writeArteryPanelMvp } from '../../src/artery-html.js';

// 100 CSS px on screen is 1 world unit at the terminal's depth, so the terminal is drawn at its
// natural size: text stays sharp and every control keeps its real touch target.
const WORLD_PER_PX = 0.01;
const FOV_Y = (40 * Math.PI) / 180;
const SWAY_AMPLITUDE = (16 * Math.PI) / 180;
const SWAY_SPEED = 0.85;
const TURN_RATE = 7;
const DRAG_RADIANS_PER_PX = 0.008;
const BEZEL = 0.16;
const SLAB_GAP = 0.03;
const POST_WIDTH = 0.42;
const FLOOR_DROP = 1.4;

const lab = document.getElementById('lab');
const canvas = document.getElementById('stage');
const deck = document.getElementById('deck');
const terminal = document.getElementById('terminal');
const form = document.getElementById('terminal-form');
const input = document.getElementById('callsign');
const statusLine = document.getElementById('terminal-status');
const sentCount = document.getElementById('sent-count');
const lastCallsign = document.getElementById('last-callsign');
const hudMode = document.getElementById('hud-mode');
const hudRedraws = document.getElementById('hud-redraws');
const hudControls = document.getElementById('hud-controls');
const hudActions = document.getElementById('hud-actions');
const btnTurn = document.getElementById('btn-turn');
const btnSway = document.getElementById('btn-sway');

const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
const forceFlat = new URLSearchParams(window.location.search).get('panel') === 'flat';
const panel = gl ? new ArteryHtmlPanel(gl, terminal, { enabled: !forceFlat }) : null;
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
// True while the panel has the terminal in the canvas. `syncMode()` follows the panel, because that
// can change after boot: a lost context or a panel that gave up puts the terminal back on the deck.
// Null until the first sync has set the page up.
let inScene = null;

// ---------------------------------------------------------------- terminal behaviour (plain DOM, same in both modes)
const CALLSIGN = /^[\p{L}\p{N}]{1,12}$/u;
let sent = 0;

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const value = input.value.trim().toLocaleUpperCase();
  if (!CALLSIGN.test(value)) {
    input.setAttribute('aria-invalid', 'true');
    statusLine.dataset.tone = 'warn';
    statusLine.textContent = value ? 'Letters and numbers only.' : 'Enter a callsign first.';
    input.focus();
    return;
  }
  input.removeAttribute('aria-invalid');
  sent += 1;
  sentCount.textContent = String(sent % 1000).padStart(3, '0');
  lastCallsign.textContent = value;
  statusLine.dataset.tone = 'ok';
  statusLine.textContent = `Copy that, ${value}.`;
  input.value = '';
});

input.addEventListener('input', () => {
  if (!input.hasAttribute('aria-invalid')) return;
  input.removeAttribute('aria-invalid');
  statusLine.textContent = '';
});

// ---------------------------------------------------------------- motion state
const motion = {
  yawBase: 0,
  yawTarget: 0,
  swayTime: 0,
  // Movement that starts by itself gets a pause control, and stays off for people who asked for less motion.
  swayPaused: reducedMotion,
  pointerHold: false,
  focusHold: false,
  dragging: false,
  dragId: -1,
  dragX: 0,
};

function syncSwayLabel() {
  btnSway.textContent = motion.swayPaused ? 'Resume sway' : 'Pause sway';
}
syncSwayLabel();

btnSway.addEventListener('click', () => {
  motion.swayPaused = !motion.swayPaused;
  syncSwayLabel();
});

btnTurn.addEventListener('click', () => {
  motion.yawTarget += Math.PI;
  if (reducedMotion) motion.yawBase = motion.yawTarget;
});

// Hold still while someone is aiming at or typing into the terminal. These fire on the real
// element even though it is drawn at an angle, because the browser hit-tests the drawn quad.
terminal.addEventListener('pointerenter', () => {
  motion.pointerHold = true;
});
terminal.addEventListener('pointerleave', () => {
  motion.pointerHold = false;
});
terminal.addEventListener('focusin', () => {
  motion.focusHold = true;
});
terminal.addEventListener('focusout', () => {
  motion.focusHold = false;
});

// Drag the scene to turn the terminal. Events that began on the terminal's own controls bubble up
// here too, and `isArteryPanelEvent` is how world input tells them apart.
canvas.addEventListener('pointerdown', (event) => {
  if (!inScene || event.button !== 0 || isArteryPanelEvent(event, canvas)) return;
  motion.dragging = true;
  motion.dragId = event.pointerId;
  motion.dragX = event.clientX;
  canvas.setPointerCapture(event.pointerId);
  canvas.classList.add('is-dragging');
});
canvas.addEventListener('pointermove', (event) => {
  if (!motion.dragging || event.pointerId !== motion.dragId) return;
  motion.yawTarget += (event.clientX - motion.dragX) * DRAG_RADIANS_PER_PX;
  motion.yawBase = motion.yawTarget;
  motion.dragX = event.clientX;
});
function endDrag(event) {
  if (!motion.dragging || event.pointerId !== motion.dragId) return;
  motion.dragging = false;
  canvas.classList.remove('is-dragging');
}
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);

// ---------------------------------------------------------------- scene
const QUAD_VS = `#version 300 es
layout(location = 0) in vec2 aPos;
uniform mat4 uMVP;
out vec2 vPos;
void main() {
  vPos = aPos;
  gl_Position = uMVP * vec4(aPos, 0.0, 1.0);
}`;

// One plate shader for the slab and its post: dark armour with a steel rim and the same two
// chamfered corners as the terminal's own plate. The back face carries hazard stripes.
const PLATE_FS = `#version 300 es
precision highp float;
uniform vec2 uSize;
uniform float uChamfer;
in vec2 vPos;
out vec4 outColor;
void main() {
  vec2 p = vPos * uSize;
  vec2 halfSize = uSize * 0.5;
  vec2 edge = halfSize - abs(p);
  float cutA = ((p.x + halfSize.x) + (halfSize.y - p.y) - uChamfer) * 0.7071;
  float cutB = ((halfSize.x - p.x) + (p.y + halfSize.y) - uChamfer) * 0.7071;
  float inside = min(min(edge.x, edge.y), min(cutA, cutB));
  float alpha = smoothstep(0.0, fwidth(inside) * 1.5, inside);
  float rim = 1.0 - smoothstep(0.035, 0.035 + fwidth(inside) * 1.5, inside);
  vec3 body = mix(vec3(0.047, 0.059, 0.075), vec3(0.071, 0.086, 0.106), vPos.y + 0.5);
  if (!gl_FrontFacing) {
    float stripe = step(0.5, fract((p.x + p.y) * 1.25));
    float band = step(abs(p.y + halfSize.y * 0.55), halfSize.y * 0.12);
    body = mix(body, vec3(0.725, 0.11, 0.11), stripe * band * 0.85);
  }
  vec3 color = mix(body, vec3(0.31, 0.36, 0.42), rim);
  outColor = vec4(color * alpha, alpha);
}`;

const GROUND_VS = `#version 300 es
layout(location = 0) in vec2 aPos;
uniform mat4 uVP;
uniform vec3 uOrigin;
uniform float uSpan;
out vec2 vWorld;
void main() {
  vec3 world = vec3(uOrigin.x + aPos.x * uSpan, uOrigin.y, uOrigin.z + aPos.y * uSpan);
  vWorld = world.xz;
  gl_Position = uVP * vec4(world, 1.0);
}`;

const GROUND_FS = `#version 300 es
precision highp float;
uniform vec2 uFocus;
in vec2 vWorld;
out vec4 outColor;
void main() {
  vec2 cell = abs(fract(vWorld - 0.5) - 0.5) / fwidth(vWorld);
  float line = 1.0 - min(min(cell.x, cell.y), 1.0);
  float reach = exp(-length(vWorld - uFocus) * 0.11);
  vec3 base = vec3(0.039, 0.047, 0.055);
  vec3 color = base + vec3(0.02, 0.026, 0.032) * reach + vec3(0.937, 0.267, 0.267) * line * 0.36 * reach;
  outColor = vec4(color, 1.0);
}`;

const scene = { plate: null, ground: null, quad: null };

function buildProgram(vertexSource, fragmentSource) {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertexSource], [gl.FRAGMENT_SHADER, fragmentSource]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if (!gl.isContextLost() && !gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.error('[field-terminal-lab] shader failed to link:', gl.getProgramInfoLog(program));
  }
  return program;
}

function buildScene() {
  const plate = buildProgram(QUAD_VS, PLATE_FS);
  scene.plate = {
    program: plate,
    uMVP: gl.getUniformLocation(plate, 'uMVP'),
    uSize: gl.getUniformLocation(plate, 'uSize'),
    uChamfer: gl.getUniformLocation(plate, 'uChamfer'),
  };
  const ground = buildProgram(GROUND_VS, GROUND_FS);
  scene.ground = {
    program: ground,
    uVP: gl.getUniformLocation(ground, 'uVP'),
    uOrigin: gl.getUniformLocation(ground, 'uOrigin'),
    uSpan: gl.getUniformLocation(ground, 'uSpan'),
    uFocus: gl.getUniformLocation(ground, 'uFocus'),
  };
  scene.quad = gl.createVertexArray();
  const buffer = gl.createBuffer();
  gl.bindVertexArray(scene.quad);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-0.5, -0.5, 0.5, -0.5, -0.5, 0.5, 0.5, 0.5]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);
}

// Everything the frame loop touches is allocated here, once.
const view = { cssW: 0, cssH: 0, pixelW: 0, pixelH: 0, stale: true };
const place = { x: 0, y: 0, width: 4.3, height: 3, floor: -3, sourceW: 0, sourceH: 0, reserved: 0 };
const vp = new Float32Array(16);
const mvpPanel = new Float32Array(16);
const mvpSlab = new Float32Array(16);
const mvpPost = new Float32Array(16);
const hud = { uploads: -1, live: null, state: '' };

function syncMode() {
  const next = !!panel && panel.inScene;
  if (next === inScene) return;
  inScene = next;
  lab.dataset.panel = inScene ? 'scene' : 'flat';
  hudMode.textContent = inScene ? 'In the scene' : 'Flat console';
  // Turning and swaying only mean something when the terminal is part of the world.
  hudActions.hidden = !inScene;
  if (!inScene) {
    // Back on the deck the terminal takes up its own room again.
    place.reserved = 0;
    deck.style.removeProperty('--terminal-height');
  }
  view.stale = true;
}
syncMode();

function measure() {
  const width = (inScene && panel.width) || terminal.offsetWidth;
  const height = (inScene && panel.height) || terminal.offsetHeight;
  place.sourceW = width;
  place.sourceH = height;
  // In the scene the terminal has left the deck. Tell the deck how tall it is, so the layout keeps
  // room for it at full size and a short viewport scrolls instead of shrinking the controls.
  if (inScene && height !== place.reserved) {
    place.reserved = height;
    deck.style.setProperty('--terminal-height', `${height}px`);
  }
  const stageRect = canvas.getBoundingClientRect();
  // On the deck the slab follows the terminal itself. In the scene it stands where the deck is.
  const anchor = (inScene ? deck : terminal).getBoundingClientRect();
  view.cssW = stageRect.width;
  view.cssH = stageRect.height;
  if (view.pixelW < 1 || view.pixelH < 1) {
    const dpr = window.devicePixelRatio || 1;
    view.pixelW = Math.round(stageRect.width * dpr);
    view.pixelH = Math.round(stageRect.height * dpr);
  }
  // A last guard for the frame before the deck has grown: never draw the terminal larger than its room.
  const fit = inScene ? Math.min(1, (anchor.width - 32) / width, (anchor.height - 32) / height) : 1;
  place.x = (anchor.left + anchor.width / 2 - stageRect.left - view.cssW / 2) * WORLD_PER_PX;
  place.y = -(anchor.top + anchor.height / 2 - stageRect.top - view.cssH / 2) * WORLD_PER_PX;
  place.width = width * WORLD_PER_PX * fit;
  place.height = height * WORLD_PER_PX * fit;
  place.floor = place.y - place.height / 2 - BEZEL - FLOOR_DROP;

  // Camera straight ahead on +Z, at the distance where 1 world unit covers 100 CSS px.
  const f = 1 / Math.tan(FOV_Y / 2);
  const distance = (WORLD_PER_PX * f * view.cssH) / 2;
  const near = 0.1;
  const far = 240;
  vp.fill(0);
  vp[0] = f / (view.cssW / view.cssH);
  vp[5] = f;
  vp[10] = (far + near) / (near - far);
  vp[11] = -1;
  vp[14] = vp[10] * -distance + (2 * far * near) / (near - far);
  vp[15] = distance;
}

function applyResize() {
  view.stale = false;
  measure();
  const width = Math.max(1, Math.min(8192, view.pixelW));
  const height = Math.max(1, Math.min(8192, view.pixelH));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
}

function drawPlate(mvp, width, height, chamfer) {
  gl.uniformMatrix4fv(scene.plate.uMVP, false, mvp);
  gl.uniform2f(scene.plate.uSize, width, height);
  gl.uniform1f(scene.plate.uChamfer, chamfer);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
}

function syncHud() {
  const uploads = inScene ? panel.uploads : 0;
  if (uploads !== hud.uploads) {
    hud.uploads = uploads;
    hudRedraws.textContent = String(uploads % 10000).padStart(4, '0');
  }
  const state = panel ? panel.state : ARTERY_PANEL_STATE.UNSUPPORTED;
  if (state !== hud.state) {
    hud.state = state;
    lab.dataset.panelState = state;
  }
  const live = !inScene || state === ARTERY_PANEL_STATE.LIVE;
  if (live !== hud.live) {
    hud.live = live;
    hudControls.textContent = live ? 'Live' : 'Resting';
  }
}

let last = 0;

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  syncMode();
  if (gl.isContextLost()) {
    // Nothing to draw. The panel has put the terminal back on the deck, where it still works.
    syncHud();
    return;
  }
  // The panel learns the terminal's size when it uploads. Follow it so the slab always fits.
  if (inScene && panel.width > 0 && (panel.width !== place.sourceW || panel.height !== place.sourceH)) view.stale = true;
  if (view.stale) applyResize();

  if (!motion.swayPaused && !motion.pointerHold && !motion.focusHold && !motion.dragging) motion.swayTime += dt;
  motion.yawBase += (motion.yawTarget - motion.yawBase) * (1 - Math.exp(-dt * TURN_RATE));
  const yaw = inScene ? motion.yawBase + SWAY_AMPLITUDE * Math.sin(motion.swayTime * SWAY_SPEED) : 0;
  const nx = Math.sin(yaw);
  const nz = Math.cos(yaw);

  const slabW = place.width + BEZEL * 2;
  const slabH = place.height + BEZEL * 2;
  const postH = FLOOR_DROP;
  writeArteryPanelMvp(mvpPanel, vp, place.x, place.y, 0, yaw, place.width, place.height);
  writeArteryPanelMvp(mvpSlab, vp, place.x - nx * SLAB_GAP, place.y, -nz * SLAB_GAP, yaw, slabW, slabH);
  writeArteryPanelMvp(mvpPost, vp, place.x - nx * SLAB_GAP * 2, place.floor + postH / 2, -nz * SLAB_GAP * 2, yaw, POST_WIDTH, postH);
  if (inScene) panel.update(mvpPanel);

  gl.viewport(0, 0, canvas.width, canvas.height);
  gl.clearColor(0.039, 0.047, 0.055, 1);
  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.enable(gl.DEPTH_TEST);
  gl.depthFunc(gl.LEQUAL);
  gl.bindVertexArray(scene.quad);

  gl.disable(gl.BLEND);
  gl.useProgram(scene.ground.program);
  gl.uniformMatrix4fv(scene.ground.uVP, false, vp);
  gl.uniform3f(scene.ground.uOrigin, place.x, place.floor, -30);
  gl.uniform1f(scene.ground.uSpan, 120);
  gl.uniform2f(scene.ground.uFocus, place.x, 0);
  gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.useProgram(scene.plate.program);
  drawPlate(mvpPost, POST_WIDTH, postH, 0);
  drawPlate(mvpSlab, slabW, slabH, 0.3);
  gl.bindVertexArray(null);

  if (inScene) panel.draw();
  syncHud();
}

if (gl) {
  buildScene();
  canvas.addEventListener('webglcontextlost', (event) => {
    // Without this the browser never hands the context back. The panel listened first, so the
    // terminal is already plain DOM on the deck: show it as the flat console right away.
    event.preventDefault();
    // A canvas with no context paints as a blank sheet. The lab's own background shows instead.
    canvas.classList.add('is-lost');
    syncMode();
    syncHud();
  });
  canvas.addEventListener('webglcontextrestored', () => {
    canvas.classList.remove('is-lost');
    buildScene();
    syncMode();
  });

  const markStale = () => {
    view.stale = true;
  };
  // Size the backing store from real device pixels, so the terminal's snapshot lands 1:1 on screen.
  const stageObserver = new ResizeObserver((entries) => {
    const entry = entries[0];
    const device = entry.devicePixelContentBoxSize && entry.devicePixelContentBoxSize[0];
    if (device) {
      view.pixelW = device.inlineSize;
      view.pixelH = device.blockSize;
    } else {
      const dpr = window.devicePixelRatio || 1;
      view.pixelW = Math.round(entry.contentRect.width * dpr);
      view.pixelH = Math.round(entry.contentRect.height * dpr);
    }
    view.stale = true;
  });
  try {
    stageObserver.observe(canvas, { box: 'device-pixel-content-box' });
  } catch {
    stageObserver.observe(canvas, { box: 'content-box' });
  }
  const layoutObserver = new ResizeObserver(markStale);
  layoutObserver.observe(deck);
  layoutObserver.observe(terminal);

  // Same convention as Studio's `window.__artery`: a handle for the console and for checks.
  window.__arteryLab = {
    panel,
    get inScene() {
      return inScene;
    },
    setYaw(degrees) {
      motion.yawTarget = (degrees * Math.PI) / 180;
      motion.yawBase = motion.yawTarget;
      motion.swayPaused = true;
      motion.swayTime = 0;
      syncSwayLabel();
    },
  };

  requestAnimationFrame((now) => {
    last = now;
    frame(now);
  });
}
// With no WebGL2 at all there is no scene to draw, and the terminal still works as a plain console
// on the deck.
