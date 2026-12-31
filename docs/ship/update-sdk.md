---
title: Update the SDK
summary: Copy the newest modules into your game and catch any that were edited.
---
```sh
artery-sdk sync --sdk ../artery/sdk --target site/src
```

New games have this as `just sync-sdk`. Then check your copy in every build:

```sh
artery-sdk check --sdk ../artery/sdk --target site/src
```

`check` compares each file's hash with `sdk-lock.json` and fails if one is old or was changed.

## Changing a module

Don't edit the copy in your game, because the next sync replaces it. Wrap it in your own file, or change it in `sdk/` so every game gets it.

You can pass `--target` more than once to update several games together.
