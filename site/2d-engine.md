# A 2D game engine that lights your pixel art

Draw flat pictures and hang a lamp. Walls block the light, water reflects the room and bright things glow. Move over the picture to carry a lantern through it.

- [Play Night Lamp](https://artery.wynter.ai/play/side-scroller/)
- [Read the guide](https://artery.wynter.ai/docs/render/2d-engine/)

## Draw from back to front

```js
import { Engine2D } from './src/artery-engine2d.js';

const engine = new Engine2D(canvas, { height: 180 });
engine.enter({ tiles, water }, hero);
engine.lamp({ x: 300, y: 80, radius: 120 });

function frame(dt, alpha) {
  engine.step(dt, hero, alpha);
  if (!engine.begin()) return;
  engine.strip('hills', 40, 0.3);
  engine.stone('rock');
  engine.put('hero', hero.x, hero.y, 24, 32);
  engine.end();
}
```

Your level, your pictures, your order. Everything between `begin` and `end` gets lit.

The camera follows your hero, looks ahead of them and stops at the edges of the level.

## What you don't have to build

### Light and shadow
Lamps, beams and flames that flicker. Shadows get softer further from whatever casts them, and lamps bring out the shading you painted.

### Water
It mirrors what's above it and ripples. Puddles work too.

### Weather and particles
Rain that splashes where it lands, embers, dust, smoke and sparks. They share one pool, so a big fight doesn't slow down.

### Levels from tiles
Draw a level as rows of letters. You get solid ground, ledges, ladders and spikes, and the shadows come from the same walls.

### A hero who feels right
A short grace after a ledge, a jump that remembers an early press, climbing and dashing.

### Weight
A hit holds everything still for a moment, then shoves the camera. Sprites squash and stretch when they land.

### Maps seen at an angle
Tactics games and city builders get a flat floor to light. Lamps make ovals on it, and trees throw their shadows along it. [Dead Reckoning](https://deadreckoning.wynter.ai/) is drawn this way.

## It works with a game you've painted already

Some games draw everything on one canvas. Hand the engine the finished picture and it lights that.

```js
engine.step(dt);
engine.show(painted, { x: 0, y: 0, w: 480, h: 270 });
```

## Questions

### Is it only for pixel art?
No. Set `pixel: false` for smooth, painted pictures.

### Can it do a game seen from above?
Yes. Turn off the camera that looks ahead and use the same lamps, particles and levels. It doesn't draw isometric floors yet.

### What does a player need?
A browser with WebGL2, which every current one has. There's nothing to install.

### Does it use the 3D engine?
No. It has its own small renderer, so a 2D game never downloads Three.js.
