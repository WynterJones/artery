// The parts of 2D light that don't need a screen: which walls count, cast shadows, flicker and the sky.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ArteryLight2D, beamAt, castFrom, flickerAt, skyAt, wallsNear } from '../sdk/artery-light2d.js';
import * as shaders from '../sdk/artery-light2d-shaders.js';

const lamp = { x: 100, y: 100, radius: 50 };

test('only walls a lamp can reach are kept, measured from the lamp', () => {
  const out = new Float32Array(5 * 8);
  const walls = [
    120, 80, 120, 120, // in reach
    300, 80, 300, 120, // too far
    60, 140, 140, 149, // passes under the lamp, just inside
    140, 140, 149, 149, // inside the square around it, outside the circle
  ];
  assert.equal(wallsNear(lamp, walls, 3, out, 0), 2);
  assert.deepEqual([...out.slice(0, 5)].map((v) => +v.toFixed(3)), [0.4, -0.4, 0.4, 0.4, 3]);
});

test('a full wall buffer stops, it never writes past the end', () => {
  const out = new Float32Array(5 * 2);
  const walls = Array.from({ length: 6 }, (_, i) => [110 + i, 90, 110 + i, 110]).flat();
  assert.equal(wallsNear(lamp, walls, 0, out, 1), 2);
});

test('a wall with no length is skipped', () => {
  assert.equal(wallsNear(lamp, [110, 100, 110, 100], 0, new Float32Array(10), 0), 0);
});

test('a shadow falls away from the lamp and fades with distance', () => {
  const l = { x: 0, y: 0, radius: 200, power: 1, z: 60 };
  const right = castFrom(l, 80, 0);
  assert.ok(right.skew > 0.5, 'lamp on the left, shadow to the right');
  const below = castFrom(l, 0, 60);
  assert.ok(below.squash < 0, 'lamp behind, shadow toward the player');
  assert.ok(castFrom(l, 0, -60).squash > 0);
  assert.ok(castFrom(l, 40, 0).alpha > castFrom(l, 180, 0).alpha);
  assert.equal(castFrom(l, 400, 0).alpha, 0);
  assert.equal(castFrom({ ...l, on: false }, 40, 0).alpha, 0);
});

test('a shadow is short right under the lamp and never longer than the limit', () => {
  const l = { x: 0, y: 0, radius: 900, power: 1, z: 60 };
  assert.ok(Math.abs(castFrom(l, 12, 0).skew) < 0.25);
  for (let x = -800; x <= 800; x += 50) assert.ok(Math.abs(castFrom(l, x, 30).skew) <= 1.3001);
});

test('a beam lights what it points at and nothing behind it', () => {
  const beam = { x: 0, y: 0, angle: Math.PI / 2, spread: 0.6 }; // pointing down the screen
  assert.equal(beamAt(beam, 0, 80), 1);
  assert.equal(beamAt(beam, 0, -80), 0);
  assert.equal(beamAt(beam, 80, 0), 0);
  const side = beamAt(beam, 80 * Math.sin(0.5), 80 * Math.cos(0.5));
  assert.ok(side > 0 && side < 1, 'soft at the edge');
  assert.ok(beamAt(beam, 0, -2) > 0.3, 'whoever holds it is lit a little');
  assert.equal(beamAt({ x: 0, y: 0 }, 0, -80), 1);
});

test('the rules read brightness from the beam too', () => {
  let tilt = 1;
  const ask = (name, lamps, ...at) => ArteryLight2D.prototype[name].call({ ambient: [0.1, 0.1, 0.1], lamps, tilt }, ...at);
  const torch = { x: 0, y: 0, radius: 200, power: 1, on: true, angle: 0, spread: 0.5 };
  const bulb = { x: -150, y: 0, radius: 200, power: 0.3, on: true };
  assert.ok(ask('brightnessAt', [torch], 60, 0) > 0.8);
  assert.ok(Math.abs(ask('brightnessAt', [torch], -60, 0) - 0.1) < 1e-9);
  assert.equal(ask('strongestAt', [torch, bulb], 60, 0), torch);
  assert.equal(ask('strongestAt', [torch, bulb], -60, 0), bulb);
  // On a floor seen at an angle, up the picture is further away than it looks
  const lamp = { x: 0, y: 0, radius: 200, power: 1, on: true };
  const flat = ask('brightnessAt', [lamp], 0, 90);
  tilt = 0.5;
  assert.ok(ask('brightnessAt', [lamp], 0, 90) < flat - 0.3);
  assert.equal(ask('brightnessAt', [lamp], 0, 45), ask('brightnessAt', [lamp], 90, 0));
});

test('flicker repeats, stays positive and averages one', () => {
  let sum = 0;
  for (let i = 0; i < 6000; i++) {
    const v = flickerAt(i / 60, 0.5, 3);
    assert.ok(v >= 0);
    sum += v;
  }
  assert.ok(Math.abs(sum / 6000 - 1) < 0.02);
  assert.equal(flickerAt(2.5, 0.5, 3), flickerAt(2.5, 0.5, 3));
  assert.equal(flickerAt(9, 0), 1);
});

test('the sky is bright at noon, dark at night and has no jump at midnight', () => {
  const sum = (h) => skyAt(h).reduce((a, b) => a + b);
  assert.ok(sum(12) > 2.9 && sum(1) < 1);
  assert.ok(Math.abs(sum(23.999) - sum(0)) < 0.01);
  assert.deepEqual(skyAt(-1), skyAt(23));
  for (let h = 0; h < 24; h += 0.1) assert.ok(Math.abs(sum(h + 0.1) - sum(h)) < 0.2, `jump at ${h}`);
});

test('every uniform is written so the class can find its name', () => {
  for (const [name, src] of Object.entries(shaders)) {
    const all = src.match(/^\s*uniform\b/gm)?.length || 0;
    assert.equal([...src.matchAll(/uniform \w+ (\w+);/g)].length, all, name);
  }
});

test('every mark the stage writes has somewhere to be kept', () => {
  // The stage writes glow, relief, wet and cover. A target with fewer channels drops the last ones silently.
  const light = readFileSync(new URL('../sdk/artery-light2d.js', import.meta.url), 'utf8');
  const stage = readFileSync(new URL('../sdk/artery-2d.js', import.meta.url), 'utf8');
  assert.match(stage, /info=vec4\(vLook\.x[^;]*vLook\.y[^;]*vLook\.z/);
  assert.match(light, /this\._scene = own \? null : this\._target\(w, h, \[gl\.RGBA8, gl\.RGBA8\]\)/);
});

test('a height below the feet is never taken for water, and water never for a height', () => {
  const stage = readFileSync(new URL('../sdk/artery-2d.js', import.meta.url), 'utf8');
  assert.match(stage, /vLook\.z>50\. \? vLook\.z-99\. : clamp\(-vLook\.z,0\.,\.498\)/);
  assert.match(stage, /wet \? 99 \+ wet : stand \? up \/ 255 : 0/);
});
