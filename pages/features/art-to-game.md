---
title: Turn painted concept art into a game screen | Artery
name: Painted art to game screen
h1: Paint the screen first, then build it
summary: Paint the whole game screen, split it into layers, cut out the parts and build a real screen that matches. Here's how Artery does it.
lead: When one painting sets the look, the buttons, the characters and the background all belong together. Artery splits that painting into the parts your game is built from.
primary: Read the guide | /docs/art/art-to-game/
second: See all features | /features/
picture: /img/pipeline/blackward-painting.webp | The painted screen for BLACKWARD, with the scene, the evidence and the buttons in one picture | 1200x750 | The painting comes first.
card: /og.png
next: features/picture-to-3d-character 2d-engine starters
---
## From painting to playing

<!-- picture: /img/pipeline/blackward-layers.webp | The BLACKWARD painting split into separate layers | 1200x750 | Split into layers, with the gaps painted in. -->
<!-- picture: /img/pipeline/blackward-game.webp | The finished BLACKWARD screen running in a browser, built from the painted parts | 1200x750 | The running game, built from those parts. -->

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

### [Textures](/docs/art/textures/)
Tiles that repeat without a seam, sized and squeezed for the web.

### [Levels](/docs/art/levels/)
One drawing of the floor and walls that walking, sight, shots and cameras all read.

### [Button and panel packs](/docs/art/ui-pack/)
Painted frames that stretch to fit without smearing their corners.

## Questions

### What paints the pictures?
ChatGPT, through the Codex command line, on your own plan. Splitting uses Google's or Replicate's service and needs a key from one of them.

### Do I have to paint again when something changes?
No. Packing works from the saved cuts, so changing sizes or names costs nothing.
