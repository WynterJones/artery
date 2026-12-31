# Artery — A 2D and 3D game engine in 93 KB

Artery’s Bloodlang core runs as WebAssembly with zero imports. [Try the 93 KB demo](https://artery.wynter.ai/) to fire a salvo, drag a shader split across an M41 tank or call in artillery on one of four lanes.

[Play in Studio](https://artery.wynter.ai/studio/) · [Engine docs](https://artery.wynter.ai/docs/) · [Engine summary](https://artery.wynter.ai/llms.txt)

## Five playable vertical slices

- [Sector 04 Overpass](https://artery.wynter.ai/studio/?slice=0) puts you in command of a Bulldog tank and three marines. Pick a squad with 1, 2 or 3. Press Q to fire three high-explosive shells.
- [Iron Canyon Blitz](https://artery.wynter.ai/studio/?slice=1) puts you behind the wheel. Drive with WASD, boost with Shift and aim the 90 mm cannon with the mouse.
- [Obsidian Rift](https://artery.wynter.ai/studio/?slice=2) is an action RPG. Click for a 3-hit combo, dodge with Shift and press Q for a nova.
- [Bridge Breach](https://artery.wynter.ai/studio/?slice=3) is a first-person shooter. Drag to look, click to fire and press Q for a grenade.
- [Gorge Runner](https://artery.wynter.ai/studio/?slice=4) is a side-scroller. Run with A and D, jump with W and press Q to slam.

## Try the engine

- [Fire and smoke](https://artery.wynter.ai/studio/?tab=fx&fx=fx_napalm) use an 8,192-particle curl-vortex solver. Starting each tick with a full pool, the homepage demo averaged under 0.30 ms per simulation step and depth sort in Chrome on an M2 Pro. That timing excludes drawing.
- [Shader A/B](https://artery.wynter.ai/studio/?slice=1&tab=shaders&shader=ps2_golden) lets you compare the same view with different lighting and color grades. Artery generates 16×16×16 3D lookup tables and exports standard .cube files.
- [Model inspection](https://artery.wynter.ai/studio/?model=hellbrute&wire=1) lets you spin the 4,198-triangle Hellbrute and check the PS2 model budget in wireframe.
- [Sound effects](https://artery.wynter.ai/studio/?tab=audio) include procedural 22.05 kHz PCM samples. Export a cannon shot with `artery sfx 1 dist/cannon-90mm.wav`.
- [Branching dialogue](https://artery.wynter.ai/studio/?tab=dialogue&dialogue=studio_overpass_codec) pairs radio portraits with animated text and synthesized voice blips.

Run `artery verify` with the native CLI. The same inputs at 60 Hz produce bit-identical simulation checksums in matching browser and native builds. The homepage runs the 93 KB reference core. Studio runs the current 106 KB build.

## Art to game

- [Play the pier](https://artery.wynter.ai/#art-to-game). One painting was split into five layers with Nano Banana 3 and runs as a 2D platformer. Switch between the painting, its layers and the game.
- `artery-art concept` paints the screen, `layers` splits it, `pack` ships it. The same steps gave BLACKWARD its painted detective and menu plates over a live 3D street.

## Games built with Artery

- [League of Light](https://leagueoflight.wynter.ai/) turns a Vegas slot machine into a way to deploy marines and tanks across a burning bridge.
- [BLACKWARD](https://blackward.wynter.ai/) sends you into three first-person raids to track down 11 missing residents.
- [GangstaBricks](https://gangstabricks.wynter.ai/) is a 2D pixel-art street RPG. Run jobs for Sal on Mulberry Street and take all ten blocks.
- [Dead Reckoning](https://artery.wynter.ai/img/games/dead-reckoning.webp) is in development. Plan a turn on an 8×8 island and swing a wrecked sedan’s headlights to blind a wolf.

Created by [Wynter Jones](https://wynter.ai)
