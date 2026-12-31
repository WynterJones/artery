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

## In your vertex shader

Add `ARTERY_SKIN_GLSL` from `artery-anim.js` to your shader and set `uRigType`. Use `0` for anything that doesn't move, which skips the skinning work.

Poses are dual quaternions, which hold a turn and a move together. That's what keeps elbows and knees from collapsing when they bend.

## Hands stay on the weapon

The marine's second hand follows the rifle's foregrip through every move. If you swap the weapon, match the grip in `MARINE_RIFLE_REST`, or the hand will float.
