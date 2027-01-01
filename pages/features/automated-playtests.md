---
title: Automated playtests for browser games | Artery
name: Tests that play your game
h1: A tester that plays every branch of your game
summary: Write down what a player does. Artery plays every branch in a real browser, takes pictures and finds the shortest way to break it.
lead: It opens your game in a real browser, presses the keys and takes every choice. When something breaks you get the step, the pictures and the shortest way to make it happen again.
primary: Read the guide | /docs/ship/playtest/
second: See the starters | /starters/
picture: /img/engine/playtest.webp | Nine moments from automatic runs through Ember Keep, from the title to the way out | 1280x800 | Nine moments from automatic runs through Ember Keep.
card: /img/engine/playtest-card.jpg
next: features/saves-and-replays features/enemy-ai starters
---
## Write it the way you'd say it

```json
{
  "goal": "Can you read where the tank is going?",
  "sequence": ["shot start", "hold KeyW 1200", "expect game.x > 4", "shot fork"],
  "choices": {
    "take the bridge": ["hold KeyD 900", "expect game.onBridge"],
    "take the tunnel": ["hold KeyA 900", "expect game.inTunnel"]
  }
}
```

Hold a key, click, wait, check something, take a picture. Every choice gets its own fresh browser, so one branch can't spoil the next. A branch needs at least two pictures, so there's always a before and an after.

## What you find out

### The shortest way to break it
A failing run gets cut down to the fewest steps that still fail. That's usually the whole bug report.

### What got slower
Frame times, deaths and anything else you count are compared with the last build you accepted. A worse number stops the run.

### What it looked like
Pictures from every branch, including the last ones before it broke. Two identical pictures count as a failure, because nothing happened.

## It can't tell you if it's fun

It can't hear your sound or feel your controls, and it's never confused the way a new player is. Put the game in someone's hands too.

The player runs from Artery's own folder and opens your game by its address. Both [starters](/starters/) come with a player that finishes the whole game, so you've got something to build on from the first day.
