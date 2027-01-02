// Rigged characters for Three.js games: one model file in, as many figures out as you like.
//
//   const soldiers = await loadFigure(T, './assets/soldier.glb');
//   const one = soldiers.make();
//   scene.add(one.root);
//   one.play('Walk_Loop');                       // the whole body
//   one.play('Pistol_Aim_Neutral', { upper: true }); // arms, chest and head only, over the walk
//   ...each frame: one.step(dt);
//
// Every bone in the file moves, fingers included. Figures from one file share its mesh and textures.
// `readFigure` and `Motion` don't touch Three.js or the page, so tests can run them in Node.

import { dressGlb, fetchGlb, glbAbove, glbMeshes, glbMoves, openGlb } from './artery-glb.js?v=ec38af387e';

// The bones an upper-body move takes over, and everything that hangs from them
const WAIST = /^(spine|mixamorig:?spine|chest|torso)/i;

/** Reads a binary glTF file into plain arrays. `buffer` is an ArrayBuffer. */
export function readFigure(buffer) {
  const file = openGlb(buffer), { nodes, numbers } = file, skin = file.gltf.skins?.[0];
  if (!skin) throw new Error('This model has no skeleton. Load a thing with loadModel, or work out a skeleton with glb-rig.js');
  if (nodes.some((n) => n.skin > 0)) throw new Error('This model has more than one skeleton. Join them into one and export it again');
  if (nodes.some((n) => n.matrix)) throw new Error('This model places its bones with matrices. Export it with a move, a turn and a scale for each');
  return {
    meshes: glbMeshes(file), moves: glbMoves(file), above: glbAbove(nodes), extras: file.extras,
    bones: nodes.map((n, i) => ({ name: n.name || `bone${i}`, move: n.translation || [0, 0, 0], turn: n.rotation || [0, 0, 0, 1], scale: n.scale || [1, 1, 1] })),
    joints: skin.joints, inverse: skin.inverseBindMatrices === undefined ? null : numbers(skin.inverseBindMatrices),
    materials: file.materials, textures: file.textures, images: file.images,
  };
}

const mixed = (a, b, k) => a + (b - a) * k;

/** Plays a figure's moves into `move`, `turn` and `scale`: three flat arrays with one entry for each bone. */
export class Motion {
  constructor(figure) {
    const n = figure.bones.length;
    this.figure = figure;
    this.rest = [new Float32Array(n * 3), new Float32Array(n * 4), new Float32Array(n * 3)];
    figure.bones.forEach((b, i) => { this.rest[0].set(b.move, i * 3); this.rest[1].set(b.turn, i * 4); this.rest[2].set(b.scale, i * 3); });
    this.now = this.rest.map((r) => r.slice());
    // What the whole-body move shows by itself, and what the upper one does on top of it
    this.under = this.rest.map((r) => r.slice()), this.top = this.rest.map((r) => r.slice());
    this.high = new Uint8Array(n);
    for (let i = 0; i < n; i++) for (let at = i; at >= 0; at = figure.above[at]) if (WAIST.test(figure.bones[at].name)) { this.high[i] = 1; break; }
    // `from` is the pose a layer was in when its move began, so every change starts from there
    const layer = () => ({ move: null, time: 0, speed: 1, fade: 0, left: 0, from: this.rest.map((r) => r.slice()) });
    this.body = layer(), this.over = layer(), this.layers = [this.body, this.over];
    // How much of the upper layer shows, and whether it's staying or on its way out
    this.weight = 0, this.goal = 0, this.rate = 6;
  }

  /**
   * Starts a move. The one that was playing melts into it over `fade` seconds.
   * `upper` plays it on everything above the waist, over whatever the legs are doing. Calling this again
   * with the move that is already playing only changes its speed, so a game can call it every frame.
   * After `release`, asking for the same upper move plays it from the start.
   */
  play(name, { upper = false, fade = 0.18, speed = 1, at = 0, again = false } = {}) {
    const move = this.figure.moves.get(name);
    if (!move) throw new Error(`This figure has no move called ${name}. It has ${[...this.figure.moves.keys()].join(', ')}`);
    const layer = upper ? this.over : this.body;
    if (layer.move !== move || again || (upper && !this.goal)) {
      const shown = upper ? this.now : this.under;
      for (let k = 0; k < 3; k++) layer.from[k].set(shown[k]);
      layer.left = layer.fade = layer.move || upper ? fade : 0;
      layer.move = move, layer.time = move.loop && move.seconds > 0 ? wrapped(at, move.seconds) : at;
    }
    layer.speed = speed;
    if (upper) this.goal = this.weight = 1;
    return move;
  }

  /** Hands the upper body back to whatever the legs are doing. */
  release(fade = 0.18) { this.goal = 0, this.rate = 1 / Math.max(0.001, fade); }

  /** True once a move that doesn't loop has reached its end. */
  done(upper = false) {
    const l = upper ? this.over : this.body;
    return Boolean(l.move) && !l.move.loop && l.time >= l.move.seconds;
  }

  /** Moves on by `dt` seconds. Returns how many blows landed in that time, from the hit times in the file. */
  step(dt) {
    let hits = 0;
    for (const l of this.layers) {
      if (!l.move || (l === this.over && !this.weight)) continue;
      const before = l.time, after = before + dt * l.speed, long = l.move.seconds;
      const round = l.move.loop && long > 0, next = round ? wrapped(after, long) : Math.min(after, long);
      // Both ends of the step are compared as they're stored, so a blow right on the edge of a frame counts in one of them
      const turns = round && after > before ? Math.round((after - next) / long) : 0;
      for (const h of l.move.hits) hits += Math.max(0, turns + Number(h <= next) - Number(h <= before));
      l.time = next;
      l.left = Math.max(0, l.left - dt);
    }
    if (!this.goal) this.weight = Math.max(0, this.weight - dt * this.rate);
    this.show();
    return hits;
  }

  /** Works out the pose for the times the moves are at. `step` does this for you. */
  show() {
    const { now, under, top, rest } = this;
    for (let k = 0; k < 3; k++) under[k].set(rest[k]);
    this.lay(this.body, under, false);
    for (let k = 0; k < 3; k++) now[k].set(under[k]);
    if (!this.over.move || this.weight <= 0) return;
    for (let k = 0; k < 3; k++) top[k].set(under[k]);
    this.lay(this.over, top, true);
    this.mix(now, top, this.weight, now, true);
  }

  // Puts a layer's move into `out`. Bones the move doesn't mention keep what `out` held, and get there
  // from the pose before like all the others.
  lay(layer, out, upper) {
    if (!layer.move) return;
    for (const t of layer.move.tracks) {
      if (upper && !this.high[t.node]) continue;
      const { times, values, what, node } = t, wide = what === 1 ? 4 : 3, to = out[what], o = node * wide;
      let lo = 0, hi = times.length - 1;
      while (lo + 1 < hi) { const mid = (lo + hi) >> 1; if (times[mid] <= layer.time) lo = mid; else hi = mid; }
      if (layer.time >= times[hi]) lo = hi;
      const gap = times[hi] - times[lo], u = t.stepped || gap <= 0 ? 0 : Math.min(1, Math.max(0, (layer.time - times[lo]) / gap));
      const a = lo * wide, b = hi * wide;
      if (what === 1) this.turn(values, a, values, b, u, to, o);
      else for (let c = 0; c < 3; c++) to[o + c] = mixed(values[a + c], values[b + c], u);
    }
    if (layer.left <= 0) return;
    const fresh = 1 - layer.left / layer.fade;
    this.mix(layer.from, out, fresh * fresh * (3 - 2 * fresh), out, upper);
  }

  // The pose `k` of the way from one to another, for every bone or those above the waist
  mix(from, to, k, out, upper) {
    for (let i = 0; i < this.high.length; i++) {
      if (upper && !this.high[i]) continue;
      for (let c = i * 3; c < i * 3 + 3; c++) out[0][c] = mixed(from[0][c], to[0][c], k), out[2][c] = mixed(from[2][c], to[2][c], k);
      this.turn(from[1], i * 4, to[1], i * 4, k, out[1], i * 4);
    }
  }

  // Between two turns the short way round
  turn(p, a, q, b, k, out, o) {
    const side = p[a] * q[b] + p[a + 1] * q[b + 1] + p[a + 2] * q[b + 2] + p[a + 3] * q[b + 3] < 0 ? -1 : 1;
    const x = mixed(p[a], side * q[b], k), y = mixed(p[a + 1], side * q[b + 1], k), z = mixed(p[a + 2], side * q[b + 2], k), w = mixed(p[a + 3], side * q[b + 3], k);
    const long = Math.sqrt(x * x + y * y + z * z + w * w) || 1;
    out[o] = x / long, out[o + 1] = y / long, out[o + 2] = z / long, out[o + 3] = w / long;
  }
}

function wrapped(time, long) { const t = time % long; return t < 0 ? t + long : t; }

/** Where a move has carried the body `seconds` in, as [x, y, z] in metres, from the path in the file. `move` is what `play` gives back. */
export function along(move, seconds, out = [0, 0, 0]) {
  if (!move?.tracks) throw new Error('along needs the move that play gives back, not its name');
  const { path } = move;
  out[0] = out[1] = out[2] = 0;
  if (!path?.length) return out;
  let i = 1;
  while (i < path.length - 1 && path[i][0] < seconds) i++;
  const a = path[i - 1], b = path[i] || a, u = b[0] > a[0] ? Math.min(1, Math.max(0, (seconds - a[0]) / (b[0] - a[0]))) : 0;
  for (let c = 0; c < 3; c++) out[c] = mixed(a[c + 1], b[c + 1], u);
  return out;
}

/** Loads a model file. `make()` on the result gives a figure with a life of its own. */
export async function loadFigure(T, url, { pixels = false } = {}) {
  const figure = readFigure(await fetchGlb(url)), { materials, plain, shapes, dispose } = await dressGlb(T, figure, { pixels });
  const inverse = figure.joints.map((_, i) => (figure.inverse ? new T.Matrix4().fromArray(figure.inverse, i * 16) : new T.Matrix4()));

  return {
    figure, materials, shapes, moves: [...figure.moves.keys()],
    /** `own` gives this figure materials of its own, so it can flash or fade by itself. */
    make({ own = false } = {}) {
      const mine = own ? materials.map((m) => m.clone()) : materials;
      return new Figure(T, figure, shapes, mine, plain, inverse, own);
    },
    dispose,
  };
}

class Figure extends Motion {
  constructor(T, figure, shapes, materials, plain, inverse, own) {
    super(figure);
    this.T = T, this.fists = {}, this.own = own;
    this.materials = materials;
    this.root = new T.Group();
    this.nodes = figure.bones.map((b) => { const n = new T.Bone(); n.name = b.name; return n; });
    this.nodes.forEach((n, i) => (figure.above[i] < 0 ? this.root : this.nodes[figure.above[i]]).add(n));
    /** Every bone by name, to hang things on or to ask where it is. */
    this.bones = Object.fromEntries(this.nodes.map((n) => [n.name, n]));
    this.show();
    this.root.updateMatrixWorld(true);
    const skeleton = new T.Skeleton(figure.joints.map((j) => this.nodes[j]), inverse), at = new T.Vector3();
    // Bones carry a body out of the shape it was drawn in. This ball has room for any move, and for lying down
    const tall = this.nodes.reduce((far, n) => Math.max(far, at.setFromMatrixPosition(n.matrixWorld).length()), 0.1);
    const ball = new T.Sphere(new T.Vector3(0, tall / 2, 0), tall * 1.5);
    this.meshes = figure.meshes.map((m, i) => {
      const paint = materials[m.material] || plain;
      if (!m.skinned) { const solid = new T.Mesh(shapes[i], paint); this.nodes[m.node].add(solid); return solid; }
      const skin = new T.SkinnedMesh(shapes[i], paint);
      skin.boundingSphere = shapes[i].boundingSphere = ball;
      skin.bind(skeleton, new T.Matrix4());
      this.root.add(skin);
      return skin;
    });
    this.skeleton = skeleton;
  }

  show() {
    super.show();
    if (!this.nodes) return;
    const move = this.now[0], turn = this.now[1], scale = this.now[2];
    for (let i = 0; i < this.nodes.length; i++) {
      this.nodes[i].position.fromArray(move, i * 3);
      this.nodes[i].quaternion.fromArray(turn, i * 4);
      this.nodes[i].scale.fromArray(scale, i * 3);
    }
  }

  /**
   * Puts something in a hand, or on any other bone. In a hand with fingers the middle of the fist is 0, 0, 0:
   * a barrel points along +Z with +Y up, and a blade stands along +Y.
   */
  hold(object, bone = 'hand_r') {
    const at = this.bones[bone];
    if (!at) throw new Error(`This figure has no bone called ${bone}`);
    (this.fists[bone] ??= this.fist(at)).add(object);
    return object;
  }

  // The fist's place and turn, from where the fingers and the thumb grow out of the hand
  fist(hand) {
    const grows = (name) => this.figure.bones[this.nodes.indexOf(hand.children.find((c) => c.isBone && name.test(c.name)))]?.move;
    const index = grows(/index/i), ring = grows(/ring/i), pinky = grows(/pinky|little/i), thumb = grows(/thumb/i), T = this.T;
    if (!index || !ring || !pinky || !thumb) return hand;
    // The ring finger's knuckle is the one in line with a barrel, and the others fan out from it
    const ahead = new T.Vector3(...ring).normalize(), side = new T.Vector3(...index).sub(new T.Vector3(...pinky)).cross(ahead).normalize(), up = ahead.clone().cross(side);
    const fist = new T.Group();
    fist.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(side, up, ahead));
    fist.position.set(...ring).multiplyScalar(0.8).addScaledVector(side, new T.Vector3(...thumb).dot(side));
    hand.add(fist);
    return fist;
  }

  /** Frees what belongs to this figure alone. The file's mesh and textures stay for the others. */
  dispose() {
    this.root.removeFromParent();
    this.skeleton.dispose();
    if (this.own) for (const m of this.materials) m.dispose();
  }
}
