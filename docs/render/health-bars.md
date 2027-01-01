---
title: Names and health bars
summary: Names, bars and damage numbers over people's heads, in either engine.
---
```js
import { ArteryBars } from './src/artery-bars.js';

const bars = new ArteryBars(engine);
const bar = bars.follow(foe, { name: 'Butcher', full: 100, lift: 1.9, hp: () => foe.hp });
bars.pop(foe, 12);

// each frame, once the camera's in its place
bars.step(dt);

// when they're gone
bar.remove();
```

`foe` is anything with `x` and `y`, and `z` in 3D. `lift` is how far above it to sit, in the world's own units: metres in 3D, pixels in 2D.

They're ordinary page elements over the canvas, so the words stay sharp when the picture is chunky. The canvas has to fill its parent, and the bars go in beside it.

Screen readers skip all of it, so say what matters in a live region of your own too.
