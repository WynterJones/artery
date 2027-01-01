# Start a new game

One command gives you a workspace with the SDK, a build file and an art catalog.

```sh
./dist/artery-sdk init --dir ../my-game --slug my-game --title "My Game"
```

Run it from your copy of Artery. [Set up Artery](https://artery.wynter.ai/docs/start/setup/) shows how to get one.

## Or start from a game that already works

```sh
./dist/artery-sdk init --dir ../my-game --slug my-game --title "My Game" --3d
./dist/artery-sdk init --dir ../my-game --slug my-game --title "My Game" --2d
```

| | `--3d` | `--2d` |
| --- | --- | --- |
| The game | Get past the guards, take the key, get out | Light every fire, stay out of sight, reach the gate |
| Enemies | Guards who hunt, hide, take turns and give up | Guards who notice, chase and warn before they strike |
| Light | A flashlight and lanterns with shadows | Lanterns, moonlight, shadows, water and weather |
| Controls | Mouse and keys, controller and touch | Keys, controller and touch |

Play them first: [Ember Keep](https://artery.wynter.ai/play/first-person/) is `--3d` and [Night Lamp](https://artery.wynter.ai/play/side-scroller/) is `--2d`.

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
| `site/game/` | The game itself, with `--2d` or `--3d` |
| `artery.json` | Which [engine](https://artery.wynter.ai/docs/start/engines/) draws it |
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
- **Third person or a fixed camera:** start with `--3d`, add a hero, take out the first-person hands and use [`chase()` or `watch()`](https://artery.wynter.ai/docs/render/3d-engine/#the-camera) for the camera.
- **Seen from above:** start with `--2d` and set [`lead: null`](https://artery.wynter.ai/docs/render/2d-engine/).
- **Any other kind of game:** the [genre loops](https://artery.wynter.ai/docs/gameplay/genre-loops/) have rules you can build on.

Leave the SDK files and the card art alone. Your next sync overwrites them. Don't write your own renderer either. [Here's why](https://artery.wynter.ai/docs/start/engines/).
