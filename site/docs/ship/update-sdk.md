# Update the SDK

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

## Only some modules

If your game isn't on the full SDK, name the files you use:

```sh
artery-sdk sync --sdk ../artery/sdk --target site/src --only artery-boot-cards.js,artery-loader.js
```

## Changing a module

Don't edit the copy in your game, because the next sync replaces it. Wrap it in your own file, or change it in `sdk/` so every game gets it.

You can pass `--target` more than once to update several games together.
