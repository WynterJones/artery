// The homepage's 2D scene. `artery-art layers` split one painting, `artery-art pack` wrote
// art-kit.js, and ArteryStage2D runs it. The painting and layer views show those same files.
import { ART, SCENES } from './art-kit.js';
import { ArteryStage2D, ArteryWalker2D, clipFrame } from './artery-2d.js';
import { ArteryJuiceDirector } from './artery-juice.js';

const scene = SCENES.pier;
const POSES = ['enzo-idle', 'enzo-walk-a', 'enzo-walk-b', 'enzo-walk-c', 'enzo-jump'];
const WALK = { frames: ['enzo-walk-a', 'enzo-walk-b', 'enzo-walk-c', 'enzo-walk-b'], fps: 9 };
const HEIGHT = 196;
const FLOOR = 512;
// One-way tops, in scene pixels: the boards, then things Enzo can jump on.
const PLATFORMS = [
  { x: 0, y: FLOOR, w: scene.w },
  { x: 6, y: 340, w: 140 },
  { x: 76, y: 279, w: 164 },
  { x: 194, y: 201, w: 118 },
  { x: 250, y: 293, w: 130 },
  { x: 770, y: 372, w: 122 },
  { x: 584, y: 176, w: 276 },
  { x: 884, y: 146, w: 150 },
  { x: 1052, y: 226, w: 140 },
];
const KEYS = { ArrowLeft: 'left', a: 'left', ArrowRight: 'right', d: 'right', ArrowUp: 'jump', w: 'jump', ' ': 'jump' };

const root = document.getElementById('play2d');
const canvas = root.querySelector('canvas');
const status = root.querySelector('[role="status"]');
const still = matchMedia('(prefers-reduced-motion: reduce)');
const held = { left: false, right: false, jump: false };
let pressed = false;
let view = 'game';
let onScreen = false;
let raf = 0;
let last = 0;

function press(action, down) {
  if (down && action === 'jump' && !held.jump) pressed = true;
  held[action] = down;
  wake();
}

function release() {
  held.left = held.right = held.jump = false;
}

function buildLayers() {
  const stack = root.querySelector('.p2-stack');
  scene.layers.forEach((l, i) => {
    const sheet = document.createElement('div');
    sheet.className = 'p2-sheet';
    sheet.style.setProperty('--i', i);
    const img = new Image();
    img.src = l.url;
    img.alt = '';
    img.style.cssText = `left:${(l.x / scene.w) * 100}%;top:${(l.y / scene.h) * 100}%;width:${(l.w / scene.w) * 100}%`;
    sheet.append(img);
    stack.append(sheet);
  });
}

let stage, walker, enzo;

function frame(now) {
  raf = 0;
  const dt = Math.min(0.05, (now - last) / 1000 || 0);
  last = now;
  const input = { moveX: held.right - held.left, jumpHeld: held.jump, jumpJustPressed: pressed };
  pressed = false;
  walker.step(dt, input, PLATFORMS, { x: 0, w: scene.w });
  stage.resize(Math.min(devicePixelRatio, 2));
  stage.follow(walker.x + walker.facing * 90, walker.y - 190, dt, still.matches ? Infinity : 5);
  if (stage.begin()) {
    stage.drawLayers();
    const air = Math.min(1, (floorUnder(walker) - walker.y) / 240);
    stage.image('shadow', { x: walker.x - 58, y: floorUnder(walker) - 11, w: 116, h: 20, alpha: 0.55 * (1 - air) });
    const moving = Math.abs(walker.vx) > 12;
    const pose = !walker.grounded ? 'enzo-jump' : moving ? clipFrame(WALK, walker.t) : 'enzo-idle';
    stage.sprite(enzo, pose, { x: walker.x, y: walker.y, height: HEIGHT, flip: walker.facing < 0 });
    stage.end();
  }
  const settled = walker.grounded && !input.moveX && Math.abs(walker.vx) < 1 && Math.abs(stage.camera.x - restX()) < 0.5;
  if (!settled) wake();
}

// The top of whatever is below him, so his shadow stays put while he jumps.
const floorUnder = (w) => Math.min(...PLATFORMS.filter((p) => p.y >= w.y - 1 && w.x >= p.x && w.x <= p.x + p.w).map((p) => p.y));

function shadow() {
  const c = Object.assign(document.createElement('canvas'), { width: 64, height: 12 });
  const g = c.getContext('2d');
  g.fillStyle = '#2a1226';
  g.ellipse(32, 6, 32, 6, 0, 0, Math.PI * 2);
  g.fill();
  return c;
}

const restX = () => Math.max(0, Math.min(scene.w - stage.viewW, walker.x + walker.facing * 90 - stage.viewW / 2));

// Nothing moves until someone does, so a parked scene costs no frames.
function wake() {
  if (raf || !walker || view !== 'game' || !onScreen || document.hidden) return;
  last = performance.now();
  raf = requestAnimationFrame(frame);
}

function show(next) {
  view = next;
  root.dataset.view = next;
  for (const b of root.querySelectorAll('[data-view-btn]')) b.setAttribute('aria-pressed', String(b.dataset.viewBtn === next));
  root.querySelector('.p2-pad').inert = next !== 'game';
  canvas.tabIndex = next === 'game' ? 0 : -1;
  status.textContent = root.querySelector(`[data-view-btn="${next}"]`).dataset.say;
  release();
  wake();
}

async function start() {
  stage = new ArteryStage2D(canvas, { world: scene, viewHeight: 610 });
  await Promise.all([stage.addScene(scene), stage.loadSprite(ART, POSES).then((s) => { enzo = s; })]);
  stage.addImage('shadow', shadow());
  walker = new ArteryWalker2D(new ArteryJuiceDirector({ seed: 9, coyoteTimeMs: 135, inputBufferMs: 155 }), {
    x: 520, y: FLOOR, half: 26, speed: 430, jump: 1000, gravity: 2500,
  });
  walker.grounded = true;
  walker.juice.setGrounded(true);
  stage.resize(Math.min(devicePixelRatio, 2));
  stage.follow(walker.x + 90, walker.y - 190, 0, Infinity);
  buildLayers();
  root.dataset.ready = '';
  globalThis.__ARTERY_PIER__ = { stage, walker };

  canvas.addEventListener('keydown', (e) => {
    const action = KEYS[e.key.length === 1 ? e.key.toLowerCase() : e.key];
    if (!action || e.metaKey || e.ctrlKey || e.altKey) return;
    e.preventDefault();
    press(action, true);
  });
  addEventListener('keyup', (e) => {
    const action = KEYS[e.key.length === 1 ? e.key.toLowerCase() : e.key];
    if (action) press(action, false);
  });
  addEventListener('blur', release);
  canvas.addEventListener('blur', release);
  for (const b of root.querySelectorAll('[data-hold]')) {
    const action = b.dataset.hold;
    b.addEventListener('pointerdown', (e) => {
      b.setPointerCapture(e.pointerId);
      press(action, true);
    });
    for (const end of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(end, () => press(action, false));
    b.addEventListener('contextmenu', (e) => e.preventDefault());
    // Space or Enter on the button is a tap, so it takes one step instead of waiting for a hold.
    b.addEventListener('click', (e) => {
      if (e.detail) return;
      press(action, true);
      setTimeout(() => press(action, false), 220);
    });
  }
  for (const b of root.querySelectorAll('[data-view-btn]')) b.addEventListener('click', () => show(b.dataset.viewBtn));
  new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; wake(); }).observe(canvas);
  new ResizeObserver(wake).observe(canvas);
  document.addEventListener('visibilitychange', wake);
  canvas.addEventListener('webglcontextrestored', wake);
  show('game');
}

// Without WebGL2 the painting stays up and the controls stay hidden.
new IntersectionObserver((entries, io) => {
  if (!entries[0].isIntersecting) return;
  io.disconnect();
  start().catch((err) => {
    root.dataset.view = 'painting';
    console.warn('Artery 2D scene:', err.message);
  });
}, { rootMargin: '600px' }).observe(root);
