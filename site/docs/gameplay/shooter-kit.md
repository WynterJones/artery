# First-person games

The rules, the picture and a player for testing. You bring the place and the people.

Describe the place and say what winning is. The rules do the rest: walking, shooting, enemies, doors, checkpoints and getting hurt.

```js
import { Shooter } from './src/artery-shooter.js';

export class Game extends Shooter {
  constructor(options) { super(PLACE, options); }
  reached() {
    super.reached();
    if (this.open.has('gate') && this.p.z > 3.4) this.win();
  }
}
```

There's no screen, sound or clock in there, so a test can play a whole game in a second.

For things only your game has, like a key, write a `begin(checkpoint)` and set them there. It runs at the start and every time you go back to a checkpoint. Don't also declare them as class fields, because those are filled in afterwards and wipe what `begin` set.

## The place

| Setting | What it is |
| --- | --- |
| `level` | The walls, floors and cover, from [`artery-level`](https://artery.wynter.ai/docs/core/level-space/). The only one you must have |
| `kinds` | Kinds of enemy: health, how they attack and [how they think](https://artery.wynter.ai/docs/gameplay/enemies/) |
| `foes` | Who's here, and where. `asleep: true` waits for `wake(group)`. Give one an `id` if your game needs to find it, and no two the same |
| `doors` | What opens, and which group of enemies has to go down first |
| `pickups`, `checkpoints`, `lamps` | Things you walk over, places you come back to, and light to be seen by |
| `gun`, `health`, `look`, `turns` | Rounds and reload, your health, how far you can look up, and how many may attack at once |

A name it doesn't know stops the game with an error, and so does a door that needs a group nobody's in. `PLACE`, at the top of the file, lists them all with their defaults.

The game tells `on(what, x, z, who)` about everything that happens, like `fire`, `hit`, `down`, `warn`, `door` and `won`. Your sound and picture listen there.

## The picture

```js
import { ShooterView } from './src/artery-shooter3d.js';
import { loadFigures, Walker, ARMS } from './src/artery-walker.js';

const figures = await loadFigures('./assets/models', ['guard']);
const view = new ShooterView(canvas, {
  world, figures, lamps: LAMPS,
  make: (foe) => new Walker(figures.get('guard'), { arms: ARMS.pistol }),
  look: { lines: 400, fog: 0.045 },
});
```

`world` is your room. It needs a `root`, and `artery-build3d.js` has the pieces to make one: boxes measured in metres, bricks that stay one size, and many shapes joined into one so a room draws quickly.

| File | What it does |
| --- | --- |
| `artery-shooter3d.js` | The camera, shots, hands and people, drawn by [the 3D engine](https://artery.wynter.ai/docs/render/3d-engine/) |
| `artery-walker.js` | Moves [a character](https://artery.wynter.ai/docs/characters/figures/) so its feet don't slide, and lays the arms on top |
| `artery-hands.js` | Your gloves and gun. They never poke through a wall |
| `artery-gore.js` | [Bodies that come apart](https://artery.wynter.ai/docs/characters/bursts/), which players can turn off |
| `artery-sight.js` | The sight, the hit mark, and a glow on the side an attack comes from |

The view comes with the hands, the walker and the gore. `hands: null` leaves your hands out. The pieces of a body only download once `bursting(true)` turns bursts on, so a game that never calls it never pays for them.

## A player for testing

```js
import { shooterBot } from './src/artery-bot.js';

const bot = shooterBot((game) => game.key ? { x: 0, z: 4 } : { ...KEY, press: KEY });
```

You say where to go next. It walks, takes cover, aims and reloads with the same buttons you have, so whatever it can finish, a person can.
