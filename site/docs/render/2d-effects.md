# 2D effects

Dust, sparks, fire, weather, afterimages and squash for a 2D game.

```js
import { ArteryFx2D, ArterySquash } from './artery-fx2d.js';

const fx = new ArteryFx2D(stage);

fx.emit('dust', hero.x, hero.y, 6);

// every frame
fx.step(dt);
fx.draw(stage);   // between begin() and end()
```

It makes 600 particles once and never more, so a busy fight doesn't slow down. Fire, sparks and embers stay bright when [the light](https://artery.wynter.ai/docs/render/2d-light/) is on.

## What's ready

| Kind | Good for |
| --- | --- |
| `dust`, `smoke` | Landing, running, a chimney |
| `spark`, `chip`, `ring` | Hits, metal, broken stone |
| `flame`, `ember` | Torches and fires |
| `splash` | Water |
| `twinkle` | Picking something up |
| `mote` | Dust in a beam of light |
| `rain`, `snow`, `leaf` | Weather |

Change how one throw looks with a last argument, like `{ tint, size, speed, way, area }`. To make a kind of your own, copy one:

```js
fx.kinds.gold = { ...fx.kinds.spark, tint: [1, 0.8, 0.2] };
```

Keep a `tint` in a constant instead of typing a new list on every throw.

## Weather

```js
fx.weather = { kind: 'rain', amount: 60, wind: 20 };
fx.step(dt, { tiles, view });
```

`view` is the part of the world on screen, as `{ x, y, w, h }`. Pass your level as `tiles` and rain splashes on the roofs.

## Afterimages and squash

```js
if (hero.state === 'dash') fx.ghost('hero', lastDrawn);

const squash = new ArterySquash();
squash.kick(1.3, 0.7);   // on landing
squash.step(dt);         // then draw at w * squash.x and h * squash.y, from the feet
```

## On your own canvas

`fx.paint(ctx, left, top)` draws the same particles on a 2D canvas. `left` and `top` are where your camera is. Make it with `new ArteryFx2D()` and no stage.

Players who ask for less motion get a third of the particles, and no weather or afterimages.
