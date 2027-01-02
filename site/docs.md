# Artery Docs

Every article in one file. Read them one at a time at https://artery.wynter.ai/docs/.

# Get Started

Set up Artery, start a game and open Studio.

## Set up Artery

Get the code, start a game in one command and build the tools if you want to change them.

```sh
git clone --depth 1 https://github.com/WynterJones/artery
cd artery
```

On a Mac with Apple silicon the tools are already built, in `dist/`. Everywhere else, [build them](#build-the-tools) first.

### Start a game

```sh
./dist/artery-sdk init --3d --dir ../my-game --title "My Game"
cd ../my-game
just serve
```

Open http://localhost:4900 and play it. Use `--2d` for the side-scroller. [Here's what's in the folder](https://artery.wynter.ai/docs/start/new-game/).

Keep your game beside the `artery` folder and its commands find Artery on their own. Anywhere else, set `ARTERY_ROOT` to where Artery is.

### What you need

| To | You need |
| --- | --- |
| Start, play and test a game | [just](https://just.systems), Python 3 and Node 22 |
| [Playtest it in a browser](https://artery.wynter.ai/docs/ship/playtest/) | Chrome |
| Build the Go tools | Go |
| Change the engine's Blood core, or write game rules in Blood | [Blood 0.0.23](https://github.com/anomalyco/blood) |
| Pack sound | `ffmpeg` |
| Cut and pack art | ImageMagick |

`artery.wasm` is in the repo, so you can make a whole game without Blood.

### Build the tools

```sh
just pipelines   # the Go tools, into dist/
just build       # the tools, the native CLI, artery.wasm and this site
```

`just build` needs Blood, and on Linux it needs LLD 23 or newer too. It also copies the `artery` command to `~/.local/bin`.

### Check it works

```sh
just verify
```

This type checks and tests the Blood core, replays two fixed battles, checks the SDK copies, and runs the geometry, HTML panel, art and 2D tests. It needs Blood.

## Start a new game

One command gives you a workspace with the SDK, a build file and an art catalog.

```sh
./dist/artery-sdk init --dir ../my-game --slug my-game --title "My Game"
```

Run it from your copy of Artery. [Set up Artery](https://artery.wynter.ai/docs/start/setup/) shows how to get one.

### Or start from a game that already works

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

### What you get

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

### Run it

Serve `site/` with any static server. Don't open the file directly, because browsers block modules and WebAssembly from `file://`.

```sh
python3 -m http.server 4900 --directory site
```

### What to change first

- **2D:** draw a level in `site/game/level.js`, then read [2D levels](https://artery.wynter.ai/docs/render/2d-levels/) and [light and shadow](https://artery.wynter.ai/docs/render/2d-light/).
- **First person:** move the walls in `level/the-keep.level.json`, then read [the first-person kit](https://artery.wynter.ai/docs/gameplay/first-person/).
- **Third person or a fixed camera:** start with `--3d`, add a hero, take out the first-person hands and use [`chase()` or `watch()`](https://artery.wynter.ai/docs/render/3d-engine/#the-camera) for the camera.
- **Seen from above:** start with `--2d` and set [`lead: null`](https://artery.wynter.ai/docs/render/2d-engine/).
- **Any other kind of game:** the [genre loops](https://artery.wynter.ai/docs/gameplay/genre-loops/) have rules you can build on.

Leave the SDK files and the card art alone. Your next sync overwrites them. Don't write your own renderer either. [Here's why](https://artery.wynter.ai/docs/start/engines/).

## Pick an engine

Artery has one engine for 3D games and one for 2D games. Every game draws with one of them.

| | 3D engine | 2D engine |
| --- | --- | --- |
| File | `artery-engine3d.js` | `artery-engine2d.js` |
| Good for | First person, third person, fixed cameras | Side-scrollers, games seen from above, painted scenes |
| Does for you | Camera, lamps, torch, sun, shadows, bullet marks, sparks, dust | Camera, lamps, shadows, glow, water, weather, particles, tile levels |
| Draws with | Three.js, which comes with it | Artery's own [2D stage](https://artery.wynter.ai/docs/render/2d-stage/) |
| See it | [Ember Keep](https://artery.wynter.ai/play/first-person/) | [Night Lamp](https://artery.wynter.ai/play/side-scroller/) |
| Guide | [The 3D engine](https://artery.wynter.ai/docs/render/3d-engine/) | [The 2D engine](https://artery.wynter.ai/docs/render/2d-engine/) |

[A new game](https://artery.wynter.ai/docs/start/new-game/) made with `--3d` or `--2d` already runs on the right one.

### Why a game never brings its own

When a game has its own camera and lights, a better shadow in Artery never reaches it. On a shared engine, it's one [sync](https://artery.wynter.ai/docs/ship/update-sdk/) away.

So `artery.json`, next to your game's `site/` folder, says which engine it uses:

```json
{ "engine": "3d" }
```

`artery-sdk check` reads it and fails if anything in the game's `site/` folder:

- starts WebGL or WebGPU itself
- makes its own `WebGLRenderer`, `ArteryStage2D` or `ArteryLight2D`
- brings Three.js, Pixi, Babylon, Phaser, PlayCanvas or Kaplay of its own, from a package, a web address or a copied file
- says it uses an engine and doesn't

Painting on a plain 2D canvas is fine, for making textures or a picture for the 2D engine to light. A 3D game can use the 2D engine too, for a map or a menu. The check reads JavaScript, TypeScript and the scripts in your pages, minified or not. It won't catch somebody hiding a renderer on purpose.

### If the engine can't do what you need

Add it to the engine in `sdk/`, so the next game gets it too. Most looks don't need that:

- **A different look:** every option is listed at the top of the engine's file.
- **Something of your own in the picture:** the 3D engine gives you `scene`, and the 2D engine gives you `stage`.
- **An effect over the whole 3D picture:** set `engine.lens`.

### Starting empty

A game made without `--3d` or `--2d` says `"none"`, and the check fails as soon as it draws anything. Change it to `"3d"` or `"2d"` and sync, and the engine arrives in `site/src/`.

### Games from before 0.15.0

A game with no `artery.json` still syncs and still passes. The check prints a note that nobody looked at what draws it. Add the file once you've moved the game onto an engine.

## How it fits together

Blood runs the rules, JavaScript draws and plays them, and offline tools make the files.

An Artery game has three parts. You can use one without the others.

| Part | Where | What it does |
| --- | --- | --- |
| Core | `core/`, `wasm/`, `cli/` | Rules, physics, particles and sound synthesis in Blood |
| SDK | `sdk/` | Browser modules for drawing, sound, input, saves and dialogue |
| Tools | `pipelines/` | Turn paintings, models and recordings into game files |

### The core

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

### The SDK

The SDK is plain JavaScript modules with no bundler. The [module list](https://artery.wynter.ai/docs/reference/sdk-modules/) says what each one does. Two of them are [the engines](https://artery.wynter.ai/docs/start/engines/), and every game draws with one. The 2D engine, input, saves and [game feel](https://artery.wynter.ai/docs/gameplay/juice/) all work without the WebAssembly core.

### The usual frame

1. Read input.
2. Step the rules at a fixed 60 times a second.
3. Copy units, shots and events out of the core.
4. Draw them, and play sounds for the events.

## Use Artery Studio

Try shaders, lights, effects, models and sounds on a running game.

[Studio](https://artery.wynter.ai/studio/) runs in the browser. Pick a game along the top, then open the workbench on the right. Press `\` to show or hide it.

### The tabs

| Tab | What you can try |
| --- | --- |
| Shaders | 10 looks, with a split view against the plain render |
| Lighting | 5 light setups, plus sun, fog and fire controls |
| FX | 8 fire, smoke and spark presets |
| Models | A turntable with animation clips and a wireframe view |
| Audio | Sound effects and the three music stems |
| Dialogue | Voiced scenes, barks and voice effects |
| Slices | The five playable games, the canyon's walls and routes, and frame times |
| Systems | Profiles, ranks, saves, replays and your keys |

### The five games

| Game | Controls |
| --- | --- |
| Sector 04 Overpass, strategy | `1` `2` `3` pick a squad, drag to select, right click to move, `Q` airstrike |
| Iron Canyon Blitz, tank action | `WASD` drive, mouse aim, click to fire, `Shift` boost, `Q` salvo |
| Obsidian Rift, action RPG | `WASD` move, click for a 3-hit combo, `Shift` dodge, `Q` nova |
| Bridge Breach, first-person shooter | Click to play, then the mouse looks. `WASD` move, `Shift` sprint, left click fires, hold right click to aim, `R` reload, `Q` grenade, `Esc` pause |
| Gorge Runner, side-scroller | `A` `D` run, `W` or `Space` jump, click or `F` shoot, `Q` slam |

### See what the game sees

In the canyon, open **Slices** and press **Show Walls, Route and Sight**. The boxes are the [compiled level](https://artery.wynter.ai/docs/art/levels/), the line is the way around and the sight line changes color when a wall is in between.

The same tab shows typical and slow frame times, stalls, texture memory and shader time. [Frame health](https://artery.wynter.ai/docs/ship/frame-health/) puts those numbers in your own game.

### Replay a match

The overpass and the canyon can be [recorded](https://artery.wynter.ai/docs/gameplay/replays/). Open **Systems**, record, play and press **Copy Replay**. Anyone can paste it into **Open Replay** or put it in a [link](https://artery.wynter.ai/docs/start/studio-links/). It plays the same match and says whether it ended the same way.

### Take a look with you

Set the sliders how you like them and press **Copy Preset JSON**. Those are the exact values to use in your game.

To work on Studio itself, run `just studio` and open port 4888.

## Link to a Studio view

Open Studio on an exact game, tab, shader, model or replay.

Add these to `/studio/`. You can combine them.

| Setting | Values | What opens |
| --- | --- | --- |
| `slice` | `0` to `4` | One of the five games, in the order they're listed |
| `tab` | `shaders`, `lighting`, `fx`, `models`, `audio`, `dialogue`, `slices`, `systems` | The workbench on that tab |
| `shader` | A shader id, like `cel_tactical` | That look |
| `lighting` | A light id, like `midnight_ops` | That light setup |
| `fx` | An effect id, like `fx_napalm` | The effect, already fired |
| `model` | A model id, like `hellbrute` | The turntable |
| `wire` | `1` | A wireframe, along with `model` |
| `dialogue` | `studio_overpass_codec` or `studio_canyon_brief` | That scene, playing |
| `level` | `1` | The canyon's walls, route and sight line, along with `slice=1` |
| `crowd` | `1` | The 200-character crowd test |
| `room` | A room code | Joins that [room](https://artery.wynter.ai/docs/gameplay/rooms/) |
| `replay` | A replay token | Plays that [replay](https://artery.wynter.ai/docs/gameplay/replays/) |
| `skipBoot` | `1` | No title cards |

### Examples

- [The hellbrute as a wireframe](https://artery.wynter.ai/studio/?model=hellbrute&wire=1)
- [6,000 particles at once](https://artery.wynter.ai/studio/?fx=fx_stress6k)
- [A 200-character crowd](https://artery.wynter.ai/studio/?crowd=1)
- [The canyon with its walls showing](https://artery.wynter.ai/studio/?slice=1&level=1)

The ids are on the [shaders](https://artery.wynter.ai/docs/render/shaders/), [lighting](https://artery.wynter.ai/docs/render/lighting/), [particle presets](https://artery.wynter.ai/docs/core/particle-presets/) and [included models](https://artery.wynter.ai/docs/characters/included-models/) pages.

# Engine Core

The simulation, the WebAssembly build and particles.

## The fixed 60 Hz step

The rules run in whole-number math, so the same input always gives the same battle.

The core steps 60 times a second no matter how fast the screen draws. Positions use fixed-point numbers called Q16.16, where 65,536 means 1 meter. There's no floating point in the rules, so there's nothing for two machines to round differently.

### Step from your frame loop

```js
import { ArteryFixedClock } from './artery-clock.js';

const clock = new ArteryFixedClock();
addEventListener('mousedown', (e) => clock.input('fire', [], e.timeStamp));

function frame(now) {
  clock.advance(now, (tick, inputs) => {
    for (const { name, args } of inputs) run(name, args);
    engine.step();
  });
  draw(clock.alpha);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
```

Pass each event's own `timeStamp`. The press then lands on the tick it belongs to, so a hit that works at 144 frames a second works at 30.

`alpha` runs from 0 to 1 between two ticks. Use it to blend what you draw, and never inside the rules.

| Call | What it does |
| --- | --- |
| `pause()`, `resume(now)` | Stops and starts. Input is ignored while it's paused |
| `setRate(0.5)` | Slow motion. Every tick still means the same thing |
| `reset(now)` | Back to tick 0 |

Call `input.releaseKeys()` just before `pause()`. The game then hears every button let go, and nothing is stuck when you come back.

After a long stall it catches up by 250 ms at most and drops the rest, so a tab that's been asleep doesn't play itself. `droppedMs` says how much was lost. Set `maxCatchUpMs` to change the limit.

### Check two runs match

`artery_checksum(h)` returns one number for the whole world. Two runs with the same seed and the same commands on the same ticks give the same number. [Rooms](https://artery.wynter.ai/docs/gameplay/rooms/) and [replays](https://artery.wynter.ai/docs/gameplay/replays/) rely on it, and `artery verify` checks two known battles from the terminal.

Particles have their own random numbers and step at screen speed. They never change the checksum.

## Walls, sight and shots

Ask one compiled level about feet, eyes, bullets, cameras and routes.

```js
import { ArterySpace } from './artery-space.js';

const level = await (await fetch('./assets/levels/yard.alevel.json')).json();
const space = new ArterySpace(level);

space.move(player, dx, dz, 0.3);            // walks, and slides along walls
player.y = space.floorAt(player.x, player.z);
```

Compile the file with the [level packer](https://artery.wynter.ai/docs/art/levels/). Units are meters and up is `+Y`.

| Method | What it answers |
| --- | --- |
| `blocked(x, z, radius)` | Is there no room for a body here? |
| `move(body, dx, dz, radius)` | Moves `body.x` and `body.z`, and returns how far it got |
| `sight(a, b)` | Can one point see another? Give both a height |
| `sweep(from, to, { radius, rule, into })` | The first thing a bullet or thrown object touches, or `null`. Pass an old answer as `into` to reuse it when you ask hundreds of times a frame |
| `camera(subject, wanted, radius)` | Where a chase camera fits |
| `findPath(from, to, radius)` | The corners to walk through, or `null` |
| `explore(from, { radius, reach }, visit)` | Shows you every spot a body can walk to, nearest first. Return `true` to pick one and get the way there |
| `setSolid(id, on)` | Opens a door or breaks a crate, for all of the above |
| `prepare(radius)` | Builds the route grids for one size of body. Call it while the level loads |

Files compiled for SDK 0.10 still load. Older SDKs can't read new ones, and say so.

Feet step onto anything up to 20 cm high and climb slopes of up to 40 degrees. Taller than that needs a ramp, though anyone can jump down.

### Shots

```js
const hit = space.sweep(muzzle, end, { radius: 0.05 });
if (hit) sparks(hit.x, hit.y, hit.z, hit.normal, hit.material);
```

Sweep from where the shot was to where it is now, every step. A fast shot can't skip a thin wall that way. `hit.id` is the obstacle's name, or `ground`.

### Chase someone

```js
import { ArteryPursuer, Pursuit } from './artery-space.js';

const chase = new ArteryPursuer(space, { radius: 0.3, speed: 2.4 });
if (chase.step(enemy, player, 1 / 60) === Pursuit.BLOCKED) holdPosition(enemy);
```

It walks straight when it can and around corners when it can't. The route leaves room for the body, so a wide enemy won't try a narrow gap. Give a doorway at least 15 cm more than the widest body that should use it. If something the level doesn't know about is in the way, it tries wider detours. After three that go nowhere it says `BLOCKED`, and your game picks something else to do.

For a whole group that notices, hides and takes turns, use a [squad](https://artery.wynter.ai/docs/gameplay/enemies/).

### Which way is forward

Two conventions meet here. The [first-person kit](https://artery.wynter.ai/docs/gameplay/first-person/) and Three.js cameras face `-Z` at yaw zero. `ArteryFpsLoop`, the genre loops and the core face `+X`. Both turn right as yaw grows.

Convert once, where a pose crosses over, with `loopToFieldYaw(yaw)` and `fieldToLoopYaw(yaw)`.

## Ramps, paths and cover

Ground height, group pathfinding and trigger zones, all in the core.

`core/src/nav_level.blood` covers 64 by 32 cells of 1 meter. It's centered on zero until you call `nav_set_origin_milli` with your level's minimum corner, in thousandths of a meter.

Writing your game in JavaScript? [`ArterySpace`](https://artery.wynter.ai/docs/core/level-space/) reads the same level at any size and adds sight, shots and a camera.

### Ground height

Add ramps with `nav_add_ramp`. A ramp rises from `x0` to `x1`, stays flat to `x2` and falls to `x3`. `nav_sample_height_q` gives the height at a point, and `nav_slope_walkable` says whether a step is too steep.

From JavaScript, call `artery_sample_height(h, x, z)` to stand things on the ground.

### Pathfinding

`nav_build_flow_field` works out the way to one goal from every cell. Each unit then reads its direction with `nav_sample_flow_q`. One build serves the whole squad, so it suits groups that share a goal.

Block cells with `nav_add_obstacle_milli`, and use `nav_slide_obstacles_q` to slide a unit along a wall.

### Zones

| Zone | What it does |
| --- | --- |
| Cover | Lowers damage by a percent while a unit stands in it |
| Checkpoint | Gives you its tag when something enters |
| Hazard | The same, for dangerous ground |
| Dialogue | The same, for starting a scene |

Describe a level in JSON and compile it with the [level packer](https://artery.wynter.ai/docs/art/levels/).

## Ray casts and shapes

Hit test 3D triangles, and turn a flat outline into a solid mesh.

### Ray casts

In Blood, build a tree from your triangles once with `bvh_build`, then call `bvh_raycast` as often as you need. Every hit carries the `tag` you gave that triangle, so you know what was hit.

### Turn an outline into a mesh

`artery_extrude_poly` takes a flat outline as `x, z` pairs and builds a solid between two heights. Studio builds its canyon walls this way at startup.

Each vertex it writes is 8 numbers:

```text
px, py, pz, nx, ny, nz, u, v
```

Outlines can bend inward. They can't have holes.

## Load artery.wasm

Start the engine with one fetch and no imports.

```js
const bytes = await (await fetch('./assets/artery.wasm')).arrayBuffer();
const { instance } = await WebAssembly.instantiate(bytes, {});
const e = instance.exports;
e.__wasm_call_ctors?.();

const world = e.artery_create(2026, 0); // seed, then which battle
e.artery_step(world);
```

The empty `{}` is right. The module asks the browser for nothing.

The engine build is 106 KB. The demo on the homepage runs it too.

### Two things that catch people out

- **The world handle is a BigInt.** Pass it back as it is and don't turn it into a number.
- **Your security policy has to allow WebAssembly.** See [hosting](https://artery.wynter.ai/docs/ship/hosting/).

### Use the ready-made wrapper

`studio/src/blood-bridge.js` wraps all of this in `ArteryBloodEngine`, with the buffers already set up. Copy it into your game if you're using the built-in battles.

```js
const engine = await ArteryBloodEngine.load('./assets/artery.wasm');
engine.step();
```

## Read units, shots and events

Copy the world into arrays you allocate once and reuse every frame.

Allocate once at startup, then fill the same memory every frame. Nothing gets created while the game runs.

```js
const stride = e.artery_unit_stride();
const max = 32;
const ptr = e.blood_alloc(max * stride * 4, 4);

function readUnits() {
  const count = e.artery_copy_units(world, ptr, max * stride);
  return { count, view: new Float32Array(e.memory.buffer, ptr, count * stride) };
}
```

Make the `Float32Array` view after each call. If the module's memory grows, an old view goes empty.

### What each record holds

| Record | Numbers | In order |
| --- | --- | --- |
| Unit | 18 | id, team, kind, alive, x, z, yaw, turretYaw, hp, maxHp, animState, animT, recoil, flash, selected, targetIdx, y, coverPct |
| Shot | 8 | kind, x, y, z, vx, vy, vz, lifeTicks |
| Event | 8 | kind, x0, y0, z0, x1, y1, z1, val |
| Particle | 12 | Ready for a GPU instance buffer |

Always ask for the size with the `_stride` functions. Don't type the number in, because units have already grown from 16 to 18.

### Event kinds

| Kind | What happened |
| --- | --- |
| `1` | Rifle shot |
| `2` | Tank fired |
| `3` | Shell exploded |
| `4` | Axe swing |
| `5` | Airstrike |
| `6` | Boost |

Read the events, play their sounds and flashes, then call `artery_clear_events(world)`.

## Every WebAssembly function

All 38 engine functions, grouped by job.

`h` is the world handle. A pointer and a length go in as two numbers.

### World

| Function | What it does |
| --- | --- |
| `artery_create(seed, slice)` | Makes a world. Slice `0` is the overpass, `1` is the canyon |
| `artery_reset(h, seed, slice)` | Starts over in the same memory |
| `artery_destroy(h)` | Frees it |
| `artery_step(h)` | Runs one 60th of a second |
| `artery_tick(h)` | Steps so far |
| `artery_checksum(h)` | One number for the whole state |
| `artery_wave(h)` | Current wave |
| `artery_kills(h)` | Kills so far |

### Commands

| Function | What it does |
| --- | --- |
| `artery_select_mode(h, mode)` | `0` marines, `1` tank, `2` everyone |
| `artery_select_single(h, index)` | Selects one unit |
| `artery_select_box(h, mask)` | Selects units by bit mask |
| `artery_cmd_move(h, x, z, attack)` | Moves the selection. Pass `1` to fight on the way |
| `artery_cmd_focus(h, enemy)` | Everyone selected attacks one enemy |
| `artery_focus_idx(h)` | The enemy they're attacking |
| `artery_cmd_airstrike(h, x, z)` | Calls an airstrike |
| `artery_strike_cd_ms(h)` | Milliseconds until the next one |
| `artery_set_vehicle_input(h, throttle, steer, boost, fire, aimX, aimZ)` | Drives the tank in the canyon |

### Reading the world

| Function | What it does |
| --- | --- |
| `artery_copy_units(h, ptr, cap)` | Writes units and returns how many |
| `artery_copy_projs(h, ptr, cap)` | Writes shots |
| `artery_copy_events(h, ptr, cap)` | Writes events |
| `artery_clear_events(h)` | Empties the event list |
| `artery_unit_stride()` | Numbers per unit |
| `artery_proj_stride()` | Numbers per shot |
| `artery_evt_stride()` | Numbers per event |
| `artery_sample_height(h, x, z)` | Ground height |

### Particles

| Function | What it does |
| --- | --- |
| `artery_vfx_step(h, dt)` | Moves particles by `dt` seconds |
| `artery_vfx_pack(h, camX, camY, camZ, ptr, cap)` | Sorts back to front and writes them |
| `artery_vfx_spawn_preset(h, id, x, y, z)` | Fires a [preset](https://artery.wynter.ai/docs/core/particle-presets/) |
| `artery_vfx_set_tunables(h, fire, smoke, wind, ash)` | Scales each kind. `1` is normal |
| `artery_part_count(h)` | Particles alive |
| `artery_part_max()` | The limit, 8,192 |
| `artery_part_stride()` | Numbers per particle |

### Color, sound and shapes

| Function | What it does |
| --- | --- |
| `artery_fill_lut3d(preset, ptr, len)` | Writes a color grade, 16,384 numbers |
| `artery_sfx_len(id)` | Samples in a sound effect |
| `artery_synth_sfx(id, ptr, len)` | Writes that effect |
| `artery_codec_blip_len(voice)` | Samples in a voice blip |
| `artery_synth_codec_blip(voice, ptr, len)` | Writes that blip |
| `artery_extrude_poly(pts, n, y0, y1, uvScale, out, cap)` | [Turns an outline into a mesh](https://artery.wynter.ai/docs/core/geometry/) |

### Memory

`memory`, `blood_alloc(bytes, align)` and `blood_free(ptr, bytes, align)` come from the Blood runtime. Free with the same size and alignment you asked for.

## Fire, smoke and sparks

8,192 particles that sort, fade and light themselves in one draw call.

Every particle slot exists from startup. Particles die and get reused, so a big explosion doesn't make the browser stop to clean up memory. The target is 0.30 ms a frame for the solver.

### Each frame

```js
e.artery_vfx_step(world, dt);
const n = e.artery_vfx_pack(world, eye.x, eye.y, eye.z, ptr, 8192 * 12);
gl.bufferSubData(gl.ARRAY_BUFFER, 0, new Float32Array(e.memory.buffer, ptr, n * 12));
gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
```

Pass real screen time as `dt`. Particles aren't tied to the 60 Hz step.

### Why it's one draw call

Dark smoke has to cover what's behind it and fire has to glow over it. Artery uses one blend for both:

```js
gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
```

A hot flame writes color with almost no alpha, so it adds light. As it cools it gains alpha and turns into smoke.

### Sorting and soft edges

- **Sorting:** particles go into 16 groups by distance, back to front. Sparks and embers use the last group, so they always draw on top.
- **Soft edges:** the scene's depth is copied before particles draw. Each one fades out as it nears the ground or a wall, so you don't see a hard line.

Studio's `renderer.js` has the full shader. [See it running](https://artery.wynter.ai/studio/?fx=fx_inferno).

## Particle presets

Eight ready-made effects and the ids that fire them.

```js
e.artery_vfx_spawn_preset(world, 0, x, 0.1, z);
```

| Number | Studio id | Effect |
| --- | --- | --- |
| `0` | `fx_ordnance` | A big explosion that turns to soot |
| `1` | `fx_inferno` | A burning oil drum |
| `2` | `fx_napalm` | Five pools of fire with drifting smoke |
| `3` | `fx_smoke` | Thick diesel smoke |
| `4` | `fx_sparks` | Sparks that bounce |
| `5` | `fx_vortex` | A spinning column of embers |
| `6` | `fx_muzzle` | A tank gun's muzzle blast |
| `7` | `fx_stress6k` | 6,000 particles, for testing speed |

Don't ship number 7. It's there to find out what your slowest device can take.

### Tune them all at once

```js
e.artery_vfx_set_tunables(world, 1.0, 0.7, 1.0, 1.0); // fire, smoke, wind, ash
```

Turn smoke down first if a phone struggles. Smoke covers the most screen.

# Rendering

2D games, 3D shaders, shadows, crowds and HTML panels.

## The 2D engine

A camera, light, shadows, particles and weather for games seen from the side or from above.

```js
import { Engine2D } from './src/artery-engine2d.js';

const engine = new Engine2D(canvas, { height: 180 });
await Promise.all(['hills', 'rock', 'hero'].map((name) => engine.load(name, `assets/${name}.png`)));
engine.enter({ tiles, ambient: [0.3, 0.3, 0.45] }, hero);
engine.lamp({ x: 300, y: 80, radius: 120, color: [1, 0.7, 0.4] });

function tick(dt) {
  engine.remember(hero);
  // your rules
  engine.tick(dt, hero);
}

function frame(dt, alpha) {
  engine.step(dt, hero, alpha);
  if (!engine.begin()) return;
  engine.strip('hills', 40, 0.3);
  engine.stone('rock');
  engine.put('hero', hero.x, hero.y, 24, 32);
  engine.fx.draw(engine.stage);
  engine.end();
}
```

Draw from back to front. Distances are world pixels, and `y` points down. The hero is anything with `x` and `y`. The camera looks ahead of one that also has `vx` and a `facing` of `-1` or `1`, which [hero movement](https://artery.wynter.ai/docs/render/2d-movement/) gives you.

### Options

| Option | Default | What it does |
| --- | --- | --- |
| `height` | `180` | World pixels from top to bottom on a wide screen |
| `size` | `null` | `{ w, h }` for a game painted at one size. The canvas keeps that many pixels, however big the page shows it |
| `stretch` | `2` | How many times that a tall phone can see |
| `pixel` | `true` | `false` for smooth, painted pictures |
| `lead` | `{ ahead: 34, rise: 22 }` | How far the camera looks ahead. `null` for games seen from above |
| `tilt` | `1` | How flat the floor is, for [maps seen at an angle](https://artery.wynter.ai/docs/render/angled-maps/) |
| `light` | Soft glow, dark corners | `bloom`, `vignette`, `soft`, `seep` and `relief`, from [light and shadow](https://artery.wynter.ai/docs/render/2d-light/) |
| `particles` | `700` | The most there can be at once |
| `shake` | `24` | World pixels of shake at full strength |

The rest are in `LOOK_2D`, at the top of the file.

### A new place

`enter()` starts a level. It takes `tiles` from [2D levels](https://artery.wynter.ai/docs/render/2d-levels/), or `w` and `h` for a place without any. It also takes `solids` and `walls` for shadows, `water`, `weather`, and the mood in `ambient`, `haze` and `tint`.

Hang the lamps after it, because `enter()` takes the old ones down.

`engine.zoom = 2` moves the camera in, and `1` is back to normal.

### Drawing

| Method | What it draws |
| --- | --- |
| `put(key, x, y, w, h, sx, sy)` | One picture, standing on `x`, `y` |
| `cell(…)`, then `draw(key)` | The same, with `flip`, `tint`, `rot`, `glow`, `alpha`, `depth` or `wet` changed first |
| `strip(key, y, depth)` | One picture side by side, all the way across. A lower `depth` is further away |
| `stone(key)` and `pieces(key, where)` | The level's solid blocks, then its ledges, ladders and spikes |

### Weight

- **`hit(ms, kick, power)`** holds everything still for a moment, then shoves the camera. Multiply your clock by `engine.rate`.
- **`shove(x, y, power)`** is just the shove.
- **`iris(much, x, y)`** closes the picture in to a circle, for changing levels.
- **`calm(true)`** takes out shake and weather, and turns flashes down to about an eighth.

`over(x, y)` says where a place in the level is on the canvas, in pixels from its corner, which is how [health bars](https://artery.wynter.ai/docs/render/health-bars/) stay over people's heads.

### If you paint your own canvas

Some games draw everything on one 2D canvas already. Skip `begin()` and `end()`, and give the engine the finished picture to light:

```js
engine.step(dt);
engine.show(painted, { x: 0, y: 0, w: 480, h: 270 });
```

On a map seen at an angle, hand `show()` [a guide](https://artery.wynter.ai/docs/render/angled-maps/#if-you-paint-your-own-canvas) too, so trees and people are lit from their feet.

### The parts

They're all there if you need one: `stage`, [`light`](https://artery.wynter.ai/docs/render/2d-light/), [`fx`](https://artery.wynter.ai/docs/render/2d-effects/), [`juice`](https://artery.wynter.ai/docs/gameplay/juice/), `squash` and `lead`. Use the engine's, and don't make your own.

## The 2D stage

Draw layered scenes, sprites and a following camera in WebGL2.

`ArteryStage2D` draws a scene in one batch per image. In a game, use the one inside [the 2D engine](https://artery.wynter.ai/docs/render/2d-engine/), as `engine.stage`.

```js
import { ART, SCENES } from './data/art-kit.js';
import { ArteryStage2D } from './artery-2d.js';

const stage = new ArteryStage2D(canvas, { world: SCENES.pier, viewHeight: 610 });
await stage.addScene(SCENES.pier);
const hero = await stage.loadSprite(ART, ['hero-idle', 'hero-walk-a', 'hero-walk-b']);

function draw(dt) {
  stage.resize(Math.min(devicePixelRatio, 2));
  stage.follow(player.x, player.y - 190, dt);
  if (!stage.begin()) return;
  stage.drawLayers();
  stage.sprite(hero, 'hero-idle', { x: player.x, y: player.y, height: 196 });
  stage.end();
}
```

`SCENES` and `ART` come from [the art tools](https://artery.wynter.ai/docs/art/cut-and-pack/). [Play this one](https://artery.wynter.ai/#art-to-game) on the homepage.

### Options

| Option | Default | What it does |
| --- | --- | --- |
| `world` | Required | World size as `{ w, h }` in pixels. A packed scene works as it is |
| `viewHeight` | World height | World pixels from top to bottom of the screen |
| `pixelArt` | `true` | Keeps edges crisp when zoomed in. Use `false` for painted art |
| `clear` | Near black | Background color as `[r, g, b, a]` |

### Depth

Each layer has a `depth`, which is how far it moves with the camera. Use about `0.3` for far away, `1` where the player stands and `1.3` for things in front.

To stand a character between two layers, name the ones you want:

```js
stage.drawLayers('sky', 'dock');
stage.sprite(hero, 'hero-idle', { x, y, height: 196 });
stage.drawLayers('rail');
```

### Useful methods

| Method | What it does |
| --- | --- |
| `image(key, opts)` | Draws one image. Takes `src`, `alpha`, `tint`, `flip`, `depth`, and the options below |
| `addImage(key, image)` | Adds your own image or canvas |
| `load(key, url)` | Loads an image from a URL |
| `layer(id)` | Gets a layer, so you can move or fade it |
| `follow(x, y, dt, ease)` | Moves the camera and keeps it inside the world. Set `stage.room` to `{ x, y, w, h }` to hold it in one part |
| `castShadow(key, opts, cast)` | Lays an image's shadow on the ground, for [games seen from above](https://artery.wynter.ai/docs/render/2d-light/#shadows-on-the-ground) |
| `outline(key, opts, color)` | Draws a line around an image, to mark what you can use |
| `toWorld(clientX, clientY)` | Turns a click into a world position |
| `clipFrame(clip, t)` | Picks the frame of an animation at a time in seconds |
| `destroy()` | Frees the images and listeners |

`begin()` returns `false` while the browser has taken the graphics context away. The stage reloads its own images when it comes back.

### Turn, lean and flash

These work on `image` and `sprite`.

| Option | What it does |
| --- | --- |
| `rot` | Turns it, in radians, around the point `ox, oy`. `0.5, 1` is the feet |
| `skew` | Leans the top to the right, like grass in the wind |
| `flash` | `[r, g, b, amount]`, one color over the art for a hit |
| `add` | Adds it to what's behind, for fire and sparks |
| `glow` | Keeps it bright in the dark |

### The rest of the kit

| Page | What it adds |
| --- | --- |
| [Levels](https://artery.wynter.ai/docs/render/2d-levels/) | Walls, ledges and ladders typed as text |
| [Running and jumping](https://artery.wynter.ai/docs/render/2d-movement/) | A hero, a walker and a camera that looks ahead |
| [Light and shadow](https://artery.wynter.ai/docs/render/2d-light/) | Lamps, shadows, water and screen effects |
| [Effects](https://artery.wynter.ai/docs/render/2d-effects/) | Dust, sparks, fire and weather |
| [Enemies](https://artery.wynter.ai/docs/gameplay/2d-enemies/) | Guards who notice, chase and warn you |

## 2D levels

Type a level as rows of text and get collision, shadows, sight and drawing from it.

```js
import { ArteryTiles2D } from './artery-tiles2d.js';

const tiles = new ArteryTiles2D([
  '#..........#',
  '#..--......#',
  '#.P....H.^.#',
  '############',
], { size: 16 });

const start = tiles.spots('P')[0];   // { x: center, y: feet }
light.setWalls(tiles.outlines());
```

What you see, what stops you and what makes a shadow all come from the same rows, so they always agree.

### The letters

| Letter | What it is |
| --- | --- |
| `#` | Solid |
| `-` | A ledge you can jump up through and drop down from |
| `H` | A ladder |
| `^` | A spike |
| `.` or a space | Nothing |

Any other letter is a marker. It doesn't block anything, and `tiles.spots('P')` finds it. To add a letter of your own, pass `kinds: { B: Tile.Solid }`.

The sides of the level are solid. Above and below it are open.

### Draw it

```js
tiles.eachVisible(stage, (cx, cy, kind, letter) => {
  stage.image('stone', { x: cx * 16, y: cy * 16, w: 16, h: 16, src: EDGES[tiles.mask(cx, cy)] });
});
```

`mask` adds up which neighbors match, as up 1, right 2, down 4 and left 8. That makes 16 pictures, one for every edge and corner.

### Things that move

Doors, lifts and crates are boxes you pass along with the level.

```js
const lift = { x: 200, y: 160, w: 48, h: 8, dx: 0, dy: -0.5, ledge: true };
hero.step(1 / 60, controls, [lift]);
```

Whoever stands on one rides along by `dx` and `dy` each step. Set `on: false` to open a door. Put the same boxes in [`light.solids`](https://artery.wynter.ai/docs/render/2d-light/) and they'll throw shadows too.

### Also here

| Call | What it does |
| --- | --- |
| `at(x, y)` | The kind of cell at a world position |
| `set(cx, cy, kind)` | Changes a cell, like a wall that breaks. Call `outlines()` again for the lights |
| `sees(ax, ay, bx, by, solids)` | Whether one point can see another |
| `slide(body, dx, dy, tiles, solids)` | Moves any body and stops it at walls. Fast ones can't skip through |
| `overlaps(a, b)` | Whether two bodies touch |

## Maps seen at an angle

An isometric floor for the 2D engine, with lamps and shadows that lie flat on it.

```js
import { Engine2D } from './artery-engine2d.js';
import { ArteryIso2D } from './artery-iso2d.js';

const iso = new ArteryIso2D({ tileW: 40, tileH: 20, x: 320, y: 60 });
const engine = new Engine2D(canvas, { size: { w: 640, h: 360 }, tilt: iso.tilt, lead: null });

engine.enter({ w: 640, h: 360, walls: iso.walls(8, 8, (x, y) => map[y][x].high) });
const fire = iso.at(3.5, 2.5);
engine.lamp({ x: fire.x, y: fire.y, radius: iso.reach(3), color: [1, 0.6, 0.3] });
```

`tilt` is what makes it work. A lamp's light becomes a flat oval on the floor, and shadows run along the floor instead of down the screen.

[Dead Reckoning](https://deadreckoning.wynter.ai) is drawn this way.

### Places on the map

Map places count in tiles. Tile 3, 2 runs from 3 to 4 and from 2 to 3, so its middle is `3.5, 2.5`. `x` goes down to the right, and `y` goes down to the left.

| Call | What it gives you |
| --- | --- |
| `at(x, y, up)` | Where a map place is in the picture. `up` lifts it off the floor, in pixels |
| `cell(px, py)` | The tile under a spot in the picture, for clicks |
| `spot(px, py)` | The same, without rounding |
| `reach(tiles)` | A lamp's `radius`, from a distance in tiles |
| `angle(dx, dy)` | A beam's `angle`, from a direction on the map |
| `trace(g, x, y, { up, size })` | A tile's outline, added to a canvas path |
| `walls(w, h, high)` | Every tile that stops light. `high` gives `0` for open, `1` for a full tile, or something between for a tree |
| `post(x, y, size, list)` | The same for one thing anywhere on the map, like a person between two tiles |
| `order` | Sorts things back to front: `things.sort(iso.order)` |

`iso.x` and `iso.y` are the map's far corner. Change them when the canvas changes size.

### Things that stand up

A tree is drawn up the screen, but it stands on one spot. Tell the engine, and the whole tree is lit from where its feet are:

```js
const c = engine.cell(p.x, p.y, 24, 48);
c.stand = 1;
engine.draw('tree');
```

Draw the floor first, then everything that stands, nearest last.

### If you paint your own canvas

Paint a guide next to it. It's a second picture that says what each pixel is, and it takes the same numbers as `drawImage`:

```js
import { ArteryGuide2D } from './artery-iso2d.js';

const guide = new ArteryGuide2D(640, 360);

// every frame
guide.clear({ glow: 1 });                       // the sky stays as painted
guide.floor(ground, 0, 0);                      // flat, and only lit by lamps
guide.stand(tree, x, y, 47);                    // row 47 of the tree touches the floor
guide.stand(hero, hx, hy, 30, { glow: 0.5 });   // half lit, so they never vanish
engine.show(painted, view, words, guide);
```

`glow` goes from `0` to `1`. At `1` a picture looks exactly as you painted it, and lamps can only make it brighter.

The guide remembers each image's outline. If you paint over an image you've already handed in, call `guide.forget(image)`.

### Two lamp settings that help here

- **`tall`** is how high things are for shadows, in pixels. Raise it for tall trees.
- **`aura`** is how far things that shine by themselves spill over their edges. Turn it down when small, bright figures need crisp outlines.

## 2D running and jumping

A hero who runs, jumps, dashes and climbs, a walker for games seen from above, and a camera for both.

```js
import { ArteryHero2D, ArteryCameraLead } from './artery-move2d.js';

const hero = new ArteryHero2D(tiles, { x: start.x, y: start.y, on: (what) => playSound(what) });
const cam = new ArteryCameraLead().snap(hero);

// 60 times a second
hero.step(1 / 60, { moveX, moveY, jump, jumpHeld, dash });

// every frame
cam.step(dt, hero);
stage.follow(cam.x, cam.y, dt);
```

`tiles` is [your level](https://artery.wynter.ai/docs/render/2d-levels/). `jump` and `dash` are true for one step, when the button goes down. `x, y` is where the feet are and `y` points down.

Late jumps, early presses, short hops and a softer top of the jump are all built in.

### Settings

| Option | Default | What it does |
| --- | --- | --- |
| `speed` | `118` | Running speed in pixels a second |
| `jump` | `56` | How high a full jump goes, in pixels |
| `rise` | `0.36` | Seconds to the top of it |
| `late`, `early` | `0.09`, `0.12` | Seconds of forgiveness after an edge and before landing |
| `dashSpeed`, `dashTime` | `290`, `0.15` | How fast and how long a dash is |
| `half`, `tall` | `5`, `20` | Half the width, and the height |
| `can` | Everything | `{ wall, dash, climb }`. Name only the ones to switch off, like `{ dash: false }`, until the player earns them |

You give the height and the time, and gravity is worked out from them. So you can build a level by counting tiles.

### What you can read back

| Property | What it tells you |
| --- | --- |
| `state`, `t` | `ground`, `air`, `wall`, `dash`, `climb` or `hurt`, and seconds spent in it |
| `facing` | `1` for right, `-1` for left |
| `fell` | How fast they landed, for dust and squash |
| `safe` | Seconds left that nothing can hurt them |
| `spiked` | Whether they're on a spike |

`hurt(from)` knocks them back and keeps them safe for a moment. `bounce()` sends them up off a spring or an enemy's head.

`on` hears `jump`, `walljump`, `dash`, `land`, `step`, `rung`, `drop` and `hurt`.

### Games seen from above

```js
import { ArteryWalker4, byFeet } from './artery-move2d.js';

const walker = new ArteryWalker4(tiles, { x, y, speed: 86 });
walker.step(1 / 60, { moveX, moveY });

for (const who of byFeet(everyone)) drawPerson(who);
```

Only the feet bump into walls, so people can stand close under one. `byFeet` sorts a list back to front.

### The simple walker

`ArteryWalker2D` in `artery-2d.js` is smaller. It runs and jumps on a list of one-way platforms, with no walls.

```js
const walker = new ArteryWalker2D(new ArteryJuiceDirector(), { x: 300, y: 760, half: 26, speed: 430, jump: 1000, gravity: 2500 });
walker.step(dt, { moveX, jumpHeld, jumpJustPressed }, [{ x: 0, y: 760, w: 2400 }], { x: 0, w: 2400 });
```

Here `jump` is a speed, not a height.

## Light and shadow in 2D

Lamps, shadows behind walls, glow, water and screen effects for a 2D game.

```js
import { ArteryLight2D } from './artery-light2d.js';

const light = stage.light = new ArteryLight2D(stage.gl, { ambient: [0.2, 0.22, 0.35] });
const torch = light.lamp({ x: 300, y: 200, radius: 220, color: [1, 0.6, 0.25], flicker: 0.4 });
light.setWalls(tiles.outlines());

// every frame, before you draw
light.step(dt);
```

Then draw [the stage](https://artery.wynter.ai/docs/render/2d-stage/) as usual. Everything between `begin()` and `end()` is lit. Walls block the light, and shadows get softer further from what casts them.

Want to see it working? `artery-sdk init --2d` [starts a game](https://artery.wynter.ai/docs/start/new-game/) with all of this in it.

### Lamps

`lamp()` gives you the lamp back. Change any of these whenever you like.

| Field | Default | What it does |
| --- | --- | --- |
| `x`, `y`, `radius` | `0`, `0`, `160` | Where it is and how far it reaches, in world pixels |
| `color`, `power` | Warm, `1` | Its color from 0 to 1, and how strong it is |
| `flicker` | `0` | How much it dances, like a flame |
| `angle`, `spread` | All around | Aims it as a beam, in radians |
| `shadows` | `true` | Whether walls block it |
| `z` | `36` | How high it hangs. Lower lamps bring out more of the painted shading |
| `on` | `true` | Switches it |

It draws up to 32 lamps at once, and 16 of those can cast shadows. Lamps off the screen cost nothing.

Doors and crates that move go in `light.solids` as `{ x, y, w, h, on }`.

### The look

Pass these when you make it, or set them later.

| Option | Default | What it does |
| --- | --- | --- |
| `ambient` | Dark blue | The light with no lamps. `skyAt(hour)` gives you one for any time of day |
| `pixel` | `false` | Draws on the art's own pixel grid, so the light is as chunky as the art |
| `bands` | `0` | Steps of brightness with a dither between them. `0` is smooth |
| `soft` | `5` | Size of the flame. Bigger means softer shadows |
| `bloom`, `bloomFrom` | `0.5`, `0.75` | How much bright spots glow, and how bright they have to be |
| `vignette`, `haze` | `0.25`, `0.05` | Dark corners, and how much the air lights up |
| `tint`, `saturation`, `contrast` | Neutral | The color grade |
| `aura` | `0.35` | How far things that shine by themselves spill over their edges |
| `tilt` | `1` | How flat the floor is, for [maps seen at an angle](https://artery.wynter.ai/docs/render/angled-maps/) |

### Art that shines

Give an image `glow: 1` and it stays bright in the dark. Use it for windows, eyes and embers. `relief` is how much its painted shading answers to a lamp.

```js
stage.sprite(art, 'window', { x, y, height: 40, glow: 1 });
```

### Water

```js
light.water = { y: 420, h: 60, tint: [0.3, 0.5, 0.7], ripple: 1.5, reflect: 0.55 };
```

Everything below `y` becomes water that mirrors what's above it. For puddles and pools, add `pools: true`. Only images drawn with `wet: 1` are water then.

### Flashes and wipes

| Call | What it does |
| --- | --- |
| `burst(x, y, { radius, color, seconds })` | A short burst of light, for a shot or a hit |
| `flash(color, power, seconds)` | One color over the whole screen, fading out |
| `shock(x, y)` | A ring that bends the picture as it spreads |
| `wipe(kind, t)` | Covers the screen as `t` goes from 0 to 1. Takes `fade`, `iris` or `pixels` |

Players who ask for less motion get steady lamps, softer flashes and no shock rings. You don't have to check for it.

### Shadows on the ground

In a game seen from above, people need a shadow that falls away from the lamp:

```js
import { castFrom } from './artery-light2d.js';

const look = { x: hero.x - 12, y: hero.y - 40, w: 24, h: 40 };   // feet on the bottom edge
const lamp = light.strongestAt(hero.x, hero.y);
if (lamp) stage.castShadow('hero', look, castFrom(lamp, hero.x, hero.y));
stage.image('hero', look);
```

### Light in the rules

`light.brightnessAt(x, y)` says how bright a spot is, from 0 to 1. Hand it to [your enemies](https://artery.wynter.ai/docs/gameplay/2d-enemies/) and they'll see less in the dark. It follows a beam, so standing behind a torch counts as dark. It doesn't know about walls, so light counts through them. Where that matters, ask `tiles.sees(lamp.x, lamp.y, x, y)` first.

### On your own canvas

Already painting with canvas 2D? Keep doing that and light the result.

```js
const light = new ArteryLight2D(screen.getContext('webgl2'), { ambient: [0.5, 0.45, 0.6] });
light.show(frame, { x: camera.x, y: camera.y, w: 480, h: 270 }, labels);
```

`frame` is the canvas you painted and the second part is the piece of the world it shows. `labels` is an optional second canvas for text, which stays as bright as you drew it. When the browser gives the graphics context back after taking it away, call `light.restore()`.

## 2D effects

Dust, sparks, fire, weather, afterimages and squash for a 2D game.

```js
import { ArteryFx2D, ArterySquash } from './artery-fx2d.js';

const fx = new ArteryFx2D(stage);

fx.emit('dust', hero.x, hero.y, 6);

// every frame
fx.step(dt);
fx.draw(stage);   // between begin() and end()
```

It makes 600 particles once and never more, so a busy fight doesn't slow down. Fire, sparks and embers stay bright when [the light](https://artery.wynter.ai/docs/render/2d-light/) is on.

### What's ready

| Kind | Good for |
| --- | --- |
| `dust`, `smoke` | Landing, running, a chimney |
| `spark`, `chip`, `ring` | Hits, metal, broken stone |
| `flame`, `ember` | Torches and fires |
| `splash` | Water |
| `twinkle` | Picking something up |
| `mote` | Dust in a beam of light |
| `rain`, `snow`, `leaf` | Weather |

Change how one throw looks with a last argument, like `{ tint, size, speed, way, area }`. To make a kind of your own, copy one:

```js
fx.kinds.gold = { ...fx.kinds.spark, tint: [1, 0.8, 0.2] };
```

Keep a `tint` in a constant instead of typing a new list on every throw.

### Weather

```js
fx.weather = { kind: 'rain', amount: 60, wind: 20 };
fx.step(dt, { tiles, view });
```

`view` is the part of the world on screen, as `{ x, y, w, h }`. Pass your level as `tiles` and rain splashes on the roofs.

### Afterimages and squash

```js
if (hero.state === 'dash') fx.ghost('hero', lastDrawn);

const squash = new ArterySquash();
squash.kick(1.3, 0.7);   // on landing
squash.step(dt);         // then draw at w * squash.x and h * squash.y, from the feet
```

### On your own canvas

`fx.paint(ctx, left, top)` draws the same particles on a 2D canvas. `left` and `top` are where your camera is. Make it with `new ArteryFx2D()` and no stage.

Players who ask for less motion get a third of the particles, and no weather or afterimages.

## The 3D engine

A camera, lights, shadows and the marks a shot leaves, on top of Three.js.

```js
import { Engine3D, T } from './src/artery-engine3d.js';

const engine = new Engine3D(canvas, {
  lamps: [{ x: 2, y: 2.4, z: -5 }],
  fog: 0.06,
});
engine.space = space;
engine.add(level);
engine.add(guard, { moving: true });

function frame(dt) {
  engine.step(dt);
  engine.eyes(player, alpha);
  engine.draw();
}
```

`T` is Three.js. Get it from here, so your game and the engine share one copy. `space` is [your level](https://artery.wynter.ai/docs/core/level-space/), and it's what keeps the camera out of walls.

Distances are in metres. A yaw of 0 looks down `-Z` and grows to the right.

### The camera

Call one of these each frame, between `step()` and `draw()`.

| Method | What you get |
| --- | --- |
| `eyes(player, alpha, turnX, turnY)` | First person, from [the first-person kit](https://artery.wynter.ai/docs/gameplay/first-person/), with leaning, aiming and recoil |
| `chase(x, y, z, yaw, pitch, zoom)` | Third person. It moves in when a wall gets in the way |
| `watch(x, y, z, tx, ty, tz, zoom)` | A fixed camera at one place, looking at another |
| `look(x, y, z, yaw, pitch, roll, zoom)` | The camera wherever you say |

`space` is optional. Without it nothing keeps the camera out of walls, which is fine for a fixed camera.

### Light

| Option | Default | What it does |
| --- | --- | --- |
| `lamps` | None | `{ x, y, z, room, color, power }` for each. The nearest ones are lit and cast shadows |
| `lit` | `2` | How many lamps are lit at once, each with its own shadows |
| `glows` | `0` | How many more are lit after those, without shadows. They're cheap, so a big hall can have a few |
| `roomAt` | None | `(x, z) => id`, so a lamp in this room beats a closer one through the wall |
| `torch` | A warm flashlight | The light you carry. `null` for none, and `{ head: true }` straps it to your head, so it tilts when you do |
| `sun` | `null` | `{ color, power, from, reach }` for daylight or moonlight with shadows |
| `sky` | Dim blue | Light from everywhere, as `{ top, ground, power }` |
| `fog` | `0.045` | How fast things fade into `background`. `0` is clear air |
| `lines` | `400` | Rows of pixels in the picture. `0` is as sharp as the screen, and `{ least, most, wide }` follows it between two limits |
| `film` | `true` | Bright light rolls off like film. `false` shows colors exactly as they're painted |
| `painted` | `null` | For a place with its light already in its textures. The lights stay off, and `{ torch, lamp }` says how much a shadow takes away |

The rest are in `LOOK_3D`, at the top of the file. A name it doesn't know stops the game with an error, so a typo can't hide.

`beam(true)` turns the torch on. For third person, also call `beamFrom(x, y, z, tx, ty, tz)` each frame, so it shines from the hand that holds it. `beamFrom(null)` gives it back to the camera.

Change a lamp's `x`, `y`, `z`, `color` or `power` whenever you like, and the light follows. `air(color, fog)` changes what distance fades into, for walking from a street into a cellar.

### Shots

| Method | What you see |
| --- | --- |
| `fire()` | Your muzzle flash, and a kick you feel through `eyes()`. In third person pass the muzzle, `fire({ x, y, z })` |
| `shot(from, x, y, z)` | Somebody else's shot: a line to what they hit and a flash |
| `hit(at, sparks)` | A mark that stays, with bits flying. `at` is what `space.sweep()` gave you |
| `spark(x, y, z, way, n)` | Just the sparks |

Set `engine.hurt = 1` when the player's hit, and the view shakes and settles.

### Places on the screen

| Method | What you get |
| --- | --- |
| `pick(px, py, objects)` | The first of them under a tap or a click, as `{ object, x, y, z, far }` |
| `ground(px, py, height)` | Where that spot on the page meets the floor, for "walk here" |
| `over(x, y, z)` | The other way round: where a place in the world is on the canvas, in pixels from its corner. [Health bars](https://artery.wynter.ai/docs/render/health-bars/) use it |

### The rest

- **`place(object, x, z, yaw)`** stands something on the floor.
- **`inset(top, bottom)`** shifts the picture vertically to leave room for HUD bars at the top or bottom of the screen, keeping `over()`, `pick()` and `ground()` lined up.
- **`sunlight({ color, power, from, reach })`** changes the sun's colour, strength or direction while the game is running.
- **`add(object, { moving, casts })`** puts something in the picture with shadows. `remove(object)` takes it out.
- **`shade(material)`** lets a material that turns up later take shadows too.
- **`reset()`** clears the marks and sparks for a new run.
- **`warm(frame)`** calls your frame once with everything drawn, seen or not. Do it while you're loading, so the first look around a corner doesn't stutter.
- **`calm(true)`** takes out dust, flicker and shake, for people who've asked for less motion.
- **`front`** is a function that's called last, for hands, soft particles or a weapon with its own camera.
- **`lens`** is an effect over the finished picture: `{ open(engine), close(engine), resize(width, height) }`. It gets the light before it's been adjusted for a screen, so end your shader with Three.js's `tonemapping_fragment` and `colorspace_fragment`.

### Battle cameras

For lane battlers and turn-based fights, `BattleCamera` in `artery-battlecam.js` sits on top of `watch()`. Call `frame(allies, foes)` to keep both sides in view, `turn(actor, target)` to swing onto whoever is acting or speaking, or `track(units, dt)` to follow a live clash, then `cam.apply(engine, dt)` each frame.

[Sparks, smoke, beams and loaded models](https://artery.wynter.ai/docs/render/3d-effects/), [characters](https://artery.wynter.ai/docs/characters/figures/), [16-bone procedural rigs](https://artery.wynter.ai/docs/characters/skinning/) and [bodies that come apart](https://artery.wynter.ai/docs/characters/bursts/) are separate files, so a game only downloads what it uses.

## 3D effects

Sparks, smoke, beams, rings, glows, rain and a sky.

```js
import { Effects3D } from './src/artery-fx3d.js';

const fx = new Effects3D(engine);
fx.burst({ x, y, z }, { n: 20, color: 0xffb45c, glow: true, speed: 3, fall: 9 });
fx.beam(hand, target, { color: 0x66ccff });
fx.ring(x, y, z, { color: 0xffd060, to: 3 });
const lamp = fx.halo(x, y, z, { color: 0xff8030, size: 1.2 });

// each frame, after engine.step(dt)
fx.step(dt);
```

Every spark and puff comes out of one pool that's drawn in two goes, however many there are. When the pool's full, the oldest make room.

Effects never change the game, so keep them out of your rules and your [replays](https://artery.wynter.ai/docs/gameplay/replays/).

### Things

For a crate, a lamp post or a car, load any `.glb` that isn't a person:

```js
import { T } from './src/artery-engine3d.js';
import { loadModel } from './src/artery-model.js';

const crates = await loadModel(T, './assets/crate.glb', { height: 0.9, floor: true });
const one = crates.make();
engine.place(one.root, 2, -4, 0.3);
engine.add(one.root);
engine.add(crates.many([{ x: 1, z: 2 }, { x: 1.8, z: 2.1, yaw: 0.4 }]));
```

`many()` draws hundreds in one go. A file with moves in it plays them with `play('Open')`, then `step(dt)` each frame. Parts keep their names from the file, so a gun's slide is `gun.parts.slide`.

People made by `artery-figure` load with [`loadFigure`](https://artery.wynter.ai/docs/characters/figures/).

## Screen looks and color grades

Ten finished looks, five of them graded by a 3D color table from the core.

A look runs after the scene is drawn. Most draw the scene smaller first, which is part of the style and also makes it faster.

| Studio id | Look | Scene size | Color grade |
| --- | --- | --- | --- |
| `ps2_golden` | Warm glow with soft ghosting | 78% | `0` Golden |
| `clean_pbr` | Clean and sharp, for comparing | 100% | None |
| `killzone_grit` | Washed-out war film with grain | 90% | `1` Silver |
| `cel_tactical` | Three-tone cartoon with ink lines | 100% | None |
| `ps1_dither_240p` | Wobbly, dithered and blocky | 40% | None |
| `trinitron_crt` | Curved TV with scanlines | 68% | `0` Golden |
| `grimdark_hell` | Cold steel against hot embers | 95% | `2` Hellfire |
| `valkyria_sketch` | Paper and pencil hatching | 100% | None |
| `sin_noir` | Black and white, except fire | 96% | `3` Noir |
| `flir_nvg` | Green night vision | 82% | `4` Night vision |

[Compare them in Studio](https://artery.wynter.ai/studio/?tab=shaders). The split view shows any look beside the clean one.

### Use one in your game

The shaders are in `studio/src/pipelines.js`. Copy the preset you want from `SHADER_PRESETS` along with its shader mode. Each preset is just settings, so change `bloom`, `grit` and `mix` freely.

### Load a color grade

```js
const ptr = e.blood_alloc(16384 * 4, 4);
e.artery_fill_lut3d(0, ptr, 16384);
```

That's a 16 by 16 by 16 RGBA table for `texImage3D`. To grade screenshots in a photo or video app with the same colors, export a file:

```sh
artery lut 0 golden.cube
```

## Lighting setups

Five starting points for sun, sky and fog.

| Studio id | Name | Good for |
| --- | --- | --- |
| `apocalypse_dusk` | Apocalypse Golden Dusk | Warm, low sun and haze |
| `midnight_ops` | Midnight Searchlight Ops | Cold moonlight with bright muzzle flashes |
| `blood_eclipse` | Hell-Breach Blood Eclipse | Red skies and boss fights |
| `overcast_ash` | Overcast Concrete Fog | Flat light and mood |
| `studio_daylight` | Clean Look-Dev Daylight | Checking a model honestly |

Check new models under `studio_daylight` first. The dramatic setups hide problems.

[Try them in Studio](https://artery.wynter.ai/studio/?tab=lighting), move the sun, then copy the values out. The presets are in `LIGHTING_RIGS` in `studio/src/pipelines.js`.

### Shadows

The sun casts one 2048 by 2048 shadow map. Keep the lit area close around the action. Stretching that map over a whole level is what makes shadows blocky.

The map follows the camera in whole shadow pixels, so edges stay still while you move. If you write your own, `lockTexels` in `studio/src/renderer.js` does that part.

For torches and ceiling lamps in a Three.js game, use the [shadow kit](https://artery.wynter.ai/docs/render/shadows/).

## Shadows and bullet marks

Cast shadows from a torch or a ceiling bulb in Three.js, and leave marks where shots land.

```js
import { shadowKit } from './artery-shadows.js';

const shadows = shadowKit(THREE, renderer);
shadows.casts(house);
shadows.casts(enemy, { moving: true });

const torch = shadows.lamp({ name: 'torch', fov: 60 });
shadows.receive(wallMaterial, torch);

// every frame, before the scene
torch.aim(eye, lookingAt);
shadows.render(scene);
```

`receive` darkens the whole spot by 0.7 unless you say otherwise. With more than one light in the room, name the one that's blocked. Then a shadow from the torch doesn't dim what a lantern lights.

```js
shadows.receive(wallMaterial, torch, { spot: 0 });     // the scene's first SpotLight
shadows.receive(floorMaterial, lantern, { point: 2 }); // its third PointLight
```

Lights count in the order you added them, and the shadow lamp has to sit where its light does.

Edges are crisp where something touches the ground and get softer further away. It works on any Three.js material, and a cut-out texture keeps its shape.

| Option | What it does | Default |
| --- | --- | --- |
| `fixed` | For a lamp that stays put. Walls are drawn once, then only people | `false` |
| `radius` | Size of the bulb in meters. Bigger is softer | `0.05` |
| `grid` | Shadow squares per meter, for pixel art. 0 is smooth | `0` |
| `fov`, `far` | How wide and how far it reaches | `70`, `16` |
| `size` | Pixels along one side of the map | `1024` |

Set `lamp.on = false` to switch one off, and call `shadows.release(enemy)` when you take something out of the scene. Call `shadows.refresh()` after a door opens, so a fixed lamp draws its walls again.

Writing your own shader? Put `torch.glsl` and `torch.uniforms` in it and multiply that lamp's light by `torchShade(worldPosition)`. The name comes from the lamp's `name`.

### Keep it cheap

Every lamp draws its casters again. In our cellar a torch, a bulb and four people take 312 draw calls and still run at 60 frames a second. Only aim the lamps in the room you're in, and mark the ones on the ceiling `fixed`.

Put the torch a hand's width away from the camera. From the camera's own spot, every shadow hides behind the thing that casts it.

### Bullet marks

```js
import { impactMarks } from './artery-impacts.js';

const marks = impactMarks(THREE, scene);
const hit = space.sweep(muzzle, end);
if (hit) marks.hit(hit, { floor: space.floorAt(hit.x, hit.z) });

marks.step(dt);   // every frame
```

The obstacle's `material` in your [level](https://artery.wynter.ai/docs/art/levels/) picks the look. Brick, concrete, wood and iron come ready, and `looks` adds yours. It keeps 40 marks and 60 flying bits, made once. The oldest goes when a new one needs its place.

Marks glow in the dark unless you pass a `material` that takes light.

### The sun in Studio

Studio's renderer has [its own sun shadow](https://artery.wynter.ai/docs/render/lighting/#shadows).

## The 16-bit look

Chunky pixels that don't shimmer when a 3D camera turns.

`artery-snes-shader.js` gives you the pieces of a Super Nintendo style finish for a 3D scene.

1. Get a small size to draw at with `computeArterySnesFboSize`. It's 320 pixels tall on a wide screen.
2. Draw your scene into a texture that size, with linear filtering.
3. Add the shader code to your final pass and call its two functions.

```js
import { computeArterySnesFboSize, GLSL_ARTERY_SNES_POST_SNIPPET } from './artery-snes-shader.js';

const [w, h] = computeArterySnesFboSize(canvas.clientWidth, canvas.clientHeight);
```

```glsl
vec2 pix;
vec2 uv = arterySnesSubpixelUv(vUv, uSceneSize, pix);
vec3 col = arterySnesBgr555(texture(uScene, uv).rgb, pix);
```

The first function keeps pixel edges steady while the camera moves. The second cuts the colors down to 32 steps per channel. Skip dithering on top of it, because that's what brings the shimmer back.

## Draw a crowd

Up to 256 animated characters, with everyone off screen skipped.

`ArteryInstancedCrowdRenderer` puts every character's pose in one texture, then draws all characters of a kind together.

```js
import { ArteryFrustumCuller, ArteryInstancedCrowdRenderer } from './artery-cull.js';

const culler = new ArteryFrustumCuller();
const crowd = new ArteryInstancedCrowdRenderer(gl, 256);

culler.updateFromVP(viewProjection);
const stats = crowd.renderCrowd({
  agents, timeSec, vp: viewProjection, camPos, lightRig,
  rigsByKind, textures, ormTextures, defaultOrmTex, whiteTex, culler,
});
```

`stats` gives you `visibleUnits`, `drawCalls` and `triangles`.

### Skip what's off screen

The culler works on its own too. Give it a point and a radius:

```js
if (culler.testSphere(x, y, z, 2.4)) drawProp();
```

### When you don't need this

With a dozen characters, draw them one at a time. The crowd renderer starts to pay off when you'd otherwise make hundreds of draw calls. [Run the 200-character test](https://artery.wynter.ai/studio/?crowd=1) on your slowest device.

## Names and health bars

Names, bars and damage numbers over people's heads, in either engine.

```js
import { ArteryBars } from './src/artery-bars.js';

const bars = new ArteryBars(engine);
const bar = bars.follow(foe, { name: 'Butcher', full: 100, lift: 1.9, hp: () => foe.hp });
bars.pop(foe, 12);

// each frame, once the camera's in its place
bars.step(dt);

// when they're gone
bar.remove();
```

`foe` is anything with `x` and `y`, and `z` in 3D. `lift` is how far above it to sit, in the world's own units: metres in 3D, pixels in 2D.

They're ordinary page elements over the canvas, so the words stay sharp when the picture is chunky. The canvas has to fill its parent, and the bars go in beside it.

Screen readers skip all of it, so say what matters in a live region of your own too.

## HTML panels in the scene

Put a real form, menu or text on a surface in your 3D world.

`ArteryHtmlPanel` takes an element that's already on your page and draws it on a flat surface in the scene. It's still real HTML, so players click the buttons, type in the fields and tab through it right where it's drawn.

```js
import { ArteryHtmlPanel, writeArteryPanelMvp } from './artery-html.js';

const panel = new ArteryHtmlPanel(gl, document.getElementById('terminal'));
const mvp = new Float32Array(16);

canvas.addEventListener('webglcontextlost', (event) => event.preventDefault());

function frame() {
  requestAnimationFrame(frame);
  if (gl.isContextLost()) return;
  // view-projection, then x, y, z, yaw, width and height in world units
  writeArteryPanelMvp(mvp, viewProjection, 0, 1.4, 0, yaw, 4.3, 2.8);
  panel.update(mvp);
  drawScene();
  panel.draw();
}
```

[Try the Field Terminal](https://artery.wynter.ai/studio/lab/html-panel/), or see it [without browser support](https://artery.wynter.ai/studio/lab/html-panel/?panel=flat).

### What it costs

An idle panel uploads nothing. The texture is made once and refreshed only when the element changes, the canvas resizes or the graphics context comes back.

### Options

| Option | What it does |
| --- | --- |
| `enabled` | `false` always keeps the flat version |
| `visible` | Whether it starts visible |
| `srgb` | `true` if your scene is lit in linear color |
| `onUpload` | Runs when new pixels land |
| `onChange` | Runs when the panel changes by itself. Draw again here if you only draw on demand |

### Read before you ship

It needs HTML-in-Canvas, which was checked on Chrome 159. Everywhere else the element stays a normal overlay, so style it to work both ways. [What happens without support](https://artery.wynter.ai/docs/render/html-panel-fallback/) covers the details.

## When a panel can't draw

The element always goes back to being normal HTML, and tells you why.

Check `panel.supported` once at startup. Check `panel.inScene` any time to see where the element is now.

### Why a panel went flat

| `panel.reason` | What happened |
| --- | --- |
| `no-api` | The browser doesn't have HTML-in-Canvas |
| `disabled` | You passed `enabled: false` |
| `too-large` | The element is bigger than one graphics texture |
| `no-snapshot` | The browser didn't paint it within 2 seconds of drawing |
| `detached` | Other code moved the element out of the canvas |

### Hiding a panel

Use `hidden`, `display: none` or `visibility: hidden`. The next frame draws nothing.

The browser doesn't report two cases, so call `panel.invalidate()` after them:

- A rule outside the element hides it, like a class on `body`.
- A `visibility` transition with a delay.

### Facing away

When a panel turns its back to the camera, its controls stop taking clicks and leave the tab order. They come back when it does. If part of the panel is behind the camera it still draws, but its controls wait until all four corners are in front.

### Losing the graphics context

The element goes back to your page with its text and focus. It returns to the scene when the context does, but only if your `webglcontextlost` handler calls `event.preventDefault()`. Without that line it stays a working overlay.

### Moving it yourself

Call `panel.dispose()` first. Make a new `ArteryHtmlPanel` when you want it back in the scene.

# Characters

Load models, skin them and play animation clips.

## Play a character

Load a character with bones and moves into a Three.js game, and have it walk, shoot and fall.

```js
import { loadFigure } from './artery-figure.js';

const guards = await loadFigure(THREE, './models/guard.glb');

const guard = guards.make();
scene.add(guard.root);
guard.play('Walk_Loop');

// every frame
const blows = guard.step(dt);
```

Load the file once and call `make()` for each guard. They share the mesh and textures, and each one moves by itself. [Three come with Artery](https://artery.wynter.ai/docs/characters/included-models/), and you can [make your own](https://artery.wynter.ai/docs/art/make-characters/).

### Moves

```js
guard.play('Jog_Fwd_Loop', { speed: 1.2 });
guard.play('Pistol_Shoot', { upper: true });   // the legs keep jogging
if (guard.done(true)) guard.release();         // arms back to the jog
```

A new move melts into the last one. Asking for the move that's already playing changes its speed and nothing else, so you can call `play` every frame.

| Option | What it does | Default |
| --- | --- | --- |
| `upper` | Plays it from the waist up | `false` |
| `fade` | Seconds to melt into it | `0.18` |
| `speed` | How fast it plays | `1` |
| `at` | Seconds into the move to start | `0` |
| `again` | Starts it over, even if it's playing | `false` |

`guards.moves` lists every name in the file. Names that end in `_Loop` go round until you play something else.

### Land a hit when the blade does

`step` returns how many blows landed since the last frame. The times are in the file, so the hit matches the swing at any frame rate.

```js
knight.play('Sword_Attack');
if (knight.step(dt) && near(player)) player.hurt(20);
```

### Put something in a hand

```js
guard.hold(pistol);              // right hand
guard.hold(lantern, 'hand_l');
```

Zero is the middle of the fist. Model a gun with its barrel along +Z and its top along +Y. A sword stands up along +Y. Any other bone works too, like `hold(hat, 'Head')`, and then the object uses that bone's own directions.

### Blow one apart

[Bursts](https://artery.wynter.ai/docs/characters/bursts/) are optional. Load the pieces that belong to a model, and a killing blow can throw them across the room instead of playing `Death01`.

### Shadows, flashes and cost

- **Shadows:** `shadows.casts(guard.root, { moving: true })` is all it takes with [the shadow kit](https://artery.wynter.ai/docs/render/shadows/).
- **A flash when hit:** use `guards.make({ own: true })`, then change `guard.materials`. Without `own`, every guard flashes.
- **Cost:** moving one took 0.018 ms on an M-series Mac, so 20 guards cost about a third of a millisecond.
- **Cleaning up:** `guard.dispose()` removes one. `guards.dispose()` frees the file when the level ends.

The figure never moves its own `root`. Your game decides where it stands, which keeps walls and replays honest. If you want the lunge that was recorded with an attack, `along(move, seconds)` gives you how far it goes. Hand it the move that `play()` gave back, not the name.

## Blow a character apart

Optional. A character comes to pieces, the pieces bounce off your walls and lie still, with blood, sparks or neither.

```js
import { burstKit } from './artery-burst.js';

const bursts = burstKit(THREE, scene, { space });
await bursts.add(guards, './models/guard-pieces.glb');

// when one dies
if (!bursts.blow(guard, { from: grenade })) guard.play('Death01');

// every frame
bursts.step(dt);
```

`guards` is what [`loadFigure`](https://artery.wynter.ai/docs/characters/figures/) gave you, and `space` is [your level](https://artery.wynter.ai/docs/core/level-space/). Nothing else in Artery uses this file, so a game that leaves it out doesn't load any of it. [The first-person starter](https://artery.wynter.ai/play/first-person/) has it on for head shots and close range, with a setting to turn it off.

### The pieces

The marine, guard and knight [come with theirs](https://artery.wynter.ai/docs/characters/included-models/). For [your own character](https://artery.wynter.ai/docs/art/make-characters/), add `-pieces`:

```sh
artery-figure slim -name castle-guard -pieces -out site/models/guard.glb
```

That writes `guard-pieces.glb` beside the model, a bit over 1 MB. It borrows the model's own textures, so it only works with the model it was cut from. Cut it again whenever the model changes.

### Options

| Option | What it does | Default |
| --- | --- | --- |
| `space` | Pieces land on its floors and furniture and bounce off its walls | None |
| `floor` | Without a `space`, how high the ground is. A number or `(x, z) => height` | `0` |
| `ceiling` | The same for the ceiling. A `space` doesn't know about ceilings | None |
| `keep` | How many bodies can lie around. The oldest makes room | `3` |
| `blood` | Its color, or `false` for none | `0x6b0907` |
| `drops`, `stains` | How many there can be at once | `300`, `160` |
| `onLand` | `(piece, speed) => {}`, once for each piece that hits the ground hard. Play a thud | None |

With `blood: false` the cuts are plain and dark. A character that Bloodlathe cut as a machine throws sparks instead of blood.

### Each burst

| Option | What it does |
| --- | --- |
| `from` | Where the blast was. Everything flies away from it. Leave it out and the body bursts from the middle |
| `power` | How hard, from about `0.5` to `2` |
| `move` | How fast the character was running, `{ x, z }` in meters a second |

`blow` starts from the pose the character is in and hides it. Whatever it held flies too. It gives back `false` when the pieces aren't loaded, so you can always fall back on a move. `add` refuses pieces that were cut from another character.

### Starting over

- `bursts.reset()` puts everyone back together and cleans the floor.
- `bursts.mend(guard)` does it for one.
- For a new level, set `bursts.space = next` before `reset()`.
- `bursts.dispose()` removes it all.

### Shadows, stutter and cost

```js
const { bodies, materials } = await bursts.add(guards, './models/guard-pieces.glb');
for (const b of bodies) shadows.casts(b, { moving: true });
for (const m of materials) shadows.receive(m, lamp);
bursts.warm(() => renderer.render(scene, camera));
```

- **Shadows:** `add` hands you what [the shadow kit](https://artery.wynter.ai/docs/render/shadows/) needs. Call `receive` once for each material and lamp. Adding the same character again replaces its pieces, so call `shadows.release` on the old `bodies` first. Things it was holding don't cast lamp shadows while they fly.
- **Stutter:** `warm` draws everything once, so the first burst doesn't hold up a frame.
- **Cost:** our first-person starter stayed at 60 fps on an M-series Mac. We haven't measured it on a phone. Once the pieces lie still they don't move or calculate anything.

It's only for show. Don't save it or let it decide anything, because the pieces fall a little differently at another frame rate.

### Let players turn it off

Not everybody wants to see this, and it changes what age a game is for. Put it in your settings and use the falling move instead. Call `reset()` when they turn it off, so what's already on the floor goes too. The starter calls it "Blood and guts".

## Load a model

Read a GLB file and get skin weights, even if the file has none.

```js
import { loadRiggedGlb } from './glb-rig.js';

const groups = await loadRiggedGlb('./assets/models/marine.glb', {
  rotateZtoX: true,
  skipPrefixes: ['weapon__'],
  rigId: 'marine',
});
```

You get a list of mesh groups with positions, normals, UVs, joints and weights, ready to upload. Each group also has `baseCol`, `metallic`, `roughness` and `emissive` from its material. `metallic` and `roughness` are `null` when the file doesn't say.

| Option | What it does |
| --- | --- |
| `rotateZtoX` | Turns a model that faces +Z to face +X, which is forward in Artery |
| `skipPrefixes` | Leaves out parts whose name starts with these |
| `rigId` | Works out skin weights for a model that has none. It's a name from `RIG_SPECS`, such as `marine`, `foxKnight`, `slimeKing`, or `tank` and `kart` for vehicles |

### Models that already have a skeleton

Leave out `rigId`. Joints are matched to Artery's 16 bones by name, so the usual Mixamo and Blender names work. Fingers, toes, collarbones and other bones Artery has no slot for go with the nearest bone above them that it knows. A skeleton with fewer than three names it knows is matched by order, so check that one on the turntable first.

### Props

Bridges, crates and buildings need no options. They skip skinning completely.

## Included models

What's in the box, with real triangle counts and file sizes.

These are in `studio/assets/models`. Use the ids with the [Studio model link](https://artery.wynter.ai/docs/start/studio-links/).

### Characters and vehicles

| File | Studio id | Triangles | Size |
| --- | --- | --- | --- |
| `marine.glb` | `marine` | 8,200 | 207 KB |
| `hellbrute.glb` | `hellbrute` | 8,399 | 217 KB |
| `gore_stalker.glb` | `gore_stalker` | 6,799 | 200 KB |
| `demon_warlock.glb` | `demon_warlock` | 7,590 | 210 KB |
| `arch_demon.glb` | `arch_demon` | 8,761 | 246 KB |
| `tank.glb` | `tank` | 7,320 | 597 KB |

`marine_low.glb`, `hellbrute_low.glb` and `tank_low.glb` are the light versions, between 3,399 and 4,199 triangles. Use those far from the camera.

### Characters with bones and moves

These are for [your own Three.js game](https://artery.wynter.ai/docs/characters/figures/) and live in `studio/assets/models/figures`. Studio can't show them.

| File | Triangles | Size | Moves |
| --- | --- | --- | --- |
| `marine.glb` | 12,000 | 1,000 KB | Walk, jog, sprint, crouch, aim, shoot, reload, get hit, die |
| `guard.glb` | 11,999 | 1,269 KB | Walk, jog, crouch, aim, shoot, get hit, die |
| `knight.glb` | 11,999 | 1,060 KB | Walk, jog, three sword attacks, get hit, die |

Each has its pieces beside it, like `guard-pieces.glb`, for when you want to [blow it apart](https://artery.wynter.ai/docs/characters/bursts/). They're about 1.2 MB each and load separately.

Their moves and skeleton come from [Quaternius](https://quaternius.com), free to use in anything.

### Weapons and props

| File | Studio id | Triangles | Size |
| --- | --- | --- | --- |
| `assault_rifle.glb` | `rifle_only` | 2,824 | 325 KB |
| `hell_cleaver.glb` | `axe_only` | 1,108 | 314 KB |
| `slot_machine.glb` | `slot_machine` | 10,276 | 832 KB |
| `military_bridge.glb` | None | 8,616 | 1,036 KB |
| `military_barracks.glb` | None | 3,676 | 389 KB |
| `demon_castle.glb` | None | 3,592 | 443 KB |

Apart from the three with moves, none of them carry a skeleton. Artery works out the weights [when they load](https://artery.wynter.ai/docs/characters/load-models/).

## Animation clips

Nine combat moves that blend into each other.

Set two values on a unit and the pose follows: `animState` picks the move and `animT` runs from 0 to 1 through it.

| `animState` | Move |
| --- | --- |
| `0` | Idle |
| `1` | Run |
| `2` | Attack |
| `3` | Strafe |
| `4` | Combo |
| `5` | Dodge |
| `6` | Death |
| `7` | Cheer |
| `8` | Stagger |

### Get the pose

```js
import { evalArteryCharacterDQs } from './artery-anim.js';

const rotations = new Float32Array(64);
const positions = new Float32Array(64);
evalArteryCharacterDQs(unit, timeSec, rotations, positions);
gl.uniform4fv(uBoneQr, rotations);
gl.uniform4fv(uBoneQd, positions);
```

Changing `animState` blends over 130 ms by itself. Set `flash` above zero when a unit gets hit and its upper body flinches.

### Bring your own clips

`sampleGltfTrack` reads step, linear and cubic tracks from a GLB file. Shrink long clips with the [animation packer](https://artery.wynter.ai/docs/art/animation-packs/).

## Bones and skinning

How 16 bones move a mesh without pinched elbows.

Every character uses the same 16 bones, so one shader draws all of them.

| Bones | Part |
| --- | --- |
| 0 to 2 | Pelvis, spine and head. On a tank: hull, turret and barrel |
| 3 to 6 | Left thigh and shin, right thigh and shin |
| 7 to 10 | Left upper arm and forearm, right upper arm and forearm |
| 11 to 14 | Wings, tail or robe |
| 15 | Weapon |

### In `Engine3D`

Use `loadRig3D` or `createRig3D` from `artery-rig3d.js` to draw 16-bone characters directly in Three.js with animated sun and lamp shadows.

```js
import { loadRig3D } from './src/artery-rig3d.js';
import { MARINE_RIFLE_REST } from './src/artery-anim.js';

const marine = await loadRig3D('./assets/models/marine.glb', {
  rotateZtoX: true, skipPrefixes: ['weapon__'], rigId: 'marine',
  weapon: { url: './assets/models/assault_rifle.glb', rest: MARINE_RIFLE_REST },
});
const actor = marine.make();
engine.add(actor.root, { moving: true });
actor.pose(unit, engine.time);
actor.place(unit.x, unit.y, unit.z, unit.yaw);
```

Pass `dress(group, skin)` to supply your own material or cel shader, or hook any Three.js material directly with `attachRigSkin`.

### In your vertex shader

Add `ARTERY_SKIN_GLSL` from `artery-anim.js` to your shader and set `uRigType`. Use `0` for anything that doesn't move, which skips the skinning work.

Poses are dual quaternions, which hold a turn and a move together. That's what keeps elbows and knees from collapsing when they bend.

### Hands stay on the weapon

The marine's second hand follows the rifle's foregrip through every move. If you swap the weapon, match the grip in `MARINE_RIFLE_REST`, or the hand will float.

# Gameplay

Controls, game feel, saves and multiplayer.

## Everything round the game

Loading, menus, saving, pausing, controls and sound, already joined up.

Most of the work in a small game isn't the game. It's the title screen, the pause menu, Continue, key settings and what happens when somebody switches tabs. `ArteryApp` does all of that, and your game plugs into it.

```js
import { ArteryApp } from './src/artery-app.js';
import { moveControls } from './src/artery-controls.js';

class Lamplighter extends ArteryApp {
  constructor() { super({ id: 'lamplighter', Run, Sound, totals: ['seconds', 'coins'] }); }
  controls(hands) { return moveControls({ ...hands, actions: KEYS, holds: ['jump'] }); }
  async load() { this.view = new View(this.canvas); return this.view.stage.gl; }
  heard(what, x, y, who) { this.view.event(what, x, y, who); }
  remember(game) { this.view.before(game); }
  stepped(game, dt) { this.view.step(dt, game); }
  rate() { return this.view.rate; }
  draw(game, dt, alpha) { this.view.draw(game, dt, alpha); }
}
new Lamplighter().start();
```

`remember` and `stepped` run just before and just after each step of the game, 60 times a second. That's where the picture keeps where everybody was, and moves its sparks, water and camera. `rate` slows the game for a moment when a hit lands hard.

Both [starters](https://artery.wynter.ai/starters/) are built this way, so the quickest way in is to start from one and change it.

### What you get

- A loading screen, and a title that can play the game by itself behind the words.
- Pause when the player looks away, lets go of the mouse, or their controller drops out.
- Continue, best times and settings, which only say "saved" once the browser has stored them.
- A steady 60 steps a second, whatever the screen does.
- The numbers that [playtests](https://artery.wynter.ai/features/automated-playtests/) read.

### The page

The page needs a canvas with the id `gl`, and a section for each screen: `title`, `pause`, `won` and `lost`. Screens are plain HTML:

```html
<section data-screen="pause" hidden>
  <button type="button" data-go="resume">Resume</button>
  <button type="button" data-go="settings">Settings</button>
  <button type="button" data-setting="sound">Sound</button>
  <div data-keys></div>
</section>
```

`data-go` opens a screen, `data-setting` is saved for you, and `data-keys` fills with a button for each key the player can change. They work with a mouse, a keyboard, a controller and a thumb. `artery-menus.css` gives them a plain look, and your own stylesheet goes after it.

These are filled in when they're on the page: `#continue` and `#best` on the title, `#score` on the ending, `#sign` for one line over the game, `#pause` and `#touch`. Anything marked `data-playing` only shows while you play.

### One attempt

`recorded()` wraps your rules so every attempt can be played back to the same ending.

```js
import { recorded } from './src/artery-run.js';

export const { Run, playBack } = recorded({
  id: 'lamplighter', build: 'game-1', maps: ['yard', 'cistern'],
  make: (options) => new Game(options),
  held: ['moveX', 'moveY', 'jumpHeld'],
  presses: ['jump', 'dash'],
});
```

Your game needs `tick`, `input`, `over`, `won`, `step()`, `hold()`, `press()` and `digest()`. The [first-person](https://artery.wynter.ai/docs/gameplay/shooter-kit/) and [side-scroller](https://artery.wynter.ai/docs/gameplay/platformer-kit/) kits already have them. Change `build` whenever the rules or a level change, so an old recording is refused and doesn't go wrong halfway.

### Controls

| Function | For |
| --- | --- |
| `lookControls` | First person and over the shoulder: one hand moves, the other looks |
| `moveControls` | Side-on and from above: one stick and some buttons |

You list the actions. Keys, a mouse, a controller and [thumbs](https://artery.wynter.ai/docs/gameplay/touch-controls/) all come from the same list.

### Sound

`GameSound` waits for the first press, because browsers won't play anything before one.

| Method | For |
| --- | --- |
| `mine(name, loud)` | Something you did |
| `at(name, { x, z }, options)` | Something that happened somewhere, heard from that side |
| `across(name, x, middle, half)` | Something on a flat screen, left or right of its middle |

Your game extends it with one method that turns what happened into sounds. Music that follows the fight is [already in it](https://artery.wynter.ai/docs/audio/adaptive-music/).

## First-person games

The rules, the picture and a player for testing. You bring the place and the people.

Describe the place and say what winning is. The rules do the rest: walking, shooting, enemies, doors, checkpoints and getting hurt.

```js
import { Shooter } from './src/artery-shooter.js';

export class Game extends Shooter {
  constructor(options) { super(PLACE, options); }
  reached() {
    super.reached();
    if (this.open.has('gate') && this.p.z > 3.4) this.win();
  }
}
```

There's no screen, sound or clock in there, so a test can play a whole game in a second.

For things only your game has, like a key, write a `begin(checkpoint)` and set them there. It runs at the start and every time you go back to a checkpoint. Don't also declare them as class fields, because those are filled in afterwards and wipe what `begin` set.

### The place

| Setting | What it is |
| --- | --- |
| `level` | The walls, floors and cover, from [`artery-level`](https://artery.wynter.ai/docs/core/level-space/). The only one you must have |
| `kinds` | Kinds of enemy: health, how they attack and [how they think](https://artery.wynter.ai/docs/gameplay/enemies/) |
| `foes` | Who's here, and where. `asleep: true` waits for `wake(group)`. Give one an `id` if your game needs to find it, and no two the same |
| `doors` | What opens, and which group of enemies has to go down first |
| `pickups`, `checkpoints`, `lamps` | Things you walk over, places you come back to, and light to be seen by |
| `gun`, `health`, `look`, `turns` | Rounds and reload, your health, how far you can look up, and how many may attack at once |

A name it doesn't know stops the game with an error, and so does a door that needs a group nobody's in. `PLACE`, at the top of the file, lists them all with their defaults.

The game tells `on(what, x, z, who)` about everything that happens, like `fire`, `hit`, `down`, `warn`, `door` and `won`. Your sound and picture listen there.

### The picture

```js
import { ShooterView } from './src/artery-shooter3d.js';
import { loadFigures, Walker, ARMS } from './src/artery-walker.js';

const figures = await loadFigures('./assets/models', ['guard']);
const view = new ShooterView(canvas, {
  world, figures, lamps: LAMPS,
  make: (foe) => new Walker(figures.get('guard'), { arms: ARMS.pistol }),
  look: { lines: 400, fog: 0.045 },
});
```

`world` is your room. It needs a `root`, and `artery-build3d.js` has the pieces to make one: boxes measured in metres, bricks that stay one size, and many shapes joined into one so a room draws quickly.

| File | What it does |
| --- | --- |
| `artery-shooter3d.js` | The camera, shots, hands and people, drawn by [the 3D engine](https://artery.wynter.ai/docs/render/3d-engine/) |
| `artery-walker.js` | Moves [a character](https://artery.wynter.ai/docs/characters/figures/) so its feet don't slide, and lays the arms on top |
| `artery-hands.js` | Your gloves and gun. They never poke through a wall |
| `artery-gore.js` | [Bodies that come apart](https://artery.wynter.ai/docs/characters/bursts/), which players can turn off |
| `artery-sight.js` | The sight, the hit mark, and a glow on the side an attack comes from |

The view comes with the hands, the walker and the gore. `hands: null` leaves your hands out. The pieces of a body only download once `bursting(true)` turns bursts on, so a game that never calls it never pays for them.

### A player for testing

```js
import { shooterBot } from './src/artery-bot.js';

const bot = shooterBot((game) => game.key ? { x: 0, z: 4 } : { ...KEY, press: KEY });
```

You say where to go next. It walks, takes cover, aims and reloads with the same buttons you have, so whatever it can finish, a person can.

## Side-scrollers

The rules, the picture and a player for testing. You draw the levels as letters.

```js
import { Platformer } from './src/artery-platformer.js';

export class Game extends Platformer {
  constructor(options) { super({ levels: LEVELS, hearts: 5 }, options); }
  opens() { return this.coins >= 10; }
}
```

A hero who runs, jumps, climbs and dashes, enemies who see less in the dark, lifts, a gate, things to light and things to pick up. Write your own version of any method that should work differently, like `opens()` here.

### Levels

Each level is a map you can read.

| Letter | What it is |
| --- | --- |
| `P`, `D` | Where you start, and the door out |
| `B` | Something to light |
| `c` | A coin |
| `G` | An enemy |
| `L`, `T` | A lamp on a post, and a torch on the wall |
| `I` | A bar of the gate |
| `1` to `9` | The two ends of a lift |

Walls, ledges, ladders and spikes are in [2D levels](https://artery.wynter.ai/docs/render/2d-levels/).

### The picture

```js
import { PlatformView } from './src/artery-platform-view.js';

export class View extends PlatformView {
  constructor(canvas, options) { super(canvas, { paint, figures: { hero: HERO, foe: GUARD }, looks: LOOKS, ...options }); }
  behind(room) { /* the sky and the far hills */ }
  standing(room) { /* the door, the lamps and the gate */ }
}
```

Your [game shell](https://artery.wynter.ai/docs/gameplay/game-shell/) hands it four things: `before(game)` and `step(dt, game)` round each step of the game, `event()` for what happened, and `draw()` for each frame.

It draws with [the 2D engine](https://artery.wynter.ai/docs/render/2d-engine/), so lamps, shadows, particles and screen shake are already there. `paint` makes your pictures, and the top of the file lists the ones it looks for.

### A player for testing

`platformBot` in `artery-bot2d.js` goes right, jumps what's in the way, waits for lifts and climbs, with the same buttons you have. The side-scroller starter's title screen is this bot playing.

## Game feel

Late jumps, early presses, hit pauses and camera kick in one small class.

`ArteryJuiceDirector` handles the forgiving details players notice only when they're missing. It works in 2D and 3D.

```js
import { ArteryJuiceDirector } from './artery-juice.js';

const juice = new ArteryJuiceDirector();

function step(rawDt) {
  if (jumpPressed) juice.bufferAction('jump');
  const dt = juice.step(rawDt);  // slower during a hit pause
  juice.setGrounded(onGround);
  if (juice.canJumpWithCoyote() && juice.hasBuffered('jump')) {
    juice.consumeBuffered('jump');
    juice.consumeCoyote();
    jump();
  }
}
```

Use the `dt` it gives back for your game, or hit pauses won't pause anything.

### Settings

| Option | Default | What it does |
| --- | --- | --- |
| `coyoteTimeMs` | `130` | You can still jump this long after leaving a ledge |
| `inputBufferMs` | `150` | A press this early still counts |
| `apexGravityScale` | `0.48` | Floats at the top of a jump |
| `jumpCutGravityScale` | `1.92` | Letting go early gives a short hop |
| `cornerNudgeMax` | `0.28` | Slides you around a corner you'd have bumped, in meters |
| `aimMagnetismDeg` | `3.2` | Bends a shot toward a near target |
| `stealthGraceMs` | `1350` | Time before a guard starts to notice you |
| `comboWindowSec` | `3.2` | Time between hits that keeps a combo alive |

Start with the defaults. If jumping feels wrong, change `coyoteTimeMs` and `inputBufferMs` before anything else.

### Hits

| Call | What it does |
| --- | --- |
| `triggerHitStop(42)` | Freezes the action for a moment. 35 to 55 ms feels right |
| `kickCamera(dx, dy, 0.2)` | Shoves the camera. Add `shakeOffset` to its position |
| `syncHealthRatio(0.6)` | Drives a health bar with a trailing white part in `delayedHpPct` |
| `recordComboHit()` | Returns the score multiplier, up to 3 |
| `checkProjectileGraze(...)` | `true` when a shot just missed |

### Aim and stealth

`findMagnetizedAimDirection` returns the adjusted shot. `stepStealthNotice` fills a guard's awareness from 0 to 1, and it drains 1.85 times faster once you're hidden.

### Results screens

`buildArcadeGradeCrestSvg('S')` returns a badge for `S`, `A`, `B`, `C` or `KIA`. `filterNonZeroTallyRows` drops the rows that came to nothing.

## Start from a genre

Working rules for an action RPG, a shooter and a side-scroller.

Each loop is a complete small game without any drawing. Step it, draw its units and react to its events.

```js
import { ArteryRpgLoop } from './artery-loops.js';

const game = new ArteryRpgLoop({ seed: 2026 });

game.step(dt, { moveX, moveZ, aimWorld, attackJustPressed, dodgeJustPressed, skillJustPressed });
for (const u of game.units) drawUnit(u);
for (const e of game.events) react(e);
```

| Class | Game | Play it |
| --- | --- | --- |
| `ArteryRpgLoop` | 3-hit combo, dodge roll, chests and level-ups | [Obsidian Rift](https://artery.wynter.ai/studio/?slice=2) |
| `ArteryFpsLoop` | First-person shooting with recoil, reloads and headshots | [Bridge Breach](https://artery.wynter.ai/studio/?slice=3) |
| `ArterySideScrollerLoop` | Run, jump, shoot and stomp | [Gorge Runner](https://artery.wynter.ai/studio/?slice=4) |

### Input for each

| Loop | What it reads |
| --- | --- |
| RPG | `moveX`, `moveZ`, `aimWorld`, `attackJustPressed`, `dodgeJustPressed`, `skillJustPressed` |
| Shooter | `moveX`, `moveZ`, `lookDX`, `lookDY`, `aimHeld`, `sprintHeld`, `attackJustPressed`, `fireHeld`, `reloadJustPressed`, `skillJustPressed` |
| Side-scroller | `moveX`, `jumpJustPressed`, `jumpHeld`, `attackJustPressed`, `fireHeld`, `skillJustPressed` |

`lookDX` and `lookDY` are radians for this step. Positive `lookDX` turns right and positive `lookDY` looks down, so mouse movement goes in as it is. Draw the shooter with `game.firstPersonCam`: `eye`, `target`, `up` and `fovY`, which narrows while `aimHeld` is on.

### Events

`events` is emptied at the start of each step, so read it right after. The kinds are `shot`, `slash`, `popup`, `fx` and `sfx`.

For a flat 2D game, use the [2D stage](https://artery.wynter.ai/docs/render/2d-stage/) and [2D movement](https://artery.wynter.ai/docs/render/2d-movement/) instead.

## First-person kit

Walking, leaning, a pistol, enemies that warn you and jointed bodies, for a game in Three.js.

Want them already connected? `artery-sdk init --fps` [starts a game](https://artery.wynter.ai/docs/start/new-game/) with every part of this page in it.

These work together or alone. Units are meters, up is `+Y` and yaw zero faces `-Z`.

| File | What you get |
| --- | --- |
| `artery-fps.js` | Walking, sprinting, crouching, leaning, a firearm and enemy attacks. No renderer needed |
| `artery-space.js` | The [level](https://artery.wynter.ai/docs/core/level-space/) it all happens in |
| `artery-actors.js` | Jointed bodies with aim, swing, throw and fall poses |
| `artery-viewmodel.js` | Gloved hands holding a pistol |
| `artery-mind.js` | [Enemies](https://artery.wynter.ai/docs/gameplay/enemies/) that notice you, hide, search and lose their nerve |
| `artery-shadows.js`, `artery-impacts.js` | [Shadows and bullet marks](https://artery.wynter.ai/docs/render/shadows/) |

### Walk around a level

```js
import { locomotion, firearm, threats } from './artery-fps.js';
import { ArterySpace } from './artery-space.js';

const space = new ArterySpace(level);
const kit = space.fieldKit({ player: () => g.p });
const { body, eyes, advance } = locomotion(kit);

const g = { p: { ...body(), x: 2, z: 5, yaw: 0, pitch: 0 } };
advance(g, 1 / 60, forward, right, sprint, crouch, lean);
const view = eyes(g.p);
```

`fieldKit` hands the kit its floors, walls, sight and routes. Use `eyes()` for both the camera and the shot, so a player leaning around a door hits what they see.

Step it from the [fixed clock](https://artery.wynter.ai/docs/core/fixed-step/). A step should be 1/60 of a second or less.

### A pistol

```js
const pistol = firearm({ capacity: 15, reloadTime: 1.2, signal: (g, what) => playGunSound(what) });
Object.assign(g, pistol.initial());

pistol.equip(g);
if (pistol.fire(g)) shoot(eyes(g.p));
pistol.tick(g, 1 / 60);
```

An empty gun reloads instead of firing.

### Enemies that give you a chance

```js
const { attack } = threats({
  ...kit,
  profile: (enemy) => ({ reach: 6, wind: 0.5, rest: 1.2, speedOfApproach: 2 }),
  warn: (g, enemy, beat) => audio.warnThreat({ id: enemy.id, x: enemy.x, z: enemy.z, cue: 'draw', seconds: beat.wind }),
  release: hurtPlayer,
});
```

An enemy who sees you winds up for `wind` seconds before the attack lands. The aim locks partway through, so a sidestep works, and breaking sight cancels it. With no sight of you, they [walk around](https://artery.wynter.ai/docs/core/level-space/#chase-someone) until they have it.

Give an enemy a `mind` from a [squad](https://artery.wynter.ai/docs/gameplay/enemies/) and the squad does the walking, picks whose turn it is and stops an attack when someone loses their nerve.

[`warnThreat`](https://artery.wynter.ai/docs/audio/sound-effects/#warn-the-player) plays the sound and tells your HUD which way to point.

### The other shooter

`ArteryFpsLoop` in the [genre loops](https://artery.wynter.ai/docs/gameplay/genre-loops/) is a finished wave shooter on a bridge. Use that to start from a working game, and this kit to build your own. They face different ways at yaw zero, so [convert](https://artery.wynter.ai/docs/core/level-space/#which-way-is-forward) if you mix them.

## Enemies that think

Give them eyes, ears and nerve, and let them take turns, use cover and work together.

```js
import { ArterySquad } from './artery-mind.js';

const squad = new ArterySquad(space, { seed: 7, turns: 2 });
const mind = squad.add(enemy, { tactic: 'cover', nerve: 0.6 });

// once a step, with the player's eye
squad.step(1 / 60, { x, y, z, yaw, aiming, low: crouched, lit: 1 });
```

A mind moves `enemy.x` and `enemy.z` around your [compiled level](https://artery.wynter.ai/docs/core/level-space/). Your game reads the rest and draws it: `mind.look` is the way they face, `mind.low` is crouched, `mind.running` is running and `mind.mood` is what they're up to.

| Mood | What's going on |
| --- | --- |
| `calm` | Hasn't noticed anything |
| `curious` | Saw or heard something, and goes to look |
| `fight` | Knows where you are |
| `flank` | Coming round by a way you can't see |
| `retreat`, `cover` | Running to hide, then down behind something |
| `hesitate` | Lost their nerve |
| `search` | Lost you, and checks the places you could be |

### Take turns

```js
if (mind.ready && squad.takeTurn(mind, windup + 0.2)) startAttack(enemy);
// when it goes off
mind.finish();
```

Only `turns` of them attack at once, and the wait between attacks changes so nobody can learn the beat. An enemy behind the player never starts on top of someone else. The [first-person kit](https://artery.wynter.ai/docs/gameplay/first-person/) does this part for you. Set `enemy.mind = mind`.

### Pick a character

| Setting | What it changes | Default |
| --- | --- | --- |
| `tactic` | `hold`, `rush`, `cover` or `flank` | `hold` |
| `nerve` | How much fear breaks them, 0 to 1 | `0.6` |
| `breaks` | `freeze`, or `cover` to run and hide | `freeze` |
| `range` | How close and how far they like to fight, in meters | `[2, 12]` |
| `notice` | Seconds to notice someone close, lit and straight ahead | `0.3` |
| `view`, `fov` | How far and how wide they see | `16`, `2.4` |
| `speed`, `run` | Meters a second | `1.6`, `2.7` |
| `memory` | Seconds they keep searching | `12` |
| `within` | `(x, z) => bool`, ground they won't leave | Anywhere |

Crouching halves how fast they notice you. In the dark it takes them three times as long. Pass `lit` from 0 to 1.

### Patrols

```js
mind.patrol([
  { x: 4, z: -12, wait: 3 },
  { x: 4, z: -20, look: 0, wait: 1 },   // look north for a second
]);
```

They walk from post to post, round and round, and go back to it after a false alarm. With one post they stand there. Two posts in the same spot with a different `look` make a guard who keeps turning to check.

### Noise and nerve

```js
squad.noise(player, 60);        // a gunshot carries 60 meters, a run about 10
mind.press(0.3);                // a near miss
if (mind.order()) surrender(enemy);
squad.remove(mind);             // friends who saw it lose some nerve
```

Aiming at someone wears them down too. `order()` is true when they give up. Someone braver only falters, and telling them again settles it. An order also starts the fight if they hadn't noticed you.

`mind.alert(at)` starts the fight for one of them, and they shout to the rest. Leave out `at` and they have to go and look for you.

### Same seed, same fight

It never reads a clock or `Math.random`. One seed and one set of inputs always play out the same way, so [replays](https://artery.wynter.ai/docs/gameplay/replays/) and tests can count on it. Give each new attempt its own seed, or players will learn the fight by heart.

## 2D enemies

Guards who walk a beat, notice you, warn before they strike and lose track of you.

```js
import { ArteryCrowd2D, ArteryFoe2D } from './artery-foes2d.js';

const crowd = new ArteryCrowd2D();
for (const at of tiles.spots('G')) {
  crowd.add(new ArteryFoe2D(tiles, { ...at, on: (mood, foe) => playSound(mood) }));
}

// 60 times a second
crowd.step(1 / 60, hero, { light: light.brightnessAt(hero.x, hero.y), solids });
for (const foe of crowd.foes) {
  if (foe.striking(hero)) hero.hurt(foe.facing);
}
```

They turn around at edges, walls and spikes. They only see what's in front of them, and not through walls. Leave `light` out and it's always day.

### What they do

| Mood | What's going on |
| --- | --- |
| `patrol` | Walking their beat |
| `notice` | They saw something. `foe.seen` climbs from 0 to 1 |
| `chase` | Running at you |
| `windup` | The warning. Show this one clearly |
| `lunge`, `recover` | The strike, then a chance to hit back |
| `search` | They ran to where they last saw you. Now they stop and look both ways |
| `hurt`, `down` | Hit, and out |

`foe.mood` has the current one and `foe.t` has the seconds spent in it. Both are handy for picking a frame.

### Settings

| Option | Default | What it does |
| --- | --- | --- |
| `windup` | `0.42` | Seconds of warning, so it's how fair a fight feels |
| `sight` | `150` | How far they see in good light, in pixels |
| `reach`, `lunge` | `40`, `210` | How close they get before a strike, and how fast it comes |
| `walk`, `run` | `26`, `66` | Speeds in pixels a second |
| `recover` | `0.7` | Seconds they're open after a strike |
| `memory`, `look` | `1.6`, `2.2` | Seconds before they lose you, and seconds they search |
| `hp` | `2` | Hits they can take |

`foe.hurt(hero.facing)` hits one and returns `true` when that was the last hit.

### Keep a group fair

`ArteryCrowd2D` lets one strike at a time, and one shout wakes whoever's close by. Change that with `{ atOnce: 2, shout: 90 }`. `crowd.tension` goes from 0 to 1, ready for [the music](https://artery.wynter.ai/docs/audio/adaptive-music/).

For a 3D game, use [enemies that think](https://artery.wynter.ai/docs/gameplay/enemies/).

## Keyboard and gamepad

Name your actions once for keyboard, mouse, Xbox, PlayStation and touch.

```js
import { ArteryInput } from './artery-input.js';

const input = new ArteryInput({ saveManager });

function frame() {
  input.poll();
  move(input.moveStick.x, input.moveStick.y);
  if (input.justPressed('confirm')) fire();
  if (input.isDown('boost')) boost();
  input.endFrame();
}
```

Call `poll()` first and `endFrame()` last. Miss `endFrame()` and one press counts forever.

### The default actions

| Action | Key | Gamepad |
| --- | --- | --- |
| `confirm` | `Space` | A or Cross, and the right trigger |
| `ability` | `Q` | X or Square |
| `boost` | `Shift` | Left bumper |
| `camera` | `V` | Y or Triangle |
| `menu` | `Esc` | Menu |
| `slot1`, `slot2`, `slot3` | `1`, `2`, `3` | D-pad left, up and right |
| `slot4` | `4` | None |
| `crouch` | `Ctrl` or `C` | None |
| `reload` | `R` | None |
| `interact` | `F` | None |
| `silencer` | `X` | None |
| `reset` | `Backspace` | View or Share |

`WASD`, the arrows and the left stick all fill `moveStick`. So do the pad's arrows, unless one of your actions uses them. The right stick fills `aimStick`. On both sticks, down is positive.

In a first-person game, pass `arrows: 'look'` to `defineActions`. The arrows then fill `aimStick`, so someone without a mouse can still look around.

`reset` has a key of its own, so reaching for reload can't restart a match.

### Your own actions

```js
import { defineActions } from './artery-actions.js';

const DRIVING = defineActions({
  id: 'driving',
  actions: {
    horn: { label: 'Horn', key: 'KeyH', pad: 0, touch: 'tap' },
    brake: { label: 'Brake', key: ['Space', 'KeyB'], pad: 6, touch: 'hold' },
    pause: { label: 'Pause', key: 'Escape', pad: 9, touch: 'tap', fixed: true },
  },
});

input.useActions(DRIVING);   // null goes back to the defaults
```

Make one map for each kind of play and switch when the player does. Only the current map responds, each one keeps its own saved keys and the on-screen hints follow along.

If two actions share a key or a pad button, `defineActions` throws and names both. Mouse buttons are `Mouse0`, `Mouse1` and `Mouse2`. `FIRST_PERSON_ACTIONS` is a ready-made map for the [first-person kit](https://artery.wynter.ai/docs/gameplay/first-person/).

### Put presses on the right tick

```js
input.onAction = (name, down, at) => clock.input(down ? name : `${name}Up`, [], at);
```

`at` is when the player pressed it. Hand that to the [fixed clock](https://artery.wynter.ai/docs/core/fixed-step/) and a slow screen won't delay the shot.

### Show the right button

Mark up your hints and they change when the player picks up a different controller:

```html
<kbd data-artery-glyph="confirm" data-artery-glyph-fmt="bracket"></kbd>
```

### Let players change keys

```js
input.beginRebind('reload', (code, cancelled, conflict) => {
  showKey(code);
  if (conflict) say(`That key is already ${conflict}`);
});
```

The next key they press is saved, unless something else has it. Then nothing changes and `conflict` names the owner. `WASD`, `Tab` and `Esc` can't be taken. `resetKeyBindings()` puts everything back.

Clicking anywhere else on the page calls the change off. Call `cancelRebind()` when your key list closes, or the next key they press in the game is taken for an answer.

### Rumble

```js
input.rumble(0.55, 110); // strength, milliseconds
```

## Touch controls

Two sticks for vehicles, or one stick and a button for every action.

### Vehicles

```js
input.mountTouchTwinStick(document.getElementById('game'));
input.setVehicleModeActive(true);
```

The sticks show up on touch screens while vehicle mode is on. They fill the same `moveStick` and `aimStick` as a gamepad, so the rest of your code doesn't change.

Turn the mode off for menus and cutscenes with `setVehicleModeActive(false)`. To see the sticks on a computer while you test, call `setTouchTwinStickVisible(true)`.

### On foot

```js
import { FIRST_PERSON_ACTIONS } from './artery-actions.js';

input.useActions(FIRST_PERSON_ACTIONS);
input.mountTouchDeck(document.getElementById('game'));
```

You get a walking stick and a button for every action in the [map](https://artery.wynter.ai/docs/gameplay/input/) that has a `touch` mode, so leaning and crouching work on a phone too. The first action in the map sits under the right thumb.

| Mode | What the button does |
| --- | --- |
| `tap` | One press |
| `hold` | Down for as long as the thumb is |
| `toggle` | On until it's tapped again, for aiming and crouching |

Looking around stays with your game. Read drags on the open part of the screen, and follow one finger by its `pointerId` so the stick doesn't turn the camera.

### Your own buttons

A browser only sends a click for the first finger. If Pause waits for one, it won't work while a thumb is on the stick. `onPress` counts a touch when it lands, and still answers the mouse and keyboard.

```js
import { onPress } from './artery-touch.js';

onPress(document.getElementById('pause'), pause);
```

### Check on a real phone

- Thumbs cover the bottom corners, so keep health and ammo out of them.
- Leave at least three quarters of the screen open for the game.

## Stop accidental exits

Catch a stray Command W or swipe back before it ends a run.

`ArteryInput` makes an `ArteryTabGuard` for you. Tell it when a run starts and stops:

```js
input.tabGuard.setGameplayActive(true);
```

While it's active the browser asks before closing or reloading. Swiping back and the mouse's back button are blocked too.

Set it to `false` on menus. Nobody wants to be asked twice when they're trying to leave.

### Keep more keys for the game

```js
await input.tabGuard.toggleFullscreenLock(document.documentElement);
```

Call it from a click. In Chrome, full screen also hands you keys like `Esc` and `Tab`. Other browsers just go full screen.

### Let players turn it off

`tabGuard.setEnabled(false)` is remembered.

## Save the game

Auto-save to the browser, and only say it's saved once it is.

```js
import { ArterySaveManager } from './artery-save.js';

const saves = new ArterySaveManager({
  gameId: 'my-game',
  onSavePulse: showSavedIcon,
  onSaveError: ({ status, message }) => showNotSaved(status, message),
});

saves.state.campaign.activeStage = 2;
saves.markDirty('stage');
```

Pass `defaults` for your own fields, like `defaults: { best: 0 }`. A new player starts with them, and a field you add later shows up in old saves too.

Change `state`, then call `markDirty()`. Writes wait 320 ms so a busy fight saves once, not fifty times. Leaving the page saves right away.

`onSavePulse` runs after the browser has stored the save, so it's safe to show a saved icon there.

| Method | What it does |
| --- | --- |
| `markDirty(reason)` | Saves soon |
| `flush(reason)` | Saves now. Returns `true` when it's stored |
| `getSettings()`, `updateSettings(patch)` | Reads and changes player settings |
| `exportJson()`, `importJson(text)` | Moves a save between devices |
| `resetAll()` | Starts over. Ask first |

### When a save doesn't work

`saves.status` always says where things stand.

| Status | What it means |
| --- | --- |
| `saved` | Everything is stored |
| `pending` | A change is waiting to be written |
| `failed` | The browser refused, usually because it's full |
| `unavailable` | This browser or page has no storage |
| `locked` | A newer version of the game wrote this save, so it's left alone |

A change that couldn't be written stays pending. It's tried again on the next change and when the player comes back to the page.

The save before this one is kept too. If the newest is damaged, the game starts from that one and `saves.recovered` is `true`.

### Change what you save

```js
new ArterySaveManager({
  gameId: 'my-game',
  schemaVersion: 2,
  migrations: { 1: (old) => ({ ...old, inventory: { items: old.items || [] } }) },
});
```

`migrations[1]` takes a version 1 save and returns version 2. Keep one real save from every version you ship and test that it still opens.

### Worth knowing

- Use your own `gameId`. Two games on one domain with the same id share a save.
- Saves live in the browser. Clearing site data deletes them, so offer the export.
- The desktop app keeps its saves in a [file on disk](https://artery.wynter.ai/docs/ship/desktop-apps/).
- Pass the save manager to [input](https://artery.wynter.ai/docs/gameplay/input/) and [music](https://artery.wynter.ai/docs/audio/adaptive-music/), and they'll remember their settings too.

## Ranks, upgrades and profiles

A ready-made progress system you can use or skip.

This part ships with the content from League of Light: six army ranks, four upgrades and eight medals. It's a good fit if your game is close to that. If it isn't, use [saves](https://artery.wynter.ai/docs/gameplay/saves/) and write your own rules.

```js
import { ArteryProgressionSystem } from './artery-systems.js';

const progress = new ArteryProgressionSystem({ saveManager: saves, onRankUp, onUnlock });
progress.addXp(40, 'mission');
progress.recordEnemyKill(2);
```

| Call | What you get |
| --- | --- |
| `getCurrentRank()`, `getNextRank()` | The rank and what comes next |
| `getAvailableStars()` | Stars left to spend |
| `buyUpgrade(id)` | `ok`, or a `reason` it didn't work |
| `getGameplayModifiers()` | The numbers to apply to your rules |

The upgrade ids are `sabot_90mm`, `slush_hopper`, `reactive_hull` and `reno_magnetics`.

### Profiles

`ArteryCharacterRegistry` is a roster with portraits, stats and service records. This one does take your own list:

```js
const roster = new ArteryCharacterRegistry(myProfiles, saves);
roster.listCommanders();
roster.get('vance');
```

[See both in Studio](https://artery.wynter.ai/studio/?tab=systems).

## Play together with a room code

Four letters or a QR code put two players in the same battle.

Each player runs the whole game and sends only their commands. That works because [the core gives everyone the same result](https://artery.wynter.ai/docs/core/fixed-step/).

```js
import { ArteryNetRoom, renderQrSvg } from './artery-net.js';

const room = new ArteryNetRoom({
  namespace: 'my-game',
  relayUrl: 'wss://your-relay.example/room',
  onCommand: (cmd, args, tick) => queue(tick, cmd, args),
  onStatusChange: ({ roomCode, peerCount }) => showRoom(roomCode, peerCount),
  onChecksumResult: (ok) => { if (!ok) warnOutOfSync(); },
});

room.join();
qr.innerHTML = renderQrSvg(room.getShareUrl(), 180);
room.broadcastCommand(tick, 'move', [x, z]);
```

### Set up the relay

Without `relayUrl`, rooms only connect tabs in the same browser. That's enough for testing.

To connect two devices, deploy the small Cloudflare Worker in `relay/`. It holds up to four players a room and sleeps when nobody's playing.

```sh
cd relay && npx wrangler deploy
```

### Catch a mismatch

Send your checksum once a second or so, on the same ticks for everyone:

```js
if (tick % 60 === 0) room.reportChecksum(tick, engine.checksum());
```

`desyncCount` should stay at zero. If it climbs, someone ran a command on a different tick, so check that commands are queued and not run on arrival.

A QR code holds a link of up to 134 characters.

## Record and share a replay

Save the commands instead of the video, and fit a match in a link.

```js
import { ArteryReplayRecorder } from './artery-replay.js';

const replay = new ArteryReplayRecorder({ gameId: 'my-game', map: 'yard', build: '1.4.0' });

replay.startRecording(seed, sliceId);
replay.recordCommand(tick, 'move', [x, z]);
const token = replay.stopRecording(tick, engine.checksum());
```

The token is text you can put in a link. Its size depends on how many commands were given, not how long the match ran.

Record what you give the simulation, on the tick you give it. The [fixed clock](https://artery.wynter.ai/docs/core/fixed-step/) hands you both. Anything that changes the game and isn't recorded will make the replay drift.

### Play it back

```js
if (replay.importToken(token) && replay.matches()) {
  replay.startPlayback((seed, sliceId) => engine.reset(sliceId, seed));
}

// before every step
replay.stepPlayback(tick, runCommand, () => engine.checksum());
```

`matches()` is `false` when the replay came from another map or build. Old replays belong to old rules.

When it ends, `replay.checksumOk` says whether it finished the way it did the first time.

### Long recordings

There's no short limit. A long token is made of parts, and each part has its own check. Use `exportParts(size)` if you need to send them separately, and `importToken` takes them back in any order.

A missing or damaged part is refused, and `replay.lastError` says why. So is a recording where the game restarted halfway. You won't get half a match that looks whole.

### Catch a bug with one

Record every playtest. When something goes wrong, keep the token with the report and you can watch the same mistake as often as you need.

```js
const soFar = replay.snapshot(tick, engine.checksum());
```

`snapshot` gives you the token without stopping, so a player can send a report and keep playing.

# Audio and Dialogue

Effects, adaptive music, voices and scenes.

## Sound effects

One packed file for every effect, placed left, right, near and far.

```js
import { ArteryAudioDirector } from './artery-audio.js';

const audio = new ArteryAudioDirector();
audio.init('./assets/audio');

button.addEventListener('click', () => audio.unlock());
```

Browsers keep sound off until the player clicks or presses something. Call `unlock()` in that first click.

### Play a sound

```js
audio.playUi('deploy_comms', { volume: 0.5 });
audio.playSpatial('rifle', unit.x, camera.x, 13, { category: 'rifle' });
```

`playSpatial` takes the sound's position, the camera's position and half the width you can see. Sounds off screen get quieter and move to one side.

Names like `rifle` and `tank_cannon` are pools. Each shot plays a different recording, so a burst doesn't sound like a machine.

### Sounds with a direction

```js
audio.setListener(player.x, player.z, player.yaw);   // every frame
audio.playAt('footstep', { x: enemy.x, z: enemy.z }, { source: enemy.id, occluded: !canSee });
```

`playAt` places a sound around the player's head, for first and third person. Pass `occluded` when a wall is in the way and it's muffled. Yaw zero faces `-Z`.

Have a mixer of your own? `placeSound(ear, source)` in `artery-ear.js` returns just the `pan`, `gain`, `angle` and `distance`, with no audio library.

### Warn the player

```js
audio.onThreat = ({ id, angle, distance, seconds }) => showWarning(id, angle, seconds);
audio.warnThreat({ id: enemy.id, x: enemy.x, z: enemy.z, cue: 'knife_draw', seconds: 0.5 });
```

One call plays the cue and tells your HUD where it came from, so a warning you can hear is always one you can see. `angle` is zero straight ahead and grows to the right. Warnings stay loud while everything else is ducked.

### Make room for a voice

```js
audio.duck('radio', { ambience: 0.3, effects: 0.5 });
audio.duck('radio', null);   // when they stop talking
```

If two things ask at once, the quieter one wins.

| Method | What it does |
| --- | --- |
| `setMuted(on)` | Mutes everything |
| `setAmbienceEnabled(on)` | Turns the background loop on or off |
| `duckAmbience()` | Lowers the background for a moment |
| `playVoiceScene(id)`, `stopVoiceScene()` | Plays a packed story recording |

Make your own file with the [audio packers](https://artery.wynter.ai/docs/art/audio-packs/).

## Music that follows the fight

Three loops that stay in time while the battle fades between them.

```js
import { ArteryMusicDirector } from './artery-music.js';

const music = new ArteryMusicDirector({ basePath: './assets/audio', saveManager });
await music.start(); // after a click

music.setTension(enemiesNear / 8); // 0 calm, 1 all out
```

The `explore`, `combat` and `climax` loops start together and never stop. Tension only changes how loud each one is, so they can't drift apart.

| Method | What it does |
| --- | --- |
| `setTension(0..1)` | Blends the loops. Call it as often as you like |
| `setMode('climax')` | Holds one mood. `auto` goes back to tension |
| `setDucked(true)` | Muffles the music under speech or a pause menu |
| `setVolume(0..1)`, `toggle()` | Saved for next time if you passed a save manager |

[Hear the stems](https://artery.wynter.ai/studio/?tab=audio).

### Use your own music

Export three loops with exactly the same length and tempo. Name them `music-explore`, `music-combat` and `music-climax`, each as `.webm` and `.mp3`. The MP3 is for browsers that can't play the other one.

## Sounds with no files

The core can make its own effects and voice blips.

These are handy for a prototype, or when a download is too much. They're mono at 22,050 Hz.

```js
const len = e.artery_sfx_len(1);
const ptr = e.blood_alloc(len * 4, 4);
e.artery_synth_sfx(1, ptr, len);

const buffer = ctx.createBuffer(1, len, 22050);
buffer.copyToChannel(new Float32Array(e.memory.buffer, ptr, len), 0);
e.blood_free(ptr, len * 4, 4);
```

| Number | Effect |
| --- | --- |
| `0` | Rifle |
| `1` | Tank cannon |
| `2` | Falling shell and explosion |
| `3` | Axe hit |
| `4` | Radio chirp |
| `5` | Engine boost |

Need a file? `artery sfx 1 cannon.wav` writes one.

### Voice blips

`artery_synth_codec_blip` makes the short tones that play as text types out.

| Number | Voice |
| --- | --- |
| `0` | Commander |
| `1` | Tank intercom |
| `2` | Demon |
| `3` | Warlock |
| `4` | Radio click |

## Dialogue scenes and barks

Two portraits, typed lines, choices and quick radio calls.

A scene stops the game and shows two speakers. A bark is one line over the action.

```js
import { ArteryDialogueDirector } from './artery-dialogue.js';
import * as pack from './dialogue-data.js';

const dialogue = new ArteryDialogueDirector({
  mountEl: document.getElementById('dialogue'),
  pack: pack.DIALOGUE_PACK,
  onPauseSim: (paused) => { simPaused = paused; },
  onEffect: (code) => runEffect(code),
  onCameraFocus: (pose) => camera.moveTo(pose),
  onVoiceDuck: (on) => music.setDucked(on),
});

dialogue.playScene('overpass_brief', { onComplete: startBattle });
dialogue.triggerBark('low_health');
```

Call `dialogue.update(dt)` every frame, or no text appears.

### Write a scene

Scenes live in a JSON file that you pack into `dialogue-data.js`.

```json
{
  "id": "overpass_brief", "title": "OVERPASS", "onceOnly": true, "entry": "a",
  "nodes": [
    { "id": "a", "speaker": "vance", "listener": "malakor",
      "text": "Pick your support, Sergeant.",
      "choices": [
        { "label": "Airstrike", "effectCode": 1, "setFlag": "picked_air", "next": "end" },
        { "label": "Napalm", "effectCode": 2, "next": "end" }
      ] }
  ]
}
```

```sh
artery-dialogue-pack --manifest dialogue.json --ui-out site/assets/ui --js-out site/src/dialogue-data.js
```

The packer stops if a speaker is missing, a line leads nowhere, a scene can't end or a line is over 168 characters. Add `--audit-only` to check without packing.

### Barks

A bark won't play during a scene or while the last one is cooling down. That's on purpose, so you can call `triggerBark` freely.

### Remember what was seen

Save `dialogue.exportState()` and load it with `hydrateState()`, or one-time scenes play again next visit.

[Watch a full scene](https://artery.wynter.ai/studio/?tab=dialogue&dialogue=studio_overpass_codec).

## Radio and monster voices

Record clean voices once and change how they sound live.

Each speaker has a `dspProfile` in the dialogue file. Keep the recordings dry and let the browser do the rest.

| Profile | Sounds like |
| --- | --- |
| `field_radio` | A military radio, with static and a click at each end |
| `tank_intercom` | A throat microphone inside a steel turret |
| `abyssal_demon` | A deep growl in a cave |
| `occult_echo` | A doubled whisper with an echo |
| `clean_studio` | No effect |

### Add the recordings

```sh
ELEVENLABS_API_KEY=... artery-dialogue-pack --manifest dialogue.json \
  --vo-cache voices --vo-out site/assets/audio --js-out site/src/dialogue-data.js
```

It also takes `OPENAI_API_KEY`. Finished lines are kept in `voices`, so only new or changed ones cost anything. Lines without a recording use [voice blips](https://artery.wynter.ai/docs/audio/synth-sounds/).

### Try another effect

```js
dialogue.setVoiceFxOverride('tank_intercom'); // 'auto' goes back
dialogue.setVoiceFxTunables({ intensity: 0.8, reverb: 0.4 });
```

# Art and Assets

Turn paintings, models and recordings into game files.

## Turn a painting into a game screen

Paint the whole screen first, then build it from pieces of that painting.

Painting the screen first is what makes the HUD, characters and background look like one game. You paint it, split it, pack it and then build the screen on top.

```sh
artery-art init
artery-art concept raid "bag the evidence" --shot live.png
artery-art layers
artery-art cut
artery-art pack
artery-art compare raid live.png
```

### The steps

1. **Set the direction.** `init` makes `_PLANS/game-art.json`. Write the world, materials and colors in `style`. List your logo in `refs`.
2. **Paint.** Give each screen a name and the player's goal. Add `--shot` with a screenshot of your game so the painting keeps the real camera and words.
3. **Choose.** Run it again with `--redo` until the main action is obvious. Then write what you're keeping in that group's `direction`.
4. **Split it.** [Layers](https://artery.wynter.ai/docs/art/split-layers/) come back lined up, with the gaps painted in.
5. **Cut and pack.** [Lift out the parts](https://artery.wynter.ai/docs/art/cut-and-pack/) and write small files with CSS and a JavaScript map.
6. **Build.** Text, numbers, buttons and focus stay real HTML or canvas text. Never ship words that are part of a picture.
7. **Compare.** See the painting beside the running game and fix whichever is wrong.

### Keys and cost

Painting uses the Codex command line. Splitting needs `GEMINI_API_KEY` or `REPLICATE_API_TOKEN`. Packing again is free, because it works from the saved cuts.

`artery-art brief raid "bag the evidence"` prints the full prompt without spending anything.

### Phones

Add `--portrait` when the phone needs its own layout. It starts from your approved wide painting.

## Split a painting into layers

Nano Banana 3 separates the scene and fills in what was hidden.

Name the layers in `_PLANS/game-art.json`, background first:

```json
"kit": {
  "dir": "site/assets/kit", "url": "/assets/kit", "js": "site/src/data/art-kit.js",
  "scenes": [{ "id": "pier", "from": "pier", "width": 1672, "layers": [
    { "id": "sky",   "prompt": "the sunset sky, skyline and water", "depth": 0.35 },
    { "id": "dock",  "prompt": "the boardwalk and brick warehouse", "depth": 1 },
    { "id": "truck", "prompt": "the red pickup and the gull on it", "depth": 1 }
  ] }],
  "parts": []
}
```

```sh
artery-art layers pier
```

The first layer is a full background. The others come back on a clear canvas, in the place they were painted.

### Every layer gets checked

Each one is compared with the painting. If it moved a little, it's moved back. If it was redrawn, it's refused. Good layers are kept, so running it again only pays for what's missing.

Look at them anyway. A match score can't see a bad edge.

### Get better splits

- Name each thing once, in plain words.
- For blank signs and plates, say "blank, with the lettering removed".
- Use 3 to 6 layers. More of them means more to clean up.
- Leave out `width` if you only want to borrow parts from a scene. It's then never shipped.

### Which service it uses

Gemini splits a scene in one request. Replicate takes one call per layer, about 5 cents each. If Gemini is out of credit it tells you and uses Replicate. Pick one yourself with `--via gemini` or `--via replicate`.

## Cut parts and pack them

Turn layers into HUD plates, characters and icons your game can load.

List what you need under `kit.parts`. A part that names a `layer` is cropped straight out of it for free:

```json
{ "id": "ward", "kind": "cutout", "from": "title", "layer": "title/ward",
  "box": [0.6, 0.05, 0.38, 0.95], "width": 900, "bleed": ["bottom"] }
```

`box` is x, y, width and height as fractions of the painting. Leave out `layer` and write a `prompt` to have the part painted again on its own. That suits frames and icon sets, which need cleaner shapes.

### Kinds of part

| Kind | Use it for | What gets checked |
| --- | --- | --- |
| `frame` | Panels and buttons that stretch | Straight edges between the corners |
| `cutout` | Characters, props and weapons | Real transparency, nothing cropped off |
| `sheet` | Icon sets, painted together so they match | One item in each cell, none touching |
| `plate` | Backgrounds and mission cards | Size |

### Pack

```sh
artery-art cut
artery-art pack
```

You get hashed WebP files, plus CSS or a JavaScript module or both. Each file has to stay under `max_kb`, which is 120 unless you change it.

### Use the result

- **HTML:** `class="art-hud-plate"` gives you a stretching panel. `var(--art-medkit)` is a plain image.
- **Canvas:** import `ART` for parts and `SCENES` for layered scenes. `SCENES` goes straight into the [2D stage](https://artery.wynter.ai/docs/render/2d-stage/).

### Use your own art

Save any transparent image as `_PLANS/art/cut/<part>.webp` and it packs like the rest. That's also the way out when the image service refuses a subject, which it does with guns.

## Check every screen has art

Fail the build when a screen skipped the painting or a file was changed by hand.

```sh
artery-art check
```

New games already have it as `just art-check`. Make your build depend on it.

It fails when:

- A screen or `<dialog>` has no painting
- A group is missing its `direction`
- Art changed after the last pack
- Someone edited a packed file by hand

It can't tell you if the art is any good. That part's still yours.

### Name your screens

```html
<section data-art-view="raid">
```

Use a space-separated list for one dialog with several tabs. List screens that only exist in code under `views`.

## Make a character

Turn one picture into a rigged character that walks, shoots and falls.

```sh
artery-figure setup

artery-figure make -name castle-guard -picture guard.png \
  -who "a castle guard in a steel hat and a fitted leather coat" \
  -moves Idle_Loop,Walk_Loop,Jog_Fwd_Loop,Hit_Chest,Death01 \
  -out site/models/guard.glb
```

One character takes ten to twenty minutes, and the first one a few more while Bloodlathe builds its own tools. You get one `.glb` with 65 bones, fingers included, about 12,000 triangles and the moves you asked for. It's around 1 MB. Then [play it in your game](https://artery.wynter.ai/docs/characters/figures/).

### What you need

- A Mac with Apple silicon and macOS 15 or newer. Bloodlathe lists Ubuntu 24.04 and Debian 13 too, which we haven't tried
- Node 22, Clang 16 and Git
- The Codex CLI, signed in to a ChatGPT plan

`setup` downloads [Bloodlathe](https://github.com/Sstobo/bloodlathe), the tool that does the modelling, and takes about 500 MB. Each character you make adds up to 250 MB there. We pin one version of it, because it's new and still changing.

### Your picture goes to OpenAI

Bloodlathe has ChatGPT paint the back and the sides, which counts toward your plan's image limit.

### A picture that works

- The whole body from the front, arms a little away from it, on a plain background
- Nothing in the hands. [Put the weapon in later](https://artery.wynter.ai/docs/characters/figures/#put-something-in-a-hand)
- Clothes without loose cloth. A robe took nearly twice as long and came away from the body

Say what they wear in `-who` too. It decides what gets painted where the picture can't show it.

### Options

| Option | What it does | Default |
| --- | --- | --- |
| `-moves` | The moves to keep, with commas between | All of them |
| `-triangles` | How detailed the body is. At 6,000, hairline cracks show | `12000` |
| `-size` | Longest side of each texture | `1024` |
| `-quality` | Of the textures, 1 to 100 | `86` |
| `-build` | `fat`, `stocky`, `thin`, `muscular` or your own words | Whatever gets painted |
| `-girth` | Width of the trunk, 0.7 to 1.6 | `1` |
| `-belly` | How far the belly sticks out, 0.6 to 2 | `1` |
| `-pieces` | Also writes what it [comes apart into](https://artery.wynter.ai/docs/characters/bursts/), as `NAME-pieces.glb` | Off |
| `-body` | `person`, `animal`, `fish`, `beast`, `snake`, `crawler` or `chain` | `person` |

We've only tried `person`. Ask for the moves you need and leave the rest out, because each one adds to the file.

### Fat, stocky or thin

ChatGPT tends to redraw a heavy person slimmer than your picture. Our butcher lost about a sixth of their width that way. `make` compares the two and warns you when it happens. Ask for the build and it gets painted that way from every side.

```sh
artery-figure make -name butcher -picture butcher.png -build fat -out site/models/butcher.glb
```

We've made a real character with `fat`. The other three use the same kind of wording, but we haven't painted one yet. This also works on a character you've already made. It paints the body and the head again and keeps the old paintings.

A wide body needs more room for its arms, or the hands sink into the belly. The tool notices that and holds the arms further out in every move. In a big swing a hand can still brush the belly. Someone broad also can't bring both hands to one pistol. The gun hand aims, the other stays apart.

For a smaller change, reshape the one you have. Nothing gets painted, and the head, hands and feet stay as they are.

```sh
artery-figure slim -name butcher -girth 1.25 -belly 1.5 -out site/models/butcher.glb
```

Both numbers count from the body as it was painted, so `-girth 1 -belly 1` takes you back.

### Change one you've made

`slim` packs it again without painting anything. Use it for other moves, fewer triangles or smaller textures.

Each name belongs to one picture, so a new picture needs a new name.

```sh
artery-figure slim -name castle-guard -moves Idle_Loop,Sword_Attack -size 768 -out site/models/guard.glb
artery-figure info site/models/guard.glb
```

`info` lists the size, bones and moves, and when each blow lands. `pack` makes any other `.glb` smaller.

### When a joint bends in the wrong place

A hood can hide the neck and a wide sleeve the shoulder. The tool spots that and moves those joints to where they belong. If one still looks wrong, place it yourself. `make` ends by naming the folder with the character's working files. Save a `joints.json` there. Positions are in meters, with the feet at zero.

```json
[{ "name": "neck_01", "at": [0, 1.52, -0.02] }, { "name": "Head", "at": [0, 1.63, 0.01] }]
```

Then build it again. It takes a minute or two. Your joints are never overwritten, and they move along when you change `-girth`. A file with only `[]` keeps every joint where Bloodlathe found it. A new `-build` puts this file aside with the old paintings, because the body changes too.

```sh
artery-figure slim -name castle-guard -again -out site/models/guard.glb
```

### Who owns what

Bloodlathe is MIT. The skeleton, hands, feet and moves are from [Quaternius](https://quaternius.com) and free to use in anything. The paintwork falls under OpenAI's terms.

## Make a 3D model

Go from one picture to a model that's small enough for a browser.

The tools use Blender 5.3 for cleanup and Replicate for the first mesh. You'll need `REPLICATE_API_TOKEN`.

### From your own picture

```sh
node pipelines/model-ps2.mjs --image orc.png --name orc --archetype biped --tris 3600 --preview orc-check.png
```

| Option | Default | What it does |
| --- | --- | --- |
| `--tris` | `3600` | Triangle budget |
| `--height` | `2.0` | Height in meters |
| `--archetype` | `biped` | `beast`, `caster`, `winged_boss`, `biped` or `prop_solid` |
| `--provider` | `auto` | Which service or tool makes the first mesh |
| `--raw-glb` | None | Cleans up a model you already have |

Use a full-body picture on white, arms away from the body and nothing in the hands. Weapons are made separately and attached to bone 15. A [cutout](https://artery.wynter.ai/docs/art/cut-and-pack/) works well as the picture.

### Which way to build it

| Making a | Use |
| --- | --- |
| Person for a Three.js game | [`artery-figure`](https://artery.wynter.ai/docs/art/make-characters/), which gives it bones and moves |
| Monster, or anyone for Studio | An image to model service, then cleanup |
| Vehicle, weapon or building | A Blender script, like `baku-m41-tank.js` |

Hard surfaces melt when an image service makes them, so don't fight it.

`pipelines/asset-forge.mjs` rebuilds the [included models](https://artery.wynter.ai/docs/characters/included-models/). Add `--only marine` for one of them.

### Check it

```sh
node pipelines/check-geometry.mjs
```

This finds surfaces that flicker because they overlap, and holes you can see through.

## Prepare textures

Fill the edges and make normal and material maps from one image.

```sh
artery-tex-prep --in orc.png --name orc --out site/assets/tex --size 512
```

You get the color image with its edges filled in, so no white line shows at the seams, and a normal map for surface detail.

| Option | What it does |
| --- | --- |
| `--size` | Width and height, 512 unless you change it |
| `--uv-sheet` | The image is already a full texture sheet |
| `--batch-orm` | Makes material maps for every texture in a folder |

### Pixel art

```sh
artery-tex-prep --pixel --in guard.png --name guard --out site/assets/pixel --ppm 32 --frames 6
```

Every pixel and color comes through exactly as you drew it. You get an indexed PNG, which is usually much smaller, and a small JSON file with the size in meters and where the feet are.

| Option | What it does |
| --- | --- |
| `--ppm` | Pixels in one meter. Use one number for the whole game |
| `--frames` | Frames side by side in the picture |
| `--colors` | Reduces it to this many colors. Leave it off to keep them all, up to 256 |
| `--mips` | For floors and walls you see from far away, so they don't shimmer |

```js
import { loadPixelArt, pixelTexture, pixelQuad, contactShadow } from './artery-pixel.js';

const { meta, image } = await loadPixelArt('./assets/pixel/guard.pixel.json');
const texture = pixelTexture(gl, image, meta);
const quad = pixelQuad(meta, frame);        // meters around the feet
const shadow = contactShadow(meta, height); // radius and opacity
```

Draw the quad at the character's feet and it stands on the floor. If the art slides around between frames, pass `{ planted: true }` and each frame is pinned by its own foot.

### Without any service

```sh
artery-sculpt-3d --in orc.png --out orc.obj --archetype biped --height 2
```

This builds a rough solid from the picture's outline on your own machine. It's fine for a stand-in, and free.

## Build a level

Describe floors, walls and zones in JSON, then compile one file that everything reads.

```json
{
  "id": "yard", "title": "The Yard", "boundsXZ": [-32, -16, 32, 16],
  "ramps": [{ "id": "dock", "x0": -9, "x1": -6, "x2": -1, "x3": 2, "zMin": 3, "zMax": 6, "yTop": 0.7 }],
  "obstacles": [
    { "id": "van", "minX": 4, "minZ": 1, "maxX": 7, "maxZ": 4, "height": 2.1, "material": "metal" },
    { "id": "window", "minX": 8, "minZ": 9, "maxX": 8.1, "maxZ": 12, "blocks": ["move", "shot"] }
  ],
  "zones": [{ "id": "crates", "kind": "cover", "tag": 101, "min": [-15, 0, -5], "max": [-10, 2, 5], "valuePct": 30 }]
}
```

```sh
artery-level-pack --in yard.level.json --out yard.alevel.json
```

Name the output `.js` and you get a module to import, with no loading step. Add `-slim` when you ship, to leave out the cells only Studio draws.

Load the compiled file with [`ArterySpace`](https://artery.wynter.ai/docs/core/level-space/). Feet, eyes, bullets, the camera and pathfinding all read the same walls from it, so they can't disagree about what's solid.

### Bounds and cells

`boundsXZ` is `minX, minZ, maxX, maxZ` in meters. The grid starts at your minimum corner, wherever that is, so you can move a whole level and keep every cell. Cells are 1 meter unless you set `cellSize`.

The core's own [path field](https://artery.wynter.ai/docs/core/navigation/) holds 64 by 32 cells of 1 meter. The packer tells you when a level is too big for it. `ArterySpace` has no such limit.

### Ramps and basements

```json
"groundY": -3.3,
"ramps": [{ "id": "stairs", "axis": "z", "climb": [-16, -10, 40, 40], "across": [-9, 9], "yTop": 0 }]
```

`groundY` is the height of the lowest floor, so a cellar can sit below zero. `climb` marks where a ramp starts, levels out, starts down and ends, along `x` or `z`. `across` is its two sides. Write one wide ramp for a whole upstairs floor, as here.

The older `x0` to `x3` with `zMin` and `zMax` still works for a ramp along `x`.

### Obstacles

| Field | What it does | If you leave it out |
| --- | --- | --- |
| `height` | How tall it is | 3 meters |
| `floor` | How high its underside is | The ground below it |
| `material` | Comes back with every hit, for sounds and sparks | `default` |
| `blocks` | Any of `move`, `sight` and `shot` | All three |

Height does most of the work. A table 0.8 meters tall stops feet, while eyes and a high throw go over it. Use `blocks` for things like glass, which stops a bullet and hides nothing.

It stops on a ramp that's out of order, a wall with no size or a name it doesn't know, and says which one.

Zone kinds are `cover`, `checkpoint`, `hazard` and `dialogue`.

### See it

Open [the canyon with its walls showing](https://artery.wynter.ai/studio/?slice=1&level=1). Studio draws the compiled boxes over the game, along with a route and a line of sight. If a box doesn't sit on its prop, the level is wrong.

## Pack animation clips

Look inside a GLB file and shrink its animation.

See what a model has before you plan around it:

```sh
artery-rig-pack --inspect marine.glb
```

That lists its meshes, skeleton and clips. Then pack clips from JSON into a smaller file:

```sh
artery-rig-pack --pack clips.json --out clips.aclip.json
```

You may not need this. The [nine built-in moves](https://artery.wynter.ai/docs/characters/clips/) don't use any files.

## Pack sounds, voices and music

Make one small file per job, in both formats browsers need.

Every packer writes WebM, plus MP3 for browsers that need it. They all use `ffmpeg`.

### Sound effects

```sh
artery-sfx-pack --manifest sfx.json --cache raw_sfx --out site/assets/audio --js-out site/src/sfx-sprites.js
```

```json
{ "id": "door_slam", "category": "ui", "prompt": "heavy steel door slam", "gen_duration": 1, "max_duration": 0.8, "gain_db": 0 }
```

Cues are made with `ELEVENLABS_API_KEY` or `REPLICATE_API_TOKEN` and kept in the cache folder. Put your own MP3 there, named after the cue, and it gets used instead.

### Story voices

```sh
artery-vo-pack --manifest vo.json --cache raw_vo --out site/assets/audio/vo --js-out site/src/story-cues.js
```

You get one recording per scene and the exact time of each line, for matching shots and subtitles. For in-game conversations use the [dialogue packer](https://artery.wynter.ai/docs/audio/dialogue-scenes/).

### Music

```sh
artery-music-pack --out site/assets/audio
```

This writes Artery's own three stems, 15.36 seconds each at 125 beats a minute. To use your music, name your files the same way and skip this.

## Pack and audit game UI

Pack emblems into one image and catch HUDs that look like a website.

```sh
artery-ui-pack --manifest ui-atlas.json --out site/assets/ui
```

For new screens, use [the art tools](https://artery.wynter.ai/docs/art/art-to-game/) instead. This one is for packing emblems and metal textures you already have.

### The audit

```sh
artery-ui-pack --audit site/index.html
```

It fails on the things that make a game look like a web page: a header bar across the game, paragraphs or card boxes on the title screen, and a game screen without the console chrome marker (`data-artery-chrome="console"`).

# Ship It

Loading screens, hosting, updates and desktop apps.

## The loading screen

Show your key art right away and real progress while the game loads.

```js
import { ArteryBootLoader } from './artery-loader.js';

const boot = ArteryBootLoader.attach({
  title: 'My Game',
  subtitle: 'Case 01',
  artUrl: './assets/key-art.webp',
  logoUrl: './assets/logo.webp',
  tips: ['Crouch to stay quiet.'],
});

boot.setProgress(0.4, 'LOADING MODELS');
await loadEverything();
await boot.finish('READY');
```

`finish()` waits for two drawn frames before it fades, so players never see an empty canvas.

If something breaks, call `boot.fail('This browser needs WebGL 2')` so they aren't left staring at a stuck bar.

| Option | What it does |
| --- | --- |
| `accent`, `accentBright`, `highlight` | Your colors |
| `bootCards` | `false` skips the [title cards](https://artery.wynter.ai/docs/ship/boot-cards/) |
| `cards` | Which [title cards](https://artery.wynter.ai/docs/ship/boot-cards/#add-your-own-card) to play, in order |
| `brandBasePath` | The folder that holds `cards/`. Default `/assets/brand` |
| `saveManager` | Remembers the player's choice to skip them |
| `host` | Where to add it on the page |

Progress only goes up, so it's safe to report from several downloads at once.

## The title cards

Every Artery game opens with two painted cards, Wynter.ai and then Artery.

The [loading screen](https://artery.wynter.ai/docs/ship/loading-screen/) plays both cards for you while your game loads underneath. Each one stays up for about two seconds. If the game is ready first, the Artery card opens straight onto it.

They play once per browser tab, so a reload goes right back to the game. They never play for anyone who asked for less motion.

### Without the loading screen

If your game has its own loading screen, play the cards yourself:

```js
import { ArteryBootCards } from './artery-boot-cards.js';

await ArteryBootCards.play();
```

Add `{ force: true }` to play them again from a menu.

### The art

`artery-sdk sync` copies the paintings and logos to `assets/brand/cards/`, next to your `src/` folder. There's a wide and a tall painting for each card, so phones get their own.

If your game serves its files from somewhere else, point both at the same place:

```sh
artery-sdk sync --sdk ../artery/sdk --target src/artery --cards public/brand/cards
```

```js
await ArteryBootCards.play({ brandBasePath: '/brand' });
```

### Add your own card

Keep the standard pair and put your studio's card after it:

```js
await ArteryBootCards.play({
  cards: ['wynter', 'artery', {
    id: 'studio',
    name: 'My Studio',
    above: 'A game by',
    wide: './assets/studio-wide.webp',
    tall: './assets/studio-tall.webp',
    mark: './assets/studio-logo.webp',
    width: 960,
    height: 300,
    background: '#0b0a0c',
  }],
});
```

`width` and `height` are the logo's own size. The loading screen takes the same `cards` list.

### Skipping

A click, tap or key press skips them. Players with Wynter.ai Pro and the desktop app can turn them off for good:

```js
const { ok } = ArteryBootCards.setSkipBootPreference(true, saves);
```

`ok` is `false` for everyone else.

### While you're building

Add `?skipBoot=1` to the address to go straight in. `?bootcards=1` always plays them. To stop on one card for a screenshot, call `play({ force: true, hold: 'artery' })`.

## Frame health

Count the slow frames players notice and find out what caused them.

```js
import { ArteryFrameHealth } from './artery-perf.js';

const health = new ArteryFrameHealth({ gl });   // before anything else uses gl

function frame(now) {
  health.frame(now);
  // draw
  requestAnimationFrame(frame);
}

console.table(health.report());
```

An average hides the frames that hurt. Look at `p95` instead: 19 out of 20 frames were at least that fast.

| Number | What it is |
| --- | --- |
| `p50`, `p95`, `worst` | Frame times in milliseconds, over the last 600 frames |
| `stallCount`, `stalls` | Long freezes, with when, how long and the likely cause |
| `textureMB` | Texture memory, counted as it's uploaded |
| `shaders`, `shaderMs` | Shaders built, and how long the game waited for them |

A stall's cause is `shaders`, `textures` or `other`. If it's one of the first two, load that before the player starts.

Call `skip()` when the game pauses or the tab comes back, so the gap isn't counted as a slow frame. Call `reset()` once loading is done.

### Set limits

```js
const problems = health.over({ p95: 18, stalls: 2, textureMB: 256 });
```

You get a list in plain words, or an empty one when all is well. Test on the slowest phone you care about, since a fast computer passes nearly anything.

Return the report from your game's [playtest hook](https://artery.wynter.ai/docs/ship/playtest/) and every build is compared with the last one you accepted.

## Playtest every branch

Play a game from a script, compare it with the last good build and get failures in their shortest form.

```sh
just serve      # in one terminal
just playtest   # in another
```

It opens a fresh Chrome that you don't see for each branch of your game and plays it. You need Node 22 and Chrome. Games started with `--3d` or `--2d` come with their branches written in `test/playtest.json`. For any other game, write a file like this one and run the player yourself:

```sh
./dist/artery-playtest -scenario playtest.json -url http://localhost:4888/
```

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
| `visible`, `text` | Waits until an element or some words show |
| `goto /page` | Opens another page |
| `expect` | Fails the branch when it isn't true after 15 seconds |
| `shot name` | Takes a picture. Each branch needs at least two |
| `eval @stage.js` | In `setup` only. Runs a file next to the scenario, for helpers too long to read in JSON |

### When something fails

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

Chrome somewhere unusual? Put its path in `ARTERY_CHROME`. To play on a faster computer, set `ARTERY_CHECK` to a command that takes the address and steps and prints the same JSON line as `pipelines/playtest/browser.mjs`.

An error in the browser's console or a file that won't load fails the branch too.

It can't hear your game or feel its controls. Put it in someone's hands as well.

## Put your game online

Any static host works. It just needs the right security header.

An Artery game is a folder of files, so upload `site/`. There's no server to run unless you add [rooms](https://artery.wynter.ai/docs/gameplay/rooms/).

### The header you need

Browsers block WebAssembly under a strict security policy until you allow it with `'wasm-unsafe-eval'`. On Cloudflare Pages or Netlify, put this in a file named `_headers`:

```text
/*
  Content-Security-Policy: default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: blob:; media-src 'self' data: blob:; connect-src 'self' blob: data:; worker-src 'self' blob:

/assets/*
  Cache-Control: public, max-age=31536000, immutable
```

Using rooms? Add your relay's `wss://` address to `connect-src`.

Only keep the long cache if your file names change with their contents. The [art packer](https://artery.wynter.ai/docs/art/cut-and-pack/) names its files that way. If yours don't change, use a short cache, or players will keep getting the old version.

### Before you share the link

- Load it on a phone.
- Open the console and look for blocked files.
- Click once and check that sound starts.

## Update the SDK

Copy the newest modules into your game and catch any that were edited.

```sh
artery-sdk sync --sdk ../artery/sdk --target site/src
```

It also copies the [title card](https://artery.wynter.ai/docs/ship/boot-cards/) art to `assets/brand/cards/`, next to your `src/` folder. Use `--cards` to put it somewhere else.

New games have this as `just sync-sdk`. Then check your copy in every build:

```sh
artery-sdk check --sdk ../artery/sdk --target site/src
```

`check` compares each file's hash with `sdk-lock.json` and fails if one is old or was changed. It checks the card art too, and that [Artery's engine draws the game](https://artery.wynter.ai/docs/start/engines/).

### Only some modules

If your game isn't on the full SDK, name the files you use:

```sh
artery-sdk sync --sdk ../artery/sdk --target site/src --only artery-boot-cards.js,artery-loader.js
```

### Changing a module

Don't edit the copy in your game, because the next sync replaces it. Wrap it in your own file, or change it in `sdk/` so every game gets it.

You can pass `--target` more than once to update several games together.

### All your games at once

```sh
artery-sdk games
```

This reads `games.json`, beside Artery's `sdk/` folder, and prints one line for each game: which engine draws it, which SDK version its copies are from, and any that somebody changed. Each entry is a name and the folder its copies are in:

```json
[{ "name": "My Game", "sdk": "../my-game/site/src" }]
```

It fails when a game says it's on an engine and still draws for itself. Being behind is only a note, because an old version keeps working.

## Make a desktop app

Wrap your finished site as a Mac app and a Windows and Linux download.

```sh
artery-standalone pack --site site --name "My Game" --slug my-game --icon icon-512.png --version 1.0.0
```

You'll find a Mac app that runs on both Apple and Intel chips, plus a zip for Windows and Linux, in `dist/standalone`.

| Option | Default | What it does |
| --- | --- | --- |
| `--width`, `--height` | 1440 by 900 | Window size |
| `--bundle-id` | Made from the slug | The Mac app's identity. Set it once and never change it |
| `--sign` | `auto` | The signing identity to use |
| `--out` | `dist/standalone` | Where the files go |

Pick the slug carefully. The Mac app keeps its saves in `~/Library/Application Support/Artery/<slug>/`, so a new slug looks like lost progress.

### What's different in the app

- It works offline.
- Sound starts without a click.
- `Command W` can't close it by accident.

# Reference

Every command, every module and common questions.

## Every command

What each tool does and where to read more.

Run any tool with `--help` to see all its options.

### The engine

| Command | What it does |
| --- | --- |
| `artery status` | Lists the engine's parts |
| `artery verify` | Replays two known battles and checks the result |
| `artery lut <0-4> <out.cube>` | Exports a [color grade](https://artery.wynter.ai/docs/render/shaders/) |
| `artery sfx <0-5> <out.wav>` | Exports a [synthesized sound](https://artery.wynter.ai/docs/audio/synth-sounds/) |
| `artery new <slug> [title]` | Adds settings for a new game inside the Artery repo |
| `artery init <folder> [name] [--fps or --2d]` | [Starts a new game](https://artery.wynter.ai/docs/start/new-game/). Run it from the Artery repo |

### The SDK

| Command | What it does |
| --- | --- |
| `artery-sdk init` | [Starts a new game](https://artery.wynter.ai/docs/start/new-game/). `--3d` or `--2d` for one you can play right away |
| `artery-sdk sync` | [Copies in the newest modules and title card art](https://artery.wynter.ai/docs/ship/update-sdk/) |
| `artery-sdk check` | Fails if a copy is old or edited, or if the game [draws without Artery](https://artery.wynter.ai/docs/start/engines/) |
| `artery-sdk games` | Lists the games in `games.json`, with the engine and SDK version each one is on |

### Art

| Command | What it does |
| --- | --- |
| `artery-art init` | Starts the [art catalog](https://artery.wynter.ai/docs/art/art-to-game/) |
| `artery-art brief` | Prints a prompt and spends nothing |
| `artery-art concept` | Paints a screen |
| `artery-art layers` | [Splits it](https://artery.wynter.ai/docs/art/split-layers/) |
| `artery-art cut` | [Lifts out parts](https://artery.wynter.ai/docs/art/cut-and-pack/) |
| `artery-art pack` | Writes the files your game loads |
| `artery-art compare` | Puts the painting beside your game |
| `artery-art check` | [Fails the build](https://artery.wynter.ai/docs/art/check-art/) if something's missing |

### Packers

| Command | What it does |
| --- | --- |
| `artery-tex-prep` | [Textures](https://artery.wynter.ai/docs/art/textures/) and their maps |
| `artery-figure` | A [rigged character](https://artery.wynter.ai/docs/art/make-characters/) from a picture |
| `artery-sculpt-3d` | A rough [3D shape](https://artery.wynter.ai/docs/art/textures/) from a picture |
| `artery-rig-pack` | [Animation clips](https://artery.wynter.ai/docs/art/animation-packs/) |
| `artery-level-pack` | [Levels](https://artery.wynter.ai/docs/art/levels/) |
| `artery-sfx-pack` | [Sound effects](https://artery.wynter.ai/docs/art/audio-packs/) |
| `artery-vo-pack` | [Story voices](https://artery.wynter.ai/docs/art/audio-packs/) |
| `artery-music-pack` | [Music stems](https://artery.wynter.ai/docs/art/audio-packs/) |
| `artery-dialogue-pack` | [Dialogue and portraits](https://artery.wynter.ai/docs/audio/dialogue-scenes/) |
| `artery-ui-pack` | [Emblems, and the UI audit](https://artery.wynter.ai/docs/art/ui-pack/) |
| `artery-slot-bell-synth` | The slot machine's bell |
| `artery-standalone` | [Desktop apps](https://artery.wynter.ai/docs/ship/desktop-apps/) |

### Testing

| Command | What it does |
| --- | --- |
| `artery-playtest` | [Plays every branch](https://artery.wynter.ai/docs/ship/playtest/) of a game and shortens any failure |

### Working on Artery itself

| Command | What it does |
| --- | --- |
| `just build` | Builds everything |
| `just verify` | Runs every check |
| `just levels` | Compiles the reference levels again |
| `just playtest-studio` | [Plays Studio](https://artery.wynter.ai/docs/ship/playtest/) and compares it with the last accepted build |
| `just studio` | Serves Studio on port 4888 |
| `just site` | Rebuilds this site and these docs |

## SDK modules

Version 0.19.0, with every file and what it gives you.

Import just the file you need. `index.js` exports everything except the 3D engine and the files that draw with it, ready-made characters, the 16-bit shader and Howler, but it also loads everything.

| File | Main exports | Read more |
| --- | --- | --- |
| `artery-2d.js` | `ArteryStage2D`, `ArteryWalker2D`, `clipFrame`, `clampCamera` | [2D stage](https://artery.wynter.ai/docs/render/2d-stage/) |
| `artery-actions.js` | `defineActions`, `DEFAULT_ACTIONS`, `FIRST_PERSON_ACTIONS` | [Input](https://artery.wynter.ai/docs/gameplay/input/) |
| `artery-actors.js` | `biped`, `costume`, `sampleAction`, `throwOrigin` | [First person](https://artery.wynter.ai/docs/gameplay/first-person/) |
| `artery-anim.js` | `evalArteryCharacterDQs`, `ARTERY_SKIN_GLSL` | [Skinning](https://artery.wynter.ai/docs/characters/skinning/) |
| `artery-app.js` | `ArteryApp`, `clockOf` | [Everything round the game](https://artery.wynter.ai/docs/gameplay/game-shell/) |
| `artery-audio.js` | `ArteryAudioDirector` | [Sound effects](https://artery.wynter.ai/docs/audio/sound-effects/) |
| `artery-bars.js` | `ArteryBars`, `BAR_TONES` | [Names and health bars](https://artery.wynter.ai/docs/render/health-bars/) |
| `artery-battlecam.js` | `BattleCamera` | [The 3D engine](https://artery.wynter.ai/docs/render/3d-engine/) |
| `artery-boot-cards.js` | `ArteryBootCards`, `ARTERY_TITLE_CARDS` | [Title cards](https://artery.wynter.ai/docs/ship/boot-cards/) |
| `artery-bot.js` | `shooterBot`, `nearestFoe` | [First-person games](https://artery.wynter.ai/docs/gameplay/shooter-kit/) |
| `artery-bot2d.js` | `PlatformBot`, `platformBot` | [Side-scrollers](https://artery.wynter.ai/docs/gameplay/platformer-kit/) |
| `artery-build3d.js` | `Pile`, `box`, `wrap`, `merge`, `surfaces` | [First-person games](https://artery.wynter.ai/docs/gameplay/shooter-kit/) |
| `artery-burst.js` | `burstKit` | [Blow a character apart](https://artery.wynter.ai/docs/characters/bursts/) |
| `artery-clips.js` | `ArteryClipMixer`, `sampleGltfTrack` | [Clips](https://artery.wynter.ai/docs/characters/clips/) |
| `artery-clock.js` | `ArteryFixedClock` | [Fixed step](https://artery.wynter.ai/docs/core/fixed-step/) |
| `artery-controls.js` | `lookControls`, `moveControls` | [Everything round the game](https://artery.wynter.ai/docs/gameplay/game-shell/) |
| `artery-cull.js` | `ArteryFrustumCuller`, `ArteryInstancedCrowdRenderer` | [Crowds](https://artery.wynter.ai/docs/render/crowds/) |
| `artery-dialogue.js` | `ArteryDialogueDirector`, `ArteryVoiceFxChain` | [Dialogue](https://artery.wynter.ai/docs/audio/dialogue-scenes/) |
| `artery-ear.js` | `placeSound`, also in `artery-audio.js` | [Sounds with a direction](https://artery.wynter.ai/docs/audio/sound-effects/#sounds-with-a-direction) |
| `artery-engine2d.js` | `Engine2D`, `LOOK_2D` | [The 2D engine](https://artery.wynter.ai/docs/render/2d-engine/) |
| `artery-engine3d.js` | `Engine3D`, `LOOK_3D`, `T` | [The 3D engine](https://artery.wynter.ai/docs/render/3d-engine/) |
| `artery-figure.js` | `loadFigure`, `readFigure`, `Motion`, `along` | [Play a character](https://artery.wynter.ai/docs/characters/figures/) |
| `artery-foes2d.js` | `ArteryFoe2D`, `ArteryCrowd2D`, `FoeMood` | [2D enemies](https://artery.wynter.ai/docs/gameplay/2d-enemies/) |
| `artery-fps.js` | `locomotion`, `firearm`, `threats` | [First person](https://artery.wynter.ai/docs/gameplay/first-person/) |
| `artery-fx2d.js` | `ArteryFx2D`, `ArterySquash`, `FX_KINDS` | [2D effects](https://artery.wynter.ai/docs/render/2d-effects/) |
| `artery-fx3d.js` | `Effects3D` | [3D effects](https://artery.wynter.ai/docs/render/3d-effects/) |
| `artery-glb.js` | Opens `.glb` files, used by `artery-model.js` and `artery-figure.js` | [3D effects](https://artery.wynter.ai/docs/render/3d-effects/) |
| `artery-gore.js` | `Gore` | [First-person games](https://artery.wynter.ai/docs/gameplay/shooter-kit/) |
| `artery-hands.js` | `Hands`, `boxPistol` | [First-person games](https://artery.wynter.ai/docs/gameplay/shooter-kit/) |
| `artery-html-core.js` | `writeArteryPanelMvp`, `supportsHtmlInCanvas` | [HTML panels](https://artery.wynter.ai/docs/render/html-panels/) |
| `artery-html.js` | `ArteryHtmlPanel` | [HTML panels](https://artery.wynter.ai/docs/render/html-panels/) |
| `artery-impacts.js` | `impactMarks`, `IMPACT_LOOKS` | [Bullet marks](https://artery.wynter.ai/docs/render/shadows/#bullet-marks) |
| `artery-input.js` | `ArteryInput`, `ArteryTabGuard` | [Input](https://artery.wynter.ai/docs/gameplay/input/) |
| `artery-iso2d.js` | `ArteryIso2D`, `ArteryGuide2D` | [Maps seen at an angle](https://artery.wynter.ai/docs/render/angled-maps/) |
| `artery-juice.js` | `ArteryJuiceDirector` | [Game feel](https://artery.wynter.ai/docs/gameplay/juice/) |
| `artery-lettering.js` | `write`, `logo`, `plate`, `dress` | [Everything round the game](https://artery.wynter.ai/docs/gameplay/game-shell/) |
| `artery-light2d-shaders.js` | Shaders, used by `artery-light2d.js` | [2D light](https://artery.wynter.ai/docs/render/2d-light/) |
| `artery-light2d.js` | `ArteryLight2D`, `castFrom`, `skyAt`, `flickerAt` | [2D light](https://artery.wynter.ai/docs/render/2d-light/) |
| `artery-loader.js` | `ArteryBootLoader` | [Loading screen](https://artery.wynter.ai/docs/ship/loading-screen/) |
| `artery-loops.js` | `ArteryRpgLoop`, `ArteryFpsLoop`, `ArterySideScrollerLoop` | [Genre loops](https://artery.wynter.ai/docs/gameplay/genre-loops/) |
| `artery-menus.js` | `Menus`, with `artery-menus.css` | [Everything round the game](https://artery.wynter.ai/docs/gameplay/game-shell/) |
| `artery-mind.js` | `ArterySquad`, `ArteryMind`, `Mood`, `Tactic` | [Enemies that think](https://artery.wynter.ai/docs/gameplay/enemies/) |
| `artery-model.js` | `loadModel` | [3D effects](https://artery.wynter.ai/docs/render/3d-effects/) |
| `artery-move2d.js` | `ArteryHero2D`, `ArteryWalker4`, `ArteryCameraLead`, `byFeet` | [2D movement](https://artery.wynter.ai/docs/render/2d-movement/) |
| `artery-music.js` | `ArteryMusicDirector` | [Music](https://artery.wynter.ai/docs/audio/adaptive-music/) |
| `artery-net.js` | `ArteryNetRoom`, `renderQrSvg` | [Rooms](https://artery.wynter.ai/docs/gameplay/rooms/) |
| `artery-perf.js` | `ArteryFrameHealth` | [Frame health](https://artery.wynter.ai/docs/ship/frame-health/) |
| `artery-pixel.js` | `loadPixelArt`, `pixelTexture`, `pixelQuad`, `contactShadow` | [Pixel art](https://artery.wynter.ai/docs/art/textures/#pixel-art) |
| `artery-platform-view.js` | `PlatformView`, `PLATFORM_LOOK` | [Side-scrollers](https://artery.wynter.ai/docs/gameplay/platformer-kit/) |
| `artery-platformer.js` | `Platformer`, `PLATFORM` | [Side-scrollers](https://artery.wynter.ai/docs/gameplay/platformer-kit/) |
| `artery-replay.js` | `ArteryReplayRecorder` | [Replays](https://artery.wynter.ai/docs/gameplay/replays/) |
| `artery-rig3d.js` | `loadRig3D`, `createRig3D`, `buildRigGeometry`, `attachRigSkin` | [Skinning](https://artery.wynter.ai/docs/characters/skinning/) |
| `artery-routes.js` | Route search, used by `artery-space.js` | [Walls, sight and shots](https://artery.wynter.ai/docs/core/level-space/) |
| `artery-run.js` | `recorded` | [Everything round the game](https://artery.wynter.ai/docs/gameplay/game-shell/) |
| `artery-save.js` | `ArterySaveManager`, `SaveStatus` | [Saves](https://artery.wynter.ai/docs/gameplay/saves/) |
| `artery-shadows.js` | `shadowKit` | [Shadows](https://artery.wynter.ai/docs/render/shadows/) |
| `artery-shooter.js` | `Shooter`, `PLACE` | [First-person games](https://artery.wynter.ai/docs/gameplay/shooter-kit/) |
| `artery-shooter3d.js` | `ShooterView` | [First-person games](https://artery.wynter.ai/docs/gameplay/shooter-kit/) |
| `artery-sight.js` | `Sight`, `sideOf` | [First-person games](https://artery.wynter.ai/docs/gameplay/shooter-kit/) |
| `artery-snes-shader.js` | `computeArterySnesFboSize`, `GLSL_ARTERY_SNES_POST_SNIPPET` | [16-bit look](https://artery.wynter.ai/docs/render/16-bit-look/) |
| `artery-sound.js` | `GameSound` | [Everything round the game](https://artery.wynter.ai/docs/gameplay/game-shell/) |
| `artery-space.js` | `ArterySpace`, `ArteryPursuer`, `loopToFieldYaw` | [Walls, sight and shots](https://artery.wynter.ai/docs/core/level-space/) |
| `artery-systems.js` | `ArteryProgressionSystem`, `ArteryCharacterRegistry` | [Ranks and profiles](https://artery.wynter.ai/docs/gameplay/ranks-and-profiles/) |
| `artery-tiles2d.js` | `ArteryTiles2D`, `slide`, `overlaps`, `Tile` | [2D levels](https://artery.wynter.ai/docs/render/2d-levels/) |
| `artery-touch.js` | `onPress`, `mountTwinStick`, `mountActionDeck` | [Touch controls](https://artery.wynter.ai/docs/gameplay/touch-controls/) |
| `artery-viewmodel.js` | `pistolRig` | [First person](https://artery.wynter.ai/docs/gameplay/first-person/) |
| `artery-walker.js` | `Walker`, `Cast`, `loadFigures`, `ARMS` | [First-person games](https://artery.wynter.ai/docs/gameplay/shooter-kit/) |
| `glb-rig.js` | `loadRiggedGlb`, `parseGlbBuffer` | [Load a model](https://artery.wynter.ai/docs/characters/load-models/) |
| `howler.js` | Howler 2.2.4, used by the audio module | [Sound effects](https://artery.wynter.ai/docs/audio/sound-effects/) |
| `index.js` | Almost everything above in one import | |

## Common questions

Short answers, with a link to the long one.

### Do I need Blood to make a game?

No. The 2D stage, input, sound, saves and genre loops are plain JavaScript. Use Blood when you want replays, online play or a lot of units.

### Can I make a 2D game?

Yes. Start with `artery-sdk init --2d`, which gives you a small game with light and shadows, and read [the 2D stage](https://artery.wynter.ai/docs/render/2d-stage/).

### Why does artery.wasm have no imports?

All its math, random numbers and sound synthesis are written in Blood, so it never asks the browser for help. That's why the same file gives the same answer everywhere. [Load it](https://artery.wynter.ai/docs/core/load-wasm/).

### How can smoke and fire share a draw call?

They use the same blend, and the amount of alpha decides whether a particle glows or covers. [See how](https://artery.wynter.ai/docs/core/particles/).

### Do particles change a replay?

No. They have their own random numbers and never touch the rules.

### Which browsers work?

Any browser with WebGL 2 and WebAssembly. HTML panels in the scene need a newer feature, and [fall back to normal HTML](https://artery.wynter.ai/docs/render/html-panel-fallback/) without it.

### Why is there no sound at first?

Browsers wait for a click or key press. Call `audio.unlock()` in the first one. [More on sound](https://artery.wynter.ai/docs/audio/sound-effects/).

### Can an assistant read these docs?

Yes. Add `.md` to any article, like `/docs/render/2d-stage.md`, or get [all of them in one file](https://artery.wynter.ai/docs.md).
