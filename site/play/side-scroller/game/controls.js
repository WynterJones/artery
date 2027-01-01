// What every key, pad button and touch button does. Moving is WASD, the arrows, the left stick or the
// d-pad. Players can change the rest from the pause menu, and two actions can't end up on one key.
import { defineActions } from '../src/artery-actions.js';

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
