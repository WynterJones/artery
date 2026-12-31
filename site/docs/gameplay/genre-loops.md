# Start from a genre

Working rules for an action RPG, a shooter and a side-scroller.

Each loop is a complete small game without any drawing. Step it, draw its units and react to its events.

```js
import { ArteryRpgLoop } from './artery-loops.js';

const game = new ArteryRpgLoop({ seed: 2026 });

game.step(dt, { moveX, moveZ, aimWorld, attackJustPressed, dodgeJustPressed, skillJustPressed });
for (const u of game.units) drawUnit(u);
for (const e of game.events) react(e);
```

| Class | Game | Play it |
| --- | --- | --- |
| `ArteryRpgLoop` | 3-hit combo, dodge roll, chests and level-ups | [Obsidian Rift](https://artery.wynter.ai/studio/?slice=2) |
| `ArteryFpsLoop` | First-person shooting with recoil, reloads and headshots | [Bridge Breach](https://artery.wynter.ai/studio/?slice=3) |
| `ArterySideScrollerLoop` | Run, jump, shoot and stomp | [Gorge Runner](https://artery.wynter.ai/studio/?slice=4) |

## Input for each

| Loop | What it reads |
| --- | --- |
| RPG | `moveX`, `moveZ`, `aimWorld`, `attackJustPressed`, `dodgeJustPressed`, `skillJustPressed` |
| Shooter | `moveX`, `moveZ`, `lookDX`, `lookDY`, `aimHeld`, `sprintHeld`, `attackJustPressed`, `fireHeld`, `reloadJustPressed`, `skillJustPressed` |
| Side-scroller | `moveX`, `jumpJustPressed`, `jumpHeld`, `attackJustPressed`, `fireHeld`, `skillJustPressed` |

`lookDX` and `lookDY` are radians for this step. Positive `lookDX` turns right and positive `lookDY` looks down, so mouse movement goes in as it is. Draw the shooter with `game.firstPersonCam`: `eye`, `target`, `up` and `fovY`, which narrows while `aimHeld` is on.

## Events

`events` is emptied at the start of each step, so read it right after. The kinds are `shot`, `slash`, `popup`, `fx` and `sfx`.

For a flat 2D game, use the [2D stage](https://artery.wynter.ai/docs/render/2d-stage/) and [2D movement](https://artery.wynter.ai/docs/render/2d-movement/) instead.
