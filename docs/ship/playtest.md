---
title: Playtest every branch
summary: Play a game from a script, compare it with the last good build and get failures in their shortest form.
---
```sh
just serve      # in one terminal
just playtest   # in another
```

It opens a fresh Chrome that you don't see for each branch of your game and plays it. You need Node 22 and Chrome. Games started with `--3d` or `--2d` come with their branches written in `test/playtest.json`. For any other game, write a file like this one and run the player yourself:

```sh
./dist/artery-playtest -scenario playtest.json -url http://localhost:4888/
```

```json
{
  "goal": "Is the tank clear of the walls, and can you read where it's going?",
  "setup": ["wait #start", "click #start"],
  "sequence": ["shot start", "hold KeyW 1200", "expect game.x > 4", "shot moved"],
  "choices": {
    "take the bridge": ["shot fork", "hold KeyD 900", "expect game.onBridge", "shot bridge"],
    "take the tunnel": ["shot fork", "hold KeyA 900", "expect game.inTunnel", "shot tunnel"]
  },
  "live": ["shot road", "down KeyW", "wait 1200", "up KeyW", "expect game.x > 4", "shot end"]
}
```

`choices` are the branches, and all of them are played. `live` runs last with nothing beside it, in real time and with real keys, so its frame times mean something.

| Step | What it does |
| --- | --- |
| `hold KeyW 900` | Holds a key for 900 ms |
| `down KeyW`, `up KeyW` | Presses or lets go, for two keys at once |
| `click`, `press`, `wait` | A click, a key press, or a wait for time or an element |
| `visible`, `text` | Waits until an element or some words show |
| `goto /page` | Opens another page |
| `expect` | Fails the branch when it isn't true after 15 seconds |
| `shot name` | Takes a picture. Each branch needs at least two |
| `eval @stage.js` | In `setup` only. Runs a file next to the scenario, for helpers too long to read in JSON |

## When something fails

The report has the step that broke, the last pictures before it and the shortest list of steps that still breaks it. If your game gives it a replay, that's there too.

```js
window.__ARTERY_PLAYTEST__ = () => ({ p95: health.report().p95, deaths: game.deaths, replay: token });
```

Lower is better for every number. They're compared with the last build you accepted, and a worse one stops the run. When a change is on purpose, run it again with `-accept`.

| Option | What it does |
| --- | --- |
| `-only "take the bridge"` | Plays one branch |
| `-view 375x812` | Picks the screen size |
| `-jobs 3` | Plays three branches at once |
| `-shorten 0` | Skips the search for the shortest failure |
| `-accept` | Keeps these results as the ones to beat |
| `-review` | Has an AI reviewer look at the pictures too |

Chrome somewhere unusual? Put its path in `ARTERY_CHROME`. To play on a faster computer, set `ARTERY_CHECK` to a command that takes the address and steps and prints the same JSON line as `pipelines/playtest/browser.mjs`.

An error in the browser's console or a file that won't load fails the branch too.

It can't hear your game or feel its controls. Put it in someone's hands as well.
