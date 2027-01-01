# The 2D engine

A camera, light, shadows, particles and weather for games seen from the side or from above.

```js
import { Engine2D } from './src/artery-engine2d.js';

const engine = new Engine2D(canvas, { height: 180 });
await Promise.all(['hills', 'rock', 'hero'].map((name) => engine.load(name, `assets/${name}.png`)));
engine.enter({ tiles, ambient: [0.3, 0.3, 0.45] }, hero);
engine.lamp({ x: 300, y: 80, radius: 120, color: [1, 0.7, 0.4] });

function tick(dt) {
  engine.remember(hero);
  // your rules
  engine.tick(dt, hero);
}

function frame(dt, alpha) {
  engine.step(dt, hero, alpha);
  if (!engine.begin()) return;
  engine.strip('hills', 40, 0.3);
  engine.stone('rock');
  engine.put('hero', hero.x, hero.y, 24, 32);
  engine.fx.draw(engine.stage);
  engine.end();
}
```

Draw from back to front. Distances are world pixels, and `y` points down. The hero is anything with `x` and `y`. The camera looks ahead of one that also has `vx` and a `facing` of `-1` or `1`, which [hero movement](https://artery.wynter.ai/docs/render/2d-movement/) gives you.

## Options

| Option | Default | What it does |
| --- | --- | --- |
| `height` | `180` | World pixels from top to bottom on a wide screen |
| `size` | `null` | `{ w, h }` for a game painted at one size. The canvas keeps that many pixels, however big the page shows it |
| `stretch` | `2` | How many times that a tall phone can see |
| `pixel` | `true` | `false` for smooth, painted pictures |
| `lead` | `{ ahead: 34, rise: 22 }` | How far the camera looks ahead. `null` for games seen from above |
| `tilt` | `1` | How flat the floor is, for [maps seen at an angle](https://artery.wynter.ai/docs/render/angled-maps/) |
| `light` | Soft glow, dark corners | `bloom`, `vignette`, `soft`, `seep` and `relief`, from [light and shadow](https://artery.wynter.ai/docs/render/2d-light/) |
| `particles` | `700` | The most there can be at once |
| `shake` | `24` | World pixels of shake at full strength |

The rest are in `LOOK_2D`, at the top of the file.

## A new place

`enter()` starts a level. It takes `tiles` from [2D levels](https://artery.wynter.ai/docs/render/2d-levels/), or `w` and `h` for a place without any. It also takes `solids` and `walls` for shadows, `water`, `weather`, and the mood in `ambient`, `haze` and `tint`.

Hang the lamps after it, because `enter()` takes the old ones down.

`engine.zoom = 2` moves the camera in, and `1` is back to normal.

## Drawing

| Method | What it draws |
| --- | --- |
| `put(key, x, y, w, h, sx, sy)` | One picture, standing on `x`, `y` |
| `cell(…)`, then `draw(key)` | The same, with `flip`, `tint`, `rot`, `glow`, `alpha`, `depth` or `wet` changed first |
| `strip(key, y, depth)` | One picture side by side, all the way across. A lower `depth` is further away |
| `stone(key)` and `pieces(key, where)` | The level's solid blocks, then its ledges, ladders and spikes |

## Weight

- **`hit(ms, kick, power)`** holds everything still for a moment, then shoves the camera. Multiply your clock by `engine.rate`.
- **`shove(x, y, power)`** is just the shove.
- **`iris(much, x, y)`** closes the picture in to a circle, for changing levels.
- **`calm(true)`** takes out shake and weather, and turns flashes down to about an eighth.

`over(x, y)` says where a place in the level is on the canvas, in pixels from its corner, which is how [health bars](https://artery.wynter.ai/docs/render/health-bars/) stay over people's heads.

## If you paint your own canvas

Some games draw everything on one 2D canvas already. Skip `begin()` and `end()`, and give the engine the finished picture to light:

```js
engine.step(dt);
engine.show(painted, { x: 0, y: 0, w: 480, h: 270 });
```

On a map seen at an angle, hand `show()` [a guide](https://artery.wynter.ai/docs/render/angled-maps/#if-you-paint-your-own-canvas) too, so trees and people are lit from their feet.

## The parts

They're all there if you need one: `stage`, [`light`](https://artery.wynter.ai/docs/render/2d-light/), [`fx`](https://artery.wynter.ai/docs/render/2d-effects/), [`juice`](https://artery.wynter.ai/docs/gameplay/juice/), `squash` and `lead`. Use the engine's, and don't make your own.
