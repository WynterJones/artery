# Music that follows the fight

Three loops that stay in time while the battle fades between them.

```js
import { ArteryMusicDirector } from './artery-music.js';

const music = new ArteryMusicDirector({ basePath: './assets/audio', saveManager });
await music.start(); // after a click

music.setTension(enemiesNear / 8); // 0 calm, 1 all out
```

The `explore`, `combat` and `climax` loops start together and never stop. Tension only changes how loud each one is, so they can't drift apart.

| Method | What it does |
| --- | --- |
| `setTension(0..1)` | Blends the loops. Call it as often as you like |
| `setMode('climax')` | Holds one mood. `auto` goes back to tension |
| `setDucked(true)` | Muffles the music under speech or a pause menu |
| `setVolume(0..1)`, `toggle()` | Saved for next time if you passed a save manager |

[Hear the stems](https://artery.wynter.ai/studio/?tab=audio).

## Use your own music

Export three loops with exactly the same length and tempo. Name them `music-explore`, `music-combat` and `music-climax`, each as `.webm` and `.mp3`. The MP3 is for browsers that can't play the other one.
