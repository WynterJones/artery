# Artery

<p align="center">
  <img src="studio/assets/brand/artery-logo-transparent.png" alt="Artery" width="380">
</p>

**Artery** is a Bloodlang 2D and 3D browser & native game engine, look-dev shader/asset pipeline workbench, and multi-slice game framework.

Simulation, fixed-point math, generational arenas, BVH raycasting, 2D-to-3D polygon extrusion, an **8,192-particle zero-GC curl-vortex fire/smoke/sparks solver**, 16×16×16 `.cube` 3D color-grading LUT generation, and 22,050 Hz procedural PCM audio synthesis all compile to a **zero-import `106 KB` WebAssembly module (`artery.wasm`)** and a **native CLI (`artery`)** with bit-identical simulation checksums.

## Architecture & Six Engine Pipelines

| Crate / Module | Responsibility |
| --- | --- |
| `core/` (`artery_core`) | Q16.16 deterministic math & trig LUT (`math.blood`), generational `HandlePool` (`arena.blood`), triangle/AABB `BVH` raycasting & Earcut 2D→3D polygon mesh extrusion (`spatial.blood`), **8,192-particle zero-GC curl-vortex & O(N) 16-bin radix depth solver (`particles.blood`)**, 16×16×16 `.cube` 3D LUTs & 22.05 kHz procedural PCM/WAV SFX synthesizer (`lut_sfx.blood`), **branching dialogue state machine & 5-archetype character codec voice-blip PCM synthesizer (`dialogue.blood`)**, and multi-slice 60 Hz game host (`slices.blood`). |
| `wasm/` (`artery_wasm`) | Zero-import flat C/WASM ABI (`wasm32-unknown-unknown`, `IMPORTS: []`) driving WebGL2 and WebAudio via preallocated `Float32Array` snapshots with zero per-frame GC (`~0.30 ms` for 4,000+ particles). |
| `cli/` (`artery`) | Native Blood systems CLI (`artery status`, `artery verify`, `artery lut`, `artery sfx`, `artery new`). |
| `pipelines/` | **Game Polish Stack:** (1) `artery-tex-prep` (Go Voronoi edge-bleed UV albedo + multi-scale Sobel normal map + exact silhouette `bbox`), (2) `artery-sculpt-3d` (Go zero-API anatomical medial-axis SDF 3D sculptor for beasts, casters & 3D dorsal-winged bosses) + `model-ps2.mjs` (Replicate Trellis / Hunyuan3D + headless Blender 5.3 `baku` PS2 decimation & QA preview), (3) `baku-warbridge.js` (monumental `72m × 20.4m` 4-lane war bridge & recessed-tunnel fortresses with zero open-air pop-in), (4) `sdk/artery-anim.js` (9-rig GPU procedural skeletal animation + 24-facet textured 3D cylindrical casino drums), (5) `artery-ui-pack --audit` (emblem and texture atlas packer, plus a check that keeps web-page chrome out of game screens), (6) **`artery-dialogue-pack` + `sdk/artery-dialogue.js` (1-request WebP portrait strip packer, static DAG dialogue graph & console copy budget verifier, dual-portrait CRT codec choices, and non-blocking tactical radio barks)**, (7) `artery-sfx-pack` + `artery-vo-pack` + `sdk/artery-audio.js` (warm-EQ Howler spatial WebAudio foley + ElevenLabs acted character voiceovers), and (8) `artery-figure` + `sdk/artery-figure.js` (one picture to a 65-bone character with moves and hit times for Three.js games, built with [Bloodlathe](https://github.com/Sstobo/bloodlathe)). |
| `studio/` | Browser WebGL2 look-dev workbench (**Artery Studio**) with live FPS / `1% low` / particle-count / draw-call / triangle HUD, 10 Shader + Blood 3D LUT presets (`A/B Wipe` + `Like`/`Skip`), 5 Lighting Rigs, **8 Fire/Smoke/Particle FX presets & 6K stress benchmark** (GPU-baked 4-channel FBM+Worley+Normal atlas, soft-depth fade, premultiplied blackbody fire → 3D-lit smoke, and velocity-stretched ballistic sparks in 1 instanced draw call), 360° 3D Model + Wireframe Turntable, Blood PCM Soundboard, and Vertical Slice switching. |

## Playable Vertical Slices Included

1. **`01 · Sector 04 Overpass` (`overpass_rts`)** — Command & Conquer combined-arms lane micro: `1 M41 Bulldog Light Tank` + `3 SCAR-H Armored Marines` (with AN/PEQ red targeting lasers) vs `4 Molten-Axe Hellbrutes` across a burning military overpass (`1/2/3` squad select, drag box-select, right-click kite/focus, `Q` HE airstrike).
2. **`02 · Iron Canyon Blitz` (`canyon_blitz`)** — Direct 3rd-person PS2 armored tank action inside a basalt canyon extruded at boot by `artery.wasm` (`WASD` throttle/steer, `Shift` turbine nitro drift, `360°` mouse-aimed 90mm cannon, `Q` artillery salvo).
3. **`03 · Obsidian Rift`** — Action RPG: 3-hit combo, dodge and nova.
4. **`04 · Bridge Breach`** — First-person shooter: mouse look, right click to aim, reload and grenades.
5. **`05 · Gorge Runner`** — Side-scroller: run, jump, shoot and slam.

## Concept Art to Game Screen

Paint the whole screen first, then build it from layers cut out of the painting.

```bash
artery-art init                                             # start the game's art catalog
artery-art concept raid "bag the evidence" --shot live.png  # paint the screen over a real screenshot
artery-art layers                                           # split it into aligned layers with Nano Banana 3
artery-art cut                                              # lift parts out of those layers, or repaint them
artery-art pack                                             # transparent WebP kit + CSS + JS map
artery-art compare raid live.png                            # concept beside the running game
artery-art check                                            # build gate
```

The full loop is in [`_PLANS/CONCEPT_TO_SCREEN.md`](_PLANS/CONCEPT_TO_SCREEN.md). `artery-sdk init` adds it to every new game.

## Two Engines

Every new game draws with one of these, and `artery-sdk check` refuses any other renderer.

- **3D:** `sdk/artery-engine3d.js`, built on Three.js. [Try it live](https://artery.wynter.ai/3d-engine/) or read [the guide](docs/render/3d-engine.md).
- **2D:** `sdk/artery-engine2d.js`. [Try it live](https://artery.wynter.ai/2d-engine/) or read [the guide](docs/render/2d-engine.md).

[`docs/start/engines.md`](docs/start/engines.md) helps you pick. [`_PLANS/ENGINE_GAPS.md`](_PLANS/ENGINE_GAPS.md) lists what the engines still need before the last two older games move onto them.

## 2D Games

`sdk/artery-2d.js` plays a packed scene with parallax, sprites, a camera and platforms. `demos/pier-walk` is the full example and runs on the homepage.

## Start from a game that works

```sh
artery-sdk init --dir ./my-game --slug my-game --title "My Game" --3d   # or --2d
```

`--3d` gives you a first-person game with guards, a pistol, a flashlight and lanterns that cast shadows. `--2d` gives you a side-scroller with lamps, shadows, water, weather and guards. Both have menus, saves, sound, touch buttons and tests that play them to the end.

## Docs

The docs at [artery.wynter.ai/docs](https://artery.wynter.ai/docs/) are the markdown files in `docs/`. `docs/nav.json` sets their categories and order. Edit an article, run `just site`, then `just verify`, which fails when a WASM export, SDK file or tool isn't covered or a link is broken.

## Quick Start

```bash
# Run Blood typecheck, static lint, unit tests, and native <-> WASM checksum verification
just verify

# Rebuild native `artery` CLI and `studio/assets/artery.wasm`
just build

# Launch Artery Studio locally on http://localhost:4888
just studio
```

## CLI Commands

```bash
artery status                         # Show engine crates, 5 pipelines, and slices
artery verify                         # Verify deterministic RTS & Blitz state hashes, BVH, LUT & WAV
artery lut 0 dist/ps2-golden.cube     # Export a 16x16x16 3D .cube color-grading LUT
artery sfx 1 dist/cannon-90mm.wav     # Synthesize a 16-bit 22.05 kHz procedural .wav game SFX
artery new mech-bridge "Mech Bridge"  # Scaffold a new vertical slice manifest
```
