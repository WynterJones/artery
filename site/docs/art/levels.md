# Build a level

Describe floors, walls and zones in JSON, then compile one file that everything reads.

```json
{
  "id": "yard", "title": "The Yard", "boundsXZ": [-32, -16, 32, 16],
  "ramps": [{ "id": "dock", "x0": -9, "x1": -6, "x2": -1, "x3": 2, "zMin": 3, "zMax": 6, "yTop": 0.7 }],
  "obstacles": [
    { "id": "van", "minX": 4, "minZ": 1, "maxX": 7, "maxZ": 4, "height": 2.1, "material": "metal" },
    { "id": "window", "minX": 8, "minZ": 9, "maxX": 8.1, "maxZ": 12, "blocks": ["move", "shot"] }
  ],
  "zones": [{ "id": "crates", "kind": "cover", "tag": 101, "min": [-15, 0, -5], "max": [-10, 2, 5], "valuePct": 30 }]
}
```

```sh
artery-level-pack --in yard.level.json --out yard.alevel.json
```

Name the output `.js` and you get a module to import, with no loading step. Add `-slim` when you ship, to leave out the cells only Studio draws.

Load the compiled file with [`ArterySpace`](https://artery.wynter.ai/docs/core/level-space/). Feet, eyes, bullets, the camera and pathfinding all read the same walls from it, so they can't disagree about what's solid.

## Bounds and cells

`boundsXZ` is `minX, minZ, maxX, maxZ` in meters. The grid starts at your minimum corner, wherever that is, so you can move a whole level and keep every cell. Cells are 1 meter unless you set `cellSize`.

The core's own [path field](https://artery.wynter.ai/docs/core/navigation/) holds 64 by 32 cells of 1 meter. The packer tells you when a level is too big for it. `ArterySpace` has no such limit.

## Ramps and basements

```json
"groundY": -3.3,
"ramps": [{ "id": "stairs", "axis": "z", "climb": [-16, -10, 40, 40], "across": [-9, 9], "yTop": 0 }]
```

`groundY` is the height of the lowest floor, so a cellar can sit below zero. `climb` marks where a ramp starts, levels out, starts down and ends, along `x` or `z`. `across` is its two sides. Write one wide ramp for a whole upstairs floor, as here.

The older `x0` to `x3` with `zMin` and `zMax` still works for a ramp along `x`.

## Obstacles

| Field | What it does | If you leave it out |
| --- | --- | --- |
| `height` | How tall it is | 3 meters |
| `floor` | How high its underside is | The ground below it |
| `material` | Comes back with every hit, for sounds and sparks | `default` |
| `blocks` | Any of `move`, `sight` and `shot` | All three |

Height does most of the work. A table 0.8 meters tall stops feet, while eyes and a high throw go over it. Use `blocks` for things like glass, which stops a bullet and hides nothing.

It stops on a ramp that's out of order, a wall with no size or a name it doesn't know, and says which one.

Zone kinds are `cover`, `checkpoint`, `hazard` and `dialogue`.

## See it

Open [the canyon with its walls showing](https://artery.wynter.ai/studio/?slice=1&level=1). Studio draws the compiled boxes over the game, along with a route and a line of sight. If a box doesn't sit on its prop, the level is wrong.
