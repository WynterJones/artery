# Artery — VERIFY (Executable Verification Contract)

## Critical Laws (Must All Pass `[x]` Before Sign-Off)

- [x] **L1 · Blood Engine Tests & Static Gates:** `blood check`, `blood lint`, and `blood test` (`11/11`) pass across `artery_core` (generational arena, Q16.16 math, BVH raycast/picking, polygon earcut/extrusion, 8K zero-GC curl-vortex particle/fire/smoke solver, `.cube` LUT generation, PCM audio synthesis, and deterministic slice simulation hashes).
- [x] **L2 · Native <-> WASM Parity & CLI Execution:** `artery.wasm` (`wasm32-unknown-unknown`) builds cleanly (`106.2 KB < 128 KB`, `0` imports), `~/.local/bin/artery status` and `~/.local/bin/artery verify` exit `0` with identical deterministic state checksums between native Blood and WASM (`rts_hash=4168139130`, `blitz_hash=589454302`).
- [x] **L3 · PS2 3D Model & Weapon Budget Audit:** Every game `.glb` in `studio/assets/models/` loads cleanly with `0` degenerate triangles and stays within PS2 budgets (`<= 4,500 tris` per unit/environment piece).
- [x] **L4 · Artery Studio 6-Pipeline Live Browser Check:** Studio boots with `0` console/network errors at `1440×900` and `375×812`, renders live `FPS` / `ms` / `pts` / `draws` / `tris` telemetry (`60 FPS`, `1% low 60` even under 4,000+ particle carpet-bombardment stress), switches cleanly across all **10 Shader + 3D LUT pipelines**, **5 Lighting rigs**, **8 Fire/Smoke/Particle FX presets**, **3D Model Turntable/Wireframe inspector**, **Blood WASM SFX synthesizer**, and **both playable Vertical Slices** (*Sector 04 Overpass RTS* & *Iron Canyon Tank Blitz*), and persists `Like` / `Skip` ratings across reload.
- [x] **L5 · Negative Leak & Taste Guard:** Zero private infrastructure hostnames, private mesh IPs, internal tool names, or unrelated client terms anywhere in tracked repo files; `never-check.mjs` (`0` issues at `1440×900` & `375×812`) and `bloodline check` (`0` hard issues across 16 widths) pass on Artery Studio.
- [x] **L6 · One Description of Space:** `pipelines/check-level.test.mjs` keeps the compiled cells unchanged when a level moves, stops shots at the furnace from both sides, lets a high throw over it, keeps sight over a low table, brings a chaser back into sight from everywhere it can stand, and agrees with the core on how close a body gets to every wall and corner.
- [x] **L7 · Saves, Replays & Time:** a save only counts as saved after the browser accepts it, a refused or damaged one is reported and recoverable, and a recording ends on the same tick with the same checksum at 30, 60 and 144 frames a second, across a pause and past the old 2,048 command limit (`check-save`, `check-replay`, `check-core-session`).
- [x] **L8 · Controls, Sound, Pixels & Frames:** no key or pad button does two jobs in one map, every first-person action has a touch button, each warning has a sound and a visible cue, packed pixel art comes back pixel for pixel, and frame health names what caused a stall (`check-input`, `check-audio`, `check-pixel`, `check-perf`).
- [x] **L9 · Every Branch Played:** `just playtest-studio` passes every branch and the live run, and is no worse than `pipelines/playtest/studio.accepted.json`.

## Needs a Person

A physical phone, headphones and someone who has never played. No script here covers those.
