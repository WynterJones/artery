# HTML panels in the scene

Put a real form, menu or text on a surface in your 3D world.

`ArteryHtmlPanel` takes an element that's already on your page and draws it on a flat surface in the scene. It's still real HTML, so players click the buttons, type in the fields and tab through it right where it's drawn.

```js
import { ArteryHtmlPanel, writeArteryPanelMvp } from './artery-html.js';

const panel = new ArteryHtmlPanel(gl, document.getElementById('terminal'));
const mvp = new Float32Array(16);

canvas.addEventListener('webglcontextlost', (event) => event.preventDefault());

function frame() {
  requestAnimationFrame(frame);
  if (gl.isContextLost()) return;
  // view-projection, then x, y, z, yaw, width and height in world units
  writeArteryPanelMvp(mvp, viewProjection, 0, 1.4, 0, yaw, 4.3, 2.8);
  panel.update(mvp);
  drawScene();
  panel.draw();
}
```

[Try the Field Terminal](https://artery.wynter.ai/studio/lab/html-panel/), or see it [without browser support](https://artery.wynter.ai/studio/lab/html-panel/?panel=flat).

## What it costs

An idle panel uploads nothing. The texture is made once and refreshed only when the element changes, the canvas resizes or the graphics context comes back.

## Options

| Option | What it does |
| --- | --- |
| `enabled` | `false` always keeps the flat version |
| `visible` | Whether it starts visible |
| `srgb` | `true` if your scene is lit in linear color |
| `onUpload` | Runs when new pixels land |
| `onChange` | Runs when the panel changes by itself. Draw again here if you only draw on demand |

## Read before you ship

It needs HTML-in-Canvas, which was checked on Chrome 159. Everywhere else the element stays a normal overlay, so style it to work both ways. [What happens without support](https://artery.wynter.ai/docs/render/html-panel-fallback/) covers the details.
