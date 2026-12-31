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

## Sounds with a direction

```js
audio.setListener(player.x, player.z, player.yaw);   // every frame
audio.playAt('footstep', { x: enemy.x, z: enemy.z }, { source: enemy.id, occluded: !canSee });
```

`playAt` places a sound around the player's head, for first and third person. Pass `occluded` when a wall is in the way and it's muffled. Yaw zero faces `-Z`.

Have a mixer of your own? `placeSound(ear, source)` in `artery-ear.js` returns just the `pan`, `gain`, `angle` and `distance`, with no audio library.

## Warn the player

```js
audio.onThreat = ({ id, angle, distance, seconds }) => showWarning(id, angle, seconds);
audio.warnThreat({ id: enemy.id, x: enemy.x, z: enemy.z, cue: 'knife_draw', seconds: 0.5 });
```

One call plays the cue and tells your HUD where it came from, so a warning you can hear is always one you can see. `angle` is zero straight ahead and grows to the right. Warnings stay loud while everything else is ducked.

## Make room for a voice

```js
audio.duck('radio', { ambience: 0.3, effects: 0.5 });
audio.duck('radio', null);   // when they stop talking
```

If two things ask at once, the quieter one wins.

| Method | What it does |
| --- | --- |
| `setMuted(on)` | Mutes everything |
| `setAmbienceEnabled(on)` | Turns the background loop on or off |
| `duckAmbience()` | Lowers the background for a moment |
| `playVoiceScene(id)`, `stopVoiceScene()` | Plays a packed story recording |

Make your own file with the [audio packers](https://artery.wynter.ai/docs/art/audio-packs/).
