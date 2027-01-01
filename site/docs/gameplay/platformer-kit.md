# Side-scrollers

The rules, the picture and a player for testing. You draw the levels as letters.

```js
import { Platformer } from './src/artery-platformer.js';

export class Game extends Platformer {
  constructor(options) { super({ levels: LEVELS, hearts: 5 }, options); }
  opens() { return this.coins >= 10; }
}
```

A hero who runs, jumps, climbs and dashes, enemies who see less in the dark, lifts, a gate, things to light and things to pick up. Write your own version of any method that should work differently, like `opens()` here.

## Levels

Each level is a map you can read.

| Letter | What it is |
| --- | --- |
| `P`, `D` | Where you start, and the door out |
| `B` | Something to light |
| `c` | A coin |
| `G` | An enemy |
| `L`, `T` | A lamp on a post, and a torch on the wall |
| `I` | A bar of the gate |
| `1` to `9` | The two ends of a lift |

Walls, ledges, ladders and spikes are in [2D levels](https://artery.wynter.ai/docs/render/2d-levels/).

## The picture

```js
import { PlatformView } from './src/artery-platform-view.js';

export class View extends PlatformView {
  constructor(canvas, options) { super(canvas, { paint, figures: { hero: HERO, foe: GUARD }, looks: LOOKS, ...options }); }
  behind(room) { /* the sky and the far hills */ }
  standing(room) { /* the door, the lamps and the gate */ }
}
```

Your [game shell](https://artery.wynter.ai/docs/gameplay/game-shell/) hands it four things: `before(game)` and `step(dt, game)` round each step of the game, `event()` for what happened, and `draw()` for each frame.

It draws with [the 2D engine](https://artery.wynter.ai/docs/render/2d-engine/), so lamps, shadows, particles and screen shake are already there. `paint` makes your pictures, and the top of the file lists the ones it looks for.

## A player for testing

`platformBot` in `artery-bot2d.js` goes right, jumps what's in the way, waits for lifts and climbs, with the same buttons you have. The side-scroller starter's title screen is this bot playing.
