# __TITLE__

An empty scene with Artery's title cards. Before you draw anything, pick an engine: change `artery.json` to `"3d"` or `"2d"`, then run `just sync-sdk`. [Which one?](https://artery.wynter.ai/docs/start/engines/)

Run it:

```sh
just serve
```

Then open http://localhost:4900.

| Path | What it's for |
| --- | --- |
| `site/index.html` | The page your game runs on |
| `site/game/` | Your game. `main.js` is the start of it |
| `site/src/` | Artery, plus files its tools write. `just sync-sdk` replaces them, so don't edit them |
| `core/`, `wasm/`, `cli/` | Rules in Blood, for anything that has to come out the same on every machine |
| `artery.json` | Which of Artery's engines draws the game |
| `_PLANS/game-art.json` | The list of screens and their concept art, for `just art` |

Run `just` on its own to see every command. If Artery moves, set `ARTERY_ROOT` to its folder.
