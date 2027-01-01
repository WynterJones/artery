// What every key, pad button and touch button does. Moving is WASD or the left stick. Looking is the
// mouse, the arrows, the right stick or a finger. Players can change the rest from the pause menu.
import { defineActions } from '../src/artery-actions.js';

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
