---
title: Prepare textures
summary: Fill the edges and make normal and material maps from one image.
---
```sh
artery-tex-prep --in orc.png --name orc --out site/assets/tex --size 512
```

You get the color image with its edges filled in, so no white line shows at the seams, and a normal map for surface detail.

| Option | What it does |
| --- | --- |
| `--size` | Width and height, 512 unless you change it |
| `--uv-sheet` | The image is already a full texture sheet |
| `--batch-orm` | Makes material maps for every texture in a folder |

## Without any service

```sh
artery-sculpt-3d --in orc.png --out orc.obj --archetype biped --height 2
```

This builds a rough solid from the picture's outline on your own machine. It's fine for a stand-in, and free.
