---
title: Turn a picture into an animated 3D character | Artery
name: 3D characters from one picture
h1: Turn one picture into an animated 3D character
summary: One painting becomes a rigged 3D game character that walks, fights and falls, in 10 to 20 minutes. Move a finished one around on the page.
lead: Paint someone once, from the front. You get back a model with bones, fingers and the moves you asked for. The guard below started as the painting under it.
primary: See how it's done | /docs/art/make-characters/
second: Play Ember Keep | /play/first-person/
facts: 1 | picture to start from; 10 to 20 min | for each character; About 1 MB | for the finished file; 65 bones | with every finger
demo: engine3d
controls: who move camera slow
preset: camera:watch
poster: 3d-character
alt: The finished castle guard, walking through a stone hall under a lantern
next: features/break-characters-apart features/enemy-ai 3d-engine
---
## From a painting to a guard on patrol

<!-- picture: /img/engine/picture-to-model.webp | Left, the front-on painting of the castle guard. Right, the finished 3D guard standing in the game | 1280x800 | The painting on the left is all we drew. -->

ChatGPT paints the sides and the back to match your picture. Then [Bloodlathe](https://github.com/Sstobo/bloodlathe) carves the body, paints it, adds the bones and teaches it to move.

Artery does the rest. It keeps the moves you picked, packs it into a small file, and checks that the body came out as wide as you painted it.

## One command

```sh
artery-figure make -name castle-guard -picture guard.png \
  -who "a castle guard in a steel hat and a leather coat" \
  -moves Idle_Loop,Walk_Loop,Hit_Chest,Death01 \
  -out site/models/guard.glb
```

Then your game loads it and tells it what to do:

```js
const guards = await loadFigure(T, './models/guard.glb');
const guard = guards.make();
engine.add(guard.root, { moving: true });
guard.play('Walk_Loop');
```

## Not everybody is the same shape

### Fat, stocky, thin or muscular
ChatGPT tends to slim people down when it paints the other sides. Ask for a build and it stays that way from every angle.

### Wider without a repaint
Two numbers change the width and the belly of a finished character. The head, hands and feet stay as they were.

### Arms that make room
A wide body holds its arms further out in every move, so hands don't sink into the belly.

## Moves that know when they land

A jog melts into a walk. A guard can shoot from the waist up while the legs keep jogging. Each sword swing carries the moment it connects, so the hit lands with the blade at any frame rate.

Twenty guards cost about a third of a millisecond to move, on an M-series Mac.

## Questions

### What kind of picture works?
The whole body from the front, arms a little away from it, on a plain background, with nothing in the hands. Loose cloth like a robe doesn't come out well.

### Where does my picture go?
To OpenAI. ChatGPT paints the other sides, and that counts toward your own plan's image limit.

### What is Bloodlathe?
A modelling tool by [Sstobo on GitHub](https://github.com/Sstobo/bloodlathe), under the MIT licence. Artery runs one fixed version of it, because it's new and still changing. The loader, the moves, the body shapes and the packing are Artery's.

### Can it make animals?
Bloodlathe has settings for them. We've only made people so far.

### What does it run on?
A Mac with Apple silicon. The finished character runs in any browser with WebGL2.
