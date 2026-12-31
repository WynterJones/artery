# The title cards

A four-second 16-bit intro that plays while your game loads.

The [loading screen](https://artery.wynter.ai/docs/ship/loading-screen/) plays these for you. They run once per visit and stay out of the way for anyone who asked for less motion.

To play them again from a menu:

```js
import { ArteryBootCards } from './artery-boot-cards.js';

await ArteryBootCards.play({ force: true });
```

## Skipping

A click or key press skips them. Players with Wynter.ai Pro and the desktop app can turn them off for good:

```js
const { ok } = ArteryBootCards.setSkipBootPreference(true, saves);
```

`ok` is `false` for everyone else.

## While you're building

Add `?skipBoot=1` to the address to go straight in. `?bootcards=1` always plays them.
