// Plays the game by itself, for the tests. It uses the same buttons you do.
import { DOORS, KEY } from './keep.js';
import { angle, bearing, State, STEP } from './game.js';

const TURN = 5.5 * STEP; // how fast it can turn its head, per tick

export class Autoplay {
  /** Seconds to react, seconds between shots, and how far off its aim drifts. The defaults play like a decent person. */
  constructor({ react = 0.45, rest = 0.5, drift = 0.05 } = {}) {
    Object.assign(this, { react, rest, drift });
    this.ready = 0;
    this.path = [];
    this.wait = 0;
    this.mark = null;
    this.spotted = 0;
    this.side = 1;
    this.stuck = 0;
    this.held = { forward: 0, right: 0, sprint: false, crouch: false, aim: false, lean: 0 };
  }

  /** The guard to deal with first: the nearest one it can see. */
  target(g) {
    let best = null, near = 16;
    for (const a of g.guards) {
      if (a.state === State.DOWN || a.state === State.ASLEEP) continue;
      const d = Math.hypot(a.x - g.p.x, a.z - g.p.z) - (a.state === State.WIND ? 2 : 0);
      if (d < near && g.sees(a)) { best = a; near = d; }
    }
    return best;
  }

  /** Where to go when nobody's in sight. */
  errand(g) {
    if (g.hp < 60) {
      const b = g.bandages.filter((x) => !x.taken && g.space.findPath(g.p, x)).sort((a, c) => Math.hypot(a.x - g.p.x, a.z - g.p.z) - Math.hypot(c.x - g.p.x, c.z - g.p.z))[0];
      if (b && Math.hypot(b.x - g.p.x, b.z - g.p.z) < 14) return b;
    }
    const goal = g.goal();
    if (goal === 'find') return g.guards.find((a) => a.group === 'guardroom' && a.state !== State.DOWN);
    if (goal === 'door') return { ...DOORS[0], z: DOORS[0].z + 1, press: DOORS[0] };
    if (goal === 'key') return { x: KEY.x, z: KEY.z + 1.2, press: KEY };
    return g.open.has('gate') ? { x: 0, z: 4.5 } : { x: 0, z: 2, press: DOORS[1] };
  }
}

const toward = (from, to, most) => from + Math.max(-most, Math.min(most, angle(to - from)));

/** Decide one tick and press the buttons. `send` is run.send. */
export function drive(pilot, g, send) {
  const { p } = g, h = pilot.held;
  if (g.phase === 'lost') { send('retry'); pilot.path = []; return; }
  const foe = pilot.target(g);
  if (foe !== pilot.mark) { pilot.mark = foe; pilot.spotted = 0; }
  h.forward = h.right = h.lean = 0;
  h.sprint = h.crouch = h.aim = false;
  let yaw = p.yaw, pitch = 0;
  if (foe) {
    pilot.spotted += STEP;
    const eye = g.legs.eyes(p), d = Math.hypot(foe.x - eye.x, foe.z - eye.z);
    yaw = bearing(eye, foe);
    pitch = Math.atan2(g.space.floorAt(foe.x, foe.z) + (foe.low ? 0.95 : 1.2) - eye.y, d);
    h.aim = d > 3;
    // Step aside once they've picked their spot, and give the big ones some room
    if (g.windup(foe) > 0.3) h.right = pilot.side;
    else if (g.tick % 90 === 0) pilot.side = -pilot.side;
    if (d < 3.4) h.forward = -1;
    if (!g.ammo) send('reload');
    // Nobody holds a sight dead still
    yaw += Math.sin(g.time * 2.3) * pilot.drift;
    pitch += Math.sin(g.time * 3.1) * pilot.drift * 0.6;
    pilot.ready -= STEP;
    if (pilot.spotted > pilot.react && pilot.ready <= 0 && Math.abs(angle(yaw - p.yaw)) < 0.05 && !g.cooldown && !g.reload) {
      send('fire');
      pilot.ready = pilot.rest;
    }
  } else {
    if (g.ammo < 5 && !g.reload) send('reload');
    const to = pilot.errand(g);
    pilot.wait -= STEP;
    if (to && pilot.wait <= 0) {
      pilot.path = g.space.findPath(p, to) ?? [];
      pilot.wait = 0.35;
    }
    while (pilot.path.length > 1 && Math.hypot(pilot.path[0].x - p.x, pilot.path[0].z - p.z) < 0.25) pilot.path.shift();
    const next = pilot.path[0];
    if (to?.press && Math.hypot(to.press.x - p.x, to.press.z - p.z) < 1.5) {
      yaw = bearing(p, to.press);
      if (g.focus() && g.tick % 20 === 0) send('interact');
    }
    if (next && Math.hypot(next.x - p.x, next.z - p.z) > 0.12) {
      const way = bearing(p, next), off = angle(way - p.yaw);
      if (!to?.press || Math.hypot(to.press.x - p.x, to.press.z - p.z) >= 1.5) yaw = way;
      h.forward = Math.round(Math.cos(off) * 100) / 100;
      h.right = Math.round(Math.sin(off) * 100) / 100;
      h.sprint = Math.abs(off) < 0.4 && g.heat() < 0.3;
    }
  }
  const input = g.input;
  if (Object.keys(h).some((k) => h[k] !== input[k])) send('hold', h.forward, h.right, h.sprint, h.crouch, h.aim, h.lean);
  const ny = Math.fround(toward(p.yaw, yaw, TURN)), np = Math.fround(toward(p.pitch, pitch, TURN));
  if (Math.abs(ny - p.yaw) > 1e-4 || Math.abs(np - p.pitch) > 1e-4) send('look', ny, np);
}
