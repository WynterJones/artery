# The fixed 60 Hz step

The rules run in whole-number math, so the same input always gives the same battle.

The core steps 60 times a second no matter how fast the screen draws. Positions use fixed-point numbers called Q16.16, where 65,536 means 1 meter. There's no floating point in the rules, so there's nothing for two machines to round differently.

## Step from your frame loop

```js
import { ArteryFixedClock } from './artery-clock.js';

const clock = new ArteryFixedClock();
addEventListener('mousedown', (e) => clock.input('fire', [], e.timeStamp));

function frame(now) {
  clock.advance(now, (tick, inputs) => {
    for (const { name, args } of inputs) run(name, args);
    engine.step();
  });
  draw(clock.alpha);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
```

Pass each event's own `timeStamp`. The press then lands on the tick it belongs to, so a hit that works at 144 frames a second works at 30.

`alpha` runs from 0 to 1 between two ticks. Use it to blend what you draw, and never inside the rules.

| Call | What it does |
| --- | --- |
| `pause()`, `resume(now)` | Stops and starts. Input is ignored while it's paused |
| `setRate(0.5)` | Slow motion. Every tick still means the same thing |
| `reset(now)` | Back to tick 0 |

Call `input.releaseKeys()` just before `pause()`. The game then hears every button let go, and nothing is stuck when you come back.

After a long stall it catches up by 250 ms at most and drops the rest, so a tab that's been asleep doesn't play itself. `droppedMs` says how much was lost. Set `maxCatchUpMs` to change the limit.

## Check two runs match

`artery_checksum(h)` returns one number for the whole world. Two runs with the same seed and the same commands on the same ticks give the same number. [Rooms](https://artery.wynter.ai/docs/gameplay/rooms/) and [replays](https://artery.wynter.ai/docs/gameplay/replays/) rely on it, and `artery verify` checks two known battles from the terminal.

Particles have their own random numbers and step at screen speed. They never change the checksum.
