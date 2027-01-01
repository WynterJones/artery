# 2D enemies

Guards who walk a beat, notice you, warn before they strike and lose track of you.

```js
import { ArteryCrowd2D, ArteryFoe2D } from './artery-foes2d.js';

const crowd = new ArteryCrowd2D();
for (const at of tiles.spots('G')) {
  crowd.add(new ArteryFoe2D(tiles, { ...at, on: (mood, foe) => playSound(mood) }));
}

// 60 times a second
crowd.step(1 / 60, hero, { light: light.brightnessAt(hero.x, hero.y), solids });
for (const foe of crowd.foes) {
  if (foe.striking(hero)) hero.hurt(foe.facing);
}
```

They turn around at edges, walls and spikes. They only see what's in front of them, and not through walls. Leave `light` out and it's always day.

## What they do

| Mood | What's going on |
| --- | --- |
| `patrol` | Walking their beat |
| `notice` | They saw something. `foe.seen` climbs from 0 to 1 |
| `chase` | Running at you |
| `windup` | The warning. Show this one clearly |
| `lunge`, `recover` | The strike, then a chance to hit back |
| `search` | They ran to where they last saw you. Now they stop and look both ways |
| `hurt`, `down` | Hit, and out |

`foe.mood` has the current one and `foe.t` has the seconds spent in it. Both are handy for picking a frame.

## Settings

| Option | Default | What it does |
| --- | --- | --- |
| `windup` | `0.42` | Seconds of warning, so it's how fair a fight feels |
| `sight` | `150` | How far they see in good light, in pixels |
| `reach`, `lunge` | `40`, `210` | How close they get before a strike, and how fast it comes |
| `walk`, `run` | `26`, `66` | Speeds in pixels a second |
| `recover` | `0.7` | Seconds they're open after a strike |
| `memory`, `look` | `1.6`, `2.2` | Seconds before they lose you, and seconds they search |
| `hp` | `2` | Hits they can take |

`foe.hurt(hero.facing)` hits one and returns `true` when that was the last hit.

## Keep a group fair

`ArteryCrowd2D` lets one strike at a time, and one shout wakes whoever's close by. Change that with `{ atOnce: 2, shout: 90 }`. `crowd.tension` goes from 0 to 1, ready for [the music](https://artery.wynter.ai/docs/audio/adaptive-music/).

For a 3D game, use [enemies that think](https://artery.wynter.ai/docs/gameplay/enemies/).
