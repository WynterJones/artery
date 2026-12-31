---
title: The 16-bit look
summary: Chunky pixels that don't shimmer when a 3D camera turns.
---
`artery-snes-shader.js` gives you the pieces of a Super Nintendo style finish for a 3D scene.

1. Get a small size to draw at with `computeArterySnesFboSize`. It's 320 pixels tall on a wide screen.
2. Draw your scene into a texture that size, with linear filtering.
3. Add the shader code to your final pass and call its two functions.

```js
import { computeArterySnesFboSize, GLSL_ARTERY_SNES_POST_SNIPPET } from './artery-snes-shader.js';

const [w, h] = computeArterySnesFboSize(canvas.clientWidth, canvas.clientHeight);
```

```glsl
vec2 pix;
vec2 uv = arterySnesSubpixelUv(vUv, uSceneSize, pix);
vec3 col = arterySnesBgr555(texture(uScene, uv).rgb, pix);
```

The first function keeps pixel edges steady while the camera moves. The second cuts the colors down to 32 steps per channel. Skip dithering on top of it, because that's what brings the shimmer back.
