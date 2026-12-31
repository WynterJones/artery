# Pack and audit game UI

Pack emblems into one image and catch HUDs that look like a website.

```sh
artery-ui-pack --manifest ui-atlas.json --out site/assets/ui
```

For new screens, use [the art tools](https://artery.wynter.ai/docs/art/art-to-game/) instead. This one is for packing emblems and metal textures you already have.

## The audit

```sh
artery-ui-pack --audit site/index.html
```

It fails on the things that make a game look like a web page: a header bar across the game, paragraphs or card boxes on the title screen, and a game screen without the console chrome marker (`data-artery-chrome="console"`).
