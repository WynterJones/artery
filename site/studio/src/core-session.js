// The one way into the core simulation. Whatever the player, a room or a replay asks for goes
// through here, so a recording holds everything the battle was told and nothing can slip past it.

import { ArteryFixedClock } from './artery-clock.js?v=451007a2f7';

const COMMANDS = {
  move: (b, [x, z, attack]) => b.cmdMove(x, z, Boolean(attack)),
  focus: (b, [id]) => b.cmdFocus(id),
  strike: (b, [x, z]) => b.cmdAirstrike(x, z),
  mode: (b, [mode]) => b.selectMode(mode),
  pick: (b, [id]) => b.selectSingle(id),
  box: (b, [mask]) => b.selectBox(mask),
  drive: (b, [throttle, steer, boost, fire, x, z]) => b.setVehicleInput(throttle, steer, boost, fire, x, z),
};
const SLICES = 2; // the core runs the overpass and the canyon
const run = (blood, name, args) => { if (Object.hasOwn(COMMANDS, name)) COMMANDS[name](blood, args); };

export class CoreSession {
  // onCommand hears the player's own commands, for sharing. drive() returns this tick's vehicle
  // controls or null. onTick runs after every step.
  constructor({ blood, replay, onCommand = () => {}, drive = () => null, onTick = () => {} }) {
    Object.assign(this, { blood, replay, onCommand, drive, onTick });
    this.clock = new ArteryFixedClock();
    this._drive = [];
    this._opening = false;
  }

  // A recording covers one run, so starting another finishes it.
  reset(sliceId, seed) {
    this.stopRecording();
    if (!this._opening) this.replay.stopPlayback();
    this.blood.reset(sliceId, seed);
    this.clock.reset();
    this._drive.length = 0;
  }

  // Something the player did, at the event's own timeStamp. Orders given while paused happen at
  // once. During playback the recording has the controls.
  command(name, args = [], atMs = performance.now()) {
    if (this.replay.playing) return false;
    if (this.clock.paused) this._give(name, args, true);
    else this.clock.input(name, args, atMs);
    return true;
  }

  // Something another player did.
  remote(name, args) {
    if (this.replay.playing || !Object.hasOwn(COMMANDS, name) || !Array.isArray(args)) return false;
    this._give(name, args, false);
    return true;
  }

  advance(nowMs, { paused = false, rate = 1 } = {}) {
    if (paused) this.clock.pause();
    else this.clock.resume(nowMs);
    if (paused) return 0;
    this.clock.setRate(rate, nowMs);
    return this.clock.advance(nowMs, (_tick, inputs) => {
      for (const { name, args } of inputs) this._give(name, args, true);
      this.stepOnce();
    });
  }

  stepOnce() {
    const { blood, replay } = this;
    replay.stepPlayback(blood.tick(), (name, args) => run(blood, name, args), () => blood.checksum());
    if (!replay.playing) {
      const next = this.drive();
      if (next && next.some((v, i) => v !== this._drive[i])) {
        this._drive = next.slice();
        this._give('drive', next, false);
      }
    }
    blood.step();
    this.onTick(blood.tick());
  }

  startRecording() {
    const { sliceId, seed } = this.blood;
    this.reset(sliceId, seed);
    this.replay.startRecording(seed, sliceId);
  }

  stopRecording() {
    return this.replay.recording ? this.replay.stopRecording(this.blood.tick(), this.blood.checksum()) : '';
  }

  // restart(sliceId, seed) puts the game on the recording's starting point by calling reset().
  play(restart = (sliceId, seed) => this.reset(sliceId, seed)) {
    if (this.replay.sliceId >= SLICES) {
      this.replay.lastError = "Can't open this replay: that game doesn't record";
      return false;
    }
    this._opening = true;
    try {
      return this.replay.startPlayback((seed, sliceId) => restart(sliceId, seed));
    } finally {
      this._opening = false;
    }
  }

  _give(name, args, own) {
    this.replay.recordCommand(this.blood.tick(), name, args);
    COMMANDS[name](this.blood, args);
    if (own) this.onCommand(name, args);
  }
}
