// A 5 by 7 pixel font, drawn from numbers so there's no font file to load. Each letter is five
// columns, left to right, and each column is seven pixels, top first.
const GLYPHS = {
  A: '7c1211127c', B: '7f49494936', C: '3e41414122', D: '7f4141413e', E: '7f49494941', F: '7f09090901', G: '3e41415173',
  H: '7f0808087f', I: '417f41', J: '2040413f01', K: '7f08142241', L: '7f40404040', M: '7f021c027f', N: '7f0408107f', O: '3e4141413e',
  P: '7f09090906', Q: '3e4151215e', R: '7f09192946', S: '2649494932', T: '01017f0101', U: '3f4040403f', V: '1f2040201f', W: '3f4038403f',
  X: '6314081463', Y: '0304780403', Z: '6151494543', 0: '3e5149453e', 1: '427f40', 2: '7249494946', 3: '2141494d33', 4: '1814127f10',
  5: '2745454539', 6: '3c4a494931', 7: '4121110907', 8: '3649494936', 9: '464949291e', '.': '6060', ',': '805030', '!': '5f', '?': '0201590906',
  "'": '0503', '-': '08080808', ':': '3636', '/': '2010080402', '+': '08083e0808', '(': '1c2241', ')': '41221c', '%': '2313086462', ' ': '000000',
  '&': '3649552250', '"': '070007', '#': '147f147f14', '@': '324979413e', $: '242a7f2a12', '*': '14083e0814', '=': '14141414', _: '40404040',
  ';': '805636', '<': '081422', '>': '221408', '[': '7f4141', ']': '41417f',
};
// Curly quotes and long dashes become plain ones, and an accent is left off its letter
const plain = (text) => text.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/…/g, '...').normalize('NFD').replace(/\p{M}/gu, '').toUpperCase();
const TALL = 8;

const columns = (text) => {
  const out = [];
  for (const c of plain(text)) {
    const hex = GLYPHS[c] || GLYPHS['?'];
    for (let i = 0; i < hex.length; i += 2) out.push(parseInt(hex.slice(i, i + 2), 16));
    out.push(0);
  }
  out.pop();
  return out;
};

export const widthOf = (text) => columns(text).length;

/** Draw text on a canvas with its top left at `x, y`. */
export function write(g, text, x, y, color = '#fff') {
  g.fillStyle = color;
  columns(text).forEach((bits, cx) => {
    for (let cy = 0; cy < TALL; cy++) if (bits & (1 << cy)) g.fillRect(x + cx, y + cy, 1, 1);
  });
}

const kept = new Map();

// Break a line between words so none of it is wider than `most` pixels of the art
function wrap(text, most) {
  const lines = [''];
  for (const word of text.split(' ')) {
    const longer = `${lines[lines.length - 1]} ${word}`.trim();
    if (widthOf(longer) <= most || !lines[lines.length - 1]) lines[lines.length - 1] = longer;
    else lines.push(word);
  }
  return lines;
}

/** Put pixel letters in a button or a line of text. Screen readers and tests still get the words. */
export function label(el, text, most = innerWidth > 700 ? 300 : Math.floor((innerWidth - 40) / 2)) {
  const id = `${most} ${text}`;
  if (el.dataset.says === id) return;
  el.dataset.says = id;
  let url = kept.get(id);
  if (!url) {
    const c = document.createElement('canvas'), lines = wrap(text, most), row = TALL + 4;
    c.width = Math.max(1, ...lines.map(widthOf));
    c.height = lines.length * row - 4;
    lines.forEach((line, i) => write(c.getContext('2d'), line, Math.round((c.width - widthOf(line)) / 2), i * row));
    kept.set(id, url = { src: c.toDataURL(), w: c.width, h: c.height });
  }
  const words = document.createElement('span'), face = document.createElement('i');
  words.className = 'words';
  words.textContent = text;
  face.className = 'letters';
  face.setAttribute('aria-hidden', 'true');
  face.style.setProperty('--src', `url(${url.src})`);
  face.style.setProperty('--w', url.w);
  face.style.setProperty('--h', url.h);
  el.replaceChildren(words, face);
}

/** A title in big shaded letters with a dark edge, as a canvas. */
export function logo(text, { top = '#ffe9b0', low = '#e0893f', edge = '#1a1322', shade = '#5b2433' } = {}) {
  const lines = text.toUpperCase().split('\n'), w = Math.max(...lines.map(widthOf)) + 4, row = TALL + 3;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = lines.length * row + 2;
  const g = c.getContext('2d');
  lines.forEach((line, i) => {
    const x = Math.round((w - widthOf(line)) / 2), y = i * row + 1;
    for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [1, 1], [-1, 1], [0, 2], [1, 2], [-1, 2], [-1, -1], [1, -1]]) write(g, line, x + dx, y + dy, edge);
    write(g, line, x, y + 1, shade);
    write(g, line, x, y, low);
    g.save();
    g.beginPath();
    g.rect(0, y, w, 4);
    g.clip();
    write(g, line, x, y, top);
    g.restore();
  });
  return c;
}

/** The wooden plate behind each button, as a border image for the page. */
export function plate(lit) {
  const c = document.createElement('canvas'), g = c.getContext('2d');
  c.width = c.height = 24;
  const box = (color, x, y, w = 1, h = 1) => { g.fillStyle = color; g.fillRect(x, y, w, h); };
  box('#14101c', 1, 0, 22, 24);
  box('#14101c', 0, 1, 24, 22);
  box(lit ? '#ffd98a' : '#8a5f43', 1, 1, 22, 21);
  box(lit ? '#9c4a35' : '#4b3038', 3, 3, 18, 17);
  box(lit ? '#b85c3e' : '#5d3d40', 3, 3, 18, 2);
  box(lit ? '#e0893f' : '#5d3b2e', 1, 20, 22, 2);
  for (const [x, y] of [[2, 2], [21, 2], [2, 20], [21, 20]]) box('#fff0c4', x, y);
  return c;
}

/** Dress the page: the button plates, and the game's name in big letters. */
export function dress(name, title, colors) {
  const root = document.documentElement.style, big = logo(title, colors);
  root.setProperty('--plate', `url(${plate(false).toDataURL()})`);
  root.setProperty('--plate-lit', `url(${plate(true).toDataURL()})`);
  big.id = 'logo';
  big.setAttribute('aria-hidden', 'true');
  name.append(big);
}
