---
title: Split a painting into layers
summary: Nano Banana 3 separates the scene and fills in what was hidden.
---
Name the layers in `_PLANS/game-art.json`, background first:

```json
"kit": {
  "dir": "site/assets/kit", "url": "/assets/kit", "js": "site/src/data/art-kit.js",
  "scenes": [{ "id": "pier", "from": "pier", "width": 1672, "layers": [
    { "id": "sky",   "prompt": "the sunset sky, skyline and water", "depth": 0.35 },
    { "id": "dock",  "prompt": "the boardwalk and brick warehouse", "depth": 1 },
    { "id": "truck", "prompt": "the red pickup and the gull on it", "depth": 1 }
  ] }],
  "parts": []
}
```

```sh
artery-art layers pier
```

The first layer is a full background. The others come back on a clear canvas, in the place they were painted.

## Every layer gets checked

Each one is compared with the painting. If it moved a little, it's moved back. If it was redrawn, it's refused. Good layers are kept, so running it again only pays for what's missing.

Look at them anyway. A match score can't see a bad edge.

## Get better splits

- Name each thing once, in plain words.
- For blank signs and plates, say "blank, with the lettering removed".
- Use 3 to 6 layers. More of them means more to clean up.
- Leave out `width` if you only want to borrow parts from a scene. It's then never shipped.

## Which service it uses

Gemini splits a scene in one request. Replicate takes one call per layer, about 5 cents each. If Gemini is out of credit it tells you and uses Replicate. Pick one yourself with `--via gemini` or `--via replicate`.
