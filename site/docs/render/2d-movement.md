# 2D running and jumping

A platform character with forgiving jumps built in.

```js
import { ArteryWalker2D } from './artery-2d.js';
import { ArteryJuiceDirector } from './artery-juice.js';

const walker = new ArteryWalker2D(new ArteryJuiceDirector(), {
  x: 300, y: 760, half: 26, speed: 430, jump: 1000, gravity: 2500,
});

walker.step(dt, { moveX, jumpHeld, jumpJustPressed }, platforms, { x: 0, w: 2400 });
```

Positions are world pixels and `y` points down. `x, y` is where the feet are.

## Platforms

```js
const platforms = [
  { x: 0, y: 760, w: 2400 },  // the ground is just a wide platform
  { x: 700, y: 600, w: 260 },
];
```

They're one-way. You jump up through them and land on top.

## What you can read back

| Property | What it tells you |
| --- | --- |
| `vx`, `vy` | Speed in pixels a second |
| `facing` | `1` for right, `-1` for left |
| `grounded` | Whether the feet are on something |
| `t` | Seconds spent walking, for picking a frame |

The late jumps, early presses and short hops come from the [game feel director](https://artery.wynter.ai/docs/gameplay/juice/). Change them there.
