---
title: When a panel can't draw
summary: The element always goes back to being normal HTML, and tells you why.
---
Check `panel.supported` once at startup. Check `panel.inScene` any time to see where the element is now.

## Why a panel went flat

| `panel.reason` | What happened |
| --- | --- |
| `no-api` | The browser doesn't have HTML-in-Canvas |
| `disabled` | You passed `enabled: false` |
| `too-large` | The element is bigger than one graphics texture |
| `no-snapshot` | The browser didn't paint it within 2 seconds of drawing |
| `detached` | Other code moved the element out of the canvas |

## Hiding a panel

Use `hidden`, `display: none` or `visibility: hidden`. The next frame draws nothing.

The browser doesn't report two cases, so call `panel.invalidate()` after them:

- A rule outside the element hides it, like a class on `body`.
- A `visibility` transition with a delay.

## Facing away

When a panel turns its back to the camera, its controls stop taking clicks and leave the tab order. They come back when it does. If part of the panel is behind the camera it still draws, but its controls wait until all four corners are in front.

## Losing the graphics context

The element goes back to your page with its text and focus. It returns to the scene when the context does, but only if your `webglcontextlost` handler calls `event.preventDefault()`. Without that line it stays a working overlay.

## Moving it yourself

Call `panel.dispose()` first. Make a new `ArteryHtmlPanel` when you want it back in the scene.
