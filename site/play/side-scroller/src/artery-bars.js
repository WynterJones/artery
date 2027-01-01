// Names, health bars and damage numbers over the heads of whoever's in the picture, in either engine. They're
// ordinary page elements, so the words stay sharp at any size and the engine has nothing extra to draw.
//
//   const bars = new ArteryBars(engine);                 // the canvas fills its parent, and so do these
//   const bar = bars.follow(foe, { name: 'Butcher', full: 100, lift: 1.9, hp: () => foe.hp });
//   bars.pop(foe, 12);                                   // a number that floats up and fades
//
//   each frame, once the camera's in its place:   bars.step(dt);   // in 3D that's after eyes() or chase()
//   when they're gone:                            bar.remove();
//
// `foe` is anything with x and y, and z in 3D. `lift` is how far above it to sit, in the world's own units.
// Screen readers skip all of it, so say what matters in your own live region too.

/** The looks a number can have. Add your own with the `tones` option. */
export const BAR_TONES = Object.freeze({ hurt: '#ff8a70', heavy: '#ffd257', heal: '#8ff0a4', miss: '#d6dbe6' });

const LAYER = 'position:absolute;inset:0;overflow:hidden;pointer-events:none;contain:strict;font:700 13px/1.2 system-ui,sans-serif';
const TAG = 'position:absolute;left:0;top:0;display:grid;gap:3px;justify-items:center;will-change:transform;visibility:hidden';
const NAME = 'color:#fff;white-space:nowrap;text-shadow:0 1px 2px #000,0 0 5px #000';
const TRACK = 'position:relative;height:7px;overflow:hidden;border-radius:4px;background:#0c0f16d9;box-shadow:0 0 0 1px #0009';
const FILL = 'position:absolute;inset:0;transform-origin:0 50%';
const NUMBER = 'position:absolute;z-index:1;left:0;top:0;font-size:19px;font-weight:800;white-space:nowrap;will-change:transform,opacity;visibility:hidden;text-shadow:0 2px 2px #000,0 0 5px #000';

const made = (parent, css, tag = 'div') => {
  const el = parent.ownerDocument.createElement(tag);
  el.style.cssText = css;
  parent.append(el);
  return el;
};

export class ArteryBars {
  /**
   * `host` is the box the canvas fills, and it needs a CSS position. `most` is how many numbers can be up at once.
   * The oldest gives way to a new one.
   */
  constructor(engine, { host = engine.canvas.parentElement, most = 24, tones = {} } = {}) {
    this.engine = engine;
    this.tones = { ...BAR_TONES, ...tones };
    this.layer = made(host, LAYER);
    this.layer.setAttribute('aria-hidden', 'true');
    this._up = engine.stage ? -1 : 1; // y points down in 2D
    this._tags = new Set();
    this._numbers = Array.from({ length: most }, () => ({ el: made(this.layer, NUMBER), age: 1, life: 0, x: 0, y: 0, z: 0, side: 0 }));
    this._next = 0;
    this._at = { x: 0, y: 0, seen: false };
  }

  /**
   * Put a name, a bar or both over somebody. `hp` is read every frame, and the bar needs `full` to know how much
   * that is. `show` can hide it: until they've been hurt, say, or while they're behind a wall.
   */
  follow(who, { name = '', full = 0, hp = () => who.hp, lift = 0, wide = 64, color = '#e5484d', show = () => true } = {}) {
    const el = made(this.layer, TAG), tag = { who, el, lift, hp, full, show, left: -1, late: 1, seen: false };
    if (name) made(el, NAME).textContent = name;
    if (full > 0) {
      const track = made(el, `${TRACK};width:${wide}px`);
      // The pale part lags behind, so you can see how much one hit took
      tag.ghost = made(track, `${FILL};background:#fff9`);
      tag.fill = made(track, `${FILL};background:${color}`);
    }
    tag.remove = () => {
      el.remove();
      this._tags.delete(tag);
    };
    this._tags.add(tag);
    return tag;
  }

  /** A number or a word that floats up from a place. `at` is read once, so it stays where the hit landed. */
  pop(at, words, { tone = 'hurt', lift = 0, life = 0.9, big = false } = {}) {
    const n = this._numbers[this._next];
    this._next = (this._next + 1) % this._numbers.length;
    Object.assign(n, { x: at.x, y: at.y + lift * this._up, z: at.z ?? 0, age: 0, life, side: (this._next % 3 - 1) * 14 });
    n.el.textContent = words;
    n.el.style.color = this.tones[tone] ?? tone;
    n.el.style.fontSize = big ? '28px' : '';
    return n;
  }

  /** Once a frame, after the engine's own step, so they're where the camera is now. */
  step(dt) {
    const { engine, _at: at, _up: up } = this;
    for (const tag of this._tags) {
      const { who, el } = tag;
      engine.over(who.x, who.y + tag.lift * up, who.z ?? 0, at);
      const seen = at.seen && tag.show();
      if (seen !== tag.seen) el.style.visibility = (tag.seen = seen) ? 'visible' : 'hidden';
      if (tag.fill) {
        const left = Math.max(0, Math.min(1, tag.hp() / tag.full));
        if (left !== tag.left) tag.fill.style.transform = `scaleX(${tag.left = left})`;
        const late = left >= tag.late || engine.still ? left : Math.max(left, tag.late - dt * 0.7);
        if (late !== tag.late) tag.ghost.style.transform = `scaleX(${tag.late = late})`;
      }
      if (seen) el.style.transform = `translate(${at.x.toFixed(1)}px,${at.y.toFixed(1)}px) translate(-50%,-100%)`;
    }
    for (const n of this._numbers) {
      if (n.age >= n.life) continue;
      n.age += dt;
      engine.over(n.x, n.y, n.z, at);
      const t = Math.min(1, n.age / n.life), done = n.age >= n.life;
      n.el.style.visibility = at.seen && !done ? 'visible' : 'hidden';
      // With less motion it holds still and fades
      const rise = engine.still ? 0 : 42 * (1 - (1 - t) ** 3);
      n.el.style.opacity = Math.min(1, (1 - t) * 2.5);
      n.el.style.transform = `translate(${(at.x + n.side).toFixed(1)}px,${(at.y - rise).toFixed(1)}px) translate(-50%,-100%)`;
    }
  }

  /** Take them all down, for a new place or another try. */
  clear() {
    for (const tag of [...this._tags]) tag.remove();
    for (const n of this._numbers) {
      n.age = n.life;
      n.el.style.visibility = 'hidden';
    }
  }

  /** The game's over and the page isn't. */
  destroy() {
    this.clear();
    this.layer.remove();
  }
}
