---
title: Particle presets
summary: Eight ready-made effects and the ids that fire them.
---
```js
e.artery_vfx_spawn_preset(world, 0, x, 0.1, z);
```

| Number | Studio id | Effect |
| --- | --- | --- |
| `0` | `fx_ordnance` | A big explosion that turns to soot |
| `1` | `fx_inferno` | A burning oil drum |
| `2` | `fx_napalm` | Five pools of fire with drifting smoke |
| `3` | `fx_smoke` | Thick diesel smoke |
| `4` | `fx_sparks` | Sparks that bounce |
| `5` | `fx_vortex` | A spinning column of embers |
| `6` | `fx_muzzle` | A tank gun's muzzle blast |
| `7` | `fx_stress6k` | 6,000 particles, for testing speed |

Don't ship number 7. It's there to find out what your slowest device can take.

## Tune them all at once

```js
e.artery_vfx_set_tunables(world, 1.0, 0.7, 1.0, 1.0); // fire, smoke, wind, ash
```

Turn smoke down first if a phone struggles. Smoke covers the most screen.
