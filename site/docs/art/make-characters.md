# Make a character

Turn one picture into a rigged character that walks, shoots and falls.

```sh
artery-figure setup

artery-figure make -name castle-guard -picture guard.png \
  -who "a castle guard in a steel hat and a fitted leather coat" \
  -moves Idle_Loop,Walk_Loop,Jog_Fwd_Loop,Hit_Chest,Death01 \
  -out site/models/guard.glb
```

One character takes ten to twenty minutes, and the first one a few more while Bloodlathe builds its own tools. You get one `.glb` with 65 bones, fingers included, about 12,000 triangles and the moves you asked for. It's around 1 MB. Then [play it in your game](https://artery.wynter.ai/docs/characters/figures/).

## What you need

- A Mac with Apple silicon and macOS 15 or newer. Bloodlathe lists Ubuntu 24.04 and Debian 13 too, which we haven't tried
- Node 22, Clang 16 and Git
- The Codex CLI, signed in to a ChatGPT plan

`setup` downloads [Bloodlathe](https://github.com/Sstobo/bloodlathe), the tool that does the modelling, and takes about 500 MB. Each character you make adds up to 250 MB there. We pin one version of it, because it's new and still changing.

## Your picture goes to OpenAI

Bloodlathe has ChatGPT paint the back and the sides, which counts toward your plan's image limit.

## A picture that works

- The whole body from the front, arms a little away from it, on a plain background
- Nothing in the hands. [Put the weapon in later](https://artery.wynter.ai/docs/characters/figures/#put-something-in-a-hand)
- Clothes without loose cloth. A robe took nearly twice as long and came away from the body

Say what they wear in `-who` too. It decides what gets painted where the picture can't show it.

## Options

| Option | What it does | Default |
| --- | --- | --- |
| `-moves` | The moves to keep, with commas between | All of them |
| `-triangles` | How detailed the body is. At 6,000, hairline cracks show | `12000` |
| `-size` | Longest side of each texture | `1024` |
| `-quality` | Of the textures, 1 to 100 | `86` |
| `-build` | `fat`, `stocky`, `thin`, `muscular` or your own words | Whatever gets painted |
| `-girth` | Width of the trunk, 0.7 to 1.6 | `1` |
| `-belly` | How far the belly sticks out, 0.6 to 2 | `1` |
| `-pieces` | Also writes what it [comes apart into](https://artery.wynter.ai/docs/characters/bursts/), as `NAME-pieces.glb` | Off |
| `-body` | `person`, `animal`, `fish`, `beast`, `snake`, `crawler` or `chain` | `person` |

We've only tried `person`. Ask for the moves you need and leave the rest out, because each one adds to the file.

## Fat, stocky or thin

ChatGPT tends to redraw a heavy person slimmer than your picture. Our butcher lost about a sixth of their width that way. `make` compares the two and warns you when it happens. Ask for the build and it gets painted that way from every side.

```sh
artery-figure make -name butcher -picture butcher.png -build fat -out site/models/butcher.glb
```

We've made a real character with `fat`. The other three use the same kind of wording, but we haven't painted one yet. This also works on a character you've already made. It paints the body and the head again and keeps the old paintings.

A wide body needs more room for its arms, or the hands sink into the belly. The tool notices that and holds the arms further out in every move. In a big swing a hand can still brush the belly. Someone broad also can't bring both hands to one pistol. The gun hand aims, the other stays apart.

For a smaller change, reshape the one you have. Nothing gets painted, and the head, hands and feet stay as they are.

```sh
artery-figure slim -name butcher -girth 1.25 -belly 1.5 -out site/models/butcher.glb
```

Both numbers count from the body as it was painted, so `-girth 1 -belly 1` takes you back.

## Change one you've made

`slim` packs it again without painting anything. Use it for other moves, fewer triangles or smaller textures.

Each name belongs to one picture, so a new picture needs a new name.

```sh
artery-figure slim -name castle-guard -moves Idle_Loop,Sword_Attack -size 768 -out site/models/guard.glb
artery-figure info site/models/guard.glb
```

`info` lists the size, bones and moves, and when each blow lands. `pack` makes any other `.glb` smaller.

## When a joint bends in the wrong place

A hood can hide the neck and a wide sleeve the shoulder. The tool spots that and moves those joints to where they belong. If one still looks wrong, place it yourself. `make` ends by naming the folder with the character's working files. Save a `joints.json` there. Positions are in meters, with the feet at zero.

```json
[{ "name": "neck_01", "at": [0, 1.52, -0.02] }, { "name": "Head", "at": [0, 1.63, 0.01] }]
```

Then build it again. It takes a minute or two. Your joints are never overwritten, and they move along when you change `-girth`. A file with only `[]` keeps every joint where Bloodlathe found it. A new `-build` puts this file aside with the old paintings, because the body changes too.

```sh
artery-figure slim -name castle-guard -again -out site/models/guard.glb
```

## Who owns what

Bloodlathe is MIT. The skeleton, hands, feet and moves are from [Quaternius](https://quaternius.com) and free to use in anything. The paintwork falls under OpenAI's terms.
