// Frame health numbers: node --test pipelines/check-perf.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { ArteryFrameHealth } from '../sdk/artery-perf.js';

const run = (health, times) => { let t = 0; health.frame(t); for (const ms of times) health.frame(t += ms); };

test('p95 finds the slow frames an average hides', () => {
  const h = new ArteryFrameHealth();
  run(h, Array.from({ length: 600 }, (_, i) => (i % 12 === 0 ? 50 : 16)));
  const r = h.report();
  assert.deepEqual([r.p50, r.p95, r.worst, r.frames], [16, 50, 50, 600]);
  assert.deepEqual(h.over({ p95: 20, stalls: 0 }), ['p95 frame 50 ms, limit 20']);
  run(h, []);
  // Only the last ten seconds count
  let t = 1e6;
  h.skip();
  for (let i = 0; i <= 600; i++) h.frame(t += 16);
  assert.equal(h.report().p95, 16);
  assert.equal(new ArteryFrameHealth().report().p95, 0);
});

// Just enough of WebGL2 to bind textures and spend time
function fakeGl(clock) {
  let texture = null;
  const spend = (ms) => () => { clock.now += ms; };
  return {
    TEXTURE_2D: 1, TEXTURE_3D: 2, TEXTURE_2D_ARRAY: 3, TEXTURE_CUBE_MAP: 4, TEXTURE_BINDING_2D: 1,
    bindTexture(_t, tex) { texture = tex; }, getParameter: () => texture, deleteTexture() {},
    texImage2D: spend(1), texSubImage2D: spend(1), texStorage2D() {}, generateMipmap() {},
    compileShader() {}, linkProgram() {}, getShaderParameter: () => true,
    getProgramParameter(_p, what) { if (what === 0x8b82) clock.now += 150; return true; },
  };
}

test('it names the cause of a stall and counts texture memory', () => {
  const clock = { now: 0 };
  const gl = fakeGl(clock), h = new ArteryFrameHealth({ gl, clock: () => clock.now });
  h.frame(0);
  gl.linkProgram({});
  assert.equal(gl.getProgramParameter({}, 0x8b82), true, 'results still come back');
  h.frame(170);
  h.frame(300);
  assert.deepEqual(h.stalls.map((s) => [s.ms, s.cause]), [[170, 'shaders'], [130, 'other']]);
  assert.deepEqual([h.shaders, h.shaderMs], [1, 150]);
  const a = {}, b = {};
  gl.bindTexture(1, a);
  gl.texImage2D(1, 0, 0x8058, 1024, 1024, 0, 0x1908, 0x1401, null);
  assert.equal(h.report().textureMB, 4);
  gl.texImage2D(1, 0, 0x1908, 0x1908, 0x1401, { width: 512, height: 512 });
  assert.equal(h.report().textureMB, 1, 'a new image replaces the old one');
  gl.generateMipmap(1);
  gl.generateMipmap(1);
  assert.equal(h.report().textureMB, 1.3);
  gl.bindTexture(1, b);
  gl.texStorage2D(1, 1, 0x881a, 1024, 1024);
  assert.equal(h.report().textureMB, 9.3);
  gl.deleteTexture(a);
  gl.deleteTexture(b);
  gl.deleteTexture(null);
  assert.equal(h.report().textureMB, 0);
});

test('a hidden tab is not a stall', () => {
  const h = new ArteryFrameHealth();
  h.frame(0); h.frame(16); h.skip(); h.frame(90000); h.frame(90016);
  assert.deepEqual([h.stallCount, h.report().worst], [0, 16]);
});
