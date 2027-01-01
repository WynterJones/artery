# 3D effects

Sparks, smoke, beams, rings, glows, rain and a sky.

```js
import { Effects3D } from './src/artery-fx3d.js';

const fx = new Effects3D(engine);
fx.burst({ x, y, z }, { n: 20, color: 0xffb45c, glow: true, speed: 3, fall: 9 });
fx.beam(hand, target, { color: 0x66ccff });
fx.ring(x, y, z, { color: 0xffd060, to: 3 });
const lamp = fx.halo(x, y, z, { color: 0xff8030, size: 1.2 });

// each frame, after engine.step(dt)
fx.step(dt);
```

Every spark and puff comes out of one pool that's drawn in two goes, however many there are. When the pool's full, the oldest make room.

Effects never change the game, so keep them out of your rules and your [replays](https://artery.wynter.ai/docs/gameplay/replays/).

## Things

For a crate, a lamp post or a car, load any `.glb` that isn't a person:

```js
import { T } from './src/artery-engine3d.js';
import { loadModel } from './src/artery-model.js';

const crates = await loadModel(T, './assets/crate.glb', { height: 0.9, floor: true });
const one = crates.make();
engine.place(one.root, 2, -4, 0.3);
engine.add(one.root);
engine.add(crates.many([{ x: 1, z: 2 }, { x: 1.8, z: 2.1, yaw: 0.4 }]));
```

`many()` draws hundreds in one go. A file with moves in it plays them with `play('Open')`, then `step(dt)` each frame. Parts keep their names from the file, so a gun's slide is `gun.parts.slide`.

People made by `artery-figure` load with [`loadFigure`](https://artery.wynter.ai/docs/characters/figures/).
