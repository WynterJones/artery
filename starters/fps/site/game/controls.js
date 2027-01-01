// What every key, pad button and touch button does. Moving is WASD or the left stick. Looking is the
// mouse, the arrows, the right stick or a finger. Players can change the rest from the pause menu.
import { defineActions, keysFor } from '../src/artery-actions.js';
import { ArteryInput } from '../src/artery-input.js';

// Touch buttons fill from the bottom right, so the busiest ones come first. Leaning has none: six
// buttons is as many as a thumb can find without looking.
export const KEYS = defineActions({
  id: 'game-fps', arrows: 'look',
  actions: {
    fire: { label: 'Fire', key: ['Mouse0', 'Space'], pad: 7, touch: 'hold', touchLabel: 'FIRE' },
    aim: { label: 'Aim', key: 'Mouse2', pad: 6, touch: 'toggle', touchLabel: 'AIM' },
    interact: { label: 'Open doors', key: 'KeyF', pad: 0, touch: 'tap', touchLabel: 'OPEN' },
    reload: { label: 'Reload', key: 'KeyR', pad: 2, touch: 'tap', touchLabel: 'LOAD' },
    crouch: { label: 'Crouch', key: 'KeyC', pad: 1, touch: 'toggle', touchLabel: 'DUCK' },
    sprint: { label: 'Run', key: ['ShiftLeft', 'ShiftRight'], pad: 10, touch: 'toggle', touchLabel: 'RUN' },
    leanLeft: { label: 'Lean left', key: 'KeyQ', pad: 4 },
    leanRight: { label: 'Lean right', key: 'KeyE', pad: 5 },
    light: { label: 'Flashlight', key: 'KeyV', pad: 12 },
    pause: { label: 'Pause', key: ['Escape', 'KeyP'], pad: 9, fixed: true },
  },
});

const MOUSE = 0.0028, CAREFUL = 0.00125; // radians per pixel, and how much slower that gets while you aim
const FINGER = 2; // a finger has less room than a mouse, so it counts double

/**
 * `press(name, at)` gets each press once, with the time it really happened. `look(yaw, pitch)` gets
 * radians. `playing()` says if the game is running, and `aiming()` how far the gun is up, 0 to 1.
 */
export function controls({ canvas, save, press, look, playing, aiming }) {
  const fingers = new Map();
  let drag = null;
  const locked = () => document.pointerLockElement === canvas;
  const turn = (x, y) => {
    const scale = MOUSE - CAREFUL * aiming();
    look(x * scale, -y * scale);
  };
  const input = new ArteryInput({
    saveManager: save, actions: KEYS, gameplayActive: false,
    onAction(name, down, at) {
      if (down && !(name === 'fire' && drag)) press(name, at);
    },
  });

  /** Hide the pointer and let the mouse turn your head. Some browsers say no, and then you drag to look. */
  const lock = () => {
    if (input.device === 'touch' || locked()) return;
    try { canvas.requestPointerLock?.()?.catch?.(() => {}); } catch { /* dragging still works */ }
  };

  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointerdown', (e) => {
    if (!playing()) return;
    if (e.pointerType === 'touch') {
      canvas.setPointerCapture(e.pointerId);
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    } else if (e.button === 0 && !locked()) drag = { far: 0 };
  });
  canvas.addEventListener('pointermove', (e) => {
    const was = fingers.get(e.pointerId);
    if (!was) return;
    if (playing()) turn((e.clientX - was.x) * FINGER, (e.clientY - was.y) * FINGER);
    was.x = e.clientX;
    was.y = e.clientY;
  });
  canvas.addEventListener('pointercancel', (e) => fingers.delete(e.pointerId));
  addEventListener('mousemove', (e) => {
    if (!playing()) return;
    if (drag) drag.far += Math.abs(e.movementX) + Math.abs(e.movementY);
    if (locked() || drag) turn(e.movementX, e.movementY);
  });
  addEventListener('pointerup', (e) => {
    fingers.delete(e.pointerId);
    if (e.pointerType === 'touch' || e.button !== 0 || !drag) return;
    // A click that didn't go anywhere is a shot, and a good moment to ask for the pointer again
    if (drag.far < 5 && playing()) { press('fire', e.timeStamp); lock(); }
    drag = null;
  });
  addEventListener('keydown', (e) => {
    if (!playing() || e.metaKey || e.altKey || e.ctrlKey) return;
    if (e.code === 'Tab' || e.code === 'Space') e.preventDefault();
    // While you drag, the mouse button doesn't fire, so a key has to speak for itself
    if (drag && !e.repeat && keysFor(KEYS, input.keymap, 'fire').includes(e.code)) press('fire', e.timeStamp);
  });

  const held = { forward: 0, right: 0, sprint: false, crouch: false, aim: false, lean: 0 };
  const round = (v) => Math.round(v * 100) / 100; // a stick never sits still, and a recording writes down every change
  return {
    input,
    lock,
    unlock() { if (locked()) document.exitPointerLock(); },
    /** What's held down for the tick that's about to run. */
    read() {
      const { moveStick: move, aimStick: eyes } = input;
      held.forward = round(-move.y);
      held.right = round(move.x);
      held.sprint = input.isDown('sprint');
      held.crouch = input.isDown('crouch');
      held.aim = input.isDown('aim');
      held.lean = Number(input.isDown('leanRight')) - Number(input.isDown('leanLeft'));
      if (eyes.mag) turn(eyes.x * 10, eyes.y * 7.5);
      return held;
    },
  };
}
