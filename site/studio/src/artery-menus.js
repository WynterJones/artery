// Every screen that isn't the game: title, pause, settings, keys and the ending. You write them as
// plain HTML and this makes them work with a mouse, a keyboard, a controller and a thumb.
//
//   <section data-screen="pause" hidden>
//     <button type="button" data-go="resume">Resume</button>
//     <button type="button" data-go="settings">Settings</button>   goes to that screen
//     <button type="button" data-go="quit">Quit</button>           no screen has that name, so your game gets it
//     <button type="button" data-setting="sound">Sound</button>    turns on and off, and is saved
//     <button type="button" data-back>Back</button>
//     <div data-keys></div>                                        a button for every key you can change
//     <p data-save></p>                                            only speaks up when saving fails
//   </section>
import { keyLabel } from './artery-actions.js?v=433bc1dd36';
import { SaveStatus } from './artery-save.js?v=433bc1dd36';

const plain = (el, text) => { if (el.textContent !== text) el.textContent = text; };

export class Menus {
  /**
   * `go(name, event)` runs for a button that doesn't name a screen. `change(name, on)` runs when a
   * setting changes, and once each at the start. `label` puts words in an element, if yours are special.
   */
  constructor({ root = document, input, save, settings, go, change = () => {}, label = plain }) {
    Object.assign(this, { root, input, save, go, change, label, at: null, _from: [], _nudge: 0, _keys: new Map() });
    this.screens = new Map([...root.querySelectorAll('[data-screen]')].map((el) => [el.dataset.screen, el]));
    this.settings = { ...settings, ...save.getSettings().switches };
    for (const el of root.querySelectorAll('[data-words]')) label(el, el.textContent.trim());
    for (const el of root.querySelectorAll('[data-setting]')) {
      el.dataset.name = el.textContent.trim();
      el.addEventListener('click', () => this._flip(el.dataset.setting));
    }
    for (const el of root.querySelectorAll('[data-go]')) el.addEventListener('click', (e) => this._go(el.dataset.go, e));
    for (const el of root.querySelectorAll('[data-back]')) el.addEventListener('click', () => this.back());
    for (const el of root.querySelectorAll('[data-keys]')) this._list(el);
    for (const name of Object.keys(this.settings)) change(name, this.settings[name]);
    this._show();
  }

  /** Open a screen by name, or `null` for none. */
  show(name) {
    this._from.length = 0;
    this._open(name);
  }

  /** Back to the screen this one was opened from. False when there isn't one. */
  back() {
    if (!this._from.length) return false;
    const was = this.at;
    this._open(this._from.pop());
    this.screens.get(this.at)?.querySelector(`[data-go="${was}"]`)?.focus({ preventScroll: true });
    return true;
  }

  _go(name, event) {
    if (!this.screens.has(name)) return this.go(name, event);
    this._from.push(this.at);
    this._open(name);
  }

  _open(name) {
    // A key change left half done belongs to the screen that just closed
    this.input.cancelRebind();
    this.at = name;
    for (const [key, el] of this.screens) el.hidden = key !== name;
    this._show();
    this._choices()[0]?.focus({ preventScroll: true });
  }

  _choices() {
    const el = this.screens.get(this.at);
    return el ? [...el.querySelectorAll('button, a[href]')].filter((b) => !b.disabled && b.offsetParent) : [];
  }

  /** Once a frame while a screen is open. Up and down on a stick, the arrows or a pad move the focus. */
  poll() {
    // A first-person game gives the arrows to looking, so read that stick too
    const { moveStick, dpad, aimStick } = this.input, x = moveStick.x || dpad.x || aimStick.x, y = moveStick.y || dpad.y || aimStick.y;
    const way = Math.abs(y) > 0.5 ? Math.sign(y) : Math.abs(x) > 0.7 ? Math.sign(x) : 0;
    if (way && way !== this._nudge) {
      const all = this._choices(), now = all.indexOf(document.activeElement);
      all[(now + way + all.length) % all.length]?.focus();
    }
    this._nudge = way;
  }

  /** A controller has no pointer, so its main button presses whatever has the focus. */
  confirm() {
    if (['xbox', 'dualsense'].includes(this.input.device)) document.activeElement?.click?.();
  }

  _flip(name) {
    this.settings[name] = !this.settings[name];
    this.save.updateSettings({ switches: { ...this.settings } });
    this.change(name, this.settings[name]);
    this._show();
  }

  _show() {
    for (const el of this.root.querySelectorAll('[data-setting]')) this.label(el, `${el.dataset.name}: ${this.settings[el.dataset.setting] ? 'on' : 'off'}`);
    for (const [name, el] of this._keys) this.label(el, `${this.input.actions.actions[name].label}: ${keyLabel(this.input.keymap[name])}`);
    this.saving();
  }

  /** Say so when progress isn't being kept, and nothing when it is. */
  saving() {
    const bad = [SaveStatus.FAILED, SaveStatus.UNAVAILABLE, SaveStatus.LOCKED].includes(this.save.status);
    for (const el of this.root.querySelectorAll('[data-save]')) {
      el.hidden = !bad;
      if (bad) this.label(el, "Your progress isn't being saved here");
    }
  }

  _list(root) {
    const { input } = this, { names, actions } = input.actions, say = document.createElement('p');
    say.setAttribute('role', 'status');
    for (const name of names) {
      if (actions[name].fixed) continue;
      const b = document.createElement('button'), what = actions[name].label;
      b.type = 'button';
      b.addEventListener('click', () => {
        this._show();
        this.label(b, `${what}: ...`);
        this.label(say, 'Press a key, or Esc to keep it');
        input.beginRebind(name, (code, kept, owner) => {
          this._show();
          const holder = owner === 'browser' ? 'the browser' : owner === 'move' ? 'moving' : actions[owner]?.label.toLowerCase();
          this.label(say, owner ? `That key is taken by ${holder}` : kept ? ' ' : `${what} is on ${keyLabel(code)} now`);
        });
      });
      this._keys.set(name, b);
      root.append(b);
    }
    this.label(say, ' ');
    root.append(say);
  }
}
