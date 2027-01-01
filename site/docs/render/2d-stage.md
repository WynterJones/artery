# The 2D stage

Draw layered scenes, sprites and a following camera in WebGL2.

`ArteryStage2D` draws a scene in one batch per image. In a game, use the one inside [the 2D engine](https://artery.wynter.ai/docs/render/2d-engine/), as `engine.stage`.

```js
import { ART, SCENES } from './data/art-kit.js';
import { ArteryStage2D } from './artery-2d.js';

const stage = new ArteryStage2D(canvas, { world: SCENES.pier, viewHeight: 610 });
await stage.addScene(SCENES.pier);
const hero = await stage.loadSprite(ART, ['hero-idle', 'hero-walk-a', 'hero-walk-b']);

function draw(dt) {
  stage.resize(Math.min(devicePixelRatio, 2));
  stage.follow(player.x, player.y - 190, dt);
  if (!stage.begin()) return;
  stage.drawLayers();
  stage.sprite(hero, 'hero-idle', { x: player.x, y: player.y, height: 196 });
  stage.end();
}
```

`SCENES` and `ART` come from [the art tools](https://artery.wynter.ai/docs/art/cut-and-pack/). [Play this one](https://artery.wynter.ai/#art-to-game) on the homepage.

## Options

| Option | Default | What it does |
| --- | --- | --- |
| `world` | Required | World size as `{ w, h }` in pixels. A packed scene works as it is |
| `viewHeight` | World height | World pixels from top to bottom of the screen |
| `pixelArt` | `true` | Keeps edges crisp when zoomed in. Use `false` for painted art |
| `clear` | Near black | Background color as `[r, g, b, a]` |

## Depth

Each layer has a `depth`, which is how far it moves with the camera. Use about `0.3` for far away, `1` where the player stands and `1.3` for things in front.

To stand a character between two layers, name the ones you want:

```js
stage.drawLayers('sky', 'dock');
stage.sprite(hero, 'hero-idle', { x, y, height: 196 });
stage.drawLayers('rail');
```

## Useful methods

| Method | What it does |
| --- | --- |
| `image(key, opts)` | Draws one image. Takes `src`, `alpha`, `tint`, `flip`, `depth`, and the options below |
| `addImage(key, image)` | Adds your own image or canvas |
| `load(key, url)` | Loads an image from a URL |
| `layer(id)` | Gets a layer, so you can move or fade it |
| `follow(x, y, dt, ease)` | Moves the camera and keeps it inside the world. Set `stage.room` to `{ x, y, w, h }` to hold it in one part |
| `castShadow(key, opts, cast)` | Lays an image's shadow on the ground, for [games seen from above](https://artery.wynter.ai/docs/render/2d-light/#shadows-on-the-ground) |
| `outline(key, opts, color)` | Draws a line around an image, to mark what you can use |
| `toWorld(clientX, clientY)` | Turns a click into a world position |
| `clipFrame(clip, t)` | Picks the frame of an animation at a time in seconds |
| `destroy()` | Frees the images and listeners |

`begin()` returns `false` while the browser has taken the graphics context away. The stage reloads its own images when it comes back.

## Turn, lean and flash

These work on `image` and `sprite`.

| Option | What it does |
| --- | --- |
| `rot` | Turns it, in radians, around the point `ox, oy`. `0.5, 1` is the feet |
| `skew` | Leans the top to the right, like grass in the wind |
| `flash` | `[r, g, b, amount]`, one color over the art for a hit |
| `add` | Adds it to what's behind, for fire and sparks |
| `glow` | Keeps it bright in the dark |

## The rest of the kit

| Page | What it adds |
| --- | --- |
| [Levels](https://artery.wynter.ai/docs/render/2d-levels/) | Walls, ledges and ladders typed as text |
| [Running and jumping](https://artery.wynter.ai/docs/render/2d-movement/) | A hero, a walker and a camera that looks ahead |
| [Light and shadow](https://artery.wynter.ai/docs/render/2d-light/) | Lamps, shadows, water and screen effects |
| [Effects](https://artery.wynter.ai/docs/render/2d-effects/) | Dust, sparks, fire and weather |
| [Enemies](https://artery.wynter.ai/docs/gameplay/2d-enemies/) | Guards who notice, chase and warn you |
