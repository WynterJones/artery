# Lighting setups

Five starting points for sun, sky and fog.

| Studio id | Name | Good for |
| --- | --- | --- |
| `apocalypse_dusk` | Apocalypse Golden Dusk | Warm, low sun and haze |
| `midnight_ops` | Midnight Searchlight Ops | Cold moonlight with bright muzzle flashes |
| `blood_eclipse` | Hell-Breach Blood Eclipse | Red skies and boss fights |
| `overcast_ash` | Overcast Concrete Fog | Flat light and mood |
| `studio_daylight` | Clean Look-Dev Daylight | Checking a model honestly |

Check new models under `studio_daylight` first. The dramatic setups hide problems.

[Try them in Studio](https://artery.wynter.ai/studio/?tab=lighting), move the sun, then copy the values out. The presets are in `LIGHTING_RIGS` in `studio/src/pipelines.js`.

## Shadows

The sun casts one 2048 by 2048 shadow map. Keep the lit area close around the action. Stretching that map over a whole level is what makes shadows blocky.

The map follows the camera in whole shadow pixels, so edges stay still while you move. If you write your own, `lockTexels` in `studio/src/renderer.js` does that part.

For torches and ceiling lamps in a Three.js game, use the [shadow kit](https://artery.wynter.ai/docs/render/shadows/).
