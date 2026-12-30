// Artery Engine SDK v0.5.0 — Unified Gamepad, Mobile Twin-Stick Touch, Haptics & Dynamic HUD Glyphs (`artery-input.js`)
// Unifies Keyboard/Mouse, Xbox/XInput, PS5 DualSense, and Mobile Twin-Stick Touch into one zero-GC polling frame:
//   - Automatic device detection (`keyboard` | `xbox` | `dualsense` | `touch`) + live `[data-artery-glyph]` DOM updates
//   - Dual-motor controller rumble (`rumble(intensity, durationMs)`) via `GamepadHapticActuator`
//   - Rebindable keybindings persisted through `ArterySaveManager`
//   - Diegetic Gunmetal Floating Twin-Stick Touch Deck for 3rd-person vehicle/action slices on mobile & tablets

export const DEFAULT_ARTERY_KEYMAP = {
  confirm:  'Space',
  ability:  'KeyQ',
  boost:    'ShiftLeft',
  crouch:   'ControlLeft',
  reload:   'KeyR',
  interact: 'KeyF',
  silencer: 'KeyX',
  camera:   'KeyV',
  reset:    'KeyR',
  menu:     'Escape',
  slot1:    'Digit1',
  slot2:    'Digit2',
  slot3:    'Digit3',
  slot4:    'Digit4',
};

const RESERVED_MOVEMENT_CODES = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Escape', 'Tab']);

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

// Standard W3C Gamepad button indices
const GP_BTN_FOR_ACTION = {
  confirm: 0,  // Cross / A (Spin / Fire / Confirm)
  cancel:  1,  // Circle / B
  ability: 2,  // Square / X (Airstrike / HE Salvo / Auto-Spin)
  camera:  3,  // Triangle / Y (Camera Toggle)
  boost:   4,  // L1 / LB (Turbine Nitro / Attack-Move)
  fireAlt: 7,  // R2 / RT (Primary Trigger Fire / Spin)
  slot1:   14, // D-Pad Left
  slot2:   12, // D-Pad Up
  slot3:   15, // D-Pad Right
  reset:   8,  // Select / Share
  menu:    9,  // Options / Menu
};

const GLYPH_TABLE = {
  keyboard: {
    confirm: 'SPACE',
    ability: 'Q',
    boost:   'SHIFT',
    camera:  'V',
    reset:   'R',
    menu:    'ESC',
    slot1:   '1',
    slot2:   '2',
    slot3:   '3',
  },
  xbox: {
    confirm: 'A',
    ability: 'X',
    boost:   'LB',
    camera:  'Y',
    reset:   'VIEW',
    menu:    'MENU',
    slot1:   'D-L',
    slot2:   'D-U',
    slot3:   'D-R',
  },
  dualsense: {
    confirm: '✕',
    ability: '□',
    boost:   'L1',
    camera:  '△',
    reset:   'CREATE',
    menu:    'OPT',
    slot1:   '◀',
    slot2:   '▲',
    slot3:   '▶',
  },
  touch: {
    confirm: 'TAP',
    ability: 'TAP',
    boost:   'HOLD',
    camera:  'CAM',
    reset:   'RST',
    menu:    'MENU',
    slot1:   '1',
    slot2:   '2',
    slot3:   '3',
  },
};

function prettyKeyLabel(code) {
  if (!code) return '?';
  if (code === 'Space') return 'SPACE';
  if (code === 'Escape') return 'ESC';
  if (code.startsWith('Control')) return 'CTRL';
  if (code.startsWith('Shift')) return 'SHIFT';
  if (code.startsWith('Key')) return code.slice(3).toUpperCase();
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Arrow')) return code.slice(5, 7).toUpperCase();
  return code.toUpperCase();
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

    this.keymap = {
      ...DEFAULT_ARTERY_KEYMAP,
      ...(saved && saved.keymap ? saved.keymap : {}),
      ...(opts.keymap || {}),
    };
    for (const [act, code] of Object.entries(this.keymap)) {
      if (act !== 'menu' && RESERVED_MOVEMENT_CODES.has(code)) {
        this.keymap[act] = DEFAULT_ARTERY_KEYMAP[act] || code;
      }
    }
    this.rumbleEnabled = saved && typeof saved.rumbleEnabled === 'boolean'
      ? saved.rumbleEnabled
      : (opts.rumbleEnabled !== undefined ? Boolean(opts.rumbleEnabled) : true);

    this.device = 'keyboard'; // 'keyboard' | 'xbox' | 'dualsense' | 'touch'
    this.gamepadName = '';
    this.gamepadConnected = false;
    this.onDeviceChange = opts.onDeviceChange || null;

    this._keysDown = new Set();
    this._keysJust = new Set();
    this._gpPrevBtns = new Uint8Array(20);
    this._gpCurrBtns = new Uint8Array(20);
    this._gpJust = new Set();
    this._touchJust = new Set();
    this._touchHeld = new Set();

    this.moveStick = { x: 0, y: 0, mag: 0 };
    this.aimStick = { x: 0, y: 0, mag: 0 };
    this._gpLeft = { x: 0, y: 0, mag: 0 };
    this._gpRight = { x: 0, y: 0, mag: 0 };
    this._touchLeft = { x: 0, y: 0, mag: 0, active: false, pointerId: -1, ox: 0, oy: 0 };
    this._touchRight = { x: 0, y: 0, mag: 0, active: false, pointerId: -1, ox: 0, oy: 0 };

    this._rebindPending = null;
    this._touchDeckEl = null;
    this._touchForceShow = false;
    this._touchAutoVehicle = false;
    this.isCoarsePointer = typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(pointer: coarse)').matches
      : false;

    if (typeof window !== 'undefined') {
      this.tabGuard = new ArteryTabGuard({
        saveManager: this.saveManager,
        gameplayActive: opts.gameplayActive ?? true,
        onMetaFlush: () => {
          this._keysDown.clear();
          this._keysJust.clear();
        },
      });
      this._bindDomListeners();
      this.refreshGlyphs();
    } else {
      this.tabGuard = null;
    }
  }

  _bindDomListeners() {
    window.addEventListener('keydown', (e) => {
      if (this._rebindPending) {
        e.preventDefault();
        e.stopPropagation();
        const { action, cb } = this._rebindPending;
        this._rebindPending = null;
        if (e.code !== 'Escape') {
          this.setKeyBinding(action, e.code);
        }
        if (cb) cb(this.keymap[action], e.code === 'Escape');
        return;
      }

      const tag = e.target && e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      // Only skip gameplay input when macOS Command (⌘) is held; NEVER block ControlLeft crouch + WASD!
      if (e.metaKey) return;

      if (!this._keysDown.has(e.code)) {
        this._keysJust.add(e.code);
      }
      this._keysDown.add(e.code);
      this._setDevice('keyboard');
    });

    window.addEventListener('keyup', (e) => {
      this._keysDown.delete(e.code);
    });

    window.addEventListener('blur', () => {
      this._keysDown.clear();
      this._keysJust.clear();
    });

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
    if (next === this.device) return;
    this.device = next;
    this.refreshGlyphs();
    if (this.onDeviceChange) this.onDeviceChange(this.device, this.gamepadName);
  }

  setKeyBinding(action, code) {
    if (!action || !code) return false;
    if (RESERVED_MOVEMENT_CODES.has(code)) return false;
    this.keymap[action] = code;
    if (this.saveManager) {
      this.saveManager.updateSettings({ keymap: { ...this.keymap } });
    }
    this.refreshGlyphs();
    return true;
  }

  resetKeyBindings() {
    this.keymap = { ...DEFAULT_ARTERY_KEYMAP };
    if (this.saveManager) {
      this.saveManager.updateSettings({ keymap: { ...this.keymap } });
    }
    this.refreshGlyphs();
  }

  beginRebind(action, cb) {
    this._rebindPending = { action, cb };
  }

  setRumbleEnabled(on) {
    this.rumbleEnabled = Boolean(on);
    if (this.saveManager) {
      this.saveManager.updateSettings({ rumbleEnabled: this.rumbleEnabled });
    }
    if (this.rumbleEnabled) this.rumble(0.45, 90);
    return this.rumbleEnabled;
  }

  getGlyph(action) {
    if (this.device === 'keyboard') {
      return prettyKeyLabel(this.keymap[action] || GLYPH_TABLE.keyboard[action]);
    }
    const tbl = GLYPH_TABLE[this.device] || GLYPH_TABLE.keyboard;
    return tbl[action] || GLYPH_TABLE.keyboard[action] || '?';
  }

  refreshGlyphs(root = typeof document !== 'undefined' ? document : null) {
    if (!root || !root.querySelectorAll) return;
    const els = root.querySelectorAll('[data-artery-glyph]');
    for (const el of els) {
      const act = el.getAttribute('data-artery-glyph');
      if (!act) continue;
      const fmt = el.getAttribute('data-artery-glyph-fmt') || 'plain';
      const g = this.getGlyph(act);
      el.textContent = fmt === 'bracket' ? `[${g}]` : g;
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
        this._gpCurrBtns[b] = pressed ? 1 : 0;
        if (pressed) anyInput = true;
        if (pressed && !this._gpPrevBtns[b]) {
          this._gpJust.add(b);
        }
        this._gpPrevBtns[b] = this._gpCurrBtns[b];
      }
      if (anyInput) {
        this._setDevice(this._classifyGamepad(this.gamepadName));
      }
    } else {
      this._gpPrevBtns.fill(0);
      this._gpCurrBtns.fill(0);
    }

    // Combine Keyboard WASD/Arrows + Left Stick + Touch Left Stick into `this.moveStick`
    const kx = (this._keysDown.has('KeyD') || this._keysDown.has('ArrowRight') ? 1 : 0)
             - (this._keysDown.has('KeyA') || this._keysDown.has('ArrowLeft')  ? 1 : 0);
    const ky = (this._keysDown.has('KeyS') || this._keysDown.has('ArrowDown')  ? 1 : 0)
             - (this._keysDown.has('KeyW') || this._keysDown.has('ArrowUp')    ? 1 : 0);

    let mx = kx, my = ky;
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
    const code = this.keymap[action];
    if (code && this._keysDown.has(code)) return true;
    if (action === 'boost' && this._keysDown.has('ShiftRight')) return true;
    if (action === 'crouch' && (this._keysDown.has('ControlRight') || this._keysDown.has('KeyC'))) return true;
    if (this._touchHeld.has(action)) return true;
    const gpBtn = GP_BTN_FOR_ACTION[action];
    if (gpBtn !== undefined && this._gpCurrBtns[gpBtn]) return true;
    if (action === 'confirm' && this._gpCurrBtns[GP_BTN_FOR_ACTION.fireAlt]) return true;
    return false;
  }

  justPressed(action) {
    const code = this.keymap[action];
    if (code && this._keysJust.has(code)) return true;
    if (this._touchJust.has(action)) return true;
    const gpBtn = GP_BTN_FOR_ACTION[action];
    if (gpBtn !== undefined && this._gpJust.has(gpBtn)) return true;
    if (action === 'confirm' && this._gpJust.has(GP_BTN_FOR_ACTION.fireAlt)) return true;
    return false;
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

  /**
   * Mounts a diegetic gunmetal floating Twin-Stick + Nitro/Salvo action overlay for vehicle/action slices!
   */
  mountTouchTwinStick(container = document.body) {
    if (this._touchDeckEl || typeof document === 'undefined') return this._touchDeckEl;

    if (!document.getElementById('artery-twinstick-css')) {
      const st = document.createElement('style');
      st.id = 'artery-twinstick-css';
      st.textContent = `
        .art-ts-deck {
          position: fixed; left: 16px; right: 16px; bottom: 84px;
          display: none; justify-content: space-between; align-items: flex-end;
          pointer-events: none; z-index: 48; user-select: none; -webkit-user-select: none;
        }
        .art-ts-deck.is-visible { display: flex; }
        .art-ts-pad {
          width: 112px; height: 112px; border-radius: 50%;
          background: radial-gradient(circle, rgba(24,30,40,0.72) 0%, rgba(10,13,18,0.88) 100%);
          border: 2px solid rgba(196, 152, 68, 0.55);
          box-shadow: inset 0 0 14px rgba(0,0,0,0.8), 0 6px 18px rgba(0,0,0,0.55);
          position: relative; pointer-events: auto; touch-action: none;
        }
        .art-ts-knob {
          width: 44px; height: 44px; border-radius: 50%;
          position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%);
          background: radial-gradient(circle at 35% 35%, #fbbf24, #b45309);
          border: 2px solid #fef3c7; box-shadow: 0 3px 10px rgba(0,0,0,0.7);
          pointer-events: none;
        }
        .art-ts-lbl {
          position: absolute; bottom: -18px; left: 0; right: 0; text-align: center;
          font: 700 9px/1 "Chakra Petch", monospace; letter-spacing: 0.08em;
          color: rgba(241, 245, 249, 0.78); text-transform: uppercase;
        }
        .art-ts-right { display: flex; align-items: flex-end; gap: 10px; pointer-events: none; }
        .art-ts-btns { display: flex; flex-direction: column; gap: 8px; pointer-events: auto; }
        .art-ts-btn {
          min-width: 68px; height: 38px; padding: 0 10px;
          background: linear-gradient(180deg, #27303f 0%, #141923 100%);
          border: 1.5px solid rgba(251, 191, 36, 0.65); color: #fef3c7;
          font: 700 10px/1 "Chakra Petch", monospace; letter-spacing: 0.08em;
          clip-path: polygon(7px 0, 100% 0, 100% calc(100% - 7px), calc(100% - 7px) 100%, 0 100%, 0 7px);
          touch-action: none; cursor: pointer;
        }
        .art-ts-btn.is-held { background: linear-gradient(180deg, #d97706 0%, #92400e 100%); color: #fff; }
      `;
      document.head.appendChild(st);
    }

    const deck = document.createElement('div');
    deck.className = 'art-ts-deck';
    deck.innerHTML = `
      <div class="art-ts-pad" data-stick="left">
        <div class="art-ts-knob"></div>
        <span class="art-ts-lbl">DRIVE</span>
      </div>
      <div class="art-ts-right">
        <div class="art-ts-btns">
          <button type="button" class="art-ts-btn" data-ts-act="boost">NITRO</button>
          <button type="button" class="art-ts-btn" data-ts-act="ability">SALVO</button>
        </div>
        <div class="art-ts-pad" data-stick="right">
          <div class="art-ts-knob"></div>
          <span class="art-ts-lbl">TURRET · FIRE</span>
        </div>
      </div>
    `;
    container.appendChild(deck);
    this._touchDeckEl = deck;

    const bindStick = (padEl, stObj, autoFireOnAim) => {
      const knob = padEl.querySelector('.art-ts-knob');
      const radius = 38;
      const updateVec = (clientX, clientY) => {
        const dx = clientX - stObj.ox;
        const dy = clientY - stObj.oy;
        const dist = Math.hypot(dx, dy);
        const clamped = Math.min(radius, dist);
        const ang = Math.atan2(dy, dx);
        const kx = Math.cos(ang) * clamped;
        const ky = Math.sin(ang) * clamped;
        knob.style.transform = `translate(calc(-50% + ${kx.toFixed(1)}px), calc(-50% + ${ky.toFixed(1)}px))`;
        stObj.x = kx / radius;
        stObj.y = ky / radius;
        stObj.mag = clamped / radius;
        if (autoFireOnAim) {
          if (stObj.mag > 0.35) this._touchHeld.add('confirm');
          else this._touchHeld.delete('confirm');
        }
      };

      padEl.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        padEl.setPointerCapture(e.pointerId);
        const rect = padEl.getBoundingClientRect();
        stObj.active = true;
        stObj.pointerId = e.pointerId;
        stObj.ox = rect.left + rect.width * 0.5;
        stObj.oy = rect.top + rect.height * 0.5;
        this._setDevice('touch');
        updateVec(e.clientX, e.clientY);
      });
      padEl.addEventListener('pointermove', (e) => {
        if (!stObj.active || e.pointerId !== stObj.pointerId) return;
        updateVec(e.clientX, e.clientY);
      });
      const release = (e) => {
        if (!stObj.active || (e && e.pointerId !== stObj.pointerId)) return;
        stObj.active = false;
        stObj.pointerId = -1;
        stObj.x = 0; stObj.y = 0; stObj.mag = 0;
        knob.style.transform = 'translate(-50%, -50%)';
        if (autoFireOnAim) this._touchHeld.delete('confirm');
      };
      padEl.addEventListener('pointerup', release);
      padEl.addEventListener('pointercancel', release);
    };

    bindStick(deck.querySelector('[data-stick="left"]'), this._touchLeft, false);
    bindStick(deck.querySelector('[data-stick="right"]'), this._touchRight, true);

    for (const btn of deck.querySelectorAll('[data-ts-act]')) {
      const act = btn.getAttribute('data-ts-act');
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this._setDevice('touch');
        this._touchJust.add(act);
        this._touchHeld.add(act);
        btn.classList.add('is-held');
      });
      const up = () => {
        this._touchHeld.delete(act);
        btn.classList.remove('is-held');
      };
      btn.addEventListener('pointerup', up);
      btn.addEventListener('pointercancel', up);
      btn.addEventListener('pointerleave', up);
    }

    this._syncTouchDeckVisibility();
    return deck;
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
    if (!this._touchDeckEl) return;
    const show = this._touchForceShow || (this._touchAutoVehicle && this.isCoarsePointer);
    this._touchDeckEl.classList.toggle('is-visible', show);
  }
}
