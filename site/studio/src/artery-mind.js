// Enemies that notice, decide and work together. The game owns its actors, what their attacks do and
// how they look. A squad decides where each one goes, when it may attack and how it's feeling.
//
//   const squad = new ArterySquad(space, { seed: 7, turns: 2 });
//   const mind = squad.add(actor, { tactic: 'rush', nerve: 0.9 });
//   squad.step(dt, { x, y, z, yaw, aiming, low, lit });         // the player's eye, once a tick
//   if (mind.ready && squad.takeTurn(mind, windup + 0.2)) begin(actor);   // then mind.finish() as it fires
//   pose(actor, mind.mood, mind.look, mind.low);
//
// Metres, +Y up, yaw zero faces -Z like artery-fps.js. It never reads a clock or Math.random, so the
// same seed and the same input play the same fight.

import { ArteryPursuer, Pursuit } from './artery-space.js?v=451007a2f7';

export const Mood = Object.freeze({
  CALM: 'calm', // hasn't noticed anything
  CURIOUS: 'curious', // saw or heard something, going to look
  SEARCH: 'search', // knows you're here, lost sight of you
  FIGHT: 'fight',
  FLANK: 'flank', // coming round by a way you can't see
  RETREAT: 'retreat', // running for cover
  COVER: 'cover', // down behind it
  HESITATE: 'hesitate', // lost their nerve, standing still
});

export const Tactic = Object.freeze({
  HOLD: 'hold', // stands where it can see you, backs off when you close in
  RUSH: 'rush', // runs at you
  COVER: 'cover', // attacks, then hides before the next one
  FLANK: 'flank', // looks for another way round while someone else has your attention
});

const PROFILE = Object.freeze({
  tactic: Tactic.HOLD,
  radius: 0.27, speed: 1.6, run: 2.7,
  eye: 1.5, low: 1.15, // eye height standing and crouched
  view: 16, fov: 2.4, // metres, and the whole cone in radians
  notice: 0.3, // seconds to notice someone close, lit, standing and straight ahead
  hearing: 1,
  react: 0.45, // the longest they take to get going once the fight starts, a different time each run
  nerve: 0.6, // how much fear it takes to break them, 0 to 1
  breaks: 'freeze', // or 'cover', for someone who runs and hides
  freeze: 1.7, hide: 1.5, steady: 4, // seconds frozen, hidden, and safe from breaking again
  range: Object.freeze([2, 12]), // how close and how far they like to fight
  memory: 12, // seconds they keep searching
  within: null, // (x, z) => bool, ground they won't leave
});

const LOOK_EVERY = 0.1;
const NEAR = 2; // metres where facing away doesn't help you
const SHOUT = 14;
const TURN_SPEED = 7;

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const bearing = (a, b) => Math.atan2(b.x - a.x, a.z - b.z);
const gap = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const clamp = (v) => Math.max(0, Math.min(1, v));

export class ArterySquad {
  // turns  how many may attack at once
  // gap    the shortest time between one attack starting and the next. It runs up to twice that, so
  //        nobody can learn the beat
  constructor(space, { seed = 1, turns = 2, gap: rest = 0.3 } = {}) {
    Object.assign(this, { space, turns, rest });
    this.minds = [];
    this.time = 0;
    this.last = null; // where anyone last saw or heard the player: { x, y, z, at }
    this._wait = 0;
    this._seed = seed >>> 0;
  }

  rand() {
    let t = (this._seed = (this._seed + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  add(actor, profile = {}) {
    const unknown = Object.keys(profile).find((k) => !(k in PROFILE));
    if (unknown) throw new Error(`A mind has no setting called ${unknown}`);
    const mind = new ArteryMind(this, actor, { ...PROFILE, ...profile });
    this.minds.push(mind);
    this.space.prepare(mind.is.radius);
    return mind;
  }

  // Surrendered, dead or gone. Friends who see it happen lose some nerve.
  remove(mind, dread = 0.2) {
    const i = this.minds.indexOf(mind);
    if (i < 0) return;
    this.minds.splice(i, 1);
    mind.turn = 0;
    mind.ready = false;
    for (const m of this.minds) if (dread && gap(m.actor, mind.actor) < 10 && m._line(mind.actor, 1)) m.press(dread);
  }

  // A sound that carries `reach` metres in the open. Walls shorten it.
  noise(at, reach) {
    for (const m of this.minds) {
      let d = gap(m.actor, at);
      if (d > reach * m.is.hearing) continue;
      if (!m._line(at, 1)) d *= 1.7;
      if (d > reach * m.is.hearing) continue;
      if (m.knows) {
        if (!this.last || this.time - this.last.at > LOOK_EVERY) this._mark(at);
      } else m._hear(at, 1 - d / (reach * m.is.hearing));
    }
  }

  _mark(at) {
    this.last ??= { x: 0, y: 0, z: 0, at: 0 };
    this.last.x = at.x;
    this.last.z = at.z;
    this.last.y = at.y ?? this.space.floorAt(at.x, at.z) + 1.5;
    this.last.at = this.time;
  }

  // Ask before starting an attack. No means wait and ask again. The turn ends at mind.finish(), or after
  // `seconds` if nobody calls it, so allow a little more than the wind-up.
  takeTurn(mind, seconds) {
    if (!mind.ready || mind.turn > 0 || this._wait > 0) return false;
    let busy = 0;
    for (const m of this.minds) if (m.turn > 0) busy++;
    // Someone the player can't see gives everyone else the first go, and never joins in on top
    if (busy >= this.turns || (mind.unseen && (busy || mind._keen < 0.6))) return false;
    mind.turn = seconds;
    this._wait = this.rest * (1 + this.rand());
    return true;
  }

  step(dt, target) {
    this.time += dt;
    this._wait -= dt;
    for (const m of this.minds) m._sense(dt, target);
    for (const m of this.minds) m._think(dt, target);
    this._spread(dt);
  }

  // Everyone within earshot learns it, a moment later
  _shout(from) {
    for (const m of this.minds) {
      if (m === from || m.knows || m._told < Infinity || gap(m.actor, from.actor) > SHOUT * m.is.hearing) continue;
      m._told = this.time + 0.2 + this.rand() * 0.4;
    }
  }

  // Two bodies never stand in each other. Whoever is attacking keeps their feet.
  _spread(dt) {
    const { minds } = this;
    for (let i = 0; i < minds.length; i++) for (let j = i + 1; j < minds.length; j++) {
      const a = minds[i], b = minds[j], want = a.is.radius + b.is.radius + 0.1;
      let dx = b.actor.x - a.actor.x, dz = b.actor.z - a.actor.z;
      const d = Math.hypot(dx, dz), still = (a.turn > 0) + (b.turn > 0);
      if (d >= want || still === 2) continue;
      if (d < 1e-4) { dx = Math.cos(i); dz = Math.sin(i); } else { dx /= d; dz /= d; }
      const push = Math.min(want - d, dt * 1.6) * (still ? 1 : 0.5);
      if (a.turn <= 0) this._push(a, -dx * push, -dz * push);
      if (b.turn <= 0) this._push(b, dx * push, dz * push);
    }
  }

  // Make room, but never by leaving the ground they keep to
  _push({ actor, is }, dx, dz) {
    const { x, z } = actor;
    this.space.move(actor, dx, dz, is.radius);
    if (is.within && is.within(x, z) && !is.within(actor.x, actor.z)) { actor.x = x; actor.z = z; }
  }

  _claimed(at, mind) {
    return this.minds.some((m) => m !== mind && ((m._spot && gap(m._spot, at) < 0.9) || gap(m.actor, at) < 0.8));
  }

  // What everyone is up to, for tests and overlays
  report() {
    return this.minds.map((m) => ({ mood: m.mood, aware: m.aware, fear: m.fear, sees: m.sees, turn: m.turn, x: m.actor.x, z: m.actor.z }));
  }
}

export class ArteryMind {
  constructor(squad, actor, profile) {
    Object.assign(this, { squad, actor, is: profile });
    this.mood = Mood.CALM;
    this.aware = 0; // 0 to 1, how close they are to noticing
    this.fear = 0; // 0 to 1, breaks them when it passes their nerve
    this.sees = false;
    this.knows = false; // the fight is on
    this.ready = false; // wants to attack now
    this.unseen = false; // outside the player's view
    this.turn = 0; // seconds left of the attack they're making
    this.look = actor.heading ?? 0; // the way they face
    this.low = false; // crouched
    this.running = false;
    this.goal = null;

    this._home = { x: actor.x, z: actor.z, look: this.look };
    this._beat = null; // posts they walk between
    this._leg = 0;
    this._leave = 0; // when to set off for the next post
    this._walk = new ArteryPursuer(squad.space, { radius: profile.radius, speed: profile.speed });
    this._glance = (squad.minds.length * 0.017) % LOOK_EVERY;
    this._eye = { x: 0, y: 0, z: 0 };
    this._mark = { x: 0, y: 0, z: 0 };
    this._clue = null; // where the noise or the glimpse was
    this._told = Infinity;
    this._timer = 0;
    this._keen = 0; // seconds spent wanting to attack
    this._steady = 0; // can't break again before this
    this._spot = null; // cover or a corner, claimed so nobody shares it
    this._peek = null;
    this._route = null;
    this._retry = 0;
    this._start = 0;
    this._attacked = false;
    this._stuck = false;
    this._back = false; // on the way home
    this._pause = 0;
    this._noCover = 0; // looked and found none, don't ask again before this
    this._away = { x: 0, z: 0 };
    this._ahead = { x: 0, z: 0 };
  }

  // A point in front of them when they face this way
  _toward(yaw) {
    this._ahead.x = this.actor.x + Math.sin(yaw) * 9;
    this._ahead.z = this.actor.z - Math.cos(yaw) * 9;
    return this._ahead;
  }

  get shaken() {
    return this.mood === Mood.HESITATE || this.mood === Mood.RETREAT;
  }

  // What they do when nothing's wrong: walk between these posts, round and round. `look` is the way they face
  // there and `wait` the seconds they stay. One post moves them for good, two with the same spot make them look about.
  patrol(posts) {
    if (!posts?.length) throw new RangeError('patrol() needs at least one post');
    this._beat = posts.map(({ x, z, look, wait = 2 }) => ({ x, z, look, wait }));
    this._leg = 0;
    this._leave = 0;
    this._home = this._beat[0];
  }

  // The attack has gone off, so the turn is over. Until this, or until the turn runs out, they stay put.
  finish() {
    if (this.turn <= 0) return;
    this.turn = 0;
    this._attacked = true;
  }

  // Near misses, wounds, a flash in the face
  press(amount) {
    this.fear = clamp(this.fear + amount);
  }

  // Told to give up. True when they do. Someone with more nerve than that only falters, and the next
  // order in that moment settles it.
  order() {
    this.alert(); // they noticed that
    this.press(0.55);
    if (this.mood === Mood.HESITATE || this.fear >= this.is.nerve) return true;
    this._freeze(this.is.freeze);
    return false;
  }

  // The fight starts for this one now. Pass where the trouble is, or they'll have to go and look.
  alert(at = null) {
    if (at) this.squad._mark(at);
    if (this.knows) return;
    this.knows = true;
    this.aware = 1;
    this._told = Infinity;
    this._clue = null;
    this._retry = 0;
    this._start = this.squad.time + this.is.react * this.squad.rand();
    this._to(Mood.FIGHT);
    this.squad._shout(this);
  }

  // Sight between their eyes and a point, with floors taken from the level
  _line(at, height) {
    const { space } = this.squad, { actor } = this;
    this._eye.x = actor.x;
    this._eye.z = actor.z;
    this._eye.y = space.floorAt(actor.x, actor.z) + (this.low ? this.is.low : this.is.eye);
    this._mark.x = at.x;
    this._mark.z = at.z;
    this._mark.y = at.y ?? space.floorAt(at.x, at.z) + height;
    return space.sight(this._eye, this._mark);
  }

  _hear(at, loudness) {
    this.aware = Math.max(this.aware, Math.min(0.9, 0.4 + loudness * 0.5));
    this._clue = { x: at.x, z: at.z };
    if (this.mood === Mood.CALM) this._to(Mood.CURIOUS, 0.5);
  }

  _sense(dt, target) {
    const { squad, is, actor } = this;
    if (this.turn > 0) {
      this.turn = Math.max(0, this.turn - dt);
      if (!this.turn) this._attacked = true;
    }
    if (squad.time >= this._told) this.alert();
    if (!target) {
      this.sees = false;
      return;
    }
    const d = gap(actor, target), off = Math.abs(wrap(bearing(actor, target) - this.look));
    const facing = Math.abs(wrap(bearing(target, actor) - (target.yaw ?? 0)));
    this.unseen = target.yaw !== undefined && facing > 1;
    this._glance -= dt;
    if (this._glance <= 0) {
      this._glance += LOOK_EVERY;
      this.sees = d < is.view && (this.knows || d < NEAR || off < is.fov / 2) && this._line(target, is.eye);
    }
    if (this.sees && !this.knows) {
      const near = 1 - 0.75 * clamp((d - NEAR) / is.view), front = d < NEAR ? 1 : 1 - 0.6 * clamp(off / (is.fov / 2));
      this.aware = Math.min(1, this.aware + dt / Math.max(1e-3, is.notice) * near * front * (target.low ? 0.5 : 1) * (0.3 + 0.7 * clamp(target.lit ?? 1)));
      this._clue = { x: target.x, z: target.z };
      if (this.aware >= 1) this.alert();
    } else if (!this.knows) this.aware = Math.max(0, this.aware - dt * 0.12);
    if (this.sees && this.knows) squad._mark(target);

    // Looking down a barrel wears anyone out. Closer is worse.
    if (this.sees && target.aiming && facing < Math.atan2(0.45, d) + 0.03) this.press(dt * (0.45 + 0.5 * clamp(1 - d / 12)));
    else this.fear = Math.max(0, this.fear - dt * 0.16);
  }

  _to(mood, seconds = 0) {
    if (mood !== Mood.RETREAT && mood !== Mood.COVER && mood !== Mood.SEARCH) this._spot = null;
    this.mood = mood;
    this._timer = seconds;
    this._walk.reset();
  }

  _freeze(seconds) {
    this.turn = 0;
    this._attacked = false;
    this._to(Mood.HESITATE, seconds);
  }

  // Past their nerve, some freeze and some run
  _breakdown(target) {
    this._steady = this.squad.time + this.is.steady + this.is.freeze;
    if (this.is.breaks !== 'cover' || !target || !this._hide(target)) this._freeze(this.is.freeze);
  }

  _think(dt, target) {
    const { squad, is, actor } = this, { last } = squad;
    this._timer -= dt;
    this.goal = null;
    this.ready = false;
    this.running = false;
    const steady = squad.time < this._steady || this.shaken;
    if (this.knows && !steady && this.fear >= is.nerve + (this.turn > 0 ? 0.2 : 0)) this._breakdown(target);

    let face = this.sees && target ? target : this.knows ? last : this._clue;
    if (!this.knows) face = this._idle(face);
    else if (this.turn <= 0) face = this._fight(dt, target, face) ?? face;

    // Outside their own ground, the way back comes first
    if (is.within && this.turn <= 0 && !is.within(actor.x, actor.z) && is.within(this._home.x, this._home.z)) this.goal = this._home;

    if (this.goal) {
      const { x, z } = actor;
      const pace = this.running ? is.run : is.speed;
      if (this._walk.step(actor, this.goal, dt, pace) === Pursuit.BLOCKED) this._stuck = true;
      if (is.within && !is.within(actor.x, actor.z) && is.within(x, z)) {
        actor.x = x;
        actor.z = z;
        this._stuck = true;
        this._walk.reset(); // standing at the line isn't being stuck
      }
      const dx = actor.x - x, dz = actor.z - z;
      // Running for cover you look where you're going. In a fight you look at the threat.
      if (!this.sees || this.mood === Mood.RETREAT) face = Math.hypot(dx, dz) > 1e-4 ? this._toward(Math.atan2(dx, -dz)) : face;
    }
    const want = face ? bearing(actor, face) : this.look;
    if (!face || gap(actor, face) > 0.05) this.look = wrap(this.look + Math.max(-TURN_SPEED * dt, Math.min(TURN_SPEED * dt, wrap(want - this.look))));
    this._keen = this.ready ? this._keen + dt : 0;
    this.low = this.mood === Mood.COVER;
  }

  _idle(face) {
    const { actor, _home: home } = this;
    if (this.mood === Mood.CURIOUS) {
      if (this._timer < 0 && this._clue) this.goal = this._clue;
      const there = this._clue && gap(actor, this._clue) < 0.5;
      if ((there || this._stuck || this.aware < 0.05) && this._timer < -1.5) {
        this._stuck = false;
        this._clue = null;
        this._to(Mood.CALM);
      }
      return this._clue || face;
    }
    if (this.aware > 0.35 && this._clue) {
      this._to(Mood.CURIOUS, 0.5);
      return this._clue;
    }
    // Once nudged aside by a friend, stay there. Only walk back from further off.
    this._back = gap(actor, home) > (this._back ? 0.3 : 0.3 + this.is.radius);
    const beat = this._beat?.length > 1, { time } = this.squad;
    if (beat && this._stuck) this._leave = time; // no way through, so try the next one
    else if (this._back) this.goal = home, this._leave = 0;
    else if (beat && !this._leave) this._leave = time + home.wait;
    if (beat && this._leave && time >= this._leave) {
      this._leg = (this._leg + 1) % this._beat.length;
      this._home = this._beat[this._leg];
      this._leave = 0;
      this._stuck = false;
      this._back = true;
    }
    return this._back ? null : this._toward(home.look ?? this.look);
  }

  // One mood, one job. Returns something to face, or nothing to keep the usual.
  _fight(dt, target, face) {
    const { squad, is, actor } = this, { last } = squad;
    const lost = !last || squad.time - last.at > 1.2;
    const arrived = (at, reach = 0.25) => gap(actor, at) < reach || this._stuck;

    if (this.mood === Mood.HESITATE) {
      if (this._timer > 0) return face;
      this.fear = Math.min(this.fear, is.nerve * 0.5);
      this._steady = Math.max(this._steady, squad.time + is.steady);
      if (is.breaks === 'cover' && target && this._hide(target)) return face;
      this._to(Mood.FIGHT);
    }

    if (this.mood === Mood.RETREAT) {
      this.goal = this._spot;
      this.running = true;
      if (this.sees && target && gap(actor, target) < 1.4) this._freeze(is.freeze); // cornered
      else if (arrived(this._spot) || this._timer < 0) {
        this._stuck = false;
        const spot = this._spot;
        this._to(Mood.COVER, is.hide * (0.75 + squad.rand() * 0.5));
        this._spot = spot;
      }
      return null;
    }

    if (this.mood === Mood.COVER) {
      if (this.sees && this._timer > 0.3) this._timer = 0.3; // found out
      if (this._timer > 0) return face;
      const peek = this._peek;
      this._to(Mood.FIGHT, 2.5);
      this._peek = peek;
    }

    if (this.mood === Mood.FLANK) {
      while (this._route.length && arrived(this._route[0], 0.2)) {
        this._route.shift();
        this._stuck = false;
      }
      this.goal = this._route[0] || null;
      this.running = true;
      if (!this.goal || this._timer < 0) this._to(Mood.FIGHT, 0);
      return null;
    }

    if (this.mood === Mood.SEARCH) return this._search(lost);

    // Fighting
    this._retry -= dt;
    if (this._attacked) {
      this._attacked = false;
      if (is.tactic === Tactic.COVER && target && this._hide(target)) return null;
    }
    if (is.tactic === Tactic.FLANK && this._retry <= 0 && target) {
      this._retry = 3 + squad.rand() * 2;
      if (this._flank(target)) return null;
    }
    this.ready = this.sees && squad.time >= this._start;
    if (this.sees && target) {
      this._stuck = false;
      const d = gap(actor, target);
      if (is.tactic === Tactic.RUSH) {
        this.running = true;
        if (d > is.range[0]) this.goal = target;
      } else if (this._peek) this._peek = null;
      else if (d > is.range[1]) this.goal = target;
      else if (d < is.range[0]) {
        this._away.x = actor.x + (actor.x - target.x) / d;
        this._away.z = actor.z + (actor.z - target.z) / d;
        this.goal = this._away;
      }
      return face;
    }
    if (this._peek && this._timer > 0) {
      this.goal = this._peek;
      if (!arrived(this._peek, 0.12)) return face;
    }
    this._peek = null;
    if (!last) {
      this._to(Mood.SEARCH, is.memory);
      return null;
    }
    this.goal = last;
    this.running = is.tactic === Tactic.RUSH;
    if (lost && arrived(last, 0.6)) {
      this._stuck = false;
      this._to(Mood.SEARCH, is.memory);
    }
    return null;
  }

  // Look behind things near where they lost you, then give up and go home
  _search(lost) {
    const { squad, is, actor } = this;
    if (this.sees || !lost) {
      this._to(Mood.FIGHT);
      return null;
    }
    if (this._timer < 0) {
      this.knows = false;
      this.aware = 0;
      this._clue = null;
      this._to(Mood.CALM);
      return null;
    }
    if (this._spot && gap(actor, this._spot) > 0.3 && !this._stuck) {
      this.goal = this._spot;
      return null;
    }
    // Stop, look both ways, pick the next corner
    if (this._spot && !this._pause) this._pause = squad.time + 1;
    if (this._pause && squad.time < this._pause) {
      return this._toward(this.look + Math.sin((this._pause - squad.time) * 6) * 0.5);
    }
    this._pause = 0;
    this._stuck = false;
    const from = squad.last || actor, skip = 1.5 + squad.rand() * 2, way = squad.rand() * 2 * Math.PI, around = { radius: is.radius, reach: 8 };
    const fits = (at) => gap(at, actor) > 1.5 && (!is.within || is.within(at.x, at.z)) && !squad._claimed(at, this);
    const next = squad.space.explore(from, around, (at, length) => length > skip && fits(at) && !this._line({ x: at.x, z: at.z }, 1))
      // Nowhere to hide, so wander
      || squad.space.explore(from, around, (at, length) => length > skip && fits(at) && Math.abs(wrap(bearing(from, at) - way)) < 0.8);
    this._spot = next && { x: next.x, z: next.z };
    if (!next) this._pause = squad.time + 1;
    return null;
  }

  // The nearest place on foot where crouching puts something solid between them and the player, with
  // somewhere to lean out from a step away
  _hide(target) {
    const { squad, is, actor } = this, { space } = squad;
    if (squad.time < this._noCover) return false;
    let peek = null;
    const spot = space.explore(actor, { radius: is.radius, reach: 9, through: (at) => gap(at, target) > 1.6 }, (at) => {
      if (gap(at, target) < 2.2 || (is.within && !is.within(at.x, at.z)) || squad._claimed(at, this)) return false;
      const y = space.floorAt(at.x, at.z), away = bearing(target, at), sx = Math.cos(away) * is.radius, sz = Math.sin(away) * is.radius;
      for (const side of [0, 1, -1]) if (space.sight(target, { x: at.x + sx * side, y: y + is.low, z: at.z + sz * side })) return false;
      peek = this._lean(at, y, target);
      return peek !== null;
    });
    if (!spot) {
      this._noCover = squad.time + 1.5;
      return false;
    }
    this.turn = 0;
    this._attacked = false;
    this._to(Mood.RETREAT, spot.length / is.run + 1.5);
    this._spot = { x: spot.x, z: spot.z };
    this._peek = peek;
    return true;
  }

  _lean(at, y, target) {
    const { space } = this.squad, { radius, eye } = this.is;
    if (space.sight(target, { x: at.x, y: y + eye, z: at.z })) return { x: at.x, z: at.z };
    for (const reach of [0.55, 0.95, 1.35]) for (let i = 0; i < 8; i++) {
      const p = { x: at.x + Math.cos(i * Math.PI / 4) * reach, y: 0, z: at.z + Math.sin(i * Math.PI / 4) * reach };
      if (space.blocked(p.x, p.z, radius) || !space.clearWalk(at, p, radius)) continue;
      p.y = space.floorAt(p.x, p.z) + eye;
      if (space.sight(target, p)) return { x: p.x, z: p.z };
    }
    return null;
  }

  // A way round that stays out of sight until it comes out beside or behind the player
  _flank(target) {
    const { squad, is, actor } = this, { space } = squad;
    // Already there
    if (this.sees && this.unseen) return false;
    if (!squad.minds.some((m) => m !== this && m.sees) || squad.minds.some((m) => m.mood === Mood.FLANK)) return false;
    const shown = (at) => space.sight(target, { x: at.x, y: space.floorAt(at.x, at.z) + is.eye, z: at.z });
    const way = space.explore(actor, { radius: is.radius, reach: 18, through: (at, length) => length < 1.5 || gap(at, target) > is.range[1] || !shown(at) }, (at, length) => {
      const d = gap(at, target);
      return length > 2 && d > is.range[0] && d < is.range[1] && Math.abs(wrap(bearing(target, at) - (target.yaw ?? 0))) > 1.1
        && (!is.within || is.within(at.x, at.z)) && shown(at);
    });
    if (!way) return false;
    this._to(Mood.FLANK, way.length / is.run + 2);
    this._route = way.path;
    return true;
  }
}
