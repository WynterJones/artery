# Artery review fixes

**Status:** Complete, 31 December 2026

Source: Blackward's `_AUDIT/ARTERY_REVIEW.md`, 31 December 2026, written against Artery 0020682. Ships as SDK 0.10.0.

## Artery changes

1. **One definition of space.** `artery-level-pack` derives its grid from the declared bounds and exports occupied cells with floor, top, material and separate move, sight and shot rules. `artery-space.js` answers movement, sight, projectile and path queries from that file. The core grid gets a movable origin. Studio draws the compiled cells over the canyon.
2. **Saves that tell the truth.** A change stays pending until a write succeeds. Two slots, unavailable storage reported, retry on resume, versioned migrations.
3. **Replays that reproduce.** A versioned AR2 format with exact values, no command cap, seed zero, map and build. Damaged or partial recordings are refused with a reason. `artery-clock.js` gives every game one fixed tick, bounded catch-up and timestamped input.
4. **Input per game mode.** Action maps with conflict checks, remapping, matching prompts and a touch control for every action. Reload and reset no longer share R.
5. **Sound with a position.** Listener-relative pan and distance, ambience under dialogue, and a visible cue for each threat.
6. **Pixel textures.** Lossless indexed output with pixels per metre, mip rules and a foot pivot.
7. **Frame health.** 95th percentile frame time, stalls, texture memory and shader compiles.
8. **Playtests.** Every branch in a fresh session, comparison with the last accepted build and the shortest failing step list.
9. **Gates.** Farmwork runs the same checks as `just verify`.

## Left to Blackward or to people

Who surrenders, evidence, routes and light belong to Bell Street. A named phone, headphones and a first-time player need a person.
`artery-fps.js`, `artery-actors.js` and `artery-viewmodel.js` stay byte-identical so Blackward's drift check keeps passing.

## What an independent read of the diff caught

Nine problems, all fixed with a test each before release: chasers missing narrow doorways and trying to climb the sides of ramps, a costly search for targets nobody can reach, a clock that repeated the run when it was reset from inside a step, gamepad triggers stuck across a pause, key repeats pressing twice after a change of map, a rebinding key press reaching the game, replay links naming unknown orders or games, and unmarked save changes lost when the page closed.

## Not built

- Blackward has to sync the new modules and move Bell Street onto the level file, clock and saves. Until then its own versions stay in use.
- Studio shows the compiled level, routes and sight. It has no preview for hand sockets or sprite pivots, and no painted reference room.
- Studio's RPG, shooter and side-scroller still step with the screen and don't record.
