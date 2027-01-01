// The enemy minds, live and seen from above. The same ArterySquad that runs the guards in the first-person
// starter, in the same guardroom, drawn by the 2D engine. Each guard's light covers what it can see. You come in at the bottom and the way out is at the top.
import { Engine2D } from '/play/first-person/src/artery-engine2d.js';
import { ArteryPursuer, ArterySpace } from '/play/first-person/src/artery-space.js';
import { ArterySquad, Mood } from '/play/first-person/src/artery-mind.js';
import level from '/play/first-person/game/the-keep.js';

const S = 32, LEFT = -7.4, TOP = -22.4, RIGHT = 11.4, BOTTOM = -8; // pixels to a metre, and the part of the keep you see
const X = (x) => (x - LEFT) * S, Y = (z) => (z - TOP) * S;
const W = X(RIGHT), H = Y(BOTTOM), TALL = 350, WIND = 0.7, SIZE = 44;
const SIGHT = { view: 8, fov: 1.3, notice: 0.6 }, DOOR = { x: 0, z: -22.1 }, SOUTH = Math.PI, WEST = -Math.PI / 2;
const GUARDS = [
  { id: 'gunner', name: 'Gunner', x: 4.4, z: -20.4, heading: SOUTH, coat: '#7d9cc9', profile: { ...SIGHT, tactic: 'cover', nerve: 0.7, range: [3, 12] },
    beat: [{ x: 4.4, z: -20.4, look: SOUTH, wait: 3 }, { x: 4.4, z: -20.4, look: WEST, wait: 3 }] },
  { id: 'brute', name: 'Brute', x: -5.3, z: -11.4, heading: 0, coat: '#d9694c', profile: { ...SIGHT, tactic: 'rush', nerve: 0.95, range: [0.9, 3], run: 3 },
    beat: [{ x: -5.3, z: -18.9, look: SOUTH / 2, wait: 2 }, { x: -5.3, z: -11, look: SOUTH / 2, wait: 2.5 }] },
  { id: 'scout', name: 'Scout', x: 9.2, z: -14.6, heading: WEST, coat: '#86c06a', profile: { ...SIGHT, tactic: 'flank', nerve: 0.5, range: [2.5, 9], run: 3.1 },
    beat: [{ x: 1.9, z: -14, look: WEST, wait: 1.5 }, { x: 9.2, z: -14.6, look: SOUTH / 2, wait: 3 }] },
];
const WORDS = {
  [Mood.CALM]: 'At their post', [Mood.CURIOUS]: 'Going to look', [Mood.FIGHT]: 'Fighting', [Mood.FLANK]: 'Coming round the side', [Mood.RETREAT]: 'Running for cover',
  [Mood.COVER]: 'Behind cover', [Mood.HESITATE]: 'Losing their nerve', [Mood.SEARCH]: 'Searching for you',
};
const LIGHTS = { [Mood.CALM]: [1, 0.86, 0.6], [Mood.CURIOUS]: [1, 0.74, 0.3], [Mood.SEARCH]: [1, 0.74, 0.3], [Mood.HESITATE]: [0.6, 0.75, 1] };
const ANGRY = [1, 0.4, 0.28];

const paint = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w, c.height = h; draw(c.getContext('2d')); return c; };
const shape = (g, color, ...r) => { g.fillStyle = color; g.fillRect(...r); };
const round = (g, color, x, y, rx, ry = rx) => { g.fillStyle = color; g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, 7); g.fill(); };
/** Somebody from above, facing right: shoulders, two arms, what they hold and a hat. */
const person = (coat, hat, held) => paint(SIZE, SIZE, (g) => {
  const m = SIZE / 2;
  round(g, 'rgba(0,0,0,.75)', m - 1, m, 11, 16);
  round(g, coat, m - 1, m, 9, 14); round(g, 'rgba(0,0,0,.3)', m - 5, m, 4, 12);
  round(g, coat, m + 7, m - 8, 7, 4); round(g, coat, m + 7, m + 8, 7, 4);
  held(g, m);
  round(g, 'rgba(0,0,0,.6)', m, m, 8.5); round(g, '#f0c39a', m + 1.5, m, 7); round(g, hat, m - 1.5, m, 6.5, 7);
});
const gun = (g, m) => { shape(g, '#0c0d10', m + 8, m - 3, 14, 6); shape(g, '#c3c9d4', m + 9, m - 2, 12, 2); shape(g, '#8a6238', m + 6, m - 2, 4, 4); };
const mace = (g, m) => { shape(g, '#a87b4a', m + 6, m - 11, 12, 3); round(g, '#0c0d10', m + 18, m - 9.5, 5); round(g, '#d5dae3', m + 18, m - 9.5, 4); };
const lantern = (g, m) => { round(g, '#0c0d10', m + 13, m - 8, 5); round(g, '#ffe7a3', m + 13, m - 8, 4); };

/** The floor and everything standing on it, painted once. */
const room = (solids) => paint(W, H, (g) => {
  for (let y = 0; y < H; y += 16) for (let x = -(y / 16 % 2) * 16; x < W; x += 32) {
    const n = Math.sin(x * 12.9 + y * 78.2) * 43758.5, k = n - Math.floor(n), v = 92 + k * 20;
    shape(g, `rgb(${v + 6},${v},${v - 8})`, x, y, 32, 16);
    shape(g, 'rgba(0,0,0,.3)', x, y + 15, 32, 1); shape(g, 'rgba(0,0,0,.3)', x + 31, y, 1, 16);
  }
  for (const s of solids) {
    const x = X(s.minX), y = Y(s.minZ), w = (s.maxX - s.minX) * S, h = (s.maxZ - s.minZ) * S, wood = s.top < 2;
    shape(g, wood ? '#8a6238' : '#6d7284', x, y, w, h);
    shape(g, wood ? '#a87b4a' : '#8b91a6', x, y, w, 3); shape(g, 'rgba(0,0,0,.35)', x, y + h - 3, w, 3);
    if (wood) for (let i = 8; i < h; i += 8) shape(g, 'rgba(0,0,0,.25)', x, y + i, w, 1);
  }
  const x = X(DOOR.x - 0.9), y = Y(-22.4), w = 1.8 * S; // the way out
  shape(g, '#2a1a0e', x, y, w, 15);
  for (let i = 0; i < 4; i++) shape(g, '#c88a48', x + 2 + i * (w - 4) / 4, y + 1, (w - 4) / 4 - 2, 12);
  shape(g, '#ffd98a', x + w / 2 + 5, y + 6, 4, 4);
});

export async function start(canvas, { calm, tell }) {
  const engine = new Engine2D(canvas, { calm, lead: null, height: TALL, light: { bloom: 0.3, vignette: 0.22 } });
  const space = new ArterySpace(level);
  space.setSolid('barracks', false); // the door to the side room stands open
  const solids = space.solids.filter((s) => s.on && s.maxX > LEFT && s.minX < RIGHT && s.maxZ > TOP && s.minZ < BOTTOM && s.top > s.floor + 0.2);
  engine.addImage('room', room(solids));
  engine.addImage('you', person('#ffd257', '#7a4a1e', lantern));
  for (const g of GUARDS) engine.addImage(g.id, person(g.coat, '#2b2f38', g.id === 'brute' ? mace : gun));
  const walls = solids.filter((s) => s.top > 2).flatMap((s) => {
    const [a, b, c, d] = [X(s.minX), Y(s.minZ), X(s.maxX), Y(s.maxZ)];
    return [a, b, c, b, c, b, c, d, c, d, a, d, a, d, a, b];
  });
  const chips = Object.fromEntries(GUARDS.map((g) => [g.id, canvas.closest('[data-demo]').querySelector(`[data-guard="${g.id}"]`)]));

  let you, guards, squad, goal, walk, seed = 7, low = false, lit = true, out = false, seen = false, hits = 0, hurt = 0, rush = false, time = 0, lamp, step = 0;
  const keys = new Set();

  const again = () => {
    you = { x: 0, z: -8.9, yaw: 0, pace: 0 };
    goal = null, out = seen = false, hits = 0, hurt = 0;
    walk = new ArteryPursuer(space, { radius: 0.27, speed: 2.4 });
    squad = new ArterySquad(space, { seed: seed++, turns: 2 });
    engine.enter({ w: W, h: H, walls, ambient: [0.34, 0.37, 0.52], haze: 0.05 }, { x: X(you.x), y: Y(you.z) });
    lamp = engine.lamp({ radius: 150, color: [1, 0.82, 0.52], power: 1, z: 30 });
    engine.lamp({ x: X(DOOR.x), y: Y(-21.5), radius: 110, color: [0.7, 1, 0.5], power: 0.9, z: 30 });
    guards = GUARDS.map((g) => {
      const actor = { x: g.x, z: g.z, heading: g.heading };
      const mind = squad.add(actor, g.profile);
      mind.patrol(g.beat);
      return { ...g, actor, mind, wind: 0, out: false, light: engine.lamp({ radius: SIGHT.view * S * 1.1, color: [...LIGHTS[Mood.CALM]], power: 1.3, spread: SIGHT.fov / 2, z: 26 }) };
    });
    paintChips();
  };

  const say = (g) => (g.out ? 'Gave up' : g.wind > 0 ? 'Attacking' : WORDS[g.mind.mood]);
  const paintChips = () => {
    for (const g of guards) {
      const el = chips[g.id], text = say(g);
      if (el && el.textContent !== text) { el.textContent = text; el.dataset.mood = g.out ? 'out' : g.wind > 0 ? 'attack' : g.mind.mood; }
    }
  };
  const nearest = (test) => guards.filter((g) => !g.out && test(g)).sort((a, b) => Math.hypot(a.actor.x - you.x, a.actor.z - you.z) - Math.hypot(b.actor.x - you.x, b.actor.z - you.z))[0];

  const actions = {
    low(on) { low = on; return on ? 'Crouching. It takes them twice as long to notice you, and they can’t hear you.' : 'Standing.'; },
    lit(on) { lit = on; return on ? 'Your lantern is lit, and easy to spot.' : 'Your lantern is out. In the dark it takes them three times as long.'; },
    noise() {
      squad.noise(you, 9);
      engine.fx.emit('ring', X(you.x), Y(you.z), 1);
      return 'You clapped. Anyone within 9 meters heard it, less through a wall.';
    },
    order() {
      if (out) return 'You’re already through the door.';
      const g = nearest((o) => Math.hypot(o.actor.x - you.x, o.actor.z - you.z) < 9 && space.sight({ x: o.actor.x, y: 1.5, z: o.actor.z }, { x: you.x, y: 1.5, z: you.z }));
      if (!g) return 'Nobody’s close enough to listen.';
      g.wind = 0; // either way, that swing isn't coming
      if (!g.mind.order()) return `The ${g.name.toLowerCase()} wavers. Tell them again.`;
      g.out = true;
      squad.remove(g.mind);
      return `The ${g.name.toLowerCase()} gives up.`;
    },
    again() { again(); return 'Back to the way in. The door’s at the top.'; },
  };

  const spot = (e) => {
    const r = canvas.getBoundingClientRect(), { stage } = engine;
    return { x: LEFT + (stage.camera.x + ((e.clientX - r.left) / r.width) * stage.viewW) / S, z: TOP + (stage.camera.y + ((e.clientY - r.top) / r.height) * stage.viewH) / S };
  };
  let down = false;
  canvas.addEventListener('pointerdown', () => { down = true; });
  canvas.addEventListener('click', (e) => { goal = spot(e); walk.reset(); });
  canvas.addEventListener('pointermove', (e) => { if (down && e.pointerType === 'mouse') goal = spot(e); });
  for (const end of ['pointerup', 'pointercancel', 'pointerleave']) canvas.addEventListener(end, () => { down = false; });
  const KEYS = { ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down', ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ShiftLeft: 'run', ShiftRight: 'run' };
  canvas.addEventListener('keydown', (e) => { const k = KEYS[e.code]; if (k && !e.metaKey && !e.ctrlKey && !e.altKey) { e.preventDefault(); keys.add(k); goal = null; } });
  canvas.addEventListener('keyup', (e) => keys.delete(KEYS[e.code]));
  canvas.addEventListener('blur', () => keys.clear());

  const inside = (p) => { p.x = Math.min(10.7, Math.max(-6.7, p.x)); p.z = Math.min(-8.7, Math.max(-21.6, p.z)); };
  const rules = (dt) => {
    time += dt;
    if (out) return squad.step(dt, null);
    const was = { x: you.x, z: you.z }, fast = low ? 1.2 : keys.has('run') ? 4.8 : 2.4;
    const dx = keys.has('right') - keys.has('left'), dz = keys.has('down') - keys.has('up');
    if (dx || dz) { const n = Math.hypot(dx, dz); space.move(you, dx / n * fast * dt, dz / n * fast * dt); }
    else if (goal) { inside(goal); walk.step(you, goal, dt, fast); if (Math.hypot(goal.x - you.x, goal.z - you.z) < 0.15) goal = null; }
    inside(you);
    const mx = you.x - was.x, mz = you.z - was.z;
    you.pace = Math.hypot(mx, mz) / dt;
    const foe = nearest((g) => g.mind.sees);
    if (foe) you.yaw = Math.atan2(foe.actor.x - you.x, you.z - foe.actor.z);
    else if (you.pace > 0.3) you.yaw = Math.atan2(mx, -mz);
    if ((step += dt) > 0.4 && you.pace > 1.5 && !low) { step = 0; squad.noise(you, you.pace > 4 ? 10 : 3); }
    squad.step(dt, { x: you.x, y: low ? 0.95 : 1.62, z: you.z, yaw: you.yaw, aiming: false, low, lit: lit ? 1 : 0.05 });
    seen ||= guards.some((g) => g.mind.knows);
    if (you.z < -21.2 && Math.abs(you.x) < 1) {
      out = true;
      tell(hits ? `You’re through the door, with ${hits} ${hits === 1 ? 'hit' : 'hits'}.` : seen ? 'You’re through the door. They saw you, but never touched you.' : 'You’re through the door and nobody saw a thing.');
    }
    for (const g of guards) {
      if (g.out) continue;
      if (g.wind > 0) {
        if ((g.wind -= dt) <= 0) attack(g);
      } else if (g.mind.ready && squad.takeTurn(g.mind, WIND + 0.2)) g.wind = WIND;
    }
  };
  const attack = (g) => {
    g.mind.finish();
    const a = { x: g.actor.x, y: 1.4, z: g.actor.z }, near = Math.hypot(a.x - you.x, a.z - you.z), open = space.sight(a, { x: you.x, y: low ? 0.95 : 1.4, z: you.z });
    const mx = X(a.x) + Math.sin(g.mind.look) * 16, my = Y(a.z) - Math.cos(g.mind.look) * 16;
    if (g.id !== 'brute') engine.light.burst(mx, my, { radius: 150, color: [1, 0.72, 0.4], power: 1.5, seconds: 0.12, shadows: true });
    if (!open || (g.id === 'brute' && near > 1.6)) return;
    hits++, hurt = 1;
    engine.hit(50, 2, 0.25);
    engine.fx.emit('spark', X(you.x), Y(you.z), 8, { tint: [1, 0.3, 0.2] });
    tell(hits === 1 ? 'That’s one hit. They never swing all at once, only two get a turn.' : `${hits} hits. Hide, put the lantern out, or tell one to give up.`);
  };

  const body = (key, a, yaw, more) => {
    const o = engine.cell(X(a.x) - SIZE / 2, Y(a.z) - SIZE / 2, SIZE, SIZE);
    o.oy = 0.5, o.rot = yaw - Math.PI / 2;
    Object.assign(o, more);
    engine.draw(key, o);
  };
  again();

  let owed = 0;
  return {
    engine, actions,
    get state() { return { you: { x: you.x, z: you.z }, hits, out, seen, low, lit, moods: guards.map(say) }; },
    go: (x, z) => { goal = { x, z }; walk.reset(); },
    calm: (on) => engine.calm(on),
    step(dt) {
      for (owed = Math.min(0.1, owed + dt); owed >= 1 / 60; owed -= 1 / 60) rules(1 / 60);
      const hero = { x: X(you.x), y: Y(you.z) };
      engine.tick(dt, hero);
      for (const g of guards) {
        const yaw = g.mind.look, l = g.light, color = g.wind > 0 ? ANGRY : LIGHTS[g.mind.mood] || ANGRY;
        l.on = !g.out;
        l.x = X(g.actor.x) + Math.sin(yaw) * 8, l.y = Y(g.actor.z) - Math.cos(yaw) * 8, l.angle = yaw - Math.PI / 2;
        for (let i = 0; i < 3; i++) l.color[i] += (color[i] - l.color[i]) * Math.min(1, dt * 7);
      }
      lamp.x = hero.x, lamp.y = hero.y, lamp.power = out ? 0 : lit ? 1 : 0.16, lamp.radius = lit ? 150 : 80;
      hurt = Math.max(0, hurt - dt * 2.5);
      engine.step(dt, hero);
      paintChips();
      if (!engine.begin()) return;
      engine.put('room', 0, 0, W, H);
      for (const g of guards) body(g.id, g.actor, g.mind.look, { glow: g.wind > 0 ? 0.25 + 0.5 * (1 - g.wind / WIND) : 0.25, alpha: g.out ? 0.55 : 1 });
      if (!out) body('you', you, you.yaw, { glow: 0.35, ...(hurt > 0 ? { flash: [1, 0.2, 0.15, hurt * 0.7] } : null) });
      engine.fx.draw(engine.stage);
      engine.end();
    },
  };
}
