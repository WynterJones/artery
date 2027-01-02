// Turns hands into a game's controls. There are two shapes, and each works with keys, a mouse, a
// controller and a thumb. You say what the actions are, and players can change most of the keys.
//
//   lookControls   first person and over the shoulder: move with one hand and look with the other
//   moveControls   side-on and top-down: one stick and some buttons
//
// Both give you `input` (the ArteryInput, for menus and key names) and `read()`, which says what's held for the
// tick about to run. Single presses arrive through `press(name, at)`, with the time they really happened.
import { keysFor } from './artery-actions.js?v=ec38af387e';
import { ArteryInput } from './artery-input.js?v=ec38af387e';

const MOUSE = 0.0028, CAREFUL = 0.00125; // radians per pixel, and how much slower that gets while you aim
const FINGER = 2; // a finger has less room than a mouse, so it counts double
const CLICK = 5; // pixels you can move and still have meant a click
// A stick never sits still, and a recording writes down every change
const round = (v) => Math.round(v * 100) / 100;

/**
 * `look(yaw, pitch)` gets radians. `playing()` says if the game is running, and `aiming()` how far the gun is up,
 * 0 to 1. `fire` is the action a click does. `read()` gives `forward`, `right`, `lean` (from leanLeft and
 * leanRight) and one value for each action in `holds`.
 */
export function lookControls({ canvas, save, actions, press, look, playing = () => true, aiming = () => 0, fire = 'fire', holds = ['sprint', 'crouch', 'aim'], speed = 1 }) {
  const fingers = new Map();
  let drag = null;
  const locked = () => document.pointerLockElement === canvas;
  const turn = (x, y) => {
    const scale = (MOUSE - CAREFUL * aiming()) * speed;
    look(x * scale, -y * scale);
  };
  const input = new ArteryInput({
    saveManager: save, actions, gameplayActive: false,
    onAction(name, down, at) {
      if (down && !(name === fire && drag)) press(name, at);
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
    if (drag.far < CLICK && playing()) { press(fire, e.timeStamp); lock(); }
    drag = null;
  });
  addEventListener('keydown', (e) => {
    if (!playing() || e.metaKey || e.altKey || e.ctrlKey) return;
    if (e.code === 'Tab' || e.code === 'Space') e.preventDefault();
    // While you drag, the mouse button doesn't fire, so a key has to speak for itself
    if (drag && !e.repeat && keysFor(actions, input.keymap, fire).includes(e.code)) press(fire, e.timeStamp);
  });

  const held = { forward: 0, right: 0, lean: 0 };
  return {
    input,
    lock,
    unlock() { if (locked()) document.exitPointerLock(); },
    read() {
      const { moveStick: move, aimStick: eyes } = input;
      held.forward = round(-move.y);
      held.right = round(move.x);
      held.lean = Number(input.isDown('leanRight')) - Number(input.isDown('leanLeft'));
      for (const name of holds) held[name] = input.isDown(name);
      if (eyes.mag) turn(eyes.x * 10, eyes.y * 7.5);
      return held;
    },
  };
}

/**
 * `read()` gives `moveX`, `moveY` and a `<name>Held` for each action in `holds`. A stick counts as a full push, like
 * a key, unless you ask for `analog`, which is what a top-down game wants.
 */
export function moveControls({ save, actions, press, holds = [], analog = false }) {
  const input = new ArteryInput({ saveManager: save, actions, gameplayActive: false, onAction: (name, down, at) => down && press(name, at) });
  const held = { moveX: 0, moveY: 0 };
  return {
    input,
    read() {
      const { x, y } = input.moveStick;
      held.moveX = analog ? round(x) : Math.abs(x) > 0.35 ? Math.sign(x) : 0;
      held.moveY = analog ? round(y) : Math.abs(y) > 0.5 ? Math.sign(y) : 0;
      for (const name of holds) held[`${name}Held`] = input.isDown(name);
      return held;
    },
  };
}
