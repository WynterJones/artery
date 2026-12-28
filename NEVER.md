# Artery — NEVER (Living Refusals & Taste Guardrails)

## Layer 1 — Global UI & Engineering Standards
- **NEVER ship horizontal page scroll (`scrollWidth > innerWidth`)** or overlapping controls at `375px`, `768px`, or `1440px`.
- **NEVER ship plain CSS/HTML text-pill logos or hand-drawn SVG lettermarks** instead of branded raster artwork (`artery-icon.png`, `artery-logo-transparent.png`); keep single-word brand wordmarks (`ARTERY`) in **one unified letter fill color** (never split mid-word).
- **NEVER use `<div onclick>` / `<span onclick>` for interactive actions** — always use semantic `<button type="button">` with visible focus rings and tactile depth.
- **NEVER indicate active tabs/buttons with a bottom or left accent bar** — use a solid surface fill with high-contrast text (while keeping subtle status dots/badges for `Liked` / `Skipped` ratings).
- **NEVER add `.github/workflows/*.yml`** — verify locally and in a live browser before shipping.
- **NEVER expose private infrastructure hostnames, private mesh IPs, internal domains, local user home paths, private tool names, or unrelated client products** in tracked code, docs, presets, or UI copy.
- **NEVER leak internal dev/compiler/signing jargon** into player-facing or Studio UI copy.

## Layer 2 — Artery Engine & Game Pipeline Refusals
- **NEVER use primitive untextured boxes/spheres as final character or vehicle art** — every character/vehicle routes through the sculpted AI-to-PS2 Baku Blender pipeline with normal maps and real weapons locked to hand pivots.
- **NEVER copy code from non-commercial Blood repos** (such as `PolyForm Noncommercial`); only vendor/adapt MIT, Apache-2.0, BSD, or first-party Anomaly Blood packages.
- **NEVER allocate on the per-frame WebGL2 or Blood WASM hot path** — preallocate typed arrays, VAOs, FBOs, and generational `SlotArena` storage so frame times stay flat.
- **NEVER block 80% of the game viewport with look-dev chrome** — keep the Studio inspector collapsible (`Tab`, `320px` right dock on desktop, bottom sheet on mobile) so gameplay stays front and center.
