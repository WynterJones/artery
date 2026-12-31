# Load artery.wasm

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

The current engine build is 106 KB. The homepage preview runs a smaller 93 KB reference build of the same core.

## Two things that catch people out

- **The world handle is a BigInt.** Pass it back as it is and don't turn it into a number.
- **Your security policy has to allow WebAssembly.** See [hosting](https://artery.wynter.ai/docs/ship/hosting/).

## Use the ready-made wrapper

`studio/src/blood-bridge.js` wraps all of this in `ArteryBloodEngine`, with the buffers already set up. Copy it into your game if you're using the built-in battles.

```js
const engine = await ArteryBloodEngine.load('./assets/artery.wasm');
engine.step();
```
