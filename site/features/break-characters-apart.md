# Blow a 3D character to pieces

The pieces fly from the pose they were in, bounce off your walls and stay where they land. Press Blow apart, then try it in slow motion.

- [See it in Ember Keep](https://artery.wynter.ai/play/first-person/)
- [Read the guide](https://artery.wynter.ai/docs/characters/bursts/)

## One call

```js
const bursts = burstKit(T, engine.scene, { space });
await bursts.add(guards, './models/guard-pieces.glb');

if (!bursts.blow(guard, { from: grenade })) guard.play('Death01');
```

Everything flies away from where the blast was. If the pieces haven't arrived yet, `blow` says so and your game plays the fall instead.

## It's your call, and your player's

### Leave it out
Nothing else in Artery uses it. A game without it doesn't download any of it.

### Blood, sparks or neither
Pick the color, or turn blood off and the cuts are plain and dark. Machines throw sparks.

### A setting for players
Ember Keep has a "Blood and guts" switch. Turn it off and guards fall down instead.

## What it costs

The pieces are about 1.2 MB for each kind of character, and load on their own. Once they've landed they don't move or calculate anything. Ember Keep stays at 60 frames a second with it on, on a Mac mini.

Three bodies stay on the floor at once. The oldest makes room for the next.

## Questions

### Can my own character do this?
Yes, if it was [made from a picture with Artery](https://artery.wynter.ai/features/picture-to-3d-character/). Add `-pieces` and the cut file is written beside the model.

### Is this from Bloodlathe?
[Bloodlathe](https://github.com/Sstobo/bloodlathe) cuts the body into pieces. How they fly, bounce, bleed and come to rest in your game is Artery's.
