// A page with no browser behind it, for testing the engines in Node. Nothing gets drawn: it says yes to
// everything, so what's left to check is the numbers.

// A WebGL that says yes to everything
const numbers = { VERSION: 7938, SCISSOR_BOX: 3088, VIEWPORT: 2978, ACTIVE_UNIFORMS: 5, ACTIVE_ATTRIBUTES: 6 };
const answers = {
  isContextLost: () => false, getExtension: () => ({}), getShaderInfoLog: () => '', getProgramInfoLog: () => '', getContextAttributes: () => ({}), getError: () => 0, checkFramebufferStatus: () => 1,
  getParameter: (k) => (k === 7938 ? 'WebGL 2.0' : k === 3088 || k === 2978 ? [0, 0, 1600, 900] : 16384),
  getShaderPrecisionFormat: () => ({ precision: 23, rangeMin: 127, rangeMax: 127 }), getProgramParameter: (p, k) => (k === 5 || k === 6 ? 0 : 1),
};
const gl = () => new Proxy({ drawingBufferWidth: 1600, drawingBufferHeight: 900 }, { get: (t, k) => t[k] ?? numbers[k] ?? (/^[A-Z0-9_]+$/.test(String(k)) ? 1 : answers[k] ?? (() => ({}))) });
const brush = () => new Proxy({}, { get: (t, k) => t[k] ?? (() => (String(k).startsWith('create') ? { addColorStop() {} } : undefined)), set: (t, k, v) => (t[k] = v, true) });
export const canvas = (w = 1600, h = 900) => { const g = gl(); return { clientWidth: w, clientHeight: h, width: w, height: h, style: {}, getContext: () => g, getBoundingClientRect: () => ({ left: 0, top: 0, width: w, height: h }), addEventListener() {}, removeEventListener() {} }; };
Object.assign(globalThis, {
  self: globalThis, window: globalThis, innerWidth: 1600, innerHeight: 900, devicePixelRatio: 1, matchMedia: () => ({ matches: false }), addEventListener() {}, removeEventListener() {},
  requestAnimationFrame: () => 0, cancelAnimationFrame() {}, document: { addEventListener() {}, removeEventListener() {}, createElement: () => ({ width: 1, height: 1, style: {}, getContext: brush }) },
});

/** A page element that keeps its style, its words and its children. */
export const element = (parent = null) => {
  const el = {
    parent, style: {}, children: [], textContent: '', attributes: {},
    append(child) { el.children.push(child); child.parent = el; },
    remove() { if (el.parent) el.parent.children = el.parent.children.filter((c) => c !== el); },
    setAttribute(k, v) { el.attributes[k] = v; },
  };
  el.ownerDocument = { createElement: () => element() };
  return el;
};
