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
| `core/src/dialogue.blood` | `artery_core` | Deterministic zero-allocation branching `DialogueMachine` (flag conditions, once-only latches, bark cooldowns, state checksum) + 5-archetype 22,050 Hz character codec voice-blip PCM synthesizer |
| `core/src/slices.blood` | `artery_core` | Deterministic 60 Hz multi-slice host running Slice 01 (`Sector 04 Overpass RTS`) and Slice 02 (`Iron Canyon Tank Blitz`) with FNV-1a world state checksums |
| `wasm/src/lib.blood` | `artery_wasm` | `wasm32-unknown-unknown` C-ABI cdylib (`IMPORTS: []`) exporting 37 symbols for zero-copy WebGL2 and WebAudio integration |
| `cli/src/main.blood` | `artery_cli` | Native CLI binary (`artery status`, `verify`, `lut`, `sfx`, `new`) |
| `pipelines/` | Asset Pipelines | **`artery-art` (concept art to game screen: paints the screen, recreates each HUD plate, popup, icon, character and background as a transparent layer, packs a 9-sliced WebP kit, and fails the build on any screen with no concept)**, `artery-tex-prep` (Go UV edge-bleed + Sobel normal baker), `artery-sculpt-3d` (Go anatomical medial-axis 3D SDF sculptor), `model-ps2.mjs` + `baku-warbridge.js` (Blender 5.3 PS2 character, monster & 72m 4-lane war-bridge baker), `artery-ui-pack --audit` (Zero-Web-UI console chrome packer & linter), `artery-dialogue-pack` (WebP portrait strip & static DAG dialogue compiler), `artery-sfx-pack` & `artery-vo-pack` |
| `site/src/` | Reusable Runtime | `artery-anim.js` (9-rig GPU procedural skeletal skinning + 24-facet textured 3D casino drums), `artery-ui.js` (diegetic console chrome, 4-lane radar, `ArteryCutsceneDirector`, `resolveActorHullCollisions`), `artery-dialogue.js` (`ArteryDialogueDirector` dual-portrait codec & live combat barks), `artery-audio.js` (`ArteryAudioDirector`) |
| `studio/` | WebGL2 Workbench | 7-tab pipeline look-dev UI + multi-pass WebGL2 renderer (live at `/studio/`) |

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
| `artery_synth_codec_blip(voice, ptr, len)` | `(i32, i32, i32) -> i32` | Synthesizes 5 distinct `22,050 Hz` character voice-blip & radio-squelch formants (`Command Brass`, `Tank Intercom`, `Hell Overlord`, `Arcane Coven`, `PTT Squelch`) |
| `artery_extrude_poly(...)` | `(i32, i32, f32, f32, f32, i32, i32) -> i32` | Triangulates any 2D polygon via Earcut and extrudes a 3D mesh (`[px,py,pz, nx,ny,nz, u,v]` per vertex) |

## 3. 8,192-Particle Fire, Volumetric Smoke & Soft-Depth Pipeline

1. **Zero-GC Blood Pool + O(N) 16-Bin Radix Sort (`0.30 ms`):** `ParticleSystem` preallocates `8,192` slots once at boot, expires dead particles via O(1) swap-remove, and buckets volumetric smoke into 15 back-to-front camera-distance bins (`0..14`) while placing incandescent sparks, embers, and plasma cores in bin `15`.
2. **Boot-Baked 256x256 4-Channel Noise & Normal Atlas:** On startup, WebGL2 bakes one tileable `RGBA8` texture where `R` stores 4-octave periodic FBM billow density, `G` stores 2-octave inverted Worley cellular flame tongues, and `B,A` store finite-difference puff surface normals.
3. **Per-Vertex Point-Light & Mie Evaluation:** Barrel fire lights, dynamic explosion flashes, distance fog, and sun Mie backscatter evaluate per-vertex in `UBER_PART_VS` (4 vertices per quad instead of millions of overlapping pixels), cutting fragment shader cost by over 70%.
4. **Feedback-Free Soft Particles & Unified Premultiplied Alpha:** After opaque rigs render, `gl.blitFramebuffer` copies `DEPTH_BUFFER_BIT` into `sceneDepthCopyTex` so particles fade smoothly near asphalt, barriers, and armor. One `gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)` instanced draw call renders both glowing Planck blackbody fire and 3D-lit dark cauliflower smoke.

## 4. AI Sculpt -> Baku Blender 5.3 PS2 3D Model & Weapon Pipeline

| Asset | Source Pipeline | Triangles | GLB Size | GPU Vertex Skinning Rig |
| --- | --- | --- | --- | --- |
| `tank.glb` (M41 Bulldog) | Hunyuan3D-2.1 -> Baku Weld + Box UV | 3,800 | 365.8 KB | `uRigType=3`: 360-deg independent turret yaw + 90mm barrel slide + suspension rock + 3-pass elliptical hull collision |
| `marine.glb` (Armored Rifleman) | Hunyuan3D-2.1 -> `artery-rig-bake` | 3,643 | 224.2 KB | `uRigType=1`: Topological Dual-Quaternion leg/spine weights, 2-joint hip + trailing-knee sprint, crouched burst-fire stance, and 2-Bone Analytical Arm IK |
| `assault_rifle.glb` (SCAR-H/M203) | Baku Blender 5.3 Hard-Surface | 1,952 | 260.6 KB | `uRigType=4`: Locked to Marine right-hand grip socket with two-handed off-hand foregrip IK, bolt recoil, and AN/PEQ red laser |
| `hellbrute.glb` (Armored Minotaur) | Hunyuan3D-2.1 -> `artery-rig-bake` | 4,198 | 244.4 KB | `uRigType=2`: Topological Dual-Quaternion torso twist, heavy cloven stomp, overhead 2-stage great-axe cleave, pulsing magma veins |
| `gore_stalker.glb` (Hellhound Beast) | `artery-tex-prep` + `artery-sculpt-3d` -> Baku 5.3 | 3,200 | 118.0 KB | `uRigType=6`: Predatory bounding gallop, spine coil/extension, ferocious aerial pounce-bite lunge |
| `demon_warlock.glb` (Abyssal Caster) | `artery-tex-prep` + `artery-sculpt-3d` -> Baku 5.3 | 3,500 | 125.0 KB | `uRigType=7`: Levitating occult hover, sinusoidal billowing dark robes, dual-arm Hellfire Bolt cast |
| `arch_demon.glb` (Winged Overlord) | `artery-tex-prep` + `artery-sculpt-3d` -> Baku 5.3 | 4,400 | 160.0 KB | `uRigType=8`: True 3D beating dorsal bat-wings (`3.62m` span), cloven boss stride, dual-arm shockwave slam |
| `hell_cleaver.glb` (2.05m Great-Axe) | Baku Blender 5.3 Profile Extrusion | 972 | 243.0 KB | `uRigType=5`: Locked to Hellbrute right clawed fist through full windup and down-cleave arc |
| `military_bridge.glb` + Fortresses | `baku-warbridge.js` (Blender 5.3) | 9,480 | 1.96 MB | `uRigType=0`: Monumental `72m x 20.4m` 4-lane war bridge + `8m`-deep recessed spawn tunnels (zero open-air pop-in) |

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

## 6. Diegetic Console Dialogue & Tactical Codec Pipeline

Artery ships a full zero-web-UI dialogue stack across Bloodlang, Go, and WebGL2/WebAudio:

1. **Bloodlang Core (`core/src/dialogue.blood`):** Zero-allocation `DialogueMachine` evaluating conditional `req_flag` / `set_flag` branches, once-only scene latches, non-blocking bark cooldowns, and FNV-1a checksums, plus `synth_codec_blip_f32` generating 5 character voice formants at `22,050 Hz` (`132 Hz` Command Brass, `234 Hz` CVC Tank Intercom, `86 Hz` Sub-Bass Overlord, `368 Hz` Arcane Fifth, and PTT Radio Squelch).
2. **Go Portrait Atlas & DAG Verifier (`artery-dialogue-pack`):** Packs painted 1:1 character portraits into a single crisp WebP strip (`portraits-atlas.webp`), statically verifies every dialogue graph (speaker IDs, zero orphan nodes, acyclic termination within 32 hops, 168-char console box budgets, zero semicolons, zero AI buzzwords), and emits `dialogue-data.js`.
3. **Zero-Web-UI Console Runtime (`artery-dialogue.js`):** Chamfered war-brass & cast-iron Dual-Portrait CRT Codec (`playScene`) with live voice VU bars, vowel-inflected formant blips, 3D battlefield camera focus (`camFocus`), `[1]`/`[2]` tactical choice blades triggering deterministic Bloodlang gameplay rewards, and non-blocking mid-battle Picture-in-Picture radio barks (`triggerBark`).

## 7. Hosting & CSP Requirements

Static hosts serving `artery.wasm` must allow WebAssembly compilation via `'wasm-unsafe-eval'` in `Content-Security-Policy`:

```text
Content-Security-Policy: default-src 'self'; script-src 'self' 'wasm-unsafe-eval' https://stats.wynter.ai https://wynter.ai;
```

## 8. HTML Panels in the Scene (`artery-html.js`)

`ArteryHtmlPanel` takes an element you already have on the page and draws it on a quad in the WebGL2 scene with HTML-in-Canvas. It's still real DOM, so players click its buttons, type in its fields, select its text and tab through it right where it's drawn.

- **Cost:** The texture is allocated once and uploads again only when the element repaints, the canvas resizes, or a lost WebGL context comes back. An idle panel makes 0 uploads.
- **Fallback:** The panel needs HTML-in-Canvas (checked on Chrome 159). In a browser without it, `panel.supported` is `false`, nothing is moved, and your element stays a normal overlay with the same markup. The same goes for an element bigger than one texture (`MAX_TEXTURE_SIZE`, counted in backing-store pixels) and for one the browser hasn't painted after 2 seconds on screen: it's put back where it was as a normal overlay, and `panel.reason` reads `too-large` or `no-snapshot`.
- **Hidden and out of view:** When a panel faces away from the camera, its controls leave hit testing and the tab order until it's back in view. A panel that's partly behind the camera is still drawn, but the browser can't hit-test it there, so its controls rest until all 4 corners are in front again. Hide the element with `hidden`, `display: none` or `visibility: hidden` and the next frame draws nothing. Show it and it's back. Two cases need a hand, because the browser raises no event for them: a stylesheet rule that sets `visibility: hidden` from state outside the element (a class on `body`, say), and a `visibility` transition with a delay. Call `panel.invalidate()` once the element is hidden.
- **Lost WebGL context:** A canvas with no context can't draw anything, so the panel puts the element back in your overlay as plain DOM. Focus and typed text come with it, and `panel.inScene` reads `false`. When the context is restored, the element goes back into the scene and a field that had focus gets it back. The browser only restores a context when your `webglcontextlost` handler calls `event.preventDefault()`. Skip that and the element just stays a working overlay. Pass `onChange(panel)` to hear when any of this happens, which is also how a render-on-demand host knows to draw again. That kind of host should keep drawing while `panel.state` is `pending`, because the 2 seconds above are counted in frames you draw.
- **Moving the element yourself:** Call `panel.dispose()` first. If other code takes the element out of the canvas anyway (your own flat mode, a framework re-ordering its nodes), the panel lets go of it. The element stays where it was put with its controls working, nothing is drawn any more, and `panel.reason` reads `detached`. Make a new `ArteryHtmlPanel` when it should go back into the scene.

```js
import { ArteryHtmlPanel, writeArteryPanelMvp } from './src/artery-html.js';

const panel = new ArteryHtmlPanel(gl, document.getElementById('terminal'));
const mvp = new Float32Array(16);

// Without preventDefault() the browser never hands a lost context back.
canvas.addEventListener('webglcontextlost', (event) => event.preventDefault());
// Rebuild your own programs and buffers here. The panel rebuilds its own.
canvas.addEventListener('webglcontextrestored', () => buildScene());

function frame() {
  requestAnimationFrame(frame);
  if (gl.isContextLost()) return;  // the element is a plain overlay until the context is back
  // view-projection, then x, y, z, yaw, width and height in world units
  writeArteryPanelMvp(mvp, viewProjection, 0, 1.4, 0, yaw, 4.3, 2.8);
  panel.update(mvp);  // asks for a repaint when one is due and keeps clicks lined up
  drawScene();
  panel.draw();       // skips itself in the fallback and while the element is hidden
}
```

Live demo: https://artery.wynter.ai/studio/lab/html-panel/ (add `?panel=flat` to see the fallback).

## 9. 16-Bit Console Boot Cards, ⌘W Tab-Close Shield & Standalone Desktop Packager

- **16-Bit SNES / SEGA Power-On Title Cards (`artery-boot-cards.js`):** Every Artery game plays a 60 FPS `480×270` CRT bumper sequence (`WYNTER.AI` Mode-7 raster-interlace & SPC700 bell arpeggio → `POWERED BY ARTERY` chromatic speed-ribbons, cyber-heart pulse & 2-chord FM synth choir) while WASM and 3D GLBs stream concurrently behind the curtain. Wynter.ai Pro and Standalone Desktop App users can toggle `skipBootCards` on in Game Settings for 0ms fast-boot bypass, or replay the sequence anytime.
- **Safe WASD Controls & `⌘W` Tab-Close Shield (`artery-input.js` → `ArteryTabGuard`):** Arms an active-gameplay `beforeunload` shield against accidental `⌘+W` / `Ctrl+W` / `⌘+R` browser tab exits, blocks Mouse Back/Forward buttons (3 & 4) and two-finger horizontal swipe-back (`overscroll-behavior: none`), flushes macOS `Meta` swallowed-`keyup` latches, defaults Crouch to `[C]` instead of `ControlLeft` next to `⌘`, and locks system chords in Fullscreen via `navigator.keyboard.lock(...)` (`[F11]`).
- **Standalone Native Desktop & Portable Offline Packager (`artery-standalone` Go CLI):** Packages any Artery or static web game (`--site <dir>`) into a Developer ID signed Universal (`arm64` + `x86_64`) native macOS `.app` + `.zip` (in-process `127.0.0.1` loopback server, durable `~/Library/Application Support/Artery/<slug>/localStorage.json` saves, frame-0 unlocked console boot audio, and zero `⌘+W` menu close bindings) plus a cross-platform Windows/Linux Portable `.zip`:

```bash
./dist/artery-standalone pack \
  --site /path/to/game/site \
  --name "BLACKWARD" \
  --slug "blackward" \
  --icon /path/to/icon-512.png \
  --out dist/standalone \
  --upload-cdn
```

## 10. Game Juice Director & Built-In Genre Loops (`artery-juice.js`, `artery-loops.js`)

- **Zero-GC Game Juice & Forgiving Feel (`ArteryJuiceDirector`):** Ships platform ledge coyote time (`130 ms`), stealth detection coyote grace (`1,350 ms` + `1.85x` cover decay), an 8-slot action/jump/reload/cuff input ring-buffer (`150 ms`), variable short-hop jump-cut with `0.48x` apex hang-time, `0.28 m` ledge corner-nudge, `3.2 deg` soft aim-assist / bullet magnetism, `35-55 ms` impact hit-stop freeze frames, damped harmonic camera kick, white-hot delayed-drain trauma bars, near-miss graze awards, and zero-scroll Arcade Grade Medallion crests (`S / A / B / C / KIA`).
- **Built-In Genre Loop Controllers (`artery-loops.js`):**
  - `ArteryRpgLoop` (`03 Dungeon RPG` at `/studio/?slice=2`): 3-hit buffered melee/carbine cleave combo, i-frame dodge roll, golden Relic Chests, and automatic level-up boons.
  - `ArteryFpsLoop` (`04 Tactical FPS` at `/studio/?slice=3`): 1st-person helmet-cam with head-bob & strafe roll, 3D `SCAR-H / M203` viewmodel recoil, `3.4 deg` bullet magnetism, dynamic spread crosshair, and headshot crits.
  - `ArterySideScrollerLoop` (`05 2.5D Side-Scroller` at `/studio/?slice=4`): stepped 3D platforms, coyote jump + input buffer + corner-nudge, horizontal run-and-gun bursts, and head-stomp bounce combos.

---

Created by Wynter Jones (https://wynter.ai) · Support: wynter@monetizedesign.com

## 11. Art to Game & the 2D Stage (`artery-art`, `artery-2d.js`)

Paint a whole screen, split it into aligned layers, then play it. The same kit feeds a 2D scene or the HUD, popups and characters of a 3D game.

```sh
artery-art concept pier "cross the dock"   # paint the whole screen
artery-art layers pier                     # split it with Nano Banana 3
artery-art pack                            # hashed WebP + CSS + ART and SCENES
artery-sdk init --dir ./my-game --slug my-game --title "My Game" --2d
```

- **Split:** name the layers under `kit.scenes` in `_PLANS/game-art.json`. The first is the opaque background with everything else painted out. It uses `GEMINI_API_KEY`, or `REPLICATE_API_TOKEN` when Gemini has no credit. Pass `--via` to choose.
- **Match check:** each layer is measured against the painting. Small drift is corrected. A redrawn layer is turned away, and the next run only pays for the ones still missing.
- **Lift parts for free:** give a part `"layer": "title/ward"` and a `box`, and `cut` crops it from that layer.
- **`ArteryStage2D`:** parallax layers, sprite poses, a following camera, camera bounds, pointer-to-world and recovery from a lost WebGL context. Each texture run is one draw call.
- **`ArteryWalker2D`:** one-way platforms with the coyote time, jump buffer and short hops from `ArteryJuiceDirector`.
