---
title: Record and share a replay
summary: Save the commands instead of the video, and fit a match in a link.
---
```js
import { ArteryReplayRecorder } from './artery-net.js';

const replay = new ArteryReplayRecorder({ gameId: 'my-game' });

replay.startRecording(seed, sliceId);
replay.recordCommand(tick, 'move', [x, z]);
const token = replay.stopRecording(tick, engine.checksum());
```

The token is text you can put in a link. Its size depends on how many commands were given, not how long the match ran.

## Play it back

```js
if (replay.importToken(token)) {
  replay.startPlayback((seed, sliceId) => engine.reset(sliceId, seed));
}

// every step
replay.stepPlayback(tick, runCommand, () => engine.checksum());
```

When it ends, `replay.checksumOk` says whether it finished the way it did the first time. A `false` after you change the rules is expected. Old replays belong to old rules.
