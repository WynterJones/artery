# Turn a painting into a game screen

Paint the whole screen first, then build it from pieces of that painting.

Painting the screen first is what makes the HUD, characters and background look like one game. You paint it, split it, pack it and then build the screen on top.

```sh
artery-art init
artery-art concept raid "bag the evidence" --shot live.png
artery-art layers
artery-art cut
artery-art pack
artery-art compare raid live.png
```

## The steps

1. **Set the direction.** `init` makes `_PLANS/game-art.json`. Write the world, materials and colors in `style`. List your logo in `refs`.
2. **Paint.** Give each screen a name and the player's goal. Add `--shot` with a screenshot of your game so the painting keeps the real camera and words.
3. **Choose.** Run it again with `--redo` until the main action is obvious. Then write what you're keeping in that group's `direction`.
4. **Split it.** [Layers](https://artery.wynter.ai/docs/art/split-layers/) come back lined up, with the gaps painted in.
5. **Cut and pack.** [Lift out the parts](https://artery.wynter.ai/docs/art/cut-and-pack/) and write small files with CSS and a JavaScript map.
6. **Build.** Text, numbers, buttons and focus stay real HTML or canvas text. Never ship words that are part of a picture.
7. **Compare.** See the painting beside the running game and fix whichever is wrong.

## Keys and cost

Painting uses the Codex command line. Splitting needs `GEMINI_API_KEY` or `REPLICATE_API_TOKEN`. Packing again is free, because it works from the saved cuts.

`artery-art brief raid "bag the evidence"` prints the full prompt without spending anything.

## Phones

Add `--portrait` when the phone needs its own layout. It starts from your approved wide painting.
