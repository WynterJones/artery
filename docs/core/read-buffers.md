---
title: Read units, shots and events
summary: Copy the world into arrays you allocate once and reuse every frame.
---
Allocate once at startup, then fill the same memory every frame. Nothing gets created while the game runs.

```js
const stride = e.artery_unit_stride();
const max = 32;
const ptr = e.blood_alloc(max * stride * 4, 4);

function readUnits() {
  const count = e.artery_copy_units(world, ptr, max * stride);
  return { count, view: new Float32Array(e.memory.buffer, ptr, count * stride) };
}
```

Make the `Float32Array` view after each call. If the module's memory grows, an old view goes empty.

## What each record holds

| Record | Numbers | In order |
| --- | --- | --- |
| Unit | 18 | id, team, kind, alive, x, z, yaw, turretYaw, hp, maxHp, animState, animT, recoil, flash, selected, targetIdx, y, coverPct |
| Shot | 8 | kind, x, y, z, vx, vy, vz, lifeTicks |
| Event | 8 | kind, x0, y0, z0, x1, y1, z1, val |
| Particle | 12 | Ready for a GPU instance buffer |

Always ask for the size with the `_stride` functions. Don't type the number in, because units have already grown from 16 to 18.

## Event kinds

| Kind | What happened |
| --- | --- |
| `1` | Rifle shot |
| `2` | Tank fired |
| `3` | Shell exploded |
| `4` | Axe swing |
| `5` | Airstrike |
| `6` | Boost |

Read the events, play their sounds and flashes, then call `artery_clear_events(world)`.
