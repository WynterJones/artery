---
title: Touch controls
summary: Two on-screen sticks for phones and tablets.
---
```js
input.mountTouchTwinStick(document.getElementById('game'));
input.setVehicleModeActive(true);
```

The sticks show up on touch screens while vehicle mode is on. They fill the same `moveStick` and `aimStick` as a gamepad, so the rest of your code doesn't change.

Turn the mode off for menus and cutscenes with `setVehicleModeActive(false)`. To see the sticks on a computer while you test, call `setTouchTwinStickVisible(true)`.

## Check on a real phone

- Thumbs cover the bottom corners, so keep health and ammo out of them.
- Leave at least three quarters of the screen open for the game.
