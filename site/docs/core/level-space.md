# Walls, sight and shots

Ask one compiled level about feet, eyes, bullets, cameras and routes.

```js
import { ArterySpace } from './artery-space.js';

const level = await (await fetch('./assets/levels/yard.alevel.json')).json();
const space = new ArterySpace(level);

space.move(player, dx, dz, 0.3);            // walks, and slides along walls
player.y = space.floorAt(player.x, player.z);
```

Compile the file with the [level packer](https://artery.wynter.ai/docs/art/levels/). Units are meters and up is `+Y`.

| Method | What it answers |
| --- | --- |
| `blocked(x, z, radius)` | Is there no room for a body here? |
| `move(body, dx, dz, radius)` | Moves `body.x` and `body.z`, and returns how far it got |
| `sight(a, b)` | Can one point see another? Give both a height |
| `sweep(from, to, { radius, rule, into })` | The first thing a bullet or thrown object touches, or `null`. Pass an old answer as `into` to reuse it when you ask hundreds of times a frame |
| `camera(subject, wanted, radius)` | Where a chase camera fits |
| `findPath(from, to, radius)` | The corners to walk through, or `null` |
| `explore(from, { radius, reach }, visit)` | Shows you every spot a body can walk to, nearest first. Return `true` to pick one and get the way there |
| `setSolid(id, on)` | Opens a door or breaks a crate, for all of the above |
| `prepare(radius)` | Builds the route grids for one size of body. Call it while the level loads |

Files compiled for SDK 0.10 still load. Older SDKs can't read new ones, and say so.

Feet step onto anything up to 20 cm high and climb slopes of up to 40 degrees. Taller than that needs a ramp, though anyone can jump down.

## Shots

```js
const hit = space.sweep(muzzle, end, { radius: 0.05 });
if (hit) sparks(hit.x, hit.y, hit.z, hit.normal, hit.material);
```

Sweep from where the shot was to where it is now, every step. A fast shot can't skip a thin wall that way. `hit.id` is the obstacle's name, or `ground`.

## Chase someone

```js
import { ArteryPursuer, Pursuit } from './artery-space.js';

const chase = new ArteryPursuer(space, { radius: 0.3, speed: 2.4 });
if (chase.step(enemy, player, 1 / 60) === Pursuit.BLOCKED) holdPosition(enemy);
```

It walks straight when it can and around corners when it can't. The route leaves room for the body, so a wide enemy won't try a narrow gap. Give a doorway at least 15 cm more than the widest body that should use it. If something the level doesn't know about is in the way, it tries wider detours. After three that go nowhere it says `BLOCKED`, and your game picks something else to do.

For a whole group that notices, hides and takes turns, use a [squad](https://artery.wynter.ai/docs/gameplay/enemies/).

## Which way is forward

Two conventions meet here. The [first-person kit](https://artery.wynter.ai/docs/gameplay/first-person/) and Three.js cameras face `-Z` at yaw zero. `ArteryFpsLoop`, the genre loops and the core face `+X`. Both turn right as yaw grows.

Convert once, where a pose crosses over, with `loopToFieldYaw(yaw)` and `fieldToLoopYaw(yaw)`.
