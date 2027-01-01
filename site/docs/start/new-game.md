# Start a new game

One command gives you a workspace with the SDK, a build file and an art catalog.

```sh
artery-sdk init --dir ./my-game --slug my-game --title "My Game"
```

## Or start from a game that already works

```sh
artery-sdk init --dir ./my-game --slug my-game --title "My Game" --fps
artery-sdk init --dir ./my-game --slug my-game --title "My Game" --2d
```

| | `--fps` | `--2d` |
| --- | --- | --- |
| The game | Get past the guards, take the key, get out | Light every fire, stay out of sight, reach the gate |
| Enemies | Guards who hunt, hide, take turns and give up | Guards who notice, chase and warn before they strike |
| Light | A flashlight and lanterns with shadows | Lanterns, moonlight, shadows, water and weather |
| Controls | Mouse and keys, controller and touch | Keys, controller and touch |

Play them first: [Ember Keep](https://artery.wynter.ai/play/first-person/) is `--fps` and [Night Lamp](https://artery.wynter.ai/play/side-scroller/) is `--2d`.

Both come with a title, pause and settings screen, keys players can change, checkpoints and saves, stand-in sounds and music that gets tense. They also come with tests that play the whole game to the end.

The `README.md` in your new game says what to change first and which file it's in.

Add `--sdk` with the path to Artery's `sdk/` folder if the tool can't find it. The folder you name has to be empty.

## What you get

| Path | What it's for |
| --- | --- |
| `core/` | Your game rules in Blood |
| `wasm/` | The browser build of those rules |
| `cli/` | A native build, for tests |
| `site/index.html` | The page your game runs on |
| `site/src/` | The Artery SDK, copied in and checked by hash |
| `site/game/main.js` | Plays the [title cards](https://artery.wynter.ai/docs/ship/boot-cards/) and starts your game |
| `site/game/` | The game itself, with `--2d` or `--fps` |
| `site/assets/brand/cards/` | The title card art |
| `_PLANS/game-art.json` | The [art catalog](https://artery.wynter.ai/docs/art/art-to-game/) |
| `justfile` | `test`, `verify`, `sync-sdk`, `art` and `art-check` |

## Run it

Serve `site/` with any static server. Don't open the file directly, because browsers block modules and WebAssembly from `file://`.

```sh
python3 -m http.server 4900 --directory site
```

## What to change first

- **2D:** draw a level in `site/game/level.js`, then read [2D levels](https://artery.wynter.ai/docs/render/2d-levels/) and [light and shadow](https://artery.wynter.ai/docs/render/2d-light/).
- **First person:** move the walls in `level/the-keep.level.json`, then read [the first-person kit](https://artery.wynter.ai/docs/gameplay/first-person/).
- **Any other 3D game:** start empty and take the closest [genre loop](https://artery.wynter.ai/docs/gameplay/genre-loops/).

Leave the SDK files and the card art alone. Your next sync overwrites them.
