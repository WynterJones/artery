# SDK modules

Version 0.9.0, with every file and what it gives you.

Import just the file you need. `index.js` exports everything except the 16-bit shader and Howler, but it also loads everything.

| File | Main exports | Read more |
| --- | --- | --- |
| `artery-2d.js` | `ArteryStage2D`, `ArteryWalker2D`, `clipFrame`, `clampCamera` | [2D stage](https://artery.wynter.ai/docs/render/2d-stage/) |
| `artery-anim.js` | `evalArteryCharacterDQs`, `ARTERY_SKIN_GLSL` | [Skinning](https://artery.wynter.ai/docs/characters/skinning/) |
| `artery-audio.js` | `ArteryAudioDirector` | [Sound effects](https://artery.wynter.ai/docs/audio/sound-effects/) |
| `artery-boot-cards.js` | `ArteryBootCards`, `ARTERY_TITLE_CARDS` | [Title cards](https://artery.wynter.ai/docs/ship/boot-cards/) |
| `artery-clips.js` | `ArteryClipMixer`, `sampleGltfTrack` | [Clips](https://artery.wynter.ai/docs/characters/clips/) |
| `artery-cull.js` | `ArteryFrustumCuller`, `ArteryInstancedCrowdRenderer` | [Crowds](https://artery.wynter.ai/docs/render/crowds/) |
| `artery-dialogue.js` | `ArteryDialogueDirector`, `ArteryVoiceFxChain` | [Dialogue](https://artery.wynter.ai/docs/audio/dialogue-scenes/) |
| `artery-html.js` | `ArteryHtmlPanel` | [HTML panels](https://artery.wynter.ai/docs/render/html-panels/) |
| `artery-html-core.js` | `writeArteryPanelMvp`, `supportsHtmlInCanvas` | [HTML panels](https://artery.wynter.ai/docs/render/html-panels/) |
| `artery-input.js` | `ArteryInput`, `ArteryTabGuard` | [Input](https://artery.wynter.ai/docs/gameplay/input/) |
| `artery-juice.js` | `ArteryJuiceDirector` | [Game feel](https://artery.wynter.ai/docs/gameplay/juice/) |
| `artery-loader.js` | `ArteryBootLoader` | [Loading screen](https://artery.wynter.ai/docs/ship/loading-screen/) |
| `artery-loops.js` | `ArteryRpgLoop`, `ArteryFpsLoop`, `ArterySideScrollerLoop` | [Genre loops](https://artery.wynter.ai/docs/gameplay/genre-loops/) |
| `artery-music.js` | `ArteryMusicDirector` | [Music](https://artery.wynter.ai/docs/audio/adaptive-music/) |
| `artery-net.js` | `ArteryNetRoom`, `ArteryReplayRecorder`, `renderQrSvg` | [Rooms](https://artery.wynter.ai/docs/gameplay/rooms/) |
| `artery-snes-shader.js` | `computeArterySnesFboSize`, `GLSL_ARTERY_SNES_POST_SNIPPET` | [16-bit look](https://artery.wynter.ai/docs/render/16-bit-look/) |
| `artery-systems.js` | `ArterySaveManager`, `ArteryProgressionSystem`, `ArteryCharacterRegistry` | [Saves](https://artery.wynter.ai/docs/gameplay/saves/) |
| `glb-rig.js` | `loadRiggedGlb`, `parseGlbBuffer` | [Load a model](https://artery.wynter.ai/docs/characters/load-models/) |
| `howler.js` | Howler 2.2.4, used by the audio module | [Sound effects](https://artery.wynter.ai/docs/audio/sound-effects/) |
| `index.js` | Everything above in one import | |
