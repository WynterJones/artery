---
title: 3D browser game engine with real shadows | Artery
name: 3D engine
h1: A 3D game engine that runs in a browser tab
summary: Artery's 3D engine does the camera, lamps, shadows, torch and bullet marks for browser games. Try it live on the page.
lead: First person, third person or a camera on the wall. It lights the room, casts the shadows and keeps the camera out of the walls. It's running right here, so press every button.
primary: Play Ember Keep | /play/first-person/
second: Read the guide | /docs/render/3d-engine/
facts: 4 | ways to move the camera; 65 bones | in each character, fingers included; 60 fps | in Ember Keep on a Mac mini
demo: engine3d
controls: camera who move look torch lamps slow shoot burst
poster: 3d-engine
alt: A castle guard standing in a dark stone hall, lit by a lantern and a torch
next: 2d-engine features/light-and-shadow features/picture-to-3d-character
---
## A room, a guard and a light

```js
import { Engine3D } from './src/artery-engine3d.js';

const engine = new Engine3D(canvas, {
  lamps: [{ x: 2, y: 2.4, z: -5 }],
});
engine.space = space;
engine.add(level);
engine.add(guard, { moving: true });

function frame(dt) {
  engine.step(dt);
  engine.eyes(player);
  engine.draw();
}
```

You say what's in the room. The engine works out what's lit, what's in shadow and where the camera fits.

`space` is your level. Walking, sight, shots and the camera all read the same one, so a wall that stops you also stops a bullet and the camera.

## What you don't have to build

### Cameras
Through the player's eyes, behind a hero, fixed in a corner, or wherever you put it. The one behind a hero moves in when there's a wall in the way.

### Lamps with real shadows
Hang as many as you like. The nearest ones are lit and cast shadows, and they can move, change color or go out.

### A torch
It shines from the player's hand, or from a character's. People and furniture throw their shadows down the hall.

### Shots that leave a mark
Muzzle flash, a kick you feel, sparks, and chips in brick, wood, concrete or iron that stay there.

### Chunky or sharp
Draw the picture 400 lines tall with hard pixel edges, or at your screen's own resolution. It's one number.

### Less motion
One switch takes out the dust, flicker and shake for players who've asked for that.

## Every 3D game uses this one

Each game has a small file that says which engine draws it. Artery's checker refuses a game that brings its own camera, lights or renderer.

That's on purpose. When a shadow gets better here, every 3D game gets it with its next update. [Here's how that works](/docs/start/engines/).

## Questions

### Is it Three.js?
Three.js does the drawing, and it comes with the engine. Artery adds the cameras, the lamps and their shadows, the torch, the marks, and a level that everything agrees on.

### What does a player need?
A browser with WebGL2, which every current one has. There's nothing to install.

### Does it work on a phone?
Ember Keep has touch controls and a layout for small screens, and we test it at phone size in a browser. We haven't measured its frame rate on a real phone yet.

### Can it do third person?
Yes. Press Follow in the demo above and you're in third person. The camera comes in closer when you back up against a wall.
