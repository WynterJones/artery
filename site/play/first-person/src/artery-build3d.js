// Building blocks for the rooms of a 3D game: boxes in metres, pictures laid flat so bricks are one size
// everywhere, many shapes joined into one so a room costs one draw, and small pictures painted in code.
// Only for games on the 3D engine.
//   const pile = new Pile({ stone, wood }, { stone: 2, wood: 1 })
//   pile.solids(level.solids, () => 'stone')     every wall of the level, where the rules say it is
//   pile.add('wood', box(0, 0, 0, 1, 1, 1))
//   room.add(...pile.meshes())
import { T } from './artery-engine3d.js';

/** A box from one corner to the other, in metres. */
export const box = (x0, y0, z0, x1, y1, z1) => new T.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);

/** Lay the picture flat on every side. `size` is how many metres one copy of it covers. */
export function wrap(shape, size = 1) {
  const { position: p, normal: n, uv } = shape.attributes;
  for (let i = 0; i < p.count; i++) {
    const x = Math.abs(n.getX(i)), y = Math.abs(n.getY(i)), z = Math.abs(n.getZ(i));
    if (y >= x && y >= z) uv.setXY(i, p.getX(i) / size, p.getZ(i) / size);
    else if (x >= z) uv.setXY(i, p.getZ(i) / size, p.getY(i) / size);
    else uv.setXY(i, p.getX(i) / size, p.getY(i) / size);
  }
  return shape;
}

/** Many shapes in one, so they cost one draw. The shapes you give it are let go. */
export function merge(list) {
  const out = new T.BufferGeometry(), index = [];
  let at = 0;
  for (const g of list) {
    const n = g.attributes.position.count;
    for (let i = 0, k = g.index?.count ?? n; i < k; i++) index.push(at + (g.index ? g.index.getX(i) : i));
    at += n;
  }
  for (const [name, per] of [['position', 3], ['normal', 3], ['uv', 2]]) {
    const all = new Float32Array(at * per);
    let to = 0;
    for (const g of list) { all.set(g.attributes[name].array, to); to += g.attributes[name].array.length; }
    out.setAttribute(name, new T.BufferAttribute(all, per));
  }
  out.setIndex(index);
  for (const g of list) g.dispose();
  return out;
}

/** Shapes sorted by what they're made of, then drawn as one mesh for each. */
export class Pile {
  /** `materials` by name, and `sizes` by the same names: how many metres one copy of each picture covers. */
  constructor(materials, sizes = {}) {
    this.materials = materials, this.sizes = sizes;
    this.lists = new Map();
  }

  #put(kind, shape) {
    if (!this.materials[kind]) throw new Error(`Nothing called "${kind}" to build with. There's ${Object.keys(this.materials).join(', ')}`);
    if (!this.lists.has(kind)) this.lists.set(kind, []);
    this.lists.get(kind).push(shape);
    return this;
  }

  /** A flat-sided shape, with the picture laid on it in metres. */
  add(kind, shape) { return this.#put(kind, wrap(shape, this.sizes[kind])); }

  /** A round shape, which keeps its own wrap. `times` is how often the picture goes round it. */
  round(kind, shape, times = 2) {
    const uv = shape.attributes.uv.array;
    for (let i = 0; i < uv.length; i += 2) uv[i] *= times;
    return this.#put(kind, shape);
  }

  /** A floor, or a ceiling with `up` off. */
  flat(kind, { minX, maxX, minZ, maxZ }, y, up = true) {
    return this.add(kind, new T.PlaneGeometry(maxX - minX, maxZ - minZ).rotateX(up ? -Math.PI / 2 : Math.PI / 2).translate((minX + maxX) / 2, y, (minZ + maxZ) / 2));
  }

  /** Everything solid in a level as plain boxes, so a new level can be seen before anyone has dressed it. `kind(solid)` says what each is made of, or null to leave it out. */
  solids(solids, kind) {
    for (const s of solids) {
      const of = kind(s);
      if (of) this.add(of, box(s.minX, s.floor, s.minZ, s.maxX, s.top, s.maxZ));
    }
    return this;
  }

  /** One mesh for each material that was used. */
  meshes() {
    const out = [...this.lists].map(([kind, list]) => new T.Mesh(merge(list), this.materials[kind]));
    this.lists.clear();
    return out;
  }
}

/** A small picture painted in code, with hard pixels. Swap any of these for a file of yours. */
export function paint(w, h, draw, { repeat = false } = {}) {
  const c = document.createElement('canvas');
  c.width = w, c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  t.magFilter = T.NearestFilter;
  if (repeat) t.wrapS = t.wrapT = T.RepeatWrapping;
  return t;
}

/** The same number from 0 to 1 every time for the same `i`, so what you paint looks the same every time. */
export const grain = (i) => { const s = Math.sin(i * 127.1) * 43758.5453; return s - Math.floor(s); };

/** A soft round glow for lamps, sparks and dust. */
export function halo() {
  const t = paint(32, 32, (g) => {
    const r = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    r.addColorStop(0, '#fff'), r.addColorStop(0.25, '#ffffff88'), r.addColorStop(1, '#fff0');
    g.fillStyle = r, g.fillRect(0, 0, 32, 32);
  });
  t.magFilter = T.LinearFilter;
  return t;
}

/** Something that shines: a soft round light that always faces you. `glow` is a picture from `halo()`. */
export function shine(glow, color, size, opacity = 0.5) {
  const s = new T.Sprite(new T.SpriteMaterial({ map: glow, color, blending: T.AdditiveBlending, depthWrite: false, opacity }));
  s.scale.setScalar(size);
  return s;
}

/**
 * Painted surfaces that light falls on, by name. Each one is three pictures in `base`: `stone.jpg` for the
 * color, `stone_n.jpg` for the bumps and `stone_orm.jpg` for how rough and how metal it is.
 *   await surfaces('./assets/tex', { stone: { color: 0xc8c2d4, metalness: 0 } })
 */
export async function surfaces(base, looks) {
  const from = new T.TextureLoader();
  const load = async (name, color) => {
    const t = await from.loadAsync(`${base}/${name}.jpg`);
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.magFilter = T.NearestFilter;
    if (color) t.colorSpace = T.SRGBColorSpace;
    return t;
  };
  return Object.fromEntries(await Promise.all(Object.entries(looks).map(async ([name, look]) => {
    const [map, normalMap, orm] = await Promise.all([load(name, true), load(`${name}_n`), load(`${name}_orm`)]);
    return [name, new T.MeshStandardMaterial({ map, normalMap, roughnessMap: orm, metalnessMap: orm, ...look })];
  })));
}

/** Something that opens and shuts, like a door or a gate. `move(root, how far open)` puts it there, 0 to 1. */
export class Opening {
  constructor(root, move, { seconds = 1.3 } = {}) {
    Object.assign(this, { root, move, seconds, open: 0 });
  }

  /** Once per picture. It takes its time opening, and one that's shut again after a retry is simply shut. */
  step(dt, open) {
    const to = open ? 1 : 0;
    if (this.open === to) return;
    this.open = to < this.open ? 0 : Math.min(1, this.open + dt / this.seconds);
    this.move(this.root, this.open * this.open * (3 - 2 * this.open));
  }
}
