# Light and shadow in 2D

Lamps, shadows behind walls, glow, water and screen effects for a 2D game.

```js
import { ArteryLight2D } from './artery-light2d.js';

const light = stage.light = new ArteryLight2D(stage.gl, { ambient: [0.2, 0.22, 0.35] });
const torch = light.lamp({ x: 300, y: 200, radius: 220, color: [1, 0.6, 0.25], flicker: 0.4 });
light.setWalls(tiles.outlines());

// every frame, before you draw
light.step(dt);
```

Then draw [the stage](https://artery.wynter.ai/docs/render/2d-stage/) as usual. Everything between `begin()` and `end()` is lit. Walls block the light, and shadows get softer further from what casts them.

Want to see it working? `artery-sdk init --2d` [starts a game](https://artery.wynter.ai/docs/start/new-game/) with all of this in it.

## Lamps

`lamp()` gives you the lamp back. Change any of these whenever you like.

| Field | Default | What it does |
| --- | --- | --- |
| `x`, `y`, `radius` | `0`, `0`, `160` | Where it is and how far it reaches, in world pixels |
| `color`, `power` | Warm, `1` | Its color from 0 to 1, and how strong it is |
| `flicker` | `0` | How much it dances, like a flame |
| `angle`, `spread` | All around | Aims it as a beam, in radians |
| `shadows` | `true` | Whether walls block it |
| `z` | `36` | How high it hangs. Lower lamps bring out more of the painted shading |
| `on` | `true` | Switches it |

It draws up to 32 lamps at once, and 16 of those can cast shadows. Lamps off the screen cost nothing.

Doors and crates that move go in `light.solids` as `{ x, y, w, h, on }`.

## The look

Pass these when you make it, or set them later.

| Option | Default | What it does |
| --- | --- | --- |
| `ambient` | Dark blue | The light with no lamps. `skyAt(hour)` gives you one for any time of day |
| `pixel` | `false` | Draws on the art's own pixel grid, so the light is as chunky as the art |
| `bands` | `0` | Steps of brightness with a dither between them. `0` is smooth |
| `soft` | `5` | Size of the flame. Bigger means softer shadows |
| `bloom`, `bloomFrom` | `0.5`, `0.75` | How much bright spots glow, and how bright they have to be |
| `vignette`, `haze` | `0.25`, `0.05` | Dark corners, and how much the air lights up |
| `tint`, `saturation`, `contrast` | Neutral | The color grade |
| `aura` | `0.35` | How far things that shine by themselves spill over their edges |
| `tilt` | `1` | How flat the floor is, for [maps seen at an angle](https://artery.wynter.ai/docs/render/angled-maps/) |

## Art that shines

Give an image `glow: 1` and it stays bright in the dark. Use it for windows, eyes and embers. `relief` is how much its painted shading answers to a lamp.

```js
stage.sprite(art, 'window', { x, y, height: 40, glow: 1 });
```

## Water

```js
light.water = { y: 420, h: 60, tint: [0.3, 0.5, 0.7], ripple: 1.5, reflect: 0.55 };
```

Everything below `y` becomes water that mirrors what's above it. For puddles and pools, add `pools: true`. Only images drawn with `wet: 1` are water then.

## Flashes and wipes

| Call | What it does |
| --- | --- |
| `burst(x, y, { radius, color, seconds })` | A short burst of light, for a shot or a hit |
| `flash(color, power, seconds)` | One color over the whole screen, fading out |
| `shock(x, y)` | A ring that bends the picture as it spreads |
| `wipe(kind, t)` | Covers the screen as `t` goes from 0 to 1. Takes `fade`, `iris` or `pixels` |

Players who ask for less motion get steady lamps, softer flashes and no shock rings. You don't have to check for it.

## Shadows on the ground

In a game seen from above, people need a shadow that falls away from the lamp:

```js
import { castFrom } from './artery-light2d.js';

const look = { x: hero.x - 12, y: hero.y - 40, w: 24, h: 40 };   // feet on the bottom edge
const lamp = light.strongestAt(hero.x, hero.y);
if (lamp) stage.castShadow('hero', look, castFrom(lamp, hero.x, hero.y));
stage.image('hero', look);
```

## Light in the rules

`light.brightnessAt(x, y)` says how bright a spot is, from 0 to 1. Hand it to [your enemies](https://artery.wynter.ai/docs/gameplay/2d-enemies/) and they'll see less in the dark. It follows a beam, so standing behind a torch counts as dark. It doesn't know about walls, so light counts through them. Where that matters, ask `tiles.sees(lamp.x, lamp.y, x, y)` first.

## On your own canvas

Already painting with canvas 2D? Keep doing that and light the result.

```js
const light = new ArteryLight2D(screen.getContext('webgl2'), { ambient: [0.5, 0.45, 0.6] });
light.show(frame, { x: camera.x, y: camera.y, w: 480, h: 270 }, labels);
```

`frame` is the canvas you painted and the second part is the piece of the world it shows. `labels` is an optional second canvas for text, which stays as bright as you drew it. When the browser gives the graphics context back after taking it away, call `light.restore()`.
