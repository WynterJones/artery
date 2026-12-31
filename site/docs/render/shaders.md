# Screen looks and color grades

Ten finished looks, five of them graded by a 3D color table from the core.

A look runs after the scene is drawn. Most draw the scene smaller first, which is part of the style and also makes it faster.

| Studio id | Look | Scene size | Color grade |
| --- | --- | --- | --- |
| `ps2_golden` | Warm glow with soft ghosting | 78% | `0` Golden |
| `clean_pbr` | Clean and sharp, for comparing | 100% | None |
| `killzone_grit` | Washed-out war film with grain | 90% | `1` Silver |
| `cel_tactical` | Three-tone cartoon with ink lines | 100% | None |
| `ps1_dither_240p` | Wobbly, dithered and blocky | 40% | None |
| `trinitron_crt` | Curved TV with scanlines | 68% | `0` Golden |
| `grimdark_hell` | Cold steel against hot embers | 95% | `2` Hellfire |
| `valkyria_sketch` | Paper and pencil hatching | 100% | None |
| `sin_noir` | Black and white, except fire | 96% | `3` Noir |
| `flir_nvg` | Green night vision | 82% | `4` Night vision |

[Compare them in Studio](https://artery.wynter.ai/studio/?tab=shaders). The split view shows any look beside the clean one.

## Use one in your game

The shaders are in `studio/src/pipelines.js`. Copy the preset you want from `SHADER_PRESETS` along with its shader mode. Each preset is just settings, so change `bloom`, `grit` and `mix` freely.

## Load a color grade

```js
const ptr = e.blood_alloc(16384 * 4, 4);
e.artery_fill_lut3d(0, ptr, 16384);
```

That's a 16 by 16 by 16 RGBA table for `texImage3D`. To grade screenshots in a photo or video app with the same colors, export a file:

```sh
artery lut 0 golden.cube
```
