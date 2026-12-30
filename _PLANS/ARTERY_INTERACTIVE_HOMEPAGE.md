# Artery interactive homepage

**Status:** Complete
**Completed:** 2026-12-30
**Beads Epic:** artery-ciwh
**Created:** 2026-12-29

## Overview

Upgrade the existing marketing page to let visitors run Artery before opening Studio. Keep the poster, branded header, Studio routes, code demos, gallery and footer.

## Technical Approach

Keep the reference 93 KB zero-import module from Artery revision 0186b04 isolated from Studio. Let Cels drive its simulation, particle display, grade comparison and radar. Use semantic controls and enhance them with RabbitUI. Serve first-party runtime assets in place and verify them during the build.

## Files to Modify

- DESIGN.md, site/index.html, homepage styles and scripts, site/cels, site/rabbit, site/_headers, scripts/build-site.mjs and justfile.

## Implementation Steps

1. Preserve Cels, RabbitUI and the reference Artery core in the static build.
2. Implement the three modes and their pointer, keyboard and reduced motion controls.
3. Refine the landing copy, layout, deep links and tactile surfaces.
4. Verify the local build, Cels scene, behavior and route isolation before coordinator review.

## Risks & Verification

Check scene validation, eight samples, actual engine exports, timing labels, player failure, mobile widths, keyboard access and stable focus. Leave unified browser verification, deployment and commit to the coordinator.
