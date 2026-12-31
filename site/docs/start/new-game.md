# Start a new game

One command gives you a workspace with the SDK, a build file and an art catalog.

```sh
artery-sdk init --dir ./my-game --slug my-game --title "My Game"
```

Making a 2D game? Add `--2d` and it starts as a running platformer with plain boxes, ready for your art.

```sh
artery-sdk init --dir ./my-game --slug my-game --title "My Game" --2d
```

Add `--sdk` with the path to Artery's `sdk/` folder if the tool can't find it.

## What you get

| Path | What it's for |
| --- | --- |
| `core/` | Your game rules in Blood |
| `wasm/` | The browser build of those rules |
| `cli/` | A native build, for tests |
| `site/index.html` | The page your game runs on |
| `site/src/` | The Artery SDK, copied in and checked by hash |
| `site/src/main.js` | Plays the [title cards](https://artery.wynter.ai/docs/ship/boot-cards/) and starts your game. With `--2d` it's a playable platformer |
| `site/assets/brand/cards/` | The title card art |
| `_PLANS/game-art.json` | The [art catalog](https://artery.wynter.ai/docs/art/art-to-game/) |
| `justfile` | `test`, `verify`, `sync-sdk`, `art` and `art-check` |

## Run it

Serve `site/` with any static server. Don't open the file directly, because browsers block modules and WebAssembly from `file://`.

```sh
python3 -m http.server 4900 --directory site
```

## What to change first

- **2D:** edit the `platforms` list in `site/src/main.js`, then read [the 2D stage](https://artery.wynter.ai/docs/render/2d-stage/).
- **3D:** start from the closest [genre loop](https://artery.wynter.ai/docs/gameplay/genre-loops/).

Leave the SDK files and the card art alone. Your next sync overwrites them.
