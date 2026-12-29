# Artery v0.5 — Bloodlang 3D Game Engine & 12-Pipeline Look-Dev Studio

Artery is a deterministic 60 FPS 3D browser and native game engine written in Bloodlang (`0.0.23`). Artery compiles Q16.16 fixed-point simulation, 3D elevation ramps, `64x32` BFS flow-field navigation, BVH raycasting, 2D-to-3D polygon extrusion, an 8,192-particle fire and volumetric smoke solver, `16x16x16` `.cube` 3D LUTs, and 22.05 kHz procedural PCM sound effects into one zero-import WebAssembly binary (`artery.wasm`) and a native CLI (`artery`) paired with the 12-module `@artery/sdk` runtime.

- **Live 3D Studio:** https://artery.wynter.ai/studio/
- **Games Showcase:** https://artery.wynter.ai/#games
- **Full Technical Docs:** https://artery.wynter.ai/docs/
- **LLM Summary:** https://artery.wynter.ai/llms.txt

## Games Showcase

1. **League of Light (Live — https://leagueoflight.wynter.ai/):** PS2 3D tactical slot auto-battler across a 3-stage voiced campaign. Spin a surplus 1997 Vegas war-slot machine to deploy M41 Bulldog tanks, SCAR-H marines, Bailey bridge welds, and napalm strikes against four demon species with 3-stem adaptive music, gamepad rumble, and 4-letter QR Co-Op rooms.
2. **Dead Reckoning (In Development):** Turn-based occult tactical mini-game on an `8x8` floating pixel-diorama island. Zero-hidden-info enemy attack telegraphs, void-cliff shoves, a wrecked sedan's 2-lane blinding headlight beam, and Plan-and-Execute tactical turns across 4 rotting act palettes.

## Best-Fit Genres for Artery

- **Lane RTS, Tug-of-War & Auto-Battlers:** 256-unit hardware-instanced Dual-Quaternion skinned crowds, `64x32` BFS flow-fields, and deterministic lockstep P2P rooms.
- **Turn-Based Tactics & Grid Mini-Games:** Exact deterministic outcome previews, instant undo / Plan-Execute timelines, and `<4 KB` shareable Base64URL match replays.
- **PS2 Vehicular, Mech & Twin-Stick Action:** `2048x2048` PCF shadows, 8K curl-vortex fire and smoke, 10 `.cube` LUT shaders, dual-motor controller rumble, and floating mobile twin-stick HUDs.
- **Arcade Hybrids & Voiced Story Tactics:** Diegetic zero-web-UI brass/iron housings, Dual-Portrait CRT radio codecs with live WebAudio voice DSP, and 3-stem adaptive battle music.

## Verified Benchmarks

- **93.0 KB** `artery.wasm` (`wasm32-unknown-unknown`, `IMPORTS: []` zero host imports)
- **8,192** preallocated zero-GC particles & 32 emitters (`0.304 ms` WASM step + 16-bin radix sort at 4,000+ active particles)
- **60 FPS** (`1% low: 60`) in WebGL2 with `2048x2048` 9-tap PCF shadows, 3D LUT post-processing, and 3,700+ soft fire/smoke billboards
- **Bit-identical native/WASM simulation:** `artery verify` -> `rts_hash=1251120570 · blitz_hash=589454302`

## Six Pipelines in One Workbench

1. **Shaders & 3D `.cube` LUTs:** 10 real-time post-process passes (`Clean Tactical`, `PS2 Hardware 16-bit`, `PS2 Amber War LUT`, `Bleached Steel LUT`, `Hellfire Rift LUT`, `Comic Ink Outline`, `CRT Trinitron`, `Night-Vision Recon`, `Matrix Ops LUT`, `PS2 + Amber LUT`) with live Split A/B wipe and intensity/pixelation controls.
2. **Lighting & PCF Shadows:** 6 hot-swappable atmospheric rigs (`Golden Bridge`, `Brimstone Invasion`, `Moonlit Spec-Ops`, `High-Noon Desert`, `Overcast Steel`, `Studio Turntable`) with `2048x2048` 9-tap PCF shadows and 4 flickering point lights.
3. **8K Fire, Smoke & Sparks (`FX`):** Curl-vortex turbulence, thermal buoyancy, ground-bouncing sparks, O(N) 16-bin camera-depth radix sort in Blood, and 1-draw-call instanced WebGL2 Premultiplied Alpha soft particles with depth-buffer contact fade and dual-octave FBM edge erosion.
4. **AI-to-Baku PS2 3D Models:** Decimated hard-surface rigs (`marine_rifleman.glb` 3,020 tris, `light_tank.glb` 3,998 tris, `hellbrute.glb` 4,198 tris, `assault_rifle.glb` 900 tris, `demon_cleaver.glb` 900 tris, `bridge_pillar.glb` 188 tris) with zero degenerate faces and a 360-degree wireframe turntable inspector.
5. **22.05 kHz Procedural PCM Audio:** 6 zero-asset 16-bit mono PCM waveforms synthesized directly in Blood linear memory (`rifle_burst`, `cannon_boom`, `cleaver_hit`, `airstrike_siren`, `demon_roar`, `ui_click`).
6. **Multi-Slice Host:** Swap live between `01 Overpass RTS` (C&C lane micro with squad selection, attack-move, focus-fire, and HE airstrikes) and `02 Canyon Tank Blitz` (WASD armored hull + cursor turret + recoil + continuous fire/smoke columns) while retaining your active shader, lighting rig, and look-dev ratings.

---

Created by Wynter Jones (https://wynter.ai)
