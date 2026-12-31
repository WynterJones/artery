// Mouse look for the first-person slice. It grabs the pointer. Where a browser won't allow that,
// the bare cursor steers instead and keeps turning at the edges of the view.
// Buttons come from mouse events, because pointer events stay quiet about a second button.

const RADIANS_PER_PIXEL = 0.0018;
const EDGE = 0.14;          // part of the view, at each side, that keeps turning
const EDGE_TURN = 2.2;      // radians a second at the very edge
const GLITCH_PX = 500;      // browsers sometimes report one huge jump, which no hand made

export class MouseLook {
  constructor(canvas, { speed = 1, onChange = () => {} } = {}) {
    this.canvas = canvas;
    this.speed = speed;
    this.onChange = onChange;
    this.mode = 'idle'; // 'idle' | 'locked' | 'free'
    this.fire = false;
    this.fireJust = false;
    this.aim = false;
    this._px = 0;
    this._py = 0;
    this._edgeX = 0;
    this._edgeY = 0;
    this._everLocked = false;
    this._asking = 0;

    document.addEventListener('pointerlockchange', () => {
      if (document.pointerLockElement === canvas) {
        this._everLocked = true;
        this._set('locked');
      } else if (this.mode === 'locked') this._set('idle');
    });
    window.addEventListener('mousemove', (e) => this._move(e));
    window.addEventListener('mousedown', (e) => {
      if (this.mode === 'idle' || (this.mode === 'free' && e.target !== canvas)) return;
      this._buttons(e);
      if (e.button === 0) this.fireJust = true;
    });
    window.addEventListener('mouseup', (e) => this._buttons(e));
    window.addEventListener('blur', () => this.stop());
    window.addEventListener('keydown', (e) => { if (e.code === 'Escape') this.stop(); });
  }

  get playing() { return this.mode !== 'idle'; }

  // Call from a click. Browsers refuse a new grab for about a second after Esc, so ask again for a bit.
  start() {
    if (this.playing || this._asking) return;
    let tries = this._everLocked ? 8 : 2;
    const ask = () => {
      if (this.playing || tries-- <= 0) {
        this._asking = 0;
        if (!this.playing && !this._everLocked) this._set('free');
        return;
      }
      try { this.canvas.requestPointerLock?.()?.catch?.(() => {}); } catch { /* the next try or the cursor takes over */ }
      this._asking = setTimeout(ask, 250);
    };
    ask();
  }

  stop() {
    clearTimeout(this._asking);
    this._asking = 0;
    if (document.pointerLockElement === this.canvas) document.exitPointerLock?.();
    if (this.playing) this._set('idle');
  }

  // Radians turned since the last call: x to the right, y down.
  take(dt) {
    const k = RADIANS_PER_PIXEL * this.speed;
    const look = {
      x: this._px * k + this._edgeX * EDGE_TURN * dt,
      y: this._py * k + this._edgeY * EDGE_TURN * 0.5 * dt,
    };
    this._px = this._py = 0;
    return look;
  }

  _set(mode) {
    this.mode = mode;
    this.fire = this.fireJust = this.aim = false;
    this._px = this._py = this._edgeX = this._edgeY = 0;
    this.onChange(mode);
  }

  _buttons(e) {
    if (!this.playing) return;
    this.fire = Boolean(e.buttons & 1);
    this.aim = Boolean(e.buttons & 2);
  }

  _move(e) {
    if (!this.playing) return;
    this._buttons(e);
    if (Math.abs(e.movementX) < GLITCH_PX && Math.abs(e.movementY) < GLITCH_PX) {
      this._px += e.movementX;
      this._py += e.movementY;
    }
    if (this.mode !== 'free') return;
    const r = this.canvas.getBoundingClientRect();
    const past = (at, size) => {
      const p = at / size;
      return p < EDGE ? Math.max(-1, p / EDGE - 1) : p > 1 - EDGE ? Math.min(1, (p - 1) / EDGE + 1) : 0;
    };
    this._edgeX = past(e.clientX - r.left, r.width);
    this._edgeY = past(e.clientY - r.top, r.height);
  }
}
