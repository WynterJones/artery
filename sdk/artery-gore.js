// People who come apart when they go down, as something a player can turn off. Nothing is fetched until it's
// on, and turning it off puts everybody back together and wipes up. It looks after the burst kit
// (artery-burst.js) for a game on the 3D engine. Leave it out and nobody bursts.
//   const gore = new Gore(engine, cast, figures, { noise: (what, x, z) => sound.event(what, x, z) })
//   gore.turn(on, () => view.warm(game))       when the player's setting changes
//   gore.down(foe, player, { sure: foe.head })  somebody went down
//   gore.step(dt)                               once per picture
import { T } from './artery-engine3d.js';
import { burstKit } from './artery-burst.js';

export class Gore {
  /** `close` is how near a last blow has to be to do it, in metres. `noise(what, x, z)` hears 'burst' and 'land'. */
  constructor(engine, cast, figures, { close = 2.6, noise = () => {}, ceiling = () => Infinity, heavy = 4, ...kit } = {}) {
    Object.assign(this, { engine, cast, figures, close, noise });
    this.kit = burstKit(T, engine.scene, {
      keep: 3, ceiling, drops: engine.small ? 140 : 300, stains: engine.small ? 90 : 160,
      onLand: (c) => c.kilos > heavy && noise('land', c.pos.x, c.pos.z), ...kit,
    });
    this.on = this.busy = false;
    this.cut = new Set(); // whose pieces are here
  }

  /** On or off. The pieces are a few megabytes, so they're fetched the first time it's on. `warm()` draws everything once. */
  async turn(on, warm = () => {}) {
    this.on = on;
    if (!on) {
      // Whoever lies in pieces lies there whole instead, and the blood goes
      for (const w of this.cast.values()) w.whole();
      return this.kit.reset();
    }
    if (this.busy) return;
    this.busy = true;
    try {
      for (const [name, { file, pieces }] of this.figures) {
        if (this.cut.has(name)) continue;
        const { bodies, materials } = await this.kit.add(file, pieces);
        this.cut.add(name);
        for (const m of materials) this.engine.shade(m);
        for (const b of bodies) this.engine.casts(b, { moving: true });
        this.kit.warm(warm);
      }
    } catch (e) {
      // They fall over instead, and the next time it's turned on tries again
      console.warn('No pieces for the figures', e);
    }
    this.busy = false;
  }

  /** Somebody went down, hit from where `from` stands. Near enough, or `sure`, and they burst. Any other way they just fall. */
  down(foe, from, { sure = false } = {}) {
    const w = this.cast.get(foe.id), far = Math.hypot(foe.x - from.x, foe.z - from.z);
    if (!this.on || !(sure || far < this.close)) return false;
    w.cool();
    // The blast is a step in front of them, on your side
    const k = Math.min(0.8, far * 0.6) / Math.max(far, 0.01), y = w.root.position.y + 1;
    const burst = this.kit.blow(w.figure, { from: { x: foe.x + (from.x - foe.x) * k, y, z: foe.z + (from.z - foe.z) * k } });
    if (burst) this.noise('burst', foe.x, foe.z);
    return !!burst;
  }

  /** A new run. `space` is the level the pieces bounce off. */
  reset(space) { this.kit.space = space; this.kit.reset(); }

  step(dt) { this.kit.step(dt); }
}
