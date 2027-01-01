// What makes this place look like itself: the sky and hills, the back wall, and the door, lamps, fires and gate.
// The hero, guards, lantern, coins, lifts, sparks and shaking are drawn by ../src/artery-platform-view.js, and the
// camera, light, shadows and weather are the engine's (../src/artery-engine2d.js), so they get better when you
// sync the SDK. Don't write your own: change the look with the options below, or write your own version of a method.
import { PlatformView } from '../src/artery-platform-view.js';
import { CLIPS, GUARD, GUARD_EYES, GUARD_TIP, HERO, VARIANTS, paintAll } from './pixels.js';

// Everything you can set is in PLATFORM_LOOK, at the top of artery-platform-view.js, and LOOK_2D in artery-engine2d.js
const LOOK = {
  height: 180,
  looks: {
    yard: { ambient: [0.27, 0.29, 0.45], haze: 0.07, tint: [1, 1, 1.03] },
    cistern: { ambient: [0.13, 0.17, 0.25], haze: 0.09, tint: [0.98, 1.02, 1.02] },
  },
  // Rock gets darker the deeper you look into it
  rock: { variants: VARIANTS, deep: [[1, 1, 1], [0.78, 0.78, 0.82], [0.52, 0.52, 0.6], [0.33, 0.33, 0.42], [0.2, 0.2, 0.28]] },
  figures: {
    hero: { ...HERO, clips: CLIPS.hero },
    foe: { ...GUARD, clips: CLIPS.guard, eyes: GUARD_EYES, tips: GUARD_TIP },
  },
};
const NIGHT = [0.025, 0.025, 0.05];

export class View extends PlatformView {
  constructor(canvas, { calm = false } = {}) { super(canvas, { ...LOOK, paint: paintAll, calm }); }

  behind(room) {
    const { stage } = this, { level, tiles } = room, top = stage.camera.y, high = stage.viewH, wide = stage.viewW;
    if (this.theme === 'yard') {
      const o = this.engine.cell(-8, top - 8, wide + 16, high + 16, 0, 0, 1, 24);
      o.depth = o.relief = 0;
      o.glow = 1;
      stage.image('sky', o);
      this.engine.strip('stars', top, 0.02, 1);
      const m = this.engine.cell(wide * 0.68, top + high * 0.1, 44, 44, 0, 0, 44, 44);
      m.depth = 0.03;
      m.relief = 0;
      m.glow = 1;
      stage.image('moon', m);
      this.engine.strip('clouds', top + high * 0.12, 0.1, 0.8);
      // These sit on the land, so they move up and down with it, only less
      const land = tiles.h - 48;
      this.engine.strip('far', land - 134 + (top - (land - high * 0.7)) * 0.6, 0.22, 0.85);
      this.engine.strip('woods', land - 112 + (top - (land - high * 0.7)) * 0.3, 0.45, 0.6);
      for (let i = 0; i < 4; i++) { // a hole in the ground gets darker on the way down
        const pit = this.engine.cell(stage.camera.x - 8, land + i * 6, wide + 16, high, 0, 0, 4, 4);
        pit.glow = 1;
        pit.alpha = 0.5;
        pit.tint = NIGHT;
        stage.image('spot', pit);
      }
    }
    const [cx, cy, cw, ch] = level.inside, s = tiles.size, all = ch === tiles.rows;
    const x0 = cx * s, y0 = all ? Math.floor(top / 64) * 64 : cy * s, x1 = x0 + cw * s, y1 = all ? top + high : y0 + ch * s;
    for (let y = y0; y < y1; y += 64) {
      for (let x = Math.max(x0, Math.floor(stage.camera.x / 64) * 64 - 64); x < Math.min(x1, stage.camera.x + wide + 64); x += 64) {
        const w = Math.min(64, x1 - x), h = Math.min(64, y1 - y);
        this.engine.put('backWall', x, y, w, h);
      }
    }
    for (const [key, col, row, near] of level.props) if (!near) this.prop(key, col * s, row * s, 1);
    this.water();
  }

  standing(room) {
    const { stage } = this, beat = Math.floor(this.engine.time * 10);
    if (room.door) {
      this.engine.put('door', room.door.x - 15, room.door.y - 38, 30, 38);
      const o = this.engine.cell(room.door.x - 7, room.door.y - 29, 14, 29, 8, 9, 14, 29);
      o.glow = 0.75 + Math.sin(this.engine.time * 2) * 0.1;
      stage.image('door', o);
    }
    for (const l of room.lamps) {
      if (l.post) {
        this.engine.put('lampPost', l.x - 9, l.y - 7, 18, 44);
        const o = this.engine.cell(l.x - 4, l.y - 3, 8, 7, 5, 4, 8, 7);
        o.glow = 1;
        stage.image('lampPost', o);
      } else {
        this.engine.put('torch', l.x - 5, l.y + 1, 10, 16);
        this.flame(l.x, l.y + 7, 0.75, beat + Math.floor(l.x));
      }
    }
    room.beacons.forEach((b, i) => {
      this.engine.put('brazier', b.x - 12, b.y - 24, 24, 24, b.lit ? 24 : 0, 0);
      const much = this.pots[i].power / 1.4;
      if (much > 0.05) this.flame(b.x, b.y - 17, 0.6 + much * 0.75, beat + i);
    });
    if (room.gate) for (let y = room.gate.y; y < room.gate.y + room.gate.h; y += 16) if (y > room.gate.top - 16) this.engine.put('pieces', room.gate.x, y, 9, 16, 47);
  }

  front(room) {
    for (const [key, col, row, near] of room.level.props) if (near) this.prop(key, col * 16 * near, row * 16, near);
  }
}
