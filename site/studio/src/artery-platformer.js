// The rules of a side-scroller: levels drawn as maps of letters, a hero who runs, jumps, climbs and dashes,
// enemies who see less in the dark, lifts, a gate, things to light and things to pick up. Nothing in here draws
// or makes a sound, so a whole run can be played in a test. It moves in steps of 1/60 of a second and calls
// `on(what, x, y, who)` when something happens.
//
// Your game says what its levels are, and writes its own version of any method that should work differently:
//   class Game extends Platformer {
//     constructor(options) { super({ levels: LEVELS, hearts: 5 }, options); }
//     opens() { return this.coins >= 10; }        the gate wants coins instead of fires
//   }
//
// The letters in a level: P is where you start, D the door out, B something to light, c a coin, G an enemy, L a
// lamp on a post, T a torch on the wall, I a bar of the gate, and 1 to 9 the two ends of a lift. Walls, ledges,
// ladders and spikes are in artery-tiles2d.js.
import { ArteryCrowd2D, ArteryFoe2D, FoeMood } from './artery-foes2d.js?v=ec38af387e';
import { ArteryHero2D, Move } from './artery-move2d.js?v=ec38af387e';
import { ArteryTiles2D, Tile, overlaps } from './artery-tiles2d.js?v=ec38af387e';

const TICK = 1 / 60;
export const Phase2D = Object.freeze({ Play: 'play', Slip: 'slip', Door: 'door', Won: 'won', Lost: 'lost' });

/** Everything you can set, and what it is if you don't. Sizes are pixels and times are seconds. */
export const PLATFORM = Object.freeze({
  levels: null, // `[{id, rows, moon, water}]`, in order. `moon` is how bright it is with no lamps, 0 to 1
  hearts: 3,
  slip: 0.7, door: 1.1, // how long the two wipes take, there and back
  lift: { w: 32, h: 7, speed: 44, wait: 0.9 },
  gate: { wait: 0.45, open: 1.3 },
  walk: [22, 30], // how fast an enemy on patrol goes, slowest and fastest
  glow: 0.75, // how much your own lamp lights you up, for anyone looking
  post: 118, torch: 112, fire: 170, // how far each light reaches
  hero: {}, foe: {}, // more settings for ArteryHero2D and ArteryFoe2D
});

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

/** One level and everything in it that changes. */
export class Room2D {
  constructor(level, rules = PLATFORM) {
    const { lift, gate } = rules;
    this.level = level;
    this.pause = lift.wait;
    this.tiles = new ArteryTiles2D(level.rows);
    const { size } = this.tiles, spots = (letter) => this.tiles.spots(letter).map((s) => ({ ...s }));
    this.start = spots('P')[0];
    this.door = spots('D')[0];
    this.beacons = spots('B').map((s) => ({ ...s, lit: false, half: 6, tall: 22 }));
    this.coins = spots('c').map((s) => ({ x: s.x, y: s.y - 3, half: 4, tall: 9, taken: false }));
    this.guards = spots('G');
    // Every light that isn't yours
    this.lamps = [
      ...spots('L').map((s) => ({ x: s.x, y: s.y - 37, radius: rules.post, post: true })),
      ...spots('T').map((s) => ({ x: s.x, y: s.y - 9, radius: rules.torch, post: false })),
    ];
    this.lifts = [];
    for (let n = 1; n <= 9; n++) {
      const ends = this.tiles.spots(String(n));
      if (ends.length === 0) continue;
      if (ends.length !== 2) throw new Error(`${level.id}: lift ${n} needs two places, and has ${ends.length}`);
      const [a, b] = ends.map((s) => ({ x: s.x - size / 2, y: s.y - size }));
      const far = Math.hypot(b.x - a.x, b.y - a.y);
      this.lifts.push({ x: a.x, y: a.y, w: lift.w, h: lift.h, on: true, ledge: true, dx: 0, dy: 0, a, b, trip: far / lift.speed, t: 0 });
    }
    const bars = this.tiles.spots('I');
    this.gate = null;
    if (bars.length) {
      const top = Math.min(...bars.map((s) => s.y)) - size, h = bars.length * size;
      this.gate = { x: bars[0].x - 4, y: top, w: 8, h, on: true, ledge: false, dx: 0, dy: 0, top, open: 0, wait: gate.wait };
    }
    this.solids = this.gate ? [...this.lifts, this.gate] : this.lifts;
    this.crowd = null;
  }

  get lit() {
    let n = 0;
    for (const b of this.beacons) if (b.lit) n++;
    return n;
  }

  // Lifts wait at each end, and slow down before they get there
  move(dt) {
    for (const l of this.lifts) {
      const { w, h, a, b, trip } = l, lap = (trip + this.pause) * 2;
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

export class Platformer {
  /** `rules` is anything in PLATFORM. `from` is which level to start in. */
  constructor(rules, { seed = 1, from = 0, on = () => {} } = {}) {
    for (const k of Object.keys(rules)) if (!(k in PLATFORM)) throw new Error(`Platformer has no "${k}". It takes ${Object.keys(PLATFORM).join(', ')}`);
    if (!rules.levels?.length) throw new Error('A platformer needs at least one level');
    this.rules = { ...PLATFORM, ...rules, lift: { ...PLATFORM.lift, ...rules.lift }, gate: { ...PLATFORM.gate, ...rules.gate } };
    this.seed = seed >>> 0;
    this.on = on;
    this.random = randomFrom(this.seed);
    this.rooms = this.rules.levels.map((l) => new Room2D(l, this.rules));
    this.at = 0;
    this.tick = 0;
    this.phase = Phase2D.Play;
    this.t = 0; // seconds in this phase
    this.hearts = this.rules.hearts;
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

  get won() { return this.phase === Phase2D.Won; }
  get over() {
    return this.phase === Phase2D.Won || this.phase === Phase2D.Lost;
  }

  /** How closed the wipe is, 0 to 1. */
  get wipe() {
    const long = this.phase === Phase2D.Slip ? this.rules.slip : this.phase === Phase2D.Door ? this.rules.door : 0;
    return long ? 1 - Math.abs((this.t / long) * 2 - 1) : 0;
  }

  _enter(index) {
    this.at = index;
    const room = this.room;
    this.back = { ...room.start }; // where a lost run starts again
    this.safe = { ...room.start }; // the last solid floor you stood on
    this.hero = new ArteryHero2D(room.tiles, { ...this.rules.hero, ...room.start, on: (what) => this.on(what, this.hero.x, this.hero.y, this.hero) });
    room.solids.forEach((s) => { s.dx = s.dy = 0; });
    this._guards();
  }

  _guards() {
    const { room } = this, { foe, walk: [slow, fast] } = this.rules;
    room.crowd = new ArteryCrowd2D();
    for (const s of room.guards) {
      room.crowd.add(new ArteryFoe2D(room.tiles, {
        ...foe, ...s, walk: slow + this.random() * (fast - slow), turn: this.random() < 0.5 ? -1 : 1, on: (mood, foe) => this.on(mood, foe.x, foe.y, foe),
      }));
    }
  }

  // --- What a player can do. Everything goes through these, so a run can be recorded ---

  hold(moveX, moveY, jumpHeld) {
    this.input.moveX = moveX;
    this.input.moveY = moveY;
    this.input.jumpHeld = Boolean(jumpHeld);
  }

  press(what) {
    if (this.phase !== Phase2D.Play) return;
    if (what === 'jump') this.input.jump = this.input.jumpHeld = true;
    else if (what === 'dash') this.input.dash = true;
    else if (what === 'lamp') {
      this.lamp = !this.lamp;
      this.on(this.lamp ? 'lamp-on' : 'lamp-off', this.hero.x, this.hero.y, this.hero);
    }
  }

  /** Lost all your hearts? Start again from the last beacon you lit. */
  retry() {
    if (this.phase !== Phase2D.Lost) return;
    this.hearts = this.rules.hearts;
    this.hero.place(this.back.x, this.back.y);
    this.safe = { ...this.back };
    this.lamp = true;
    this._guards();
    this._to(Phase2D.Play);
  }

  step() {
    if (this.over) return;
    this.tick++;
    this.t += TICK;
    if (this.phase === Phase2D.Slip) this._slipping();
    else if (this.phase === Phase2D.Door) this._leaving();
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
    if (this.phase !== Phase2D.Play) return;
    this.pick();

    const wet = room.level.water && hero.y > room.level.water * tiles.size + 6;
    if (hero.spiked || wet || hero.y > tiles.h + 24) {
      this.on(wet ? 'splash' : 'spiked', hero.x, hero.y, hero);
      this.lose(1);
      if (this.phase === Phase2D.Play) this._to(Phase2D.Slip);
      return;
    }
    // Remember the last good floor, well away from an edge, for when you slip
    const firm = hero.grounded && !hero.ride && tiles.floorUnder(hero.x - 11, hero.y) && tiles.floorUnder(hero.x + 11, hero.y);
    this._calm = firm ? this._calm + 1 : 0;
    if (this._calm > 8 && tiles.at(hero.x - 14, hero.y - 3) !== Tile.Hurt && tiles.at(hero.x + 14, hero.y - 3) !== Tile.Hurt) {
      this.safe.x = hero.x;
      this.safe.y = hero.y;
    }
    if (room.door && Math.abs(hero.x - room.door.x) < 10 && Math.abs(hero.y - room.door.y) < 8) this.leave();
  }

  // --- What a game changes ---

  /** You're standing in the door. On to the next level, or that was the last one. */
  leave() {
    const { hero } = this, { door } = this.room;
    this.on('door', door.x, door.y, hero);
    if (this.at < this.rooms.length - 1) this._to(Phase2D.Door);
    else this.win();
  }

  win() {
    this._to(Phase2D.Won);
    this.on('won', this.hero.x, this.hero.y, this.hero);
  }

  /** Whether the gate may open yet. It does once every beacon in the room is lit. */
  opens() { return this.room.lit === this.room.beacons.length; }

  /** Everything you touch: coins, and beacons, which save your place and give your hearts back. */
  pick() {
    const { room, hero } = this;
    for (const c of room.coins) {
      if (c.taken || !overlaps(hero, c, 4)) continue;
      c.taken = true;
      this.coins++;
      this.on('coin', c.x, c.y - 5, c);
    }
    for (const b of room.beacons) {
      if (b.lit || !overlaps(hero, b, 3)) continue;
      b.lit = true;
      this.back = { x: b.x, y: b.y };
      this.hearts = this.rules.hearts;
      this.on('ignite', b.x, b.y - 20, b);
    }
  }

  /** You're hurt. With no hearts left that's the end of it. */
  lose(n) {
    this.hearts = Math.max(0, this.hearts - n);
    this.falls++;
    if (this.hearts > 0) return;
    this._to(Phase2D.Lost);
    this.on('lost', this.hero.x, this.hero.y, this.hero);
  }

  // --- The rest of a tick ---

  _openGate() {
    const { gate } = this.room, { wait, open } = this.rules.gate;
    if (!gate) return;
    const was = gate.y;
    if (gate.open < 1 && this.opens()) {
      if (gate.wait === wait) this.on('gate', gate.x, gate.top + gate.h, gate);
      gate.wait -= TICK;
      if (gate.wait <= 0) gate.open = Math.min(1, gate.open + TICK / open);
    }
    gate.y = gate.top - gate.h * smooth(gate.open);
    gate.dy = gate.y - was;
  }

  _fight() {
    const { hero } = this;
    for (const foe of this.room.crowd.foes) {
      if (foe.down) continue;
      if (foe.striking(hero) && hero.state !== Move.Dash && hero.hurt(foe.facing)) {
        this.lose(1);
        if (this.phase !== Phase2D.Play) return;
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

  _slipping() {
    if (!this._moved && this.t >= this.rules.slip / 2) {
      this._moved = true;
      this.hero.place(this.safe.x, this.safe.y);
      this.hero.safe = 1.2;
    }
    if (this.t >= this.rules.slip) this._to(Phase2D.Play);
  }

  _leaving() {
    if (!this._moved && this.t >= this.rules.door / 2) {
      this._moved = true;
      this._enter(this.at + 1);
      this.on('enter', this.hero.x, this.hero.y, this.hero);
    }
    if (this.t >= this.rules.door) this._to(Phase2D.Play);
  }

  /** How bright a spot is, from the same lamps you see. Enemies use it, so the dark really hides you. */
  brightness(x, y) {
    const { room } = this;
    let sum = room.level.moon + (this.lamp ? this.rules.glow : 0);
    for (const l of room.lamps) if (sum < 1) sum += this._reach(l.x, l.y, l.radius, x, y);
    for (const b of room.beacons) if (b.lit && sum < 1) sum += this._reach(b.x, b.y - 22, this.rules.fire, x, y);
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
