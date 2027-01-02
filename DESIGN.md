# Artery — DESIGN.md

## Job and visual direction
Artery ships two dark surfaces on `https://artery.wynter.ai`. The site is black with red as its accent, and Studio is obsidian so it stays neutral behind a game:
1. **Official Engine Overview & Technical Docs (`/`, `/docs/`, `marketing` surface):** Run the 106 KB core on the homepage, explore its particle solver, shader wipe and four-lane radar, then play a vertical slice in Studio. Keep the model pipeline, zero-import WASM ABI, `<wynter-ecosystem theme="dark">` and single-row `Created by Wynter Jones` footer.
2. **Artery Studio (`/studio/`, `app` surface):** Single-screen dark 3D game-engine look-dev workbench (`height: 100dvh; overflow: hidden`) where developers and players experiment live with playable Bloodlang+WebGL2 vertical slices in the main 3D viewport while tweaking **Shaders & 3D LUTs**, **Lighting Rigs**, **8K Fire & Smoke FX**, **3D Look-Dev Hangar Model Turntables**, **Blood Procedural SFX**, **Console Codec Dialogues**, and **Vertical Slices** in a collapsible `360px` right-hand Studio Workbench.

**Site:** black, built around the armoured heart. `#070708` canvas, `#0B0B0D` alternating bands, `#121214` cards, neutral white ink. **Surfaces never carry a red tint.** Red is a small, lit accent and the heart is the only big red thing on a page. It shows as the heartbeat trace where two sections meet, the single glowing artery in each painting, links, the current page, selected switches, step numbers, Trigger Salvo and the edge light when you hover a card. **Lime (`#A3E635`) is only for what you press next**, matching the d-pad on the heart: primary buttons, focus rings, the `$` prompt, Copied and Playable. Long lists of links are white and turn red on hover.

**Studio:** industrial obsidian monitor (`#0A0C0E` canvas, `#10141A` bands, `#151A22` cards) with **Artery Crimson (`#EF4444`)** accents and **Phosphor Lime (`#A3E635` / `#4ADE80`)** primary actions, live telemetry and solid active fills.

## Existing design system
- **Pulled & restyled Snow foundations:** `snow:kpi-telemetry-strip` (live FPS, frame-time `ms`, `1% low`, sparkline, draw calls, triangles) and `snow:structured-detail-panel` (collapsible right-hand Pipeline Inspector drawer with `<dl>` asset specs and tactile rating actions).
- **Artery-original components:** Full-viewport multi-pass WebGL2 3D Canvas + draggable Split-Screen `A/B Wipe` comparator + 360° 3D Model & Wireframe Turntable stage + Blood WASM PCM Waveform Soundboard.
- **Typography:** `Chakra Petch` (600/700) for engine headers, slice titles, and `tabular-nums` telemetry counters; `Inter` (500/600) for crisp labels and controls (`>= 4.5:1` contrast).
- **Project-specific exception:** Compact studio density (`32–38px` inspector row controls on desktop, `>= 42px` primary touch controls on mobile `<= 768px`) so all 10 shader pipelines and 4 live parameter sliders fit cleanly beside the live 3D viewport without covering gameplay.

## Game screens start as concept art
Every screen, HUD, popup and results view in an Artery game is painted before it's coded, then rebuilt from layers cut out of that painting. Follow [the loop](_PLANS/CONCEPT_TO_SCREEN.md) and keep `artery-art check` in the game's build. Words, numbers, focus and hit areas always stay live.

## States and layout
- **Homepage hero:** The painted heart beats in the bottom right corner and smokes from its three pipes, with the words on the left. `site/src/artery-heart.js` drives both. No generic shader or pattern goes behind the words, and smoke thins out before it reaches them. Hovering the main button speeds the heart up, and pressing the hero or Trigger Salvo makes it roar. It has a 44px pause button that only shows while it can move, stops when it's off screen or the tab is hidden, stays a still painting with `prefers-reduced-motion`, and keeps beating without smoke when WebGL2 is missing or slow. At `900px` and below the words go above the heart. The painting is cropped at its right edge, so the heart always touches the right side of the screen.
- **Section backgrounds:** Painted as black iron with one slim lit artery, under about 6% red, and kept in `site/img/scenes/`. They blend with `lighten`, so the painting's black becomes the section's black. Engines, Art to Game, Five small games, the code section and the Wynter.ai apps band each have a scene (`has-scene`) with its detail at the left and right edges and a dark middle for words and cards. The sections between them use one of two textures (`tex-plate`, `tex-sinew`), strong at the sides and faint behind content. Never put a scene behind words that have no card, and never put two scenes next to each other on the homepage, except above the apps band. Phones get their own crop as a strip above the heading. Docs articles stay plain.
- **Apps band:** The Wynter.ai apps panel always has space on all four sides, at least `40px` above and `72px` below, with the painted city standing on the footer.
- **Live core (`/#live-core`):** Keep the angled sticker and one dominant Studio action. The hero holds the promise. Below it, one short line sits beside a 640 × 400 Cels viewport with three fixed-width mode selectors, then stack them at narrow widths. Reserve the poster's space during loading and keep the image and Studio links usable if enhancement fails. RabbitUI lights controls on hover without moving them. Flatten focus, preserve vertical touch scroll and offer keyboard equivalents for each gesture. Reduced motion shows still frames with immediate input feedback. Label the 0.30 ms budget separately from measured solver time.
- **Docs (`/docs/`):** One article per page, grouped by category and subcategory. The sidebar is one `<details>` per category with the current one open, wrapping links, the current article filled red and its sections nested under it. It's a 272px sticky column with its own scroll above `1080px`, and a popover behind a **Browse docs** button below that with `>= 44px` rows. Articles are written in `docs/` and built by `scripts/build-docs.mjs`. Never edit `site/docs/` by hand.
- **Art to Game (`/#art-to-game`):** One pier scene shown three ways with the same three-button control as the hero: the painting, its layers spread in perspective, and the playable 2D game. It rests on the game. The scene stops drawing when nothing moves or it leaves the screen. Arrow keys and Space work once it has focus, and the on-screen buttons stay `>= 44px`. Without WebGL2 the painting stays up and the controls hide. A row of three BLACKWARD images shows the same steps in 3D.
- **Engines (`/#engines`):** One card per engine with its own live picture, then nine one-line links to the feature pages. A feature a player or maker would notice gets a page in `pages/features/` and a link here.
- **Games (`/#games`):** A game gets a Play button only when it draws with one of the two engines. Everything else is a **Coming soon** card with its picture, one line, the engine it's moving to and no links to play or download.
- **Engine and feature pages (`/3d-engine/`, `/2d-engine/`, `/features/*`, `/starters/`):** One promise, two buttons, then the demo or a picture above the fold. A demo loads nothing until someone presses its one lime button, and its picture is a real frame of that same demo. The switches sit beside the picture on a desktop and under it on a phone, where the picture stays in view while you press them. Pages are written in `pages/` and built with the site.
- **Five small games (`/#slices`):** One card per Studio slice with its own capture, never a shared or borrowed picture. The two core games sit on the wide row and the three SDK loops below them.
- **SDK (`/#sdk`):** Three captures you can open in Studio, then one-line links into the docs. When the SDK gains a module players or makers would notice, add it here.
- **Desktop (`>= 900px`):** Full-bleed WebGL2 canvas; top-left overhanging Artery sticker logo + active Slice switcher pills; top-right `44px` live FPS KPI strip + `Studio` toggle button; right-side collapsible `360px` Studio Workbench (`\` toggles, vertical 7-tab icon rail + spacious preset list + live sliders + bottom stats footer); bottom-center tactile game command bar.
- **Bridge Breach (`?slice=3`):** With a mouse, the fight waits behind one card: `Click to play`, the key list and a saved mouse speed slider. Esc pauses and brings the card and the Workbench back. Touch devices skip the card and drag to look. Mouse right always turns right, and recoil always settles back.
- **Mobile / Narrow (`<= 899px`):** Inspector collapses by default behind a `42px` `Studio` button and opens as a clean bottom sheet (`max-height: 60dvh`), keeping zero horizontal overflow (`scrollWidth == innerWidth`).
- **Field Terminal Lab (`/studio/lab/html-panel/`):** One WebGL2 scene with a single diegetic terminal (a real form) drawn on a steel slab, plus a chamfered status plate with three fixed-width readouts and two `44px` actions. Without HTML-in-Canvas the same terminal sits flat over the slab and the two scene actions hide. It goes back to the deck the same way while the WebGL context is lost, and returns to the scene when the context does. The sway starts paused under reduced motion and holds while the pointer or keyboard focus is on the terminal. Every control stays `>= 44px` with a lime `:focus-visible` ring, there's zero horizontal overflow from `320px` up, and a viewport too short for the terminal scrolls instead of clipping the form.
- **Interactive states:** Every preset row supports active solid-fill selection, live parameter sliders with `Reset` and `Copy Preset JSON`, visible `:focus-visible` outlines, `Escape` / `\` drawer close (preserving native `Tab` focus traversal), and `prefers-reduced-motion` instant transitions.

## Acceptance

```bloodline /
target header_logo .site-header .brand-sticker
expect header_logo.count == 1
expect header_logo.width >= 150px

target hero_heading #hero-h1
expect hero_heading.count == 1
expect hero_heading.clipped == 0

target hero_cta .hero-cta-row .btn-primary
expect hero_cta.count == 1
expect hero_cta.height >= 44px

target heart_art .hero .heart-art
expect heart_art.count == 1

target stage_preview #live-core #stage-img
expect stage_preview.count == 1

target engine_cards #engines .engine-grid .proof-card
expect engine_cards.count == 2

target feature_links #engines .feature-list a
expect feature_links.count == 9
expect feature_links.height >= 44px

target play_cards #games .play-grid .btn-primary
expect play_cards.count == 5
expect play_cards.height >= 38px

target soon_cards #games .is-soon
expect soon_cards.count == 1

target soon_play #games article:has(.is-soon) .btn
expect soon_play.count == 0

target play_stage #play2d .p2-stage
expect play_stage.count == 1

target art_steps #art-to-game .p2-steps li
expect art_steps.count == 4

target proof_cards #pipelines .proof-grid .proof-card
expect proof_cards.count == 3

target slice_cards #slices .slice-grid .proof-card
expect slice_cards.count == 5

target sdk_cards #sdk .proof-grid .proof-card
expect sdk_cards.count == 3

target sdk_links #sdk .sdk-list a
expect sdk_links.count == 14
expect sdk_links.height >= 44px

target ecosystem_band wynter-ecosystem
expect ecosystem_band.count == 1

target scenes main .scene-art
expect scenes.count == 4

target site_footer footer.site-footer
expect site_footer.count == 1
```

```bloodline /3d-engine/
target page_heading main h1
expect page_heading.count == 1
expect page_heading.clipped == 0

target demo_start .demo [data-start]
expect demo_start.count == 1
expect demo_start.height >= 44px

target demo_picture .demo .demo-poster
expect demo_picture.count == 1

target ecosystem_band wynter-ecosystem
expect ecosystem_band.count == 1
```

```bloodline /2d-engine/
target page_heading main h1
expect page_heading.count == 1
expect page_heading.clipped == 0

target demo_start .demo [data-start]
expect demo_start.count == 1
expect demo_start.height >= 44px

target demo_picture .demo .demo-poster
expect demo_picture.count == 1

target ecosystem_band wynter-ecosystem
expect ecosystem_band.count == 1
```

```bloodline /features/enemy-ai/
target page_heading main h1
expect page_heading.count == 1
expect page_heading.clipped == 0

target demo_start .demo [data-start]
expect demo_start.count == 1
expect demo_start.height >= 44px

target demo_picture .demo .demo-poster
expect demo_picture.count == 1

target ecosystem_band wynter-ecosystem
expect ecosystem_band.count == 1
```

```bloodline /features/
target page_heading main h1
expect page_heading.count == 1
expect page_heading.clipped == 0

target ecosystem_band wynter-ecosystem
expect ecosystem_band.count == 1
```

```bloodline /starters/
target page_heading main h1
expect page_heading.count == 1
expect page_heading.clipped == 0

target ecosystem_band wynter-ecosystem
expect ecosystem_band.count == 1
```

```bloodline /docs/
target header_logo .site-header .brand-sticker
expect header_logo.count == 1

target docs_heading .docs-intro h1
expect docs_heading.count == 1
expect docs_heading.clipped == 0

target docs_cards .docs-cards .docs-card
expect docs_cards.count == 9

target ecosystem_band wynter-ecosystem
expect ecosystem_band.count == 1

target site_footer footer.site-footer
expect site_footer.count == 1
```

```bloodline /docs/core/wasm-exports/
target article .docs-stack article.docs-article
expect article.count == 1

target article_heading .docs-article h1
expect article_heading.count == 1
expect article_heading.clipped == 0

target article_tables .docs-article table.cmp-table
expect article_tables.crushed == 0
```

```bloodline /studio/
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

```bloodline /studio/lab/html-panel/
target stage_canvas #stage
expect stage_canvas.count == 1

target hud_title .hud-title
expect hud_title.count == 1
expect hud_title.clipped == 0

target hud_readouts .hud-readout
expect hud_readouts.count == 3
expect hud_readouts.clipped == 0

target terminal #terminal
expect terminal.count == 1

target terminal_field #callsign
expect terminal_field.count == 1

target terminal_send #terminal-send
expect terminal_send.count == 1
expect terminal_send.height >= 44px
```
