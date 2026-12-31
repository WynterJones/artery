# Record and share a replay

Save the commands instead of the video, and fit a match in a link.

```js
import { ArteryReplayRecorder } from './artery-replay.js';

const replay = new ArteryReplayRecorder({ gameId: 'my-game', map: 'yard', build: '1.4.0' });

replay.startRecording(seed, sliceId);
replay.recordCommand(tick, 'move', [x, z]);
const token = replay.stopRecording(tick, engine.checksum());
```

The token is text you can put in a link. Its size depends on how many commands were given, not how long the match ran.

Record what you give the simulation, on the tick you give it. The [fixed clock](https://artery.wynter.ai/docs/core/fixed-step/) hands you both. Anything that changes the game and isn't recorded will make the replay drift.

## Play it back

```js
if (replay.importToken(token) && replay.matches()) {
  replay.startPlayback((seed, sliceId) => engine.reset(sliceId, seed));
}

// before every step
replay.stepPlayback(tick, runCommand, () => engine.checksum());
```

`matches()` is `false` when the replay came from another map or build. Old replays belong to old rules.

When it ends, `replay.checksumOk` says whether it finished the way it did the first time.

## Long recordings

There's no short limit. A long token is made of parts, and each part has its own check. Use `exportParts(size)` if you need to send them separately, and `importToken` takes them back in any order.

A missing or damaged part is refused, and `replay.lastError` says why. So is a recording where the game restarted halfway. You won't get half a match that looks whole.

## Catch a bug with one

Record every playtest. When something goes wrong, keep the token with the report and you can watch the same mistake as often as you need.

```js
const soFar = replay.snapshot(tick, engine.checksum());
```

`snapshot` gives you the token without stopping, so a player can send a report and keep playing.
