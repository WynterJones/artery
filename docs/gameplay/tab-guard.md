---
title: Stop accidental exits
summary: Catch a stray Command W or swipe back before it ends a run.
---
`ArteryInput` makes an `ArteryTabGuard` for you. Tell it when a run starts and stops:

```js
input.tabGuard.setGameplayActive(true);
```

While it's active the browser asks before closing or reloading. Swiping back and the mouse's back button are blocked too.

Set it to `false` on menus. Nobody wants to be asked twice when they're trying to leave.

## Keep more keys for the game

```js
await input.tabGuard.toggleFullscreenLock(document.documentElement);
```

Call it from a click. In Chrome, full screen also hands you keys like `Esc` and `Tab`. Other browsers just go full screen.

## Let players turn it off

`tabGuard.setEnabled(false)` is remembered.
