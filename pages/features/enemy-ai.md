---
title: Enemy AI that sees, hears and gives up | Artery
name: Enemies that think
h1: Enemies that see, hear and lose their nerve
summary: Game enemy AI for the browser. They notice, search, take cover, take turns and give up. Try to sneak past three of them on the page.
lead: Three guards, one door. The light in front of each one is what they can see. Get past them in the dark, or clap and watch who comes.
primary: Meet them in first person | /play/first-person/
second: Read the guide | /docs/gameplay/enemies/
demo: minds
controls: lit low noise order again
poster: enemy-ai
alt: A stone hall from above. Guards stand with a cone of light showing what each one can see, and the player waits at the way in
next: features/automated-playtests features/saves-and-replays 3d-engine
---
## What's going on in their heads

### They notice you slowly
Close, lit and straight ahead takes a third of a second. Crouching halves how fast they notice, and in the dark it takes three times as long.

### They hear you
A gunshot carries 60 meters and a run about 10. They come and look where the sound was.

### They look for you
Lose them and they check the places you could have gone. After about 12 seconds they give up and go back.

### They take turns
Only two attack at once, and the wait between attacks keeps changing. Someone behind you never starts on top of someone in front.

### They use the room
Some hold their ground, some rush, some run for cover, and some come round by a way you can't see.

### They get scared
Near misses, a friend falling and a gun pointed at them all wear them down. Order a frightened one to give up and they will.

## Three lines to a guard

```js
const squad = new ArterySquad(space, { seed: 7, turns: 2 });
const mind = squad.add(guard, { tactic: 'cover', nerve: 0.6 });

squad.step(1 / 60, player);
```

It moves the guard around your level. You read `mind.mood` and draw what you like: a lantern, a shout, a hand on a sword.

`tactic` and `nerve` are most of a personality. A brute with no fear and a lookout who folds at the first shot are the same code with two settings changed.

## The same fight, every time you need it

The guards never look at a clock or roll real dice. The same seed and the same button presses always play out the same way.

So a [replay](/features/saves-and-replays/) really is the match you played, and a [playtest](/features/automated-playtests/) can walk into the same ambush a hundred times. Give each new attempt a fresh seed, and players can't learn it by heart.

## Questions

### Does it use a language model?
No. It's ordinary game code that runs in the player's browser, with nothing sent anywhere.

### Does it work in 2D?
This one's for games with a floor plan, in 3D or seen from above. Side-scrollers have [their own simpler guards](/docs/gameplay/2d-enemies/), who notice, chase and warn before they strike.

### How do they find their way?
They read the same level your walls come from, so there's no second map to draw or keep up to date.
