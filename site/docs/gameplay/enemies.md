# Enemies that think

Give them eyes, ears and nerve, and let them take turns, use cover and work together.

```js
import { ArterySquad } from './artery-mind.js';

const squad = new ArterySquad(space, { seed: 7, turns: 2 });
const mind = squad.add(enemy, { tactic: 'cover', nerve: 0.6 });

// once a step, with the player's eye
squad.step(1 / 60, { x, y, z, yaw, aiming, low: crouched, lit: 1 });
```

A mind moves `enemy.x` and `enemy.z` around your [compiled level](https://artery.wynter.ai/docs/core/level-space/). Your game reads the rest and draws it: `mind.look` is the way they face, `mind.low` is crouched, `mind.running` is running and `mind.mood` is what they're up to.

| Mood | What's going on |
| --- | --- |
| `calm` | Hasn't noticed anything |
| `curious` | Saw or heard something, and goes to look |
| `fight` | Knows where you are |
| `flank` | Coming round by a way you can't see |
| `retreat`, `cover` | Running to hide, then down behind something |
| `hesitate` | Lost their nerve |
| `search` | Lost you, and checks the places you could be |

## Take turns

```js
if (mind.ready && squad.takeTurn(mind, windup + 0.2)) startAttack(enemy);
// when it goes off
mind.finish();
```

Only `turns` of them attack at once, and the wait between attacks changes so nobody can learn the beat. An enemy behind the player never starts on top of someone else. The [first-person kit](https://artery.wynter.ai/docs/gameplay/first-person/) does this part for you. Set `enemy.mind = mind`.

## Pick a character

| Setting | What it changes | Default |
| --- | --- | --- |
| `tactic` | `hold`, `rush`, `cover` or `flank` | `hold` |
| `nerve` | How much fear breaks them, 0 to 1 | `0.6` |
| `breaks` | `freeze`, or `cover` to run and hide | `freeze` |
| `range` | How close and how far they like to fight, in meters | `[2, 12]` |
| `notice` | Seconds to notice someone close, lit and straight ahead | `0.3` |
| `view`, `fov` | How far and how wide they see | `16`, `2.4` |
| `speed`, `run` | Meters a second | `1.6`, `2.7` |
| `memory` | Seconds they keep searching | `12` |
| `within` | `(x, z) => bool`, ground they won't leave | Anywhere |

Crouching halves how fast they notice you. In the dark it takes them three times as long. Pass `lit` from 0 to 1.

## Patrols

```js
mind.patrol([
  { x: 4, z: -12, wait: 3 },
  { x: 4, z: -20, look: 0, wait: 1 },   // look north for a second
]);
```

They walk from post to post, round and round, and go back to it after a false alarm. With one post they stand there. Two posts in the same spot with a different `look` make a guard who keeps turning to check.

## Noise and nerve

```js
squad.noise(player, 60);        // a gunshot carries 60 meters, a run about 10
mind.press(0.3);                // a near miss
if (mind.order()) surrender(enemy);
squad.remove(mind);             // friends who saw it lose some nerve
```

Aiming at someone wears them down too. `order()` is true when they give up. Someone braver only falters, and telling them again settles it. An order also starts the fight if they hadn't noticed you.

`mind.alert(at)` starts the fight for one of them, and they shout to the rest. Leave out `at` and they have to go and look for you.

## Same seed, same fight

It never reads a clock or `Math.random`. One seed and one set of inputs always play out the same way, so [replays](https://artery.wynter.ai/docs/gameplay/replays/) and tests can count on it. Give each new attempt its own seed, or players will learn the fight by heart.
