# Starters, and light for 2D games

Target: SDK 0.12.0. Follows `BETTER_ENEMIES_AND_LIGHT.md`, which gave 3D games shadows and enemies.

## Why

A new Artery game starts as an empty page (3D) or five coloured boxes (2D). Everything that makes a game
feel good already exists for 3D, but each game has to find it and wire it up. 2D games have no light, no
shadows, no particles and no level grid at all.

## What gets built

### 1. Light for 2D (`sdk/artery-light2d.js`)

One class, two ways in:

- `stage.light = new ArteryLight2D(stage.gl)`. The stage draws its scene, the light shows it.
- `light.show(frame, view)` for a game that draws its own canvas (GangstaBricks).

| Part | How |
| --- | --- |
| Lights | Up to 32 on screen, 16 of them with shadows, point or cone, coloured, with flicker |
| Shadows | One row of a depth texture per light, soft further from the wall |
| Relief | A slope guessed from the painted art, so a wall catches light with no extra maps |
| Finish | Bloom, vignette, grade, banded light with ordered dither for pixel art |
| Screen | Flash, iris, fade and pixel transitions, a water strip that reflects the scene |
| Tall things | `castFrom()` skews a figure's outline along the floor for 3/4 view games |

### 2. Stage additions (`sdk/artery-2d.js`)

Rotation, pivot, skew, solid-colour flash, additive drawing, outlines and cast shadows, still one batch
per image and with no garbage per call.

### 3. Motion and effects

- `artery-fx2d.js`: pooled particles, weather, dash ghosts, squash and stretch.
- `artery-tiles2d.js`: a level grid drawn from text rows. Collision, autotile mask, wall outlines for the
  lights, sight, and drawing only what's on screen.
- `artery-move2d.js`: a platform hero (walls, one-way tops, ladders, wall jump, dash, drop through) and a
  top-down walker.
- `artery-foes2d.js`: patrol, notice, warn, lunge, get knocked back, give up.

### 4. Starters

Real folders in `starters/`, copied by `artery-sdk init`. Not strings inside Go.

- `starters/2d` (`--2d`): a lit platformer with torches, guards, coins, checkpoints and saves.
- `starters/fps` (`--fps`): a small first-person level with a pistol, thinking enemies, shadows,
  a door, sound and music that follows the fight.

Both: fixed clock, rebindable keys, mouse, pad and touch, saves that say when they fail, pause on blur,
frame health, seeded runs, a playtest hook and a scenario that wins and loses.

### 5. GangstaBricks

Street lamps, shop windows, the hydrant spray and the jukebox give light. Everyone casts a shadow away
from the nearest lamp. Motes, rain and steam come from the particle pool. Reduced motion turns off
flicker and weather. No change to rules, saves, copy or screens.

## Rules

- No garbage per frame. Buffers are made once.
- Plain `init` keeps working as it does today.
- Nothing generated may contain a path from the machine that made it.
- Every module stays under 700 lines and has its own test file.
