// What you see of this game, and how it looks. Artery does the camera, light, shadows, guards and hands
// (../src/artery-shooter3d.js), so they get better when you sync the SDK. Don't write your own: change the look
// with the options below.
import { ShooterView } from '../src/artery-shooter3d.js';
import { guards, load } from './guards.js';
import { LAMPS, roomAt } from './keep.js';
import { World } from './world.js';

/** How the keep looks. Everything you can set is in LOOK_3D, at the top of artery-engine3d.js. */
const look = { lines: 400, background: 0x080a16, fog: 0.045 };

export class View extends ShooterView {
  static async load(canvas, options) {
    const [world, figures] = await Promise.all([World.load(), load()]);
    return new View(canvas, { world, figures, make: guards(figures, world.glow), look, lamps: LAMPS, roomAt, ...options });
  }
}
