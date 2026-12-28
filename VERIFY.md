# Artery — VERIFY (Executable Verification Contract)

## Critical Laws (Must All Pass `[x]` Before Sign-Off)

- [x] **L1 · Blood Engine Tests & Static Gates:** `blood check`, `blood lint`, and `blood test` pass across `artery_core` (generational arena, Q16.16 math, BVH raycast/picking, polygon earcut/extrusion, `.cube` LUT generation, PCM audio synthesis, and deterministic slice simulation hashes).
- [x] **L2 · Native <-> WASM Parity & CLI Execution:** `artery.wasm` (`wasm32-unknown-unknown`) builds cleanly (`55.7 KB < 128 KB`), `~/.local/bin/artery status` and `~/.local/bin/artery verify` exit `0` with identical deterministic state checksums between native Blood and WASM (`rts_hash=1251120570`, `blitz_hash=589454302`).
- [x] **L3 · PS2 3D Model & Weapon Budget Audit:** Every game `.glb` in `studio/assets/models/` loads cleanly with `0` degenerate triangles and stays within PS2 budgets (`<= 4,500 tris` per unit/environment piece).
- [x] **L4 · Artery Studio 5-Pipeline Live Browser Check:** Studio boots with `0` console/network errors at `1440×900` and `375×812`, renders live `FPS` / `ms` / `draws` / `tris` telemetry (`60 FPS`), switches cleanly across all **10 Shader + 3D LUT pipelines**, **5 Lighting rigs**, **3D Model Turntable/Wireframe inspector**, **Blood WASM SFX synthesizer**, and **both playable Vertical Slices** (*Sector 04 Overpass RTS* & *Iron Canyon Tank Blitz*), and persists `Like` / `Skip` ratings across reload.
- [x] **L5 · Negative Leak & Taste Guard:** Zero private infrastructure hostnames, private mesh IPs, internal tool names, or unrelated client terms anywhere in tracked repo files; `never-check.mjs` (`0` issues at `1440×900` & `375×812`) and `bloodline check` (`0` hard issues across 16 widths) pass on Artery Studio.
