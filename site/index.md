# Artery — Bloodlang 3D Game Engine & 6-Pipeline Look-Dev Studio

Artery is a deterministic 60 FPS 3D browser and native game engine written in Bloodlang (`0.0.23`). Most browser 3D stacks ship a 1.5 MB JavaScript bundle, allocate garbage every frame, and separate look-development from gameplay. Artery compiles Q16.16 fixed-point simulation, BVH raycasting, 2D-to-3D polygon extrusion, an 8,192-particle fire and volumetric smoke solver, `16x16x16` `.cube` 3D LUTs, and 22.05 kHz procedural PCM sound effects into one **93.0 KB zero-import WebAssembly binary** (`artery.wasm`) and a native CLI (`artery`) with bit-identical simulation frame hashes.

- **Live 3D Studio:** https://artery.wynter.ai/studio/
- **Full Technical Docs:** https://artery.wynter.ai/docs/
- **LLM Summary:** https://artery.wynter.ai/llms.txt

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
