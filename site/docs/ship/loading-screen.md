# The loading screen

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
