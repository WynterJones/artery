// Blows a figure to pieces. The body comes apart where it was cut, the pieces fly, bounce off walls and
// come to rest, and blood goes where they went. For Three.js games that want it: nothing else in the SDK
// needs this file, so a game that leaves it out loads none of it.
//
//   const bursts = burstKit(T, scene, { space });             // or { floor: 0 } without a level
//   await bursts.add(guards, './models/guard-pieces.glb');     // guards is what loadFigure gave
//   ...when one dies: if (!bursts.blow(guard, { from: grenade })) guard.play('Death01');
//   ...each frame: bursts.step(dt);
//
// `artery-figure make -pieces` writes the pieces file beside the model. It borrows the model's pictures.
// Everything is made once, and the oldest burst makes room for a new one. It only draws: nothing here
// belongs in a save or a replay, and its chances are its own.

import { loadFigure } from './artery-figure.js?v=9a2c22ac11';

const TICK = 1 / 120, FALL = 9.8, GRIP = 0.6;
// Pieces of a body overlap while it stands, so their boxes start small and get to full size in this time
const GROWS = 0.35;
const CORNERS = [];
for (let i = 0; i < 8; i++) CORNERS.push([i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1]);

/** One stiff box that falls, tumbles and comes to rest. Every box weighs 1, because they only meet the level. */
class Chunk {
  constructor(T) {
    this.pos = new T.Vector3(), this.was = new T.Vector3(), this.vel = new T.Vector3(), this.spin = new T.Vector3();
    this.turn = new T.Quaternion(), this.half = new T.Vector3(), this.frame = new T.Matrix4();
    // Where it was when it came loose
    this.home = new T.Vector3(), this.undo = new T.Quaternion();
    this.lag = new Float64Array(3), this.push = new Float64Array(3);
    this.wounds = [], this.object = null, this.pose = new T.Matrix4();
    this.start();
  }

  start() {
    this.age = this.calm = this.ground = 0;
    this.awake = true, this.landed = false;
    this.home.copy(this.pos), this.was.copy(this.pos), this.undo.copy(this.turn).invert();
    const x = Math.max(0.05, this.half.x) ** 2, y = Math.max(0.05, this.half.y) ** 2, z = Math.max(0.05, this.half.z) ** 2;
    this.lag[0] = 3 / (y + z), this.lag[1] = 3 / (x + z), this.lag[2] = 3 / (x + y);
  }

  // Never quite full size, since a piece is rounder than its box and would seem to float
  get size() { return Math.min(0.92, 0.5 + this.age / GROWS / 2); }

  // How a push turns the box. Leaves it in `push`.
  twist(x, y, z) {
    const e = this.frame.elements, { lag, push } = this;
    const a = (e[0] * x + e[1] * y + e[2] * z) * lag[0], b = (e[4] * x + e[5] * y + e[6] * z) * lag[1], c = (e[8] * x + e[9] * y + e[10] * z) * lag[2];
    for (let i = 0; i < 3; i++) push[i] = e[i] * a + e[4 + i] * b + e[8 + i] * c;
  }

  /** Moves on by one tick. Returns how hard it hit the ground, or 0. */
  tick(dt) {
    const { pos, vel, spin, turn, half, push } = this;
    this.age += dt;
    vel.y -= FALL * dt;
    pos.addScaledVector(vel, dt);
    const a = spin.x * dt / 2, b = spin.y * dt / 2, c = spin.z * dt / 2, { x, y, z, w } = turn;
    turn.set(x + a * w + b * z - c * y, y + b * w + c * x - a * z, z + c * w + a * y - b * x, w - a * x - b * y - c * z).normalize();
    const size = this.size;
    if (pos.y - half.length() * size > this.ground) { this.calm = 0; return 0; }

    const e = this.frame.makeRotationFromQuaternion(turn).elements;
    let deep = 0, hard = 0;
    for (const at of CORNERS) {
      const hx = at[0] * half.x * size, hy = at[1] * half.y * size, hz = at[2] * half.z * size;
      const rx = e[0] * hx + e[4] * hy + e[8] * hz, ry = e[1] * hx + e[5] * hy + e[9] * hz, rz = e[2] * hx + e[6] * hy + e[10] * hz;
      const depth = this.ground - pos.y - ry;
      if (depth <= 0) continue;
      deep = Math.max(deep, depth);
      const down = vel.y + spin.z * rx - spin.x * rz;
      if (down >= 0) continue;
      hard = Math.max(hard, -down);
      this.twist(-rz, 0, rx);
      const lift = -(down < -1.2 ? 1.28 : 1) * down / (1 + push[2] * rx - push[0] * rz);
      vel.y += lift;
      spin.x += push[0] * lift, spin.y += push[1] * lift, spin.z += push[2] * lift;
      // The ground holds on to it, but never harder than it was pressed
      const sx = vel.x + spin.y * rz - spin.z * ry, sz = vel.z + spin.x * ry - spin.y * rx, slide = Math.hypot(sx, sz);
      if (slide < 1e-5) continue;
      const tx = sx / slide, tz = sz / slide;
      this.twist(ry * tz, rz * tx - rx * tz, -ry * tx);
      const hold = Math.min(slide / (1 + (push[1] * rz - push[2] * ry) * tx + (push[0] * ry - push[1] * rx) * tz), GRIP * lift);
      vel.x -= tx * hold, vel.z -= tz * hold;
      spin.x -= push[0] * hold, spin.y -= push[1] * hold, spin.z -= push[2] * hold;
    }
    if (!deep) { this.calm = 0; return 0; }
    pos.y += Math.max(0, deep - 0.002) * 0.25;
    spin.multiplyScalar(0.985);
    // A small piece may still rock a little faster than a big one, or it'd never be done
    this.calm = vel.lengthSq() < 0.03 && spin.lengthSq() < Math.max(0.5, 0.015 / half.lengthSq()) ? this.calm + dt : 0;
    if (this.calm > 0.3 || this.age > 8) this.awake = false;
    return hard;
  }
}

/**
 * Everything one scene needs for it.
 * `space` is the game's ArterySpace: pieces land on its floors and furniture and bounce off its walls.
 * `floor` and `ceiling` are heights, or `(x, z) => height`. A space already knows its floors.
 * `keep` is how many bodies can lie in pieces at once. `blood: false` leaves blood out and fills the cuts
 * with something plain and dark. `onLand(chunk, speed)` is the moment for a thud.
 */
export function burstKit(T, scene, { space = null, floor = 0, ceiling = Infinity, keep = 3, blood = 0x6b0907, drops = 300, stains = 160, lift = 0.014, seed = 1, onLand = null } = {}) {
  const under = (x, y, z) => (space ? space.topAt(x, z, y) : typeof floor === 'function' ? floor(x, z, y) : floor);
  let chance = seed;
  const rand = () => { chance = (Math.imul(chance, 1664525) + 1013904223) >>> 0; return chance / 4294967296; };
  const some = (a, b) => a + (b - a) * rand();
  // Whether something flying from one point to the next goes into a wall, or up into a beam
  const found = { normal: { x: 0, y: 0, z: 0 } }, fly = { into: found }, walled = (a, b) => !!space?.sweep(a, b, fly) && !(found.normal?.y > 0.5);
  // A game may throw its dead away without telling, so who's in pieces is only held loosely
  const root = new T.Group(), sets = new Map(), apart = new Set(), refs = new WeakMap();
  root.name = 'bursts';
  scene.add(root);
  const mess = blood === false ? null : spills(T, root, { blood, drops, stains, lift, under, walled, rand, some });
  let sparks = null, count = 0, left = 0, gone = false, told = false;
  const at = new T.Vector3(), way = new T.Vector3(), delta = new T.Matrix4(), turned = new T.Quaternion(), ball = { radius: 0, into: found };

  /**
   * Gets a kind of figure ready: `file` is what loadFigure gave, `url` its pieces.
   * For lamp shadows, `bodies` are the meshes that cast them and `materials` is everything they fall on.
   * Adding a figure again replaces its pieces, so the bodies you got before are no good any more.
   */
  async function add(file, url, options = {}) {
    const cut = await loadFigure(T, url, options);
    if (gone) { cut.dispose(); return { materials: [], bodies: [] }; }
    let set;
    try { set = assemble(T, file, cut, url, blood === false); } catch (e) { cut.dispose(); throw e; }
    if (sets.has(file.figure)) drop(file.figure);
    if (set.steel && !sparks) sparks = spills(T, root, { hot: true, drops: 90, stains: 0, under, walled, rand, some });
    set.slots = Array.from({ length: keep }, () => slotFor(T, set));
    for (const s of set.slots) for (const m of s.meshes) root.add(m);
    sets.set(file.figure, set);
    const bodies = set.slots.flatMap((s) => s.meshes);
    // The blood is one material for every kind of figure, so only the first one brings it along
    const shared = told ? [] : mess?.materials || [];
    told = true;
    return { bodies, materials: [...new Set(bodies.map((m) => m.material)), ...shared] };
  }

  const busy = () => [...sets.values()].flatMap((s) => s.slots).filter((s) => s.figure);

  function retire(slot) {
    slot.figure = null;
    for (const m of slot.meshes) m.visible = false;
    for (const c of slot.chunks) if (c.object) { c.object.removeFromParent(); c.object = null; }
    slot.chunks.length = slot.set.pieces.length;
  }

  /**
   * Blows a figure apart as it stands now, and hides it. Gives back false when its pieces aren't loaded, so a game can fall back on a move.
   * `from` is where the blast was, and everything flies away from it. Without it the body bursts from the inside.
   * `move` is how fast the figure was going, `{ x, z }` in metres a second.
   */
  function blow(figure, { from = null, power = 1, move = null } = {}) {
    const set = sets.get(figure.figure);
    if (!set) return false;
    if (refs.has(figure)) return true;
    for (const r of apart) if (!r.deref()) apart.delete(r);
    const lying = busy().sort((a, b) => a.born - b.born);
    if (lying.length >= keep) retire(lying[0]);
    const slot = set.slots.find((s) => !s.figure);
    slot.figure = figure, slot.born = ++count, slot.time = 0, slot.awake = true;
    loosen(T, slot, figure);
    for (const c of slot.chunks.slice(set.pieces.length)) root.add(c.object);

    const middle = new T.Vector3();
    for (const c of slot.chunks) middle.addScaledVector(c.pos, 1 / slot.chunks.length);
    const blast = from ? new T.Vector3(from.x, from.y ?? middle.y, from.z) : middle.clone().setY(middle.y - 0.25);
    for (const c of slot.chunks) {
      way.subVectors(c.pos, blast);
      const far = way.length();
      if (far < 0.05) way.set(some(-1, 1), some(0, 1), some(-1, 1));
      way.normalize();
      const light = Math.min(1.35, Math.max(0.75, (4 / c.kilos) ** 0.2)), speed = power * light * some(0.75, 1.25) * (1.5 + 2.6 / (0.6 + far));
      c.vel.copy(way).multiplyScalar(speed);
      c.vel.y = Math.max(c.vel.y * 0.7, 0) + power * light * some(1.1, 2.9);
      c.vel.x += move?.x || 0, c.vel.z += move?.z || 0;
      c.spin.set(some(-1, 1), some(-1, 1), some(-1, 1)).multiplyScalar(9 * power * light);
      c.ground = under(c.pos.x, c.pos.y, c.pos.z);
    }
    carry(slot);
    refs.set(figure, new WeakRef(figure)), apart.add(refs.get(figure));
    figure.root.visible = false;

    const wet = set.steel ? sparks : mess;
    if (wet) {
      for (const c of slot.chunks) for (const w of c.wounds) {
        wound(c, w);
        for (let n = Math.round(3 + w.wide * 60); n > 0; n--) wet.spray(at, way, c.vel, w.wide, power);
      }
    }
    if (mess && !set.steel && space) {
      // What flies at a wall stays on it
      for (let i = 0; i < 7; i++) {
        way.subVectors(middle, blast).setY(0);
        const wide = from && way.lengthSq() > 0.01 ? 0.9 : Math.PI, a = Math.atan2(way.z, way.x) + some(-wide, wide);
        at.set(middle.x + Math.cos(a) * 2.6, middle.y + some(-0.5, 0.7), middle.z + Math.sin(a) * 2.6);
        const hit = space.sweep(middle, at);
        if (hit?.normal && Math.abs(hit.normal.y) < 0.5) mess.hit(hit, some(0.1, 0.32) * Math.min(1.5, power), hit.t * 0.35);
      }
    }
    return true;
  }

  // Where a wound is now, and which way it looks
  function wound(c, w) {
    at.copy(w.at).applyMatrix4(delta.multiplyMatrices(c.frame, c.pose));
    way.copy(w.way).transformDirection(delta);
  }

  // Takes the skin along with the boxes
  function carry(slot) {
    for (const c of slot.chunks) {
      turned.multiplyQuaternions(c.turn, c.undo);
      c.frame.makeRotationFromQuaternion(turned);
      at.copy(c.home).applyQuaternion(turned);
      c.frame.setPosition(c.pos.x - at.x, c.pos.y - at.y, c.pos.z - at.z);
      if (c.object) c.object.matrix.multiplyMatrices(c.frame, c.pose), c.object.matrixWorldNeedsUpdate = true;
    }
    const { links } = slot.set;
    for (let i = 0; i < links.length; i++) slot.bones[i].matrixWorld.multiplyMatrices(slot.chunks[links[i].piece].frame, slot.poses[i]);
    // One ball round the lot, so a body behind you isn't drawn
    const { center } = slot.ball;
    let wide = 0;
    center.set(0, 0, 0);
    for (const c of slot.chunks) center.addScaledVector(c.pos, 1 / slot.chunks.length);
    for (const c of slot.chunks) wide = Math.max(wide, center.distanceTo(c.pos) + c.half.length());
    slot.ball.radius = wide * 1.1;
  }

  function walls(c) {
    if ((c.pos.x - c.was.x) ** 2 + (c.pos.z - c.was.z) ** 2 < 1e-6) return;
    ball.radius = Math.min(c.half.x, c.half.y, c.half.z) * c.size;
    // The floor is the corners' work, so this looks just above it
    const low = c.ground + ball.radius + 0.01;
    at.set(c.pos.x, Math.max(low, c.pos.y), c.pos.z);
    c.was.y = Math.max(low, c.was.y);
    const hit = space.sweep(c.was, at, ball);
    if (!hit || (hit.normal && Math.abs(hit.normal.y) > 0.5)) return;
    if (!hit.normal) { c.vel.x = c.vel.z = 0; c.pos.x = c.was.x, c.pos.z = c.was.z; return; }
    const n = hit.normal, into = c.vel.x * n.x + c.vel.z * n.z;
    c.pos.x = hit.x + n.x * 0.002, c.pos.z = hit.z + n.z * 0.002;
    if (into < 0) c.vel.x -= n.x * into * 1.35, c.vel.z -= n.z * into * 1.35, c.spin.multiplyScalar(0.8);
  }

  /** Moves everything on by `dt` seconds, a tenth at most. Costs next to nothing once it all lies still. */
  function step(dt) {
    dt = dt > 0 ? Math.min(0.1, dt) : 0;
    left = Math.min(0.1, left + dt);
    const ticks = Math.floor(left / TICK);
    left -= ticks * TICK;
    for (const set of sets.values()) for (const slot of set.slots) {
      if (!slot.figure || !slot.awake) continue;
      slot.time += dt, slot.awake = false;
      const wet = set.steel ? null : mess;
      for (const c of slot.chunks) {
        if (!c.awake) continue;
        slot.awake = true;
        c.was.copy(c.pos);
        let hard = 0;
        for (let i = 0; i < ticks && c.awake; i++) hard = Math.max(hard, c.tick(TICK));
        const top = (typeof ceiling === 'function' ? ceiling(c.pos.x, c.pos.z) : ceiling) - 0.1;
        if (c.pos.y > top && c.vel.y > 0) c.pos.y = Math.max(c.ground, top), c.vel.y *= -0.2;
        if (space) walls(c);
        c.ground = under(c.pos.x, c.pos.y, c.pos.z);
        if (hard > 1.5 && !c.landed) {
          c.landed = true;
          onLand?.(c, hard);
          if (c.wounds.length) wet?.stain(c.pos.x, c.ground, c.pos.z, null, some(0.1, 0.2) + c.wounds[0].wide, 0.1);
        }
        if (!c.awake && c.wounds.length && c.wounds[0].wide > 0.06) wet?.stain(c.pos.x, c.ground, c.pos.z, null, c.wounds[0].wide * some(2.4, 3.4), 3);
      }
      carry(slot);
      // Wounds run for a second, less and less
      const runs = wet && slot.time < 1 ? dt * 26 * (1 - slot.time) : 0;
      if (runs) for (const c of slot.chunks) for (const w of c.wounds) if (rand() < runs) { wound(c, w); wet.spray(at, way, c.vel, w.wide, 0.4); }
    }
    mess?.step(dt);
    sparks?.step(dt);
  }

  /** Puts one figure back together and shows it. */
  function mend(figure) {
    if (!apart.delete(refs.get(figure))) return;
    refs.delete(figure);
    for (const s of busy()) if (s.figure === figure) retire(s);
    figure.root.visible = true;
  }

  /** Puts every figure back together and cleans the place, for a restart. */
  function reset() {
    for (const r of [...apart]) { const f = r.deref(); if (f) mend(f); else apart.delete(r); }
    mess?.reset(), sparks?.reset();
    chance = seed, count = left = 0;
  }

  /** Call once after `add`, with the game's own way to draw a frame, so the first burst doesn't stutter. */
  function warm(draw) {
    const shown = [...sets.values()].map((s) => s.slots.find((x) => !x.figure)).filter(Boolean).flatMap((s) => s.meshes);
    // Nowhere near the camera yet, and it has to draw them all the same
    const culled = shown.map((m) => m.frustumCulled);
    for (const m of shown) m.visible = true, m.frustumCulled = false;
    mess?.show(true), sparks?.show(true);
    try { draw(); } finally {
      shown.forEach((m, i) => { m.visible = false, m.frustumCulled = culled[i]; });
      mess?.show(false), sparks?.show(false);
    }
  }

  function drop(kind) {
    const set = sets.get(kind);
    // Everyone it took apart, those whose pieces had to make room as well
    for (const r of [...apart]) { const f = r.deref(); if (f?.figure === kind) mend(f); }
    for (const s of set.slots) {
      for (const m of s.meshes) { m.removeFromParent(); if (!m.userData.shared) m.material.dispose(); }
      s.skeleton.dispose();
    }
    for (const g of set.groups) g.shape.dispose();
    set.cut.dispose();
    set.plain?.dispose();
    sets.delete(kind);
  }

  function dispose() {
    gone = true;
    for (const kind of [...sets.keys()]) drop(kind);
    mess?.dispose(), sparks?.dispose();
    root.removeFromParent();
  }

  return {
    root, add, blow, step, mend, reset, warm, dispose,
    /** How many bodies lie in pieces, and whether all of it has come to rest. */
    get busy() { return busy().length; },
    get still() { return busy().every((s) => !s.awake); },
    /** The level, for a game that makes a new one with each run. Set it before `reset`. */
    get space() { return space; },
    set space(next) { space = next; },
  };
}

// Sews the pieces into one mesh for each material, so a whole body in pieces is drawn in two or three goes.
// Each piece gets bones of its own, one for every joint that holds it.
function assemble(T, file, cut, url, plain) {
  const { extras, meshes, joints, bones, materials, inverse } = cut.figure, pieces = extras?.pieces;
  if (!pieces?.length) throw new Error(`${url} has no pieces in it. Write one with artery-figure make -pieces`);
  const names = joints.map((j) => bones[j].name), whole = file.figure, known = new Set(whole.bones.map((b) => b.name));
  const missing = names.find((n) => !known.has(n));
  if (missing) throw new Error(`${url} was cut from another figure: this one has no bone called ${missing}`);
  // Figures may share their bones' names, but no two stand exactly alike
  const theirs = whole.joints.map((j) => whole.bones[j].name);
  if (inverse && whole.inverse && names.some((n, i) => {
    const k = theirs.indexOf(n);
    for (let c = 0; k >= 0 && c < 16; c++) if (Math.abs(inverse[i * 16 + c] - whole.inverse[k * 16 + c]) > 0.002) return true;
    return false;
  })) throw new Error(`${url} was cut from another figure. Cut this one again with artery-figure make -pieces`);

  const owner = new Map(pieces.flatMap((p, i) => p.meshes.map((m) => [m, i])));
  const links = [], seen = new Map(), groups = new Map(), points = pieces.map(() => []);
  const link = (piece, joint) => {
    const key = piece * joints.length + joint;
    if (!seen.has(key)) seen.set(key, links.push({ piece, joint }) - 1);
    return seen.get(key);
  };
  for (const m of meshes) {
    const piece = owner.get(m.name), { position, normal, uv, color, skinIndex, skinWeight } = m.attributes;
    if (piece === undefined) continue;
    const n = position.array.length / 3, full = (a) => (a.normalized ? (a.array instanceof Uint8Array ? 255 : 65535) : 1);
    if (!groups.has(m.material)) groups.set(m.material, { position: [], normal: [], uv: [], color: [], skinIndex: [], skinWeight: [], index: [] });
    const g = groups.get(m.material), first = g.position.length / 3;
    for (let i = 0; i < n * 3; i++) g.position.push(position.array[i]), g.normal.push(normal.array[i]);
    for (let i = 0; i < n * 2; i++) g.uv.push(uv ? uv.array[i] / full(uv) : 0);
    for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) g.color.push(color ? color.array[i * color.size + c] / full(color) : 1);
    for (let i = 0; i < n * 4; i++) {
      const w = skinWeight.array[i] / full(skinWeight);
      g.skinWeight.push(w), g.skinIndex.push(w > 0 ? link(piece, skinIndex.array[i]) : 0);
    }
    for (const i of m.index || Array.from({ length: n }, (_, i) => i)) g.index.push(first + i);
    // A handful of its points is enough to find its box in any pose
    const every = Math.max(1, Math.floor(n / 40));
    for (let i = 0; i < n; i += every) {
      const held = [];
      for (let k = i * 4; k < i * 4 + 4; k++) { const w = skinWeight.array[k] / full(skinWeight); if (w > 0) held.push([link(piece, skinIndex.array[k]), w]); }
      points[piece].push({ at: new T.Vector3().fromArray(position.array, i * 3), held });
    }
  }
  pieces.forEach((p, i) => {
    const wrong = !points[i].length ? 'has nothing in it' : !names.includes(p.bone) ? `hangs on ${p.bone}, and there's no such bone` : p.axes?.length !== 3 || !p.axes.flat().every(Number.isFinite) ? 'has no axes' : '';
    if (wrong) throw new Error(`${url}: its piece ${p.name} ${wrong}`);
  });
  const dark = plain ? new T.MeshStandardMaterial({ color: 0x2a2320, roughness: 0.95, metalness: 0 }) : null;
  return {
    cut, links, points, names, plain: dark, steel: extras.inside === 'steel' && !plain,
    inverse: names.map((_, i) => (inverse ? new T.Matrix4().fromArray(inverse, i * 16) : new T.Matrix4())),
    groups: [...groups].map(([material, g]) => {
      const shape = new T.BufferGeometry();
      for (const [name, wide] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 3], ['skinWeight', 4]]) shape.setAttribute(name, new T.Float32BufferAttribute(g[name], wide));
      shape.setAttribute('skinIndex', new T.Uint16BufferAttribute(g.skinIndex, 4));
      shape.setIndex(g.index);
      // What isn't the inside wears the paint of the model itself
      const worn = file.figure.materials.findIndex((m) => m.name && m.name === materials[material]?.name);
      const paint = worn >= 0 ? file.materials[worn] : dark || cut.materials[material];
      if (worn < 0 && !dark) paint.vertexColors = true;
      return { shape, worn, paint, stained: !plain };
    }),
    pieces: pieces.map((p) => {
      const [x, y, z] = p.axes.map((a) => new T.Vector3(...a)), frame = new T.Matrix4();
      if (x.clone().cross(y).dot(z) < 0) z.negate();
      return { name: p.name, kilos: p.kilos || 1, bone: names.indexOf(p.bone), turn: new T.Quaternion().setFromRotationMatrix(frame.makeBasis(x, y, z)), wounds: (p.wounds || []).map((w) => ({ at: new T.Vector3(...w.at), way: new T.Vector3(...w.way), wide: w.wide })) };
    }),
  };
}

function slotFor(T, set) {
  const bones = set.links.map(() => new T.Bone());
  const skeleton = new T.Skeleton(bones, bones.map(() => new T.Matrix4()));
  const chunk = (p) => Object.assign(new Chunk(T), { name: p.name, kilos: p.kilos, wounds: p.wounds }), ball = new T.Sphere();
  return {
    set, ball, bones, skeleton, figure: null, born: 0, time: 0, awake: false,
    poses: set.links.map(() => new T.Matrix4()), chunks: set.pieces.map(chunk),
    meshes: set.groups.map((g) => {
      // Paint of its own, so a figure that was tinted keeps its colour in pieces
      const paint = g.worn >= 0 ? g.paint.clone() : g.paint;
      if (g.worn >= 0) paint.vertexColors = g.stained;
      const m = new T.SkinnedMesh(g.shape, paint);
      m.userData.shared = g.worn < 0;
      m.userData.worn = g.worn;
      m.visible = false;
      // Older versions of Three.js only look at the shape, which doesn't know where its bones went
      if (m.boundingSphere === undefined) m.frustumCulled = false;
      else m.boundingSphere = ball;
      m.bind(skeleton, new T.Matrix4());
      return m;
    }),
  };
}

// Takes over the pose a figure is in, and finds the box around each piece of it
function loosen(T, slot, figure) {
  const { set } = slot, p = new T.Vector3(), q = new T.Vector3(), lo = new T.Vector3(), hi = new T.Vector3(), back = new T.Quaternion(), none = new T.Vector3(), turn = new T.Quaternion();
  figure.root.updateWorldMatrix(true, true);
  const pose = set.names.map((n, i) => new T.Matrix4().multiplyMatrices(figure.bones[n].matrixWorld, set.inverse[i]));
  set.links.forEach((l, i) => slot.poses[i].copy(pose[l.joint]));
  set.pieces.forEach((piece, i) => {
    const c = slot.chunks[i];
    c.pose.copy(pose[piece.bone]).decompose(none, turn, q);
    c.turn.multiplyQuaternions(turn, piece.turn), back.copy(c.turn).invert();
    lo.setScalar(Infinity), hi.setScalar(-Infinity);
    for (const point of set.points[i]) {
      p.set(0, 0, 0);
      for (const [l, w] of point.held) p.addScaledVector(q.copy(point.at).applyMatrix4(slot.poses[l]), w);
      p.applyQuaternion(back), lo.min(p), hi.max(p);
    }
    c.half.subVectors(hi, lo).multiplyScalar(0.5).clampScalar(0.02, 2);
    c.pos.addVectors(hi, lo).multiplyScalar(0.5).applyQuaternion(c.turn);
    c.start();
  });
  // Whatever it was holding flies too
  for (const fist of Object.values(figure.fists)) for (const thing of fist.children) {
    if (thing.isBone || thing.isLight || !thing.visible) continue;
    const copy = thing.clone(), c = new Chunk(T), box = new T.Box3(), part = new T.Box3(), into = thing.matrixWorld.clone().invert(), lamps = [];
    // It casts no lamp shadows while it flies: only the game's own shadow kit could draw it for those
    copy.traverse((o) => { o.layers.set(0); if (o.isLight) lamps.push(o); });
    for (const l of lamps) l.removeFromParent();
    thing.traverse((o) => {
      if (!o.isMesh || !o.visible) return;
      if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
      box.union(part.copy(o.geometry.boundingBox).applyMatrix4(new T.Matrix4().multiplyMatrices(into, o.matrixWorld)));
    });
    if (box.isEmpty()) continue;
    thing.matrixWorld.decompose(none, c.turn, q);
    box.getCenter(c.pos).applyMatrix4(thing.matrixWorld);
    box.getSize(c.half).multiply(q).multiplyScalar(0.5).clampScalar(0.015, 2);
    c.pose.copy(thing.matrixWorld), copy.matrixAutoUpdate = false;
    slot.chunks.push(Object.assign(c, { name: thing.name || 'thing', kilos: 3, object: copy }));
    c.start();
  }
  for (const m of slot.meshes) {
    const { worn } = m.userData, now = figure.materials[worn];
    // A hat this figure wasn't wearing doesn't turn up now
    m.visible = !now || figure.meshes.some((f, i) => f.visible && figure.figure.meshes[i].material === worn);
    if (!now) continue;
    for (const key of ['color', 'emissive']) m.material[key].copy(now[key]);
    for (const key of ['emissiveIntensity', 'roughness', 'metalness', 'opacity']) m.material[key] = now[key];
    if (m.material.transparent !== now.transparent) m.material.transparent = now.transparent, m.material.needsUpdate = true;
  }
}

// Drops that fly and the stains they leave, or sparks that only fly. A fixed number of each, made once.
function spills(T, root, { blood = 0xffffff, hot = false, drops, stains, lift, under, walled, rand, some }) {
  const wet = hot ? new T.MeshBasicMaterial({ color: 0xffb45a }) : new T.MeshStandardMaterial({ color: blood, roughness: 0.22, metalness: 0 });
  const make = (shape, n) => {
    const m = new T.InstancedMesh(shape, wet, n);
    m.instanceMatrix.setUsage(T.DynamicDrawUsage);
    m.frustumCulled = m.visible = false;
    for (let i = 0; i < n; i++) m.setMatrixAt(i, nowhere);
    root.add(m);
    return m;
  };
  const nowhere = new T.Matrix4().makeScale(0, 0, 0), here = new T.Object3D(), up = new T.Vector3(0, 1, 0), front = new T.Vector3(0, 0, 1), way = new T.Vector3(), was = { x: 0, y: 0, z: 0 };
  const flying = make(new T.IcosahedronGeometry(1, 1), drops), marks = stains ? make(splat(T), stains) : null;
  const live = Array.from({ length: drops }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, size: 0, left: 0 }));
  const pools = Array.from({ length: stains }, () => ({ x: 0, y: 0, z: 0, normal: new T.Vector3(), turn: 0, thin: 1, size: 0, age: 0, grows: 0, wait: 0, done: true }));
  // Walls, pools and spots each have a share of the stains, so a shower of spots never wipes out the rest
  const share = { wall: [0, Math.floor(stains * 0.45)], pool: [Math.floor(stains * 0.45), Math.floor(stains * 0.65)], spot: [Math.floor(stains * 0.65), stains] }, used = { wall: 0, pool: 0, spot: 0 };
  let next = 0, moving = false, drying = false;

  function spray(from, out, carried, wide, power) {
    if (!drops) return;
    const d = live[next++ % drops], push = some(0.4, hot ? 5 : 2.6) * power, loose = hot ? 2.4 : 1.1;
    d.x = from.x + some(-wide, wide) * 0.5, d.y = from.y + some(-wide, wide) * 0.5, d.z = from.z + some(-wide, wide) * 0.5;
    d.vx = carried.x * 0.55 + out.x * push + some(-loose, loose), d.vy = carried.y * 0.55 + out.y * push + some(0, loose * 1.4), d.vz = carried.z * 0.55 + out.z * push + some(-loose, loose);
    d.size = hot ? some(0.004, 0.009) : some(0.003, 0.011) * (rand() < 0.1 ? 1.6 : 1), d.left = hot ? some(0.25, 0.8) : 3;
    moving = flying.visible = true;
  }

  function stain(x, y, z, normal, size, grows, wait = 0, thin = some(0.55, 1)) {
    if (!marks) return;
    const kind = normal ? 'wall' : size > 0.09 ? 'pool' : 'spot', [first, end] = share[kind];
    if (end <= first) return;
    const i = first + used[kind]++ % (end - first), p = pools[i];
    p.normal.copy(normal || up), p.turn = thin < 0.2 ? 0 : rand() * 7, p.thin = thin, p.size = size, p.age = 0, p.grows = grows, p.wait = wait, p.done = false;
    // Each lies a hair higher than the last, or they'd flicker where they overlap
    const off = lift + (i % 24) * 0.0003;
    p.x = x + p.normal.x * off, p.y = y + p.normal.y * off, p.z = z + p.normal.z * off;
    marks.setMatrixAt(i, nowhere);
    marks.instanceMatrix.needsUpdate = drying = marks.visible = true;
  }

  function step(dt) {
    if (moving) {
      moving = false;
      for (let i = 0; i < drops; i++) {
        const d = live[i];
        if (d.left <= 0) continue;
        d.left -= dt, d.vy -= FALL * dt;
        was.x = d.x, was.y = d.y, was.z = d.z;
        d.x += d.vx * dt, d.y += d.vy * dt, d.z += d.vz * dt;
        if (walled(was, d)) { d.left = 0, flying.setMatrixAt(i, nowhere); continue; }
        const ground = d.vy < 0 ? under(d.x, d.y - d.vy * dt, d.z) : -Infinity;
        if (d.y < ground) {
          if (hot) d.y = ground, d.vy *= -0.4, d.vx *= 0.6, d.vz *= 0.6;
          else {
            d.left = 0;
            if (rand() < 0.5) stain(d.x, ground, d.z, null, d.size * some(2.5, 6), 0.05);
          }
        }
        if (d.left <= 0) { flying.setMatrixAt(i, nowhere); continue; }
        moving = true;
        way.set(d.vx, d.vy, d.vz);
        const fast = way.length();
        here.position.set(d.x, d.y, d.z);
        here.quaternion.setFromUnitVectors(up, way.multiplyScalar(1 / (fast || 1)));
        here.scale.set(d.size, d.size * (1 + fast * (hot ? 1.2 : 0.55)), d.size);
        here.updateMatrix();
        flying.setMatrixAt(i, here.matrix);
      }
      flying.instanceMatrix.needsUpdate = true;
      flying.visible = moving;
    }
    if (!drying) return;
    drying = false;
    for (let i = 0; i < stains; i++) {
      const p = pools[i];
      if (p.done) continue;
      drying = true;
      if ((p.wait -= dt) > 0) continue;
      p.age += dt;
      const k = p.grows > 0 ? Math.min(1, p.age / p.grows) : 1, size = p.size * (0.35 + 0.65 * k * (2 - k));
      p.done = k >= 1;
      here.position.set(p.x, p.y, p.z);
      here.quaternion.setFromUnitVectors(front, p.normal);
      here.rotateZ(p.turn);
      here.scale.set(size * p.thin, size, 1);
      here.updateMatrix();
      marks.setMatrixAt(i, here.matrix);
    }
    marks.instanceMatrix.needsUpdate = true;
  }

  function reset() {
    for (const d of live) d.left = 0;
    for (const p of pools) p.done = true;
    for (const m of [flying, marks]) if (m) {
      for (let i = 0; i < m.count; i++) m.setMatrixAt(i, nowhere);
      m.instanceMatrix.needsUpdate = true, m.visible = false;
    }
    next = used.wall = used.pool = used.spot = 0, moving = drying = false;
  }

  return {
    materials: hot ? [] : [wet], spray, stain, step, reset,
    // One big splash on a wall, small ones around it, and sometimes a run down from it
    hit({ x, y, z, normal }, size, wait) {
      stain(x, y, z, normal, size, 0.1, wait);
      for (let i = 0; i < 4; i++) {
        const along = some(-2.2, 2.2) * size;
        stain(x + normal.z * along, y + some(-1.6, 2.2) * size, z - normal.x * along, normal, size * some(0.08, 0.3), 0.05, wait + 0.04);
      }
      const long = size * some(0.5, 1.3);
      if (size > 0.2 && y - long > under(x, y, z) + 0.2) stain(x + normal.z * size * 0.1, y - long * 0.75, z - normal.x * size * 0.1, normal, long, 4, wait + 0.3, 0.05);
    },
    show(on) { flying.visible = on || moving; if (marks) marks.visible = on || used.wall + used.pool + used.spot > 0; },
    dispose() { for (const m of [flying, marks]) if (m) { m.removeFromParent(); m.geometry.dispose(); m.dispose(); } wet.dispose(); },
  };
}

// An uneven splash with fingers and spots around it, one across, facing +Z
function splat(T) {
  const v = [], index = [], blot = (x, y, n, edge) => {
    const first = v.length / 3;
    v.push(x, y, 0);
    for (let i = 0; i < n; i++) {
      const a = i / n * 2 * Math.PI, far = edge(a);
      v.push(x + Math.cos(a) * far, y + Math.sin(a) * far, 0);
      index.push(first, first + 1 + i, first + 1 + (i + 1) % n);
    }
  };
  // Each finger: which way, how long, how thin
  const fingers = [[0.3, 0.26, 7], [1.05, 0.1, 5], [1.7, 0.4, 11], [2.5, 0.14, 5], [3.3, 0.2, 9], [3.9, 0.1, 5], [4.6, 0.3, 9], [5.4, 0.16, 6], [5.95, 0.08, 7]];
  blot(0, 0, 54, (a) => 0.42 + 0.05 * Math.sin(a * 3 + 1) + 0.03 * Math.sin(a * 7) + fingers.reduce((n, [at, long, thin]) => n + long * Math.exp(-((Math.atan2(Math.sin(a - at), Math.cos(a - at)) * thin) ** 2)), 0));
  for (const [a, far, r] of [[0.32, 0.93, 0.05], [0.7, 0.72, 0.03], [1.72, 1.0, 0.035], [2.1, 0.68, 0.045], [2.9, 0.8, 0.028], [3.32, 0.88, 0.055], [4.2, 0.74, 0.03], [4.58, 0.99, 0.04], [5.1, 0.7, 0.05], [5.7, 0.84, 0.03]]) blot(Math.cos(a) * far, Math.sin(a) * far, 6, () => r);
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(v, 3));
  g.setAttribute('normal', new T.Float32BufferAttribute(v.map((_, i) => (i % 3 === 2 ? 1 : 0)), 3));
  g.setIndex(index);
  return g;
}
