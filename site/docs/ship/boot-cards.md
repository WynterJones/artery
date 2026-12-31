# The title cards

Every Artery game opens with two painted cards, Wynter.ai and then Artery.

The [loading screen](https://artery.wynter.ai/docs/ship/loading-screen/) plays both cards for you while your game loads underneath. Each one stays up for about two seconds. If the game is ready first, the Artery card opens straight onto it.

They play once per browser tab, so a reload goes right back to the game. They never play for anyone who asked for less motion.

## Without the loading screen

If your game has its own loading screen, play the cards yourself:

```js
import { ArteryBootCards } from './artery-boot-cards.js';

await ArteryBootCards.play();
```

Add `{ force: true }` to play them again from a menu.

## The art

`artery-sdk sync` copies the paintings and logos to `assets/brand/cards/`, next to your `src/` folder. There's a wide and a tall painting for each card, so phones get their own.

If your game serves its files from somewhere else, point both at the same place:

```sh
artery-sdk sync --sdk ../artery/sdk --target src/artery --cards public/brand/cards
```

```js
await ArteryBootCards.play({ brandBasePath: '/brand' });
```

## Add your own card

Keep the standard pair and put your studio's card after it:

```js
await ArteryBootCards.play({
  cards: ['wynter', 'artery', {
    id: 'studio',
    name: 'My Studio',
    above: 'A game by',
    wide: './assets/studio-wide.webp',
    tall: './assets/studio-tall.webp',
    mark: './assets/studio-logo.webp',
    width: 960,
    height: 300,
    background: '#0b0a0c',
  }],
});
```

`width` and `height` are the logo's own size. The loading screen takes the same `cards` list.

## Skipping

A click, tap or key press skips them. Players with Wynter.ai Pro and the desktop app can turn them off for good:

```js
const { ok } = ArteryBootCards.setSkipBootPreference(true, saves);
```

`ok` is `false` for everyone else.

## While you're building

Add `?skipBoot=1` to the address to go straight in. `?bootcards=1` always plays them. To stop on one card for a screenshot, call `play({ force: true, hold: 'artery' })`.
