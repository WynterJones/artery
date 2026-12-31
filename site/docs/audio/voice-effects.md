# Radio and monster voices

Record clean voices once and change how they sound live.

Each speaker has a `dspProfile` in the dialogue file. Keep the recordings dry and let the browser do the rest.

| Profile | Sounds like |
| --- | --- |
| `field_radio` | A military radio, with static and a click at each end |
| `tank_intercom` | A throat microphone inside a steel turret |
| `abyssal_demon` | A deep growl in a cave |
| `occult_echo` | A doubled whisper with an echo |
| `clean_studio` | No effect |

## Add the recordings

```sh
ELEVENLABS_API_KEY=... artery-dialogue-pack --manifest dialogue.json \
  --vo-cache voices --vo-out site/assets/audio --js-out site/src/dialogue-data.js
```

It also takes `OPENAI_API_KEY`. Finished lines are kept in `voices`, so only new or changed ones cost anything. Lines without a recording use [voice blips](https://artery.wynter.ai/docs/audio/synth-sounds/).

## Try another effect

```js
dialogue.setVoiceFxOverride('tank_intercom'); // 'auto' goes back
dialogue.setVoiceFxTunables({ intensity: 0.8, reverb: 0.4 });
```
