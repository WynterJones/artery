# The 3D engine

A camera, lights, shadows and the marks a shot leaves, on top of Three.js.

```js
import { Engine3D, T } from './src/artery-engine3d.js';

const engine = new Engine3D(canvas, {
  lamps: [{ x: 2, y: 2.4, z: -5 }],
  fog: 0.06,
});
engine.space = space;
engine.add(level);
engine.add(guard, { moving: true });

function frame(dt) {
  engine.step(dt);
  engine.eyes(player, alpha);
  engine.draw();
}
```

`T` is Three.js. Get it from here, so your game and the engine share one copy. `space` is [your level](https://artery.wynter.ai/docs/core/level-space/), and it's what keeps the camera out of walls.

Distances are in metres. A yaw of 0 looks down `-Z` and grows to the right.

## The camera

Call one of these each frame, between `step()` and `draw()`.

| Method | What you get |
| --- | --- |
| `eyes(player, alpha, turnX, turnY)` | First person, from [the first-person kit](https://artery.wynter.ai/docs/gameplay/first-person/), with leaning, aiming and recoil |
| `chase(x, y, z, yaw, pitch, zoom)` | Third person. It moves in when a wall gets in the way |
| `watch(x, y, z, tx, ty, tz, zoom)` | A fixed camera at one place, looking at another |
| `look(x, y, z, yaw, pitch, roll, zoom)` | The camera wherever you say |

## Light

| Option | Default | What it does |
| --- | --- | --- |
| `lamps` | None | `{ x, y, z, room, color, power }` for each. The nearest ones are lit and cast shadows |
| `lit` | `2` | How many lamps are lit at once |
| `roomAt` | None | `(x, z) => id`, so a lamp in this room beats a closer one through the wall |
| `torch` | A warm flashlight | The light you carry. `null` for none |
| `sun` | `null` | `{ color, power, from, reach }` for daylight or moonlight with shadows |
| `sky` | Dim blue | Light from everywhere, as `{ top, ground, power }` |
| `fog` | `0.045` | How fast things fade into `background`. `0` is clear air |
| `lines` | `400` | Rows of pixels in the picture. `0` is as sharp as the screen |

The rest are in `LOOK_3D`, at the top of the file. A name it doesn't know stops the game with an error, so a typo can't hide.

`beam(true)` turns the torch on. For third person, also call `beamFrom(x, y, z, tx, ty, tz)` each frame, so it shines from the hand that holds it. `beamFrom(null)` gives it back to the camera.

Change a lamp's `x`, `y`, `z`, `color` or `power` whenever you like, and the light follows.

## Shots

| Method | What you see |
| --- | --- |
| `fire()` | Your muzzle flash, and a kick you feel through `eyes()`. In third person pass the muzzle, `fire({ x, y, z })` |
| `shot(from, x, y, z)` | Somebody else's shot: a line to what they hit and a flash |
| `hit(at, sparks)` | A mark that stays, with bits flying. `at` is what `space.sweep()` gave you |
| `spark(x, y, z, way, n)` | Just the sparks |

Set `engine.hurt = 1` when the player's hit, and the view shakes and settles.

## The rest

- **`add(object, { moving, casts })`** puts something in the picture with shadows. `remove(object)` takes it out.
- **`shade(material)`** lets a material that turns up later take shadows too.
- **`reset()`** clears the marks and sparks for a new run.
- **`warm(frame)`** calls your frame once with everything drawn, seen or not. Do it while you're loading, so the first look around a corner doesn't stutter.
- **`calm(true)`** takes out dust, flicker and shake, for people who've asked for less motion.
- **`front`** is a function that's called last, for hands or a weapon with its own camera.
- **`lens`** is an effect over the finished picture: `{ open(engine), close(engine), resize(width, height) }`. It gets the light before it's been adjusted for a screen, so end your shader with Three.js's `tonemapping_fragment` and `colorspace_fragment`.

[Characters](https://artery.wynter.ai/docs/characters/figures/) and [bodies that come apart](https://artery.wynter.ai/docs/characters/bursts/) are separate files, so a game only downloads what it uses.
