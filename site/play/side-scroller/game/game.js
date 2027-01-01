// The rules. Nothing in here draws or makes a sound, so a whole run can be played in a test.
// It moves in steps of 1/60 of a second and calls `on(what, x, y, who)` when something happens.
import { ArteryCrowd2D, ArteryFoe2D, FoeMood } from '../src/artery-foes2d.js';
import { ArteryHero2D, Move } from '../src/artery-move2d.js';
import { ArteryTiles2D, Tile, overlaps } from '../src/artery-tiles2d.js';
import { LEVELS } from './level.js';

export const TICK = 1 / 60;
export const HEARTS = 3;
export const Phase = Object.freeze({ Play: 'play', Slip: 'slip', Door: 'door', Won: 'won', Lost: 'lost' });

const SLIP = 0.7, DOOR = 1.1; // how long the two wipes take, there and back
const LIFT = { w: 32, h: 7, speed: 44, wait: 0.9 };
const GATE = { wait: 0.45, open: 1.3 };

// The same seed gives the same run
function randomFrom(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const smooth = (t) => t * t * (3 - 2 * t);

// One level and everything in it that changes
class Room {
  constructor(level) {
    this.level = level;
    this.tiles = new ArteryTiles2D(level.rows);
    const { size } = this.tiles, spots = (letter) => this.tiles.spots(letter).map((s) => ({ ...s }));
    this.start = spots('P')[0];
    this.door = spots('D')[0];
    this.braziers = spots('B').map((s) => ({ ...s, lit: false, half: 6, tall: 22 }));
    this.coins = spots('c').map((s) => ({ x: s.x, y: s.y - 3, half: 4, tall: 9, taken: false }));
    this.guards = spots('G');
    // Every flame that isn't yours. `z` is how far it hangs in front of the wall
    this.lamps = [
      ...spots('L').map((s) => ({ x: s.x, y: s.y - 37, radius: 118, post: true })),
      ...spots('T').map((s) => ({ x: s.x, y: s.y - 9, radius: 112, post: false })),
    ];
    this.lifts = [];
    for (let n = 1; n <= 9; n++) {
      const ends = this.tiles.spots(String(n));
      if (ends.length === 0) continue;
      if (ends.length !== 2) throw new Error(`${level.id}: lift ${n} needs two places, and has ${ends.length}`);
      const [a, b] = ends.map((s) => ({ x: s.x - size / 2, y: s.y - size }));
      const far = Math.hypot(b.x - a.x, b.y - a.y);
      this.lifts.push({ x: a.x, y: a.y, w: LIFT.w, h: LIFT.h, on: true, ledge: true, dx: 0, dy: 0, a, b, trip: far / LIFT.speed, t: 0 });
    }
    const bars = this.tiles.spots('I');
    this.gate = null;
    if (bars.length) {
      const top = Math.min(...bars.map((s) => s.y)) - size, h = bars.length * size;
      this.gate = { x: bars[0].x - 4, y: top, w: 8, h, on: true, ledge: false, dx: 0, dy: 0, top, open: 0, wait: GATE.wait };
    }
    this.solids = this.gate ? [...this.lifts, this.gate] : this.lifts;
    this.crowd = null;
  }

  get lit() {
    let n = 0;
    for (const b of this.braziers) if (b.lit) n++;
    return n;
  }

  // Lifts wait at each end, and slow down before they get there
  move(dt) {
    for (const l of this.lifts) {
      const { w, h, a, b, trip } = l, lap = (trip + LIFT.wait) * 2;
      l.t = (l.t + dt) % lap;
      const half = lap / 2, back = l.t >= half, part = smooth(Math.min(1, (back ? l.t - half : l.t) / trip));
      const at = back ? 1 - part : part, x = a.x + (b.x - a.x) * at, y = a.y + (b.y - a.y) * at;
      l.dx = x - l.x;
      l.dy = y - l.y;
      l.x = x;
      l.y = y;
      l.w = w;
      l.h = h;
    }
  }
}

export class Game {
  constructor({ seed = 1, from = 0, levels = LEVELS, on = () => {} } = {}) {
    this.seed = seed >>> 0;
    this.on = on;
    this.random = randomFrom(this.seed);
    this.rooms = levels.map((l) => new Room(l));
    this.at = 0;
    this.tick = 0;
    this.phase = Phase.Play;
    this.t = 0; // seconds in this phase
    this.hearts = HEARTS;
    this.coins = 0;
    this.falls = 0;
    this.lamp = true;
    this.light = 1; // how bright it is where the hero stands, 0 to 1
    this.input = { moveX: 0, moveY: 0, jump: false, jumpHeld: false, dash: false };
    this._sees = { light: 1, solids: null };
    this._calm = 0;
    this._enter(from);
  }

  get room() {
    return this.rooms[this.at];
  }

  get seconds() {
    return this.tick * TICK;
  }

  get over() {
    return this.phase === Phase.Won || this.phase === Phase.Lost;
  }

  /** How closed the wipe is, 0 to 1. */
  get wipe() {
    const long = this.phase === Phase.Slip ? SLIP : this.phase === Phase.Door ? DOOR : 0;
    return long ? 1 - Math.abs((this.t / long) * 2 - 1) : 0;
  }

  _enter(index) {
    this.at = index;
    const room = this.room;
    this.back = { ...room.start }; // where a lost run starts again
    this.safe = { ...room.start }; // the last solid floor you stood on
    this.hero = new ArteryHero2D(room.tiles, { ...room.start, on: (what) => this.on(what, this.hero.x, this.hero.y, this.hero) });
    room.solids.forEach((s) => { s.dx = s.dy = 0; });
    this._guards();
  }

  _guards() {
    const room = this.room;
    room.crowd = new ArteryCrowd2D();
    for (const s of room.guards) {
      room.crowd.add(new ArteryFoe2D(room.tiles, {
        ...s, walk: 22 + this.random() * 8, turn: this.random() < 0.5 ? -1 : 1, on: (mood, foe) => this.on(mood, foe.x, foe.y, foe),
      }));
    }
  }

  /** Commands. Everything a player can do goes through these four, so a run can be recorded. */
  hold(moveX, moveY, jumpHeld) {
    this.input.moveX = moveX;
    this.input.moveY = moveY;
    this.input.jumpHeld = Boolean(jumpHeld);
  }

  press(what) {
    if (this.phase !== Phase.Play) return;
    if (what === 'jump') this.input.jump = this.input.jumpHeld = true;
    else if (what === 'dash') this.input.dash = true;
    else if (what === 'lamp') {
      this.lamp = !this.lamp;
      this.on(this.lamp ? 'lamp-on' : 'lamp-off', this.hero.x, this.hero.y, this.hero);
    }
  }

  /** Lost all your hearts? Start again from the last brazier you lit. */
  retry() {
    if (this.phase !== Phase.Lost) return;
    this.hearts = HEARTS;
    this.hero.place(this.back.x, this.back.y);
    this.safe = { ...this.back };
    this.lamp = true;
    this._guards();
    this._to(Phase.Play);
  }

  step() {
    if (this.over) return;
    this.tick++;
    this.t += TICK;
    if (this.phase === Phase.Slip) this._slipping();
    else if (this.phase === Phase.Door) this._leaving();
    else this._play();
    this.input.jump = this.input.dash = false;
  }

  _to(phase) {
    this.phase = phase;
    this.t = 0;
    this._moved = false;
    this.input.jump = this.input.dash = false;
  }

  _play() {
    const { room, hero } = this, { tiles, solids } = room;
    room.move(TICK);
    this._openGate();
    hero.step(TICK, this.input, solids);
    this.light = this.brightness(hero.x, hero.y - hero.tall / 2);
    this._sees.light = this.light;
    this._sees.solids = solids;
    room.crowd.step(TICK, hero, this._sees);
    this._fight();
    if (this.phase !== Phase.Play) return;
    this._pick();

    const wet = room.level.water && hero.y > room.level.water * tiles.size + 6;
    if (hero.spiked || wet || hero.y > tiles.h + 24) {
      this.on(wet ? 'splash' : 'spiked', hero.x, hero.y, hero);
      this._lose(1);
      if (this.phase === Phase.Play) this._to(Phase.Slip);
      return;
    }
    // Remember the last good floor, well away from an edge, for when you slip
    const firm = hero.grounded && !hero.ride && tiles.floorUnder(hero.x - 11, hero.y) && tiles.floorUnder(hero.x + 11, hero.y);
    this._calm = firm ? this._calm + 1 : 0;
    if (this._calm > 8 && tiles.at(hero.x - 14, hero.y - 3) !== Tile.Hurt && tiles.at(hero.x + 14, hero.y - 3) !== Tile.Hurt) {
      this.safe.x = hero.x;
      this.safe.y = hero.y;
    }
    if (room.door && Math.abs(hero.x - room.door.x) < 10 && Math.abs(hero.y - room.door.y) < 8) {
      this.on('door', room.door.x, room.door.y, hero);
      if (this.at < this.rooms.length - 1) this._to(Phase.Door);
      else {
        this._to(Phase.Won);
        this.on('won', hero.x, hero.y, hero);
      }
    }
  }

  _openGate() {
    const { gate, braziers } = this.room;
    if (!gate) return;
    const was = gate.y;
    if (gate.open < 1 && this.room.lit === braziers.length) {
      if (gate.wait === GATE.wait) this.on('gate', gate.x, gate.top + gate.h, gate);
      gate.wait -= TICK;
      if (gate.wait <= 0) gate.open = Math.min(1, gate.open + TICK / GATE.open);
    }
    gate.y = gate.top - gate.h * smooth(gate.open);
    gate.dy = gate.y - was;
  }

  _fight() {
    const { hero } = this;
    for (const foe of this.room.crowd.foes) {
      if (foe.down) continue;
      if (foe.striking(hero) && hero.state !== Move.Dash && hero.hurt(foe.facing)) {
        this._lose(1);
        if (this.phase !== Phase.Play) return;
        continue;
      }
      if (foe.mood === FoeMood.Hurt || !overlaps(hero, foe)) continue;
      const stomp = hero.vy > 40 && hero.y < foe.y - foe.tall * 0.45;
      if (!stomp && hero.state !== Move.Dash) continue;
      foe.hurt(stomp ? 0 : hero.facing, 1);
      if (stomp) hero.bounce(this.input.jumpHeld ? 1 : 0.8);
      this.on(stomp ? 'stomp' : 'bash', foe.x, foe.y - foe.tall, foe);
    }
  }

  _pick() {
    const { room, hero } = this;
    for (const c of room.coins) {
      if (c.taken || !overlaps(hero, c, 4)) continue;
      c.taken = true;
      this.coins++;
      this.on('coin', c.x, c.y - 5, c);
    }
    for (const b of room.braziers) {
      if (b.lit || !overlaps(hero, b, 3)) continue;
      b.lit = true;
      this.back = { x: b.x, y: b.y };
      this.hearts = HEARTS;
      this.on('ignite', b.x, b.y - 20, b);
    }
  }

  _lose(n) {
    this.hearts = Math.max(0, this.hearts - n);
    this.falls++;
    if (this.hearts > 0) return;
    this._to(Phase.Lost);
    this.on('lost', this.hero.x, this.hero.y, this.hero);
  }

  _slipping() {
    if (!this._moved && this.t >= SLIP / 2) {
      this._moved = true;
      this.hero.place(this.safe.x, this.safe.y);
      this.hero.safe = 1.2;
    }
    if (this.t >= SLIP) this._to(Phase.Play);
  }

  _leaving() {
    if (!this._moved && this.t >= DOOR / 2) {
      this._moved = true;
      this._enter(this.at + 1);
      this.on('enter', this.hero.x, this.hero.y, this.hero);
    }
    if (this.t >= DOOR) this._to(Phase.Play);
  }

  /** How bright a spot is, from the same lamps you see. Guards use it, so the dark really hides you. */
  brightness(x, y) {
    const { room } = this;
    let sum = room.level.moon + (this.lamp ? 0.75 : 0);
    for (const l of room.lamps) if (sum < 1) sum += this._reach(l.x, l.y, l.radius, x, y);
    for (const b of room.braziers) if (b.lit && sum < 1) sum += this._reach(b.x, b.y - 22, 170, x, y);
    return Math.min(1, sum);
  }

  _reach(lx, ly, radius, x, y) {
    const far = Math.hypot(lx - x, ly - y);
    return far < radius && this.room.tiles.sees(lx, ly, x, y, this.room.solids) ? (1 - far / radius) ** 1.4 * 1.3 : 0;
  }

  /** Numbers that differ if two runs ever drift apart. */
  digest() {
    const h = this.hero, r = (v) => Math.round(v * 100) / 100;
    return [this.tick, this.phase, this.at, this.hearts, this.coins, r(h.x), r(h.y), r(h.vx), r(h.vy), h.state,
      ...this.room.crowd.foes.flatMap((f) => [r(f.x), f.mood, f.hp]), ...this.rooms.map((m) => m.lit)];
  }
}
