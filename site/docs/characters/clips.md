# Animation clips

Nine combat moves that blend into each other.

Set two values on a unit and the pose follows: `animState` picks the move and `animT` runs from 0 to 1 through it.

| `animState` | Move |
| --- | --- |
| `0` | Idle |
| `1` | Run |
| `2` | Attack |
| `3` | Strafe |
| `4` | Combo |
| `5` | Dodge |
| `6` | Death |
| `7` | Cheer |
| `8` | Stagger |

## Get the pose

```js
import { evalArteryCharacterDQs } from './artery-anim.js';

const rotations = new Float32Array(64);
const positions = new Float32Array(64);
evalArteryCharacterDQs(unit, timeSec, rotations, positions);
gl.uniform4fv(uBoneQr, rotations);
gl.uniform4fv(uBoneQd, positions);
```

Changing `animState` blends over 130 ms by itself. Set `flash` above zero when a unit gets hit and its upper body flinches.

## Bring your own clips

`sampleGltfTrack` reads step, linear and cubic tracks from a GLB file. Shrink long clips with the [animation packer](https://artery.wynter.ai/docs/art/animation-packs/).
