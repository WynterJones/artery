# Artery — NEVER (Living Refusals & Taste Guardrails)

## Layer 1 — Global UI & Engineering Standards
- **NEVER ship horizontal page scroll (`scrollWidth > innerWidth`)** or overlapping controls at `375px`, `768px`, or `1440px`.
- **NEVER ship plain CSS/HTML text-pill logos or hand-drawn SVG lettermarks** instead of branded raster artwork (`artery-icon.png`, `artery-logo-transparent.png`); keep single-word brand wordmarks (`ARTERY`) in **one unified letter fill color** (never split mid-word).
- **NEVER use `<div onclick>` / `<span onclick>` for interactive actions** — always use semantic `<button type="button">` with visible focus rings and tactile depth.
- **NEVER indicate active tabs/buttons with a bottom or left accent bar** — use a solid surface fill with high-contrast text.
- **NEVER add `.github/workflows/*.yml`** — verify locally and in a live browser before shipping.
- **NEVER expose private infrastructure hostnames, private mesh IPs, internal domains, local user home paths, private tool names, or unrelated client products** in tracked code, docs, presets, or UI copy.
- **NEVER leak internal dev/compiler/signing jargon** into player-facing or Studio UI copy.

## Layer 2 — Artery Engine & Game Pipeline Refusals
- **NEVER ship web-style UI over an Artery game canvas** — strictly ban full-width top `<header>` navbars across game viewports, in-match HUD bars shown on the Title Screen, centered rectangular CSS welcome/modal cards with `<p>` marketing paragraphs or 3-column SaaS feature strips, `border-radius: 999px` SaaS pill rows, and flat `1px` wireframe boxes. Every Artery game MUST use diegetic console/arcade chrome (`artery-ui-pack --audit` + `auditArteryGameUiDom`): full-bleed 3D title dioramas with floating brand crest + angled `clip-path: polygon(...)` painted metal/brass arcade menu blades, detached corner polygon faction armor pods with open sky between them, physical painted control housings, and `ArteryCutsceneDirector` 3D camera + actor choreography for story intros.
- **NEVER clutter the 3D battlefield with random floating sky embers or giant spiky velocity-stretched spark needles** — zero continuous random sky cinder spawners (`ambient_accum == 0` in tactical combat) and zero starburst spark bursts on routine rifle hits or troop spawns; keep sparks tight (`stretch <= 2.1x`, `size0 <= 0.07m`, short life `<= 0.25s`) and strictly localized to heavy ordnance or steel welding so 3D character models stay razor-readable.
- **NEVER use primitive untextured boxes/spheres as final character or vehicle art** — every character/vehicle routes through the sculpted AI-to-PS2 Baku Blender pipeline with normal maps and real weapons locked to hand pivots.
- **NEVER copy code from non-commercial Blood repos** (such as `PolyForm Noncommercial`); only vendor/adapt MIT, Apache-2.0, BSD, or first-party Anomaly Blood packages.
- **NEVER allocate on the per-frame WebGL2 or Blood WASM hot path** — preallocate typed arrays, VAOs, FBOs, and generational `SlotArena` storage so frame times stay flat.
- **NEVER block 80% of the game viewport with look-dev chrome or add thumbs-up/down rating clutter to Studio** — keep the Studio workbench focused on live engine experimentation (`\` toggle, `360px` right dock on desktop, bottom sheet on mobile, zero voting icons) and keep in-game mobile HUD + controls `<= 25%` of screen height (`>= 75%` open 3D battlefield).
