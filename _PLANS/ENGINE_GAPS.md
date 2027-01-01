# What the two engines still need

Checked on 2027-01-01 against SDK 0.17.0. `just games` shows which engine and version each game is on.

## The goal

Every game draws with `Engine3D` or `Engine2D`, so one fix in `sdk/` reaches all of them.

## Where each game is

| Game | Engine | State | What's missing |
| --- | --- | --- | --- |
| Blackward (Bell Street) | 3D | On the engine since 0.16.0 | Nothing. Its archive page stays on its own old renderer on purpose |
| GangstaBricks | 2D | On the engine since 0.16.0 | Nothing. It paints its stage itself and the engine lights it |
| Dead Reckoning | 2D | On the engine since 0.17.0 | Nothing. It paints its stage itself and the engine lights it |
| League of Light | 3D | Not yet | Its 16-bone characters, and a battle camera |

Next: League of Light.

## Built in 0.17.0

- Maps seen at an angle (`artery-iso2d.js`), with flat lamps and shadows that lie on the floor (`tilt` in `Engine2D`).
- A second drawing that tells the lights where things stand (`ArteryGuide2D`), for games that paint their own stage.

## Built in 0.16.0

- Loaded models without a skeleton (`artery-model.js`), effects (`artery-fx3d.js`), cheap lamps without shadows (`glows`), places with painted light (`painted`).
- `over()`, `pick()`, `ground()` and `place()` in `Engine3D`. A fixed canvas size, `zoom` and `over()` in `Engine2D`.
- Names, health bars and damage numbers for both engines (`artery-bars.js`).
- Everything the starters used to hand out as copies: app shell, menus, lettering, runs, controls, sound, the rules and the view of both kinds of game, and the players that test them.
- `artery-sdk games`, and the engine check now sees through renamed and hashed copies.

## Blocks a rebuild

1. Code-animated 16-bone characters in Three.js, or new figures made with `artery-figure`. Large. League of Light.
2. A battle camera that frames two sides and moves between turns, on top of `watch()`. Small. League of Light.

## Lets games drift apart again

1. Studio still previews with its own renderer, so a model can look different in the game.
2. The desktop apps of League of Light and Blackward still hold SDK 0.7.0.
3. Two older games have no `artery.json`, so the check can only warn about them.

## Physics

Neither engine has rigid bodies, joints or ropes. Burst pieces bounce with their own small solver. Three projects are worth a trial, and none has been compiled here yet:

- [baenv/bp](https://github.com/baenv/bp), MIT, 2D bodies, ropes and wheels, written with saves and replays in mind. One author and very new.
- [Joseluk/bbox3d](https://github.com/Joseluk/bbox3d), MIT, 3D bodies and joints. It asks for threads, and [Systole](https://github.com/gensprite-org/systole) has a copy without that.
- [corasan/platelet](https://github.com/corasan/platelet), MIT, text to pixel sprites from 8 sides. Not physics, but useful for 2D casts.

Also looked at: [anomalyco/blood-sound](https://github.com/anomalyco/blood-sound) (MIT, 143 sound presets, needs a newer Blood). Skip blood-fulcrum, blood-apogee and ichor (no licence) and NiubeeGame (GPL-3.0).

## Nice to have

Ready-made lenses (bloom, colour grades, 16-bit), and a message or still picture when WebGL is off. Both games on the engines still carry their own hands or sign code that could move in once a second game wants the same thing.
