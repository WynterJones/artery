# Check a level

Describe ramps, walls and zones in JSON and catch mistakes early.

```json
{
  "id": "yard", "title": "The Yard", "boundsXZ": [-32, -16, 32, 16],
  "ramps": [{ "id": "dock", "x0": -9, "x1": -6, "x2": -1, "x3": 2, "zMin": 3, "zMax": 6, "yTop": 0.7 }],
  "obstacles": [{ "id": "van", "minX": 4, "minZ": 1, "maxX": 7, "maxZ": 4 }],
  "zones": [{ "id": "crates", "kind": "cover", "tag": 101, "min": [-15, 0, -5], "max": [-10, 2, 5], "valuePct": 30 }]
}
```

```sh
artery-level-pack --in yard.level.json --out yard.alevel.json
```

It stops on a ramp that's out of order or a wall with no size, and tells you how many cells are blocked. Run it with `--demo` to see the canyon's level.

Zone kinds are `cover`, `checkpoint`, `hazard` and `dialogue`. [Ramps, paths and cover](https://artery.wynter.ai/docs/core/navigation/) explains what the core does with them.
