// What every key, pad button and touch button does. Moving is WASD, the arrows, the left stick or the
// d-pad. Players can change the rest from the pause menu, and two actions can't end up on one key.
import { defineActions } from '../src/artery-actions.js';
import { ArteryInput } from '../src/artery-input.js';

// Touch buttons fill from the bottom right, so the busiest one comes first
export const KEYS = defineActions({
  id: 'game-2d', arrows: 'move',
  actions: {
    jump: { label: 'Jump', key: ['Space', 'KeyZ'], pad: 0, touch: 'hold', touchLabel: 'JUMP' },
    dash: { label: 'Dash', key: ['ShiftLeft', 'KeyX'], pad: [2, 7], touch: 'tap', touchLabel: 'DASH' },
    lamp: { label: 'Lantern', key: 'KeyF', pad: 3, touch: 'tap', touchLabel: 'LAMP' },
    pause: { label: 'Pause', key: ['Escape', 'KeyP'], pad: 9, fixed: true },
  },
});

/** `press(name, at)` gets each press once, with the time it really happened. */
export function controls({ save, press }) {
  const input = new ArteryInput({ saveManager: save, actions: KEYS, gameplayActive: false, onAction: (name, down, at) => down && press(name, at) });
  const held = { x: 0, y: 0, jump: false };
  return {
    input,
    /** What's held down for the tick that's about to run. A stick counts as a full push, like a key. */
    read() {
      const { x, y } = input.moveStick;
      held.x = Math.abs(x) > 0.35 ? Math.sign(x) : 0;
      held.y = Math.abs(y) > 0.5 ? Math.sign(y) : 0;
      held.jump = input.isDown('jump');
      return held;
    },
  };
}
