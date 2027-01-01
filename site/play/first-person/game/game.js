// The rules of this game: get the key off the altar, then get out through the gate. Walking, shooting, the
// guards, doors and checkpoints are Artery's (../src/artery-shooter.js), so they get better when you sync the
// SDK. What's here is only what makes this game this one. There's no screen and no sound in it, so a test can
// play the whole thing in a second. To change a rule, write your own version of any method it has.
import { Shooter } from '../src/artery-shooter.js';
import { BANDAGES, CHECKPOINTS, DOORS, GUARDS, KEY, KINDS, LAMPS } from './keep.js';
import level from './the-keep.js';

export { Phase, STEP } from '../src/artery-shooter.js';
export { FoeState as State } from '../src/artery-fps.js';
export const HEALTH = 100;
export const ROUNDS = 8;
export const LOOK_UP = 1.12, LOOK_DOWN = -1.24;

const PLACE = {
  level, kinds: KINDS, foes: GUARDS, doors: DOORS, pickups: BANDAGES, checkpoints: CHECKPOINTS, lamps: LAMPS,
  health: HEALTH, heal: 35, gun: { rounds: ROUNDS }, look: { up: LOOK_UP, down: LOOK_DOWN },
};

export class Game extends Shooter {
  constructor(options) { super(PLACE, options); }

  begin(at) {
    this.key = this.alarm = at.key;
    if (at.key) this.wake('alarm');
  }

  reached() {
    const { p } = this;
    if (p.z < -8.8) this.save(1);
    if (p.z < -28.2 && this.beaten('guardroom')) this.save(2);
    if (this.key && this.beaten('vault')) this.save(3);
    if (this.open.has('gate') && p.z > 3.4) this.win();
  }

  // The key is one more thing you can use, and taking it wakes the barracks
  things() { return this.key ? super.things() : [KEY, ...super.things()]; }
  ready(door) { return door.needs === 'key' ? this.key : super.ready(door); }

  handle(thing) {
    if (thing !== KEY) return super.handle(thing);
    this.key = this.alarm = true;
    this.on('key', KEY.x, KEY.z);
    this.unlock('barracks');
    this.wake('alarm');
  }

  // Once the alarm's gone off the music never settles, until they're all down
  heat() {
    const most = super.heat();
    return this.alarm && most < 0.4 && !this.beaten('alarm') ? 0.4 : most;
  }

  goal() {
    if (this.key) return 'leave';
    if (this.open.has('vault-door')) return 'key';
    return this.beaten('guardroom') ? 'door' : 'find';
  }

  digest() { return [...super.digest(), this.key]; }
}
