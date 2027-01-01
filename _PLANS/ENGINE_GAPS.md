# What the two engines still need

Checked on 2027-01-01 against SDK 0.15.0 by reading the code of all four older games. Nothing here is built yet.

## The goal

Every game draws with `Engine3D` or `Engine2D`, so one fix in `sdk/` reaches all of them.

## Can each game move today?

| Game | Engine | Ready? | What's missing |
| --- | --- | --- | --- |
| Blackward (Bell Street) | 3D | Mostly | `loadModel()` for plain models, and its walls need lighting with engine lamps |
| GangstaBricks | 2D | Mostly | A fixed canvas size for painted screens |
| Dead Reckoning | 2D | Not yet | An isometric floor with flat lamps |
| League of Light | 3D | No | Its 16-bone characters, a battle camera with picking, and battle effects |

Suggested order: Blackward, GangstaBricks, Dead Reckoning, League of Light.

## Blocks a rebuild

1. `loadModel()` in `Engine3D` for models without a skeleton. Small. Blackward and League of Light.
2. A fixed canvas size in `Engine2D`. Small. GangstaBricks.
3. Health bars, names and damage numbers in one shared file. Small. League of Light and Dead Reckoning.
4. `over()`, `pick()` and `place()` in `Engine3D` for a battle camera and tapping on things. Medium. League of Light.
5. More lamps: cheap ones without shadows, chosen around what the camera looks at. Medium. Blackward and League of Light.
6. `sdk/artery-fx3d.js` with particles, beams and ground rings. Medium. League of Light.
7. `sdk/artery-iso2d.js` with an isometric floor and flat lamps. Medium. Dead Reckoning.
8. Code-animated 16-bone characters in Three.js, or new figures made with `artery-figure`. Large. League of Light.

## Lets games drift apart again

1. The starters hand out copies that no update reaches: `menu.js`, `menu.css` and `lettering.js` are identical in both, `run.js`, `sound.js` and `main.js` are more than half alike. Move them into `sdk/` in that order.
2. No older game has an `artery.json`, so `artery-sdk check` can only warn about them. Add one when each game moves.
3. There's no list of games, and no single command that checks which engine and version each one is on.
4. Studio still previews with its own renderer, so a model can look different in the game.
5. The desktop apps of League of Light and Blackward still hold SDK 0.7.0.

## Physics

Neither engine has rigid bodies, joints or ropes. Burst pieces bounce with their own small solver. Three projects are worth a trial, and none has been compiled here yet:

- [baenv/bp](https://github.com/baenv/bp), MIT, 2D bodies, ropes and wheels, written with saves and replays in mind. One author and very new.
- [Joseluk/bbox3d](https://github.com/Joseluk/bbox3d), MIT, 3D bodies and joints. It asks for threads, and [Systole](https://github.com/gensprite-org/systole) has a copy without that.
- [corasan/platelet](https://github.com/corasan/platelet), MIT, text to pixel sprites from 8 sides. Not physics, but useful for 2D casts.

Also looked at: [anomalyco/blood-sound](https://github.com/anomalyco/blood-sound) (MIT, 143 sound presets, needs a newer Blood). Skip blood-fulcrum, blood-apogee and ichor (no licence) and NiubeeGame (GPL-3.0).

## Nice to have

Ready-made lenses (bloom, colour grades, 16-bit), zoom in `Engine2D`, and a message or still picture when WebGL is off.
