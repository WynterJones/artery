# Touch controls

Two sticks for vehicles, or one stick and a button for every action.

## Vehicles

```js
input.mountTouchTwinStick(document.getElementById('game'));
input.setVehicleModeActive(true);
```

The sticks show up on touch screens while vehicle mode is on. They fill the same `moveStick` and `aimStick` as a gamepad, so the rest of your code doesn't change.

Turn the mode off for menus and cutscenes with `setVehicleModeActive(false)`. To see the sticks on a computer while you test, call `setTouchTwinStickVisible(true)`.

## On foot

```js
import { FIRST_PERSON_ACTIONS } from './artery-actions.js';

input.useActions(FIRST_PERSON_ACTIONS);
input.mountTouchDeck(document.getElementById('game'));
```

You get a walking stick and a button for every action in the [map](https://artery.wynter.ai/docs/gameplay/input/) that has a `touch` mode, so leaning and crouching work on a phone too. The first action in the map sits under the right thumb.

| Mode | What the button does |
| --- | --- |
| `tap` | One press |
| `hold` | Down for as long as the thumb is |
| `toggle` | On until it's tapped again, for aiming and crouching |

Looking around stays with your game. Read drags on the open part of the screen, and follow one finger by its `pointerId` so the stick doesn't turn the camera.

## Your own buttons

A browser only sends a click for the first finger. If Pause waits for one, it won't work while a thumb is on the stick. `onPress` counts a touch when it lands, and still answers the mouse and keyboard.

```js
import { onPress } from './artery-touch.js';

onPress(document.getElementById('pause'), pause);
```

## Check on a real phone

- Thumbs cover the bottom corners, so keep health and ammo out of them.
- Leave at least three quarters of the screen open for the game.
