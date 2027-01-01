# Keyboard and gamepad

Name your actions once for keyboard, mouse, Xbox, PlayStation and touch.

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

## The default actions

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
| `reset` | `Backspace` | View or Share |

`WASD`, the arrows and the left stick all fill `moveStick`. So do the pad's arrows, unless one of your actions uses them. The right stick fills `aimStick`. On both sticks, down is positive.

In a first-person game, pass `arrows: 'look'` to `defineActions`. The arrows then fill `aimStick`, so someone without a mouse can still look around.

`reset` has a key of its own, so reaching for reload can't restart a match.

## Your own actions

```js
import { defineActions } from './artery-actions.js';

const DRIVING = defineActions({
  id: 'driving',
  actions: {
    horn: { label: 'Horn', key: 'KeyH', pad: 0, touch: 'tap' },
    brake: { label: 'Brake', key: ['Space', 'KeyB'], pad: 6, touch: 'hold' },
    pause: { label: 'Pause', key: 'Escape', pad: 9, touch: 'tap', fixed: true },
  },
});

input.useActions(DRIVING);   // null goes back to the defaults
```

Make one map for each kind of play and switch when the player does. Only the current map responds, each one keeps its own saved keys and the on-screen hints follow along.

If two actions share a key or a pad button, `defineActions` throws and names both. Mouse buttons are `Mouse0`, `Mouse1` and `Mouse2`. `FIRST_PERSON_ACTIONS` is a ready-made map for the [first-person kit](https://artery.wynter.ai/docs/gameplay/first-person/).

## Put presses on the right tick

```js
input.onAction = (name, down, at) => clock.input(down ? name : `${name}Up`, [], at);
```

`at` is when the player pressed it. Hand that to the [fixed clock](https://artery.wynter.ai/docs/core/fixed-step/) and a slow screen won't delay the shot.

## Show the right button

Mark up your hints and they change when the player picks up a different controller:

```html
<kbd data-artery-glyph="confirm" data-artery-glyph-fmt="bracket"></kbd>
```

## Let players change keys

```js
input.beginRebind('reload', (code, cancelled, conflict) => {
  showKey(code);
  if (conflict) say(`That key is already ${conflict}`);
});
```

The next key they press is saved, unless something else has it. Then nothing changes and `conflict` names the owner. `WASD`, `Tab` and `Esc` can't be taken. `resetKeyBindings()` puts everything back.

Clicking anywhere else on the page calls the change off. Call `cancelRebind()` when your key list closes, or the next key they press in the game is taken for an answer.

## Rumble

```js
input.rumble(0.55, 110); // strength, milliseconds
```
