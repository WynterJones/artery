# Save the game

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

## When a save doesn't work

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

## Change what you save

```js
new ArterySaveManager({
  gameId: 'my-game',
  schemaVersion: 2,
  migrations: { 1: (old) => ({ ...old, inventory: { items: old.items || [] } }) },
});
```

`migrations[1]` takes a version 1 save and returns version 2. Keep one real save from every version you ship and test that it still opens.

## Worth knowing

- Use your own `gameId`. Two games on one domain with the same id share a save.
- Saves live in the browser. Clearing site data deletes them, so offer the export.
- The desktop app keeps its saves in a [file on disk](https://artery.wynter.ai/docs/ship/desktop-apps/).
- Pass the save manager to [input](https://artery.wynter.ai/docs/gameplay/input/) and [music](https://artery.wynter.ai/docs/audio/adaptive-music/), and they'll remember their settings too.
