# Paint the screen first, then build it

When one painting sets the look, the buttons, the characters and the background all belong together. Artery splits that painting into the parts your game is built from.

- [Read the guide](https://artery.wynter.ai/docs/art/art-to-game/)
- [See all features](https://artery.wynter.ai/features/)

## From painting to playing

![The BLACKWARD painting split into separate layers](https://artery.wynter.ai/img/pipeline/blackward-layers.webp)
![The finished BLACKWARD screen running in a browser, built from the painted parts](https://artery.wynter.ai/img/pipeline/blackward-game.webp)

1. **Set the direction.** Write down the world, the materials and the colors once.
2. **Paint the whole screen.** Give it a screenshot of your game, so the painting keeps the real camera and the real words.
3. **Split it into layers.** They come back lined up, with what was hidden painted in.
4. **Cut and pack.** Each part becomes a small file, with the CSS and a map for your code.
5. **Build the screen.** Words, numbers and buttons stay real text, so they can change and be read aloud.
6. **Compare.** The painting and the running game sit side by side, and you fix whichever is wrong.

## Commands

```sh
artery-art concept raid "bag the evidence" --shot live.png
artery-art layers
artery-art cut
artery-art pack
artery-art compare raid live.png
```

`artery-art check` won't let a screen through without a painting behind it.

## Other things it makes

### [Textures](https://artery.wynter.ai/docs/art/textures/)
Tiles that repeat without a seam, sized and squeezed for the web.

### [Levels](https://artery.wynter.ai/docs/art/levels/)
One drawing of the floor and walls that walking, sight, shots and cameras all read.

### [Button and panel packs](https://artery.wynter.ai/docs/art/ui-pack/)
Painted frames that stretch to fit without smearing their corners.

## Questions

### What paints the pictures?
ChatGPT, through the Codex command line, on your own plan. Splitting uses Google's or Replicate's service and needs a key from one of them.

### Do I have to paint again when something changes?
No. Packing works from the saved cuts, so changing sizes or names costs nothing.
