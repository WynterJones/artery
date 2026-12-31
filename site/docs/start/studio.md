# Use Artery Studio

Try shaders, lights, effects, models and sounds on a running game.

[Studio](https://artery.wynter.ai/studio/) runs in the browser. Pick a game along the top, then open the workbench on the right. Press `\` to show or hide it.

## The tabs

| Tab | What you can try |
| --- | --- |
| Shaders | 10 looks, with a split view against the plain render |
| Lighting | 5 light setups, plus sun, fog and fire controls |
| FX | 8 fire, smoke and spark presets |
| Models | A turntable with animation clips and a wireframe view |
| Audio | Sound effects and the three music stems |
| Dialogue | Voiced scenes, barks and voice effects |
| Slices | The five playable games, the canyon's walls and routes, and frame times |
| Systems | Profiles, ranks, saves, replays and your keys |

## The five games

| Game | Controls |
| --- | --- |
| Sector 04 Overpass, strategy | `1` `2` `3` pick a squad, drag to select, right click to move, `Q` airstrike |
| Iron Canyon Blitz, tank action | `WASD` drive, mouse aim, click to fire, `Shift` boost, `Q` salvo |
| Obsidian Rift, action RPG | `WASD` move, click for a 3-hit combo, `Shift` dodge, `Q` nova |
| Bridge Breach, first-person shooter | Click to play, then the mouse looks. `WASD` move, `Shift` sprint, left click fires, hold right click to aim, `R` reload, `Q` grenade, `Esc` pause |
| Gorge Runner, side-scroller | `A` `D` run, `W` or `Space` jump, click or `F` shoot, `Q` slam |

## See what the game sees

In the canyon, open **Slices** and press **Show Walls, Route and Sight**. The boxes are the [compiled level](https://artery.wynter.ai/docs/art/levels/), the line is the way around and the sight line changes color when a wall is in between.

The same tab shows typical and slow frame times, stalls, texture memory and shader time. [Frame health](https://artery.wynter.ai/docs/ship/frame-health/) puts those numbers in your own game.

## Replay a match

The overpass and the canyon can be [recorded](https://artery.wynter.ai/docs/gameplay/replays/). Open **Systems**, record, play and press **Copy Replay**. Anyone can paste it into **Open Replay** or put it in a [link](https://artery.wynter.ai/docs/start/studio-links/). It plays the same match and says whether it ended the same way.

## Take a look with you

Set the sliders how you like them and press **Copy Preset JSON**. Those are the exact values to use in your game.

To work on Studio itself, run `just studio` and open port 4888.
