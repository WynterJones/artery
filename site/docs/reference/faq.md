# Common questions

Short answers, with a link to the long one.

## Do I need Blood to make a game?

No. The 2D stage, input, sound, saves and genre loops are plain JavaScript. Use Blood when you want replays, online play or a lot of units.

## Can I make a 2D game?

Yes. Start with `artery-sdk init --2d`, which gives you a small game with light and shadows, and read [the 2D stage](https://artery.wynter.ai/docs/render/2d-stage/).

## Why does artery.wasm have no imports?

All its math, random numbers and sound synthesis are written in Blood, so it never asks the browser for help. That's why the same file gives the same answer everywhere. [Load it](https://artery.wynter.ai/docs/core/load-wasm/).

## How can smoke and fire share a draw call?

They use the same blend, and the amount of alpha decides whether a particle glows or covers. [See how](https://artery.wynter.ai/docs/core/particles/).

## Do particles change a replay?

No. They have their own random numbers and never touch the rules.

## Which browsers work?

Any browser with WebGL 2 and WebAssembly. HTML panels in the scene need a newer feature, and [fall back to normal HTML](https://artery.wynter.ai/docs/render/html-panel-fallback/) without it.

## Why is there no sound at first?

Browsers wait for a click or key press. Call `audio.unlock()` in the first one. [More on sound](https://artery.wynter.ai/docs/audio/sound-effects/).

## Can an assistant read these docs?

Yes. Add `.md` to any article, like `/docs/render/2d-stage.md`, or get [all of them in one file](https://artery.wynter.ai/docs.md).
