// Plays the game by itself, for the tests and behind the title. It's Artery's own side-scroller player
// (../src/artery-bot2d.js). If you add something it can't do, teach it here: extend PlatformBot, and hand
// yours to platformBot().
import { platformBot } from '../src/artery-bot2d.js';

export const autoplay = () => platformBot();
