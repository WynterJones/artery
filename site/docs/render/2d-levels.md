# 2D levels

Type a level as rows of text and get collision, shadows, sight and drawing from it.

```js
import { ArteryTiles2D } from './artery-tiles2d.js';

const tiles = new ArteryTiles2D([
  '#..........#',
  '#..--......#',
  '#.P....H.^.#',
  '############',
], { size: 16 });

const start = tiles.spots('P')[0];   // { x: center, y: feet }
light.setWalls(tiles.outlines());
```

What you see, what stops you and what makes a shadow all come from the same rows, so they always agree.

## The letters

| Letter | What it is |
| --- | --- |
| `#` | Solid |
| `-` | A ledge you can jump up through and drop down from |
| `H` | A ladder |
| `^` | A spike |
| `.` or a space | Nothing |

Any other letter is a marker. It doesn't block anything, and `tiles.spots('P')` finds it. To add a letter of your own, pass `kinds: { B: Tile.Solid }`.

The sides of the level are solid. Above and below it are open.

## Draw it

```js
tiles.eachVisible(stage, (cx, cy, kind, letter) => {
  stage.image('stone', { x: cx * 16, y: cy * 16, w: 16, h: 16, src: EDGES[tiles.mask(cx, cy)] });
});
```

`mask` adds up which neighbors match, as up 1, right 2, down 4 and left 8. That makes 16 pictures, one for every edge and corner.

## Things that move

Doors, lifts and crates are boxes you pass along with the level.

```js
const lift = { x: 200, y: 160, w: 48, h: 8, dx: 0, dy: -0.5, ledge: true };
hero.step(1 / 60, controls, [lift]);
```

Whoever stands on one rides along by `dx` and `dy` each step. Set `on: false` to open a door. Put the same boxes in [`light.solids`](https://artery.wynter.ai/docs/render/2d-light/) and they'll throw shadows too.

## Also here

| Call | What it does |
| --- | --- |
| `at(x, y)` | The kind of cell at a world position |
| `set(cx, cy, kind)` | Changes a cell, like a wall that breaks. Call `outlines()` again for the lights |
| `sees(ax, ay, bx, by, solids)` | Whether one point can see another |
| `slide(body, dx, dy, tiles, solids)` | Moves any body and stops it at walls. Fast ones can't skip through |
| `overlaps(a, b)` | Whether two bodies touch |
