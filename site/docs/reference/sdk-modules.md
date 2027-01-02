# SDK modules

Version 0.19.0, with every file and what it gives you.

Import just the file you need. `index.js` exports everything except the 3D engine and the files that draw with it, ready-made characters, the 16-bit shader and Howler, but it also loads everything.

| File | Main exports | Read more |
| --- | --- | --- |
| `artery-2d.js` | `ArteryStage2D`, `ArteryWalker2D`, `clipFrame`, `clampCamera` | [2D stage](https://artery.wynter.ai/docs/render/2d-stage/) |
| `artery-actions.js` | `defineActions`, `DEFAULT_ACTIONS`, `FIRST_PERSON_ACTIONS` | [Input](https://artery.wynter.ai/docs/gameplay/input/) |
| `artery-actors.js` | `biped`, `costume`, `sampleAction`, `throwOrigin` | [First person](https://artery.wynter.ai/docs/gameplay/first-person/) |
| `artery-anim.js` | `evalArteryCharacterDQs`, `ARTERY_SKIN_GLSL` | [Skinning](https://artery.wynter.ai/docs/characters/skinning/) |
| `artery-app.js` | `ArteryApp`, `clockOf` | [Everything round the game](https://artery.wynter.ai/docs/gameplay/game-shell/) |
| `artery-audio.js` | `ArteryAudioDirector` | [Sound effects](https://artery.wynter.ai/docs/audio/sound-effects/) |
| `artery-bars.js` | `ArteryBars`, `BAR_TONES` | [Names and health bars](https://artery.wynter.ai/docs/render/health-bars/) |
| `artery-battlecam.js` | `BattleCamera` | [The 3D engine](https://artery.wynter.ai/docs/render/3d-engine/) |
| `artery-boot-cards.js` | `ArteryBootCards`, `ARTERY_TITLE_CARDS` | [Title cards](https://artery.wynter.ai/docs/ship/boot-cards/) |
| `artery-bot.js` | `shooterBot`, `nearestFoe` | [First-person games](https://artery.wynter.ai/docs/gameplay/shooter-kit/) |
| `artery-bot2d.js` | `PlatformBot`, `platformBot` | [Side-scrollers](https://artery.wynter.ai/docs/gameplay/platformer-kit/) |
| `artery-build3d.js` | `Pile`, `box`, `wrap`, `merge`, `surfaces` | [First-person games](https://artery.wynter.ai/docs/gameplay/shooter-kit/) |
| `artery-burst.js` | `burstKit` | [Blow a character apart](https://artery.wynter.ai/docs/characters/bursts/) |
| `artery-clips.js` | `ArteryClipMixer`, `sampleGltfTrack` | [Clips](https://artery.wynter.ai/docs/characters/clips/) |
| `artery-clock.js` | `ArteryFixedClock` | [Fixed step](https://artery.wynter.ai/docs/core/fixed-step/) |
| `artery-controls.js` | `lookControls`, `moveControls` | [Everything round the game](https://artery.wynter.ai/docs/gameplay/game-shell/) |
| `artery-cull.js` | `ArteryFrustumCuller`, `ArteryInstancedCrowdRenderer` | [Crowds](https://artery.wynter.ai/docs/render/crowds/) |
| `artery-dialogue.js` | `ArteryDialogueDirector`, `ArteryVoiceFxChain` | [Dialogue](https://artery.wynter.ai/docs/audio/dialogue-scenes/) |
| `artery-ear.js` | `placeSound`, also in `artery-audio.js` | [Sounds with a direction](https://artery.wynter.ai/docs/audio/sound-effects/#sounds-with-a-direction) |
| `artery-engine2d.js` | `Engine2D`, `LOOK_2D` | [The 2D engine](https://artery.wynter.ai/docs/render/2d-engine/) |
| `artery-engine3d.js` | `Engine3D`, `LOOK_3D`, `T` | [The 3D engine](https://artery.wynter.ai/docs/render/3d-engine/) |
| `artery-figure.js` | `loadFigure`, `readFigure`, `Motion`, `along` | [Play a character](https://artery.wynter.ai/docs/characters/figures/) |
| `artery-foes2d.js` | `ArteryFoe2D`, `ArteryCrowd2D`, `FoeMood` | [2D enemies](https://artery.wynter.ai/docs/gameplay/2d-enemies/) |
| `artery-fps.js` | `locomotion`, `firearm`, `threats` | [First person](https://artery.wynter.ai/docs/gameplay/first-person/) |
| `artery-fx2d.js` | `ArteryFx2D`, `ArterySquash`, `FX_KINDS` | [2D effects](https://artery.wynter.ai/docs/render/2d-effects/) |
| `artery-fx3d.js` | `Effects3D` | [3D effects](https://artery.wynter.ai/docs/render/3d-effects/) |
| `artery-glb.js` | Opens `.glb` files, used by `artery-model.js` and `artery-figure.js` | [3D effects](https://artery.wynter.ai/docs/render/3d-effects/) |
| `artery-gore.js` | `Gore` | [First-person games](https://artery.wynter.ai/docs/gameplay/shooter-kit/) |
| `artery-hands.js` | `Hands`, `boxPistol` | [First-person games](https://artery.wynter.ai/docs/gameplay/shooter-kit/) |
| `artery-html-core.js` | `writeArteryPanelMvp`, `supportsHtmlInCanvas` | [HTML panels](https://artery.wynter.ai/docs/render/html-panels/) |
| `artery-html.js` | `ArteryHtmlPanel` | [HTML panels](https://artery.wynter.ai/docs/render/html-panels/) |
| `artery-impacts.js` | `impactMarks`, `IMPACT_LOOKS` | [Bullet marks](https://artery.wynter.ai/docs/render/shadows/#bullet-marks) |
| `artery-input.js` | `ArteryInput`, `ArteryTabGuard` | [Input](https://artery.wynter.ai/docs/gameplay/input/) |
| `artery-iso2d.js` | `ArteryIso2D`, `ArteryGuide2D` | [Maps seen at an angle](https://artery.wynter.ai/docs/render/angled-maps/) |
| `artery-juice.js` | `ArteryJuiceDirector` | [Game feel](https://artery.wynter.ai/docs/gameplay/juice/) |
| `artery-lettering.js` | `write`, `logo`, `plate`, `dress` | [Everything round the game](https://artery.wynter.ai/docs/gameplay/game-shell/) |
| `artery-light2d-shaders.js` | Shaders, used by `artery-light2d.js` | [2D light](https://artery.wynter.ai/docs/render/2d-light/) |
| `artery-light2d.js` | `ArteryLight2D`, `castFrom`, `skyAt`, `flickerAt` | [2D light](https://artery.wynter.ai/docs/render/2d-light/) |
| `artery-loader.js` | `ArteryBootLoader` | [Loading screen](https://artery.wynter.ai/docs/ship/loading-screen/) |
| `artery-loops.js` | `ArteryRpgLoop`, `ArteryFpsLoop`, `ArterySideScrollerLoop` | [Genre loops](https://artery.wynter.ai/docs/gameplay/genre-loops/) |
| `artery-menus.js` | `Menus`, with `artery-menus.css` | [Everything round the game](https://artery.wynter.ai/docs/gameplay/game-shell/) |
| `artery-mind.js` | `ArterySquad`, `ArteryMind`, `Mood`, `Tactic` | [Enemies that think](https://artery.wynter.ai/docs/gameplay/enemies/) |
| `artery-model.js` | `loadModel` | [3D effects](https://artery.wynter.ai/docs/render/3d-effects/) |
| `artery-move2d.js` | `ArteryHero2D`, `ArteryWalker4`, `ArteryCameraLead`, `byFeet` | [2D movement](https://artery.wynter.ai/docs/render/2d-movement/) |
| `artery-music.js` | `ArteryMusicDirector` | [Music](https://artery.wynter.ai/docs/audio/adaptive-music/) |
| `artery-net.js` | `ArteryNetRoom`, `renderQrSvg` | [Rooms](https://artery.wynter.ai/docs/gameplay/rooms/) |
| `artery-perf.js` | `ArteryFrameHealth` | [Frame health](https://artery.wynter.ai/docs/ship/frame-health/) |
| `artery-pixel.js` | `loadPixelArt`, `pixelTexture`, `pixelQuad`, `contactShadow` | [Pixel art](https://artery.wynter.ai/docs/art/textures/#pixel-art) |
| `artery-platform-view.js` | `PlatformView`, `PLATFORM_LOOK` | [Side-scrollers](https://artery.wynter.ai/docs/gameplay/platformer-kit/) |
| `artery-platformer.js` | `Platformer`, `PLATFORM` | [Side-scrollers](https://artery.wynter.ai/docs/gameplay/platformer-kit/) |
| `artery-replay.js` | `ArteryReplayRecorder` | [Replays](https://artery.wynter.ai/docs/gameplay/replays/) |
| `artery-rig3d.js` | `loadRig3D`, `createRig3D`, `buildRigGeometry`, `attachRigSkin` | [Skinning](https://artery.wynter.ai/docs/characters/skinning/) |
| `artery-routes.js` | Route search, used by `artery-space.js` | [Walls, sight and shots](https://artery.wynter.ai/docs/core/level-space/) |
| `artery-run.js` | `recorded` | [Everything round the game](https://artery.wynter.ai/docs/gameplay/game-shell/) |
| `artery-save.js` | `ArterySaveManager`, `SaveStatus` | [Saves](https://artery.wynter.ai/docs/gameplay/saves/) |
| `artery-shadows.js` | `shadowKit` | [Shadows](https://artery.wynter.ai/docs/render/shadows/) |
| `artery-shooter.js` | `Shooter`, `PLACE` | [First-person games](https://artery.wynter.ai/docs/gameplay/shooter-kit/) |
| `artery-shooter3d.js` | `ShooterView` | [First-person games](https://artery.wynter.ai/docs/gameplay/shooter-kit/) |
| `artery-sight.js` | `Sight`, `sideOf` | [First-person games](https://artery.wynter.ai/docs/gameplay/shooter-kit/) |
| `artery-snes-shader.js` | `computeArterySnesFboSize`, `GLSL_ARTERY_SNES_POST_SNIPPET` | [16-bit look](https://artery.wynter.ai/docs/render/16-bit-look/) |
| `artery-sound.js` | `GameSound` | [Everything round the game](https://artery.wynter.ai/docs/gameplay/game-shell/) |
| `artery-space.js` | `ArterySpace`, `ArteryPursuer`, `loopToFieldYaw` | [Walls, sight and shots](https://artery.wynter.ai/docs/core/level-space/) |
| `artery-systems.js` | `ArteryProgressionSystem`, `ArteryCharacterRegistry` | [Ranks and profiles](https://artery.wynter.ai/docs/gameplay/ranks-and-profiles/) |
| `artery-tiles2d.js` | `ArteryTiles2D`, `slide`, `overlaps`, `Tile` | [2D levels](https://artery.wynter.ai/docs/render/2d-levels/) |
| `artery-touch.js` | `onPress`, `mountTwinStick`, `mountActionDeck` | [Touch controls](https://artery.wynter.ai/docs/gameplay/touch-controls/) |
| `artery-viewmodel.js` | `pistolRig` | [First person](https://artery.wynter.ai/docs/gameplay/first-person/) |
| `artery-walker.js` | `Walker`, `Cast`, `loadFigures`, `ARMS` | [First-person games](https://artery.wynter.ai/docs/gameplay/shooter-kit/) |
| `glb-rig.js` | `loadRiggedGlb`, `parseGlbBuffer` | [Load a model](https://artery.wynter.ai/docs/characters/load-models/) |
| `howler.js` | Howler 2.2.4, used by the audio module | [Sound effects](https://artery.wynter.ai/docs/audio/sound-effects/) |
| `index.js` | Almost everything above in one import | |
