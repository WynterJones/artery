# Artery Engine & 6-Pipeline Technical Reference

Complete architecture, zero-import `wasm32` ABI, 8,192-particle fire and volumetric smoke solver, Baku Blender 5.3 PS2 GLB model budget, 3D `.cube` LUT pipeline, and CLI reference for Artery (`https://artery.wynter.ai`).

## 1. Workspace Layout & Build Targets

| Path | Crate / Layer | Responsibility |
| --- | --- | --- |
| `core/src/math.blood` | `artery_core` | Q16.16 fixed-point math (`ONE = 65536`), 64-bit integer Newton `sqrt`, 4096-step parabolic `sin`/`cos`, xorshift32 PRNG, 3-octave 2D FBM noise |
| `core/src/arena.blood` | `artery_core` | Generational `HandlePool` (`Handle { index, gen }`) with O(1) free-list recycling and stale-handle rejection |
| `core/src/spatial.blood` | `artery_core` | Median-split AABB/triangle `BvhTree` with Moller-Trumbore raycasting, `earcut_2d` polygon triangulation, `extrude_poly_3d` runtime mesh builder |
| `core/src/particles.blood` | `artery_core` | Preallocated 8,192-particle & 32-emitter zero-GC solver, 3D curl turbulence, spark bounce, O(N) 16-bin camera-depth radix sort |
| `core/src/lut_sfx.blood` | `artery_core` | Five `16x16x16` `.cube` 3D LUT generators (WebGL2 `RGBA8` + Adobe `.cube` text) and six 22,050 Hz procedural PCM/RIFF WAV game sound synthesizers |
| `core/src/slices.blood` | `artery_core` | Deterministic 60 Hz multi-slice host running Slice 01 (`Sector 04 Overpass RTS`) and Slice 02 (`Iron Canyon Tank Blitz`) with FNV-1a world state checksums |
| `wasm/src/lib.blood` | `artery_wasm` | `wasm32-unknown-unknown` C-ABI cdylib (`93.0 KB`, `IMPORTS: []`) exporting 35 symbols for zero-copy WebGL2 and WebAudio integration |
| `cli/src/main.blood` | `artery_cli` | Native CLI binary (`artery status`, `verify`, `lut`, `sfx`, `new`) |
| `pipelines/` | Asset Baker | `model-ps2.mjs`, `baku-ps2-characters.js`, and `baku-ps2-weapons.js` for turning AI 3D sculpts into clean PS2 `.glb` rigs in headless Blender 5.3 |
| `studio/` | WebGL2 Workbench | 6-pipeline look-dev UI + multi-pass WebGL2 renderer (live at `/studio/`) |

### Build Commands

```sh
just verify   # blood check + blood lint (0 findings) + blood test (7/7) + artery verify
just build    # builds dist/artery (~/.local/bin/artery), studio/assets/artery.wasm, and site/
just studio   # serves Artery Studio locally on port 4888
```

## 2. Zero-Import WebAssembly ABI (`artery.wasm`)

`artery.wasm` compiles with `--target wasm32-unknown-unknown --emit cdylib --release --opt s` and requires **zero** JavaScript host imports (`WebAssembly.instantiate(bytes, {})`). `u64` world handles cross the boundary as JavaScript `BigInt` values, while slice parameters lower to `(ptr: i32, len: i32)`.

| Exported Symbol | WASM Signature | Stride / Behavior |
| --- | --- | --- |
| `artery_create(seed, slice_id)` | `(i32, i32) -> i64` | Allocates an `EngineWorld` + pre-warmed 8K `ParticleSystem` on the Blood heap and returns its `BigInt` handle |
| `artery_step(h)` | `(i64) -> void` | Advances one deterministic `1/60s` Q16.16 simulation tick (AI targeting, bursts, projectiles, vehicle drift, soft collision) |
| `artery_checksum(h)` | `(i64) -> i32` | Returns deterministic 32-bit FNV-1a world hash (`1251120570` on RTS, `589454302` on Blitz) |
| `artery_copy_units(h, ptr, cap)` | `(i64, i32, i32) -> i32` | Writes `16 floats/unit`: `[id, team, kind, alive, x, z, yaw, turretYaw, hp, maxHp, animState, animT, recoil, flash, selected, targetIdx]` |
| `artery_copy_projs(h, ptr, cap)` | `(i64, i32, i32) -> i32` | Writes `8 floats/projectile`: `[kind, x, y, z, vx, vy, vz, lifeTicks]` |
| `artery_copy_events(h, ptr, cap)` | `(i64, i32, i32) -> i32` | Writes `8 floats/event`: `[kind, x0, y0, z0, x1, y1, z1, val]` for dynamic lights, tracers, damage popups, and WebAudio triggers |
| `artery_vfx_step(h, dt)` | `(i64, f32) -> void` | Steps emitters, damaged-tank smoke/fire, projectile trails, and up to `8,192` particles at variable display refresh rate without altering gameplay RNG |
| `artery_vfx_pack(h, cx, cy, cz, ptr, cap)` | `(i64, f32, f32, f32, i32, i32) -> i32` | Runs O(N) 16-bin camera-depth radix sort and writes `12 floats/particle` (`48 B`) ready for `gl.bufferSubData` |
| `artery_vfx_spawn_preset(h, id, x, y, z)` | `(i64, i32, f32, f32, f32) -> void` | Spawns any of the 8 built-in FX presets (`0` Ordnance Blast .. `7` 6,000-Particle Benchmark) at world `(x, y, z)` |
| `artery_fill_lut3d(preset, ptr, len)` | `(i32, i32, i32) -> i32` | Fills `16 x 16 x 16 x 4 = 16,384` RGBA floats for WebGL2 `texImage3D(TEXTURE_3D)` |
| `artery_synth_sfx(id, ptr, len)` | `(i32, i32, i32) -> i32` | Synthesizes mono `22,050 Hz` `Float32` PCM audio directly into linear memory for WebAudio `AudioBuffer` |
| `artery_extrude_poly(...)` | `(i32, i32, f32, f32, f32, i32, i32) -> i32` | Triangulates any 2D polygon via Earcut and extrudes a 3D mesh (`[px,py,pz, nx,ny,nz, u,v]` per vertex) |

## 3. 8,192-Particle Fire, Volumetric Smoke & Soft-Depth Pipeline

1. **Zero-GC Blood Pool + O(N) 16-Bin Radix Sort (`0.30 ms`):** `ParticleSystem` preallocates `8,192` slots once at boot, expires dead particles via O(1) swap-remove, and buckets volumetric smoke into 15 back-to-front camera-distance bins (`0..14`) while placing incandescent sparks, embers, and plasma cores in bin `15`.
2. **Boot-Baked 256x256 4-Channel Noise & Normal Atlas:** On startup, WebGL2 bakes one tileable `RGBA8` texture where `R` stores 4-octave periodic FBM billow density, `G` stores 2-octave inverted Worley cellular flame tongues, and `B,A` store finite-difference puff surface normals.
3. **Per-Vertex Point-Light & Mie Evaluation:** Barrel fire lights, dynamic explosion flashes, distance fog, and sun Mie backscatter evaluate per-vertex in `UBER_PART_VS` (4 vertices per quad instead of millions of overlapping pixels), cutting fragment shader cost by over 70%.
4. **Feedback-Free Soft Particles & Unified Premultiplied Alpha:** After opaque rigs render, `gl.blitFramebuffer` copies `DEPTH_BUFFER_BIT` into `sceneDepthCopyTex` so particles fade smoothly near asphalt, barriers, and armor. One `gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)` instanced draw call renders both glowing Planck blackbody fire and 3D-lit dark cauliflower smoke.

## 4. AI Sculpt -> Baku Blender 5.3 PS2 3D Model & Weapon Pipeline

| Asset | Source Pipeline | Triangles | GLB Size | GPU Vertex Skinning Rig |
| --- | --- | --- | --- | --- |
| `tank.glb` (M41 Bulldog) | Hunyuan3D-2.1 -> Baku Weld + Box UV | 3,800 | 365.8 KB | `uRigType=3`: 360-deg independent turret yaw + 90mm barrel slide & hull recoil rock |
| `marine.glb` (Armored Rifleman) | Hunyuan3D-2.1 -> Baku Silhouette UV | 3,643 | 224.2 KB | `uRigType=1`: Bipedal hip/knee run cycle, waist lean, 2-handed rifle shoulder/foregrip pose |
| `assault_rifle.glb` (SCAR-H/M203) | Baku Blender 5.3 Hard-Surface | 1,952 | 260.6 KB | `uRigType=4`: Locked to Marine hands + glowing green EOTech lens & AN/PEQ red laser rail |
| `hellbrute.glb` (Demon Warrior) | Hunyuan3D-2.1 -> Baku Silhouette UV | 4,198 | 244.4 KB | `uRigType=2`: Heavy stride, waist twist, overhead 2-stage melee cleave, pulsing magma veins |
| `hell_cleaver.glb` (2.05m Great-Axe) | Baku Blender 5.3 Profile Extrusion | 972 | 243.0 KB | `uRigType=5`: Locked to Hellbrute right clawed fist through full windup and down-cleave arc |
| `military_bridge.glb` (Overpass) | Baku Blender 5.3 Modular Kit | 4,096 | 409.9 KB | `uRigType=0`: Cracked highway deck, jersey barriers, steel gantry, HESCO bunkers, hell spires |

## 5. 10 Post-Process Shaders & 3D `.cube` LUTs

- `01` **PS2 Golden Era** (`0.78x` Linear, LUT 0 Golden): Sub-pixel GS accumulation ghosting + warm bloom + 4x4 Bayer dither
- `02` **Clean WebGL2 Baseline** (`1.00x` Linear, Reference): Directional luma FXAA + neutral filmic tone map
- `03` **Killzone Bleach-Bypass** (`0.90x` Linear, LUT 1 Silver): Chromatic aberration + silver retention LUT + animated 35mm grain
- `04` **Tactical Cel-Ink** (`1.00x` Linear): 3-band surface toon quantization + linearized-depth & luma Sobel ink
- `05` **Retro 240p Vertex-Dither** (`0.40x` Nearest): Clip-space vertex grid snapping + 15-bit RGB555 ordered Bayer dither
- `06` **Sony PVM Trinitron CRT** (`0.68x` Linear, LUT 0 Golden): Barrel curvature + RGB aperture-grille phosphor triads + scanlines
- `07` **Grimdark Hellfire** (`0.95x` Linear, LUT 2 Hellfire): Cold moonlight steel shadows vs high-bloom molten ember reds
- `08` **Valkyria Ink Cross-Hatch** (`1.00x` Linear): Warm canvas paper tint + dual-angle shadow hatching + sepia ink
- `09` **Blood & Ember Noir** (`0.96x` Linear, LUT 3 Noir): Crushed monochrome B&W isolating only gunfire, lasers, and magma
- `10` **Military NVG / Hot-FLIR** (`0.82x` Linear, LUT 4 NVG/FLIR): Phosphor green tube vignette + white-hot thermal demon targets

## 6. Hosting & CSP Requirements

Static hosts serving `artery.wasm` must allow WebAssembly compilation via `'wasm-unsafe-eval'` in `Content-Security-Policy`:

```text
Content-Security-Policy: default-src 'self'; script-src 'self' 'wasm-unsafe-eval' https://stats.wynter.ai https://wynter.ai;
```

---

Created by Wynter Jones (https://wynter.ai) · Support: wynter@monetizedesign.com
