# Project Checklist

> Human-readable big-picture standards, **big plans**, and **future roadmap** for **artery** (`generic`). Keep concise (<=30 items) — granular execution tasks belong in Bleeds (`.bleeds/`). Use `[x]` done, `[ ]` pending, or `[-]` skipped (excluded from completion %).

## Foundation
- [x] Farmwork v3 initialized (`.farmwork.json` & `AGENTS.md`)
- [ ] `justfile` maintained with accurate dev, lint, test, and build recipes
- [ ] Active agent tasks & dependencies tracked in Bleeds (`bd ready` / `bd close`)
- [ ] README documents local setup and architecture
- [ ] Environment variables documented in `.env.example`

## Quality & Testing
- [ ] Automated test suite runs cleanly via `farmwork_gates`
- [ ] Linter / static analysis passes with zero errors
- [ ] Production build succeeds cleanly
- [ ] Implicit state machines (boolean flag clusters, loose status strings) audited and modeled with native types/enums

## Security & Shipping
- [ ] Secrets excluded via `.gitignore` and never committed
- [ ] Error handling & logging verified for production paths
- [ ] Deployment / release workflow verified

## Big Plans & Future Roadmap
<!-- Concise big plans & future roadmap items for humans. Link Bleeds epics with `(beads: <id>)`; keep granular task breakdowns in Bleeds. -->
- [x] Artery interactive homepage (`_PLANS/ARTERY_INTERACTIVE_HOMEPAGE.md`, beads: `artery-ciwh`)
