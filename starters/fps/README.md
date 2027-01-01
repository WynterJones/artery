# __TITLE__

A first-person game you can play right now. Get past the guards, take the key off the altar and get out through the gate.

```sh
just serve      # play it at http://localhost:4900
just test       # play whole games without a browser, in a few seconds
just playtest   # play every branch in a real browser, while it's being served
```

## Change these first

1. **The building.** Walls, doors and cover are boxes in `level/the-keep.level.json`. Change them, run `just level`, and walking, sight, shots and the guards' routes all follow. The rooms' floors and ceilings are at the top of `site/game/keep.js`.
2. **The guards.** `KINDS` in `site/game/keep.js` says how each kind fights, and `GUARDS` says where they stand. The settings inside `mind` are listed in `site/src/artery-mind.js`.
3. **The light.** `LAMPS` in the same file hangs the lanterns. The flashlight, the moonlight and how dark the corners get are in `site/game/view.js`.
4. **The gun.** How it handles comes from `new pistol` settings at the top of `site/game/game.js`, and what it looks like from `site/game/hands.js`.
5. **The look.** The stone, iron and wood are in `site/assets/tex/`. The guards are two of Artery's characters, in `site/assets/models/`. Make your own from a picture with `artery-figure make`, then name it in `loadFigures` in `site/game/guards.js`.
6. **Blood and guts.** A head shot, or a last shot from close up, blows a guard to pieces. Players can turn it off in the settings. To start with it off, set `gore: false` near the top of `site/game/main.js`. To leave it out for good, also take its button out of `site/index.html` and delete the two `-pieces.glb` files.
7. **The sounds.** They're stand-ins. Each one has a description in `sounds.json`. Edit those, set `ELEVENLABS_API_KEY` and run `just sounds`.

Run `just test` after any of these. It plays the whole keep 8 times, from every checkpoint, and as somebody with a slow trigger finger.

## Where things are

| File in `site/game/` | What it does |
| --- | --- |
| `game.js` | The rules, and nothing else. No screen, so tests can run it |
| `keep.js` | Rooms, lamps, guards, bandages and checkpoints |
| `the-keep.js` | The level after `just level` has been over it. Don't edit this one |
| `view.js` | What you see, drawn by [Artery's 3D engine](https://artery.wynter.ai/docs/render/3d-engine/). How dark, how foggy and how sharp it looks is set at the top |
| `world.js`, `hands.js` | What's built: the keep, your hands and gun |
| `guards.js` | Loads the guards, and picks the move that fits what each one is doing |
| `hud.js` | Health, rounds, the sight and the warnings at the edge of the screen |
| `controls.js` | Keys, mouse, controller and touch buttons. Players can change the keys |
| `sound.js` | Which sound goes with what, where it comes from and when the music gets tense |
| `run.js` | Records a run so it can be played back to the same ending |
| `autoplay.js` | Plays by itself, in the tests |
| `menu.js`, `lettering.js`, `style.css` | The title, pause, settings and ending screens |

`site/src/` is Artery, plus files its tools write. `just sync-sdk` replaces them, so don't edit them. The engine in there, and Three.js under it, are the only things that draw this game, and `just verify` fails if that changes. [Here's why](https://artery.wynter.ai/docs/start/engines/). `core/`, `wasm/` and `cli/` hold a small set of rules in Blood. The game doesn't use them until you move something there.

## Before you ship

- **Your name for old runs.** Change `BUILD` in `run.js` whenever a rule or the level changes. An old recording is then refused instead of going wrong.
- **Doorways.** Leave at least 15 cm more than your widest guard, or some of them will get stuck.
- **New screens.** Paint a concept first with `just art`, then check it with `just art-check`.
- **A real phone and headphones.** The touch buttons and the sounds behind you are there, but only you can say if they're in the right place.

Run `just` on its own to see every command. If Artery moves, set `ARTERY_ROOT` to its folder.
