// The three guards. Two figures come with Artery, and the scout is the first one in other clothes.
// Artery makes them walk, aim, swing and fall (../src/artery-walker.js). What they look like and what's in their
// hands is here. To use figures of your own, make them with `artery-figure` and change LOOKS.
// docs/characters/figures.md says how.
import { T } from '../src/artery-engine3d.js';
import { ARMS, Walker, loadFigures } from '../src/artery-walker.js';
import { KINDS } from './keep.js';

// How fast each move covers the ground at its own speed, in metres a second. It's why feet don't slide
const PACES = { guard: { walk: 0.87, jog: 5.3, creep: 0.64 }, knight: { walk: 1.08, jog: 6.5 } };
// How far forward and how high their eyes are on the standing figure, and how far from the middle
const EYES = { guard: { forward: 0.09, high: 1.677, apart: 0.031 }, knight: { forward: 0.172, high: 2.052, apart: 0.036 } };
const LOOKS = {
  gunner: { file: 'guard', scale: 1.02, arms: ARMS.pistol },
  brute: { file: 'knight', scale: 1.06, arms: ARMS.swing, flare: 0.7 },
  scout: { file: 'guard', scale: 0.95, arms: ARMS.pistol, tint: 0x8fa884, without: 'hat' },
};

const cyl = (top, bottom, h, sides = 10) => new T.CylinderGeometry(top, bottom, h, sides);
const ball = (r) => new T.SphereGeometry(r, 12, 9);
const block = (w, h, d) => new T.BoxGeometry(w, h, d);

/** What one of them holds. `tip` is where its shots leave from. */
function weapon(kind) {
  const root = new T.Group(), steel = new T.MeshStandardMaterial({ color: 0x7c8394, roughness: 0.38, metalness: 0.75 });
  const wood = new T.MeshStandardMaterial({ color: 0x4a2d1a, roughness: 0.8 }), add = (shape, mat, x, y, z) => root.add(new T.Mesh(shape.translate(x, y, z), mat));
  const materials = [steel, wood];
  if (kind === 'brute') {
    add(cyl(0.02, 0.023, 0.72, 8).rotateX(Math.PI / 2), wood, 0, -0.03, 0.22);
    add(ball(0.085), steel, 0, -0.03, 0.62);
    for (let i = 0; i < 6; i++) add(block(0.016, 0.13, 0.15).translate(0, 0.075, 0).rotateZ((i * Math.PI) / 3), steel, 0, -0.03, 0.62);
    // A figure holds a shaft upright and a barrel level
    root.rotation.x = -Math.PI / 2;
    return { root, tip: [0, 0, 0.6], materials };
  }
  const long = kind === 'gunner' ? 1 : 0.72;
  add(block(0.032, 0.05, 0.3 * long), wood, 0, 0.05, 0.13 * long);
  add(block(0.034, 0.15, 0.055).rotateX(0.24), wood, 0, -0.02, -0.02);
  add(cyl(0.017, 0.02, 0.36 * long, 8).rotateX(Math.PI / 2), steel, 0, 0.085, 0.2 * long);
  return { root, tip: [0, 0.085, kind === 'gunner' ? 0.4 : 0.29], materials };
}

/** The models, by name. */
export const load = () => loadFigures('./assets/models', ['guard', 'knight']);

/** Returns what makes the picture of one guard, for the view. `glow` is the glint on a weapon about to strike. */
export const guards = (figures, glow) => ({ kind }) => {
  const { file, ...look } = LOOKS[kind];
  return new Walker(figures.get(file), { ...look, paces: PACES[file], eyes: EYES[file], hold: weapon(kind), wind: KINDS[kind].attack.wind, glow });
};
