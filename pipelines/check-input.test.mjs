// Action maps, conflicts and prompts: node --test pipelines/check-input.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { ArteryInput, DEFAULT_ARTERY_KEYMAP } from '../sdk/artery-input.js';
import { DEFAULT_ACTIONS, FIRST_PERSON_ACTIONS, defineActions, findConflicts, settleKeys } from '../sdk/artery-actions.js';
import { ArteryFixedClock } from '../sdk/artery-clock.js';
import { onPress } from '../sdk/artery-touch.js';

// A page with a keyboard, a mouse and a pad
function page() {
  const listeners = {};
  const pads = [null];
  const saved = {};
  for (const name of ['window', 'document', 'navigator']) saved[name] = Object.getOwnPropertyDescriptor(globalThis, name);
  const define = (name, value) => Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
  define('window', { addEventListener: (n, f) => (listeners[n] ||= []).push(f), location: {} });
  define('document', { getElementById: () => ({}), querySelectorAll: () => [], addEventListener() {} });
  define('navigator', { getGamepads: () => pads });
  const fire = (type, e) => {
    let stopped = false;
    const event = { type, timeStamp: 0, preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() { stopped = true; }, target: {}, ...e };
    for (const f of listeners[type] || []) if (!stopped) f(event);
  };
  return {
    fire, key: (code, at) => fire('keydown', { code, timeStamp: at }), up: (code, at) => fire('keyup', { code, timeStamp: at }),
    pad(...down) { pads[0] = { connected: true, id: 'Xbox', axes: [0, 0, 0, 0], buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: down.includes(i), value: 0 })) }; },
    close() { for (const [name, d] of Object.entries(saved)) { if (d) Object.defineProperty(globalThis, name, d); else delete globalThis[name]; } },
  };
}
const store = (settings = {}) => ({ state: { settings }, getSettings() { return this.state.settings; }, updateSettings(p) { Object.assign(this.state.settings, p); }, markDirty() {} });

test('no two actions share a control, in either map, on any device', () => {
  for (const map of [DEFAULT_ACTIONS, FIRST_PERSON_ACTIONS]) assert.deepEqual(findConflicts(map), []);
  assert.throws(() => defineActions({ id: 'bad', actions: { reload: { key: 'KeyR' }, reset: { key: 'KeyR' } } }), /reload and reset both use KeyR/);
  assert.throws(() => defineActions({ id: 'bad', actions: { a: { pad: 2 }, b: { pad: [1, 2] } } }), /pad button 2/);
  assert.throws(() => defineActions({ id: 'bad', actions: { a: { key: 'KeyW' } } }), /move and a/);
});

test('reloading never resets, whatever was saved before', () => {
  const p = page();
  try {
    const old = { ...DEFAULT_ARTERY_KEYMAP, reset: 'KeyR' }; // what every game saved until now
    for (const settings of [{}, { keymap: old }, { keymap: { ...old, ability: 'KeyG' } }]) {
      const input = new ArteryInput({ saveManager: store(settings) });
      p.key(input.keymap.reload);
      assert.deepEqual([input.justPressed('reload'), input.justPressed('reset')], [true, false]);
      assert.equal(input.keymap.reset, 'Backspace');
      p.up(input.keymap.reload);
    }
    assert.equal(new ArteryInput({ saveManager: store({ keymap: { ...old, ability: 'KeyG' } }) }).keymap.ability, 'KeyG');
    const walking = new ArteryInput({ actions: FIRST_PERSON_ACTIONS });
    for (const code of ['KeyR', 'Backspace']) p.key(code);
    assert.equal(walking.justPressed('reset'), false, 'walking has no reset at all');
    assert.equal(walking.justPressed('reload'), true);
  } finally { p.close(); }
});

test('saved keys settle without a clash and without losing choices', () => {
  const usual = settleKeys(DEFAULT_ACTIONS);
  assert.deepEqual(usual, { ...DEFAULT_ARTERY_KEYMAP });
  const swapped = settleKeys(DEFAULT_ACTIONS, { ...DEFAULT_ARTERY_KEYMAP, ability: 'KeyF', interact: 'KeyQ' });
  assert.deepEqual([swapped.ability, swapped.interact], ['KeyF', 'KeyQ']);
  const junk = settleKeys(DEFAULT_ACTIONS, { ability: 'KeyW', camera: 7, menu: 'KeyM', grenade: 'KeyG' });
  assert.deepEqual([junk.ability, junk.camera, junk.menu, junk.grenade], ['KeyQ', 'KeyV', 'Escape', 'KeyG']);
  const both = settleKeys(DEFAULT_ACTIONS, { ability: 'KeyT', camera: 'KeyT' });
  assert.deepEqual([both.ability, both.camera], ['KeyT', 'KeyV']);
  assert.deepEqual(findConflicts(DEFAULT_ACTIONS, both), []);
});

test('changing a key refuses a taken one and says who has it', () => {
  const p = page();
  try {
    const saves = store();
    const input = new ArteryInput({ saveManager: saves, actions: FIRST_PERSON_ACTIONS });
    const seen = [];
    const rebind = (action, code) => { input.beginRebind(action, (...a) => seen.push(a)); p.key(code); p.up(code); };
    rebind('reload', 'KeyF');
    rebind('reload', 'KeyW');
    rebind('reload', 'ShiftRight');
    rebind('reload', 'Escape');
    rebind('reload', 'KeyT');
    assert.deepEqual(seen, [['KeyR', false, 'interact'], ['KeyR', false, 'move'], ['KeyR', false, 'sprint'], ['KeyR', true, null], ['KeyT', false, null]]);
    assert.equal(input.setKeyBinding('pause', 'KeyO'), false);
    input.beginRebind('aim', () => {});
    p.fire('pointerdown', { pointerType: 'mouse', button: 1 });
    assert.equal(input.keymap.aim, 'Mouse1');
    // Closing the list, or pressing something else on the page, leaves the key as it was
    const answers = [], ask = () => input.beginRebind('aim', (...a) => answers.push(a));
    ask(); input.cancelRebind(); input.cancelRebind();
    ask(); p.fire('pointerdown', { pointerType: 'mouse', button: 0, target: { closest: () => true } });
    ask(); p.fire('pointerdown', { pointerType: 'touch', button: 0 });
    p.key('KeyG'); p.up('KeyG');
    assert.deepEqual(answers, Array(3).fill(['Mouse1', true, null]));
    assert.equal(input.keymap.aim, 'Mouse1');
    // Each map remembers its own keys
    input.useActions(null);
    assert.equal(input.keymap.reload, 'KeyR');
    const next = new ArteryInput({ saveManager: store(JSON.parse(JSON.stringify(saves.state.settings))), actions: FIRST_PERSON_ACTIONS });
    assert.deepEqual([next.keymap.reload, next.keymap.aim, next.getGlyph('reload')], ['KeyT', 'Mouse1', 'T']);
    next.resetKeyBindings();
    assert.equal(next.keymap.reload, 'KeyR');
  } finally { p.close(); }
});

test('prompts name the control that really works on each device', () => {
  const input = new ArteryInput({ actions: FIRST_PERSON_ACTIONS });
  const say = (device, ...names) => { input.device = device; return names.map((n) => input.getGlyph(n)); };
  assert.deepEqual(say('keyboard', 'fire', 'leanLeft', 'crouch'), ['LMB', 'Q', 'C']);
  assert.deepEqual(say('xbox', 'fire', 'leanLeft', 'crouch'), ['RT', 'LB', 'B']);
  assert.deepEqual(say('dualsense', 'fire', 'light'), ['R2', '▲']);
  assert.deepEqual(say('touch', 'interact', 'leanRight'), ['USE', 'LEAN R']);
  // The default map prints what it always did
  input.useActions(null);
  assert.deepEqual(say('xbox', 'confirm', 'ability', 'boost', 'camera', 'reset', 'menu', 'slot1'), ['A', 'X', 'LB', 'Y', 'VIEW', 'MENU', 'D-L']);
  assert.deepEqual(say('dualsense', 'confirm', 'menu', 'slot2', 'reload'), ['✕', 'OPT', '▲', 'R']);
  assert.deepEqual(say('touch', 'confirm', 'boost', 'camera', 'reset'), ['TAP', 'HOLD', 'CAM', 'RST']);
  for (const [name, a] of Object.entries(FIRST_PERSON_ACTIONS.actions)) assert.ok(a.touch, `${name} works on a phone`);
});

test('keys, mouse, pad and touch all arrive as actions, with the time they happened', () => {
  const p = page();
  try {
    const heard = [];
    const input = new ArteryInput({ actions: FIRST_PERSON_ACTIONS, onAction: (...a) => heard.push(a) });
    p.fire('pointerdown', { pointerType: 'mouse', button: 0, buttons: 1, timeStamp: 10.5 });
    p.key('Space', 11);
    p.fire('pointermove', { pointerType: 'mouse', button: 2, buttons: 3, timeStamp: 12 });
    p.fire('pointermove', { pointerType: 'mouse', button: 0, buttons: 2, timeStamp: 13 });
    p.up('Space', 14);
    p.fire('pointerup', { pointerType: 'mouse', button: 2, buttons: 0, timeStamp: 15 });
    assert.deepEqual(heard, [['fire', true, 10.5], ['aim', true, 12], ['fire', false, 14], ['aim', false, 15]]);
    p.fire('pointerdown', { pointerType: 'mouse', button: 0, buttons: 1, target: { closest: () => ({}) } });
    assert.equal(input.isDown('fire'), false, 'a click on a button is not a shot');
    heard.length = 0;
    p.pad(7, 1);
    input.poll();
    assert.deepEqual([input.isDown('fire'), input.justPressed('crouch'), input.device], [true, true, 'xbox']);
    p.pad();
    input.endFrame(); input.poll();
    input.holdTouch('leanLeft', true, 20);
    input.holdTouch('crouch', true, 21);
    p.fire('blur', {});
    assert.equal(heard.filter(([, d]) => d).length, heard.filter(([, d]) => !d).length, 'everything pressed was let go');
    assert.deepEqual([input.isDown('leanLeft'), input.isDown('crouch')], [false, false]);
    // Straight into the clock, so the tick is the one the event belongs to
    const clock = new ArteryFixedClock(), ticks = [];
    clock.reset(0);
    input.onAction = (name, down, at) => clock.input(name, [down], at);
    p.key('KeyR', 40);
    p.up('KeyR', 70);
    clock.advance(100, (tick, inputs) => inputs.forEach((i) => ticks.push([tick, i.name, i.args[0]])));
    assert.deepEqual(ticks, [[2, 'reload', true], [4, 'reload', false]]);
  } finally { p.close(); }
});

test('a trigger held into a pause or another map is let go, and counts again after a fresh press', () => {
  const p = page();
  try {
    const heard = [];
    const input = new ArteryInput({ actions: FIRST_PERSON_ACTIONS, onAction: (name, down) => heard.push(`${name} ${down ? 'down' : 'up'}`) });
    const poll = (...buttons) => { p.pad(...buttons); input.poll(); const just = input.justPressed('fire'); input.endFrame(); return just; };
    poll(7);
    input.releaseKeys();
    assert.deepEqual(heard, ['fire down', 'fire up'], 'the game hears about it before it pauses');
    assert.deepEqual([poll(7), input.isDown('fire')], [false, false], 'still squeezed, still not firing');
    poll();
    assert.deepEqual([poll(7), input.isDown('fire')], [true, true]);
    heard.length = 0;
    input.useActions(null);
    assert.deepEqual(heard, ['fire up']);
    poll(7);
    assert.deepEqual(heard, ['fire up'], 'and it is not a shot in the next map');
  } finally { p.close(); }
});

test('a key held across a change of map does not press again, and walking carries on', () => {
  const p = page();
  try {
    const input = new ArteryInput({ actions: FIRST_PERSON_ACTIONS });
    p.key('KeyW', 1);
    p.key('KeyF', 2);
    assert.equal(input.justPressed('interact'), true);
    input.useActions(null);
    input.endFrame();
    p.fire('keydown', { code: 'KeyF', repeat: true });
    assert.deepEqual([input.justPressed('interact'), input.isDown('interact')], [false, false]);
    input.poll();
    assert.equal(input.moveStick.y, -1);
    p.up('KeyF', 3);
    p.key('KeyF', 4);
    assert.equal(input.justPressed('interact'), true);
  } finally { p.close(); }
});

test('the key press that changes a control is not also a press in the game', () => {
  const p = page();
  try {
    const input = new ArteryInput({});
    let heard = 0;
    window.addEventListener('keydown', () => heard++);
    input.beginRebind('reset', () => {});
    p.key('KeyT', 1);
    assert.deepEqual([input.keymap.reset, heard], ['KeyT', 0]);
    p.key('KeyT', 2);
    assert.equal(heard, 1);
  } finally { p.close(); }
});

test('arrow keys walk, or look around when the map says so', () => {
  const p = page();
  try {
    for (const arrows of ['move', 'look']) {
      const input = new ArteryInput({ actions: defineActions({ id: `arrows-${arrows}`, arrows, actions: {} }) });
      p.key('ArrowRight'); p.key('KeyW'); input.poll();
      const { moveStick: m, aimStick: a } = input;
      if (arrows === 'move') assert.ok(m.x > 0.7 && m.y < -0.7 && a.mag === 0);
      else assert.deepEqual([m.x, m.y, a.x, a.y, a.mag], [0, -1, 1, 0, 1]);
    }
    assert.throws(() => defineActions({ id: 'bad', arrows: 'fly', actions: {} }), /arrows can move or look/);
  } finally { p.close(); }
});

test('a phone says touch from the start, and the first touch is still news', () => {
  const p = page();
  try {
    window.matchMedia = () => ({ matches: true });
    const heard = [], input = new ArteryInput({ onDeviceChange: (d) => heard.push(d) });
    assert.equal(input.device, 'touch');
    p.fire('pointerdown', { pointerType: 'touch' }); p.fire('pointerdown', { pointerType: 'touch' });
    assert.deepEqual(heard, ['touch']);
    p.key('KeyW'); p.fire('pointerdown', { pointerType: 'touch' });
    assert.deepEqual(heard, ['touch', 'keyboard', 'touch']);
  } finally { p.close(); }
});

test('a button of your own answers a second finger, and never answers twice', () => {
  const on = {}, btn = { addEventListener: (name, fn) => { on[name] = fn; } };
  let count = 0;
  onPress(btn, () => count++);
  const after = (...events) => { count = 0; for (const [name, e] of events) on[name](e); return count; };
  const touch = ['pointerdown', { pointerType: 'touch' }], mouse = ['pointerdown', { pointerType: 'mouse' }], click = ['click', { detail: 1 }], enter = ['click', { detail: 0 }];
  assert.equal(after(touch), 1); // the thumb's on the stick, so no click ever comes
  assert.equal(after(touch, click), 1);
  assert.equal(after(mouse, click), 1);
  assert.equal(after(enter), 1);
  assert.equal(after(touch, enter), 2);
  assert.equal(after(touch, mouse, click), 2);
});

test("the pad's arrows walk like the stick, unless an action already uses them", () => {
  const p = page();
  try {
    const walk = new ArteryInput({ actions: defineActions({ id: 'walk', actions: { jump: { key: 'Space', pad: 0 } } }) });
    p.pad(15, 13);
    walk.poll();
    assert.ok(walk.moveStick.x > 0.7 && walk.moveStick.y > 0.7 && walk.moveStick.mag <= 1);
    p.pad();
    walk.poll();
    assert.equal(walk.moveStick.mag, 0);
    const fight = new ArteryInput({ actions: FIRST_PERSON_ACTIONS }); // the light is on the up arrow
    p.pad(12);
    fight.poll();
    assert.equal(fight.moveStick.mag, 0);
    assert.equal(fight.dpad.y, -1);
  } finally { p.close(); }
});
