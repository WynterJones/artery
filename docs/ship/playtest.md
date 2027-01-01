---
title: Playtest every branch
summary: Play a game from a script, compare it with the last good build and get failures in their shortest form.
---
```sh
artery-playtest -scenario playtest.json -url http://localhost:4888/
```

It opens a fresh browser session for each branch of your game and plays it. This one runs from the Artery repo and needs our browser runner, so a new game doesn't get its own copy. Games started with `--fps` or `--2d` come with their branches written, and `just playtest` runs them from here.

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
| `expect` | Fails the branch when it isn't true |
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

It can't hear your game or feel its controls. Put it in someone's hands as well.
