---
title: Game saves and replays for browser games | Artery
name: Saves and replays
h1: Saves that tell the truth, replays that match
summary: Browser game saves that only say saved when they are, and replays that fit a whole match into a line of text and end the same way every time.
lead: A saved icon that lies costs somebody an evening. Artery tells your game once the browser has stored the save, and keeps the one before it in case the newest is damaged.
primary: Read about saves | /docs/gameplay/saves/
second: Read about replays | /docs/gameplay/replays/
next: features/automated-playtests features/enemy-ai starters
---
## Saves

```js
const saves = new ArterySaveManager({
  gameId: 'my-game',
  onSavePulse: showSavedIcon,
  onSaveError: ({ message }) => showNotSaved(message),
});

saves.state.stage = 2;
saves.markDirty('stage');
```

### A busy fight saves once
Changes wait a third of a second and go together. Leaving the page saves right away.

### A bad save isn't the end
If the newest one is damaged, the game starts from the one before it.

### Old saves still open
Say how each version turns into the next, and a player who comes back after a year keeps their progress.

### An old tab can't ruin it
A save made by a newer version of the game is left alone.

### Players can take it with them
Saves go out to a file and come back in, for a new computer or a second browser.

### No storage, no lie
Full disk, private window, blocked storage. The game knows which, so it can say so.

## Replays

```js
replay.startRecording(seed, 0, { map: 'yard' });
replay.recordCommand(tick, 'move', [x, z]);
const token = replay.stopRecording(tick, engine.checksum());
```

The token is text, so it fits in a link. Its size depends on how many buttons were pressed, not how long the match was.

Playing it back runs the real game again with the same presses. At the end it checks that everything finished in the same place.

## Why that's useful

### Bug reports
A player can send the match so far and keep playing. You watch the same mistake as often as you need.

### Beating a friend's run
Same level, same seed, same enemies. Only the player's different.

### Testing a change
Run yesterday's match through today's build. If it ends somewhere else, something changed.

It works because the rules run on [a fixed clock](/docs/core/fixed-step/), 60 steps a second, on every computer.

## Questions

### Where are saves kept?
In the player's browser. Clearing site data deletes them, so offer the export. In the Mac app they're a file on disk.

### Do old replays keep working?
Only on the build they came from. Each one carries its version, so the game can say it's too old and not play it back wrong.
