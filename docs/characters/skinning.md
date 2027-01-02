---
title: Bones and skinning
summary: How 16 bones move a mesh without pinched elbows.
---
Every character uses the same 16 bones, so one shader draws all of them.

| Bones | Part |
| --- | --- |
| 0 to 2 | Pelvis, spine and head. On a tank: hull, turret and barrel |
| 3 to 6 | Left thigh and shin, right thigh and shin |
| 7 to 10 | Left upper arm and forearm, right upper arm and forearm |
| 11 to 14 | Wings, tail or robe |
| 15 | Weapon |

## In `Engine3D`

Use `loadRig3D` or `createRig3D` from `artery-rig3d.js` to draw 16-bone characters directly in Three.js with animated sun and lamp shadows.

```js
import { loadRig3D } from './src/artery-rig3d.js';
import { MARINE_RIFLE_REST } from './src/artery-anim.js';

const marine = await loadRig3D('./assets/models/marine.glb', {
  rotateZtoX: true, skipPrefixes: ['weapon__'], rigId: 'marine',
  weapon: { url: './assets/models/assault_rifle.glb', rest: MARINE_RIFLE_REST },
});
const actor = marine.make();
engine.add(actor.root, { moving: true });
actor.pose(unit, engine.time);
actor.place(unit.x, unit.y, unit.z, unit.yaw);
```

Pass `dress(group, skin)` to supply your own material or cel shader, or hook any Three.js material directly with `attachRigSkin`.

## In your vertex shader

Add `ARTERY_SKIN_GLSL` from `artery-anim.js` to your shader and set `uRigType`. Use `0` for anything that doesn't move, which skips the skinning work.

Poses are dual quaternions, which hold a turn and a move together. That's what keeps elbows and knees from collapsing when they bend.

## Hands stay on the weapon

The marine's second hand follows the rifle's foregrip through every move. If you swap the weapon, match the grip in `MARINE_RIFLE_REST`, or the hand will float.
