// The rules of this game. Running, jumping, guards, lifts, the gate, hearts and coins are in Artery
// (../src/artery-platformer.js), so they get better when you sync the SDK. This file is what makes it yours:
// the numbers, and your own version of any rule that should work differently.
import { Phase2D as Phase, Platformer } from '../src/artery-platformer.js';
import { LEVELS } from './level.js';

export { Phase };
export const HEARTS = 3;

export class Game extends Platformer {
  /** Everything you can set is in PLATFORM, at the top of artery-platformer.js. */
  constructor(options) { super({ levels: LEVELS, hearts: HEARTS }, options); }

  // For example, a gate that wants five coins as well as every fire:
  //   opens() { return super.opens() && this.coins >= 5; }
}
