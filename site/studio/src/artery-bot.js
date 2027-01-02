// Plays a first-person game by itself, for the tests and the title screen. It uses the same buttons you do, so
// whatever it can finish, a person can. You only say where to go next:
//   const bot = shooterBot((game) => game.key ? { x: 0, z: 4 } : { x: KEY.x, z: KEY.z + 1.2, press: KEY })
//   bot(game, run.send)      once per tick, before game.step()
import { FoeState } from './artery-fps.js?v=b5b7ea07f8';
import { STEP, angle, bearing } from './artery-shooter.js?v=b5b7ea07f8';

const TURN = 5.5 * STEP; // how fast it can turn its head, per tick
const toward = (from, to, most) => from + Math.max(-most, Math.min(most, angle(to - from)));

/** The foe to deal with first: the nearest one you can see, and sooner if it's about to strike. */
export function nearestFoe(g, reach = 16) {
  let best = null, near = reach;
  for (const a of g.foes) {
    if (a.state === FoeState.DOWN || a.state === FoeState.ASLEEP) continue;
    const d = Math.hypot(a.x - g.p.x, a.z - g.p.z) - (a.state === FoeState.WIND ? 2 : 0);
    if (d < near && g.sees(a)) { best = a; near = d; }
  }
  return best;
}

/** The nearest thing to pick up that it can walk to, or null. */
function nearestPickup(g, reach = 14) {
  const far = (b) => Math.hypot(b.x - g.p.x, b.z - g.p.z);
  const b = g.pickups.filter((x) => !x.taken && g.space.findPath(g.p, x)).sort((a, c) => far(a) - far(c))[0];
  return b && far(b) < reach ? b : null;
}

/**
 * `errand(game)` is where to go when nobody's in sight: `{x, z}`, with `press` set to something to use when it
 * gets there. It goes for something to pick up first when it's hurt. `react` is how long it takes to notice
 * somebody, `rest` how long it waits between shots and `drift` how far its aim wanders. The defaults play like a
 * decent person.
 */
export function shooterBot(errand, { react = 0.45, rest = 0.5, drift = 0.05, hurt = 0.6 } = {}) {
  const h = { forward: 0, right: 0, sprint: false, crouch: false, aim: false, lean: 0 };
  let path = [], mark = null, ready = 0, wait = 0, spotted = 0, side = 1;
  return (g, send) => {
    const { p } = g;
    if (g.over) { if (!g.won) send('retry'); path = []; return; }
    const foe = nearestFoe(g);
    if (foe !== mark) { mark = foe; spotted = 0; }
    h.forward = h.right = h.lean = 0;
    h.sprint = h.crouch = h.aim = false;
    let yaw = p.yaw, pitch = 0;
    if (foe) {
      spotted += STEP;
      const eye = g.legs.eyes(p), d = Math.hypot(foe.x - eye.x, foe.z - eye.z);
      yaw = bearing(eye, foe);
      pitch = Math.atan2(g.space.floorAt(foe.x, foe.z) + (foe.low ? 0.95 : 1.2) - eye.y, d);
      h.aim = d > 3;
      // Step aside once they've picked their spot, and give the big ones some room
      if (g.windup(foe) > 0.3) h.right = side;
      else if (g.tick % 90 === 0) side = -side;
      if (d < 3.4) h.forward = -1;
      if (!g.ammo) send('reload');
      // Nobody holds a sight dead still
      yaw += Math.sin(g.time * 2.3) * drift;
      pitch += Math.sin(g.time * 3.1) * drift * 0.6;
      ready -= STEP;
      if (spotted > react && ready <= 0 && Math.abs(angle(yaw - p.yaw)) < 0.05 && !g.cooldown && !g.reload) {
        send('fire');
        ready = rest;
      }
    } else {
      if (g.ammo < 5 && !g.reload) send('reload');
      const to = (g.hp < g.place.health * hurt && nearestPickup(g)) || errand(g);
      const close = to?.press && Math.hypot(to.press.x - p.x, to.press.z - p.z) < 1.5;
      wait -= STEP;
      if (to && wait <= 0) {
        path = g.space.findPath(p, to) ?? [];
        wait = 0.35;
      }
      while (path.length > 1 && Math.hypot(path[0].x - p.x, path[0].z - p.z) < 0.25) path.shift();
      const next = path[0];
      if (close) {
        yaw = bearing(p, to.press);
        if (g.focus() && g.tick % 20 === 0) send('interact');
      }
      if (next && Math.hypot(next.x - p.x, next.z - p.z) > 0.12) {
        const way = bearing(p, next), off = angle(way - p.yaw);
        if (!close) yaw = way;
        h.forward = Math.round(Math.cos(off) * 100) / 100;
        h.right = Math.round(Math.sin(off) * 100) / 100;
        h.sprint = Math.abs(off) < 0.4 && g.heat() < 0.3;
      }
    }
    if (Object.keys(h).some((k) => h[k] !== g.input[k])) send('hold', h.forward, h.right, h.sprint, h.crouch, h.aim, h.lean);
    const ny = Math.fround(toward(p.yaw, yaw, TURN)), np = Math.fround(toward(p.pitch, pitch, TURN));
    if (Math.abs(ny - p.yaw) > 1e-4 || Math.abs(np - p.pitch) > 1e-4) send('look', ny, np);
  };
}
