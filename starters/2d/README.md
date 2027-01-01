# __TITLE__

A side-scroller you can play right now. Light every fire, keep out of the guards' sight and reach the gate.

```sh
just serve      # play it at http://localhost:4900
just test       # play whole games without a browser, in about a second
just playtest   # play every branch in a real browser, while it's being served
```

## Change these first

1. **A level.** Open `site/game/level.js`. Levels are typed as pictures, so `#` is stone and `-` is a ledge. The list at the top says what every letter does. Then run `just test`, which plays all of them to the end 12 times.
2. **The light.** In the same file, each level says how bright its moon is, what the weather's doing and how high the water sits. The lanterns, fires and windows are in `site/game/view.js`.
3. **How the hero moves.** Look for `new ArteryHero2D` in `site/game/game.js`. Speed, jump, dash and the rest all have settings, and `site/src/artery-move2d.js` lists them.
4. **The guards.** `new ArteryFoe2D`, in the same file. Its settings are at the top of `site/src/artery-foes2d.js`.
5. **The art.** `site/game/pixels.js` paints stand-ins in code. Swap them one at a time for your own pictures, with the same names and sizes.
6. **The sounds.** They're stand-ins as well. Each one has a description in `sounds.json`. Edit those, set `ELEVENLABS_API_KEY` and run `just sounds`.

## Where things are

| File in `site/game/` | What it does |
| --- | --- |
| `game.js` | What's different about this game's rules. The rest are Artery's, in `../src/artery-platformer.js` |
| `level.js` | The levels |
| `view.js` | What you see, drawn by [Artery's 2D engine](https://artery.wynter.ai/docs/render/2d-engine/): light, shadows, water, weather, particles and the camera |
| `controls.js` | Keys, controller and touch buttons. Players can change the keys |
| `sound.js` | Which sound goes with what, and when the music gets tense |
| `run.js` | Records a run so it can be played back to the same ending |
| `autoplay.js` | Plays by itself, behind the title and in the tests |
| `main.js`, `hud.js` | Joins the parts up, and draws the hearts, coins and fires |
| `style.css` | How the title, pause, settings and ending screens look. The screens themselves are in `site/index.html` |

`site/src/` is Artery, plus files its tools write. `just sync-sdk` replaces them, so don't edit them. The engine in there is the only thing that draws this game, and `just verify` fails if that changes. [Here's why](https://artery.wynter.ai/docs/start/engines/). `core/`, `wasm/` and `cli/` hold a small set of rules in Blood. The game doesn't use them until you move something there.

## Before you ship

- **Your name for old runs.** Change `BUILD` in `run.js` whenever a rule or a level changes. An old recording is then refused instead of going wrong.
- **New screens.** Paint a concept first with `just art`, then check it with `just art-check`.
- **A real phone.** The touch buttons are there, but only your thumbs can say if they're in the right place.

Run `just` on its own to see every command. If Artery moves, set `ARTERY_ROOT` to its folder.
