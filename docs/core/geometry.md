---
title: Ray casts and shapes
summary: Hit test 3D triangles, and turn a flat outline into a solid mesh.
---
## Ray casts

In Blood, build a tree from your triangles once with `bvh_build`, then call `bvh_raycast` as often as you need. Every hit carries the `tag` you gave that triangle, so you know what was hit.

## Turn an outline into a mesh

`artery_extrude_poly` takes a flat outline as `x, z` pairs and builds a solid between two heights. Studio builds its canyon walls this way at startup.

Each vertex it writes is 8 numbers:

```text
px, py, pz, nx, ny, nz, u, v
```

Outlines can bend inward. They can't have holes.
