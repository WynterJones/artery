---
title: SDK modules
summary: Version 0.18.0, with every file and what it gives you.
---
Import just the file you need. `index.js` exports everything except the 3D engine and the files that draw with it, ready-made characters, the 16-bit shader and Howler, but it also loads everything.

| File | Main exports | Read more |
| --- | --- | --- |
| `artery-2d.js` | `ArteryStage2D`, `ArteryWalker2D`, `clipFrame`, `clampCamera` | [2D stage](/docs/render/2d-stage/) |
| `artery-actions.js` | `defineActions`, `DEFAULT_ACTIONS`, `FIRST_PERSON_ACTIONS` | [Input](/docs/gameplay/input/) |
| `artery-actors.js` | `biped`, `costume`, `sampleAction`, `throwOrigin` | [First person](/docs/gameplay/first-person/) |
| `artery-anim.js` | `evalArteryCharacterDQs`, `ARTERY_SKIN_GLSL` | [Skinning](/docs/characters/skinning/) |
| `artery-app.js` | `ArteryApp`, `clockOf` | [Everything round the game](/docs/gameplay/game-shell/) |
| `artery-audio.js` | `ArteryAudioDirector` | [Sound effects](/docs/audio/sound-effects/) |
| `artery-bars.js` | `ArteryBars`, `BAR_TONES` | [Names and health bars](/docs/render/health-bars/) |
| `artery-battlecam.js` | `BattleCamera` | [The 3D engine](/docs/render/3d-engine/) |
| `artery-boot-cards.js` | `ArteryBootCards`, `ARTERY_TITLE_CARDS` | [Title cards](/docs/ship/boot-cards/) |
| `artery-bot.js` | `shooterBot`, `nearestFoe` | [First-person games](/docs/gameplay/shooter-kit/) |
| `artery-bot2d.js` | `PlatformBot`, `platformBot` | [Side-scrollers](/docs/gameplay/platformer-kit/) |
| `artery-build3d.js` | `Pile`, `box`, `wrap`, `merge`, `surfaces` | [First-person games](/docs/gameplay/shooter-kit/) |
| `artery-burst.js` | `burstKit` | [Blow a character apart](/docs/characters/bursts/) |
| `artery-clips.js` | `ArteryClipMixer`, `sampleGltfTrack` | [Clips](/docs/characters/clips/) |
| `artery-clock.js` | `ArteryFixedClock` | [Fixed step](/docs/core/fixed-step/) |
| `artery-controls.js` | `lookControls`, `moveControls` | [Everything round the game](/docs/gameplay/game-shell/) |
| `artery-cull.js` | `ArteryFrustumCuller`, `ArteryInstancedCrowdRenderer` | [Crowds](/docs/render/crowds/) |
| `artery-dialogue.js` | `ArteryDialogueDirector`, `ArteryVoiceFxChain` | [Dialogue](/docs/audio/dialogue-scenes/) |
| `artery-ear.js` | `placeSound`, also in `artery-audio.js` | [Sounds with a direction](/docs/audio/sound-effects/#sounds-with-a-direction) |
| `artery-engine2d.js` | `Engine2D`, `LOOK_2D` | [The 2D engine](/docs/render/2d-engine/) |
| `artery-engine3d.js` | `Engine3D`, `LOOK_3D`, `T` | [The 3D engine](/docs/render/3d-engine/) |
| `artery-figure.js` | `loadFigure`, `readFigure`, `Motion`, `along` | [Play a character](/docs/characters/figures/) |
| `artery-foes2d.js` | `ArteryFoe2D`, `ArteryCrowd2D`, `FoeMood` | [2D enemies](/docs/gameplay/2d-enemies/) |
| `artery-fps.js` | `locomotion`, `firearm`, `threats` | [First person](/docs/gameplay/first-person/) |
| `artery-fx2d.js` | `ArteryFx2D`, `ArterySquash`, `FX_KINDS` | [2D effects](/docs/render/2d-effects/) |
| `artery-fx3d.js` | `Effects3D` | [3D effects](/docs/render/3d-effects/) |
| `artery-glb.js` | Opens `.glb` files, used by `artery-model.js` and `artery-figure.js` | [3D effects](/docs/render/3d-effects/) |
| `artery-gore.js` | `Gore` | [First-person games](/docs/gameplay/shooter-kit/) |
| `artery-hands.js` | `Hands`, `boxPistol` | [First-person games](/docs/gameplay/shooter-kit/) |
| `artery-html-core.js` | `writeArteryPanelMvp`, `supportsHtmlInCanvas` | [HTML panels](/docs/render/html-panels/) |
| `artery-html.js` | `ArteryHtmlPanel` | [HTML panels](/docs/render/html-panels/) |
| `artery-impacts.js` | `impactMarks`, `IMPACT_LOOKS` | [Bullet marks](/docs/render/shadows/#bullet-marks) |
| `artery-input.js` | `ArteryInput`, `ArteryTabGuard` | [Input](/docs/gameplay/input/) |
| `artery-iso2d.js` | `ArteryIso2D`, `ArteryGuide2D` | [Maps seen at an angle](/docs/render/angled-maps/) |
| `artery-juice.js` | `ArteryJuiceDirector` | [Game feel](/docs/gameplay/juice/) |
| `artery-lettering.js` | `write`, `logo`, `plate`, `dress` | [Everything round the game](/docs/gameplay/game-shell/) |
| `artery-light2d-shaders.js` | Shaders, used by `artery-light2d.js` | [2D light](/docs/render/2d-light/) |
| `artery-light2d.js` | `ArteryLight2D`, `castFrom`, `skyAt`, `flickerAt` | [2D light](/docs/render/2d-light/) |
| `artery-loader.js` | `ArteryBootLoader` | [Loading screen](/docs/ship/loading-screen/) |
| `artery-loops.js` | `ArteryRpgLoop`, `ArteryFpsLoop`, `ArterySideScrollerLoop` | [Genre loops](/docs/gameplay/genre-loops/) |
| `artery-menus.js` | `Menus`, with `artery-menus.css` | [Everything round the game](/docs/gameplay/game-shell/) |
| `artery-mind.js` | `ArterySquad`, `ArteryMind`, `Mood`, `Tactic` | [Enemies that think](/docs/gameplay/enemies/) |
| `artery-model.js` | `loadModel` | [3D effects](/docs/render/3d-effects/) |
| `artery-move2d.js` | `ArteryHero2D`, `ArteryWalker4`, `ArteryCameraLead`, `byFeet` | [2D movement](/docs/render/2d-movement/) |
| `artery-music.js` | `ArteryMusicDirector` | [Music](/docs/audio/adaptive-music/) |
| `artery-net.js` | `ArteryNetRoom`, `renderQrSvg` | [Rooms](/docs/gameplay/rooms/) |
| `artery-perf.js` | `ArteryFrameHealth` | [Frame health](/docs/ship/frame-health/) |
| `artery-pixel.js` | `loadPixelArt`, `pixelTexture`, `pixelQuad`, `contactShadow` | [Pixel art](/docs/art/textures/#pixel-art) |
| `artery-platform-view.js` | `PlatformView`, `PLATFORM_LOOK` | [Side-scrollers](/docs/gameplay/platformer-kit/) |
| `artery-platformer.js` | `Platformer`, `PLATFORM` | [Side-scrollers](/docs/gameplay/platformer-kit/) |
| `artery-replay.js` | `ArteryReplayRecorder` | [Replays](/docs/gameplay/replays/) |
| `artery-rig3d.js` | `loadRig3D`, `createRig3D`, `buildRigGeometry`, `attachRigSkin` | [Skinning](/docs/characters/skinning/) |
| `artery-routes.js` | Route search, used by `artery-space.js` | [Walls, sight and shots](/docs/core/level-space/) |
| `artery-run.js` | `recorded` | [Everything round the game](/docs/gameplay/game-shell/) |
| `artery-save.js` | `ArterySaveManager`, `SaveStatus` | [Saves](/docs/gameplay/saves/) |
| `artery-shadows.js` | `shadowKit` | [Shadows](/docs/render/shadows/) |
| `artery-shooter.js` | `Shooter`, `PLACE` | [First-person games](/docs/gameplay/shooter-kit/) |
| `artery-shooter3d.js` | `ShooterView` | [First-person games](/docs/gameplay/shooter-kit/) |
| `artery-sight.js` | `Sight`, `sideOf` | [First-person games](/docs/gameplay/shooter-kit/) |
| `artery-snes-shader.js` | `computeArterySnesFboSize`, `GLSL_ARTERY_SNES_POST_SNIPPET` | [16-bit look](/docs/render/16-bit-look/) |
| `artery-sound.js` | `GameSound` | [Everything round the game](/docs/gameplay/game-shell/) |
| `artery-space.js` | `ArterySpace`, `ArteryPursuer`, `loopToFieldYaw` | [Walls, sight and shots](/docs/core/level-space/) |
| `artery-systems.js` | `ArteryProgressionSystem`, `ArteryCharacterRegistry` | [Ranks and profiles](/docs/gameplay/ranks-and-profiles/) |
| `artery-tiles2d.js` | `ArteryTiles2D`, `slide`, `overlaps`, `Tile` | [2D levels](/docs/render/2d-levels/) |
| `artery-touch.js` | `onPress`, `mountTwinStick`, `mountActionDeck` | [Touch controls](/docs/gameplay/touch-controls/) |
| `artery-viewmodel.js` | `pistolRig` | [First person](/docs/gameplay/first-person/) |
| `artery-walker.js` | `Walker`, `Cast`, `loadFigures`, `ARMS` | [First-person games](/docs/gameplay/shooter-kit/) |
| `glb-rig.js` | `loadRiggedGlb`, `parseGlbBuffer` | [Load a model](/docs/characters/load-models/) |
| `howler.js` | Howler 2.2.4, used by the audio module | [Sound effects](/docs/audio/sound-effects/) |
| `index.js` | Almost everything above in one import | |
