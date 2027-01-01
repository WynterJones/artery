// The 3D engine, live. This is the first-person starter's keep and its guards, drawn by the same Engine3D,
// with the switches on the outside.
import { Engine3D, T } from '/play/first-person/src/artery-engine3d.js';
import { ArterySpace } from '/play/first-person/src/artery-space.js';
import { loadFigure } from '/play/first-person/src/artery-figure.js';
import { burstKit } from '/play/first-person/src/artery-burst.js';
import { LAMPS, roomAt } from '/play/first-person/game/keep.js';
import { World } from '/play/first-person/game/world.js';
import level from '/play/first-person/game/the-keep.js';
import { drag } from './frame.js';

const MODELS = '/play/first-person/assets/models';
const MOVES = {
  guard: { idle: 'Idle_Loop', walk: 'Walk_Loop', jog: 'Jog_Fwd_Loop', act: 'Pistol_Aim_Neutral' },
  knight: { idle: 'Sword_Idle', walk: 'Walk_Loop', jog: 'Jog_Fwd_Loop', act: 'Sword_Attack' },
};
const SPOT = { x: 0, z: -11.2 }, FLOOR = 0;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export async function start(canvas, { calm }) {
  // Everything that can fail to arrive comes first, so a second try starts clean
  const [world, ...files] = await Promise.all([World.load('/play/first-person/assets/tex'), loadFigure(T, `${MODELS}/guard.glb`), loadFigure(T, `${MODELS}/knight.glb`)]);
  const engine = new Engine3D(canvas, { lines: 400, background: 0x080a16, fog: 0.045, lamps: LAMPS.map((l) => ({ ...l })), roomAt: (x, z) => roomAt(x, z)?.id, calm, chase: { far: 2.9, side: 0.55, room: 0.2 } });
  const space = engine.space = new ArterySpace(level);
  engine.add(world.root, { casts: false });
  world.cast(engine);
  const rest = { open: new Set(), key: false, bandages: [] };
  rest.bandages = world.bandages.map(() => ({ taken: false }));

  const figures = Object.fromEntries(['guard', 'knight'].map((name, i) => {
    const figure = files[i].make({ own: true });
    engine.add(figure.root, { moving: true });
    return [name, figure];
  }));
  const bursts = burstKit(T, engine.scene, { space, keep: 2, ceiling: (x, z) => roomAt(x, z)?.ceiling ?? Infinity, drops: engine.small ? 140 : 300, stains: engine.small ? 90 : 160 });
  const cut = new Map(); // each character's pieces, fetched the first time they're needed

  let who = 'guard', camera = 'eyes', move = 'idle', torch = true, yaw = 0, pitch = -0.04, way = 0, slow = 1, apart = false, gone = 0;
  // You stand by the table and look at whoever is under the lamp
  const you = { x: 0, z: -14.35, eye: 1.62 };
  const lamps = engine.lamps.map((l) => l.power);
  const act = { guard: 0, knight: 0 };

  const stand = () => {
    for (const [name, f] of Object.entries(figures)) f.root.visible = name === who && !apart;
  };
  const play = () => {
    const f = figures[who], name = MOVES[who][move];
    f.release(0.1);
    if (move === 'act' && who === 'guard') { f.play(MOVES.guard.idle); f.play(name, { upper: true, fade: 0.2 }); }
    else f.play(name, { again: true, speed: move === 'act' ? 0.8 : 1 });
    act[who] = 0;
  };
  const whole = () => { if (apart) bursts.reset(); apart = false; gone = 0; for (const f of Object.values(figures)) f.root.visible = true; stand(); };

  const aim = new T.Vector3(), from = new T.Vector3();
  const look = () => {
    const f = figures[who].root;
    if (camera === 'eyes') engine.look(you.x, you.eye, you.z, Math.PI + yaw, pitch);
    else if (camera === 'chase') engine.chase(f.position.x, 1.5, f.position.z, way + yaw, pitch - 0.1);
    else engine.watch(-1.7 + yaw * 1.2, 2.2 - pitch, -13.7, f.position.x * 0.6, 0.95, f.position.z);
  };
  // Where a torch or a gun would be, in the hand of whoever you're watching
  const grip = { x: 0, y: 1.35, z: 0 };
  const hand = (out) => { const p = figures[who].root.position; grip.x = p.x + Math.sin(way) * out, grip.z = p.z - Math.cos(way) * out; return grip; };
  const actions = {
    camera(to) { camera = to; yaw = 0, pitch = -0.04; return { eyes: 'Through your eyes.', chase: 'Following from behind.', watch: 'A fixed camera in the corner.' }[to]; },
    torch(on) { torch = on; return on ? 'The torch is on.' : 'The torch is off.'; },
    lamps(on) {
      engine.lamps.forEach((l, i) => { l.power = on ? lamps[i] : 0; });
      for (const l of world.lanterns) l.glass.visible = l.glow.visible = on;
      return on ? 'The lamps are lit.' : 'The lamps are out.';
    },
    look(to) { engine.set.lines = to === 'sharp' ? 0 : 400; engine.resize(); return to === 'sharp' ? 'Drawn at your screen’s own resolution.' : 'Drawn 400 lines tall, then scaled up with hard edges.'; },
    who(to) { whole(); who = to; stand(); play(); return `The ${to}, ${figures[to].root.getObjectByProperty('isSkinnedMesh', true).skeleton.bones.length} bones.`; },
    move(to) { whole(); move = to; play(); return null; },
    slow(on) { slow = on ? 0.25 : 1; return on ? 'A quarter of full speed.' : 'Full speed.'; },
    shoot() {
      engine.fire(camera === 'eyes' ? null : hand(0.5));
      // Straight down the middle of the picture, until it meets a wall
      engine.camera.getWorldPosition(from);
      engine.camera.getWorldDirection(aim);
      const to = { x: from.x + aim.x * 20, y: from.y + aim.y * 20, z: from.z + aim.z * 20 }, side = { x: to.x, y: to.y, z: to.z, normal: { x: 0, y: 0, z: 0 } };
      const met = space.sweep(from, to, { into: side });
      if (met) engine.hit(met);
      return met ? 'The shot chipped the stone.' : 'Nothing there to hit.';
    },
    async burst() {
      if (apart) { whole(); play(); return 'Back in one piece.'; }
      const name = who, file = files[name === 'guard' ? 0 : 1];
      if (!cut.has(name)) cut.set(name, bursts.add(file, `${MODELS}/${name}-pieces.glb`).then(({ bodies, materials }) => {
        for (const m of materials) engine.shade(m);
        for (const b of bodies) engine.casts(b, { moving: true });
        bursts.warm(() => engine.warm(draw));
      }));
      await cut.get(name).catch((e) => { cut.delete(name); throw e; });
      if (who !== name || apart) return null;
      // The blast comes from your side, so the pieces fly at the far wall
      const r = figures[name].root.position, eye = engine.camera.getWorldPosition(from), far = Math.hypot(eye.x - r.x, eye.z - r.z) || 1;
      apart = bursts.blow(figures[name], { from: { x: r.x + (eye.x - r.x) / far * 0.4, y: 1, z: r.z + (eye.z - r.z) / far * 0.4 } });
      return 'Press it again to put them back together.';
    },
  };

  function draw() {
    look();
    engine.beam(torch);
    if (camera === 'eyes') engine.beamFrom(null);
    else {
      const { x, y, z } = hand(0.35);
      engine.beamFrom(x, y, z, x + Math.sin(way) * 6, 0.7, z - Math.cos(way) * 6);
    }
    engine.draw();
  }

  drag(canvas, (x, y) => {
    yaw = clamp(yaw - x * 2.4, -1.5, 1.5);
    pitch = clamp(pitch + y * 1.4, -0.6, 0.45);
  });
  for (const f of Object.values(figures)) f.root.position.set(SPOT.x, FLOOR, SPOT.z);
  engine.resize();
  stand();
  play();
  engine.warm(draw);
  engine.reset();

  return {
    engine, bursts, actions,
    get state() { return { who, camera, move, torch, apart, x: figures[who].root.position.x }; },
    resize: () => engine.resize(),
    calm: (on) => engine.calm(on),
    step(real) {
      const dt = real * slow, f = figures[who];
      // Walks up and down under the lamp, the way a patrol would
      const pace = move === 'walk' ? (who === 'guard' ? 0.87 : 1.08) : move === 'jog' ? 3.2 : 0;
      if (!apart) {
        if (pace) {
          const side = Math.sin(way) >= 0 ? 1 : -1, to = way ? side : 1, next = f.root.position.x + to * pace * dt;
          if (Math.abs(next) > 2.1) way = -Math.sign(next) * Math.PI / 2;
          else { f.root.position.x = next; way = to * Math.PI / 2; }
        } else { f.root.position.x += (0 - f.root.position.x) * Math.min(1, dt * 6); way = 0; }
        f.root.rotation.y = Math.PI - way;
        act[who] += dt;
        if (move === 'act' && who === 'knight' && act.knight > 1.9) play();
        f.step(dt);
      } else if ((gone += dt) > 9) { whole(); play(); }
      engine.step(dt);
      world.step(dt, engine.time, rest);
      bursts.step(dt);
      draw();
    },
  };
}
