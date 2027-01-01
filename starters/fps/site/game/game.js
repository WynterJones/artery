// The rules. No screen, no sound and no clock in here, so a test can play a whole game in a second.
// Call step() 60 times a second. on(what, x, z, who) hears everything that happens.
import { ArterySpace } from '../src/artery-space.js';
import { firearm, locomotion, threats } from '../src/artery-fps.js';
import { ArterySquad, Mood } from '../src/artery-mind.js';
import { BANDAGES, CHECKPOINTS, DOORS, GUARDS, KEY, KINDS, LAMPS } from './keep.js';
import level from './the-keep.js';

export const STEP = 1 / 60;
export const HEALTH = 100;
export const ROUNDS = 8;
export const Phase = Object.freeze({ Play: 'play', Won: 'won', Lost: 'lost' });
export const State = Object.freeze({ ASLEEP: 0, ACTIVE: 1, WIND: 2, DOWN: 3 });

export const LOOK_UP = 1.12, LOOK_DOWN = -1.24;
const REACH = 1.7; // how far away you can open a door
const HEAL = 35;
const LATE = 1 / 6; // an early press still counts for this long
const FIGHTING = new Set([Mood.FIGHT, Mood.FLANK, Mood.COVER, Mood.RETREAT, Mood.HESITATE]);
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const angle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
export const bearing = (a, b) => Math.atan2(b.x - a.x, a.z - b.z);
const pistol = firearm({ capacity: ROUNDS, reloadTime: 1.25, interval: 0.26, signal: (g, what) => g.on(what, g.p.x, g.p.z) });

export class Game {
  /** `from` is the checkpoint to start at. */
  constructor({ seed = 1, from = 0, on = () => {} } = {}) {
    this.seed = seed >>> 0;
    this.on = on;
    this.space = new ArterySpace(level);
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
      profile: (a) => KINDS[a.kind].attack,
      sight: (_g, eye, a) => this.sees(a, eye),
      warn: (g, a) => g.on('warn', a.x, a.z, a),
      release: (g, a, eye, beat, dist) => g.struck(a, eye, beat, dist),
    });
    this.tick = 0;
    this.time = 0;
    this.tries = 0;
    this.shots = 0;
    this.hits = 0;
    this.checkpoint = from;
    this.load();
  }

  /** Put everything where it belongs for the checkpoint. */
  load() {
    const at = CHECKPOINTS[this.checkpoint];
    this.phase = Phase.Play;
    this.input = { forward: 0, right: 0, sprint: false, crouch: false, aim: false, lean: 0 };
    this.p = { x: at.x, z: at.z, yaw: at.yaw, pitch: 0, ...this.legs.body() };
    this.p.px = this.p.x;
    this.p.pz = this.p.z;
    this.p.peye = this.p.eye;
    Object.assign(this, pistol.initial(), { drawn: true, zoom: false, hp: HEALTH, hurt: 0, light: true, use: 0, key: at.key, alarm: at.key });
    this.open = new Set(at.open);
    for (const d of [...DOORS, { id: 'barracks' }]) this.space.setSolid(d.id, !this.open.has(d.id));
    this.bandages = BANDAGES.map((b) => ({ ...b, taken: false }));
    this.squad = new ArterySquad(this.space, { seed: (this.seed + this.tries * 7919) >>> 0, turns: 2 });
    this.guards = GUARDS.map((g) => this.guard(g, at.cleared.includes(g.group)));
    if (at.key) this.wake('alarm');
    this.seen = { x: 0, y: 0, z: 0, yaw: 0, aiming: false, low: false, lit: 1 };
  }

  guard(g, gone) {
    const a = {
      ...g, gone, state: gone ? State.DOWN : g.group === 'alarm' ? State.ASLEEP : State.ACTIVE, hp: gone ? 0 : KINDS[g.kind].hp,
      px: g.x, pz: g.z, delay: 0, since: 1, flash: 0, release: 0, travel: 0, gait: 0, aim: 0, targetX: 0, targetY: 0, targetZ: 0,
      low: false, running: false, wavers: false, mind: null,
    };
    if (a.state === State.ACTIVE) this.join(a);
    return a;
  }

  join(a) {
    a.state = State.ACTIVE;
    a.mind = this.squad.add(a, { view: 15, notice: 0.35, ...KINDS[a.kind].mind });
    a.delay = this.fists.firstMove(a);
  }

  wake(group) {
    for (const a of this.guards) {
      if (a.group !== group || a.state !== State.ASLEEP) continue;
      this.join(a);
      a.mind.alert(this.p);
    }
  }

  // ---- what the player does

  hold(forward, right, sprint, crouch, aim, lean) {
    Object.assign(this.input, { forward, right, sprint, crouch, aim, lean });
  }

  look(yaw, pitch) {
    this.p.yaw = angle(yaw);
    this.p.pitch = clamp(pitch, LOOK_DOWN, LOOK_UP);
  }

  press(what) {
    if (this.phase !== Phase.Play) return;
    if (what === 'interact') this.use = LATE;
    else if (what === 'reload') pistol.reload(this);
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

  get over() { return this.phase !== Phase.Play; }

  // ---- one tick

  step() {
    if (this.over) return;
    const { p, input } = this;
    this.tick++;
    this.time += STEP;
    p.px = p.x;
    p.pz = p.z;
    p.peye = p.eye;
    this.hurt = Math.max(0, this.hurt - STEP * 1.6);
    this.zoom = input.aim;
    pistol.tick(this, STEP);
    this.legs.advance(this, STEP, input.forward, input.right, input.sprint, input.crouch, input.lean);
    const eye = this.legs.eyes(p);
    this.think(eye);
    for (const a of this.guards) this.act(a, eye);
    if (this.over) return;
    this.touch();
    if (this.use > 0) {
      const thing = this.focus();
      if (thing) {
        this.use = 0;
        this.handle(thing);
      } else this.use -= STEP;
    }
    this.reached();
  }

  // The squad decides who does what. It only knows what the guards could see or hear.
  think(eye) {
    const s = this.seen;
    s.x = eye.x; s.y = eye.y; s.z = eye.z; s.yaw = this.p.yaw;
    s.aiming = this.zoom && !this.reload;
    s.low = this.p.eye < 1.2;
    s.lit = this.light || this.flash ? 1 : this.lampNear(this.p) ? 0.7 : 0.25;
    for (const a of this.guards) { a.px = a.x; a.pz = a.z; }
    this.squad.step(STEP, s);
  }

  act(a, eye) {
    if (a.state === State.ASLEEP) return;
    a.since += STEP;
    a.flash = Math.max(0, a.flash - STEP);
    a.release = Math.max(0, a.release - STEP);
    if (a.state === State.DOWN) return;
    const m = a.mind;
    a.heading = m.look;
    a.low = m.low;
    a.running = m.running;
    a.wavers = m.mood === Mood.HESITATE;
    if (!m.knows) a.delay = this.fists.firstMove(a);
    this.fists.attack(this, a, eye, STEP, State);
    if (a.state === State.WIND || a.since < 0.4) a.heading = a.aim;
    const travel = Math.hypot(a.x - a.px, a.z - a.pz);
    a.travel += travel;
    a.gait += (Math.min(1, travel / (STEP * 1.8)) - a.gait) * (1 - Math.exp(-STEP * 18));
  }

  // Walking over a bandage picks it up, if you need it
  touch() {
    if (this.hp >= HEALTH) return;
    for (const b of this.bandages) {
      if (b.taken || Math.hypot(b.x - this.p.x, b.z - this.p.z) > 0.8) continue;
      b.taken = true;
      this.hp = Math.min(HEALTH, this.hp + HEAL);
      this.on('heal', b.x, b.z);
      return;
    }
  }

  reached() {
    const { p } = this;
    let next = this.checkpoint;
    if (next < 1 && p.z < -8.8) next = 1;
    if (next < 2 && p.z < -28.2 && this.beaten('guardroom')) next = 2;
    if (next < 3 && this.key && this.beaten('vault')) next = 3;
    if (next !== this.checkpoint) {
      this.checkpoint = next;
      this.on('checkpoint', p.x, p.z);
    }
    if (this.open.has('gate') && p.z > 3.4) {
      this.phase = Phase.Won;
      this.on('won', p.x, p.z);
    }
  }

  beaten(group) {
    for (const a of this.guards) if (a.group === group && a.state !== State.DOWN) return false;
    return true;
  }

  // ---- doors and the key

  /** What a press of the use button would do right now, or null. */
  focus() {
    const { p } = this;
    if (!this.key && Math.hypot(KEY.x - p.x, KEY.z - p.z) < REACH && this.facing(KEY)) return KEY;
    for (const d of DOORS) if (!this.open.has(d.id) && Math.hypot(d.x - p.x, d.z - p.z) < REACH && this.facing(d)) return d;
    return null;
  }

  facing(at) { return Math.abs(angle(bearing(this.p, at) - this.p.yaw)) < 0.9; }

  ready(door) { return door.needs === 'key' ? this.key : this.beaten(door.needs); }

  handle(thing) {
    if (thing === KEY) {
      this.key = this.alarm = true;
      this.on('key', KEY.x, KEY.z);
      this.unlock('barracks', 7.2, -14.6);
      this.wake('alarm');
    } else if (this.ready(thing)) {
      this.unlock(thing.id, thing.x, thing.z);
      this.squad.noise(this.p, 9);
    } else this.on('locked', thing.x, thing.z, thing);
  }

  unlock(id, x, z) {
    this.open.add(id);
    this.space.setSolid(id, false);
    this.on('door', x, z, id);
  }

  // ---- shooting

  fire() {
    if (!pistol.fire(this)) return;
    const eye = this.legs.eyes(this.p);
    const loose = (1 - this.p.aim) * 0.016;
    const yaw = this.p.yaw + (this.squad.rand() - 0.5) * 2 * loose, rise = Math.tan(this.p.pitch + (this.squad.rand() - 0.5) * loose);
    this.shots++;
    this.squad.noise(this.p, 60);
    let best = null, far = Infinity, head = false;
    for (const a of this.guards) {
      if (a.state === State.DOWN || a.state === State.ASLEEP) continue;
      const d = Math.hypot(a.x - eye.x, a.z - eye.z), off = Math.abs(angle(bearing(eye, a) - yaw));
      const y = eye.y + rise * d - this.space.floorAt(a.x, a.z), tall = a.low ? 1.35 : 1.9;
      if (off < 1.5 && d * Math.sin(off) < 1.1 && this.sees(a, eye)) a.mind.press(0.3); // that was close
      if (d >= far || off > Math.atan2(a.kind === 'brute' ? 0.42 : 0.34, d) || y < 0 || y > tall) continue;
      if (this.space.sweep(eye, { x: a.x, y: eye.y + rise * d, z: a.z })) continue;
      best = a;
      far = d;
      head = y > tall - 0.36;
    }
    if (best) this.wound(best, head ? 2 : 1, head);
    else this.on('miss', eye.x, eye.z, this.space.sweep(eye, { x: eye.x + Math.sin(yaw) * 30, y: eye.y + rise * 30, z: eye.z - Math.cos(yaw) * 30 }));
  }

  wound(a, amount, head) {
    a.hp -= amount;
    a.flash = 0.16;
    this.hits++;
    if (a.hp > 0) {
      a.mind.alert(this.p);
      a.mind.press(0.5);
      this.on('hit', a.x, a.z, a);
      return;
    }
    a.state = State.DOWN;
    a.since = 0;
    a.head = head;
    this.squad.remove(a.mind, 0.3); // the others saw that
    this.on('down', a.x, a.z, a);
  }

  /** A guard's attack lands, or doesn't. They aim before they shoot, so moving late gets you clear. */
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

  harm(damage, a) {
    if (this.over) return;
    this.hp = Math.max(0, this.hp - damage);
    this.hurt = 1;
    this.on('hurt', a.x, a.z, a);
    if (this.hp) return;
    this.phase = Phase.Lost;
    this.on('lost', this.p.x, this.p.z);
  }

  // ---- questions the screen, the sound and the tests ask

  sees(a, eye = this.legs.eyes(this.p)) {
    return this.space.sight(eye, { x: a.x, y: this.space.floorAt(a.x, a.z) + (a.low ? 1.08 : 1.42), z: a.z });
  }

  lampNear(at) {
    for (const l of LAMPS) if (Math.hypot(l.x - at.x, l.z - at.z) < 3.4) return true;
    return false;
  }

  /** 0 is quiet, 1 is everybody on you. The music follows it. */
  heat() {
    let most = 0, busy = 0;
    for (const { mind, state } of this.guards) {
      if (!mind || state === State.DOWN) continue;
      if (FIGHTING.has(mind.mood)) busy++;
      else if (mind.mood !== Mood.CALM) most = 0.25;
    }
    if (busy) most = busy > 1 ? 1 : 0.6;
    return this.alarm && most < 0.4 && !this.beaten('alarm') ? 0.4 : most;
  }

  goal() {
    if (this.key) return 'leave';
    if (this.open.has('vault-door')) return 'key';
    return this.beaten('guardroom') ? 'door' : 'find';
  }

  windup(a) { return a.state === State.WIND ? this.fists.windup(a) : 0; }

  /** Everything that has to match when a recording plays back. */
  digest() {
    const mm = (v) => Math.round(v * 1000);
    const { p } = this;
    return [this.phase, this.tick, this.tries, this.checkpoint, mm(p.x), mm(p.z), this.hp, this.ammo, this.shots, this.hits, this.key,
      this.guards.map((a) => [a.state, a.hp, mm(a.x), mm(a.z), a.mind?.mood ?? '']), this.bandages.map((b) => b.taken)];
  }
}

