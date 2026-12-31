---
title: Check every screen has art
summary: Fail the build when a screen skipped the painting or a file was changed by hand.
---
```sh
artery-art check
```

New games already have it as `just art-check`. Make your build depend on it.

It fails when:

- A screen or `<dialog>` has no painting
- A group is missing its `direction`
- Art changed after the last pack
- Someone edited a packed file by hand

It can't tell you if the art is any good. That part's still yours.

## Name your screens

```html
<section data-art-view="raid">
```

Use a space-separated list for one dialog with several tabs. List screens that only exist in code under `views`.
