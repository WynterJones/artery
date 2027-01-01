# Make a 3D model

Go from one picture to a model that's small enough for a browser.

The tools use Blender 5.3 for cleanup and Replicate for the first mesh. You'll need `REPLICATE_API_TOKEN`.

## From your own picture

```sh
node pipelines/model-ps2.mjs --image orc.png --name orc --archetype biped --tris 3600 --preview orc-check.png
```

| Option | Default | What it does |
| --- | --- | --- |
| `--tris` | `3600` | Triangle budget |
| `--height` | `2.0` | Height in meters |
| `--archetype` | `biped` | `beast`, `caster`, `winged_boss`, `biped` or `prop_solid` |
| `--provider` | `auto` | Which service or tool makes the first mesh |
| `--raw-glb` | None | Cleans up a model you already have |

Use a full-body picture on white, arms away from the body and nothing in the hands. Weapons are made separately and attached to bone 15. A [cutout](https://artery.wynter.ai/docs/art/cut-and-pack/) works well as the picture.

## Which way to build it

| Making a | Use |
| --- | --- |
| Person for a Three.js game | [`artery-figure`](https://artery.wynter.ai/docs/art/make-characters/), which gives it bones and moves |
| Monster, or anyone for Studio | An image to model service, then cleanup |
| Vehicle, weapon or building | A Blender script, like `baku-m41-tank.js` |

Hard surfaces melt when an image service makes them, so don't fight it.

`pipelines/asset-forge.mjs` rebuilds the [included models](https://artery.wynter.ai/docs/characters/included-models/). Add `--only marine` for one of them.

## Check it

```sh
node pipelines/check-geometry.mjs
```

This finds surfaces that flicker because they overlap, and holes you can see through.
