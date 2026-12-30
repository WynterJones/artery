// Artery Engine — Shared Kit for the In-World HTML Panel Checks (`html-panel-kit.mjs`)
// A reporter, column-major 4x4 helpers, and fakes for the canvas, the WebGL2 context, the overlay
// DOM, the frame clock and MutationObserver. The fakes record what `ArteryHtmlPanel` asks of them
// and fail the way the real ones do (a lost context hands out null objects, `moveBefore` refuses a
// loose node, a hidden element has no snapshot).

export function createReporter() {
  let failures = 0;
  let passes = 0;

  function check(name, ok, detail = '') {
    if (ok) {
      passes++;
      console.log(`PASS ${name}`);
    } else {
      failures++;
      console.error(`FAIL ${name}${detail ? `: ${detail}` : ''}`);
    }
  }

  // Fake DOM nodes point at each other, so describe objects by name instead of serialising them.
  function describe(value) {
    if (value === null || typeof value !== 'object') return JSON.stringify(value);
    return `[${value.kind || 'object'} ${value.id ?? '?'}]`;
  }

  function eq(name, actual, expected) {
    check(name, actual === expected, actual === expected ? '' : `expected ${describe(expected)}, got ${describe(actual)}`);
  }

  function finish(title, covered) {
    if (failures > 0) {
      console.error(`\n${title} FAILED: ${failures} of ${passes + failures} checks.`);
      process.exit(1);
    }
    console.log(`\n${title} PASSED: ${passes} checks (${covered}).`);
  }

  return { check, eq, finish };
}

// ---------------------------------------------------------------- column-major 4x4 helpers
export function mul(a, b) {
  const out = new Float64Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) sum += a[k * 4 + r] * b[c * 4 + k];
      out[c * 4 + r] = sum;
    }
  }
  return out;
}
export const translate = (x, y, z) => new Float64Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]);
export const scale = (x, y, z) => new Float64Array([x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1]);
export function rotateY(a) {
  const c = Math.cos(a);
  const s = Math.sin(a);
  return new Float64Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]);
}
export function perspective(fovy, aspect, near, far) {
  const f = 1 / Math.tan(fovy / 2);
  const out = new Float64Array(16);
  out[0] = f / aspect;
  out[5] = f;
  out[10] = (far + near) / (near - far);
  out[11] = -1;
  out[14] = (2 * far * near) / (near - far);
  return out;
}
export function apply(m, x, y, z, w) {
  return [
    m[0] * x + m[4] * y + m[8] * z + m[12] * w,
    m[1] * x + m[5] * y + m[9] * z + m[13] * w,
    m[2] * x + m[6] * y + m[10] * z + m[14] * w,
    m[3] * x + m[7] * y + m[11] * z + m[15] * w,
  ];
}
export const deg = (d) => (d * Math.PI) / 180;

// The matrix exactly as the HTML-in-Canvas docs build it with DOMMatrix:
//   toGLModel            = scale(1/w, -1/h, 1/h) · translate(-w/2, -h/2)
//   clipToCanvasViewport = translate(cw/2, ch/2) · scale(cw/2, -ch/2, ch/2)
//   canvasTransform      = clipToCanvasViewport · mvp · toGLModel
export function referenceTransform(mvp, w, h, cw, ch) {
  const toGLModel = mul(scale(1 / w, -1 / h, 1 / h), translate(-w / 2, -h / 2, 0));
  const clipToCanvas = mul(translate(cw / 2, ch / 2, 0), scale(cw / 2, -ch / 2, ch / 2));
  return mul(clipToCanvas, mul(mvp, toGLModel));
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// The camera sits at the origin looking down -Z. The panel is a w by h quad at (x, y, z), turned by yaw.
export function sceneMvp(yawDeg, { z = -3, x = 0, y = 0, w = 1.5, h = 1, aspect = 1.5 } = {}) {
  const vp = perspective(deg(50), aspect, 0.1, 100);
  return mul(vp, mul(translate(x, y, z), mul(rotateY(deg(yawDeg)), scale(w, h, 1))));
}

// ---------------------------------------------------------------- fakes
// The panel reads the clock only while it waits on the browser. The checks move it by hand.
export function installClock(start = 1000) {
  const clock = { now: start };
  Object.defineProperty(globalThis, 'performance', { value: { now: () => clock.now }, configurable: true, writable: true });
  return clock;
}

export function installMutationObserver() {
  const made = [];
  globalThis.MutationObserver = class {
    constructor(callback) {
      this.callback = callback;
      this.targets = new Map();
      made.push(this);
    }
    observe(target, options) {
      this.targets.set(target, options);
    }
    disconnect() {
      this.targets.clear();
    }
  };
  return made;
}

export function fakeDocument(mode) {
  const doc = {
    body: { kind: 'node', id: 'body' },
    activeElement: null,
    visibilityState: 'visible',
    createElement() {
      const attrs = new Map();
      const canvas = {
        setAttribute: (k, v) => attrs.set(k, String(v)),
        getAttribute: (k) => (attrs.has(k) ? attrs.get(k) : null),
      };
      if (mode === 'supported') {
        Object.defineProperty(canvas, 'content', { get: () => (attrs.get('content') === 'drawable' ? 'drawable' : 'fallback') });
      } else if (mode === 'fallback-only') {
        Object.defineProperty(canvas, 'content', { get: () => 'fallback' });
      }
      return canvas;
    },
  };
  doc.activeElement = doc.body;
  return doc;
}

function fakeNode(kind, id, extra) {
  const node = {
    kind,
    id,
    parentNode: null,
    children: [],
    get nextSibling() {
      const parent = node.parentNode;
      return parent ? parent.children[parent.children.indexOf(node) + 1] || null : null;
    },
    contains(other) {
      for (let at = other; at; at = at.parentNode) if (at === node) return true;
      return false;
    },
  };
  return Object.assign(node, extra);
}

// Gives a fake node the three ways a child can arrive. `moveBefore` is the one that keeps focus.
function makeParent(node, calls, atomicMove) {
  const place = (child, ref) => {
    // Like the DOM: the node to insert before has to be a child of this parent.
    if (ref && ref.parentNode !== node) throw new Error('NotFoundError: the reference node is not a child of this node.');
    if (child.parentNode) child.parentNode.children.splice(child.parentNode.children.indexOf(child), 1);
    const at = ref ? node.children.indexOf(ref) : -1;
    node.children.splice(at < 0 ? node.children.length : at, 0, child);
    child.parentNode = node;
  };
  node.removeChild = (child) => {
    node.children.splice(node.children.indexOf(child), 1);
    child.parentNode = null;
  };
  node.insertBefore = (child, ref) => {
    calls.inserts++;
    place(child, ref);
    return child;
  };
  node.appendChild = (child) => node.insertBefore(child, null);
  if (atomicMove) {
    node.moveBefore = (child, ref) => {
      if (!child.parentNode) throw new Error('HierarchyRequestError: the node is not in the document.');
      calls.moves++;
      place(child, ref);
    };
  }
  return node;
}

// One canvas with a WebGL2 context, one overlay holding the terminal element and a sibling.
// Options: `size` (the snapshot the browser reports), `maxTexture`, `atomicMove` (false models a
// browser without `moveBefore`), `loose` (the element starts with no parent).
export function makeHost({ size = { width: 300, height: 200 }, maxTexture = 4096, atomicMove = true, loose = false } = {}) {
  const calls = { requestPaint: 0, update: [], clear: 0, texImage2D: [], upload: [], deleted: 0, created: 0, draws: 0, inserts: 0, moves: 0, focus: [], visibility: null };
  const listeners = new Map();
  const attrs = new Map();
  const canvas = makeParent(
    fakeNode('canvas', 'stage', {
      width: 600,
      height: 400,
      clientWidth: 600,
      clientHeight: 400,
      size,
      throwOnSize: false,
      setAttribute: (k, v) => attrs.set(k, String(v)),
      getAttribute: (k) => (attrs.has(k) ? attrs.get(k) : null),
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, new Set());
        listeners.get(type).add(fn);
      },
      removeEventListener(type, fn) {
        if (listeners.has(type)) listeners.get(type).delete(fn);
      },
      dispatch(type, event = {}) {
        for (const fn of [...(listeners.get(type) || [])]) fn(event);
      },
      listenerCount: (type) => (listeners.get(type) || new Set()).size,
      requestPaint() {
        calls.requestPaint++;
      },
      getElementImageDefaultSize() {
        if (canvas.throwOnSize) {
          const err = new Error('No cached paint record for element.');
          err.name = 'InvalidStateError';
          throw err;
        }
        return { width: canvas.size.width, height: canvas.size.height };
      },
      updateElementGeometry(element, options) {
        calls.update.push({ element, options, transform: options.canvasTransform, copy: { ...options.canvasTransform }, preserve: options.preserveHitTestOrder === true });
      },
      clearElementGeometry(element) {
        // Chrome 159 throws for an element that is not in this canvas any more.
        if (element.parentNode !== canvas) throw new Error("InvalidStateError: clearElementGeometry can only be called on an element's nearest ancestor <canvas>.");
        calls.clear++;
      },
    }),
    calls,
    atomicMove,
  );
  Object.defineProperty(canvas, 'content', { get: () => (attrs.get('content') === 'drawable' ? 'drawable' : 'fallback') });

  let nextId = 1;
  const state = { texture: null, program: null, vao: null, buffer: null, flipY: false, premultiply: false, lost: false };
  // A lost context hands out null and ignores every call, except the ones that need a real object.
  const make = (kind) => {
    if (state.lost) return null;
    calls.created++;
    return { kind, id: nextId++ };
  };
  const gl = {
    canvas,
    state,
    TEXTURE_2D: 0x0de1,
    TEXTURE_BINDING_2D: 0x8069,
    CURRENT_PROGRAM: 0x8b8d,
    VERTEX_ARRAY_BINDING: 0x85b5,
    ARRAY_BUFFER_BINDING: 0x8894,
    ARRAY_BUFFER: 0x8892,
    UNPACK_FLIP_Y_WEBGL: 0x9240,
    UNPACK_PREMULTIPLY_ALPHA_WEBGL: 0x9241,
    MAX_TEXTURE_SIZE: 0x0d33,
    RGBA8: 0x8058,
    SRGB8_ALPHA8: 0x8c43,
    RGBA: 0x1908,
    UNSIGNED_BYTE: 0x1401,
    LINK_STATUS: 0x8b82,
    getParameter(p) {
      if (state.lost) return null;
      if (p === gl.TEXTURE_BINDING_2D) return state.texture;
      if (p === gl.CURRENT_PROGRAM) return state.program;
      if (p === gl.VERTEX_ARRAY_BINDING) return state.vao;
      if (p === gl.ARRAY_BUFFER_BINDING) return state.buffer;
      if (p === gl.UNPACK_FLIP_Y_WEBGL) return state.flipY;
      if (p === gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL) return state.premultiply;
      if (p === gl.MAX_TEXTURE_SIZE) return maxTexture;
      return null;
    },
    pixelStorei(p, v) {
      if (p === gl.UNPACK_FLIP_Y_WEBGL) state.flipY = !!v;
      if (p === gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL) state.premultiply = !!v;
    },
    createTexture: () => make('texture'),
    bindTexture: (_t, tex) => {
      state.texture = tex;
    },
    texParameteri() {},
    texImage2D(_target, _level, format, w, h) {
      calls.texImage2D.push({ format, w, h, texture: state.texture });
    },
    texElementSubImage2D(_target, _level, _x, _y, element) {
      if (gl.throwOnUpload) throw new Error('No cached paint record for element.');
      calls.upload.push({ element, texture: state.texture, flipY: state.flipY, premultiply: state.premultiply });
    },
    createShader: () => make('shader'),
    shaderSource(shader) {
      // The real call takes no null: this is what used to throw out of the constructor.
      if (!shader) throw new TypeError("Failed to execute 'shaderSource' on 'WebGL2RenderingContext': parameter 1 is not of type 'WebGLShader'.");
    },
    compileShader() {},
    deleteShader() {},
    createProgram: () => make('program'),
    attachShader() {},
    linkProgram() {},
    getProgramParameter: () => true,
    getProgramInfoLog: () => '',
    getUniformLocation: (_p, name) => ({ name }),
    useProgram: (p) => {
      state.program = p;
    },
    uniform1i() {},
    uniform1f() {},
    uniformMatrix4fv() {},
    createVertexArray: () => make('vao'),
    bindVertexArray: (v) => {
      state.vao = v;
    },
    createBuffer: () => make('buffer'),
    bindBuffer: (_t, b) => {
      state.buffer = b;
    },
    bufferData() {},
    enableVertexAttribArray() {},
    vertexAttribPointer() {},
    activeTexture() {},
    enable() {},
    blendFunc() {},
    drawArrays() {
      calls.draws++;
    },
    deleteTexture() {
      calls.deleted++;
    },
    deleteProgram() {
      calls.deleted++;
    },
    deleteVertexArray() {
      calls.deleted++;
    },
    deleteBuffer() {
      calls.deleted++;
    },
    isContextLost: () => state.lost,
  };

  const doc = fakeDocument('supported');
  const overlay = makeParent(fakeNode('node', 'overlay'), calls, atomicMove);
  const sibling = fakeNode('node', 'sibling');
  const elementAttrs = new Map();
  const element = fakeNode('node', 'terminal', {
    inert: false,
    offsetWidth: 300,
    offsetHeight: 200,
    // What `checkVisibility()` answers: false while the page hides it.
    rendered: true,
    ownerDocument: doc,
    checkVisibility(options) {
      calls.visibility = options;
      return element.rendered;
    },
    setAttribute: (k, v) => elementAttrs.set(k, String(v)),
    removeAttribute: (k) => elementAttrs.delete(k),
    hasAttribute: (k) => elementAttrs.has(k),
  });
  // A text field inside the terminal, for the focus checks. Like the real one, it takes no focus
  // while anything around it is inert.
  const input = fakeNode('node', 'callsign', {
    focus(options) {
      for (let at = input; at; at = at.parentNode) if (at.inert) return;
      calls.focus.push(options);
      doc.activeElement = input;
    },
  });
  input.parentNode = element;
  element.children.push(input);
  if (!loose) {
    overlay.children.push(element, sibling);
    element.parentNode = overlay;
  } else {
    overlay.children.push(sibling);
  }
  sibling.parentNode = overlay;
  calls.inserts = 0;
  return { canvas, gl, calls, element, overlay, sibling, input, doc };
}
