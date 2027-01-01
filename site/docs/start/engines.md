# Pick an engine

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

## Why a game never brings its own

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

## If the engine can't do what you need

Add it to the engine in `sdk/`, so the next game gets it too. Most looks don't need that:

- **A different look:** every option is listed at the top of the engine's file.
- **Something of your own in the picture:** the 3D engine gives you `scene`, and the 2D engine gives you `stage`.
- **An effect over the whole 3D picture:** set `engine.lens`.

## Starting empty

A game made without `--3d` or `--2d` says `"none"`, and the check fails as soon as it draws anything. Change it to `"3d"` or `"2d"` and sync, and the engine arrives in `site/src/`.

## Games from before 0.15.0

A game with no `artery.json` still syncs and still passes. The check prints a note that nobody looked at what draws it. Add the file once you've moved the game onto an engine.
