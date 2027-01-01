// What's in the keep: rooms, lamps, guards, bandages and the places you come back to.
// The walls, doors and cover are in level/the-keep.level.json. Run `just level` after you change that.
// Metres, y up. You start facing -z, and a smaller z is further in.

/** Which room a spot is in, first match wins. `ceiling` and `floor` are heights. */
export const ROOMS = [
  { id: 'hall', minX: -3.2, maxX: 3.2, minZ: -8.2, maxZ: 3.2, floor: 0, ceiling: 3.2 },
  { id: 'guardroom', minX: -7.2, maxX: 7.2, minZ: -22.2, maxZ: -8.2, floor: 0, ceiling: 3.2 },
  { id: 'barracks', minX: 7.2, maxX: 11.2, minZ: -18.2, maxZ: -11.2, floor: 0, ceiling: 3.2 },
  { id: 'stairs', minX: -1.8, maxX: 1.8, minZ: -30.2, maxZ: -22.2, floor: null, ceiling: 3.2 },
  { id: 'vault', minX: -8.2, maxX: 8.2, minZ: -46.2, maxZ: -30.2, floor: -2.6, ceiling: 1.4 },
];

/** Hanging lamps. The nearest one casts shadows. */
export const LAMPS = [
  { x: 0, y: 2.5, z: -3, room: 'hall' },
  { x: 0, y: 2.5, z: -11.2, room: 'guardroom' },
  { x: 0, y: 2.5, z: -19.2, room: 'guardroom' },
  { x: 9.2, y: 2.5, z: -14.6, room: 'barracks' },
  { x: 0, y: 1.6, z: -26, room: 'stairs' },
  { x: 0, y: 0.7, z: -34.2, room: 'vault' },
  { x: 0, y: 0.7, z: -41.6, room: 'vault' },
];

/** Three kinds of guard. `wide` is how far from the middle a shot still hits. `mind` goes to the squad (artery-mind.js). */
export const KINDS = {
  // Keeps its distance and shoots from behind cover
  gunner: {
    hp: 3, attack: { ranged: true, reach: 14, wind: 0.95, rest: 2.3, damage: 14, start: 0.5 },
    mind: { tactic: 'cover', breaks: 'cover', nerve: 0.55, range: [3, 12], run: 2.6 },
  },
  // Walks straight at you with a mace
  brute: {
    hp: 5, wide: 0.42, attack: { ranged: false, reach: 1.7, wind: 0.75, rest: 1.7, damage: 24, start: 0.5 },
    mind: { tactic: 'rush', nerve: 0.95, range: [1.2, 1.9], run: 2.6 },
  },
  // Goes round the side while somebody else keeps you busy
  scout: {
    hp: 2, attack: { ranged: true, reach: 11, wind: 0.8, rest: 2, damage: 10, start: 0.4 },
    mind: { tactic: 'flank', nerve: 0.45, range: [2.5, 9], run: 3.1 },
  },
};

/** `heading` is the way a guard faces while nothing's wrong. 0 is -z, PI is back toward the hall. */
export const GUARDS = [
  { id: 'watch', kind: 'gunner', x: 1.6, z: -19.8, heading: 2.6, group: 'guardroom' },
  { id: 'mace', kind: 'brute', x: -5.2, z: -15.2, heading: 1.2, group: 'guardroom' },
  { id: 'keeper', kind: 'gunner', x: 2.2, z: -42.4, heading: Math.PI, group: 'vault' },
  { id: 'warden', kind: 'brute', x: -5.6, z: -41, heading: 2.4, group: 'vault' },
  { id: 'shadow', kind: 'scout', x: 6.2, z: -39.2, heading: -2.2, group: 'vault' },
  // Asleep behind the barracks door until the key leaves the altar
  { id: 'sleeper', kind: 'brute', x: 8.6, z: -14.6, heading: -Math.PI / 2, group: 'alarm', asleep: true },
  { id: 'second', kind: 'gunner', x: 9.9, z: -13, heading: -Math.PI / 2, group: 'alarm', asleep: true },
];

export const BANDAGES = [
  { id: 'hall-shelf', x: -6.2, z: -9.2 },
  { id: 'guard-corner', x: 6.2, z: -21.2 },
  { id: 'vault-corner', x: -7.2, z: -45.2 },
  { id: 'vault-side', x: 7.2, z: -31.4 },
];

export const KEY = { x: 0, y: -1.6, z: -44.2 };

/** Doors you open with a press. `id` is the wall's name in the level. `needs` is the key, or a group of guards to beat. */
export const DOORS = [
  { id: 'vault-door', x: 0, z: -22.2, needs: 'guardroom' },
  { id: 'gate', x: 0, z: 3.2, needs: 'key' },
  // The alarm opens this one
  { id: 'barracks', x: 7.2, z: -14.6, press: false },
];

/** Where you come back to. `cleared` groups are gone and `open` doors stay open. */
export const CHECKPOINTS = [
  { id: 'hall', x: 0, z: 1.6, yaw: 0, cleared: [], open: [], key: false },
  { id: 'guardroom', x: 0, z: -7, yaw: 0, cleared: [], open: [], key: false },
  { id: 'vault', x: 0, z: -29.4, yaw: 0, cleared: ['guardroom'], open: ['vault-door'], key: false },
  { id: 'alarm', x: 0, z: -42.7, yaw: Math.PI, cleared: ['guardroom', 'vault'], open: ['vault-door', 'barracks'], key: true },
];

export const roomAt = (x, z) => ROOMS.find((r) => x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ) ?? null;
