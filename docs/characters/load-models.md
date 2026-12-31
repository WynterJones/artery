---
title: Load a model
summary: Read a GLB file and get skin weights, even if the file has none.
---
```js
import { loadRiggedGlb } from './glb-rig.js';

const groups = await loadRiggedGlb('./assets/models/marine.glb', {
  rotateZtoX: true,
  skipPrefixes: ['weapon__'],
  rigId: 'marine',
});
```

You get a list of mesh groups with positions, normals, UVs, joints and weights, ready to upload.

| Option | What it does |
| --- | --- |
| `rotateZtoX` | Turns a model that faces +Z to face +X, which is forward in Artery |
| `skipPrefixes` | Leaves out parts whose name starts with these |
| `rigId` | Works out skin weights for a model that has none |

## Models that already have a skeleton

Leave out `rigId`. Joints are matched to Artery's 16 bones by name, so the usual Mixamo and Blender names work. Name a bone something unusual and it lands in the wrong slot, so check it on the turntable first.

## Props

Bridges, crates and buildings need no options. They skip skinning completely.
