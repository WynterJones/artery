// Plays the game by itself, for the tests and the title screen. Artery's bot does the walking, looking and
// shooting (../src/artery-bot.js). This only tells it where to go next.
import { shooterBot } from '../src/artery-bot.js';
import { DOORS, KEY } from './keep.js';
import { State } from './game.js';

const [VAULT, GATE] = DOORS;

function errand(g) {
  const goal = g.goal();
  if (goal === 'find') return g.foes.find((a) => a.group === 'guardroom' && a.state !== State.DOWN);
  if (goal === 'door') return { ...VAULT, z: VAULT.z + 1, press: VAULT };
  if (goal === 'key') return { x: KEY.x, z: KEY.z + 1.2, press: KEY };
  return g.open.has('gate') ? { x: 0, z: 4.5 } : { x: 0, z: 2, press: GATE };
}

/** Returns `(game, send)`, to call before every tick. `how` is how well it plays. */
export const autoplay = (how) => shooterBot(errand, how);
