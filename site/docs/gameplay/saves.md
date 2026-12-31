# Save the game

Auto-save to the browser, with a check that catches damaged saves.

```js
import { ArterySaveManager } from './artery-systems.js';

const saves = new ArterySaveManager({ gameId: 'my-game', onSavePulse: showSavedIcon });

saves.state.campaign.activeStage = 2;
saves.markDirty('stage');
```

Change `state`, then call `markDirty()`. Writes wait 320 ms so a busy fight saves once, not fifty times. Leaving the page saves right away.

| Method | What it does |
| --- | --- |
| `markDirty(reason)` | Saves soon |
| `flush(reason)` | Saves now |
| `getSettings()`, `updateSettings(patch)` | Reads and changes player settings |
| `exportJson()`, `importJson(text)` | Moves a save between devices |
| `resetAll()` | Starts over. Ask first |

## Worth knowing

- Use your own `gameId`. Two games on one domain with the same id share a save.
- Saves live in the browser. Clearing site data deletes them, so offer the export.
- The desktop app keeps its saves in a [file on disk](https://artery.wynter.ai/docs/ship/desktop-apps/).
- Pass the save manager to [input](https://artery.wynter.ai/docs/gameplay/input/) and [music](https://artery.wynter.ai/docs/audio/adaptive-music/), and they'll remember their settings too.
