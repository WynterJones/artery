# Play a character

Load a character with bones and moves into a Three.js game, and have it walk, shoot and fall.

```js
import { loadFigure } from './artery-figure.js';

const guards = await loadFigure(THREE, './models/guard.glb');

const guard = guards.make();
scene.add(guard.root);
guard.play('Walk_Loop');

// every frame
const blows = guard.step(dt);
```

Load the file once and call `make()` for each guard. They share the mesh and textures, and each one moves by itself. [Three come with Artery](https://artery.wynter.ai/docs/characters/included-models/), and you can [make your own](https://artery.wynter.ai/docs/art/make-characters/).

## Moves

```js
guard.play('Jog_Fwd_Loop', { speed: 1.2 });
guard.play('Pistol_Shoot', { upper: true });   // the legs keep jogging
if (guard.done(true)) guard.release();         // arms back to the jog
```

A new move melts into the last one. Asking for the move that's already playing changes its speed and nothing else, so you can call `play` every frame.

| Option | What it does | Default |
| --- | --- | --- |
| `upper` | Plays it from the waist up | `false` |
| `fade` | Seconds to melt into it | `0.18` |
| `speed` | How fast it plays | `1` |
| `at` | Seconds into the move to start | `0` |
| `again` | Starts it over, even if it's playing | `false` |

`guards.moves` lists every name in the file. Names that end in `_Loop` go round until you play something else.

## Land a hit when the blade does

`step` returns how many blows landed since the last frame. The times are in the file, so the hit matches the swing at any frame rate.

```js
knight.play('Sword_Attack');
if (knight.step(dt) && near(player)) player.hurt(20);
```

## Put something in a hand

```js
guard.hold(pistol);              // right hand
guard.hold(lantern, 'hand_l');
```

Zero is the middle of the fist. Model a gun with its barrel along +Z and its top along +Y. A sword stands up along +Y. Any other bone works too, like `hold(hat, 'Head')`, and then the object uses that bone's own directions.

## Blow one apart

[Bursts](https://artery.wynter.ai/docs/characters/bursts/) are optional. Load the pieces that belong to a model, and a killing blow can throw them across the room instead of playing `Death01`.

## Shadows, flashes and cost

- **Shadows:** `shadows.casts(guard.root, { moving: true })` is all it takes with [the shadow kit](https://artery.wynter.ai/docs/render/shadows/).
- **A flash when hit:** use `guards.make({ own: true })`, then change `guard.materials`. Without `own`, every guard flashes.
- **Cost:** moving one took 0.018 ms on an M-series Mac, so 20 guards cost about a third of a millisecond.
- **Cleaning up:** `guard.dispose()` removes one. `guards.dispose()` frees the file when the level ends.

The figure never moves its own `root`. Your game decides where it stands, which keeps walls and replays honest. If you want the lunge that was recorded with an attack, `along(move, seconds)` gives you how far it goes. Hand it the move that `play()` gave back, not the name.
