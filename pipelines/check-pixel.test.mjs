// Pixel art geometry, on a file the packer really wrote: node --test pipelines/check-pixel.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { contactShadow, pixelQuad } from '../sdk/artery-pixel.js';

// What pixel_test.go packs: two frames, 16 by 24 at 10 pixels a metre
const meta = {
  schema: 'artery.pixel.v1', name: 'walker', image: 'walker.png', width: 16, height: 24, pixelsPerMetre: 10, metres: [1.6, 2.4],
  pivot: [8, 22], contactRadius: 0.2, frames: [{ pivot: [7, 22] }, { pivot: [9, 22] }], colors: 82, magFilter: 'nearest', minFilter: 'nearest', transparent: true,
};
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);

test('a figure keeps its real size and stands on its feet', () => {
  const q = pixelQuad(meta, 0);
  near(q.right - q.left, 1.6);
  near(q.top - q.bottom, 2.4);
  near(q.top, 2.2);
  near(q.bottom, -0.2);
  assert.deepEqual([q.u0, q.u1, pixelQuad(meta, 1).u0, pixelQuad(meta, -1).u0, pixelQuad(meta, 2).u0], [0, 0.5, 0.5, 0.5, 0]);
  near(pixelQuad(meta, 1).left, q.left);
  near(pixelQuad(meta, 1, { planted: true }).left, -0.9);
});

test('turning around mirrors around the feet', () => {
  const a = pixelQuad(meta, 1, { planted: true }), b = pixelQuad(meta, 1, { planted: true, flip: true });
  near(b.left, -a.right);
  near(b.right, -a.left);
  assert.deepEqual([b.u0, b.u1], [a.u1, a.u0]);
});

test('the shadow fades as the feet leave the floor', () => {
  const [floor, jump, high] = [0, 0.6, 3].map((h) => contactShadow(meta, h));
  assert.ok(floor.opacity > jump.opacity && jump.opacity > high.opacity && high.opacity === 0);
  assert.ok(floor.radius > jump.radius);
});
