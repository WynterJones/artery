# Artery — A 2D and 3D game engine in 106 KB

Artery’s Bloodlang core runs as WebAssembly with zero imports. [Try the 106 KB demo](https://artery.wynter.ai/) to fire a salvo, drag a shader split across an M41 tank or call in artillery on one of four lanes.

[Play in Studio](https://artery.wynter.ai/studio/) · [Engine docs](https://artery.wynter.ai/docs/) · [Engine summary](https://artery.wynter.ai/llms.txt)

## Five small games to start from

- [Sector 04 Overpass](https://artery.wynter.ai/studio/?slice=0) puts you in command of a Bulldog tank and three marines. Pick a squad with 1, 2 or 3. Press Q to fire three high-explosive shells.
- [Iron Canyon Blitz](https://artery.wynter.ai/studio/?slice=1) puts you behind the wheel. Drive with WASD, boost with Shift and aim the 90 mm cannon with the mouse.
- [Obsidian Rift](https://artery.wynter.ai/studio/?slice=2) is an action RPG. Click for a 3-hit combo, dodge with Shift and press Q for a nova.
- [Bridge Breach](https://artery.wynter.ai/studio/?slice=3) is a first-person shooter. Look with the mouse, click to fire, right click to aim and press Q for a grenade.
- [Gorge Runner](https://artery.wynter.ai/studio/?slice=4) is a side-scroller. Run with A and D, jump with W and press Q to slam.

## Try the engine

- [Fire and smoke](https://artery.wynter.ai/studio/?tab=fx&fx=fx_napalm) use an 8,192-particle curl-vortex solver. Starting each tick with a full pool, the homepage demo averaged under 0.30 ms per simulation step and depth sort in Chrome on an M2 Pro. That timing excludes drawing.
- [Shader A/B](https://artery.wynter.ai/studio/?slice=1&tab=shaders&shader=ps2_golden) lets you compare the same view with different lighting and color grades. Artery generates 16×16×16 3D lookup tables and exports standard .cube files.
- [Model inspection](https://artery.wynter.ai/studio/?model=hellbrute&wire=1) lets you spin the 4,198-triangle Hellbrute and check the PS2 model budget in wireframe.
- [Sound effects](https://artery.wynter.ai/studio/?tab=audio) include procedural 22.05 kHz PCM samples. Export a cannon shot with `artery sfx 1 dist/cannon-90mm.wav`.
- [Branching dialogue](https://artery.wynter.ai/studio/?tab=dialogue&dialogue=studio_overpass_codec) pairs radio portraits with animated text and synthesized voice blips.

Run `artery verify` with the native CLI. The same inputs at 60 Hz produce bit-identical simulation checksums in matching browser and native builds. The homepage and Studio run the same 106 KB build.

## Art to game

- [Play the pier](https://artery.wynter.ai/#art-to-game). One painting was split into five layers with Nano Banana 3 and runs as a 2D platformer. Switch between the painting, its layers and the game.
- `artery-art concept` paints the screen, `layers` splits it, `pack` ships it. The same steps gave BLACKWARD its painted detective and menu plates over a live 3D street.

## What the SDK takes care of

SDK 0.11.0 copies into your game with `artery-sdk init --dir ./my-game --slug my-game --title "My Game"`. Add `--2d` to start with a running platformer.

- [Crowds](https://artery.wynter.ai/docs/render/crowds/) of up to 256 animated characters. [Run the 200-character test](https://artery.wynter.ai/studio/?crowd=1).
- [HTML panels](https://artery.wynter.ai/docs/render/html-panels/) put a real form on a surface in the 3D scene. [Try the terminal](https://artery.wynter.ai/studio/lab/html-panel/). Browsers without HTML-in-Canvas show it flat on top.
- [Dialogue](https://artery.wynter.ai/docs/audio/dialogue-scenes/) with two portraits, typed lines, choices and live voice effects.
- [Game feel](https://artery.wynter.ai/docs/gameplay/juice/) covers late jumps, early presses, hit pauses and camera kick.
- [Keyboard, gamepad and touch](https://artery.wynter.ai/docs/gameplay/input/) share one set of actions.
- [One level](https://artery.wynter.ai/docs/core/level-space/) for feet, eyes, bullets, cameras and enemies who walk around corners.
- [A first-person kit](https://artery.wynter.ai/docs/gameplay/first-person/) with leaning, crouching, a pistol and enemies who warn you first.
- [Enemies that think](https://artery.wynter.ai/docs/gameplay/enemies/). They see, hear, hide, take turns and lose their nerve.
- [Shadows and bullet marks](https://artery.wynter.ai/docs/render/shadows/) for Three.js games.
- [Auto-save](https://artery.wynter.ai/docs/gameplay/saves/) that keeps the save before, [room codes](https://artery.wynter.ai/docs/gameplay/rooms/) for two players and [replays](https://artery.wynter.ai/docs/gameplay/replays/) that fit in a link.
- [Adaptive music](https://artery.wynter.ai/docs/audio/adaptive-music/) from three loops that stay in time.
- [The 16-bit look](https://artery.wynter.ai/docs/render/16-bit-look/) and [title cards](https://artery.wynter.ai/docs/ship/boot-cards/).
- [Frame health](https://artery.wynter.ai/docs/ship/frame-health/) counts slow frames and names what caused them.
- [Desktop apps](https://artery.wynter.ai/docs/ship/desktop-apps/): `artery-standalone pack` makes a Mac app and a zip for Windows and Linux.

## Games built with Artery

- [League of Light](https://leagueoflight.wynter.ai/) turns a Vegas slot machine into a way to deploy marines and tanks across a burning bridge.
- [BLACKWARD](https://blackward.wynter.ai/) is a first-person police case. Follow the smell down to the cellar at 17 Bell Street and bring five suspects out alive.
- [GangstaBricks](https://gangstabricks.wynter.ai/) is a 2D pixel-art street RPG. Run jobs for Sal on Mulberry Street and take all ten blocks.
- [Dead Reckoning](https://deadreckoning.wynter.ai/) is turn-based tactics on a floating island. Read the red tiles, plan your moves and swing a wrecked sedan’s headlights to blind a wolf.

Created by [Wynter Jones](https://wynter.ai)
