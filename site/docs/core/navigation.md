# Ramps, paths and cover

Ground height, group pathfinding and trigger zones, all in the core.

`core/src/nav_level.blood` covers a 64 by 32 meter field with one cell per meter, centered on zero.

## Ground height

Add ramps with `nav_add_ramp`. A ramp rises from `x0` to `x1`, stays flat to `x2` and falls to `x3`. `nav_sample_height_q` gives the height at a point, and `nav_slope_walkable` says whether a step is too steep.

From JavaScript, call `artery_sample_height(h, x, z)` to stand things on the ground.

## Pathfinding

`nav_build_flow_field` works out the way to one goal from every cell. Each unit then reads its direction with `nav_sample_flow_q`. One build serves the whole squad, so it suits groups that share a goal.

Block cells with `nav_add_obstacle_milli`, and use `nav_slide_obstacles_q` to slide a unit along a wall.

## Zones

| Zone | What it does |
| --- | --- |
| Cover | Lowers damage by a percent while a unit stands in it |
| Checkpoint | Gives you its tag when something enters |
| Hazard | The same, for dangerous ground |
| Dialogue | The same, for starting a scene |

Describe a level in JSON and check it with the [level packer](https://artery.wynter.ai/docs/art/levels/).
