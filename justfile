# artery — Bloodlang 3D Game Engine & Multi-Pipeline Studio Justfile

set shell := ["bash", "-cu"]
set dotenv-load

# Show all available recipes
[default]
help:
    @just --list --unsorted

# Build every Artery Go pipeline binary into dist/
pipelines:
    mkdir -p dist
    go build -o dist/artery-sdk ./pipelines/sdk-pack/main.go
    go build -o dist/artery-playtest ./pipelines/playtest/main.go
    go build -o dist/artery-rig-pack ./pipelines/rig-pack/main.go
    go build -o dist/artery-music-pack ./pipelines/music-pack/main.go
    go build -o dist/artery-level-pack ./pipelines/level-pack/main.go
    go build -o dist/artery-tex-prep ./pipelines/tex-prep/main.go
    go build -o dist/artery-sculpt-3d ./pipelines/sculpt-3d/main.go
    (cd pipelines/art-pack && go build -trimpath -o ../../dist/artery-art .)
    (cd pipelines/ui-pack && go build -o ../../dist/artery-ui-pack .)
    (cd pipelines/sfx-pack && go build -o ../../dist/artery-sfx-pack .)
    (cd pipelines/vo-pack && go build -o ../../dist/artery-vo-pack .)
    (cd pipelines/dialogue-pack && go build -o ../../dist/artery-dialogue-pack .)
    go build -o dist/artery-slot-bell-synth ./pipelines/slot-bell-synth/main.go
    go build -o dist/artery-standalone ./pipelines/standalone-pack/main.go

# Build native Artery CLI (~/.local/bin/artery), Go pipelines, zero-import artery.wasm, and artery.wynter.ai static site
build: pipelines
    blood build cli --release -o dist/artery
    cp dist/artery ~/.local/bin/artery
    BLOOD_WASM_LD="$PWD/scripts/wasm-ld.sh" blood build wasm --target wasm32-unknown-unknown --emit cdylib --release --opt s -o studio/assets/artery.wasm
    node scripts/build-site.mjs

# Build content-hashed static site & sync studio/ into site/studio/
site:
    node scripts/build-site.mjs

# Check the interactive homepage independently of the Studio build
check-hero:
    node --check site/cels/cels-apps.js
    cels check site/cels/artery-hero.cels.json
    cels review site/cels/artery-hero.cels.json --samples 8

# Run Blood typecheck, static lint, and deterministic engine unit tests
test:
    blood check
    blood lint
    blood test

# Run deterministic native <-> WASM simulation checksum, pipeline, SDK lock, 3D coplanar/UV geometry & in-scene HTML panel verification
verify: test field-check
    ./dist/artery verify
    node pipelines/check-docs.mjs
    node pipelines/check-geometry.mjs
    node pipelines/check-html-panel.mjs
    node pipelines/check-html-panel-lifecycle.mjs
    (cd pipelines/art-pack && go vet ./... && go test ./...)
    node --test pipelines/check-2d.test.mjs
    (cd demos/pier-walk && ../../dist/artery-art check)

# Concept art to game screen for any Artery game (see _PLANS/CONCEPT_TO_SCREEN.md)
art *args:
    ./dist/artery-art {{args}}

# Serve Artery Studio locally on http://localhost:4888
studio port="4888":
    python3 -m http.server {{port}} --bind 0.0.0.0 --directory studio

# Run full quality & security verification gates
check:
    farmwork gates

# Run deterministic secrets & dependency security scan
security:
    farmwork security

# Refresh _AUDIT/FARMHOUSE.md and tend the Idea Garden
audit:
    farmwork audit

# Show project health score & status
status:
    ./dist/artery status
    farmwork status

# Show unblocked Beads issues ready to work on
ready:
    bd ready

# List open Beads issues
issues:
    bd list --status open

# Snapshot Beads to .bleeds/backup/
sync:
    bd backup

# Check both FPS paths, visual frame rejection and runtime packaging.
field-check:
    node --test pipelines/check-fps.test.mjs pipelines/check-field.test.mjs
    go test pipelines/playtest/main.go pipelines/playtest/main_test.go
    go run pipelines/sdk-pack/main.go check --sdk sdk --target studio/src

# Play a local browser scenario on mini. Add -review to test a visually chosen branch.
playtest *args:
    go run pipelines/playtest/main.go {{args}}

# Compile the engine and SDK tools without installing a CLI or republishing Studio.
runtime-build:
    mkdir -p dist
    blood check
    blood build cli --release -o dist/artery
    go build -o /dev/null ./pipelines/sdk-pack/main.go
    go build -o /dev/null ./pipelines/playtest/main.go
