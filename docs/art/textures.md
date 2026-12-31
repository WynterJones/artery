---
title: Prepare textures
summary: Fill the edges and make normal and material maps from one image.
---
```sh
artery-tex-prep --in orc.png --name orc --out site/assets/tex --size 512
```

You get the color image with its edges filled in, so no white line shows at the seams, and a normal map for surface detail.

| Option | What it does |
| --- | --- |
| `--size` | Width and height, 512 unless you change it |
| `--uv-sheet` | The image is already a full texture sheet |
| `--batch-orm` | Makes material maps for every texture in a folder |

## Pixel art

```sh
artery-tex-prep --pixel --in guard.png --name guard --out site/assets/pixel --ppm 32 --frames 6
```

Every pixel and color comes through exactly as you drew it. You get an indexed PNG, which is usually much smaller, and a small JSON file with the size in meters and where the feet are.

| Option | What it does |
| --- | --- |
| `--ppm` | Pixels in one meter. Use one number for the whole game |
| `--frames` | Frames side by side in the picture |
| `--colors` | Reduces it to this many colors. Leave it off to keep them all, up to 256 |
| `--mips` | For floors and walls you see from far away, so they don't shimmer |

```js
import { loadPixelArt, pixelTexture, pixelQuad, contactShadow } from './artery-pixel.js';

const { meta, image } = await loadPixelArt('./assets/pixel/guard.pixel.json');
const texture = pixelTexture(gl, image, meta);
const quad = pixelQuad(meta, frame);        // meters around the feet
const shadow = contactShadow(meta, height); // radius and opacity
```

Draw the quad at the character's feet and it stands on the floor. If the art slides around between frames, pass `{ planted: true }` and each frame is pinned by its own foot.

## Without any service

```sh
artery-sculpt-3d --in orc.png --out orc.obj --archetype biped --height 2
```

This builds a rough solid from the picture's outline on your own machine. It's fine for a stand-in, and free.
