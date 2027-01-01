# First-person kit

Walking, leaning, a pistol, enemies that warn you and jointed bodies, for a game in Three.js.

Want them already connected? `artery-sdk init --fps` [starts a game](https://artery.wynter.ai/docs/start/new-game/) with every part of this page in it.

These work together or alone. Units are meters, up is `+Y` and yaw zero faces `-Z`.

| File | What you get |
| --- | --- |
| `artery-fps.js` | Walking, sprinting, crouching, leaning, a firearm and enemy attacks. No renderer needed |
| `artery-space.js` | The [level](https://artery.wynter.ai/docs/core/level-space/) it all happens in |
| `artery-actors.js` | Jointed bodies with aim, swing, throw and fall poses |
| `artery-viewmodel.js` | Gloved hands holding a pistol |
| `artery-mind.js` | [Enemies](https://artery.wynter.ai/docs/gameplay/enemies/) that notice you, hide, search and lose their nerve |
| `artery-shadows.js`, `artery-impacts.js` | [Shadows and bullet marks](https://artery.wynter.ai/docs/render/shadows/) |

## Walk around a level

```js
import { locomotion, firearm, threats } from './artery-fps.js';
import { ArterySpace } from './artery-space.js';

const space = new ArterySpace(level);
const kit = space.fieldKit({ player: () => g.p });
const { body, eyes, advance } = locomotion(kit);

const g = { p: { ...body(), x: 2, z: 5, yaw: 0, pitch: 0 } };
advance(g, 1 / 60, forward, right, sprint, crouch, lean);
const view = eyes(g.p);
```

`fieldKit` hands the kit its floors, walls, sight and routes. Use `eyes()` for both the camera and the shot, so a player leaning around a door hits what they see.

Step it from the [fixed clock](https://artery.wynter.ai/docs/core/fixed-step/). A step should be 1/60 of a second or less.

## A pistol

```js
const pistol = firearm({ capacity: 15, reloadTime: 1.2, signal: (g, what) => playGunSound(what) });
Object.assign(g, pistol.initial());

pistol.equip(g);
if (pistol.fire(g)) shoot(eyes(g.p));
pistol.tick(g, 1 / 60);
```

An empty gun reloads instead of firing.

## Enemies that give you a chance

```js
const { attack } = threats({
  ...kit,
  profile: (enemy) => ({ reach: 6, wind: 0.5, rest: 1.2, speedOfApproach: 2 }),
  warn: (g, enemy, beat) => audio.warnThreat({ id: enemy.id, x: enemy.x, z: enemy.z, cue: 'draw', seconds: beat.wind }),
  release: hurtPlayer,
});
```

An enemy who sees you winds up for `wind` seconds before the attack lands. The aim locks partway through, so a sidestep works, and breaking sight cancels it. With no sight of you, they [walk around](https://artery.wynter.ai/docs/core/level-space/#chase-someone) until they have it.

Give an enemy a `mind` from a [squad](https://artery.wynter.ai/docs/gameplay/enemies/) and the squad does the walking, picks whose turn it is and stops an attack when someone loses their nerve.

[`warnThreat`](https://artery.wynter.ai/docs/audio/sound-effects/#warn-the-player) plays the sound and tells your HUD which way to point.

## The other shooter

`ArteryFpsLoop` in the [genre loops](https://artery.wynter.ai/docs/gameplay/genre-loops/) is a finished wave shooter on a bridge. Use that to start from a working game, and this kit to build your own. They face different ways at yaw zero, so [convert](https://artery.wynter.ai/docs/core/level-space/#which-way-is-forward) if you mix them.
