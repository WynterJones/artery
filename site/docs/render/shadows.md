# Shadows and bullet marks

Cast shadows from a torch or a ceiling bulb in Three.js, and leave marks where shots land.

```js
import { shadowKit } from './artery-shadows.js';

const shadows = shadowKit(THREE, renderer);
shadows.casts(house);
shadows.casts(enemy, { moving: true });

const torch = shadows.lamp({ name: 'torch', fov: 60 });
shadows.receive(wallMaterial, torch);

// every frame, before the scene
torch.aim(eye, lookingAt);
shadows.render(scene);
```

`receive` darkens the whole spot by 0.7 unless you say otherwise. With more than one light in the room, name the one that's blocked. Then a shadow from the torch doesn't dim what a lantern lights.

```js
shadows.receive(wallMaterial, torch, { spot: 0 });     // the scene's first SpotLight
shadows.receive(floorMaterial, lantern, { point: 2 }); // its third PointLight
```

Lights count in the order you added them, and the shadow lamp has to sit where its light does.

Edges are crisp where something touches the ground and get softer further away. It works on any Three.js material, and a cut-out texture keeps its shape.

| Option | What it does | Default |
| --- | --- | --- |
| `fixed` | For a lamp that stays put. Walls are drawn once, then only people | `false` |
| `radius` | Size of the bulb in meters. Bigger is softer | `0.05` |
| `grid` | Shadow squares per meter, for pixel art. 0 is smooth | `0` |
| `fov`, `far` | How wide and how far it reaches | `70`, `16` |
| `size` | Pixels along one side of the map | `1024` |

Set `lamp.on = false` to switch one off, and call `shadows.release(enemy)` when you take something out of the scene. Call `shadows.refresh()` after a door opens, so a fixed lamp draws its walls again.

Writing your own shader? Put `torch.glsl` and `torch.uniforms` in it and multiply that lamp's light by `torchShade(worldPosition)`. The name comes from the lamp's `name`.

## Keep it cheap

Every lamp draws its casters again. In our cellar a torch, a bulb and four people take 312 draw calls and still run at 60 frames a second. Only aim the lamps in the room you're in, and mark the ones on the ceiling `fixed`.

Put the torch a hand's width away from the camera. From the camera's own spot, every shadow hides behind the thing that casts it.

## Bullet marks

```js
import { impactMarks } from './artery-impacts.js';

const marks = impactMarks(THREE, scene);
const hit = space.sweep(muzzle, end);
if (hit) marks.hit(hit, { floor: space.floorAt(hit.x, hit.z) });

marks.step(dt);   // every frame
```

The obstacle's `material` in your [level](https://artery.wynter.ai/docs/art/levels/) picks the look. Brick, concrete, wood and iron come ready, and `looks` adds yours. It keeps 40 marks and 60 flying bits, made once. The oldest goes when a new one needs its place.

Marks glow in the dark unless you pass a `material` that takes light.

## The sun in Studio

Studio's renderer has [its own sun shadow](https://artery.wynter.ai/docs/render/lighting/#shadows).
