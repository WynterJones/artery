# Play a rendered game before release

Run the commands from a game checkout. Set ARTERY_ROOT to your Artery checkout. The SDK and the reviewer are independent. A game with another renderer can use the reviewer.

## Add the first-person modules

```sh
"$ARTERY_ROOT/dist/artery-sdk" sync --sdk "$ARTERY_ROOT/sdk" --target site/bell/sdk --cards site/assets/brand/cards --only artery-fps.js,artery-viewmodel.js,artery-actors.js
```

Use check in place of sync to detect drift in the three files and shared title cards. The same modules ship to Studio. The existing ArteryFpsLoop still runs the bridge wave game.

- Use locomotion with your level's floor, move and solid functions. The game supplies a player as g.p, runs advance in steps up to 1/60 second and reads eyes for both camera and hit testing. Y is up. Forward at zero yaw is negative Z.
- Use firearm to create a weapon profile. Keep its initial fields on the simulation object. Call tick, equip, reload and fire from game actions. Feed the same reloadTime and flashTime into pistolRig(T).animate. The reference grip fits a P226. Other frames need grip fitting.
- Use threats to bind a profile to each actor. An ACTIVE actor with sight begins a WIND phase. The aim locks during the tell. Breaking sight cancels the attack. Supply seek, warn and release to control level navigation, sound and damage. Preserve aim and timing in replay frames.
- Pass your game's Three.js namespace into biped, costume and stageLights. The biped faces local +Z. Batch pigment and metal finish by joint, attach a prop to handR, and sample the authored action with normalized phase and recovery. throwOrigin uses the same release pose without a renderer. See Blackward's site/bell/order.js for the wardrobe and scripts/bell-rig-test.mjs for attachment checks.

## Review a browser scenario

```sh
go run "$ARTERY_ROOT/pipelines/playtest/main.go" -scenario scripts/bell-playtest.json -url 'http://localhost:8549/?skipBoot=1' -view 375x812 -review
```

Use a trusted local JSON file. Setup, sequence and the named choices are arrays of wynter check steps. Only the game author supplies executable steps. Each run opens a fresh mini Chrome tab, repeats setup and needs at least two distinct captures. Use unique shot names. Add assertions that establish the outcome before taking the last frame. Use another case's scenario only after adapting its game state and selectors.

Without -review, the runner checks the browser and frames and marks the report captured. With -review, Codex receives the captured images and goal, selects one listed follow-up, then reviews the result in a separate read-only session. Use shareable game frames only. Reports and the named frames stay under tmp/playtests. A failure to run, a blank or repeated image, a rejected visual review or a missing result blocks a pass. Inspect the flagged frames and rerun after fixes. No game files are rewritten or published by the reviewer.

Reviewers can disagree on a frame. Treat findings as claims to inspect. These are ordered stills with scripted steps, so check continuous motion, audio and physical controls separately.
