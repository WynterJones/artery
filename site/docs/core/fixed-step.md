# The fixed 60 Hz step

The rules run in whole-number math, so the same input always gives the same battle.

The core steps 60 times a second no matter how fast the screen draws. Positions use fixed-point numbers called Q16.16, where 65,536 means 1 meter. There's no floating point in the rules, so there's nothing for two machines to round differently.

## Step from your frame loop

```js
let owed = 0;
let last = performance.now();
function frame(now) {
  owed = Math.min(owed + (now - last) / 1000, 0.1);
  last = now;
  while (owed >= 1 / 60) {
    engine.step();
    owed -= 1 / 60;
  }
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
```

The `0.1` cap stops a tab that's been asleep from trying to catch up all at once.

## Check two runs match

`artery_checksum(h)` returns one number for the whole world. Two runs with the same seed and the same commands on the same ticks give the same number. [Rooms](https://artery.wynter.ai/docs/gameplay/rooms/) and [replays](https://artery.wynter.ai/docs/gameplay/replays/) rely on it, and `artery verify` checks two known battles from the terminal.

Particles have their own random numbers and step at screen speed. They never change the checksum.
