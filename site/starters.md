# Start from a game that already works

Each one has a beginning, a middle and an end. Controls, saves, sound, enemies, menus and tests are connected, so you change the game and not the plumbing.

- [Play Ember Keep](https://artery.wynter.ai/play/first-person/)
- [Play Night Lamp](https://artery.wynter.ai/play/side-scroller/)

## Ember Keep, for first-person games

![Aiming down the sights at someone behind a pillar in the vault of Ember Keep](https://artery.wynter.ai/img/engine/ember-keep-2.webp)

Get past the guards, take the key and get out.

- Guards who hunt, hide, take turns and give up
- A flashlight and lanterns that cast shadows
- Mouse and keys, controller and touch
- Third person too, once you add a hero for the camera to follow

[Play it](https://artery.wynter.ai/play/first-person/). It's 9 MB.

## Night Lamp, for side-scrollers

![Night Lamp. A small hero beside a fire in a pixel art cellar, with torches, barred gates and water](https://artery.wynter.ai/img/engine/night-lamp.webp)

Light every fire, stay out of sight and reach the gate.

- Guards who notice, chase and warn you before they strike
- Lanterns, moonlight, shadows, water and weather
- Coyote time, early jumps, ladders and a dash
- Keys, controller and touch

[Play it](https://artery.wynter.ai/play/side-scroller/). It's 3 MB.

## What's connected on day one

### Screens
Title, pause and settings, with keys players can change.

### Saves
Checkpoints, and a plain warning when the browser isn't keeping them.

### Sound
Stand-in effects made in code, and music that gets tense when a guard spots you. Swap in your own when you're ready.

### Tests
A player that finishes the whole game by itself, so you know when a change broke it.

### One engine, and updates that reach you
Menus, saving, controls, sound, the basic rules and the drawing all belong to [Artery](https://artery.wynter.ai/docs/start/engines/), not to the starter. One command brings every later fix into your game, and your own files stay yours.

### A reading list
The README says what to change first and which file it's in.

## One command

```sh
./dist/artery-sdk init --3d --dir ../my-game --title "My Game"
./dist/artery-sdk init --2d --dir ../my-game --title "My Game"
```

`--3d` gives you Ember Keep and `--2d` gives you Night Lamp, with your own name on it. [The guide](https://artery.wynter.ai/docs/start/new-game/) lists what lands in the folder.
