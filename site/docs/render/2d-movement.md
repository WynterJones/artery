# 2D running and jumping

A hero who runs, jumps, dashes and climbs, a walker for games seen from above, and a camera for both.

```js
import { ArteryHero2D, ArteryCameraLead } from './artery-move2d.js';

const hero = new ArteryHero2D(tiles, { x: start.x, y: start.y, on: (what) => playSound(what) });
const cam = new ArteryCameraLead().snap(hero);

// 60 times a second
hero.step(1 / 60, { moveX, moveY, jump, jumpHeld, dash });

// every frame
cam.step(dt, hero);
stage.follow(cam.x, cam.y, dt);
```

`tiles` is [your level](https://artery.wynter.ai/docs/render/2d-levels/). `jump` and `dash` are true for one step, when the button goes down. `x, y` is where the feet are and `y` points down.

Late jumps, early presses, short hops and a softer top of the jump are all built in.

## Settings

| Option | Default | What it does |
| --- | --- | --- |
| `speed` | `118` | Running speed in pixels a second |
| `jump` | `56` | How high a full jump goes, in pixels |
| `rise` | `0.36` | Seconds to the top of it |
| `late`, `early` | `0.09`, `0.12` | Seconds of forgiveness after an edge and before landing |
| `dashSpeed`, `dashTime` | `290`, `0.15` | How fast and how long a dash is |
| `half`, `tall` | `5`, `20` | Half the width, and the height |
| `can` | Everything | `{ wall, dash, climb }`. Name only the ones to switch off, like `{ dash: false }`, until the player earns them |

You give the height and the time, and gravity is worked out from them. So you can build a level by counting tiles.

## What you can read back

| Property | What it tells you |
| --- | --- |
| `state`, `t` | `ground`, `air`, `wall`, `dash`, `climb` or `hurt`, and seconds spent in it |
| `facing` | `1` for right, `-1` for left |
| `fell` | How fast they landed, for dust and squash |
| `safe` | Seconds left that nothing can hurt them |
| `spiked` | Whether they're on a spike |

`hurt(from)` knocks them back and keeps them safe for a moment. `bounce()` sends them up off a spring or an enemy's head.

`on` hears `jump`, `walljump`, `dash`, `land`, `step`, `rung`, `drop` and `hurt`.

## Games seen from above

```js
import { ArteryWalker4, byFeet } from './artery-move2d.js';

const walker = new ArteryWalker4(tiles, { x, y, speed: 86 });
walker.step(1 / 60, { moveX, moveY });

for (const who of byFeet(everyone)) drawPerson(who);
```

Only the feet bump into walls, so people can stand close under one. `byFeet` sorts a list back to front.

## The simple walker

`ArteryWalker2D` in `artery-2d.js` is smaller. It runs and jumps on a list of one-way platforms, with no walls.

```js
const walker = new ArteryWalker2D(new ArteryJuiceDirector(), { x: 300, y: 760, half: 26, speed: 430, jump: 1000, gravity: 2500 });
walker.step(dt, { moveX, jumpHeld, jumpJustPressed }, [{ x: 0, y: 760, w: 2400 }], { x: 0, w: 2400 });
```

Here `jump` is a speed, not a height.
