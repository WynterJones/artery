# Concept art to game screen

**Status:** Implemented as `artery-art` (`pipelines/art-pack`)
**First game:** BLACKWARD

Every Artery game screen starts as a painted concept, then gets rebuilt from clean layers cut out of it. The catalog format is the one GangstaBricks started, so its `_PLANS/game-art.json` works here unchanged.

## The loop

1. **Set the direction.** `artery-art init`, then write the game's world, materials, palette and lettering in `style`. List logos and other official art in `refs`.
2. **Paint the screen.** `artery-art concept raid "bag the evidence unseen" --shot live.png`. Give it a screenshot of the running game so the concept keeps the real 3D look and the real words. Paint several at once by adding more view and goal pairs. Add `--portrait` when the phone needs its own composition.
3. **Look at it.** Repaint with `--redo` until the main action is obvious. Write what you're keeping in that group's `direction`. The gate fails without it.
4. **Split it into layers.** Name the layers under `kit.scenes`, background first, then run `artery-art layers`. Nano Banana 3 gives back the background with everything else painted out, and each other layer on a clear canvas in its original place. This is the default way to get a background, a character or blank HUD plates out of a concept.
5. **Cut the parts.** List them in `kit.parts`. A part with `"layer": "title/ward"` and a `box` is cropped straight out of that layer for free. Use this first. A part without a `layer` gets painted again on its own, which suits 9-slice frames and icon sheets that need cleaner shapes than the concept has.
6. **Pack.** `artery-art pack` trims, removes haze and specks, splits sheets, checks 9-slice edges and writes hashed WebP files with CSS and a JS map. It uses the saved cuts, so running it again is free.
7. **Build the screen.** Text, numbers, focus, hit areas and animation stay live in code on top of the layers.
8. **Compare.** `artery-art compare raid shot.png`. Fix the game or the art until they agree, on desktop and phone.

`artery-art check` belongs in the game's build. It fails on a screen or `<dialog>` with no concept, a missing prompt or decision, art that changed after packing, and a hand-edited kit file. It can't tell you whether the art is good.

## Scenes and layers

```json
"scenes": [{ "id": "pier", "from": "pier", "width": 1672, "layers": [
  { "id": "sky",   "prompt": "the sunset sky, skyline, bridge and water", "depth": 0.35 },
  { "id": "dock",  "prompt": "the boardwalk and the brick warehouse",     "depth": 1 },
  { "id": "truck", "prompt": "the red pickup and the gull on its cab",    "depth": 1 }
] }]
```

- `depth` is how far a layer scrolls with the camera. Use about 0.3 for far away, 1 for where the player stands and 1.3 for things in front.
- Leave out `width` when parts only borrow from the scene. It's then never shipped.
- Name each thing once and plainly. Say "blank, with the lettering removed" for plates, because the words stay live.
- Every layer is compared with the concept. Drift is corrected, and a layer that's mostly new paint is refused. Good ones are kept, so running it again only pays for what's missing. Look at them anyway. A match score can't see a bad edge.
- It needs `GEMINI_API_KEY` or `REPLICATE_API_TOKEN`. Gemini splits a scene in one request. Replicate takes one call per layer, about 5 cents each at the 2K size used here. If Gemini is out of credit it says so and uses Replicate. `--via` picks one.

## 2D games

`SCENES` in the generated module goes straight into `ArteryStage2D` (`sdk/artery-2d.js`). Draw the layers, then the actors, or pass layer ids to `drawLayers` so an actor stands between two. `demos/pier-walk` is the whole example. `artery-sdk init --2d` starts a new one.

## Kinds of part

| Kind | Use it for | What gets checked |
| --- | --- | --- |
| `frame` | HUD plates, popups, buttons, radar bezels | Straight edges between the corners, so it stretches cleanly. `hollow` leaves the middle open |
| `cutout` | Characters, props, a hero weapon | Real transparency, not cropped. `bleed: ["bottom"]` allows a waist-up character |
| `sheet` | Icon sets, guns, gear | One item per cell, none touching. Painted together so they match |
| `plate` | Backgrounds, mission cards, title scenes | Size and download budget |

Every layer has to be at least as wide as it ships, and under `max_kb` (120 by default). Set `max_kb` on a scene for its layers.

## Using the kit

- **DOM HUD:** `class="art-hud-plate"` gives a 9-sliced panel. For your own classes use `border-image: var(--art-hud-plate-frame)`. `var(--art-medkit)` is a plain image.
- **Canvas or WebGL:** import `ART` from the generated module. Each entry has `url`, `w`, `h` and, for frames, `slice`.
- **3D characters:** a full-body cutout is a good input image for `pipelines/asset-forge.mjs`.

Mark each screen with `data-art-view="raid"` in the HTML. Use a space-separated list for one dialog with several tabs. Name views that only exist in code under `views`.

The image service refuses some subjects, and gun sheets are one. Don't argue with it. Use art the game already has, like a render of its own 3D model. Any transparent image saved as `_PLANS/art/cut/<part>.webp` packs like a painted one.

Concepts and cuts live in `_PLANS/art/` and never ship. Only the packed kit does.
