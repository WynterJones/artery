# Sound effects

One packed file for every effect, placed left, right, near and far.

```js
import { ArteryAudioDirector } from './artery-audio.js';

const audio = new ArteryAudioDirector();
audio.init('./assets/audio');

button.addEventListener('click', () => audio.unlock());
```

Browsers keep sound off until the player clicks or presses something. Call `unlock()` in that first click.

## Play a sound

```js
audio.playUi('deploy_comms', { volume: 0.5 });
audio.playSpatial('rifle', unit.x, camera.x, 13, { category: 'rifle' });
```

`playSpatial` takes the sound's position, the camera's position and half the width you can see. Sounds off screen get quieter and move to one side.

Names like `rifle` and `tank_cannon` are pools. Each shot plays a different recording, so a burst doesn't sound like a machine.

| Method | What it does |
| --- | --- |
| `setMuted(on)` | Mutes everything |
| `setAmbienceEnabled(on)` | Turns the background loop on or off |
| `duckAmbience()` | Lowers the background for a moment |
| `playVoiceScene(id)`, `stopVoiceScene()` | Plays a packed story recording |

Make your own file with the [audio packers](https://artery.wynter.ai/docs/art/audio-packs/).
