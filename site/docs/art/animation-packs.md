# Pack animation clips

Look inside a GLB file and shrink its animation.

See what a model has before you plan around it:

```sh
artery-rig-pack --inspect marine.glb
```

That lists its meshes, skeleton and clips. Then pack clips from JSON into a smaller file:

```sh
artery-rig-pack --pack clips.json --out clips.aclip.json
```

You may not need this. The [nine built-in moves](https://artery.wynter.ai/docs/characters/clips/) don't use any files.
