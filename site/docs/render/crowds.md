# Draw a crowd

Up to 256 animated characters, with everyone off screen skipped.

`ArteryInstancedCrowdRenderer` puts every character's pose in one texture, then draws all characters of a kind together.

```js
import { ArteryFrustumCuller, ArteryInstancedCrowdRenderer } from './artery-cull.js';

const culler = new ArteryFrustumCuller();
const crowd = new ArteryInstancedCrowdRenderer(gl, 256);

culler.updateFromVP(viewProjection);
const stats = crowd.renderCrowd({
  agents, timeSec, vp: viewProjection, camPos, lightRig,
  rigsByKind, textures, ormTextures, defaultOrmTex, whiteTex, culler,
});
```

`stats` gives you `visibleUnits`, `drawCalls` and `triangles`.

## Skip what's off screen

The culler works on its own too. Give it a point and a radius:

```js
if (culler.testSphere(x, y, z, 2.4)) drawProp();
```

## When you don't need this

With a dozen characters, draw them one at a time. The crowd renderer starts to pay off when you'd otherwise make hundreds of draw calls. [Run the 200-character test](https://artery.wynter.ai/studio/?crowd=1) on your slowest device.
