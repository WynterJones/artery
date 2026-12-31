# Better enemies, better light

Status: Done. Released as SDK 0.11.0 on 2026-12-31. Gaps 7 to 10 are open. Main test game: Blackward (Bell Street).

## What's holding Artery's games back

Ranked by how much a player notices it. Found by reading Bell Street, Studio's shooter and the SDK side by side.

| # | Gap | What a player sees today | This round |
|---|-----|--------------------------|------------|
| 1 | Enemies don't think | They stand, wind up and attack on a timer. Nobody hears, hides, waits a turn or loses their nerve | `artery-mind.js` |
| 2 | Nothing blocks light | A flashlight beam passes through people and furniture. Actors float on round blobs | `artery-shadows.js` |
| 3 | A level can't go below ground | Bell Street's cellar and stairs don't fit the format, so the game keeps its own copy of space | Level format |
| 4 | Shots don't touch the world | A miss makes a noise and leaves no mark | `artery-impacts.js` |
| 5 | Bodies have seven poses | No crouch, no wavering, no way to show what an enemy is thinking | `artery-actors.js` |
| 6 | Blackward runs its own clock, keys, saves and walls | Different timing on fast and slow screens, no lean or reload on a phone | Move it onto the SDK |
| 7 | No starter for a first-person game | Each new one wires clock, input, touch, saves and sound by hand | Next |
| 8 | Studio's own shooter has the old enemies | The new ones only live in Blackward | Next |
| 9 | Music doesn't follow the fight | Same loop in a quiet room and a gunfight | Next |
| 10 | Studio previews for hand sockets and sprite pivots, a painted reference room | Alignment gets checked in the game | Next |

## Enemy minds

One `ArterySquad` per fight, one mind per enemy. The game keeps its actors, attacks and art. The squad decides where each one goes, whether it may attack and how it feels.

- **Senses:** a view cone with a meter that fills faster when the player is close, lit, standing and in front. Hearing that walls shorten. Memory of the last place anyone saw the player, shared by shouting, with a delay.
- **Moods:** calm, curious, search, fight, flank, retreat, cover, hesitate. Each one is a plain word on the mind, so the game can pose it, voice it and test it.
- **Nerve:** being held at gunpoint, near misses, wounds and friends going down add fear. Past their nerve, some freeze where they stand and others run for cover.
- **Turns:** only so many may attack at once, with a gap between them, and someone behind the player waits longer.
- **Space:** cover and flanking routes come from the compiled level. Nobody places cover points by hand.
- **Same seed, same fight.** No clock, no `Math.random`.

## Light

- A lamp that casts real shadows from any Three.js material: one depth map, soft edges, no shimmer. Fixed lamps keep their walls cached and only redraw the people.
- Contact shadows that stretch away from the nearest light. Dropped, since real shadows from two lamps already ground everyone.
- Studio's sun shadow gets softer edges and stops crawling when the camera moves along Z.

## Done when

- [x] Bell Street uses one compiled level for feet, eyes, shots, throws, cameras and routes, and its own copies are gone
- [x] It steps on the fixed clock, and takes keys, mouse, pad and touch through one action map players can change
- [x] One suspect visibly wavers, one runs for cover, the axe man needs telling twice, and every suspect can still be taken alive
- [x] The flashlight and the cellar bulb cast shadows, inside the frame budget
- [x] Every scripted branch and a live run pass, on both screen sizes
- [x] League of Light, GangstaBricks and Dead Reckoning run the same SDK version and pass their own checks
- [x] Docs, tests, an outside read of the diff, then live
