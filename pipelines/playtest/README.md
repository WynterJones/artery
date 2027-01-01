# Play a rendered game before release

Run the commands from a game checkout. Set ARTERY_ROOT to your Artery checkout. The SDK and the reviewer are independent. A game with another renderer can use the reviewer.

## Add the first-person modules

```sh
"$ARTERY_ROOT/dist/artery-sdk" sync --sdk "$ARTERY_ROOT/sdk" --target site/src --cards site/assets/brand/cards --only artery-fps.js,artery-viewmodel.js,artery-actors.js
```

Use check in place of sync to detect drift in the three files and shared title cards. The same modules ship to Studio. The existing ArteryFpsLoop still runs the bridge wave game.

- Use locomotion with your level's floor, move and solid functions. The game supplies a player as g.p, runs advance in steps up to 1/60 second and reads eyes for both camera and hit testing. Y is up. Forward at zero yaw is negative Z.
- Use firearm to create a weapon profile. Keep its initial fields on the simulation object. Call tick, equip, reload and fire from game actions. Feed the same reloadTime and flashTime into pistolRig(T).animate. The reference grip fits a P226. Other frames need grip fitting.
- Use threats to bind a profile to each actor. An ACTIVE actor with sight begins a WIND phase. The aim locks during the tell. Breaking sight cancels the attack. Supply seek, warn and release to control level navigation, sound and damage. Preserve aim and timing in replay frames.
- Pass your game's Three.js namespace into biped, costume and stageLights. The biped faces local +Z. Batch pigment and metal finish by joint, attach a prop to handR, and sample the authored action with normalized phase and recovery. throwOrigin uses the same release pose without a renderer.

## Play a browser scenario

```sh
go run "$ARTERY_ROOT/pipelines/playtest/main.go" -scenario test/playtest.json -url 'http://localhost:4900/?skipBoot=1' -view 375x812
```

The steps run in the Chrome on this computer, through browser.mjs, which needs Node 22. ARTERY_CHROME names a different Chrome. ARTERY_CHECK names a command to run the steps somewhere else.

Use a trusted local JSON file. Setup, sequence, live and the named choices are arrays of steps. Only the game author supplies executable steps.

- Every run plays the sequence and every choice, each in a fresh Chrome that repeats setup. `-jobs` sets how many play at once, 2 by default. `-only NAME` plays one, and the report then lists the rest as untested.
- `live` is one uninterrupted run with real keys and clicks. It can't use eval, and it plays alone at the end so its frame times count.
- `hold KeyW 900`, `down KeyW` and `up KeyW` press keys for as long as you say. The other steps are click, press, wait, visible, text, goto, expect, eval and shot.
- Each run needs at least two distinct captures with unique shot names. Add assertions that establish the outcome before taking the last frame.

### What it checks

The browser result comes first, and no reviewer can overrule it. A step that fails, a blank or repeated image or a missing result fails the branch. The report then has the step, the last frames before it, the replay when the game offers one and the shortest list of steps that still fails the same way. `-shorten` sets how many extra sessions may look for that list, 12 by default and 0 to skip.

A game can publish numbers and a replay:

```js
window.__ARTERY_PLAYTEST__ = () => ({ p95, stalls, replay: token })
```

Lower is better for every number. Run once with `-accept` to keep the results in `<scenario>.accepted.json` and commit that file. Later runs are compared with it. A branch that used to pass, a branch that disappeared or a number that got worse ends the run as worse. Frame times only count in the live run, with room for a busy machine.

`just playtest-studio` does all of this for Studio, from pipelines/playtest/studio.json.

### Add the image reviewer

With -review, Codex also receives the captured images and goal, selects one listed follow-up, then reviews that branch in a separate read-only session. A scenario needs at least two choices for that. Use shareable game frames only. Reports and frames stay under tmp/playtests. No game files are rewritten or published by the reviewer.

Reviewers can disagree on a frame. Treat findings as claims to inspect. These are ordered stills with scripted steps, so check continuous motion, audio and physical controls separately.
