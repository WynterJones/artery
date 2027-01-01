// Moving in 2D: a hero who runs, jumps, slides down walls, dashes and climbs, a walker for games
// seen from above, and a camera that looks where you're going.
//
//   const hero = new ArteryHero2D(tiles, { x: 40, y: 160, on: (what) => sounds[what]?.() });
//   hero.step(1 / 60, { moveX: 1, jump: true, jumpHeld: true });
import { Tile, body, slide } from './artery-tiles2d.js?v=433bc1dd36';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const toward = (v, want, by) => v + clamp(want - v, -by, by);
const NONE = Object.freeze([]);
const STILL = Object.freeze({});

export const Move = Object.freeze({ Ground: 'ground', Air: 'air', Wall: 'wall', Dash: 'dash', Climb: 'climb', Hurt: 'hurt' });

export class ArteryHero2D {
  /**
   * Sizes are world pixels and seconds. `jump` and `reach` are how high and how far, so you can
   * build a level by counting tiles. `can` switches moves off, like `{ dash: false }`, until the player earns them.
   */
  constructor(tiles, {
    x = 0, y = 0, half = 5, tall = 20, speed = 118, jump = 56, rise = 0.36, late = 0.09, early = 0.12,
    dashSpeed = 290, dashTime = 0.15, dashWait = 0.35, climb = 70, slideSpeed = 46, maxFall = 340,
    can = null, on = () => {},
  } = {}) {
    Object.assign(this, body({ x, y, half, tall }));
    Object.assign(this, { tiles, speed, late, early, dashSpeed, dashTime, dashWait, climb, slideSpeed, maxFall, on });
    this.can = { wall: true, dash: true, climb: true, ...can };
    // Work the push and pull back from the height and time you asked for
    this.gravity = (2 * jump) / (rise * rise);
    this.jumpSpeed = (2 * jump) / rise;
    this.vx = 0;
    this.vy = 0;
    this.facing = 1;
    this.state = Move.Air;
    this.t = 0; // seconds in this state, for picking a frame
    this.fell = 0; // how fast you were falling when you landed
    this.safe = 0; // seconds left that nothing can hurt you
    this.wall = 0; // -1 or 1, the side you're holding on to
    this._ground = 0;
    this._want = 0;
    this._side = 0;
    this._lock = 0;
    this._dash = 0;
    this._wait = 0;
    this._dashes = 1;
    this._drop = 0;
    this._stun = 0;
    this._stride = 0;
    this._cut = false;
  }

  get grounded() {
    return this.state === Move.Ground;
  }

  /** `input` is `{ moveX, moveY, jump, jumpHeld, dash }`. `jump` and `dash` are true for one step. */
  step(dt, input = STILL, solids = NONE) {
    const x = this._stun > 0 || Math.abs(input.moveX || 0) < 0.25 ? 0 : clamp(input.moveX, -1, 1);
    const up = this._stun > 0 ? 0 : input.moveY || 0;
    this.t += dt;
    this.safe = Math.max(0, this.safe - dt);
    this._stun = Math.max(0, this._stun - dt);
    this._want = input.jump ? this.early : Math.max(0, this._want - dt);
    this._ground = Math.max(0, this._ground - dt);
    this._side = Math.max(0, this._side - dt);
    this._lock = Math.max(0, this._lock - dt);
    this._wait = Math.max(0, this._wait - dt);
    this._drop = Math.max(0, this._drop - dt);

    // Ride whatever you're standing on
    const ride = this.ride;
    if (ride && ride.on !== false) {
      this.y += ride.dy || 0;
      if (ride.dx) slide(this, ride.dx, 0, this.tiles, solids);
    }

    if (input.dash && this.can.dash && this._wait <= 0 && this._dashes > 0 && this._stun <= 0) {
      this._dash = this.dashTime;
      this._wait = this.dashTime + this.dashWait;
      this._dashes--;
      if (x) this.facing = Math.sign(x);
      else if (this.state === Move.Wall) this.facing = -this.wall;
      this._to(Move.Dash);
      this.on('dash');
    }
    if (this.state === Move.Dash) return this._dashing(dt, solids);
    if (this._climbing(dt, x, up, solids)) return this;

    // Down and jump together lets go of a ledge
    if (this._want > 0 && up > 0.5 && this.state === Move.Ground && this._onLedge()) {
      this._want = 0;
      this._drop = 0.14;
      this._ground = 0;
      this.on('drop');
    }
    if (this._want > 0 && this._stun <= 0) this._tryJump();

    const grip = this.state === Move.Ground ? 11 : 6.5;
    if (this._lock <= 0) this.vx = toward(this.vx, x * this.speed, this.speed * grip * dt);
    if (x && this._lock <= 0) this.facing = Math.sign(x);

    // Hang at the top while the button is held, and come down faster than you went up
    if (this._cut && !input.jumpHeld && this.vy < -this.jumpSpeed * 0.35) this.vy = -this.jumpSpeed * 0.35;
    const pull = Math.abs(this.vy) < this.jumpSpeed * 0.16 && input.jumpHeld ? 0.55 : this.vy > 0 ? 1.4 : 1;
    this.vy = Math.min(this.maxFall, this.vy + this.gravity * pull * dt);
    if (this.vy > 0) this._cut = false;
    if (this.state === Move.Wall) this.vy = Math.min(this.vy, this.slideSpeed);

    const falling = this.vy, was = this.state;
    this._bump(dt);
    slide(this, this.vx * dt, this.vy * dt, this.tiles, solids, this._drop > 0);
    this._after(dt, x, falling, was);
    return this;
  }

  /** Knock the hero back. Returns false while they can't be hurt. */
  hurt(from, { push = 150, lift = 170, safe = 1.1 } = {}) {
    if (this.safe > 0) return false;
    this.vx = (Math.sign(from) || 1) * push;
    this.vy = -lift;
    this.safe = safe;
    this._stun = 0.24;
    this._lock = 0.24;
    this._dash = 0;
    this._cut = false;
    this.ride = null;
    this._to(Move.Hurt);
    this.on('hurt');
    return true;
  }

  /** Off something bouncy, or a foe's head. Gives the dash back. */
  bounce(power = 0.85) {
    this.vy = -this.jumpSpeed * power;
    this._cut = false;
    this._dashes = 1;
    this.ride = null;
    this._to(Move.Air);
  }

  place(x, y) {
    this.x = x;
    this.y = y;
    this.vx = this.vy = this._stun = this._lock = this._want = this._dash = this._wait = this.safe = 0;
    this._dashes = 1;
    this.ride = null;
    this._to(Move.Air);
  }

  /** Standing on a spike, or in one. */
  get spiked() {
    const t = this.tiles, low = this.y - 3;
    return t.at(this.x - this.half + 2, low) === Tile.Hurt || t.at(this.x + this.half - 2, low) === Tile.Hurt;
  }

  _to(state) {
    if (this.state === state) return;
    this.state = state;
    this.t = 0;
  }

  _onLedge() {
    if (this.ride) return Boolean(this.ride.ledge);
    return this.tiles.at(this.x - this.half + 1, this.y + 1) !== Tile.Solid && this.tiles.at(this.x + this.half - 1, this.y + 1) !== Tile.Solid;
  }

  _tryJump() {
    if (this._ground > 0) {
      this.vy = -this.jumpSpeed;
      this.on('jump');
    } else if (this.can.wall && this._side > 0) {
      this.vx = -this.wall * this.speed * 1.25;
      this.vy = -this.jumpSpeed * 0.92;
      this.facing = -this.wall;
      this._lock = 0.14;
      this.on('walljump');
    } else return;
    this._want = this._ground = this._side = 0;
    this._cut = true;
    this.ride = null;
    this._to(Move.Air);
  }

  _dashing(dt, solids) {
    this._dash -= dt;
    this.vx = this.facing * this.dashSpeed;
    this.vy = 0;
    slide(this, this.vx * dt, 0, this.tiles, solids);
    if (this._dash > 0 && !this.touch.left && !this.touch.right) return this;
    this.vx = this.facing * this.speed;
    this._to(Move.Air);
    return this;
  }

  _climbing(dt, x, up, solids) {
    const t = this.tiles, held = t.at(this.x, this.y - this.tall * 0.5) === Tile.Ladder || t.at(this.x, this.y - 2) === Tile.Ladder;
    const below = up > 0.5 && t.at(this.x, this.y + 2) === Tile.Ladder;
    if (this.state !== Move.Climb) {
      if (!this.can.climb || this._stun > 0 || !((held && Math.abs(up) > 0.5) || below) || (this.vy < 0 && this._cut)) return false;
      if (up > 0.5 && this.state === Move.Ground && !below) return false;
      this._to(Move.Climb);
    }
    if (this._want > 0) {
      this._want = 0;
      this.vy = up > 0.5 ? 0 : -this.jumpSpeed * 0.8;
      this._cut = true;
      this._to(Move.Air);
      this.on('jump');
      return false;
    }
    this.vx = 0;
    this.vy = up * this.climb;
    this.x = toward(this.x, (Math.floor(this.x / t.size) + 0.5) * t.size, 90 * dt);
    if (x) this.facing = Math.sign(x);
    slide(this, 0, this.vy * dt, t, solids, up > 0);
    this._pace(Math.abs(this.vy) * dt);
    if (this.touch.down && up >= 0) this._to(Move.Ground);
    else if (t.at(this.x, this.y - 0.01) !== Tile.Ladder && !below) this._to(Move.Air); // feet all the way over the top
    this._ground = this.late;
    this._dashes = 1;
    return true;
  }

  // Catching a corner by a few pixels slides you around it instead of stopping the jump
  _bump(dt) {
    if (this.vy >= 0) return;
    const t = this.tiles, s = t.size, row = Math.floor((this.y - this.tall + this.vy * dt) / s);
    const left = t.cell(Math.floor((this.x - this.half) / s), row) === Tile.Solid;
    const right = t.cell(Math.floor((this.x + this.half - 0.01) / s), row) === Tile.Solid;
    if (left === right) return;
    const past = left ? s - ((this.x - this.half) % s) : (this.x + this.half) % s;
    if (past <= 4) this.x += left ? past : -past;
  }

  _after(dt, x, falling, was) {
    const t = this.touch;
    if (t.up) this.vy = Math.max(0, this.vy);
    if (t.left || t.right) this.vx = 0;
    if (t.down && falling >= 0) {
      this.vy = 0;
      this._ground = this.late;
      this._dashes = 1;
      if (was !== Move.Ground) {
        this.fell = falling;
        this._stride = 0;
        if (falling > 60) this.on('land');
      }
      this._to(Move.Ground);
      if (Math.abs(this.vx) > 12) this._pace(Math.abs(this.vx) * dt);
      return;
    }
    const side = t.right ? 1 : t.left ? -1 : 0;
    const hold = this.can.wall && side && x && Math.sign(x) === side && this.vy > 0 && this._solidBeside(side);
    if (hold) {
      this.wall = side;
      this._side = this.late;
      this.facing = side;
      this._to(Move.Wall);
    } else if (this._stun <= 0) this._to(Move.Air);
  }

  _solidBeside(side) {
    const x = this.x + side * (this.half + 2);
    return this.tiles.at(x, this.y - this.tall * 0.8) === Tile.Solid && this.tiles.at(x, this.y - 4) === Tile.Solid;
  }

  _pace(by) {
    this._stride += by;
    if (this._stride < 24) return;
    this._stride -= 24;
    this.on(this.state === Move.Climb ? 'rung' : 'step');
  }
}

/** Someone walking in a game seen from above. The body is only their feet, so they can stand close under a wall. */
export class ArteryWalker4 {
  constructor(tiles, { x = 0, y = 0, half = 5, tall = 7, speed = 86, on = () => {} } = {}) {
    Object.assign(this, body({ x, y, half, tall }));
    Object.assign(this, { tiles, speed, on, vx: 0, vy: 0, facing: 'down', moving: false, t: 0, _stride: 0 });
  }

  step(dt, input = STILL, solids = NONE) {
    let x = input.moveX || 0, y = input.moveY || 0;
    const far = Math.hypot(x, y);
    if (far < 0.25) x = y = 0;
    else if (far > 1) {
      x /= far;
      y /= far;
    }
    this.vx = toward(this.vx, x * this.speed, this.speed * 12 * dt);
    this.vy = toward(this.vy, y * this.speed, this.speed * 12 * dt);
    // Keep looking the same way on a diagonal, or the sprite flickers between two
    if (x || y) {
      const wide = this.facing === 'left' || this.facing === 'right';
      if (Math.abs(x) > Math.abs(y) * (wide ? 0.8 : 1.25)) this.facing = x > 0 ? 'right' : 'left';
      else this.facing = y > 0 ? 'down' : 'up';
    }
    const fromX = this.x, fromY = this.y;
    slide(this, this.vx * dt, this.vy * dt, this.tiles, solids);
    const went = Math.hypot(this.x - fromX, this.y - fromY);
    this.moving = went > 0.05;
    this.t = this.moving ? this.t + dt : 0;
    this._stride = this.moving ? this._stride + went : 0;
    if (this._stride > 26) {
      this._stride -= 26;
      this.on('step');
    }
    return this;
  }
}

/** Sort by feet, back to front, in place. Quick when the list was nearly sorted last frame. */
export function byFeet(list) {
  for (let i = 1; i < list.length; i++) {
    const it = list[i];
    let j = i - 1;
    while (j >= 0 && list[j].y > it.y) {
      list[j + 1] = list[j];
      j--;
    }
    list[j + 1] = it;
  }
  return list;
}

/** Where the camera should look: ahead of the hero, and steady while they jump on the spot. A hero whose `facing` isn't -1 or 1 stays in the middle. */
export class ArteryCameraLead {
  constructor({ ahead = 40, drift = 1.8, band = 46, rise = 24 } = {}) {
    Object.assign(this, { ahead, drift, band, rise, x: 0, y: 0, _lead: 0, _floor: 0 });
  }

  snap(hero) {
    this._lead = (+hero.facing || 0) * this.ahead;
    this._floor = hero.y;
    this.x = hero.x + this._lead;
    this.y = hero.y - this.rise;
    return this;
  }

  /** Then `stage.follow(cam.x, cam.y, dt)`. */
  step(dt, hero) {
    const moving = Math.abs(hero.vx) > 30;
    if (moving) this._lead += ((+hero.facing || 0) * this.ahead - this._lead) * (1 - Math.exp(-this.drift * dt));
    if (hero.state === Move.Ground || hero.state === Move.Climb || hero.state === Move.Wall) this._floor = hero.y;
    // A long fall or a big climb takes the camera along before you land
    this._floor = clamp(this._floor, hero.y - this.band * 0.4, hero.y + this.band);
    this.x = hero.x + this._lead;
    this.y = this._floor - this.rise;
    return this;
  }
}
