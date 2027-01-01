# Blow a character apart

Optional. A character comes to pieces, the pieces bounce off your walls and lie still, with blood, sparks or neither.

```js
import { burstKit } from './artery-burst.js';

const bursts = burstKit(THREE, scene, { space });
await bursts.add(guards, './models/guard-pieces.glb');

// when one dies
if (!bursts.blow(guard, { from: grenade })) guard.play('Death01');

// every frame
bursts.step(dt);
```

`guards` is what [`loadFigure`](https://artery.wynter.ai/docs/characters/figures/) gave you, and `space` is [your level](https://artery.wynter.ai/docs/core/level-space/). Nothing else in Artery uses this file, so a game that leaves it out doesn't load any of it. [The first-person starter](https://artery.wynter.ai/play/first-person/) has it on for head shots and close range, with a setting to turn it off.

## The pieces

The marine, guard and knight [come with theirs](https://artery.wynter.ai/docs/characters/included-models/). For [your own character](https://artery.wynter.ai/docs/art/make-characters/), add `-pieces`:

```sh
artery-figure slim -name castle-guard -pieces -out site/models/guard.glb
```

That writes `guard-pieces.glb` beside the model, a bit over 1 MB. It borrows the model's own textures, so it only works with the model it was cut from. Cut it again whenever the model changes.

## Options

| Option | What it does | Default |
| --- | --- | --- |
| `space` | Pieces land on its floors and furniture and bounce off its walls | None |
| `floor` | Without a `space`, how high the ground is. A number or `(x, z) => height` | `0` |
| `ceiling` | The same for the ceiling. A `space` doesn't know about ceilings | None |
| `keep` | How many bodies can lie around. The oldest makes room | `3` |
| `blood` | Its color, or `false` for none | `0x6b0907` |
| `drops`, `stains` | How many there can be at once | `300`, `160` |
| `onLand` | `(piece, speed) => {}`, once for each piece that hits the ground hard. Play a thud | None |

With `blood: false` the cuts are plain and dark. A character that Bloodlathe cut as a machine throws sparks instead of blood.

## Each burst

| Option | What it does |
| --- | --- |
| `from` | Where the blast was. Everything flies away from it. Leave it out and the body bursts from the middle |
| `power` | How hard, from about `0.5` to `2` |
| `move` | How fast the character was running, `{ x, z }` in meters a second |

`blow` starts from the pose the character is in and hides it. Whatever it held flies too. It gives back `false` when the pieces aren't loaded, so you can always fall back on a move. `add` refuses pieces that were cut from another character.

## Starting over

- `bursts.reset()` puts everyone back together and cleans the floor.
- `bursts.mend(guard)` does it for one.
- For a new level, set `bursts.space = next` before `reset()`.
- `bursts.dispose()` removes it all.

## Shadows, stutter and cost

```js
const { bodies, materials } = await bursts.add(guards, './models/guard-pieces.glb');
for (const b of bodies) shadows.casts(b, { moving: true });
for (const m of materials) shadows.receive(m, lamp);
bursts.warm(() => renderer.render(scene, camera));
```

- **Shadows:** `add` hands you what [the shadow kit](https://artery.wynter.ai/docs/render/shadows/) needs. Call `receive` once for each material and lamp. Adding the same character again replaces its pieces, so call `shadows.release` on the old `bodies` first. Things it was holding don't cast lamp shadows while they fly.
- **Stutter:** `warm` draws everything once, so the first burst doesn't hold up a frame.
- **Cost:** our first-person starter stayed at 60 fps on an M-series Mac. We haven't measured it on a phone. Once the pieces lie still they don't move or calculate anything.

It's only for show. Don't save it or let it decide anything, because the pieces fall a little differently at another frame rate.

## Let players turn it off

Not everybody wants to see this, and it changes what age a game is for. Put it in your settings and use the falling move instead. Call `reset()` when they turn it off, so what's already on the floor goes too. The starter calls it "Blood and guts".
