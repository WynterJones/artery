// Plays a side-scroller by itself, for the tests and the title screen. It uses the same buttons you do, so
// whatever it can finish, a person can. It goes right, jumps what's in the way, waits for lifts, climbs, and
// dashes through anyone about to swing.
//   const bot = platformBot()
//   bot(game, run.send)      once per tick, before game.step()
import { FoeMood } from './artery-foes2d.js?v=b5b7ea07f8';
import { Move } from './artery-move2d.js?v=b5b7ea07f8';
import { Tile } from './artery-tiles2d.js?v=b5b7ea07f8';

export class PlatformBot {
  constructor() {
    this.input = { moveX: 0, moveY: 0, jump: false, jumpHeld: false, dash: false };
    this._hold = 0;
    this._stuck = 0;
    this._x = 0;
  }

  /** What it would press right now. */
  look(game) {
    const { hero, room } = game, { tiles } = room, s = tiles.size, out = this.input;
    out.moveX = 1;
    out.moveY = 0;
    out.jump = out.dash = false;
    this._hold = Math.max(0, this._hold - 1);
    out.jumpHeld = this._hold > 0;
    const solid = (x, y) => tiles.at(x, y) === Tile.Solid, front = hero.x + hero.half;

    if (hero.ride) this._ride(game, out);
    else if (hero.state === Move.Climb || this._ladder(tiles, hero)) out.moveY = -1;
    else if (hero.grounded) {
      const lift = room.lifts.find((l) => l.x + l.w > front && Math.min(l.a.x, l.b.x) < hero.x + s * 7);
      const wall = solid(front + 12, hero.y - 6) || solid(front + 12, hero.y - 20);
      const gap = !tiles.floorUnder(front + 5, hero.y), spikes = tiles.at(front + 12, hero.y - 4) === Tile.Hurt;
      if (lift && this._near(lift, hero, s)) {
        // Wait for the lift to come level, then walk on
        const level = Math.abs(lift.y - hero.y) < 5 && lift.x - front < 12;
        if (gap || lift.x - front < 12) out.moveX = level ? 1 : 0;
      } else if (gap || spikes || (wall && !this._closed(room, front))) this._jump(out, 22);
    } else if (hero.state === Move.Wall && this._standing(tiles, hero, front)) this._jump(out, 20);
    else if (hero.vy > 30 && !this._landing(tiles, hero)) out.dash = true;

    this._guard(game, out);
    this._free(hero, out);
    return out;
  }

  _jump(out, ticks) {
    out.jump = out.jumpHeld = true;
    this._hold = ticks;
  }

  _near(lift, hero, s) {
    return Math.min(lift.a.x, lift.b.x) - hero.x < s * 2.5 && Math.max(lift.a.y, lift.b.y) >= hero.y - 6;
  }

  _ladder(tiles, hero) {
    return hero.grounded && tiles.at(hero.x + 4, hero.y - 4) === Tile.Ladder;
  }

  _closed(room, front) {
    return room.gate && room.gate.open < 1 && room.gate.x - front < 20;
  }

  // Stand still on a lift until there's floor to step onto
  _ride({ hero, room }, out) {
    const { tiles } = room, l = hero.ride, x = l.x + l.w + 8;
    const off = tiles.floorUnder(x, hero.y + 2) && tiles.at(x, hero.y - 6) !== Tile.Solid;
    out.moveX = off ? 1 : hero.x < l.x + l.w * 0.5 ? 0.5 : 0;
  }

  // Does this wall reach the ground? One that hangs from the ceiling is passed underneath
  _standing(tiles, hero, front) {
    for (let y = hero.y; y < tiles.h; y += 8) {
      if (tiles.floorUnder(hero.x, y)) return true;
      if (tiles.at(front + 4, y) !== Tile.Solid) return false;
    }
    return false;
  }

  // Is there floor under the next bit of this fall?
  _landing(tiles, hero) {
    for (let y = hero.y; y < hero.y + 90; y += 8) {
      if (tiles.floorUnder(hero.x, y) || tiles.floorUnder(hero.x + 20, y)) return tiles.at(hero.x + 14, y - 4) !== Tile.Hurt;
    }
    return false;
  }

  // Dash through a guard before the blade comes down
  _guard({ hero, room }, out) {
    for (const f of room.crowd.foes) {
      const far = f.x - hero.x;
      if (f.down || Math.abs(f.y - hero.y) > 24 || Math.abs(far) > 52) continue;
      if (f.mood === FoeMood.Hurt) {
        out.moveX = 0;
        continue;
      }
      out.moveX = Math.sign(far) || 1;
      if (hero.facing === Math.sign(far)) out.dash = true;
    }
  }

  // Nothing has moved for two seconds, so try a jump
  _free(hero, out) {
    this._stuck = Math.abs(hero.x - this._x) < 1 && out.moveX ? this._stuck + 1 : 0;
    this._x = hero.x;
    if (this._stuck < 120) return;
    this._stuck = 0;
    this._jump(out, 24);
  }
}

/** Returns `(game, send)`. It only sends what changed, the way a player's hands would. */
export function platformBot(pilot = new PlatformBot()) {
  return (game, send) => {
    const was = game.input, now = pilot.look(game);
    if (now.moveX !== was.moveX || now.moveY !== was.moveY || now.jumpHeld !== was.jumpHeld) send('hold', now.moveX, now.moveY, now.jumpHeld);
    if (now.jump) send('jump');
    if (now.dash) send('dash');
  };
}
