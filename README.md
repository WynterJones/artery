<p align="center">
  <a href="https://artery.wynter.ai"><img src=".github/readme/banner.webp" width="100%" alt="Artery. Make 2D and 3D games that run in a browser. A knight, a pixel art hero, a detective on a map and a hooded butcher, from four games made with it."></a>
</p>

<p align="center">
  <a href="#start-a-game"><b>Start a game</b></a> &nbsp;·&nbsp;
  <a href="https://artery.wynter.ai/docs/"><b>Docs</b></a> &nbsp;·&nbsp;
  <a href="https://artery.wynter.ai/3d-engine/"><b>3D demo</b></a> &nbsp;·&nbsp;
  <a href="https://artery.wynter.ai/2d-engine/"><b>2D demo</b></a> &nbsp;·&nbsp;
  <a href="https://artery.wynter.ai"><b>Site</b></a>
</p>

Artery is a game engine for the browser. One command gives you a game you can already play, with menus, saves, sound, enemies, touch buttons and tests that finish it on their own. Then you change it into yours.

These four run on it. Click one to play.

<table>
  <tr>
    <td width="50%"><a href="https://artery.wynter.ai/play/first-person/"><img src=".github/readme/ember-keep.webp" width="100%" alt="Shooting at a knight in a torchlit keep"></a><br><b>Ember Keep</b>, the first-person starter</td>
    <td width="50%"><a href="https://artery.wynter.ai/play/side-scroller/"><img src=".github/readme/night-lamp.webp" width="100%" alt="A pixel art hero running through rain and lighting fires"></a><br><b>Night Lamp</b>, the side-scrolling starter</td>
  </tr>
  <tr>
    <td width="50%"><a href="https://deadreckoning.wynter.ai"><img src=".github/readme/dead-reckoning.webp" width="100%" alt="A turn-based fight on a floating map under red lightning"></a><br><b>Dead Reckoning</b>, turn-based horror on a map</td>
    <td width="50%"><a href="https://blackward.wynter.ai"><img src=".github/readme/blackward.webp" width="100%" alt="A hooded butcher walking toward the player in a candlelit cellar"></a><br><b>Blackward</b>, a detective shooter</td>
  </tr>
</table>

## Start a game

```sh
git clone --depth 1 https://github.com/WynterJones/artery
cd artery
./dist/artery-sdk init --3d --dir ../my-game --title "My Game"
cd ../my-game
just serve
```

Open http://localhost:4900 and play it. Use `--2d` for the side-scroller.

You'll need [just](https://just.systems), Python 3 and Node 22. The tools in `dist/` are built for Macs with Apple silicon. On anything else, install Go and run `just pipelines` first. [Setup has the rest](https://artery.wynter.ai/docs/start/setup/).

## How it fits together

<p align="center"><img src=".github/readme/how-it-fits.webp" width="100%" alt="Four games sit on top of the game shell. Under that are Engine3D and Engine2D, and under both is the Blood core. One sync updates all the games."></p>

| Part | What it does |
| --- | --- |
| **Your game** | The rules, art and story. It's plain JavaScript with no build step. |
| **Game shell** | Menus, settings, saves, controls, touch buttons, sound, music, enemies, replays and test players. |
| **Two engines** | `Engine3D` and `Engine2D` do all the drawing, so no game brings its own renderer. |
| **The Blood core** | Exact maths, levels, line of sight, meshes, particles and sound effects. It's written in [Blood](https://github.com/anomalyco/blood) and ships as one 109 KB WebAssembly file. |

A better shadow or a fixed bug goes into Artery once. Each game picks it up with `just sync-sdk`, and `artery-sdk check` stops a game from drifting off with a renderer of its own.

## Two engines

<p align="center"><img src=".github/readme/engines.webp" width="100%" alt="Engine3D does first person, third person and fixed cameras, with lamps, shadows, bullet marks and animated characters. Engine2D does side-scrollers, maps and painted scenes, with lamps, shadows, weather, water and tile levels."></p>

Both have a live demo you can poke at: [3D](https://artery.wynter.ai/3d-engine/) and [2D](https://artery.wynter.ai/2d-engine/). A small 3D game looks like this:

```js
import { Engine3D } from './src/artery-engine3d.js';

const engine = new Engine3D(canvas, {
  lamps: [{ x: 2, y: 2.4, z: -5 }],
  fog: 0.06,
});
engine.space = space;                  // your level, so the camera stays out of walls
engine.add(level);
engine.add(guard, { moving: true });

function frame(dt, alpha) {
  engine.step(dt);
  engine.eyes(player, alpha);          // or chase() and watch()
  engine.draw();
}
```

[Pick an engine](https://artery.wynter.ai/docs/start/engines/) · [3D guide](https://artery.wynter.ai/docs/render/3d-engine/) · [2D guide](https://artery.wynter.ai/docs/render/2d-engine/)

## Light, enemies and maps

<p align="center"><img src=".github/readme/light-enemies-maps.webp" width="100%" alt="A knight casting a shadow under a lantern, guards with cones of light showing what they see, and a battle map seen at an angle"></p>

- **[Light and shadow](https://artery.wynter.ai/features/light-and-shadow/):** lamps, torches and beams cast shadows from walls and characters, in 3D and in 2D.
- **[Enemies](https://artery.wynter.ai/features/enemy-ai/):** they see, hear, search, take turns attacking, run for cover and lose their nerve.
- **[Angled maps](https://artery.wynter.ai/docs/render/angled-maps/):** tilted floors with lamps, standing walls and health bars.

## One picture to a 3D character

<p align="center"><img src=".github/readme/picture-to-character.webp" width="100%" alt="A painting of a castle guard, the same guard as a 3D character in a stone hall, and the guard blown to bits"></p>

```sh
./dist/artery-figure setup   # once, to download Bloodlathe
./dist/artery-figure make -name guard -picture guard.png -out ../my-game/site/models/guard.glb
```

You pick the moves, and `-build fat`, `thin` or `stocky` sets the body. It runs [Bloodlathe](https://github.com/Sstobo/bloodlathe) on your Mac and draws with your own ChatGPT plan, so your picture goes to OpenAI. A marine, a guard and a knight come ready-made.

[Make a character](https://artery.wynter.ai/docs/art/make-characters/) · [Blow one apart](https://artery.wynter.ai/docs/characters/bursts/)

## One painting to a game screen

<p align="center"><img src=".github/readme/painting-to-game.webp" width="100%" alt="Blackward's title screen as a painting, split into layers, and running in the game"></p>

Paint the whole screen, split it into layers, cut out the parts and pack them for the game. `artery-art compare` puts the painting beside the running game, so you can see what drifted. [Here's the full loop](https://artery.wynter.ai/docs/art/art-to-game/).

## Tests that play your game

<p align="center"><img src="site/img/engine/playtest.webp" width="100%" alt="Nine moments from one test of Ember Keep, from the title screen to the ending"></p>

`just playtest` opens Chrome, plays every branch of your game at desktop and phone size, and fails if anything breaks. The rules run in fixed steps, so the same input always gives the same game. A bug you record once will replay exactly.

[Playtests](https://artery.wynter.ai/docs/ship/playtest/) · [Replays](https://artery.wynter.ai/docs/gameplay/replays/)

## What's in here

| Folder | What it holds |
| --- | --- |
| `sdk/` | The JavaScript a game uses, including both engines |
| `starters/` | The two games that `init` copies |
| `core/`, `wasm/`, `cli/` | The Blood core, its WebAssembly build and the `artery` command |
| `pipelines/` | The Go tools for art, characters, levels, sound and playtests |
| `studio/` | [Artery Studio](https://artery.wynter.ai/studio/), for trying looks, effects and older demos |
| `docs/`, `pages/`, `site/` | The docs, and the website they're built into |

Working on Artery itself? `just build` makes everything and `just verify` checks it. Both need Blood 0.0.23.

## What it can't do yet

- **Physics:** characters, bullets and broken pieces collide with the level, but there are no stacking crates or ropes.
- **3D characters in 2D games:** they only work in `Engine3D`.
- **Real devices:** it's been tested at phone sizes in a browser, not on a phone or with a real controller.
- **A visual editor:** levels are text and data files.

It's young and it changes fast. [The gap list](_PLANS/ENGINE_GAPS.md) says what's next.

## Credits

Artery is made by [Wynter Jones](https://wynter.ai). It ships with [Three.js](https://threejs.org) and [Howler](https://howlerjs.com), both under the MIT licence. [Bloodlathe](https://github.com/Sstobo/bloodlathe) makes the 3D characters, with moves from [Quaternius](https://quaternius.com). Much of the art and sound in the games was made with AI tools.

There's no licence on Artery yet. You're welcome to read it, fork it on GitHub and try it. Please ask before you release something made with it.
