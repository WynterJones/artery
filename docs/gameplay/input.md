---
title: Keyboard and gamepad
summary: One set of actions for keyboard, Xbox, PlayStation and touch.
---
```js
import { ArteryInput } from './artery-input.js';

const input = new ArteryInput({ saveManager });

function frame() {
  input.poll();
  move(input.moveStick.x, input.moveStick.y);
  if (input.justPressed('confirm')) fire();
  if (input.isDown('boost')) boost();
  input.endFrame();
}
```

Call `poll()` first and `endFrame()` last. Miss `endFrame()` and one press counts forever.

## Actions

| Action | Key | Gamepad |
| --- | --- | --- |
| `confirm` | `Space` | A or Cross, and the right trigger |
| `ability` | `Q` | X or Square |
| `boost` | `Shift` | Left bumper |
| `camera` | `V` | Y or Triangle |
| `menu` | `Esc` | Menu |
| `slot1`, `slot2`, `slot3` | `1`, `2`, `3` | D-pad left, up and right |
| `slot4` | `4` | None |
| `crouch` | `Ctrl` or `C` | None |
| `reload` | `R` | None |
| `interact` | `F` | None |
| `silencer` | `X` | None |
| `reset` | `R` | View or Share |

`WASD`, the arrows and the left stick all fill `moveStick`. The right stick fills `aimStick`. On both sticks, down is positive.

## Show the right button

Mark up your hints and they change when the player picks up a different controller:

```html
<kbd data-artery-glyph="confirm" data-artery-glyph-fmt="bracket"></kbd>
```

## Let players change keys

```js
input.beginRebind('reload', (code, cancelled) => showKey(code));
```

The next key they press is saved. `WASD`, `Tab` and `Esc` can't be taken. `resetKeyBindings()` puts everything back.

## Rumble

```js
input.rumble(0.55, 110); // strength, milliseconds
```
