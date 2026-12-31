# Play together with a room code

Four letters or a QR code put two players in the same battle.

Each player runs the whole game and sends only their commands. That works because [the core gives everyone the same result](https://artery.wynter.ai/docs/core/fixed-step/).

```js
import { ArteryNetRoom, renderQrSvg } from './artery-net.js';

const room = new ArteryNetRoom({
  namespace: 'my-game',
  relayUrl: 'wss://your-relay.example/room',
  onCommand: (cmd, args, tick) => queue(tick, cmd, args),
  onStatusChange: ({ roomCode, peerCount }) => showRoom(roomCode, peerCount),
  onChecksumResult: (ok) => { if (!ok) warnOutOfSync(); },
});

room.join();
qr.innerHTML = renderQrSvg(room.getShareUrl(), 180);
room.broadcastCommand(tick, 'move', [x, z]);
```

## Set up the relay

Without `relayUrl`, rooms only connect tabs in the same browser. That's enough for testing.

To connect two devices, deploy the small Cloudflare Worker in `relay/`. It holds up to four players a room and sleeps when nobody's playing.

```sh
cd relay && npx wrangler deploy
```

## Catch a mismatch

Send your checksum once a second or so, on the same ticks for everyone:

```js
if (tick % 60 === 0) room.reportChecksum(tick, engine.checksum());
```

`desyncCount` should stay at zero. If it climbs, someone ran a command on a different tick, so check that commands are queued and not run on arrival.

A QR code holds a link of up to 134 characters.
