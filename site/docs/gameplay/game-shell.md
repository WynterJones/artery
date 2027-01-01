# Everything round the game

Loading, menus, saving, pausing, controls and sound, already joined up.

Most of the work in a small game isn't the game. It's the title screen, the pause menu, Continue, key settings and what happens when somebody switches tabs. `ArteryApp` does all of that, and your game plugs into it.

```js
import { ArteryApp } from './src/artery-app.js';
import { moveControls } from './src/artery-controls.js';

class Lamplighter extends ArteryApp {
  constructor() { super({ id: 'lamplighter', Run, Sound, totals: ['seconds', 'coins'] }); }
  controls(hands) { return moveControls({ ...hands, actions: KEYS, holds: ['jump'] }); }
  async load() { this.view = new View(this.canvas); return this.view.stage.gl; }
  heard(what, x, y, who) { this.view.event(what, x, y, who); }
  remember(game) { this.view.before(game); }
  stepped(game, dt) { this.view.step(dt, game); }
  rate() { return this.view.rate; }
  draw(game, dt, alpha) { this.view.draw(game, dt, alpha); }
}
new Lamplighter().start();
```

`remember` and `stepped` run just before and just after each step of the game, 60 times a second. That's where the picture keeps where everybody was, and moves its sparks, water and camera. `rate` slows the game for a moment when a hit lands hard.

Both [starters](https://artery.wynter.ai/starters/) are built this way, so the quickest way in is to start from one and change it.

## What you get

- A loading screen, and a title that can play the game by itself behind the words.
- Pause when the player looks away, lets go of the mouse, or their controller drops out.
- Continue, best times and settings, which only say "saved" once the browser has stored them.
- A steady 60 steps a second, whatever the screen does.
- The numbers that [playtests](https://artery.wynter.ai/features/automated-playtests/) read.

## The page

The page needs a canvas with the id `gl`, and a section for each screen: `title`, `pause`, `won` and `lost`. Screens are plain HTML:

```html
<section data-screen="pause" hidden>
  <button type="button" data-go="resume">Resume</button>
  <button type="button" data-go="settings">Settings</button>
  <button type="button" data-setting="sound">Sound</button>
  <div data-keys></div>
</section>
```

`data-go` opens a screen, `data-setting` is saved for you, and `data-keys` fills with a button for each key the player can change. They work with a mouse, a keyboard, a controller and a thumb. `artery-menus.css` gives them a plain look, and your own stylesheet goes after it.

These are filled in when they're on the page: `#continue` and `#best` on the title, `#score` on the ending, `#sign` for one line over the game, `#pause` and `#touch`. Anything marked `data-playing` only shows while you play.

## One attempt

`recorded()` wraps your rules so every attempt can be played back to the same ending.

```js
import { recorded } from './src/artery-run.js';

export const { Run, playBack } = recorded({
  id: 'lamplighter', build: 'game-1', maps: ['yard', 'cistern'],
  make: (options) => new Game(options),
  held: ['moveX', 'moveY', 'jumpHeld'],
  presses: ['jump', 'dash'],
});
```

Your game needs `tick`, `input`, `over`, `won`, `step()`, `hold()`, `press()` and `digest()`. The [first-person](https://artery.wynter.ai/docs/gameplay/shooter-kit/) and [side-scroller](https://artery.wynter.ai/docs/gameplay/platformer-kit/) kits already have them. Change `build` whenever the rules or a level change, so an old recording is refused and doesn't go wrong halfway.

## Controls

| Function | For |
| --- | --- |
| `lookControls` | First person and over the shoulder: one hand moves, the other looks |
| `moveControls` | Side-on and from above: one stick and some buttons |

You list the actions. Keys, a mouse, a controller and [thumbs](https://artery.wynter.ai/docs/gameplay/touch-controls/) all come from the same list.

## Sound

`GameSound` waits for the first press, because browsers won't play anything before one.

| Method | For |
| --- | --- |
| `mine(name, loud)` | Something you did |
| `at(name, { x, z }, options)` | Something that happened somewhere, heard from that side |
| `across(name, x, middle, half)` | Something on a flat screen, left or right of its middle |

Your game extends it with one method that turns what happened into sounds. Music that follows the fight is [already in it](https://artery.wynter.ai/docs/audio/adaptive-music/).
