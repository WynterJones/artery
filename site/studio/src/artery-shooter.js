// The rules of a first-person game, ready to fill in: you, the people after you, doors, things to pick up,
// checkpoints, shooting and being shot. No screen, no sound and no clock in here, so a test can play a whole
// game in a second. You describe the place, and say what winning is:
//   export class Game extends Shooter {
//     constructor(options) { super(PLACE, options); }
//     reached() { super.reached(); if (this.open.has('gate') && this.p.z > 3.4) this.win(); }
//   }
// Call step() 60 times a second. on(what, x, z, who) hears everything that happens: 'step' 'fire' 'out' 'in'
// 'hit' 'miss' 'down' 'warn' 'shot' 'swing' 'hurt' 'heal' 'door' 'locked' 'lamp' 'checkpoint' 'retry' 'won' 'lost'.
// It's the same every time for the same seed and the same buttons, which is what replays rest on.
import { ArterySpace } from './artery-space.js?v=ec38af387e';
import { FoeState, firearm, locomotion, threats } from './artery-fps.js?v=ec38af387e';
import { ArterySquad, Mood } from './artery-mind.js?v=ec38af387e';

export const STEP = 1 / 60;
export const Phase = Object.freeze({ Play: 'play', Won: 'won', Lost: 'lost' });

const LATE = 1 / 6; // an early press still counts for this long
const FIGHTING = new Set([Mood.FIGHT, Mood.FLANK, Mood.COVER, Mood.RETREAT, Mood.HESITATE]);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** An angle brought round to between -PI and PI. */
export const angle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
/** Which way `b` is from `a`. 0 is -z, and it grows to your right. */
export const bearing = (a, b) => Math.atan2(b.x - a.x, a.z - b.z);

// Everybody needs a name of their own, or two of them would share one body in the picture
function named(foes) {
  const taken = new Set();
  for (const { id } of foes) {
    if (id === undefined) continue;
    if (taken.has(id)) throw new Error(`Two foes are called "${id}"`);
    taken.add(id);
  }
  return foes.map((f, i) => {
    if (f.id !== undefined) return f;
    let id = `${f.kind}-${i + 1}`;
    while (taken.has(id)) id += '+';
    taken.add(id);
    return { ...f, id };
  });
}

/** What a place can set, and what it gets if it doesn't. */
export const PLACE = {
  /** The compiled level: walls, floors and cover. Everything below needs one. */
  level: null,
  /** Kinds of foe by name: `{hp, wide, attack: {ranged, reach, wind, rest, damage, start}, mind}`. `mind` goes to artery-mind.js. */
  kinds: {},
  /** Who's here: `{id, kind, x, z, heading, group}`. Without an `id` they get one. Put `asleep: true` on one that waits for `wake(group)`. */
  foes: [],
  /** `{id, x, z, needs}`. `id` is the wall's name in the level. `needs` is a group to beat, or null. `press: false` is one only the game opens. */
  doors: [],
  /** Walked over to pick up: `{id, x, z}`. What it does is `take()`, which heals unless you change it. */
  pickups: [],
  /** Where you come back to: `{id, x, z, yaw, cleared: [groups], open: [doors]}`. */
  checkpoints: [{ id: 'start', x: 0, z: 0, yaw: 0, cleared: [], open: [] }],
  /** Lamps in the room, for who can see you: `{x, z}`. */
  lamps: [],
  health: 100,
  heal: 35,
  /** What's in your hand. `harm` is what a hit takes, `head` how many times that a head shot takes, `loose` how far off it goes when you aren't aiming. */
  gun: { rounds: 8, reload: 1.25, interval: 0.26, harm: 1, head: 2, loose: 0.016, heard: 60 },
  /** How far up and down you can look, in radians. */
  look: { up: 1.12, down: -1.24 },
  /** How far away you can reach a door, and how near you step on something. Metres. */
  reach: 1.7,
  near: 0.8,
  /** How many foes may attack at once. */
  turns: 2,
};

export class Shooter {
  /** `place` is anything from PLACE. `from` is the checkpoint to start at. */
  constructor(place, { seed = 1, from = 0, on = () => {} } = {}) {
    const unknown = Object.keys(place).filter((k) => !(k in PLACE));
    if (unknown.length) throw new Error(`A Shooter has no setting called ${unknown.join(', ')}. It has ${Object.keys(PLACE).join(', ')}`);
    if (!place.level) throw new Error('A Shooter needs a level. Make one with artery-level');
    this.place = { ...PLACE, ...place, gun: { ...PLACE.gun, ...place.gun }, look: { ...PLACE.look, ...place.look } };
    const { level, gun, kinds } = this.place;
    for (const f of this.place.foes) if (!kinds[f.kind]) throw new Error(`There's no kind of foe called "${f.kind}"`);
    this.place.foes = named(this.place.foes);
    this.seed = seed >>> 0;
    this.on = on;
    this.space = new ArterySpace(level);
    this.gun = firearm({ capacity: gun.rounds, reloadTime: gun.reload, interval: gun.interval, signal: (g, what) => g.on(what, g.p.x, g.p.z) });
    const kit = this.space.fieldKit({ player: () => this.p });
    this.legs = locomotion({
      ...kit,
      footstep: (g, p) => {
        g.on('step', p.x, p.z);
        if (!g.input.crouch) g.squad.noise(p, p.pace > 4.5 ? 10 : 4);
      },
    });
    this.fists = threats({
      ...kit,
      profile: (a) => kinds[a.kind].attack,
      sight: (_g, eye, a) => this.sees(a, eye),
      warn: (g, a) => g.on('warn', a.x, a.z, a),
      release: (g, a, eye, beat, dist) => g.struck(a, eye, beat, dist),
    });
    this.tick = this.time = this.tries = this.shots = this.hits = 0;
    this.checkpoint = from;
    this.load();
  }

  /** Put everything where it belongs for the checkpoint. */
  load() {
    const { place } = this, at = place.checkpoints[this.checkpoint], open = at.open ?? [], cleared = at.cleared ?? [];
    this.phase = Phase.Play;
    this.input = { forward: 0, right: 0, sprint: false, crouch: false, aim: false, lean: 0 };
    this.p = { x: at.x, z: at.z, yaw: at.yaw ?? 0, pitch: 0, ...this.legs.body() };
    this.p.px = this.p.x;
    this.p.pz = this.p.z;
    this.p.peye = this.p.eye;
    Object.assign(this, this.gun.initial(), { drawn: true, zoom: false, hp: place.health, hurt: 0, light: true, use: 0 });
    /** The doors that are open. */
    this.open = new Set(open);
    for (const d of place.doors) this.space.setSolid(d.id, !this.open.has(d.id));
    this.pickups = place.pickups.map((b) => ({ ...b, taken: false }));
    this.squad = new ArterySquad(this.space, { seed: (this.seed + this.tries * 7919) >>> 0, turns: place.turns });
    /** Everybody who's after you, up or down. */
    this.foes = place.foes.map((f) => this.#foe(f, cleared.includes(f.group)));
    this.seen = { x: 0, y: 0, z: 0, yaw: 0, aiming: false, low: false, lit: 1 };
    this.begin(at);
  }

  /**
   * Called after everything's back in its place for a checkpoint. Set what only your game has here, and nowhere
   * else: this first runs inside super(), so a class field like `key = false` would wipe what it set.
   */
  begin(_checkpoint) {}

  #foe(f, gone) {
    const a = {
      ...f, gone, state: gone ? FoeState.DOWN : f.asleep ? FoeState.ASLEEP : FoeState.ACTIVE, hp: gone ? 0 : this.place.kinds[f.kind].hp,
      px: f.x, pz: f.z, delay: 0, since: 1, flash: 0, release: 0, travel: 0, aim: 0, targetX: 0, targetY: 0, targetZ: 0,
      low: false, running: false, wavers: false, head: false, mind: null,
    };
    if (a.state === FoeState.ACTIVE) this.#join(a);
    return a;
  }

  #join(a) {
    a.state = FoeState.ACTIVE;
    a.mind = this.squad.add(a, { view: 15, notice: 0.35, ...this.place.kinds[a.kind].mind });
    a.delay = this.fists.firstMove(a);
  }

  /** Everybody asleep in this group gets up, and knows where you are. */
  wake(group) {
    for (const a of this.foes) {
      if (a.group !== group || a.state !== FoeState.ASLEEP) continue;
      this.#join(a);
      a.mind.alert(this.p);
    }
  }

  // ---- what the player does

  hold(forward, right, sprint, crouch, aim, lean) {
    Object.assign(this.input, { forward, right, sprint, crouch, aim, lean });
  }

  look(yaw, pitch) {
    const { up, down } = this.place.look;
    this.p.yaw = angle(yaw);
    this.p.pitch = clamp(pitch, down, up);
  }

  press(what) {
    if (this.over) return;
    if (what === 'interact') this.use = LATE;
    else if (what === 'reload') this.gun.reload(this);
    else if (what === 'light') {
      this.light = !this.light;
      this.on('lamp', this.p.x, this.p.z);
    } else if (what === 'fire') this.fire();
  }

  retry() {
    if (this.phase !== Phase.Lost) return;
    this.tries++;
    this.load();
    this.on('retry', this.p.x, this.p.z);
  }

  get won() { return this.phase === Phase.Won; }
  get over() { return this.phase !== Phase.Play; }

  win() {
    if (this.over) return;
    this.phase = Phase.Won;
    this.on('won', this.p.x, this.p.z);
  }

  // ---- one tick

  step() {
    if (this.over) return;
    const { p, input } = this;
    if (!this.tick) for (const d of this.place.doors) this.ready(d); // says so at once if one needs something that isn't here
    this.tick++;
    this.time += STEP;
    p.px = p.x;
    p.pz = p.z;
    p.peye = p.eye;
    this.hurt = Math.max(0, this.hurt - STEP * 1.6);
    this.zoom = input.aim;
    this.gun.tick(this, STEP);
    this.legs.advance(this, STEP, input.forward, input.right, input.sprint, input.crouch, input.lean);
    const eye = this.legs.eyes(p);
    this.#think(eye);
    for (const a of this.foes) this.#act(a, eye);
    if (this.over) return;
    this.#touch();
    if (this.use > 0) {
      const thing = this.focus();
      if (thing) {
        this.use = 0;
        this.handle(thing);
      } else this.use -= STEP;
    }
    this.reached();
  }

  // The squad decides who does what. It only knows what they could see or hear
  #think(eye) {
    const s = this.seen;
    s.x = eye.x; s.y = eye.y; s.z = eye.z; s.yaw = this.p.yaw;
    s.aiming = this.zoom && !this.reload;
    s.low = this.p.eye < 1.2;
    s.lit = this.light || this.flash ? 1 : this.lampNear(this.p) ? 0.7 : 0.25;
    for (const a of this.foes) { a.px = a.x; a.pz = a.z; }
    this.squad.step(STEP, s);
  }

  #act(a, eye) {
    if (a.state === FoeState.ASLEEP) return;
    a.since += STEP;
    a.flash = Math.max(0, a.flash - STEP);
    a.release = Math.max(0, a.release - STEP);
    if (a.state === FoeState.DOWN) return;
    const m = a.mind;
    a.heading = m.look;
    a.low = m.low;
    a.running = m.running;
    a.wavers = m.mood === Mood.HESITATE;
    if (!m.knows) a.delay = this.fists.firstMove(a);
    this.fists.attack(this, a, eye, STEP, FoeState);
    if (a.state === FoeState.WIND || a.since < 0.4) a.heading = a.aim;
    a.travel += Math.hypot(a.x - a.px, a.z - a.pz);
  }

  #touch() {
    for (const b of this.pickups) {
      if (b.taken || Math.hypot(b.x - this.p.x, b.z - this.p.z) > this.place.near) continue;
      if (this.take(b)) b.taken = true;
    }
  }

  /** You're standing on something. Return true if you took it. */
  take(at) {
    if (this.hp >= this.place.health) return false;
    this.hp = Math.min(this.place.health, this.hp + this.place.heal);
    this.on('heal', at.x, at.z);
    return true;
  }

  /** Called every tick, after everything has moved. Say here when a checkpoint is reached or the game is won. */
  reached() {}

  /** Moves the place you come back to forward. It never goes back. */
  save(checkpoint) {
    if (checkpoint <= this.checkpoint) return;
    this.checkpoint = checkpoint;
    this.on('checkpoint', this.p.x, this.p.z);
  }

  /** Whether everybody in a group is down. */
  beaten(group) {
    let any = false;
    for (const a of this.foes) {
      if (a.group !== group) continue;
      if (a.state !== FoeState.DOWN) return false;
      any = true;
    }
    // A mistyped group would count as beaten, and leave its door open from the start
    if (!any) throw new Error(`There's nobody in a group called "${group}"`);
    return true;
  }

  // ---- doors, and anything else you use

  /** What you could use, nearest to your hand first. Yours can add a key or a lever. Each needs x and z. */
  things() { return this.place.doors.filter((d) => d.press !== false && !this.open.has(d.id)); }

  /** What a press of the use button would do right now, or null. */
  focus() {
    const { p } = this;
    let best = null, near = this.place.reach;
    for (const t of this.things()) {
      const far = Math.hypot(t.x - p.x, t.z - p.z);
      if (far < near && this.facing(t)) best = t, near = far;
    }
    return best;
  }

  facing(at) { return Math.abs(angle(bearing(this.p, at) - this.p.yaw)) < 0.9; }

  /** Whether a door would open. `needs` is a group of foes to beat. */
  ready(door) { return !door.needs || this.beaten(door.needs); }

  /** You used something. */
  handle(thing) {
    if (this.ready(thing)) {
      this.unlock(thing.id);
      this.squad.noise(this.p, 9);
    } else this.on('locked', thing.x, thing.z, thing);
  }

  /** Opens a door, whatever it needs. */
  unlock(id) {
    const door = this.place.doors.find((d) => d.id === id);
    if (!door) throw new Error(`There's no door called "${id}"`);
    this.open.add(id);
    this.space.setSolid(id, false);
    this.on('door', door.x, door.z, id);
  }

  // ---- shooting

  fire() {
    if (!this.gun.fire(this)) return;
    const { kinds, gun } = this.place, eye = this.legs.eyes(this.p);
    const loose = (1 - this.p.aim) * gun.loose;
    const yaw = this.p.yaw + (this.squad.rand() - 0.5) * 2 * loose, rise = Math.tan(this.p.pitch + (this.squad.rand() - 0.5) * loose);
    this.shots++;
    this.squad.noise(this.p, gun.heard);
    let best = null, far = Infinity, head = false;
    for (const a of this.foes) {
      if (a.state === FoeState.DOWN || a.state === FoeState.ASLEEP) continue;
      const d = Math.hypot(a.x - eye.x, a.z - eye.z), off = Math.abs(angle(bearing(eye, a) - yaw));
      const y = eye.y + rise * d - this.space.floorAt(a.x, a.z), tall = a.low ? 1.35 : 1.9;
      if (off < 1.5 && d * Math.sin(off) < 1.1 && this.sees(a, eye)) a.mind.press(0.3); // that was close
      if (d >= far || off > Math.atan2(kinds[a.kind].wide ?? 0.34, d) || y < 0 || y > tall) continue;
      if (this.space.sweep(eye, { x: a.x, y: eye.y + rise * d, z: a.z })) continue;
      best = a;
      far = d;
      head = y > tall - 0.36;
    }
    if (best) this.wound(best, gun.harm * (head ? gun.head : 1), head);
    else this.on('miss', eye.x, eye.z, this.space.sweep(eye, { x: eye.x + Math.sin(yaw) * 30, y: eye.y + rise * 30, z: eye.z - Math.cos(yaw) * 30 }));
  }

  /** You hit somebody. */
  wound(a, amount, head = false) {
    if (a.state === FoeState.DOWN || a.state === FoeState.ASLEEP) return;
    a.hp -= amount;
    a.flash = 0.16;
    this.hits++;
    if (a.hp > 0) {
      a.mind.alert(this.p);
      a.mind.press(0.5);
      this.on('hit', a.x, a.z, a);
      return;
    }
    a.state = FoeState.DOWN;
    a.since = 0;
    a.head = head;
    this.squad.remove(a.mind, 0.3); // the others saw that
    this.on('down', a.x, a.z, a);
  }

  /** A foe's attack lands, or doesn't. They aim before they shoot, so moving late gets you clear. */
  struck(a, eye, beat, dist) {
    const chest = eye.y - 0.16, off = Math.abs(angle(bearing(a, eye) - a.aim));
    if (!beat.ranged) {
      this.on('swing', a.x, a.z, a);
      if (dist < beat.reach + 0.3 && off < 1) this.harm(beat.damage, a);
      return;
    }
    const y = this.space.floorAt(a.x, a.z) + (a.low ? 1 : 1.36);
    const from = { x: a.x + Math.sin(a.aim) * 0.4, y, z: a.z - Math.cos(a.aim) * 0.4 };
    this.on('shot', a.x, a.z, a);
    const hits = off * dist < 0.5 && Math.abs(chest - a.targetY) < 0.45 && !this.space.sweep(from, { x: eye.x, y: chest, z: eye.z });
    if (hits) this.harm(beat.damage, a);
    else {
      const k = 24 / Math.max(0.5, dist);
      this.on('miss', a.x, a.z, this.space.sweep(from, { x: from.x + (a.targetX - from.x) * k, y: y + (a.targetY - y) * k, z: from.z + (a.targetZ - from.z) * k }));
    }
  }

  /** You're hurt. `by` is who did it, or anything with x and z. */
  harm(damage, by = this.p) {
    if (this.over) return;
    this.hp = Math.max(0, this.hp - damage);
    this.hurt = 1;
    this.on('hurt', by.x, by.z, by);
    if (this.hp) return;
    this.phase = Phase.Lost;
    this.on('lost', this.p.x, this.p.z);
  }

  // ---- questions the screen, the sound and the tests ask

  /** Whether you can see somebody, with the walls in the way. They can see you just when you can see them. */
  sees(a, eye = this.legs.eyes(this.p)) {
    return this.space.sight(eye, { x: a.x, y: this.space.floorAt(a.x, a.z) + (a.low ? 1.08 : 1.42), z: a.z });
  }

  lampNear(at) {
    for (const l of this.place.lamps) if (Math.hypot(l.x - at.x, l.z - at.z) < 3.4) return true;
    return false;
  }

  /** 0 is quiet, 1 is everybody on you. The music follows it. */
  heat() {
    let most = 0, busy = 0;
    for (const { mind, state } of this.foes) {
      if (!mind || state === FoeState.DOWN) continue;
      if (FIGHTING.has(mind.mood)) busy++;
      else if (mind.mood !== Mood.CALM) most = 0.25;
    }
    return busy ? (busy > 1 ? 1 : 0.6) : most;
  }

  /** How far somebody's attack has wound up, 0 to 1. */
  windup(a) { return a.state === FoeState.WIND ? this.fists.windup(a) : 0; }

  /** Everything that has to match when a recording plays back. Add what only your game has. */
  digest() {
    const mm = (v) => Math.round(v * 1000), { p } = this;
    return [this.phase, this.tick, this.tries, this.checkpoint, mm(p.x), mm(p.z), this.hp, this.ammo, this.shots, this.hits, [...this.open].sort(),
      this.foes.map((a) => [a.state, a.hp, mm(a.x), mm(a.z), a.mind?.mood ?? '']), this.pickups.map((b) => b.taken)];
  }
}
