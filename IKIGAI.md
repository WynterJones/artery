# Artery — IKIGAI (Intent & Product Soul)

## One-Sentence Purpose
**Artery** is Wynter's zero-GC Bloodlang 3D game engine, asset/shader pipeline, and live look-dev workbench for building high-speed PS2-era and stylized 3D browser vertical slices.

## Why Artery Exists
- **Fast deterministic core in Blood (`0.0.23+`):** Simulation, generational `Handle` arenas, BVH raycast picking, polygon extrusion, `.cube` 3D LUTs, and procedural PCM sound synthesis run in pure Blood (native CLI `~/.local/bin/artery` + zero-import `artery.wasm`).
- **Real sculpted 3D assets instead of programmer boxes:** Automated `$0` Image -> `Hunyuan3D-2.1` high-res sculpt -> headless Blender 5.3 (`ba`) weld, decimation, Pixel-Match UV, and hard-surface weapon baking down to crisp 1k–4.2k triangle PS2 budgets.
- **Live Look-Dev Pipelines with Like/Skip Memory:** Every visual & audio pipeline (**Shaders & 3D LUTs**, **Lighting Rigs**, **3D Models Turntable/Wireframe**, **Blood Procedural SFX**, and **Vertical Slices**) lives inside one non-blocking Studio drawer where Wynter can compare A/B live at 60–120 FPS, tag `Like` / `Skip`, and carry winning presets into new game ideas.

## Architecture Pillars
1. **`pkg/artery_core` (Blood):** Generational `Handle`/`SlotArena`, deterministic Q16.16 + 3D vector/matrix math, seeded value/FBM noise, triangle/AABB **BVH** (`raycast`, `pick_sphere`, `closest_point`), 2D->3D polygon **Earcut & Extrusion**, `.cube` 3D color-grading LUT generator, procedural **PCM/WAV SFX synthesizer**, and multi-slice simulation host (*Slice 01: Sector 04 Overpass RTS*, *Slice 02: Iron Canyon Tank Blitz*).
2. **`pkg/artery_wasm` (Blood -> `wasm32-unknown-unknown`):** Zero-import flat typed-array render/audio/telemetry bridge (`artery.wasm`).
3. **`cli/` (`artery` Native Binary):** Scaffolds new vertical slices (`artery new`), generates `.cube` 3D LUTs (`artery lut`), synthesizes `.wav` SFX banks (`artery sfx`), verifies deterministic simulation hashes & asset budgets (`artery verify`), and launches Artery Studio (`artery studio`).
4. **`pipelines/` (`model-ps2.mjs` + Baku scripts):** Reusable AI-sculpt + Blender 5.3 PS2 model & weapon optimization pipeline.
5. **`studio/` (Artery Studio WebGL2 Workbench):** Live FPS/frametime/1%-low/draw-call/triangle telemetry HUD + 5-tab Pipeline Inspector (`Shaders`, `Lighting`, `Models`, `Audio`, `Slices`) with `Like`/`Skip` persistence and draggable `A/B Wipe`.
