// Artery Engine SDK — Unified Gamepad, Mobile Twin-Stick Touch, Haptics & Dynamic HUD Glyphs (`artery-input.js`)
// Unifies Keyboard/Mouse, Xbox/XInput, PS5 DualSense, and Mobile Touch into one zero-GC polling frame, with one
// action map per kind of play (`useActions`), rumble, and `[data-artery-glyph]` prompts that follow the device.

import { DEFAULT_ACTIONS, MOVE_KEYS, conflictFor, defaultKeys, glyphFor, keysFor, settleKeys } from './artery-actions.js?v=e0aac82e5a';
import { mountActionDeck, mountTwinStick } from './artery-touch.js?v=e0aac82e5a';

export { DEFAULT_ARTERY_KEYMAP } from './artery-actions.js?v=e0aac82e5a';

const TAB_GUARD_STORAGE_KEY = 'artery_tab_guard_v1';

/**
 * ArteryTabGuard — Prevents accidental `⌘+W` / `Ctrl+W` / `⌘+R` / Mouse-Back / Swipe-Back browser tab exits
 * during active WASD gameplay, flushes stuck macOS `Meta` keys, and locks system keys in Fullscreen via
 * Chromium's `navigator.keyboard.lock(...)`.
 */
export class ArteryTabGuard {
  constructor(opts = {}) {
    this.saveManager = opts.saveManager || null;
    this.onShieldNotice = opts.onShieldNotice || null;
    this.onMetaFlush = opts.onMetaFlush || null;
    this.gameplayActive = opts.gameplayActive !== undefined ? Boolean(opts.gameplayActive) : false;
    this._userInteracted = false;

    const savedPref = this.saveManager?.state?.settings?.tabCloseGuard;
    if (typeof savedPref === 'boolean') {
      this.enabled = savedPref;
    } else {
      try {
        const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(TAB_GUARD_STORAGE_KEY) : null;
        this.enabled = raw === null ? true : raw === '1';
      } catch (_) {
        this.enabled = true;
      }
    }

    if (typeof window !== 'undefined') {
      this._install();
    }
  }

  isStandalone() {
    if (typeof window === 'undefined') return false;
    return Boolean(
      window.__ARTERY_STANDALONE__ ||
      window.location?.protocol === 'artery:' ||
      (typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches)
    );
  }

  setEnabled(on) {
    this.enabled = Boolean(on);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(TAB_GUARD_STORAGE_KEY, this.enabled ? '1' : '0');
      }
    } catch (_) {}
    if (this.saveManager?.state?.settings) {
      this.saveManager.state.settings.tabCloseGuard = this.enabled;
      this.saveManager.markDirty('tab_close_guard');
    }
    this._syncStandaloneBridge();
    return this.enabled;
  }

  setGameplayActive(active) {
    this.gameplayActive = Boolean(active);
    this._syncStandaloneBridge();
  }

  _syncStandaloneBridge() {
    if (typeof window !== 'undefined') {
      window.__ARTERY_GAMEPLAY_ACTIVE__ = Boolean(this.enabled && this.gameplayActive);
    }
  }

  async toggleFullscreenLock(targetEl = typeof document !== 'undefined' ? document.documentElement : null) {
    if (typeof document === 'undefined' || !targetEl) return false;
    try {
      if (!document.fullscreenElement) {
        await targetEl.requestFullscreen();
        if (navigator.keyboard && typeof navigator.keyboard.lock === 'function') {
          try {
            await navigator.keyboard.lock([
              'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyR', 'KeyQ', 'KeyE', 'KeyC', 'KeyX', 'KeyF', 'ControlLeft', 'Tab', 'Escape',
            ]);
          } catch (_) {}
        }
        return true;
      } else {
        if (navigator.keyboard && typeof navigator.keyboard.unlock === 'function') {
          try { navigator.keyboard.unlock(); } catch (_) {}
        }
        await document.exitFullscreen();
        return false;
      }
    } catch (_) {
      return Boolean(document.fullscreenElement);
    }
  }

  _install() {
    // Prevent macOS two-finger horizontal trackpad swipe from navigating Back/Forward out of the game!
    if (typeof document !== 'undefined' && !document.getElementById('artery-tabguard-css')) {
      const st = document.createElement('style');
      st.id = 'artery-tabguard-css';
      st.textContent = `
        html, body { overscroll-behavior: none; }
        .artery-shield-toast {
          position: fixed; top: 14px; left: 50%; transform: translateX(-50%);
          z-index: 9500; pointer-events: none;
          background: rgba(11, 15, 24, 0.94); border: 1px solid rgba(251, 191, 36, 0.65);
          color: #fef3c7; padding: 6px 13px;
          font: 700 11px/1.2 "Chakra Petch", "JetBrains Mono", monospace;
          letter-spacing: 0.08em; text-transform: uppercase;
          clip-path: polygon(6px 0, 100% 0, 100% calc(100% - 6px), calc(100% - 6px) 100%, 0 100%, 0 6px);
          box-shadow: 0 10px 26px rgba(0, 0, 0, 0.7);
          opacity: 0; transition: opacity 160ms ease;
        }
        .artery-shield-toast.is-on { opacity: 1; }
      `;
      document.head.appendChild(st);
    }

    const markInteract = () => { this._userInteracted = true; };
    window.addEventListener('pointerdown', markInteract, { passive: true });

    // Layer 1: Active-Session beforeunload shield — stops accidental ⌘+W / Ctrl+W / ⌘+R from silently closing the tab!
    window.addEventListener('beforeunload', (e) => {
      if (!this.enabled || !this.gameplayActive || !this._userInteracted || this.isStandalone()) return;
      e.preventDefault();
      e.returnValue = '';
      return '';
    });

    // Layer 2: Block Mouse Thumb Back/Forward buttons (buttons 3 & 4) from navigating away mid-fight!
    const blockMouseNav = (e) => {
      if (this.enabled && (e.button === 3 || e.button === 4)) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener('mousedown', blockMouseNav, { capture: true });
    window.addEventListener('mouseup', blockMouseNav, { capture: true });
    window.addEventListener('auxclick', blockMouseNav, { capture: true });

    // Layer 3: Intercept preventable browser chords (⌘/Ctrl + R/S/D/F/G/P, Backspace, Tab) & flush macOS Meta stuck keys!
    window.addEventListener('keydown', (e) => {
      this._userInteracted = true;
      const tag = e.target && e.target.tagName;
      const inField = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || (e.target && e.target.isContentEditable);
      if (inField) return;

      if (e.code === 'F11') {
        e.preventDefault();
        this.toggleFullscreenLock();
        return;
      }

      if (e.code === 'MetaLeft' || e.code === 'MetaRight') {
        if (this.onMetaFlush) this.onMetaFlush();
      }

      if (!this.enabled || !this.gameplayActive) return;

      if (e.code === 'Backspace' || e.code === 'Tab') {
        e.preventDefault();
        return;
      }

      // Never intercept ControlLeft/ControlRight crouch + WASD movement! Only intercept Command (⌘) on macOS
      // or explicit non-movement browser chords (Cmd/Ctrl+R, S, P). Accidental Ctrl+W on Windows is guarded by beforeunload.
      if (e.metaKey) {
        if (this.onMetaFlush) this.onMetaFlush();
        const guardedMeta = (
          e.code === 'KeyW' || e.code === 'KeyR' || e.code === 'KeyS' ||
          e.code === 'KeyD' || e.code === 'KeyF' || e.code === 'KeyG' || e.code === 'KeyP'
        );
        if (guardedMeta) {
          e.preventDefault();
          this._flashShieldToast(
            this.isStandalone()
              ? '⌘ SHORTCUT LOCKED DURING ACTIVE MATCH'
              : '⌘W / ⌘R SHIELD ACTIVE · PRESS [F11] FOR FULLSCREEN KEY-LOCK'
          );
        }
      } else if (e.ctrlKey && (e.code === 'KeyR' || e.code === 'KeyP')) {
        e.preventDefault();
      }
    }, { capture: true });

    window.addEventListener('keyup', (e) => {
      if (e.code === 'MetaLeft' || e.code === 'MetaRight') {
        if (this.onMetaFlush) this.onMetaFlush();
      }
    }, { capture: true });

    this._syncStandaloneBridge();
  }

  _flashShieldToast(msg) {
    if (this.onShieldNotice) this.onShieldNotice(msg);
    if (typeof document === 'undefined') return;
    let el = document.getElementById('artery-shield-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'artery-shield-toast';
      el.className = 'artery-shield-toast';
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.classList.add('is-on');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => {
      if (el) el.classList.remove('is-on');
    }, 2100);
  }
}

function applyRadialDeadzone(out, x, y, dz = 0.16) {
  const mag = Math.hypot(x, y);
  if (mag <= dz) {
    out.x = 0;
    out.y = 0;
    out.mag = 0;
    return out;
  }
  const norm = Math.min(1, (mag - dz) / Math.max(0.01, 1 - dz));
  const inv = norm / mag;
  out.x = x * inv;
  out.y = y * inv;
  out.mag = norm;
  return out;
}

export class ArteryInput {
  constructor(opts = {}) {
    this.saveManager = opts.saveManager || null;
    const saved = this.saveManager ? this.saveManager.getSettings() : null;

    this.rumbleEnabled = typeof saved?.rumbleEnabled === 'boolean' ? saved.rumbleEnabled : Boolean(opts.rumbleEnabled ?? true);

    this.device = 'keyboard'; // 'keyboard' | 'xbox' | 'dualsense' | 'touch'
    this.gamepadName = '';
    this.gamepadConnected = false;
    this.onDeviceChange = opts.onDeviceChange || null;

    this._keysDown = new Set();
    this._keysJust = new Set();
    this._gpPrevBtns = new Uint8Array(20);
    this._gpCurrBtns = new Uint8Array(20);
    this._gpSpent = new Uint8Array(20); // held through releaseKeys, so ignored until let go
    this._gpJust = new Set();
    this._touchJust = new Set();
    this._touchHeld = new Set();
    this._held = new Set();
    // Called when an action starts or stops, with the event's own time: feed it to ArteryFixedClock.
    this.onAction = opts.onAction || null;
    this.lastConflict = null;
    this._keymapOption = opts.keymap || {};

    this.moveStick = { x: 0, y: 0, mag: 0 };
    this.dpad = { x: 0, y: 0 }; // the pad's arrows on their own, whatever they're bound to
    this.aimStick = { x: 0, y: 0, mag: 0 };
    this._gpLeft = { x: 0, y: 0, mag: 0 };
    this._gpRight = { x: 0, y: 0, mag: 0 };
    this._touchLeft = { x: 0, y: 0, mag: 0, active: false, pointerId: -1, ox: 0, oy: 0 };
    this._touchRight = { x: 0, y: 0, mag: 0, active: false, pointerId: -1, ox: 0, oy: 0 };

    this._rebindPending = null;
    this._touchDeckEl = null;
    this._actionDeckEl = null;
    this._actionDeckIn = null;
    this._touchForceShow = false;
    this._touchAutoVehicle = false;
    this.isCoarsePointer = typeof window !== 'undefined' && Boolean(window.matchMedia?.('(pointer: coarse)').matches);
    this._told = 'keyboard'; // what onDeviceChange last heard, so a phone's first touch still counts as news
    if (this.isCoarsePointer) this.device = 'touch';
    this.useActions(opts.actions);

    this.tabGuard = null;
    if (typeof window === 'undefined') return;
    this.tabGuard = new ArteryTabGuard({
      saveManager: this.saveManager,
      gameplayActive: opts.gameplayActive ?? true,
      onMetaFlush: () => this.releaseKeys(),
    });
    this._bindDomListeners();
    this.refreshGlyphs();
  }

  _bindDomListeners() {
    window.addEventListener('keydown', (e) => {
      if (this._rebindPending) {
        // The game may listen here too, and this press isn't for it
        e.preventDefault();
        e.stopImmediatePropagation();
        this._finishRebind(e.code);
        return;
      }

      const tag = e.target && e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      // Only skip gameplay input when macOS Command (⌘) is held; NEVER block ControlLeft crouch + WASD!
      if (e.metaKey) return;
      // A repeat of a key that was let go for the player isn't a new press
      if (!e.repeat || this._keysDown.has(e.code)) this._press(e.code, e.timeStamp);
      this._setDevice('keyboard');
    });
    window.addEventListener('keyup', (e) => this._release(e.code, e.timeStamp));
    window.addEventListener('blur', () => this.releaseKeys());

    // Mouse buttons count as keys, except on the page's own controls
    const forGame = (e) => e.pointerType === 'mouse' && this._usesMouse && !e.target?.closest?.('button, a, input, select, textarea, label, dialog');
    window.addEventListener('pointerdown', (e) => {
      if (!this._rebindPending) return;
      // Pressing anything else on the page means they changed their mind
      if (!forGame(e)) return this.cancelRebind();
      e.preventDefault();
      e.stopImmediatePropagation();
      this._finishRebind(`Mouse${e.button}`);
    }, true);
    window.addEventListener('pointerdown', (e) => {
      if (forGame(e)) this._press(`Mouse${e.button}`, e.timeStamp);
    });
    // A second button held down arrives as a move, so read the buttons and not the event's name
    const buttons = (e) => {
      if (e.pointerType !== 'mouse' || !this._usesMouse) return;
      for (const [code, bit] of [['Mouse0', 1], ['Mouse2', 2], ['Mouse1', 4]]) {
        if (!(e.buttons & bit)) this._release(code, e.timeStamp);
        else if (e.button >= 0 && code === `Mouse${e.button}` && !this._keysDown.has(code)) this._press(code, e.timeStamp);
      }
    };
    window.addEventListener('pointermove', buttons, { passive: true });
    window.addEventListener('pointerup', buttons);
    window.addEventListener('pointercancel', buttons);

    window.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') {
        this.isCoarsePointer = true;
        this._setDevice('touch');
        this._syncTouchDeckVisibility();
      } else if (e.pointerType === 'mouse' && this.device === 'touch') {
        this._setDevice('keyboard');
      }
    }, { passive: true });

    window.addEventListener('gamepadconnected', (e) => {
      this.gamepadConnected = true;
      this.gamepadName = (e.gamepad && e.gamepad.id) || 'Controller';
      this._setDevice(this._classifyGamepad(this.gamepadName));
    });

    window.addEventListener('gamepaddisconnected', () => {
      this.gamepadConnected = false;
      this.gamepadName = '';
      if (this.device === 'xbox' || this.device === 'dualsense') {
        this._setDevice(this.isCoarsePointer ? 'touch' : 'keyboard');
      }
    });
  }

  _classifyGamepad(idStr = '') {
    if (/054c|dualsense|dualshock|playstation|wireless controller/i.test(idStr)) {
      return 'dualsense';
    }
    return 'xbox';
  }

  _setDevice(next) {
    if (next === this.device && next === this._told) return;
    this.device = this._told = next;
    this.refreshGlyphs();
    if (this.onDeviceChange) this.onDeviceChange(this.device, this.gamepadName);
  }

  _press(code, at) {
    if (!this._keysDown.has(code)) this._keysJust.add(code);
    this._keysDown.add(code);
    this._announce(at);
  }

  _release(code, at) {
    if (this._keysDown.delete(code)) this._announce(at);
  }

  // Let go of everything. Call it just before you pause, so nothing is still held on the way back.
  // A button that's really still down counts again once it's been let go and pressed.
  releaseKeys({ keepMoving = false } = {}) {
    for (const code of this._keysDown) if (!keepMoving || !MOVE_KEYS.has(code)) this._keysDown.delete(code);
    this._keysJust.clear();
    for (let b = 0; b < this._gpCurrBtns.length; b++) {
      if (this._gpCurrBtns[b]) this._gpSpent[b] = 1;
      this._gpCurrBtns[b] = 0;
    }
    this._gpJust.clear();
    this._touchHeld.clear();
    this._syncTouchButtons();
    this._announce(typeof performance !== 'undefined' ? performance.now() : 0);
  }

  _announce(at) {
    if (!this.onAction) return;
    for (const name of this.actions.names) {
      const down = this.isDown(name);
      if (down === this._held.has(name)) continue;
      if (down) this._held.add(name); else this._held.delete(name);
      this.onAction(name, down, at);
    }
  }

  // Switch to another map from defineActions(), or null for the shared default. Only the actions in
  // the map respond, each map keeps its own saved keys, and prompts update to match.
  useActions(map) {
    const next = map || DEFAULT_ACTIONS;
    if (next !== this.actions) {
      if (this.actions) this.releaseKeys({ keepMoving: true });
      this.actions = next;
      if (this._actionDeckIn) this.mountTouchDeck(this._actionDeckIn);
    }
    this._loadKeys();
    return this.actions;
  }

  _loadKeys() {
    const settings = this.saveManager ? this.saveManager.getSettings() : null;
    const isDefault = this.actions === DEFAULT_ACTIONS;
    const saved = isDefault ? settings?.keymap : settings?.keymaps?.[this.actions.id];
    this.keymap = settleKeys(this.actions, { ...saved, ...(isDefault ? this._keymapOption : null) });
    this._readKeys();
  }

  _readKeys() {
    this._codes = {};
    for (const name of new Set([...this.actions.names, ...Object.keys(this.keymap)])) this._codes[name] = keysFor(this.actions, this.keymap, name);
    this._usesMouse = Object.values(this._codes).some((codes) => codes.some((c) => c.startsWith('Mouse')));
    this.refreshGlyphs();
  }

  _saveKeys() {
    if (this.saveManager) {
      this.saveManager.updateSettings(this.actions === DEFAULT_ACTIONS
        ? { keymap: { ...this.keymap } }
        : { keymaps: { ...this.saveManager.getSettings().keymaps, [this.actions.id]: { ...this.keymap } } });
    }
    this._readKeys();
  }

  // False when the key is taken. `lastConflict` then names the action that has it, or 'move' or 'browser'.
  setKeyBinding(action, code) {
    this.lastConflict = null;
    if (!action || !code || this.actions.actions[action]?.fixed) return false;
    this.lastConflict = conflictFor(this.actions, this.keymap, action, code);
    if (this.lastConflict) return false;
    this.keymap[action] = code;
    this._saveKeys();
    return true;
  }

  resetKeyBindings() {
    this.keymap = defaultKeys(this.actions);
    this._saveKeys();
  }

  // The next key becomes the action's key. cb gets the key it has now, whether the player pressed
  // Esc, and who already owns the key they tried, if anyone.
  beginRebind(action, cb) {
    this._rebindPending = { action, cb };
  }

  // Call it when the list of keys closes, or the next key pressed in the game is taken for an answer
  cancelRebind() {
    if (this._rebindPending) this._finishRebind('Escape');
  }

  _finishRebind(code) {
    const { action, cb } = this._rebindPending;
    this._rebindPending = null;
    const cancelled = code === 'Escape';
    this.lastConflict = null;
    if (!cancelled) this.setKeyBinding(action, code);
    if (cb) cb(this.keymap[action], cancelled, this.lastConflict);
  }

  setRumbleEnabled(on) {
    this.rumbleEnabled = Boolean(on);
    this.saveManager?.updateSettings({ rumbleEnabled: this.rumbleEnabled });
    if (this.rumbleEnabled) this.rumble(0.45, 90);
    return this.rumbleEnabled;
  }

  getGlyph(action) {
    return glyphFor(this.actions, this.keymap, action, this.device);
  }

  refreshGlyphs(root = typeof document !== 'undefined' ? document : null) {
    for (const el of root?.querySelectorAll?.('[data-artery-glyph]') ?? []) {
      const act = el.getAttribute('data-artery-glyph');
      if (!act) continue;
      const g = this.getGlyph(act);
      el.textContent = el.getAttribute('data-artery-glyph-fmt') === 'bracket' ? `[${g}]` : g;
    }
  }

  /**
   * Poll once at the start of each `requestAnimationFrame` tick before stepping gameplay.
   */
  poll() {
    this._gpJust.clear();
    this._gpLeft.x = 0; this._gpLeft.y = 0; this._gpLeft.mag = 0;
    this._gpRight.x = 0; this._gpRight.y = 0; this._gpRight.mag = 0;

    const pads = (typeof navigator !== 'undefined' && navigator.getGamepads)
      ? navigator.getGamepads()
      : null;
    let activePad = null;
    if (pads) {
      for (let i = 0; i < pads.length; i++) {
        if (pads[i] && pads[i].connected) { activePad = pads[i]; break; }
      }
    }

    if (activePad) {
      this.gamepadConnected = true;
      this.gamepadName = activePad.id || 'Controller';
      const ax = activePad.axes || [];
      applyRadialDeadzone(this._gpLeft, ax[0] || 0, ax[1] || 0, 0.16);
      applyRadialDeadzone(this._gpRight, ax[2] || 0, ax[3] || 0, 0.18);

      let anyInput = this._gpLeft.mag > 0.08 || this._gpRight.mag > 0.08;
      const btns = activePad.buttons || [];
      const n = Math.min(20, btns.length);
      for (let b = 0; b < n; b++) {
        const bObj = btns[b];
        const pressed = Boolean(bObj && (bObj.pressed || bObj.value > 0.45));
        if (!pressed) this._gpSpent[b] = 0;
        this._gpCurrBtns[b] = pressed && !this._gpSpent[b] ? 1 : 0;
        if (pressed) anyInput = true;
        if (pressed && !this._gpPrevBtns[b]) {
          this._gpJust.add(b);
        }
        this._gpPrevBtns[b] = pressed ? 1 : 0;
      }
      if (anyInput) {
        this._setDevice(this._classifyGamepad(this.gamepadName));
      }
    } else {
      this._gpPrevBtns.fill(0);
      this._gpCurrBtns.fill(0);
      this._gpSpent.fill(0);
    }
    if (this.onAction) this._announce(performance.now());

    const btn = this._gpCurrBtns, dx = this.dpad.x = btn[15] - btn[14], dy = this.dpad.y = btn[13] - btn[12];
    // Keys, the pad's arrows and stick, and the touch stick all end up in `this.moveStick`
    const looks = this.actions.arrows === 'look', held = (code) => (this._keysDown.has(code) ? 1 : 0);
    const ax = held('ArrowRight') - held('ArrowLeft'), ay = held('ArrowDown') - held('ArrowUp');
    const kx = looks ? held('KeyD') - held('KeyA') : (held('KeyD') || held('ArrowRight')) - (held('KeyA') || held('ArrowLeft'));
    const ky = looks ? held('KeyS') - held('KeyW') : (held('KeyS') || held('ArrowDown')) - (held('KeyW') || held('ArrowUp'));

    let mx = kx || (this.actions.dpad ? dx : 0), my = ky || (this.actions.dpad ? dy : 0);
    if (this._gpLeft.mag > 0.04) { mx = this._gpLeft.x; my = this._gpLeft.y; }
    if (this._touchLeft.active)  { mx = this._touchLeft.x; my = this._touchLeft.y; }
    const mLen = Math.hypot(mx, my);
    this.moveStick.x = mLen > 1 ? mx / mLen : mx;
    this.moveStick.y = mLen > 1 ? my / mLen : my;
    this.moveStick.mag = Math.min(1, mLen);

    if (this._touchRight.active) {
      this.aimStick.x = this._touchRight.x;
      this.aimStick.y = this._touchRight.y;
      this.aimStick.mag = this._touchRight.mag;
    } else if (looks && (ax || ay)) {
      this.aimStick.x = ax;
      this.aimStick.y = ay;
      this.aimStick.mag = 1;
    } else {
      this.aimStick.x = this._gpRight.x;
      this.aimStick.y = this._gpRight.y;
      this.aimStick.mag = this._gpRight.mag;
    }
  }

  /**
   * Call once at the END of the frame to clear rising-edge latches (`justPressed`).
   */
  endFrame() {
    this._keysJust.clear();
    this._gpJust.clear();
    this._touchJust.clear();
  }

  isDown(action) {
    if (this._touchHeld.has(action)) return true;
    const codes = this._codes[action], pads = this.actions.actions[action]?.pads;
    if (codes) for (let i = 0; i < codes.length; i++) if (this._keysDown.has(codes[i])) return true;
    if (pads) for (let i = 0; i < pads.length; i++) if (this._gpCurrBtns[pads[i]]) return true;
    return false;
  }

  justPressed(action) {
    if (this._touchJust.has(action)) return true;
    const codes = this._codes[action], pads = this.actions.actions[action]?.pads;
    if (codes) for (let i = 0; i < codes.length; i++) if (this._keysJust.has(codes[i])) return true;
    if (pads) for (let i = 0; i < pads.length; i++) if (this._gpJust.has(pads[i])) return true;
    return false;
  }

  // Press or let go of an action from the screen.
  holdTouch(action, down, at = performance.now()) {
    if (down === this._touchHeld.has(action)) return;
    if (down) {
      this._touchHeld.add(action);
      this._touchJust.add(action);
    } else this._touchHeld.delete(action);
    this._syncTouchButtons();
    this._announce(at);
  }

  touchHolds(action) {
    return this._touchHeld.has(action);
  }

  _syncTouchButtons() {
    for (const deck of [this._touchDeckEl, this._actionDeckEl]) {
      if (!deck) continue;
      for (const btn of deck.querySelectorAll('[data-ts-act]')) {
        const held = this._touchHeld.has(btn.dataset.tsAct);
        btn.classList.toggle('is-held', held);
        if (btn.hasAttribute('aria-pressed')) btn.setAttribute('aria-pressed', String(held));
      }
    }
  }

  async rumble(intensity = 0.55, durationMs = 110, weakMult = 1.0, strongMult = 0.82) {
    if (!this.rumbleEnabled || typeof navigator === 'undefined' || !navigator.getGamepads) return false;
    const pads = navigator.getGamepads();
    if (!pads) return false;
    const amp = Math.max(0.05, Math.min(1.0, intensity));
    for (let i = 0; i < pads.length; i++) {
      const p = pads[i];
      if (!p || !p.connected) continue;
      const act = p.vibrationActuator || (p.hapticActuators && p.hapticActuators[0]);
      if (act && typeof act.playEffect === 'function') {
        try {
          await act.playEffect('dual-rumble', {
            startDelay: 0,
            duration: Math.max(25, Math.min(1200, Math.round(durationMs))),
            weakMagnitude: Math.min(1, amp * weakMult),
            strongMagnitude: Math.min(1, amp * strongMult),
          });
          return true;
        } catch (_e) {}
      }
    }
    return false;
  }

  // Two sticks for vehicles. Shown while setVehicleModeActive(true) on a touch screen.
  mountTouchTwinStick(container = document.body) {
    if (this._touchDeckEl || typeof document === 'undefined') return this._touchDeckEl;
    this._touchDeckEl = mountTwinStick(this, container);
    this._syncTouchDeckVisibility();
    return this._touchDeckEl;
  }

  // A walking stick and a button for every action in the current map. Shown on a touch screen
  // while the map isn't the default one. It rebuilds itself when you switch maps.
  mountTouchDeck(container = document.body) {
    if (typeof document === 'undefined') return null;
    this._actionDeckIn = container;
    this._actionDeckEl?.remove();
    Object.assign(this._touchLeft, { active: false, pointerId: -1, x: 0, y: 0, mag: 0 });
    this._actionDeckEl = this.actions === DEFAULT_ACTIONS ? null : mountActionDeck(this, container, this.actions);
    this._syncTouchDeckVisibility();
    return this._actionDeckEl;
  }

  setVehicleModeActive(isVehicle) {
    this._touchAutoVehicle = Boolean(isVehicle);
    this._syncTouchDeckVisibility();
  }

  setTouchTwinStickVisible(forceShow) {
    this._touchForceShow = Boolean(forceShow);
    if (this._touchForceShow && !this._touchDeckEl && typeof document !== 'undefined') {
      this.mountTouchTwinStick(document.body);
    }
    this._syncTouchDeckVisibility();
    return this._touchForceShow;
  }

  _syncTouchDeckVisibility() {
    this._actionDeckEl?.classList.toggle('is-visible', this.isCoarsePointer);
    if (!this._touchDeckEl) return;
    const show = this._touchForceShow || (this._touchAutoVehicle && this.isCoarsePointer);
    this._touchDeckEl.classList.toggle('is-visible', show);
  }
}
