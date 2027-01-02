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

`space` is optional. Without it nothing keeps the camera out of walls, which is fine for a fixed camera.

## Light

| Option | Default | What it does |
| --- | --- | --- |
| `lamps` | None | `{ x, y, z, room, color, power }` for each. The nearest ones are lit and cast shadows |
| `lit` | `2` | How many lamps are lit at once, each with its own shadows |
| `glows` | `0` | How many more are lit after those, without shadows. They're cheap, so a big hall can have a few |
| `roomAt` | None | `(x, z) => id`, so a lamp in this room beats a closer one through the wall |
| `torch` | A warm flashlight | The light you carry. `null` for none, and `{ head: true }` straps it to your head, so it tilts when you do |
| `sun` | `null` | `{ color, power, from, reach }` for daylight or moonlight with shadows |
| `sky` | Dim blue | Light from everywhere, as `{ top, ground, power }` |
| `fog` | `0.045` | How fast things fade into `background`. `0` is clear air |
| `lines` | `400` | Rows of pixels in the picture. `0` is as sharp as the screen, and `{ least, most, wide }` follows it between two limits |
| `film` | `true` | Bright light rolls off like film. `false` shows colors exactly as they're painted |
| `painted` | `null` | For a place with its light already in its textures. The lights stay off, and `{ torch, lamp }` says how much a shadow takes away |

The rest are in `LOOK_3D`, at the top of the file. A name it doesn't know stops the game with an error, so a typo can't hide.

`beam(true)` turns the torch on. For third person, also call `beamFrom(x, y, z, tx, ty, tz)` each frame, so it shines from the hand that holds it. `beamFrom(null)` gives it back to the camera.

Change a lamp's `x`, `y`, `z`, `color` or `power` whenever you like, and the light follows. `air(color, fog)` changes what distance fades into, for walking from a street into a cellar.

## Shots

| Method | What you see |
| --- | --- |
| `fire()` | Your muzzle flash, and a kick you feel through `eyes()`. In third person pass the muzzle, `fire({ x, y, z })` |
| `shot(from, x, y, z)` | Somebody else's shot: a line to what they hit and a flash |
| `hit(at, sparks)` | A mark that stays, with bits flying. `at` is what `space.sweep()` gave you |
| `spark(x, y, z, way, n)` | Just the sparks |

Set `engine.hurt = 1` when the player's hit, and the view shakes and settles.

## Places on the screen

| Method | What you get |
| --- | --- |
| `pick(px, py, objects)` | The first of them under a tap or a click, as `{ object, x, y, z, far }` |
| `ground(px, py, height)` | Where that spot on the page meets the floor, for "walk here" |
| `over(x, y, z)` | The other way round: where a place in the world is on the canvas, in pixels from its corner. [Health bars](https://artery.wynter.ai/docs/render/health-bars/) use it |

## The rest

- **`place(object, x, z, yaw)`** stands something on the floor.
- **`inset(top, bottom)`** shifts the picture vertically to leave room for HUD bars at the top or bottom of the screen, keeping `over()`, `pick()` and `ground()` lined up.
- **`sunlight({ color, power, from, reach })`** changes the sun's colour, strength or direction while the game is running.
- **`add(object, { moving, casts })`** puts something in the picture with shadows. `remove(object)` takes it out.
- **`shade(material)`** lets a material that turns up later take shadows too.
- **`reset()`** clears the marks and sparks for a new run.
- **`warm(frame)`** calls your frame once with everything drawn, seen or not. Do it while you're loading, so the first look around a corner doesn't stutter.
- **`calm(true)`** takes out dust, flicker and shake, for people who've asked for less motion.
- **`front`** is a function that's called last, for hands, soft particles or a weapon with its own camera.
- **`lens`** is an effect over the finished picture: `{ open(engine), close(engine), resize(width, height) }`. It gets the light before it's been adjusted for a screen, so end your shader with Three.js's `tonemapping_fragment` and `colorspace_fragment`.

## Battle cameras

For lane battlers and turn-based fights, `BattleCamera` in `artery-battlecam.js` sits on top of `watch()`. Call `frame(allies, foes)` to keep both sides in view, `turn(actor, target)` to swing onto whoever is acting or speaking, or `track(units, dt)` to follow a live clash, then `cam.apply(engine, dt)` each frame.

[Sparks, smoke, beams and loaded models](https://artery.wynter.ai/docs/render/3d-effects/), [characters](https://artery.wynter.ai/docs/characters/figures/), [16-bone procedural rigs](https://artery.wynter.ai/docs/characters/skinning/) and [bodies that come apart](https://artery.wynter.ai/docs/characters/bursts/) are separate files, so a game only downloads what it uses.
