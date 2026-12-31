---
title: Game feel
summary: Late jumps, early presses, hit pauses and camera kick in one small class.
---
`ArteryJuiceDirector` handles the forgiving details players notice only when they're missing. It works in 2D and 3D.

```js
import { ArteryJuiceDirector } from './artery-juice.js';

const juice = new ArteryJuiceDirector();

function step(rawDt) {
  if (jumpPressed) juice.bufferAction('jump');
  const dt = juice.step(rawDt);  // slower during a hit pause
  juice.setGrounded(onGround);
  if (juice.canJumpWithCoyote() && juice.hasBuffered('jump')) {
    juice.consumeBuffered('jump');
    juice.consumeCoyote();
    jump();
  }
}
```

Use the `dt` it gives back for your game, or hit pauses won't pause anything.

## Settings

| Option | Default | What it does |
| --- | --- | --- |
| `coyoteTimeMs` | `130` | You can still jump this long after leaving a ledge |
| `inputBufferMs` | `150` | A press this early still counts |
| `apexGravityScale` | `0.48` | Floats at the top of a jump |
| `jumpCutGravityScale` | `1.92` | Letting go early gives a short hop |
| `cornerNudgeMax` | `0.28` | Slides you around a corner you'd have bumped, in meters |
| `aimMagnetismDeg` | `3.2` | Bends a shot toward a near target |
| `stealthGraceMs` | `1350` | Time before a guard starts to notice you |
| `comboWindowSec` | `3.2` | Time between hits that keeps a combo alive |

Start with the defaults. If jumping feels wrong, change `coyoteTimeMs` and `inputBufferMs` before anything else.

## Hits

| Call | What it does |
| --- | --- |
| `triggerHitStop(42)` | Freezes the action for a moment. 35 to 55 ms feels right |
| `kickCamera(dx, dy, 0.2)` | Shoves the camera. Add `shakeOffset` to its position |
| `syncHealthRatio(0.6)` | Drives a health bar with a trailing white part in `delayedHpPct` |
| `recordComboHit()` | Returns the score multiplier, up to 3 |
| `checkProjectileGraze(...)` | `true` when a shot just missed |

## Aim and stealth

`findMagnetizedAimDirection` returns the adjusted shot. `stepStealthNotice` fills a guard's awareness from 0 to 1, and it drains 1.85 times faster once you're hidden.

## Results screens

`buildArcadeGradeCrestSvg('S')` returns a badge for `S`, `A`, `B`, `C` or `KIA`. `filterNonZeroTallyRows` drops the rows that came to nothing.
