---
title: Game starters for browser FPS and platformer games | Artery
name: Starters
h1: Start from a game that already works
summary: Two finished little games to build on, a first-person rescue and a lamplit platformer. Play both in your browser right now.
lead: Each one has a beginning, a middle and an end. Controls, saves, sound, enemies, menus and tests are connected, so you change the game and not the plumbing.
primary: Play Ember Keep | /play/first-person/
second: Play Night Lamp | /play/side-scroller/
picture: /img/engine/ember-keep.webp | Ember Keep, first person. A guard stands behind a desk at the end of a stone hall lit by one lantern | 1280x800
card: /img/engine/ember-keep-card.jpg
next: 3d-engine 2d-engine features
---
## Ember Keep, for first-person games

<!-- picture: /img/engine/ember-keep-2.webp | Aiming down the sights at someone behind a pillar in the vault of Ember Keep | 1280x800 -->

Get past the guards, take the key and get out.

- Guards who hunt, hide, take turns and give up
- A flashlight and lanterns that cast shadows
- Mouse and keys, controller and touch
- Third person too, once you add a hero for the camera to follow

[Play it](/play/first-person/). It's 9 MB.

## Night Lamp, for side-scrollers

<!-- picture: /img/engine/night-lamp.webp | Night Lamp. A small hero beside a fire in a pixel art cellar, with torches, barred gates and water | 1280x800 -->

Light every fire, stay out of sight and reach the gate.

- Guards who notice, chase and warn you before they strike
- Lanterns, moonlight, shadows, water and weather
- Coyote time, early jumps, ladders and a dash
- Keys, controller and touch

[Play it](/play/side-scroller/). It's 3 MB.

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
Menus, saving, controls, sound, the basic rules and the drawing all belong to [Artery](/docs/start/engines/), not to the starter. One command brings every later fix into your game, and your own files stay yours.

### A reading list
The README says what to change first and which file it's in.

## One command

```sh
./dist/artery-sdk init --3d --dir ../my-game --title "My Game"
./dist/artery-sdk init --2d --dir ../my-game --title "My Game"
```

`--3d` gives you Ember Keep and `--2d` gives you Night Lamp, with your own name on it. [The guide](/docs/start/new-game/) lists what lands in the folder.
