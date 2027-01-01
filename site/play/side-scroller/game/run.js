// One attempt. Everything the player does goes in as a command on a numbered tick, so a run can be
// recorded, sent to someone, and played back to the same ending.
import { ArteryReplayRecorder } from '../src/artery-replay.js';
import { fnv1aHex } from '../src/artery-save.js';
import { Game } from './game.js';
import { LEVELS } from './level.js';

// Change this whenever the rules or a level change, so an old recording is refused instead of going wrong
export const BUILD = 'game-1';
const tape = (from = 0) => new ArteryReplayRecorder({ gameId: 'night-lamp', map: LEVELS[from].id, build: BUILD });
const sumOf = (game) => fnv1aHex(JSON.stringify(game.digest()));

const commands = {
  hold: (g, x, y, jump) => g.hold(x, y, jump),
  jump: (g) => g.press('jump'),
  dash: (g) => g.press('dash'),
  lamp: (g) => g.press('lamp'),
  retry: (g) => g.retry(),
};

export class Run {
  /** `from` is the level to start in. `on(what, x, y, who)` hears everything that happens. */
  constructor({ seed, from = 0, on }) {
    this.game = new Game({ seed, from, on });
    this.tape = tape(from);
    this.tape.startRecording(seed);
    this.send = this.send.bind(this);
  }

  send(name, ...args) {
    this.tape.recordCommand(this.game.tick, name, args);
    commands[name](this.game, ...args);
  }

  /** What's held, once a tick. Only a change is written down. */
  hold({ x, y, jump }) {
    const { input } = this.game;
    if (x !== input.moveX || y !== input.moveY || jump !== input.jumpHeld) this.send('hold', x, y, jump);
  }

  token() {
    return this.tape.snapshot(this.game.tick, parseInt(sumOf(this.game), 16));
  }
}

/** Play a recording with nothing on screen. `same` is true when it ends where the original did. */
export function playBack(token) {
  const r = tape();
  if (!r.importToken(token)) throw new Error(r.lastError);
  if (r.build !== BUILD) throw new Error('That run is from another version of the game');
  const game = new Game({ seed: r.seed, from: Math.max(0, LEVELS.findIndex((l) => l.id === r.map)) });
  let due = 0;
  for (const [wait, name, ...args] of r.events) {
    due += wait;
    while (game.tick < due && !game.over) game.step();
    if (name in commands) commands[name](game, ...args);
  }
  while (game.tick < r.finalTick && !game.over) game.step();
  return { game, same: parseInt(sumOf(game), 16) === r.expectedChecksum };
}
