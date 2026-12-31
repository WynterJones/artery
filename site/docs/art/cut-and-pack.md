# Cut parts and pack them

Turn layers into HUD plates, characters and icons your game can load.

List what you need under `kit.parts`. A part that names a `layer` is cropped straight out of it for free:

```json
{ "id": "ward", "kind": "cutout", "from": "title", "layer": "title/ward",
  "box": [0.6, 0.05, 0.38, 0.95], "width": 900, "bleed": ["bottom"] }
```

`box` is x, y, width and height as fractions of the painting. Leave out `layer` and write a `prompt` to have the part painted again on its own. That suits frames and icon sets, which need cleaner shapes.

## Kinds of part

| Kind | Use it for | What gets checked |
| --- | --- | --- |
| `frame` | Panels and buttons that stretch | Straight edges between the corners |
| `cutout` | Characters, props and weapons | Real transparency, nothing cropped off |
| `sheet` | Icon sets, painted together so they match | One item in each cell, none touching |
| `plate` | Backgrounds and mission cards | Size |

## Pack

```sh
artery-art cut
artery-art pack
```

You get hashed WebP files, plus CSS or a JavaScript module or both. Each file has to stay under `max_kb`, which is 120 unless you change it.

## Use the result

- **HTML:** `class="art-hud-plate"` gives you a stretching panel. `var(--art-medkit)` is a plain image.
- **Canvas:** import `ART` for parts and `SCENES` for layered scenes. `SCENES` goes straight into the [2D stage](https://artery.wynter.ai/docs/render/2d-stage/).

## Use your own art

Save any transparent image as `_PLANS/art/cut/<part>.webp` and it packs like the rest. That's also the way out when the image service refuses a subject, which it does with guns.
