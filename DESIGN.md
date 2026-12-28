# Artery — DESIGN.md

## Job and visual direction
**Artery Studio** is a single-screen dark 3D game-engine look-dev workbench (`height: 100dvh; overflow: hidden`). Developers and players test playable Bloodlang+WebGL2 vertical slices live in the main 3D viewport while switching and rating **Shaders & 3D LUTs**, **Lighting Rigs**, **3D Model Turntables/Wireframes**, **Blood Procedural SFX**, and **Vertical Slices** in a collapsible right-hand Studio Inspector.

Visual reference: industrial dark-obsidian hardware monitor (`#0A0C0E` canvas, `#12161A` elevated dock, `#1A2026` tactile controls) paired with **Artery Crimson (`#EF4444`)** brand accents and **Phosphor Lime (`#A3E635` / `#4ADE80`)** live telemetry & active selection fills.

## Existing design system
- **Pulled & restyled Snow foundations:** `snow:kpi-telemetry-strip` (live FPS, frame-time `ms`, `1% low`, sparkline, draw calls, triangles) and `snow:structured-detail-panel` (collapsible right-hand Pipeline Inspector drawer with `<dl>` asset specs and tactile rating actions).
- **Artery-original components:** Full-viewport multi-pass WebGL2 3D Canvas + draggable Split-Screen `A/B Wipe` comparator + 360° 3D Model & Wireframe Turntable stage + Blood WASM PCM Waveform Soundboard.
- **Typography:** `Chakra Petch` (600/700) for engine headers, slice titles, and `tabular-nums` telemetry counters; `Inter` (500/600) for crisp labels and controls (`>= 4.5:1` contrast).
- **Project-specific exception:** Compact studio density (`32–38px` inspector row controls on desktop, `>= 42px` primary touch controls on mobile `<= 768px`) so all 10 shader pipelines and 4 live parameter sliders fit cleanly beside the live 3D viewport without covering gameplay.

## States and layout
- **Desktop (`>= 900px`):** Full-bleed WebGL2 canvas; top-left overhanging Artery sticker logo + active Slice switcher pills; top-right live FPS KPI strip; right-side collapsible `324px` Pipeline Inspector (`Tab` toggles); bottom-center tactile game command bar.
- **Mobile / Narrow (`<= 899px`):** Inspector collapses by default behind a `44px` `Studio` button and opens as a clean bottom sheet (`max-height: 62dvh; overflow-y: auto`), keeping zero horizontal overflow (`scrollWidth == innerWidth`).
- **Interactive states:** Every preset row supports active solid-fill selection, `Like` / `Skip` persistence in `localStorage`, empty-filter guidance when `Liked` or `Skipped` has 0 items, visible `:focus-visible` outlines, `Escape` / `Tab` drawer close, and `prefers-reduced-motion` instant transitions.

## Acceptance

```bloodline
target viewport_canvas #gl
expect viewport_canvas.count == 1

target fps_counter #fps-hud
expect fps_counter.count == 1
expect fps_counter.clipped == 0

target inspector_toggle #studio-toggle-btn
expect inspector_toggle.count == 1
expect inspector_toggle.clipped == 0

target slice_bar #slice-switcher
expect slice_bar.count == 1
expect slice_bar.clipped == 0
```
