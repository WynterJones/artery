# How it fits together

Blood runs the rules, JavaScript draws and plays them, and offline tools make the files.

An Artery game has three parts. You can use one without the others.

| Part | Where | What it does |
| --- | --- | --- |
| Core | `core/`, `wasm/`, `cli/` | Rules, physics, particles and sound synthesis in Blood |
| SDK | `sdk/` | Browser modules for drawing, sound, input, saves and dialogue |
| Tools | `pipelines/` | Turn paintings, models and recordings into game files |

## The core

The same Blood code builds two ways: `artery.wasm` for browsers and `artery` for the terminal. Both give the same result for the same input, so a battle you test natively plays the same in a browser.

| File | What's in it |
| --- | --- |
| `core/src/math.blood` | Fixed-point math, trig, random numbers and noise |
| `core/src/arena.blood` | Entity handles that notice when they're stale |
| `core/src/spatial.blood` | Ray casts and turning 2D shapes into 3D meshes |
| `core/src/nav_level.blood` | Ramps, pathfinding, cover and trigger zones |
| `core/src/particles.blood` | Fire, smoke and sparks |
| `core/src/lut_sfx.blood` | Color grades and synthesized effects |
| `core/src/dialogue.blood` | Branching dialogue state |
| `core/src/slices.blood` | The two Blood battles you can play in Studio |

## The SDK

The SDK is plain JavaScript modules with no bundler. The [module list](https://artery.wynter.ai/docs/reference/sdk-modules/) says what each one does. Two of them are [the engines](https://artery.wynter.ai/docs/start/engines/), and every game draws with one. The 2D engine, input, saves and [game feel](https://artery.wynter.ai/docs/gameplay/juice/) all work without the WebAssembly core.

## The usual frame

1. Read input.
2. Step the rules at a fixed 60 times a second.
3. Copy units, shots and events out of the core.
4. Draw them, and play sounds for the events.
