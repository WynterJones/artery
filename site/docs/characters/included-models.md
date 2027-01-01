# Included models

What's in the box, with real triangle counts and file sizes.

These are in `studio/assets/models`. Use the ids with the [Studio model link](https://artery.wynter.ai/docs/start/studio-links/).

## Characters and vehicles

| File | Studio id | Triangles | Size |
| --- | --- | --- | --- |
| `marine.glb` | `marine` | 8,200 | 207 KB |
| `hellbrute.glb` | `hellbrute` | 8,399 | 217 KB |
| `gore_stalker.glb` | `gore_stalker` | 6,799 | 200 KB |
| `demon_warlock.glb` | `demon_warlock` | 7,590 | 210 KB |
| `arch_demon.glb` | `arch_demon` | 8,761 | 246 KB |
| `tank.glb` | `tank` | 7,320 | 597 KB |

`marine_low.glb`, `hellbrute_low.glb` and `tank_low.glb` are the light versions, between 3,399 and 4,199 triangles. Use those far from the camera.

## Characters with bones and moves

These are for [your own Three.js game](https://artery.wynter.ai/docs/characters/figures/) and live in `studio/assets/models/figures`. Studio can't show them.

| File | Triangles | Size | Moves |
| --- | --- | --- | --- |
| `marine.glb` | 12,000 | 1,000 KB | Walk, jog, sprint, crouch, aim, shoot, reload, get hit, die |
| `guard.glb` | 11,999 | 1,269 KB | Walk, jog, crouch, aim, shoot, get hit, die |
| `knight.glb` | 11,999 | 1,060 KB | Walk, jog, three sword attacks, get hit, die |

Each has its pieces beside it, like `guard-pieces.glb`, for when you want to [blow it apart](https://artery.wynter.ai/docs/characters/bursts/). They're about 1.2 MB each and load separately.

Their moves and skeleton come from [Quaternius](https://quaternius.com), free to use in anything.

## Weapons and props

| File | Studio id | Triangles | Size |
| --- | --- | --- | --- |
| `assault_rifle.glb` | `rifle_only` | 2,824 | 325 KB |
| `hell_cleaver.glb` | `axe_only` | 1,108 | 314 KB |
| `slot_machine.glb` | `slot_machine` | 10,276 | 832 KB |
| `military_bridge.glb` | None | 8,616 | 1,036 KB |
| `military_barracks.glb` | None | 3,676 | 389 KB |
| `demon_castle.glb` | None | 3,592 | 443 KB |

Apart from the three with moves, none of them carry a skeleton. Artery works out the weights [when they load](https://artery.wynter.ai/docs/characters/load-models/).
