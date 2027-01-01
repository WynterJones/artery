// What a player can do in this game, by name. Artery writes each one down on a numbered tick, so a run can
// be recorded, sent to someone, and played back to the same ending (../src/artery-run.js).
import { recorded } from '../src/artery-run.js';
import { Game } from './game.js';
import { LEVELS } from './level.js';

// Change this whenever the rules or a level change, so an old recording is refused instead of going wrong
export const BUILD = 'game-2';

export const { Run, playBack } = recorded({
  id: 'night-lamp', build: BUILD, maps: LEVELS.map((l) => l.id),
  make: (options) => new Game(options),
  held: ['moveX', 'moveY', 'jumpHeld'],
  presses: ['jump', 'dash', 'lamp'],
});
