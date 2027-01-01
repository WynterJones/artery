# __TITLE__

Made with [Artery](https://artery.wynter.ai/docs/).

- **Draw with Artery's engine, and never write another one.** `artery.json` says which: `site/src/artery-engine3d.js` for 3D or `site/src/artery-engine2d.js` for 2D. Don't start WebGL, make a `WebGLRenderer` or add another game library like Pixi or Phaser. `just verify` fails if you do.
- **If the engine can't do something, add it to the engine** in Artery's `sdk/` folder, then run `just sync-sdk`. Every other game gets it too.
- **Don't edit `site/src/`.** The next sync replaces it. Your game goes in `site/game/`.
- **Look for a part before you write one.** Input, saves, sound, enemies, shadows, characters and levels are already in `site/src/`. [Here's the list](https://artery.wynter.ai/docs/reference/sdk-modules/).
- **If `artery.json` says `"none"`, pick one first:** change it to `"3d"` or `"2d"`, then run `just sync-sdk`.
