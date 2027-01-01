// The keep you walk through, built from the same level the rules use, so a wall you see is a wall you hit.
// Boxes come from the-keep.js. What they're made of, and everything you can't bump into, is in here.
import { T } from '../src/artery-engine3d.js';
import { BANDAGES, DOORS, KEY, LAMPS, ROOMS } from './keep.js';
import THE_KEEP from './the-keep.js';

/** Metres one copy of each picture covers. */
const SIZE = { stone: 2, floor: 2.5, iron: 1.5, gold: 0.6, wood: 1 };
const DOORWAY = 2.3; // how high a doorway is

const box = (x0, y0, z0, x1, y1, z1) => new T.BoxGeometry(x1 - x0, y1 - y0, z1 - z0).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);

// Lay the picture flat on every side in metres, so bricks are one size everywhere
function wrap(g, size) {
  const { position: p, normal: n, uv } = g.attributes;
  for (let i = 0; i < p.count; i++) {
    const x = Math.abs(n.getX(i)), y = Math.abs(n.getY(i)), z = Math.abs(n.getZ(i));
    if (y >= x && y >= z) uv.setXY(i, p.getX(i) / size, p.getZ(i) / size);
    else if (x >= z) uv.setXY(i, p.getZ(i) / size, p.getY(i) / size);
    else uv.setXY(i, p.getX(i) / size, p.getY(i) / size);
  }
  return g;
}

/** Many shapes in one, so a whole room costs one draw. */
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

/** A small picture painted in code. Swap any of these for a file of yours. */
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

const noise = (i) => { const s = Math.sin(i * 127.1) * 43758.5453; return s - Math.floor(s); };

const planks = () => paint(64, 64, (g) => {
  for (let p = 0; p < 4; p++) {
    for (let y = 0; y < 64; y++) for (let x = 0; x < 15; x++) {
      const grain = noise(p * 31 + x * 7 + Math.floor((y + p * 13) / 9) * 3) * 0.5 + noise(x + y * 64 + p) * 0.25;
      g.fillStyle = `hsl(${24 + p * 2} ${34 + p * 3}% ${19 + grain * 13 + noise(p + 5) * 5}%)`;
      g.fillRect(p * 16 + x, y, 1, 1);
    }
    g.fillStyle = '#140c08';
    g.fillRect(p * 16 + 15, 0, 1, 64);
    g.fillRect(p * 16, (p * 23) % 64, 15, 1);
    g.fillStyle = '#4a3a30';
    g.fillRect(p * 16 + 3, ((p * 23) % 64 + 3) % 64, 1, 1), g.fillRect(p * 16 + 11, ((p * 23) % 64 + 3) % 64, 1, 1);
  }
}, { repeat: true });

// A lantern on red cloth, the keep's own sign
const cloth = () => paint(32, 64, (g) => {
  for (let y = 0; y < 64; y++) for (let x = 0; x < 32; x++) {
    if (y > 54 && Math.abs(x - 15.5) < (y - 54) * 1.7) continue;
    const fold = Math.sin(x * 0.75) * 5 + noise(x + y * 32) * 4;
    g.fillStyle = `hsl(355 58% ${24 + fold - y * 0.08}%)`;
    g.fillRect(x, y, 1, 1);
  }
  g.fillStyle = '#c99232';
  g.fillRect(2, 0, 1, 56), g.fillRect(29, 0, 1, 56), g.fillRect(0, 2, 32, 1);
  for (const [x, y, w, h] of [[14, 12, 4, 2], [12, 14, 8, 2], [10, 16, 12, 2], [10, 18, 2, 14], [20, 18, 2, 14], [10, 32, 12, 3]]) g.fillRect(x, y, w, h);
  g.fillStyle = '#ffdf8a';
  for (const [x, y, w, h] of [[15, 21, 2, 2], [14, 23, 4, 5], [15, 28, 2, 2]]) g.fillRect(x, y, w, h);
});

// What's outside the gate
const night = () => paint(192, 128, (g, w, h) => {
  const sky = g.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#0a1230'), sky.addColorStop(0.7, '#2c4a7c'), sky.addColorStop(1, '#6d8fb8');
  g.fillStyle = sky, g.fillRect(0, 0, w, h);
  g.fillStyle = '#dfe9ff';
  for (let i = 0; i < 70; i++) g.fillRect(Math.floor(noise(i) * w), Math.floor(noise(i + 99) * h * 0.6), 1, 1);
  g.beginPath(), g.arc(112, 44, 13, 0, 7), g.fill();
  for (const [base, tone] of [[92, '#1b2d52'], [104, '#0c1630']]) {
    g.fillStyle = tone;
    for (let x = 0; x < w; x++) {
      const pine = Math.abs(((x + base) % 14) - 7) * 2.6;
      g.fillRect(x, base + pine - noise(Math.floor((x + base) / 14) + base) * 12, 1, h);
    }
  }
});

/** Snow in moonlight, with a trodden path from the gate to the trees. */
const field = () => paint(150, 77, (g, w, h) => {
  const snow = g.createLinearGradient(0, 0, 0, h);
  snow.addColorStop(0, '#41608f'), snow.addColorStop(1, '#24375c');
  g.fillStyle = snow, g.fillRect(0, 0, w, h);
  for (let i = 0; i < 260; i++) {
    const x = Math.floor(noise(i * 3 + 1) * w), y = Math.floor(noise(i * 3 + 2) * h), wide = 2 + Math.floor(noise(i) * 7);
    g.fillStyle = i % 3 ? '#5577a8' : '#1e2f52', g.fillRect(x, y, wide, 1);
  }
  for (let y = 0; y < h; y++) {
    const x = w / 2 + Math.sin(y / 13) * 7, half = 5 + noise(y + 40) * 2;
    g.fillStyle = '#1b2a4b', g.fillRect(Math.round(x - half), y, Math.round(half * 2), 1);
    g.fillStyle = '#7c9cc9', g.fillRect(Math.round(x - half - 1), y, 1, 1);
    if (y % 5 < 2) g.fillStyle = '#121d38', g.fillRect(Math.round(x + (y % 10 < 5 ? -3 : 2)), y, 2, 1);
  }
});

/** A soft round glow for lamps, sparks and dust. */
export const halo = () => {
  const t = paint(32, 32, (g) => {
    const r = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    r.addColorStop(0, '#fff'), r.addColorStop(0.25, '#ffffff88'), r.addColorStop(1, '#fff0');
    g.fillStyle = r, g.fillRect(0, 0, 32, 32);
  });
  t.magFilter = T.LinearFilter;
  return t;
};

async function surfaces(base) {
  const from = new T.TextureLoader();
  const load = async (name, color) => {
    const t = await from.loadAsync(`${base}/${name}.jpg`);
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.magFilter = T.NearestFilter;
    if (color) t.colorSpace = T.SRGBColorSpace;
    return t;
  };
  const real = async (name, look) => {
    const [map, normalMap, orm] = await Promise.all([load(name, true), load(`${name}_n`), load(`${name}_orm`)]);
    return new T.MeshStandardMaterial({ map, normalMap, roughnessMap: orm, metalnessMap: orm, ...look });
  };
  const [stone, floor, iron, gold] = await Promise.all([
    real('stone', { color: 0xc8c2d4, metalness: 0 }), real('floor', { color: 0xb4acb8, metalness: 0 }),
    real('iron', { color: 0xb8bccb, metalness: 0.7 }), real('gold', { color: 0xffd98a, metalness: 0.8 }),
  ]);
  return { stone, floor, iron, gold, wood: new T.MeshStandardMaterial({ map: planks(), roughness: 0.82 }) };
}

export class World {
  static async load(base = './assets/tex') {
    return new World(await surfaces(base));
  }

  constructor(made) {
    this.made = made;
    this.cloth = new T.MeshStandardMaterial({ map: cloth(), alphaTest: 0.5, side: T.DoubleSide, roughness: 0.95 });
    /** Everything light falls on. The view gives each of these its shadows. */
    this.materials = [...Object.values(made), this.cloth];
    this.still = new T.Group(), this.root = new T.Group().add(this.still);
    this.glow = halo();
    const pile = { stone: [], floor: [], iron: [], gold: [], wood: [] };
    const put = (kind, g) => pile[kind].push(wrap(g, SIZE[kind]));
    this.#rooms(put);
    for (const s of THE_KEEP.solids) this.#solid(s, put);
    this.#trim(put);
    for (const [kind, list] of Object.entries(pile)) if (list.length) this.still.add(new T.Mesh(merge(list), made[kind]));
    this.#banners();
    this.lanterns = LAMPS.map((l) => this.#lantern(l));
    this.doors = this.#doors();
    this.#outside();
    this.key = this.#key();
    this.bandages = BANDAGES.map((b) => this.#bandage(b));
  }

  #rooms(put) {
    for (const r of ROOMS) {
      const flat = (y, up) => {
        const g = new T.PlaneGeometry(r.maxX - r.minX, r.maxZ - r.minZ).rotateX(up ? -Math.PI / 2 : Math.PI / 2);
        return g.translate((r.minX + r.maxX) / 2, y, (r.minZ + r.maxZ) / 2);
      };
      if (r.floor !== null) put('floor', flat(r.floor, true));
      put(r.id === 'vault' ? 'stone' : 'wood', flat(r.ceiling, false));
    }
    // Thirteen steps down, following the level's ramp, with a landing at each end
    put('floor', box(-1.8, -0.3, -23.5, 1.8, 0, -22.2));
    put('floor', box(-1.8, -2.9, -30.2, 1.8, -2.6, -29.5));
    for (let i = 0; i < 13; i++) put('floor', box(-1.8, -2.9, -23.5 - (i + 1) * (6 / 13), 1.8, -0.1 - i * 0.2, -23.5 - i * (6 / 13)));
  }

  #solid(s, put) {
    const { id, minX: x0, maxX: x1, minZ: z0, maxZ: z1, floor: lo, top: hi } = s, x = (x0 + x1) / 2, z = (z0 + z1) / 2, tall = hi - lo;
    if (DOORS.some((d) => d.id === id) || id === 'barracks') return; // these move
    if (id.includes('barrel')) {
      const r = (x1 - x0) / 2, side = [0.8, 0.93, 1, 1, 0.93, 0.8].map((w, i) => new T.Vector2(r * w, lo + (tall * i) / 5));
      pile2(put, 'wood', new T.LatheGeometry([...side, new T.Vector2(0, hi)], 12).translate(x, 0, z));
      for (const [at, w] of [[0.14, 0.95], [0.42, 1.03], [0.84, 0.95]]) pile2(put, 'iron', new T.CylinderGeometry(r * w, r * w, 0.06, 12, 1, true).translate(x, lo + tall * at, z));
    } else if (id.includes('pillar')) {
      const ceiling = lo < 0 ? 1.4 : 3.2, in_ = 0.1;
      put('stone', box(x0 + in_, lo, z0 + in_, x1 - in_, ceiling, z1 - in_));
      put('floor', box(x0, lo, z0, x1, lo + 0.35, z1));
      put('floor', box(x0, ceiling - 0.4, z0, x1, ceiling, z1));
    } else if (id.includes('crate')) {
      put('wood', box(x0 + 0.05, lo, z0 + 0.05, x1 - 0.05, hi - 0.04, z1 - 0.05));
      for (const [a, b] of [[x0, z0], [x1 - 0.12, z0], [x0, z1 - 0.12], [x1 - 0.12, z1 - 0.12]]) put('iron', box(a, lo, b, a + 0.12, hi, b + 0.12));
      for (const y of [lo + 0.02, hi - 0.14]) put('wood', box(x0 + 0.01, y, z0 + 0.01, x1 - 0.01, y + 0.12, z1 - 0.01));
    } else if (id.includes('table')) {
      put('wood', box(x0, hi - 0.1, z0, x1, hi, z1));
      put('wood', box(x0 + 0.15, lo, z0 + 0.1, x1 - 0.15, hi - 0.1, z1 - 0.1));
      put('iron', box(x0 + 0.4, hi, z + 0.02, x0 + 0.62, hi + 0.16, z + 0.2));
      put('gold', box(x1 - 0.7, hi, z - 0.2, x1 - 0.56, hi + 0.2, z - 0.06));
    } else if (id.includes('bunk')) {
      put('wood', box(x0, lo, z0, x1, hi - 0.25, z1));
      put('wood', box(x0, lo, z0 - 0.02, x1, hi + 0.35, z0 + 0.08));
      const sheet = new T.Mesh(box(x0 + 0.06, hi - 0.25, z0 + 0.1, x1 - 0.06, hi - 0.08, z1 - 0.05), new T.MeshStandardMaterial({ color: 0x6d6577, roughness: 1 }));
      const pillow = new T.Mesh(box(x0 + 0.2, hi - 0.08, z0 + 0.14, x1 - 0.2, hi, z0 + 0.5), new T.MeshStandardMaterial({ color: 0xb8ab98, roughness: 1 }));
      this.materials.push(sheet.material, pillow.material);
      this.still.add(sheet, pillow);
    } else if (id.includes('tomb') || id === 'altar') {
      put('floor', box(x0, lo, z0, x1, lo + 0.18, z1));
      put('stone', box(x0 + 0.1, lo + 0.18, z0 + 0.1, x1 - 0.1, hi - 0.16, z1 - 0.1));
      put('floor', box(x0, hi - 0.16, z0, x1, hi, z1));
      if (id === 'altar') put('gold', box(x0 - 0.02, hi - 0.26, z0 - 0.02, x1 + 0.02, hi - 0.16, z1 + 0.02));
    } else put(s.material === 'iron' ? 'iron' : 'stone', box(x0, lo, z0, x1, hi, z1));
  }

  // What's over the doorways, the beams, and a skirting of darker stone
  #trim(put) {
    put('stone', box(-0.8, DOORWAY, -8.4, 0.8, 3.4, -8));
    put('stone', box(-0.9, DOORWAY, -22.4, 0.9, 3.4, -22));
    put('stone', box(7, DOORWAY, -15.4, 7.4, 3.4, -13.8));
    put('stone', box(-1, DOORWAY, 3, 1, 3.4, 3.4));
    put('stone', box(-1.6, -0.2, -30.4, 1.6, 3.4, -30));
    for (const z of [-6.4, -4.6, -1.2, 0.8]) put('wood', box(-3, 2.95, z - 0.14, 3, 3.2, z + 0.14));
    for (const z of [-9.8, -12.6, -15.3, -18, -20.8]) put('wood', box(-7, 2.9, z - 0.16, 7, 3.2, z + 0.16));
    for (const z of [-34.6, -40.4]) put('stone', box(-8, 1.05, z - 0.3, 8, 1.4, z + 0.3));
    for (const x of [-3.9, 3.9]) put('stone', box(x - 0.3, 1.08, -46, x + 0.3, 1.4, -30.4));
    const skirt = (x0, z0, x1, z1, y) => put('floor', box(x0, y, z0, x1, y + 0.22, z1));
    skirt(-3, -8, -2.93, 3, 0), skirt(2.93, -8, 3, 3, 0);
    skirt(-7, -22, -6.93, -8.4, 0), skirt(6.93, -13.8, 7, -8.4, 0), skirt(6.93, -22, 7, -15.4, 0);
    skirt(-8, -46, -7.93, -30.4, -2.6), skirt(7.93, -46, 8, -30.4, -2.6), skirt(-8, -46, 8, -45.93, -2.6);
  }

  #banners() {
    const list = [];
    const hang = (x, y, z, turn) => list.push(new T.PlaneGeometry(0.9, 1.8).rotateY(turn).translate(x, y, z));
    for (const z of [-5.5, -0.2]) hang(-2.96, 1.85, z, Math.PI / 2), hang(2.96, 1.85, z, -Math.PI / 2);
    for (const x of [-4.2, 4.2]) hang(x, 1.85, -21.96, 0), hang(x, 1.85, -8.44, Math.PI);
    for (const x of [-2.2, 2.2]) hang(x, 0.1, -45.96, 0);
    for (const z of [-33, -43]) hang(-7.96, 0.1, z, Math.PI / 2), hang(7.96, 0.1, z, -Math.PI / 2);
    this.still.add(new T.Mesh(merge(list), this.cloth));
  }

  // The lamp hangs in the way of its own light, so none of it casts a shadow
  #lantern({ x, y, z, room }) {
    const g = new T.Group(), top = ROOMS.find((r) => r.id === room).ceiling;
    const frame = [box(-0.012, 0.2, -0.012, 0.012, top - y, 0.012), box(-0.13, 0.15, -0.13, 0.13, 0.2, 0.13), box(-0.08, 0.2, -0.08, 0.08, 0.26, 0.08), box(-0.12, -0.2, -0.12, 0.12, -0.16, 0.12)];
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) frame.push(box(a * 0.11 - 0.012, -0.16, b * 0.11 - 0.012, a * 0.11 + 0.012, 0.15, b * 0.11 + 0.012));
    const cage = new T.Mesh(merge(frame.map((f) => wrap(f, SIZE.iron))), this.made.iron);
    const glass = new T.Mesh(box(-0.085, -0.15, -0.085, 0.085, 0.13, 0.085), new T.MeshBasicMaterial({ color: new T.Color(1.9, 0.82, 0.2) }));
    const glow = new T.Sprite(new T.SpriteMaterial({ map: this.glow, color: 0xff9a45, blending: T.AdditiveBlending, depthWrite: false, opacity: 0.55 }));
    glow.scale.setScalar(1.5);
    g.add(cage, glass, glow);
    g.position.set(x, y, z);
    this.root.add(g);
    return { x, y, z, room, root: g, glass, glow };
  }

  #doors() {
    const at = (x, z, list, kind) => {
      const g = new T.Group().add(...(Array.isArray(kind) ? list.map((l, i) => new T.Mesh(l, kind[i])) : [new T.Mesh(merge(list), kind)]));
      g.position.set(x, 0, z);
      this.root.add(g);
      return g;
    };
    const { iron, wood, gold } = this.made, lay = (list, size) => merge(list.map((b) => wrap(b, size)));
    const slab = [box(-0.9, 0, -0.08, 0.9, DOORWAY + 0.05, 0.08)];
    for (const y of [0.25, 1.1, 1.95]) slab.push(box(-0.9, y, -0.11, 0.9, y + 0.14, 0.11));
    const vault = at(0, -22.2, [lay(slab, SIZE.iron), lay([box(-0.12, 1.24, -0.13, 0.12, 1.5, 0.13)], SIZE.gold)], [iron, gold]);
    const bars = [];
    for (let i = 0; i <= 7; i++) bars.push(box(-0.98 + i * 0.28 - 0.025, 0, -0.025, -0.98 + i * 0.28 + 0.025, DOORWAY + 0.05, 0.025));
    for (const y of [0.15, 0.85, 1.55, 2.2]) bars.push(box(-1, y, -0.035, 1, y + 0.07, 0.035));
    const gate = at(0, 3.2, bars.map((b) => wrap(b, SIZE.iron)), iron);
    // This one swings, so its hinge is its origin
    const barracks = at(7.2, -15.4, [lay([box(-0.05, 0, 0, 0.05, DOORWAY, 1.6)], SIZE.wood), lay([0.3, 1.7].map((y) => box(-0.07, y, 0, 0.07, y + 0.12, 1.5)), SIZE.iron)], [wood, iron]);
    return [
      { id: 'vault-door', root: vault, open: 0, move: (d, o) => { d.position.y = o * (DOORWAY - 0.05); } },
      { id: 'gate', root: gate, open: 0, move: (d, o) => { d.position.y = o * (DOORWAY - 0.05); } },
      { id: 'barracks', root: barracks, open: 0, move: (d, o) => { d.rotation.y = o * 1.75; } },
    ];
  }

  #outside() {
    const sky = new T.Mesh(new T.PlaneGeometry(15, 10), new T.MeshBasicMaterial({ map: night(), fog: false }));
    sky.rotation.y = Math.PI, sky.position.set(0, 2.6, 11);
    const snow = new T.Mesh(new T.PlaneGeometry(15, 7.7).rotateX(-Math.PI / 2), new T.MeshBasicMaterial({ map: field(), fog: false }));
    snow.position.set(0, -0.02, 7.2);
    this.root.add(sky, snow);
  }

  #shine(color, size) {
    const s = new T.Sprite(new T.SpriteMaterial({ map: this.glow, color, blending: T.AdditiveBlending, depthWrite: false, opacity: 0.5 }));
    s.scale.setScalar(size);
    return s;
  }

  #key() {
    const g = new T.Group(), parts = [new T.TorusGeometry(0.09, 0.022, 6, 14).translate(0, 0.2, 0), box(-0.018, -0.16, -0.018, 0.018, 0.12, 0.018), box(0, -0.15, -0.014, 0.09, -0.11, 0.014), box(0, -0.08, -0.014, 0.07, -0.045, 0.014)];
    g.add(new T.Mesh(merge(parts), this.made.gold), this.#shine(0xffc44d, 1.1));
    g.position.set(KEY.x, KEY.y + 0.32, KEY.z);
    this.root.add(g);
    return g;
  }

  #bandage({ x, z }) {
    const g = new T.Group(), linen = new T.MeshStandardMaterial({ color: 0xe8dcc2, roughness: 1 });
    this.materials.push(linen);
    const roll = (a, y, b, turn) => new T.CylinderGeometry(0.07, 0.07, 0.17, 10).rotateZ(Math.PI / 2).rotateY(turn).translate(a, y, b);
    g.add(new T.Mesh(merge([roll(-0.06, 0.07, 0, 0.3), roll(0.09, 0.07, 0.06, -0.5), roll(0.01, 0.19, 0.03, 0.9)]), linen), this.#shine(0x7dffb0, 0.8));
    g.position.set(x, ROOMS.find((r) => r.floor !== null && x > r.minX && x < r.maxX && z > r.minZ && z < r.maxZ).floor, z);
    this.root.add(g);
    return g;
  }

  /** What blocks light: walls and furniture once, and the parts that move every frame. */
  cast(shadows) {
    shadows.casts(this.still);
    for (const d of this.doors) shadows.casts(d.root, { moving: true });
  }

  /** Once per picture. `time` runs while the game does. */
  step(dt, time, game) {
    for (const d of this.doors) {
      const to = game.open.has(d.id) ? 1 : 0;
      if (d.open === to) continue;
      // A door that's back shut after a retry is simply shut
      d.open = to < d.open ? 0 : Math.min(1, d.open + dt / (d.id === 'barracks' ? 0.35 : 1.3));
      d.move(d.root, d.open * d.open * (3 - 2 * d.open));
    }
    this.key.visible = !game.key;
    this.key.rotation.y = time * 1.6;
    this.key.position.y = KEY.y + 0.34 + Math.sin(time * 2) * 0.03;
    this.bandages.forEach((b, i) => { b.visible = !game.bandages[i].taken; });
  }
}

// A round shape keeps its own wrap, scaled to about the same size as the flat ones
function pile2(put, kind, g) {
  const keep = g.attributes.uv.array.slice();
  put(kind, g);
  for (let i = 0; i < keep.length; i += 2) keep[i] *= 2;
  g.attributes.uv.array.set(keep);
}
