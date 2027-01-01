// What each control does, one map per kind of play. A map names every action once, with its key,
// its pad button and its touch button, so prompts always match and two actions can't share a control.
//
//   input.useActions(FIRST_PERSON_ACTIONS);   // walking
//   input.useActions(null);                   // back to the shared default map

// Controls no action may take, and who has them.
export const MOVE_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
const TAKEN = new Map([
  ...[...MOVE_KEYS].map((k) => [k, 'move']),
  ['Tab', 'browser'], ['F11', 'browser'],
]);

const PAD_GLYPHS = {
  xbox: ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'VIEW', 'MENU', 'L3', 'R3', 'D-U', 'D-D', 'D-L', 'D-R'],
  dualsense: ['✕', '○', '□', '△', 'L1', 'R1', 'L2', 'R2', 'CREATE', 'OPT', 'L3', 'R3', '▲', '▼', '◀', '▶'],
};
const KEY_LABELS = { Space: 'SPACE', Escape: 'ESC', Backspace: 'BKSP', Mouse0: 'LMB', Mouse1: 'MMB', Mouse2: 'RMB' };

export function keyLabel(code) {
  if (!code) return '?';
  if (KEY_LABELS[code]) return KEY_LABELS[code];
  if (code.startsWith('Control')) return 'CTRL';
  if (code.startsWith('Shift')) return 'SHIFT';
  if (code.startsWith('Key')) return code.slice(3).toUpperCase();
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Arrow')) return code.slice(5, 7).toUpperCase();
  return code.toUpperCase();
}

const list = (v) => (v === undefined || v === null ? [] : [v].flat());

// Each action takes { label, key, pad, touch, touchLabel, fixed }.
//   key    a KeyboardEvent code or Mouse0 to Mouse2. In a list, players can change the first one.
//   pad    a standard gamepad button number, or a list
//   touch  'tap', 'hold' or 'toggle' for an on-screen button
//   fixed  players can't change it
// `arrows: 'look'` turns the head with the arrow keys instead of walking, for playing without a mouse.
export function defineActions({ id, arrows = 'move', actions }) {
  if (!id) throw new Error('An action map needs an id');
  if (arrows !== 'move' && arrows !== 'look') throw new Error(`${id}: arrows can move or look, not ${arrows}`);
  const out = {};
  for (const [name, a] of Object.entries(actions)) {
    if (a.touch && !['tap', 'hold', 'toggle'].includes(a.touch)) throw new Error(`${id}: ${name} has an unknown touch mode, ${a.touch}`);
    const label = a.label || name;
    out[name] = Object.freeze({
      label, keys: Object.freeze(list(a.key)), pads: Object.freeze(list(a.pad)),
      touch: a.touch || null, touchLabel: a.touchLabel || label.toUpperCase(), fixed: Boolean(a.fixed),
    });
  }
  // The pad's arrows walk, like the stick, until an action wants one of them
  const dpad = !Object.values(out).some((a) => a.pads.some((b) => b >= 12 && b <= 15));
  const map = Object.freeze({ id, arrows, dpad, names: Object.freeze(Object.keys(out)), actions: Object.freeze(out) });
  const [first] = findConflicts(map);
  if (first) throw new Error(`${id}: ${first.actions.join(' and ')} both use ${first.input}`);
  return map;
}

export const defaultKeys = (map) => Object.fromEntries(map.names.filter((n) => map.actions[n].keys.length).map((n) => [n, map.actions[n].keys[0]]));

// Every key that triggers an action: the one the player can change, then the extras.
export function keysFor(map, keymap, name) {
  const extras = map.actions[name]?.keys.slice(1) || [];
  return keymap[name] ? [keymap[name], ...extras] : extras;
}

export function findConflicts(map, keymap = defaultKeys(map)) {
  const owner = new Map(TAKEN), out = [];
  const claim = (input, name) => {
    if (owner.has(input)) out.push({ input, actions: [owner.get(input), name] });
    else owner.set(input, name);
  };
  for (const name of new Set([...map.names, ...Object.keys(keymap)])) {
    for (const code of keysFor(map, keymap, name)) claim(code, name);
    for (const pad of map.actions[name]?.pads || []) claim(`pad button ${pad}`, name);
  }
  return out;
}

// Who already has this key: an action, 'move', 'browser', or null when it's free.
export function conflictFor(map, keymap, name, code) {
  if (TAKEN.has(code)) return TAKEN.get(code);
  for (const other of new Set([...map.names, ...Object.keys(keymap)])) {
    if (keysFor(map, other === name ? {} : keymap, other).includes(code)) return other === name ? null : other;
  }
  return null;
}

// Turn saved keys into a working set. The player's own choices win over defaults, and a clash falls
// back to the default. Nothing ever ends up on two actions.
export function settleKeys(map, saved = {}) {
  const usual = defaultKeys(map), keymap = {}, used = new Set(TAKEN.keys());
  const take = (name, code) => {
    if (typeof code !== 'string' || !code || used.has(code)) return;
    keymap[name] = code;
    used.add(code);
  };
  for (const name of map.names) {
    for (const code of map.actions[name].keys.slice(1)) used.add(code);
    if (map.actions[name].fixed) take(name, usual[name]);
  }
  const stillThere = (code, name) => map.names.some((other) => other !== name && usual[other] === code && (saved[other] ?? code) === code);
  for (const [name, code] of Object.entries(saved)) {
    if (map.actions[name] ? !map.actions[name].fixed && code !== usual[name] && !stillThere(code, name) : map === DEFAULT_ACTIONS) take(name, code);
  }
  for (const name of map.names) if (!keymap[name]) take(name, usual[name]);
  return keymap;
}

// What to print next to a hint, for the device in the player's hands.
export function glyphFor(map, keymap, name, device) {
  const a = map.actions[name];
  if (device === 'touch' && a) return a.touchLabel;
  const pad = a && PAD_GLYPHS[device]?.[a.pads[0]];
  return pad || keyLabel(keysFor(map, keymap, name)[0]);
}

export const DEFAULT_ACTIONS = defineActions({
  id: 'default',
  actions: {
    confirm: { label: 'Confirm', key: 'Space', pad: [0, 7], touchLabel: 'TAP' },
    cancel: { label: 'Cancel', pad: 1, touchLabel: 'BACK' },
    ability: { label: 'Ability', key: 'KeyQ', pad: 2, touchLabel: 'TAP' },
    boost: { label: 'Boost', key: ['ShiftLeft', 'ShiftRight'], pad: 4, touchLabel: 'HOLD' },
    crouch: { label: 'Crouch', key: ['ControlLeft', 'ControlRight', 'KeyC'] },
    reload: { label: 'Reload', key: 'KeyR' },
    interact: { label: 'Interact', key: 'KeyF' },
    silencer: { label: 'Silencer', key: 'KeyX' },
    camera: { label: 'Camera', key: 'KeyV', pad: 3, touchLabel: 'CAM' },
    // Never on a key you press in a fight. It used to share R with reload.
    reset: { label: 'Start over', key: 'Backspace', pad: 8, touchLabel: 'RST' },
    menu: { label: 'Menu', key: 'Escape', pad: 9, touchLabel: 'MENU', fixed: true },
    slot1: { label: 'Slot 1', key: 'Digit1', pad: 14, touchLabel: '1' },
    slot2: { label: 'Slot 2', key: 'Digit2', pad: 12, touchLabel: '2' },
    slot3: { label: 'Slot 3', key: 'Digit3', pad: 15, touchLabel: '3' },
    slot4: { label: 'Slot 4', key: 'Digit4', touchLabel: '4' },
  },
});

export const DEFAULT_ARTERY_KEYMAP = Object.freeze(defaultKeys(DEFAULT_ACTIONS));

// Walking, aiming and hiding, for games built on artery-fps.js. Everything here works on a phone,
// and the order puts the busiest buttons under the thumb.
export const FIRST_PERSON_ACTIONS = defineActions({
  id: 'first-person',
  actions: {
    fire: { label: 'Fire', key: ['Mouse0', 'Space'], pad: 7, touch: 'hold' },
    aim: { label: 'Aim', key: 'Mouse2', pad: 6, touch: 'toggle' },
    reload: { label: 'Reload', key: 'KeyR', pad: 2, touch: 'tap' },
    interact: { label: 'Interact', key: 'KeyF', pad: 0, touch: 'tap', touchLabel: 'USE' },
    crouch: { label: 'Crouch', key: 'KeyC', pad: 1, touch: 'toggle' },
    sprint: { label: 'Sprint', key: ['ShiftLeft', 'ShiftRight'], pad: 10, touch: 'toggle', touchLabel: 'RUN' },
    leanRight: { label: 'Lean right', key: 'KeyE', pad: 5, touch: 'hold', touchLabel: 'LEAN R' },
    leanLeft: { label: 'Lean left', key: 'KeyQ', pad: 4, touch: 'hold', touchLabel: 'LEAN L' },
    light: { label: 'Flashlight', key: 'KeyV', pad: 12, touch: 'tap', touchLabel: 'LIGHT' },
    draw: { label: 'Draw', key: ['KeyX', 'Digit1'], pad: 3, touch: 'tap' },
    pause: { label: 'Pause', key: ['Escape', 'KeyP'], pad: 9, touch: 'tap', fixed: true },
  },
});
