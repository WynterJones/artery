# The 2D stage

Draw layered scenes, sprites and a following camera in WebGL2.

`ArteryStage2D` draws a scene in one batch per image. It doesn't own your loop or your rules, so call it from whatever you already have.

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
| `image(key, opts)` | Draws one image. Takes `src`, `alpha`, `tint`, `flip` and `depth` |
| `addImage(key, image)` | Adds your own image or canvas |
| `load(key, url)` | Loads an image from a URL |
| `layer(id)` | Gets a layer, so you can move or fade it |
| `follow(x, y, dt, ease)` | Moves the camera and keeps it inside the world |
| `toWorld(clientX, clientY)` | Turns a click into a world position |
| `clipFrame(clip, t)` | Picks the frame of an animation at a time in seconds |
| `destroy()` | Frees the images and listeners |

`begin()` returns `false` while the browser has taken the graphics context away. The stage reloads its own images when it comes back.
