# Set up Artery

Build the tools and check that the engine works on your machine.

You need Blood 0.0.23, Go, Node and `just`. The audio packers also need `ffmpeg`, and the image tools need ImageMagick. Skip those two until you pack assets.

## Build the tools

```sh
just pipelines   # the Go tools, into dist/
just build       # the tools, the native CLI, artery.wasm and this site
```

`just build` also copies the `artery` command to `~/.local/bin`.

## Check it works

```sh
just verify
```

This type checks and tests the Blood core, replays two fixed battles, checks the SDK copies, and runs the geometry, HTML panel, art and 2D tests. If it passes, you're ready to [start a game](https://artery.wynter.ai/docs/start/new-game/).
