// What a player can do in this game, by name. Artery writes each one down on a numbered tick, so a run can
// be recorded, sent to someone, and played back to the same ending (../src/artery-run.js).
import { recorded } from '../src/artery-run.js';
import { Game, LOOK_DOWN, LOOK_UP } from './game.js';
import { CHECKPOINTS } from './keep.js';

// Change this whenever the rules or the level change, so an old recording is refused instead of going wrong
export const BUILD = 'game-2';

export const { Run, playBack } = recorded({
  id: 'ember-keep', build: BUILD, maps: CHECKPOINTS.map((c) => c.id),
  make: (options) => new Game(options),
  held: ['forward', 'right', 'sprint', 'crouch', 'aim', 'lean'],
  presses: ['fire', 'reload', 'interact', 'light'],
  look: { down: LOOK_DOWN, up: LOOK_UP },
});
