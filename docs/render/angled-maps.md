---
title: Maps seen at an angle
summary: An isometric floor for the 2D engine, with lamps and shadows that lie flat on it.
---
```js
import { Engine2D } from './artery-engine2d.js';
import { ArteryIso2D } from './artery-iso2d.js';

const iso = new ArteryIso2D({ tileW: 40, tileH: 20, x: 320, y: 60 });
const engine = new Engine2D(canvas, { size: { w: 640, h: 360 }, tilt: iso.tilt, lead: null });

engine.enter({ w: 640, h: 360, walls: iso.walls(8, 8, (x, y) => map[y][x].high) });
const fire = iso.at(3.5, 2.5);
engine.lamp({ x: fire.x, y: fire.y, radius: iso.reach(3), color: [1, 0.6, 0.3] });
```

`tilt` is what makes it work. A lamp's light becomes a flat oval on the floor, and shadows run along the floor instead of down the screen.

[Dead Reckoning](https://deadreckoning.wynter.ai) is drawn this way.

## Places on the map

Map places count in tiles. Tile 3, 2 runs from 3 to 4 and from 2 to 3, so its middle is `3.5, 2.5`. `x` goes down to the right, and `y` goes down to the left.

| Call | What it gives you |
| --- | --- |
| `at(x, y, up)` | Where a map place is in the picture. `up` lifts it off the floor, in pixels |
| `cell(px, py)` | The tile under a spot in the picture, for clicks |
| `spot(px, py)` | The same, without rounding |
| `reach(tiles)` | A lamp's `radius`, from a distance in tiles |
| `angle(dx, dy)` | A beam's `angle`, from a direction on the map |
| `trace(g, x, y, { up, size })` | A tile's outline, added to a canvas path |
| `walls(w, h, high)` | Every tile that stops light. `high` gives `0` for open, `1` for a full tile, or something between for a tree |
| `post(x, y, size, list)` | The same for one thing anywhere on the map, like a person between two tiles |
| `order` | Sorts things back to front: `things.sort(iso.order)` |

`iso.x` and `iso.y` are the map's far corner. Change them when the canvas changes size.

## Things that stand up

A tree is drawn up the screen, but it stands on one spot. Tell the engine, and the whole tree is lit from where its feet are:

```js
const c = engine.cell(p.x, p.y, 24, 48);
c.stand = 1;
engine.draw('tree');
```

Draw the floor first, then everything that stands, nearest last.

## If you paint your own canvas

Paint a guide next to it. It's a second picture that says what each pixel is, and it takes the same numbers as `drawImage`:

```js
import { ArteryGuide2D } from './artery-iso2d.js';

const guide = new ArteryGuide2D(640, 360);

// every frame
guide.clear({ glow: 1 });                       // the sky stays as painted
guide.floor(ground, 0, 0);                      // flat, and only lit by lamps
guide.stand(tree, x, y, 47);                    // row 47 of the tree touches the floor
guide.stand(hero, hx, hy, 30, { glow: 0.5 });   // half lit, so they never vanish
engine.show(painted, view, words, guide);
```

`glow` goes from `0` to `1`. At `1` a picture looks exactly as you painted it, and lamps can only make it brighter.

The guide remembers each image's outline. If you paint over an image you've already handed in, call `guide.forget(image)`.

## Two lamp settings that help here

- **`tall`** is how high things are for shadows, in pixels. Raise it for tall trees.
- **`aura`** is how far things that shine by themselves spill over their edges. Turn it down when small, bright figures need crisp outlines.
