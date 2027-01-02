// Things in a Three.js game: a lamp post, a crate, a gun, a car. Anything in one .glb that isn't a person.
//
//   const crates = await loadModel(T, './assets/crate.glb', { height: 0.9, floor: true });
//   const one = crates.make();
//   engine.place(one.root, 2, -4, 0.3);
//   scene.add(crates.many([{ x: 1, z: 2 }, { x: 1.8, z: 2.1, yaw: 0.4 }])); // hundreds, drawn in one go
//
// A file with moves in it plays them like a figure does: `chest.play('Open')`, then `chest.step(dt)` each frame.
// Parts can be reached by the names they have in the file: `gun.parts.slide.position.z = 0.02`.
// People made by `artery-figure` have a skeleton, and load with `loadFigure` (artery-figure.js).
import { dressGlb, fetchGlb, fraction, glbAbove, glbMeshes, glbMoves, openGlb } from './artery-glb.js?v=ec38af387e';
import { Motion } from './artery-figure.js?v=ec38af387e';

// A 4 by 4 matrix, column by column, from a move, a turn and a scale
function matrix([x, y, z], [a, b, c, d], [sx, sy, sz]) {
  return [
    (1 - 2 * (b * b + c * c)) * sx, 2 * (a * b + c * d) * sx, 2 * (a * c - b * d) * sx, 0,
    2 * (a * b - c * d) * sy, (1 - 2 * (a * a + c * c)) * sy, 2 * (b * c + a * d) * sy, 0,
    2 * (a * c + b * d) * sz, 2 * (b * c - a * d) * sz, (1 - 2 * (a * a + b * b)) * sz, 0, x, y, z, 1,
  ];
}
function times(a, b) {
  const out = new Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) out[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return out;
}
// And back again, for files that place things with a matrix
function apart(m) {
  const long = (i) => Math.hypot(m[i], m[i + 1], m[i + 2]) || 1;
  const flip = m[0] * (m[5] * m[10] - m[6] * m[9]) - m[4] * (m[1] * m[10] - m[2] * m[9]) + m[8] * (m[1] * m[6] - m[2] * m[5]) < 0 ? -1 : 1;
  const sx = long(0) * flip, sy = long(4), sz = long(8);
  const [a, b, c, d, e, f, g, h, i] = [m[0] / sx, m[4] / sy, m[8] / sz, m[1] / sx, m[5] / sy, m[9] / sz, m[2] / sx, m[6] / sy, m[10] / sz];
  const sum = a + e + i;
  let turn;
  if (sum > 0) { const s = 2 * Math.sqrt(sum + 1); turn = [(h - f) / s, (c - g) / s, (d - b) / s, s / 4]; }
  else if (a > e && a > i) { const s = 2 * Math.sqrt(1 + a - e - i); turn = [s / 4, (b + d) / s, (c + g) / s, (h - f) / s]; }
  else if (e > i) { const s = 2 * Math.sqrt(1 + e - a - i); turn = [(b + d) / s, s / 4, (f + h) / s, (c - g) / s]; }
  else { const s = 2 * Math.sqrt(1 + i - a - e); turn = [(c + g) / s, (f + h) / s, s / 4, (d - b) / s]; }
  return { move: [m[12], m[13], m[14]], turn, scale: [sx, sy, sz] };
}

/** Reads a binary glTF file without a skeleton into plain arrays. `buffer` is an ArrayBuffer. */
export function readModel(buffer) {
  const file = openGlb(buffer), { nodes } = file;
  if (file.gltf.skins?.length) throw new Error('This model has a skeleton. Load it with loadFigure');
  const above = glbAbove(nodes), meshes = glbMeshes(file);
  if (!meshes.length) throw new Error('There is nothing to draw in this model');
  const bones = nodes.map((n, i) => ({ name: n.name || `part${i}`, ...(n.matrix ? apart(n.matrix) : { move: n.translation || [0, 0, 0], turn: n.rotation || [0, 0, 0, 1], scale: n.scale || [1, 1, 1] }) }));
  // Where each part is in the whole model, so its size can be measured and its parts joined
  const world = [];
  const find = (i) => (world[i] ??= above[i] < 0 ? matrix(bones[i].move, bones[i].turn, bones[i].scale) : times(find(above[i]), matrix(bones[i].move, bones[i].turn, bones[i].scale)));
  const low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
  for (const m of meshes) {
    const w = find(m.node), { array, normalized } = m.attributes.position, p = normalized ? fraction(array, true) : array;
    for (let i = 0; i < p.length; i += 3) for (let c = 0; c < 3; c++) {
      const v = w[c] * p[i] + w[4 + c] * p[i + 1] + w[8 + c] * p[i + 2] + w[12 + c];
      if (v < low[c]) low[c] = v;
      if (v > high[c]) high[c] = v;
    }
  }
  return { meshes, moves: glbMoves(file), above, bones, world: bones.map((_, i) => find(i)), low, high, size: high.map((v, c) => v - low[c]), materials: file.materials, textures: file.textures, images: file.images, extras: file.extras };
}

/**
 * Joins every part that isn't textured into one, with the colours painted into it, so a model built from fifty
 * little pieces is drawn in one go. `tint(material, colour)` can change each colour on the way: it gets the
 * material from the file and a [red, green, blue] to hand back changed. Textured parts are left as they are.
 */
export function joinModel(model, tint = null) {
  if (model.moves.size) throw new Error("A model with moves can't be joined, because its parts have to move");
  const plain = (m) => { const p = model.materials[m.material]; return !p || !(p.pbrMetallicRoughness?.baseColorTexture || p.normalTexture || p.emissiveTexture || p.emissiveFactor?.some((v) => v > 0) || p.alphaMode === 'BLEND'); };
  const some = model.meshes.filter(plain), rest = model.meshes.filter((m) => !plain(m));
  if (!some.length) return model;
  const at = [], facing = [], paint = [], index = [];
  for (const m of some) {
    const w = model.world[m.node], { position, normal, color } = m.attributes, first = at.length / 3, about = model.materials[m.material];
    const p = fraction(position.array, position.normalized), n = normal && fraction(normal.array, normal.normalized), c = color && fraction(color.array, color.normalized);
    if (!n) throw new Error(`${m.name} has no normals, so it can't be joined. Export the model with them`);
    // Facings turn with the part, and are divided by its stretch so they still stand straight out
    const s = [0, 4, 8].map((i) => w[i] ** 2 + w[i + 1] ** 2 + w[i + 2] ** 2 || 1), base = about?.pbrMetallicRoughness?.baseColorFactor || [1, 1, 1];
    for (let i = 0, k = 0; i < p.length; i += 3, k += color?.size || 3) {
      for (let r = 0; r < 3; r++) at.push(w[r] * p[i] + w[4 + r] * p[i + 1] + w[8 + r] * p[i + 2] + w[12 + r]);
      const f = [0, 1, 2].map((r) => w[r] * n[i] / s[0] + w[4 + r] * n[i + 1] / s[1] + w[8 + r] * n[i + 2] / s[2]), long = Math.hypot(...f) || 1;
      facing.push(f[0] / long, f[1] / long, f[2] / long);
      const mix = [0, 1, 2].map((r) => base[r] * (c ? c[k + r] : 1));
      paint.push(...(tint ? tint(about, mix) : mix));
    }
    const mirrored = w[0] * (w[5] * w[10] - w[6] * w[9]) - w[4] * (w[1] * w[10] - w[2] * w[9]) + w[8] * (w[1] * w[6] - w[2] * w[5]) < 0;
    const list = m.index || Uint32Array.from({ length: p.length / 3 }, (_, i) => i);
    for (let i = 0; i < list.length; i += 3) index.push(first + list[i], first + list[mirrored ? i + 2 : i + 1], first + list[mirrored ? i + 1 : i + 2]);
  }
  const values = (list) => ({ array: Float32Array.from(list), size: 3, normalized: false });
  const looks = some.map((m) => model.materials[m.material]?.pbrMetallicRoughness || {}), middle = (key) => looks.reduce((all, p) => all + (p[key] ?? 1), 0) / looks.length;
  const material = { name: 'joined', doubleSided: some.some((m) => model.materials[m.material]?.doubleSided), pbrMetallicRoughness: { roughnessFactor: middle('roughnessFactor'), metallicFactor: middle('metallicFactor') } };
  const node = model.bones.length, still = { name: 'joined', move: [0, 0, 0], turn: [0, 0, 0, 1], scale: [1, 1, 1] };
  return {
    ...model, materials: [...model.materials, material], bones: [...model.bones, still], above: Int16Array.from([...model.above, -1]), world: [...model.world, matrix(still.move, still.turn, still.scale)],
    meshes: [{ name: 'joined', node, skinned: false, attributes: { position: values(at), normal: values(facing), color: values(paint) }, index: at.length / 3 > 65535 ? Uint32Array.from(index) : Uint16Array.from(index), material: model.materials.length }, ...rest],
  };
}

/**
 * Loads a model file.
 * `height` makes it that many metres tall, or `long` that many metres along its longest side. `floor` stands it on
 * the ground at 0, 0. `join` draws all its plain parts in one go (see joinModel), and takes a `tint`.
 * `pixels` keeps its textures sharp up close. `dress(material)` can change or replace each material.
 */
export async function loadModel(T, url, { height = 0, long = 0, floor = false, join = false, tint = null, pixels = false, dress = null } = {}) {
  const read = readModel(await fetchGlb(url)), model = join ? joinModel(read, tint) : read;
  const made = await dressGlb(T, model, { pixels }), swap = (m) => dress?.(m) || m;
  const materials = made.materials.map(swap), plain = swap(made.plain), { low, high, size } = model;
  const big = height ? height / (size[1] || 1) : long ? long / (Math.max(...size) || 1) : 1;
  const fit = { scale: big, move: floor ? [-(low[0] + high[0]) / 2 * big, -low[1] * big, -(low[2] + high[2]) / 2 * big] : [0, 0, 0] };
  return {
    model, materials, shapes: made.shapes, moves: [...model.moves.keys()],
    /** Its size in metres, after `height` or `long`: wide, tall and deep. */
    size: size.map((v) => v * big),
    /** One of them. `own` gives it materials of its own, so it can glow or fade by itself. */
    make({ own = false } = {}) { return new Model(T, model, made.shapes, own ? materials.map((m) => m.clone()) : materials, plain, fit, own); },
    /** As many as you like, standing still, drawn together. Each place is `{ x, y, z, yaw, scale }`, and all but x and z can be left out. */
    many(places) {
      const root = new T.Group(), spin = new T.Quaternion(), up = new T.Vector3(0, 1, 0), at = new T.Matrix4(), part = new T.Matrix4();
      const fitted = new T.Matrix4().compose(new T.Vector3(...fit.move), new T.Quaternion(), new T.Vector3(big, big, big));
      root.meshes = model.meshes.map((m, i) => {
        const mesh = new T.InstancedMesh(made.shapes[i], materials[m.material] || plain, places.length);
        part.fromArray(model.world[m.node]).premultiply(fitted);
        places.forEach(({ x, y = 0, z, yaw = 0, scale = 1 }, k) => mesh.setMatrixAt(k, at.compose(new T.Vector3(x, y, z), spin.setFromAxisAngle(up, yaw), new T.Vector3(scale, scale, scale)).multiply(part)));
        mesh.instanceMatrix.needsUpdate = true;
        mesh.computeBoundingSphere();
        root.add(mesh);
        return mesh;
      });
      return root;
    },
    dispose: made.dispose,
  };
}

class Model extends Motion {
  constructor(T, model, shapes, materials, plain, fit, own) {
    super(model);
    this.own = own, this.materials = materials;
    this.root = new T.Group();
    const inside = new T.Group();
    inside.scale.setScalar(fit.scale);
    inside.position.fromArray(fit.move);
    this.root.add(inside);
    this.nodes = model.bones.map((b) => { const n = new T.Object3D(); n.name = b.name; return n; });
    this.nodes.forEach((n, i) => (model.above[i] < 0 ? inside : this.nodes[model.above[i]]).add(n));
    /** Every part by the name it has in the file. */
    this.parts = Object.fromEntries(this.nodes.map((n) => [n.name, n]));
    this.meshes = model.meshes.map((m, i) => { const mesh = new T.Mesh(shapes[i], materials[m.material] || plain); this.nodes[m.node].add(mesh); return mesh; });
    this.show();
  }

  show() {
    super.show();
    if (!this.nodes) return;
    for (let i = 0; i < this.nodes.length; i++) {
      this.nodes[i].position.fromArray(this.now[0], i * 3);
      this.nodes[i].quaternion.fromArray(this.now[1], i * 4);
      this.nodes[i].scale.fromArray(this.now[2], i * 3);
    }
  }

  /** Takes it out of the game. The file's shapes and textures stay for the others. */
  dispose() {
    this.root.removeFromParent();
    if (this.own) for (const m of this.materials) m.dispose();
  }
}
