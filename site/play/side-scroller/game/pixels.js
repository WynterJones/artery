// All the art, painted once while the game loads. Swap any of these for a PNG of your own:
//   await stage.load('guard', './assets/guard.png')
// and keep the cell sizes at the bottom of each section, or change them to match your sheet.

import { write } from '../src/artery-lettering.js';

const INK = '#14101c';
export const HERO = { w: 32, h: 32, x: 15, y: 31 }; // cell size, and where the feet are in it
export const GUARD = { w: 60, h: 44, x: 26, y: 43 };

export const CLIPS = {
  hero: { idle: [0, 1, 2, 1], run: [3, 4, 5, 6, 7, 8, 9, 10], rise: [11], top: [12], fall: [13], wall: [14], dash: [15], climb: [16, 17], hurt: [18] },
  guard: { stand: [0, 1], walk: [2, 3, 4, 5, 6, 7], windup: [8, 9], lunge: [10], recover: [11], hurt: [12], down: [13] },
};

const PAINT = {
  k: INK, c: '#28505c', C: '#4b8a86', d: '#1b3543', s: '#e6b08a', S: '#b97a62', e: '#241726', r: '#b8343a', R: '#ee6a4c', b: '#6e4d45', B: '#f0c25e',
  a: '#4c4a68', A: '#8583a6', m: '#33314a', p: '#7d2b47', P: '#c44b5c', t: '#5d2740', T: '#8b3b50', x: '#0c0912',
};

const canvas = (w, h, paint) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  paint(c.getContext('2d'));
  return c;
};
const box = (g, color, x, y, w = 1, h = 1) => {
  g.fillStyle = color;
  g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
};
// The same numbers every time, so the art never changes between two visits
export const noise = (x, y = 0) => {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return n - Math.floor(n);
};
function typed(g, rows, x, y) {
  rows.forEach((row, dy) => [...row].forEach((c, dx) => PAINT[c] && box(g, PAINT[c], x + dx, y + dy)));
}
function line(g, color, x0, y0, x1, y1, thick = 1) {
  const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
  for (let i = 0; i <= n; i++) box(g, color, x0 + ((x1 - x0) * i) / n - (thick - 1) / 2, y0 + ((y1 - y0) * i) / n - (thick - 1) / 2, thick, thick);
}

// --- The hero ---

const HOOD = [
  '...kkkkk...',
  '..kccCCCk..',
  '.kccCCCCCk.',
  'kdccCkkkkk.',
  'kdcCkssssk.',
  'kdcCksesek.',
  'kdccksSssk.',
  '.kdcckkkk..',
];
const CLOAK = [
  '..kRRRRRk..',
  '.krrrRRrrk.',
  '.kdcCCccbk.',
  'kdccCCcbbk.',
  'kdccCCcbBk.',
  'kdcccccbbk.',
  'kkdcccccbk.',
  '.kkkkkkkk..',
];

function heroFrame(g, { bob = 0, lean = 0, feet, arm = [6, 1], tail = 0, up = 0 }) {
  const { x, y } = HERO, hip = y - 7 - up;
  const leg = ([fx, fy], near) => {
    line(g, INK, x + (near ? 1 : -1), hip, x + fx, y - 2 - fy, 4);
    line(g, near ? '#4a3f63' : '#332b48', x + (near ? 1 : -1), hip, x + fx, y - 2 - fy, 2);
    box(g, INK, x + fx - 2, y - 3 - fy, 6, 4);
    box(g, near ? '#8a5a3c' : '#5d3b2e', x + fx - 1, y - 2 - fy, 4, 2);
  };
  leg(feet[1], false);
  const top = y - 16 - up - bob, wave = (i) => Math.sin(tail * 1.7 + i * 1.2) * 1.4;
  for (let i = 1; i < 8; i++) {
    box(g, INK, x - 4 - i + lean, top + 1 + wave(i) * (i / 6) + i * 0.3, 2, 4);
    box(g, i < 5 ? '#ee6a4c' : '#b8343a', x - 4 - i + lean, top + 2 + wave(i) * (i / 6) + i * 0.3, 2, 2);
  }
  leg(feet[0], true);
  typed(g, CLOAK, x - 5 + lean * 0.5, top + 1);
  typed(g, HOOD, x - 5 + lean, top - 6);
  line(g, INK, x + 1, top + 5, x + arm[0], top + 5 + arm[1], 3);
  line(g, '#e6b08a', x + 2, top + 5, x + arm[0], top + 5 + arm[1], 1);
}

const heroSheet = () => {
  const stand = [[3, 0], [-3, 0]], frames = [];
  for (let i = 0; i < 3; i++) frames.push({ bob: [0, 0, -1][i], feet: stand, tail: i });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2, foot = (p) => [Math.cos(p) * 7, Math.max(0, Math.sin(p)) * 5];
    frames.push({ bob: Math.abs(Math.sin(a)) * 1.6, lean: 2, feet: [foot(a), foot(a + Math.PI)], arm: [5 - Math.cos(a) * 3, 1], tail: i });
  }
  frames.push({ up: 1, feet: [[4, 5], [-4, 0]], arm: [6, -4], tail: 2 });
  frames.push({ up: 1, feet: [[4, 4], [-4, 3]], arm: [7, -1], tail: 4 });
  frames.push({ up: 1, feet: [[3, 1], [-5, 4]], arm: [7, -5], tail: 6 });
  frames.push({ feet: [[4, 3], [2, -0]], lean: -1, arm: [5, -6], tail: 3 });
  frames.push({ feet: [[-6, 5], [-9, 6]], lean: 4, arm: [9, 1], tail: 1 });
  frames.push({ feet: [[2, 3], [-2, 0]], arm: [4, -7], tail: 1 });
  frames.push({ feet: [[2, 0], [-2, 3]], arm: [4, -4], tail: 2 });
  frames.push({ feet: [[6, 3], [2, 4]], lean: -3, arm: [6, -5], tail: 5 });
  return canvas(HERO.w * frames.length, HERO.h, (g) => frames.forEach((f, i) => {
    g.save();
    g.translate(i * HERO.w, 0);
    heroFrame(g, f);
    g.restore();
  }));
};

// --- The guards ---

const HELM = [
  '....pPPp....',
  '..ppPPPpp...',
  '..pkkkkkkk..',
  '..kmaAAAaak.',
  '.kmaAAAaaak.',
  '.kmaAkkkkkkk',
  '.kmaAkxxxxxk',
  '.kmaaakkkkk.',
  '..kmmaaaak..',
  '...kkkkkk...',
];
const PLATE = [
  '..kkkkkkkkk..',
  '.kmaAAkaaAak.',
  'kmaAAAkaaAAak',
  'kmaaakmaaakak',
  '.kkkmaAAAakk.',
  '..kmaAAaaak..',
  '..ktTTttttk..',
  '..ktTTttttk..',
  '..kttTttttk..',
  '..kttttktttk.',
  '..kkkkkkkkkk.',
];

function guardFrame(g, { bob = 0, lean = 0, feet, blade = [-1.15, 5, 2] }) {
  const { x, y } = GUARD, hip = y - 8, top = y - 18 - bob;
  const leg = ([fx, fy], near) => {
    line(g, INK, x + (near ? 2 : -2), hip, x + fx, y - 3 - fy, 5);
    line(g, near ? '#4c4a68' : '#33314a', x + (near ? 2 : -2), hip, x + fx, y - 3 - fy, 3);
    box(g, INK, x + fx - 3, y - 3 - fy, 8, 4);
    box(g, near ? '#8583a6' : '#4c4a68', x + fx - 2, y - 2 - fy, 6, 2);
  };
  leg(feet[1], false);
  leg(feet[0], true);
  typed(g, PLATE, x - 6 + lean * 0.5, top);
  typed(g, HELM, x - 5 + lean, top - 9);
  // A long blade on a wooden pole, held at an angle
  const [way, hx, hy] = blade, ax = x + hx + lean, ay = top + 5 + hy, cx = Math.cos(way), cy = Math.sin(way);
  line(g, INK, ax - cx * 7, ay - cy * 7, ax + cx * 20, ay + cy * 20, 3);
  line(g, '#8a5a3c', ax - cx * 7, ay - cy * 7, ax + cx * 11, ay + cy * 11, 1);
  line(g, INK, ax + cx * 11, ay + cy * 11, ax + cx * 21, ay + cy * 21, 5);
  line(g, '#aab4cc', ax + cx * 11, ay + cy * 11, ax + cx * 20, ay + cy * 20, 3);
  line(g, '#f2f5ff', ax + cx * 13, ay + cy * 13 - 1, ax + cx * 20, ay + cy * 20 - 1, 1);
  box(g, INK, ax - 2, ay - 2, 5, 5);
  box(g, '#8583a6', ax - 1, ay - 1, 3, 3);
}

const guardPoses = () => {
  const stand = [[4, 0], [-4, 0]], frames = [{ feet: stand }, { feet: stand, bob: -1 }];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2, foot = (p) => [Math.cos(p) * 6, Math.max(0, Math.sin(p)) * 3];
    frames.push({ bob: Math.abs(Math.sin(a)), feet: [foot(a), foot(a + Math.PI)], blade: [-1.15 + Math.sin(a) * 0.05, 5, 2] });
  }
  frames.push({ feet: [[6, 0], [-5, 0]], lean: -2, blade: [-2.3, -1, -3] });
  frames.push({ feet: [[7, 0], [-6, 0]], lean: -3, blade: [-2.45, -2, -3] });
  frames.push({ feet: [[10, 0], [-9, 0]], lean: 5, bob: -2, blade: [0.06, 8, 1] });
  frames.push({ feet: [[7, 0], [-6, 0]], lean: 3, bob: -1, blade: [0.75, 7, 2] });
  frames.push({ feet: [[3, 1], [-6, 3]], lean: -4, blade: [-0.5, 5, 0] });
  return frames;
};

/** Where the eyes and the tip of the blade are in each frame, from the feet. They glow, so the view draws them apart. */
export const GUARD_EYES = guardPoses().map(({ lean = 0, bob = 0 }) => ({ x: 3 + lean, y: -21 - bob }));
export const GUARD_TIP = guardPoses().map(({ lean = 0, bob = 0, blade = [-1.15, 5, 2] }) => (
  { x: blade[1] + lean + Math.cos(blade[0]) * 19, y: blade[2] - 13 - bob + Math.sin(blade[0]) * 19 }));

const guardSheet = () => canvas(GUARD.w * 14, GUARD.h, (g) => {
  guardPoses().forEach((f, i) => {
    g.save();
    g.translate(i * GUARD.w, 0);
    guardFrame(g, f);
    g.restore();
  });
  // The last frame is a guard lying down
  g.save();
  g.translate(13 * GUARD.w + GUARD.x, GUARD.h - 7);
  g.rotate(-Math.PI / 2);
  typed(g, PLATE, -6, -8);
  typed(g, HELM, -5, -17);
  g.restore();
  line(g, '#8a5a3c', 13 * GUARD.w + 18, GUARD.h - 2, 13 * GUARD.w + 48, GUARD.h - 2, 1);
  line(g, '#aab4cc', 13 * GUARD.w + 49, GUARD.h - 2, 13 * GUARD.w + 57, GUARD.h - 2, 2);
});

// --- Stone, one cell for each way a block can have neighbors ---

const THEMES = {
  yard: { deep: '#1d1b2b', stone: ['#474560', '#504e6a', '#3f3d57'], light: '#7b7a99', dark: '#2a283c', cap: '#5f7d58', capLight: '#a3c078', capDark: '#33503f' },
  cistern: { deep: '#17202b', stone: ['#3e4f5e', '#47596a', '#374655'], light: '#7e97a4', dark: '#212e3a', cap: '#6d8790', capLight: '#b7cdd0', capDark: '#3a5058' },
};
export const VARIANTS = 6;

function stoneCell(g, mask, v, t) {
  box(g, t.dark, 0, 0, 16, 16);
  for (let row = 0; row < 2; row++) {
    for (let n = -1; n < 2; n++) {
      const x = n * 8 + (row ? 4 : 0), split = x < 0 || x + 8 > 16; // a brick shared with the next cell always looks the same
      const tone = split ? 0 : Math.floor(noise(v * 7 + n, row) * 3);
      box(g, t.stone[tone], x, row * 8, 7, 7);
      box(g, t.light, x, row * 8, 7, 1);
      box(g, t.stone[2], x, row * 8 + 6, 7, 1);
      if (!split && noise(v, row * 3 + n) > 0.72) box(g, t.dark, x + 2 + Math.floor(noise(v, n) * 3), row * 8 + 3, 2, 1);
    }
  }
  if (v === 4) line(g, t.dark, 5, 2, 9, 12);
  if (mask === 15) return;
  const open = (bit) => !(mask & bit);
  if (open(8)) box(g, t.light, 0, 0, 1, 16);
  if (open(2)) {
    box(g, t.dark, 14, 0, 2, 16);
  }
  if (open(4)) {
    box(g, t.deep, 0, 14, 16, 2);
    for (let x = 0; x < 16; x += 3) if (noise(x, v + 9) > 0.55) box(g, t.capDark, x, 15 - Math.floor(noise(x, v) * 3), 1, 3);
  }
  if (open(1)) {
    box(g, t.capDark, 0, 0, 16, 5);
    box(g, t.cap, 0, 0, 16, 3);
    box(g, t.capLight, 0, 0, 16, 1);
    for (let x = 0; x < 16; x += 2) {
      const long = Math.floor(noise(x, v + 3) * 4);
      box(g, t.cap, x, 3, 1, long);
      box(g, t.capDark, x + 1, 3 + long, 1, 1);
    }
  }
}

const stoneSheet = (theme) => canvas(16 * 16, 16 * VARIANTS, (g) => {
  for (let v = 0; v < VARIANTS; v++) {
    for (let mask = 0; mask < 16; mask++) {
      const cell = canvas(16, 16, (c) => stoneCell(c, mask, v, THEMES[theme]));
      g.drawImage(cell, mask * 16, v * 16);
    }
  }
});

// Small pieces that sit on the grid: ledge, ladder, spikes, bars
const pieces = () => canvas(16 * 6, 16, (g) => {
  box(g, INK, 0, 0, 16, 6);
  box(g, '#8a5f43', 0, 0, 16, 4);
  box(g, '#c08d5c', 0, 0, 16, 1);
  box(g, '#5d3b2e', 5, 1, 1, 3);
  box(g, '#5d3b2e', 12, 1, 1, 3);
  box(g, '#4c4a68', 2, 4, 2, 4);
  box(g, '#4c4a68', 12, 4, 2, 4);
  for (const x of [18, 28]) {
    box(g, INK, x - 1, 0, 4, 16);
    box(g, '#8a5f43', x, 0, 2, 16);
    box(g, '#c08d5c', x, 0, 1, 16);
  }
  for (const y of [2, 7, 12]) {
    box(g, INK, 19, y, 10, 3);
    box(g, '#a8764e', 19, y, 10, 2);
  }
  for (let i = 0; i < 3; i++) {
    const x = 33 + i * 5;
    for (let y = 0; y < 11; y++) {
      const half = Math.floor(y / 4);
      box(g, INK, x + 1 - half, 5 + y, half * 2 + 3, 1);
      box(g, '#aab4cc', x + 2 - half, 5 + y, Math.max(1, half), 1);
      box(g, '#5f6584', x + 2, 5 + y, half + 1, 1);
    }
  }
  for (const x of [48, 53]) {
    box(g, INK, x, 0, 3, 16);
    box(g, '#7d819c', x, 0, 2, 16);
    box(g, '#c3c8de', x, 0, 1, 16);
  }
  box(g, INK, 47, 6, 10, 4);
  box(g, '#7d819c', 48, 7, 8, 2);
});

const lift = () => canvas(32, 12, (g) => {
  box(g, INK, 0, 0, 32, 8);
  box(g, '#5f6584', 1, 1, 30, 5);
  box(g, '#b9c0da', 1, 0, 30, 1);
  for (const x of [3, 27]) box(g, '#2a283c', x, 3, 2, 2);
  box(g, INK, 11, 6, 10, 6);
  box(g, '#59d0e6', 13, 7, 6, 3);
  box(g, '#d8fbff', 14, 7, 3, 1);
});

// --- Things standing around ---

const lampPost = () => canvas(18, 44, (g) => {
  box(g, INK, 7, 12, 4, 32);
  box(g, '#5f6584', 8, 12, 2, 31);
  box(g, '#aab4cc', 8, 12, 1, 31);
  box(g, INK, 4, 41, 10, 3);
  box(g, '#5f6584', 5, 42, 8, 1);
  box(g, INK, 3, 0, 12, 13);
  box(g, '#5f6584', 5, 1, 8, 2);
  box(g, '#ffd98a', 5, 4, 8, 7);
  box(g, '#fff6d8', 7, 5, 4, 5);
  box(g, INK, 8, 4, 1, 7);
});
const torch = () => canvas(10, 16, (g) => {
  box(g, INK, 2, 5, 6, 5);
  box(g, '#8a5f43', 3, 6, 4, 3);
  box(g, INK, 3, 9, 4, 7);
  box(g, '#c08d5c', 4, 9, 2, 6);
});
const brazier = () => canvas(48, 24, (g) => {
  for (const [x, coals] of [[0, '#3a3348'], [24, '#ff9a3c']]) {
    box(g, INK, x + 3, 5, 18, 8);
    box(g, '#6a5a5c', x + 4, 6, 16, 5);
    box(g, '#a9927c', x + 4, 6, 16, 1);
    box(g, coals, x + 6, 4, 12, 3);
    if (x) box(g, '#ffe7a3', x + 9, 4, 5, 1);
    box(g, INK, x + 9, 12, 6, 9);
    box(g, '#6a5a5c', x + 10, 12, 3, 9);
    box(g, INK, x + 5, 20, 14, 4);
    box(g, '#6a5a5c', x + 6, 21, 12, 2);
  }
});
const flames = () => canvas(12 * 4, 16, (g) => {
  for (let f = 0; f < 4; f++) {
    for (let y = 0; y < 15; y++) {
      const part = y / 15, wide = Math.sin(Math.min(1, part * 1.25) * Math.PI * 0.62) * 5.2, off = Math.sin(f * 1.6 + y * 0.55) * (1 - part) * 2.4;
      box(g, '#f0632c', f * 12 + 6 - wide + off, y, wide * 2, 1);
      if (part > 0.35) box(g, '#ffb347', f * 12 + 6 - wide * 0.62 + off, y, wide * 1.24, 1);
      if (part > 0.6) box(g, '#fff0b8', f * 12 + 6 - wide * 0.32 + off, y, wide * 0.64, 1);
    }
  }
});
const coin = () => canvas(9 * 6, 9, (g) => {
  [7, 5, 3, 1, 3, 5].forEach((w, i) => {
    const x = i * 9 + (9 - w) / 2;
    box(g, INK, x - 1, 1, w + 2, 7);
    box(g, INK, x, 0, w, 9);
    box(g, '#e0962f', x, 1, w, 7);
    box(g, '#ffd766', x, 1, Math.max(1, w - 2), 6);
    if (w > 3) box(g, '#fff3bd', x + 1, 2, 1, 4);
  });
});
const door = () => canvas(30, 38, (g) => {
  box(g, INK, 1, 6, 28, 32);
  box(g, INK, 5, 1, 20, 8);
  box(g, '#6a6880', 3, 8, 4, 30);
  box(g, '#6a6880', 23, 8, 4, 30);
  box(g, '#6a6880', 6, 3, 18, 5);
  box(g, '#a3a1bd', 6, 3, 18, 1);
  for (let y = 12; y < 38; y += 6) {
    box(g, INK, 3, y, 4, 1);
    box(g, INK, 23, y, 4, 1);
  }
  box(g, '#ffca78', 8, 9, 14, 29);
  box(g, '#ffe9b5', 11, 13, 8, 25);
});
const marks = () => canvas(18, 11, (g) => {
  for (const [x, c, sign] of [[2, '#ffd766', '?'], [12, '#ff5a45', '!']]) {
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) write(g, sign, x + dx, 2 + dy, INK);
    write(g, sign, x, 2, c);
  }
});
const spot = () => canvas(4, 4, (g) => box(g, '#fff', 0, 0, 4, 4));
const lantern = () => canvas(7, 9, (g) => {
  box(g, INK, 0, 2, 7, 7);
  box(g, INK, 2, 0, 3, 3);
  box(g, '#ffd98a', 1, 3, 5, 5);
  box(g, '#fffbe0', 2, 4, 3, 3);
});

// A round clump of leaves: dark all round, lit from the top left, with a few leaves picked out
const LEAF = ['#17242b', '#29433f', '#40635a', '#6f9468'];
function clump(g, x, y, r, seed) {
  const disc = (c, cx, cy, n) => {
    for (let d = -n; d <= n; d++) {
      const half = Math.round(Math.sqrt(n * n - d * d) + noise(seed + d, cx) * 1.6 - 0.8);
      if (half > 0) box(g, c, Math.round(cx) - half, Math.round(cy) + d, half * 2 + 1, 1);
    }
  };
  disc(LEAF[0], x, y, r);
  disc(LEAF[1], x, y - 1, r - 1);
  disc(LEAF[2], x - r * 0.22, y - r * 0.32, Math.round(r * 0.58));
  for (let i = 0; i < r * 2.4; i++) {
    const a = noise(seed, i) * Math.PI * 2, d = Math.sqrt(noise(seed + 5, i)) * (r - 2), lx = Math.cos(a) * d, ly = Math.sin(a) * d;
    box(g, lx + ly < -r * 0.25 ? LEAF[3] : lx + ly > r * 0.5 ? LEAF[0] : LEAF[2], x + lx, y + ly, 2, 1);
  }
}
const props = {
  tree: () => canvas(76, 98, (g) => {
    line(g, INK, 38, 98, 36, 40, 7);
    line(g, '#4a3340', 38, 98, 36, 40, 5);
    line(g, '#7a5548', 36, 98, 34, 40, 1);
    line(g, INK, 37, 62, 54, 46, 4);
    line(g, '#4a3340', 37, 61, 54, 45, 2);
    for (const [x, y, r] of [[18, 46, 11], [57, 45, 12], [38, 48, 11], [14, 34, 11], [62, 32, 11], [28, 36, 14], [48, 34, 14], [24, 21, 12], [50, 20, 13], [37, 14, 12]]) clump(g, x, y, r, x * 3 + y);
  }),
  bush: () => canvas(36, 18, (g) => {
    for (const [x, y, r] of [[8, 12, 7], [28, 12, 7], [18, 9, 9]]) clump(g, x, y, r, x + 40);
  }),
  fence: () => canvas(48, 22, (g) => {
    for (let x = 2; x < 48; x += 9) {
      const h = 17 + noise(x) * 4;
      box(g, INK, x - 1, 21 - h, 5, h + 1);
      box(g, '#6b4a42', x, 22 - h, 3, h);
      box(g, '#a0755a', x, 22 - h, 1, h);
    }
    for (const y of [8, 15]) {
      box(g, INK, 0, y - 1, 48, 4);
      box(g, '#6b4a42', 0, y, 48, 2);
    }
  }),
  stone: () => canvas(20, 22, (g) => {
    box(g, INK, 1, 3, 18, 19);
    box(g, INK, 4, 0, 12, 5);
    box(g, '#5c5f78', 3, 4, 14, 18);
    box(g, '#5c5f78', 5, 2, 10, 4);
    box(g, '#9498b4', 4, 3, 1, 18);
    box(g, '#33354a', 8, 8, 4, 1);
    box(g, '#33354a', 9, 6, 2, 7);
  }),
  barrel: () => canvas(18, 20, (g) => {
    box(g, INK, 0, 1, 18, 19);
    box(g, '#7b5140', 1, 1, 16, 18);
    box(g, '#a8764e', 3, 1, 3, 18);
    for (const y of [4, 14]) box(g, '#5f6584', 0, y, 18, 2);
  }),
  crate: () => canvas(20, 20, (g) => {
    box(g, INK, 0, 0, 20, 20);
    box(g, '#7b5140', 1, 1, 18, 18);
    box(g, '#a8764e', 1, 1, 18, 2);
    line(g, '#4a2f2c', 3, 4, 16, 17, 2);
    box(g, '#a8764e', 1, 16, 18, 2);
  }),
  pillar: () => canvas(26, 96, (g) => {
    box(g, INK, 0, 0, 26, 96);
    box(g, '#41515f', 4, 0, 18, 96);
    box(g, '#71879a', 5, 0, 3, 96);
    box(g, '#2a3743', 17, 0, 5, 96);
    for (const y of [0, 86]) {
      box(g, '#566b7b', 1, y, 24, 10);
      box(g, '#8ba2b2', 1, y, 24, 2);
    }
    for (let y = 18; y < 86; y += 17) box(g, '#1c2630', 4, y, 18, 1);
  }),
  arch: () => canvas(58, 70, (g) => {
    for (let y = 0; y < 70; y++) {
      const half = y < 26 ? Math.sqrt(Math.max(0, 1 - ((26 - y) / 26) ** 2)) * 26 : 26;
      box(g, '#516675', 29 - half - 3, y, half * 2 + 6, 1);
      box(g, '#0d141b', 29 - half, y, half * 2, 1);
    }
    for (let y = 30; y < 70; y += 8) box(g, '#2a3743', 0, y, 58, 1);
    for (let x = 12; x < 50; x += 9) box(g, '#26323d', x, 8, 2, 62);
  }),
  chain: () => canvas(5, 60, (g) => {
    for (let y = 0; y < 60; y += 5) {
      box(g, INK, 0, y, 5, 5);
      box(g, '#7d819c', 1, y, 3, 4);
      box(g, INK, 2, y + 1, 1, 2);
    }
  }),
};

// --- What's behind ---

const backWall = () => canvas(64, 64, (g) => {
  box(g, '#141c25', 0, 0, 64, 64);
  for (let row = 0; row < 8; row++) {
    for (let n = 0; n < 5; n++) {
      const x = n * 16 - (row % 2 ? 8 : 0), wrap = (x + 64) % 64, k = noise(wrap, row);
      box(g, ['#2b3743', '#303d4a', '#273240'][Math.floor(k * 3)], x, row * 8, 15, 7);
      box(g, '#465766', x, row * 8, 15, 1);
      if (k > 0.8) box(g, '#38504a', x + 3, row * 8 + 3, 7, 3);
    }
  }
});
const sky = () => canvas(1, 24, (g) => {
  const at = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
  for (let y = 0; y < 24; y++) box(g, `rgb(${at([13, 15, 38], [72, 63, 104], (y / 23) ** 1.4).join(' ')})`, 0, y);
});
const stars = () => canvas(160, 110, (g) => {
  for (let i = 0; i < 46; i++) box(g, i % 6 ? '#7d84b8' : '#e7ecff', noise(i, 5) * 160, noise(i, 6) * 110);
});
const moon = () => canvas(44, 44, (g) => {
  for (let y = 0; y < 44; y++) for (let x = 0; x < 44; x++) {
    const d = Math.hypot(x - 21.5, y - 21.5);
    if (d < 18) box(g, noise(Math.floor(x / 5), Math.floor(y / 4)) > 0.8 ? '#c9cbe4' : d > 16 ? '#dfe1f3' : '#f5f4ff', x, y);
  }
});
const clouds = () => canvas(200, 60, (g) => {
  for (let i = 0; i < 40; i++) {
    const w = 20 + noise(i, 3) * 44, x = noise(i, 1) * 200, y = 16 + noise(i, 2) * 30;
    for (const wrap of [0, -200]) {
      box(g, '#343158', x + wrap, y, w, 7);
      box(g, '#46426d', x + wrap + 3, y, w - 9, 2);
    }
  }
});
const far = () => canvas(320, 130, (g) => {
  const c = '#292a4c';
  for (let x = 0; x < 320; x++) box(g, c, x, 92 - Math.sin((x / 320) * Math.PI * 2) * 12 - Math.sin((x / 320) * Math.PI * 6) * 4, 1, 60);
  for (const [x, w, h] of [[120, 30, 66], [158, 18, 92], [180, 42, 58], [228, 14, 78]]) {
    box(g, c, x, 118 - h, w, h);
    for (let i = 0; i < w; i += 6) box(g, c, x + i, 114 - h, 3, 4);
    if (w < 20) for (let i = 0; i < 12; i++) box(g, c, x + i * (w / 24), 118 - h - i, w - i * (w / 12), 1);
  }
  for (const [x, y] of [[132, 66], [166, 44], [166, 60], [196, 74], [208, 74], [234, 54]]) box(g, '#ffc873', x, y, 2, 4);
});
const woods = () => canvas(256, 120, (g) => {
  for (let i = 0; i < 30; i++) {
    const x = i * 8.6, h = 46 + noise(i, 7) * 50, c = i % 2 ? '#1a1d38' : '#202342';
    for (let y = 0; y < h; y++) {
      const half = 1 + ((y % 14) / 14) * 5 + (y / h) * 9;
      for (const wrap of [0, -256, 256]) box(g, c, x + wrap - half, 120 - h + y, half * 2, 1);
    }
  }
  box(g, '#1a1d38', 0, 108, 256, 12);
});
const fern = () => canvas(80, 46, (g) => {
  for (let i = 0; i < 15; i++) {
    const x = 6 + i * 4.8, h = 14 + noise(i, 9) * 30, lean = (noise(i, 8) - 0.5) * 22;
    for (let y = 0; y < h; y++) box(g, '#0a0a14', x + lean * (y / h) ** 2, 46 - y, 3 - (y / h) * 2, 1);
  }
});

/** Paint everything and hand it to the stage. */
export function paintAll(stage) {
  const art = {
    hero: heroSheet, guard: guardSheet, yard: () => stoneSheet('yard'), cistern: () => stoneSheet('cistern'), pieces, lift, lampPost, torch, brazier,
    flames, coin, door, marks, spot, lantern, backWall, sky, stars, moon, clouds, far, woods, fern, ...props,
  };
  for (const [key, paint] of Object.entries(art)) stage.addImage(key, paint());
}

// --- For the HUD and the buttons ---

const HEART = ['.kk.kk.', 'kRRkRrk', 'kRRRrrk', 'krRrrrk', '.krrrk.', '..krk..', '...k...'];
export function icons() {
  return canvas(40, 10, (g) => {
    typed(g, HEART, 0, 1);
    typed(g, HEART.map((r) => r.replace(/[rR]/g, 'm')), 10, 1);
    g.drawImage(coin(), 0, 0, 9, 9, 20, 0, 9, 9);
    g.drawImage(flames(), 0, 3, 12, 13, 30, 0, 9, 10);
  });
}
