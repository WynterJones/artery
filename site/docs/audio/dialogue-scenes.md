# Dialogue scenes and barks

Two portraits, typed lines, choices and quick radio calls.

A scene stops the game and shows two speakers. A bark is one line over the action.

```js
import { ArteryDialogueDirector } from './artery-dialogue.js';
import * as pack from './dialogue-data.js';

const dialogue = new ArteryDialogueDirector({
  mountEl: document.getElementById('dialogue'),
  pack: pack.DIALOGUE_PACK,
  onPauseSim: (paused) => { simPaused = paused; },
  onEffect: (code) => runEffect(code),
  onCameraFocus: (pose) => camera.moveTo(pose),
  onVoiceDuck: (on) => music.setDucked(on),
});

dialogue.playScene('overpass_brief', { onComplete: startBattle });
dialogue.triggerBark('low_health');
```

Call `dialogue.update(dt)` every frame, or no text appears.

## Write a scene

Scenes live in a JSON file that you pack into `dialogue-data.js`.

```json
{
  "id": "overpass_brief", "title": "OVERPASS", "onceOnly": true, "entry": "a",
  "nodes": [
    { "id": "a", "speaker": "vance", "listener": "malakor",
      "text": "Pick your support, Sergeant.",
      "choices": [
        { "label": "Airstrike", "effectCode": 1, "setFlag": "picked_air", "next": "end" },
        { "label": "Napalm", "effectCode": 2, "next": "end" }
      ] }
  ]
}
```

```sh
artery-dialogue-pack --manifest dialogue.json --ui-out site/assets/ui --js-out site/src/dialogue-data.js
```

The packer stops if a speaker is missing, a line leads nowhere, a scene can't end or a line is over 168 characters. Add `--audit-only` to check without packing.

## Barks

A bark won't play during a scene or while the last one is cooling down. That's on purpose, so you can call `triggerBark` freely.

## Remember what was seen

Save `dialogue.exportState()` and load it with `hydrateState()`, or one-time scenes play again next visit.

[Watch a full scene](https://artery.wynter.ai/studio/?tab=dialogue&dialogue=studio_overpass_codec).
