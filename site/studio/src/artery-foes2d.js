// Enemies for 2D platform games. They walk their beat, notice you, chase, warn before they strike,
// get knocked back, and lose track of you.
//
//   const crowd = new ArteryCrowd2D();
//   const foe = crowd.add(new ArteryFoe2D(tiles, { x: 200, y: 160, on: (what, foe) => cue(what) }));
//   crowd.step(1 / 60, hero, { solids });
//   if (foe.striking(hero)) hero.hurt(foe.facing);
import { Tile, body, overlaps, slide } from './artery-tiles2d.js?v=b5b7ea07f8';

const NONE = Object.freeze([]);
const toward = (v, want, by) => v + Math.max(-by, Math.min(by, want - v));

export const FoeMood = Object.freeze({
  Patrol: 'patrol', Notice: 'notice', Chase: 'chase', Windup: 'windup', Lunge: 'lunge',
  Recover: 'recover', Search: 'search', Hurt: 'hurt', Down: 'down',
});

export class ArteryFoe2D {
  /**
   * `windup` is how long the warning lasts, so it's how fair the fight feels. `sight` is how far
   * they see in good light. `turn` starts them walking left with -1.
   */
  constructor(tiles, {
    x = 0, y = 0, half = 6, tall = 20, walk = 26, run = 66, sight = 150, reach = 40, notice = 0.4, windup = 0.42,
    lunge = 210, strike = 0.2, recover = 0.7, memory = 1.6, look = 2.2, hp = 2, turn = 1, on = () => {},
  } = {}) {
    Object.assign(this, body({ x, y, half, tall }));
    Object.assign(this, { tiles, walk, run, sight, reach, notice, windup, lunge, strike, recover, memory, look, hp, on });
    this.vx = 0;
    this.vy = 0;
    this.facing = turn;
    this.mood = FoeMood.Patrol;
    this.t = 0; // seconds in this mood
    this.seen = 0; // 0 to 1, how sure they are. Good for a mark over their head
    this.known = { x: 0, y: 0 }; // where they last saw you
    this._lost = 0;
    this._pause = 0;
    this._hit = false;
  }

  get down() {
    return this.mood === FoeMood.Down;
  }

  /** `light` is how bright it is where the target stands, 0 to 1. `mayStrike` is their turn. */
  step(dt, target, { light = 1, mayStrike = true, solids = NONE } = {}) {
    this.t += dt;
    const ride = this.ride;
    if (ride && ride.on !== false) this._carry(ride, solids);
    const sees = !this.down && this.canSee(target, light, solids);
    if (sees) {
      this.known.x = target.x;
      this.known.y = target.y;
      this._lost = 0;
    } else this._lost += dt;
    const dx = this.known.x - this.x;
    let want = 0;
    switch (this.mood) {
      case FoeMood.Patrol:
        if (sees) {
          this._to(FoeMood.Notice);
          break;
        }
        this.seen = Math.max(0, this.seen - dt);
        if (this._pause > 0) {
          this._pause -= dt;
          if (this._pause <= 0) this.facing = -this.facing;
        } else if (this._blocked(this.facing)) this._pause = 0.7;
        else want = this.walk * this.facing;
        break;
      case FoeMood.Notice: {
        // Quick to spot you up close in the light, slow far off in the dark
        const near = 1 - Math.min(1, Math.abs(dx) / this.sight);
        this.seen += (dt / this.notice) * (sees ? 0.5 + near + light * 0.5 : -1);
        if (this.seen >= 1) this._to(FoeMood.Chase);
        else if (this.seen <= 0) this._to(FoeMood.Patrol);
        break;
      }
      case FoeMood.Chase:
        this.seen = 1;
        if (Math.abs(dx) > 3) this.facing = Math.sign(dx);
        if (this._lost > this.memory) this._to(FoeMood.Search);
        else if (sees && Math.abs(dx) < this.reach && Math.abs(target.y - this.y) < this.tall) {
          if (mayStrike) this._to(FoeMood.Windup);
          else if (Math.abs(dx) < this.reach * 0.7 && !this._blocked(-this.facing)) want = -this.facing * this.walk; // waiting for a turn, give room
        } else if (Math.abs(dx) > 4 && !this._blocked(this.facing)) want = this.run * this.facing;
        break;
      case FoeMood.Windup:
        if (this.t >= this.windup) {
          this._hit = false;
          this._to(FoeMood.Lunge);
        }
        break;
      case FoeMood.Lunge:
        if (this.t >= this.strike || this._edge(this.facing)) this._to(FoeMood.Recover);
        break;
      case FoeMood.Recover:
        if (this.t >= this.recover) this._to(this._lost > this.memory ? FoeMood.Search : FoeMood.Chase);
        break;
      case FoeMood.Search:
        // One look each way, then back to the beat
        if (sees) this._to(FoeMood.Chase);
        else if (this.t >= this.look) this._to(FoeMood.Patrol);
        else if (this.t % 0.75 < dt) this.facing = -this.facing;
        this.seen = Math.max(0, 1 - this.t / this.look);
        break;
      case FoeMood.Hurt:
        if (this.t >= 0.32 && this.touch.down) this._to(FoeMood.Chase);
        break;
      default:
    }
    if (this.mood === FoeMood.Lunge) this.vx = this.facing * this.lunge * (1 - (this.t / this.strike) * 0.6);
    else if (this.mood !== FoeMood.Hurt && this.mood !== FoeMood.Down) this.vx = toward(this.vx, want, 900 * dt);
    else this.vx = toward(this.vx, 0, 260 * dt);
    // Stop dead at a drop, however fast they were going. Only being hit sends them over
    if (this.vx && this.mood !== FoeMood.Hurt && !this.down && this._edge(Math.sign(this.vx))) this.vx = 0;
    this.vy = Math.min(340, this.vy + 860 * dt);
    slide(this, this.vx * dt, this.vy * dt, this.tiles, solids);
    if (this.touch.down || this.touch.up) this.vy = 0;
    return this;
  }

  /** In front of them, within sight, with nothing in the way. Right behind them they hear you. */
  canSee(target, light = 1, solids = NONE) {
    if (!target || target.hidden) return false;
    const dx = target.x - this.x, dy = target.y - target.tall / 2 - (this.y - this.tall * 0.8);
    const far = Math.hypot(dx, dy), awake = this.mood !== FoeMood.Patrol && this.mood !== FoeMood.Search;
    if (far > this.sight * (0.35 + 0.65 * light) * (awake ? 1.35 : 1)) return false;
    if (Math.sign(dx) !== this.facing && far > 26 && !awake) return false;
    if (Math.abs(dy) > Math.abs(dx) * 1.2 + 16) return false;
    return this.tiles.sees(this.x, this.y - this.tall * 0.8, target.x, target.y - target.tall / 2, solids);
  }

  /** Is this lunge landing right now? True once per lunge. */
  striking(target) {
    if (this.mood !== FoeMood.Lunge || this._hit || !overlaps(this, target, 2)) return false;
    this._hit = true;
    return true;
  }

  /** Returns true when that was the last hit they could take. */
  hurt(from, power = 1) {
    if (this.down) return false;
    this.hp -= power;
    this.vx = (Math.sign(from) || 1) * 130;
    this.vy = -110;
    this.known.x = this.x - Math.sign(from) * 30;
    this._lost = 0;
    this._to(this.hp > 0 ? FoeMood.Hurt : FoeMood.Down);
    return this.hp <= 0;
  }

  _to(mood) {
    if (this.mood === mood) return;
    this.mood = mood;
    this.t = 0;
    this.on(mood, this);
  }

  // Go where the platform under them went, and remember the wall they were touching
  _carry(ride, solids) {
    const { left, right } = this.touch;
    this.y += ride.dy || 0;
    if (ride.dx) slide(this, ride.dx, 0, this.tiles, solids);
    this.touch.left ||= left;
    this.touch.right ||= right;
  }

  _edge(way) {
    const t = this.tiles;
    if (!this.touch.down) return false;
    return this.ride ? this.x + way * (this.half + 2) < this.ride.x || this.x + way * (this.half + 2) > this.ride.x + this.ride.w
      : !t.floorUnder(this.x + way * (this.half + 2), this.y) || t.at(this.x + way * (this.half + 4), this.y - 3) === Tile.Hurt;
  }

  _blocked(way) {
    return (way > 0 ? this.touch.right : this.touch.left) || this._edge(way);
  }
}

/** Keeps a group fair: only `atOnce` of them wind up or strike at the same time, and one shout wakes the rest. */
export class ArteryCrowd2D {
  constructor({ atOnce = 1, shout = 90 } = {}) {
    Object.assign(this, { atOnce, shout, foes: [] });
    this._opts = { light: 1, mayStrike: true, solids: NONE };
  }

  add(foe) {
    this.foes.push(foe);
    return foe;
  }

  step(dt, target, { light = 1, solids = NONE } = {}) {
    const o = this._opts;
    o.light = light;
    o.solids = solids;
    let busy = 0;
    for (const f of this.foes) if (f.mood === FoeMood.Windup || f.mood === FoeMood.Lunge) busy++;
    for (const f of this.foes) {
      const was = f.mood;
      o.mayStrike = busy < this.atOnce;
      f.step(dt, target, o);
      if (f.mood === FoeMood.Windup && was !== FoeMood.Windup) busy++;
      if (f.mood === FoeMood.Chase && was === FoeMood.Notice) this._wake(f);
    }
  }

  /** The most sure any of them is, 0 to 1. Feed it to the music. */
  get tension() {
    let most = 0;
    for (const f of this.foes) if (!f.down) most = Math.max(most, f.mood === FoeMood.Patrol ? 0 : f.seen * (f.mood === FoeMood.Notice ? 0.4 : 0.8), f.mood === FoeMood.Windup || f.mood === FoeMood.Lunge ? 1 : 0);
    return most;
  }

  _wake(caller) {
    for (const f of this.foes) {
      if (f === caller || (f.mood !== FoeMood.Patrol && f.mood !== FoeMood.Search)) continue;
      if (Math.abs(f.x - caller.x) > this.shout || Math.abs(f.y - caller.y) > 40) continue;
      f.known.x = caller.known.x;
      f.known.y = caller.known.y;
      f._lost = 0;
      f._to(FoeMood.Chase);
    }
  }
}
