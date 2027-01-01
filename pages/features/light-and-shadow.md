---
title: Real-time lights and shadows for browser games | Artery
name: Light and shadow
h1: Light that walls really block
summary: Lamps, torches and sunlight with soft shadows for 2D and 3D browser games. Switch the lamps and the torch on and off on the page.
lead: Put out the lamps and there's only your torch. Turn on the torch and the guard's shadow runs down the hall. Hang a lamp and the engine does the rest.
primary: See it in 2D | /2d-engine/
second: Read the 3D guide | /docs/render/shadows/
demo: engine3d
controls: torch lamps look camera who move
poster: light
alt: A knight swinging a fist under a lantern, with a hard shadow thrown across the stone floor
next: 2d-engine 3d-engine features/enemy-ai
---
## In 3D

Shadows are crisp where something touches the ground and get softer further away. They work on any material, and a cut-out texture like a chain or a grate keeps its shape.

- **Lamps** that hang still draw their walls once, then only the people who move
- **A torch** shines from a hand, so shadows don't hide behind whatever casts them
- **Sun or moon** for outside
- **Square shadows** if you want them to match pixel art

In our cellar test a torch, a bulb and four people ran at 60 frames a second on a Mac mini.

## In 2D

<!-- picture: /img/engine/2d-cellar.webp | A hero in a pixel art cellar with lanterns, hard shadows and water on the floor | 1280x800 -->

Flat pictures get the same treatment. The walls of your level block the light, and lamps bring out the shading that's painted in.

- **32 lamps** on screen, 16 of them casting shadows
- **Beams** that flicker like a flame and point where you aim them
- **Things that glow**, like windows, eyes and embers
- **Water** that reflects what's above it
- **Time of day**, from one number

[Play with the switches](/2d-engine/) to see what each one does.

## Two lines for a lamp

```js
// 3D
const engine = new Engine3D(canvas, { lamps: [{ x: 2, y: 2.4, z: -5 }] });

// 2D
engine.lamp({ x: 300, y: 200, radius: 220, color: [1, 0.6, 0.25], flicker: 0.4 });
```

Change where it is, its color or how strong it is whenever you like. The shadows follow.

## Light your enemies care about

Darkness isn't only a look. Tell [the guards](/features/enemy-ai/) how lit the player is, and someone in the dark takes three times as long to notice.
