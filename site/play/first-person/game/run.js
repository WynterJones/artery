// One attempt. Everything the player does goes in as a command on a numbered tick, so a run can be
// recorded, sent to someone, and played back to the same ending.
import { ArteryReplayRecorder } from '../src/artery-replay.js';
import { fnv1aHex } from '../src/artery-save.js';
import { Game, LOOK_DOWN, LOOK_UP } from './game.js';
import { CHECKPOINTS } from './keep.js';

// Change this whenever the rules or the level change, so an old recording is refused instead of going wrong
export const BUILD = 'game-1';
const tape = (from = 0) => new ArteryReplayRecorder({ gameId: 'ember-keep', map: CHECKPOINTS[from].id, build: BUILD });
const sumOf = (game) => fnv1aHex(JSON.stringify(game.digest()));
const HELD = ['forward', 'right', 'sprint', 'crouch', 'aim', 'lean'];

const commands = {
  hold: (g, ...held) => g.hold(...held),
  look: (g, yaw, pitch) => g.look(yaw, pitch),
  fire: (g) => g.press('fire'),
  reload: (g) => g.press('reload'),
  interact: (g) => g.press('interact'),
  light: (g) => g.press('light'),
  retry: (g) => g.retry(),
};

export class Run {
  /** `from` is the checkpoint to start at. `on(what, x, z, who)` hears everything that happens. */
  constructor({ seed, from = 0, on }) {
    this.game = new Game({ seed, from, on });
    this.tape = tape(from);
    this.tape.startRecording(seed);
    this.turn = { x: 0, y: 0 };
    this.send = this.send.bind(this);
  }

  send(name, ...args) {
    this.tape.recordCommand(this.game.tick, name, args);
    commands[name](this.game, ...args);
  }

  /** Turn your head. It's kept until the next tick, so looking around is as quick as the screen. */
  look(dx, dy) {
    this.turn.x += dx;
    const { pitch } = this.game.p;
    this.turn.y = Math.max(LOOK_DOWN, Math.min(LOOK_UP, pitch + this.turn.y + dy)) - pitch;
  }

  /** What's held, once a tick. Only a change is written down. */
  hold(held) {
    const { input, p } = this.game;
    for (const k of HELD) {
      if (held[k] === input[k]) continue;
      this.send('hold', ...HELD.map((name) => held[name]));
      break;
    }
    if (!this.turn.x && !this.turn.y) return;
    this.send('look', Math.fround(p.yaw + this.turn.x), Math.fround(p.pitch + this.turn.y));
    this.turn.x = this.turn.y = 0;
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
  const game = new Game({ seed: r.seed, from: Math.max(0, CHECKPOINTS.findIndex((c) => c.id === r.map)) });
  let due = 0;
  for (const [wait, name, ...args] of r.events) {
    due += wait;
    while (game.tick < due && !game.over) game.step();
    if (name in commands) commands[name](game, ...args);
  }
  while (game.tick < r.finalTick && !game.over) game.step();
  return { game, same: parseInt(sumOf(game), 16) === r.expectedChecksum };
}
