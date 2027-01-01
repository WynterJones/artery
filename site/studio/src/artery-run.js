// One attempt at a game. Everything the player does goes in as a command on a numbered tick, so a run
// can be recorded, sent to someone, and played back to the same ending. Your rules never see a key.
//
//   export const { Run, playBack } = recorded({
//     id: 'my-game', build: 'game-1', maps: ['yard', 'cistern'],
//     make: (o) => new Game(o),                     gets {seed, from, on}
//     held: ['moveX', 'moveY', 'jumpHeld'],         what you hold down, by its name in game.input
//     presses: ['jump', 'dash'],                    these go to game.press(name)
//   });
//
// Your game needs `tick`, `input`, `over`, `step()`, `hold(...values)`, `press(name)` and `digest()`,
// which returns the numbers that prove two runs ended the same. `retry()` is a command too if it has one.
// A first-person game adds `look: { down, up }`, in radians, and its player needs `yaw` and `pitch` in `game.p`.
// Change `build` whenever the rules or a level change, so an old recording is refused instead of going wrong.
import { ArteryReplayRecorder } from './artery-replay.js?v=451007a2f7';
import { fnv1aHex } from './artery-save.js?v=451007a2f7';

const sumOf = (game) => parseInt(fnv1aHex(JSON.stringify(game.digest())), 16);

export function recorded({ id, build, maps, make, held = [], presses = [], look = null, commands = {} }) {
  if (!id || !build || !maps?.length || typeof make !== 'function') throw new TypeError('recorded() needs an id, a build, its maps and a way to make the game');
  const all = new Map([
    ['hold', (g, ...now) => g.hold(...now)],
    ['look', (g, yaw, pitch) => g.look(yaw, pitch)],
    ['retry', (g) => g.retry()],
    ...presses.map((name) => [name, (g) => g.press(name)]),
    ...Object.entries(commands),
  ]);
  const tapeFor = (from) => new ArteryReplayRecorder({ gameId: id, map: maps[from] ?? maps[0], build });

  class Run {
    /** The single presses this game takes. */
    static presses = Object.freeze([...presses]);

    /** `from` is which map or checkpoint to start at. `on(...)` hears everything that happens. */
    constructor({ seed, from = 0, on }) {
      from = Math.min(from, maps.length - 1); // a save from before a level was taken out
      this.game = make({ seed, from, on });
      this.tape = tapeFor(from);
      this.tape.startRecording(seed);
      this.turn = { x: 0, y: 0 };
      this.send = this.send.bind(this);
    }

    /** Do something, and write it down. */
    send(name, ...args) {
      const act = all.get(name);
      if (!act) throw new Error(`This game has no "${name}" command`);
      this.tape.recordCommand(this.game.tick, name, args);
      act(this.game, ...args);
    }

    /** Turn your head, in radians. It's kept until the next tick, so looking is as quick as the screen. */
    look(dx, dy) {
      const { pitch } = this.game.p;
      this.turn.x += dx;
      this.turn.y = Math.max(look.down, Math.min(look.up, pitch + this.turn.y + dy)) - pitch;
    }

    /** What's held, once a tick. Only a change is written down. */
    hold(now) {
      const { input, p } = this.game, { turn } = this;
      if (held.some((k) => now[k] !== input[k])) this.send('hold', ...held.map((k) => now[k]));
      if (!turn.x && !turn.y) return;
      this.send('look', Math.fround(p.yaw + turn.x), Math.fround(p.pitch + turn.y));
      turn.x = turn.y = 0;
    }

    /** The run so far, as text you can send to someone. */
    token() {
      return this.tape.snapshot(this.game.tick, sumOf(this.game));
    }
  }

  /** Play a recording with nothing on screen. `same` is true when it ends where the original did. */
  function playBack(token) {
    const r = tapeFor(0);
    if (!r.importToken(token)) throw new Error(r.lastError);
    if (r.build !== build) throw new Error('That run is from another version of the game');
    const game = make({ seed: r.seed, from: Math.max(0, maps.indexOf(r.map)) });
    let due = 0;
    for (const [wait, name, ...args] of r.events) {
      due += wait;
      while (game.tick < due && !game.over) game.step();
      all.get(name)?.(game, ...args);
    }
    while (game.tick < r.finalTick && !game.over) game.step();
    return { game, same: sumOf(game) === r.expectedChecksum };
  }

  return { Run, playBack };
}
