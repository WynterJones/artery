# Set up Artery

Get the code, start a game in one command and build the tools if you want to change them.

```sh
git clone --depth 1 https://github.com/WynterJones/artery
cd artery
```

On a Mac with Apple silicon the tools are already built, in `dist/`. Everywhere else, [build them](#build-the-tools) first.

## Start a game

```sh
./dist/artery-sdk init --3d --dir ../my-game --title "My Game"
cd ../my-game
just serve
```

Open http://localhost:4900 and play it. Use `--2d` for the side-scroller. [Here's what's in the folder](https://artery.wynter.ai/docs/start/new-game/).

Keep your game beside the `artery` folder and its commands find Artery on their own. Anywhere else, set `ARTERY_ROOT` to where Artery is.

## What you need

| To | You need |
| --- | --- |
| Start, play and test a game | [just](https://just.systems), Python 3 and Node 22 |
| [Playtest it in a browser](https://artery.wynter.ai/docs/ship/playtest/) | Chrome |
| Build the Go tools | Go |
| Change the engine's Blood core, or write game rules in Blood | [Blood 0.0.23](https://github.com/anomalyco/blood) |
| Pack sound | `ffmpeg` |
| Cut and pack art | ImageMagick |

`artery.wasm` is in the repo, so you can make a whole game without Blood.

## Build the tools

```sh
just pipelines   # the Go tools, into dist/
just build       # the tools, the native CLI, artery.wasm and this site
```

`just build` needs Blood, and on Linux it needs LLD 23 or newer too. It also copies the `artery` command to `~/.local/bin`.

## Check it works

```sh
just verify
```

This type checks and tests the Blood core, replays two fixed battles, checks the SDK copies, and runs the geometry, HTML panel, art and 2D tests. It needs Blood.
