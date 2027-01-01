// Frame health: the slow frames players notice, and what caused them.
//
//   const health = new ArteryFrameHealth({ gl });   // before anything uses gl
//   function frame(now) { health.frame(now); ... }
//   health.report();   // { p50, p95, worst, stalls, textureMB, shaderMs, ... }

const STALL_MS = 100;
const KEPT_STALLS = 16;
// Bytes per pixel. Three-channel textures take four on real hardware.
const BYTES = {
  0x8229: 1, 0x1903: 1, 0x1906: 1, 0x1909: 1, 0x822b: 2, 0x8227: 2, 0x190a: 2, 0x822d: 2, 0x81a5: 2, 0x8d62: 2, 0x8033: 2, 0x8034: 2,
  0x8814: 16, 0x8815: 16, 0x881a: 8, 0x881b: 8, 0x8230: 8,
};
const LINK_STATUS = 0x8b82, COMPILE_STATUS = 0x8b81;

export class ArteryFrameHealth {
  // `frames` is how many recent frames the percentiles cover, ten seconds at 60 a second.
  constructor({ gl = null, frames = 600, clock = () => performance.now() } = {}) {
    this._ms = new Float32Array(frames);
    this._sorted = new Float32Array(frames);
    this._clock = clock;
    this._last = null;
    this.textureBytes = 0;
    this.shaders = 0;
    this.shaderMs = 0; // time the game sat waiting for shaders
    this._shaderNow = 0;
    this._uploadNow = 0;
    this._sizes = new WeakMap();
    this.reset();
    if (gl) this.watch(gl);
  }

  // Forget the frames so far, for example after loading. Textures and shaders stay counted.
  reset() {
    this._next = 0;
    this._count = 0;
    this.frames = 0;
    this.stallCount = 0;
    this.stalls = []; // the latest: { at, ms, cause }
    this._last = null;
  }

  // Call at the top of every frame with the time requestAnimationFrame gave you.
  frame(nowMs) {
    if (this._last !== null) {
      const ms = nowMs - this._last;
      this._ms[this._next] = ms;
      this._next = (this._next + 1) % this._ms.length;
      this._count = Math.min(this._count + 1, this._ms.length);
      this.frames++;
      if (ms >= STALL_MS) {
        this.stallCount++;
        if (this.stalls.length === KEPT_STALLS) this.stalls.shift();
        const cause = this._shaderNow > ms * 0.3 ? 'shaders' : this._uploadNow > ms * 0.3 ? 'textures' : 'other';
        this.stalls.push({ at: Math.round(nowMs), ms: Math.round(ms), cause });
      }
    }
    this._last = nowMs;
    this._shaderNow = 0;
    this._uploadNow = 0;
  }

  // A hidden tab isn't a slow frame. Call when the game pauses or the page comes back.
  skip() {
    this._last = null;
  }

  percentile(p) {
    if (!this._count) return 0;
    const s = this._sorted;
    s.fill(Infinity);
    s.set(this._count === this._ms.length ? this._ms : this._ms.subarray(0, this._count));
    s.sort();
    return s[Math.min(this._count - 1, Math.ceil(this._count * p) - 1)];
  }

  report() {
    const round = (n) => Math.round(n * 10) / 10;
    return {
      frames: this.frames,
      p50: round(this.percentile(0.5)), p95: round(this.percentile(0.95)), worst: round(this.percentile(1)),
      stallCount: this.stallCount, stalls: this.stalls.slice(),
      textureMB: round(this.textureBytes / 1048576), shaders: this.shaders, shaderMs: Math.round(this.shaderMs),
    };
  }

  // Which of your limits this run broke, in words. Empty means it's fine.
  over({ p95 = Infinity, stalls = Infinity, textureMB = Infinity, shaderMs = Infinity } = {}) {
    const r = this.report(), out = [];
    if (r.p95 > p95) out.push(`p95 frame ${r.p95} ms, limit ${p95}`);
    if (r.stallCount > stalls) out.push(`${r.stallCount} stalls, limit ${stalls}`);
    if (r.textureMB > textureMB) out.push(`${r.textureMB} MB of textures, limit ${textureMB}`);
    if (r.shaderMs > shaderMs) out.push(`${r.shaderMs} ms waiting for shaders, limit ${shaderMs}`);
    return out;
  }

  // Count what goes through a WebGL context, whichever library makes the call.
  watch(gl) {
    const timed = (name, after) => {
      const real = gl[name];
      if (typeof real !== 'function') return;
      gl[name] = (...args) => {
        const start = this._clock();
        const out = real.apply(gl, args);
        after(this._clock() - start, args);
        return out;
      };
    };
    const waited = (ms) => { this.shaderMs += ms; this._shaderNow += ms; };
    timed('compileShader', waited);
    timed('linkProgram', (ms) => { waited(ms); this.shaders++; });
    timed('getShaderParameter', (ms, [, what]) => { if (what === COMPILE_STATUS) waited(ms); });
    timed('getProgramParameter', (ms, [, what]) => { if (what === LINK_STATUS) waited(ms); });

    const bound = (target) => gl.getParameter(target === gl.TEXTURE_2D ? gl.TEXTURE_BINDING_2D
      : target === gl.TEXTURE_3D ? gl.TEXTURE_BINDING_3D
        : target === gl.TEXTURE_2D_ARRAY ? gl.TEXTURE_BINDING_2D_ARRAY : gl.TEXTURE_BINDING_CUBE_MAP);
    const keep = (target, level, bytes, mips = 1) => {
      const tex = bound(target);
      if (!tex) return;
      const sizes = this._sizes.get(tex) || new Map();
      this._sizes.set(tex, sizes);
      const key = `${target}:${level}`;
      this.textureBytes += bytes * mips - (sizes.get(key) || 0);
      sizes.set(key, bytes * mips);
    };
    const size = (format, w, h, d = 1) => w * h * d * (BYTES[format] || 4);
    timed('texImage2D', (ms, a) => {
      this._uploadNow += ms;
      const source = a.length <= 6 ? a[5] : null;
      const w = source ? source.naturalWidth || source.videoWidth || source.width : a[3];
      const h = source ? source.naturalHeight || source.videoHeight || source.height : a[4];
      keep(a[0], a[1], size(a[2], w || 0, h || 0));
    });
    timed('texSubImage2D', (ms) => { this._uploadNow += ms; });
    timed('texImage3D', (ms, a) => { this._uploadNow += ms; keep(a[0], a[1], size(a[2], a[3], a[4], a[5])); });
    timed('compressedTexImage2D', (ms, a) => { this._uploadNow += ms; keep(a[0], a[1], a[6]?.byteLength ?? a[6] ?? 0); });
    const chain = (levels) => (1 - 0.25 ** levels) / 0.75;
    timed('texStorage2D', (_ms, a) => keep(a[0], 0, size(a[2], a[3], a[4]), chain(a[1]) * (a[0] === gl.TEXTURE_CUBE_MAP ? 6 : 1)));
    timed('texStorage3D', (_ms, a) => keep(a[0], 0, size(a[2], a[3], a[4], a[5]), chain(a[1])));
    timed('generateMipmap', (ms, [target]) => {
      this._uploadNow += ms;
      const tex = bound(target), sizes = tex && this._sizes.get(tex);
      if (!sizes) return;
      let base = 0;
      for (const [key, bytes] of sizes) if (key.endsWith(':0')) base += bytes;
      this.textureBytes += base / 3 - (sizes.get('mips') || 0);
      sizes.set('mips', base / 3);
    });
    timed('deleteTexture', (_ms, [tex]) => {
      for (const bytes of (tex && this._sizes.get(tex)?.values()) || []) this.textureBytes -= bytes;
      if (tex) this._sizes.delete(tex);
    });
  }
}
