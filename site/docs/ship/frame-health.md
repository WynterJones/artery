# Frame health

Count the slow frames players notice and find out what caused them.

```js
import { ArteryFrameHealth } from './artery-perf.js';

const health = new ArteryFrameHealth({ gl });   // before anything else uses gl

function frame(now) {
  health.frame(now);
  // draw
  requestAnimationFrame(frame);
}

console.table(health.report());
```

An average hides the frames that hurt. Look at `p95` instead: 19 out of 20 frames were at least that fast.

| Number | What it is |
| --- | --- |
| `p50`, `p95`, `worst` | Frame times in milliseconds, over the last 600 frames |
| `stallCount`, `stalls` | Long freezes, with when, how long and the likely cause |
| `textureMB` | Texture memory, counted as it's uploaded |
| `shaders`, `shaderMs` | Shaders built, and how long the game waited for them |

A stall's cause is `shaders`, `textures` or `other`. If it's one of the first two, load that before the player starts.

Call `skip()` when the game pauses or the tab comes back, so the gap isn't counted as a slow frame. Call `reset()` once loading is done.

## Set limits

```js
const problems = health.over({ p95: 18, stalls: 2, textureMB: 256 });
```

You get a list in plain words, or an empty one when all is well. Test on the slowest phone you care about, since a fast computer passes nearly anything.

Return the report from your game's [playtest hook](https://artery.wynter.ai/docs/ship/playtest/) and every build is compared with the last one you accepted.
