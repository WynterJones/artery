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
    (cd pipelines/sdk-pack && go build -trimpath -o ../../dist/artery-sdk .)
    go build -trimpath -o dist/artery-playtest ./pipelines/playtest/main.go
    go build -trimpath -o dist/artery-rig-pack ./pipelines/rig-pack/main.go
    go build -trimpath -o dist/artery-music-pack ./pipelines/music-pack/main.go
    go build -trimpath -o dist/artery-level-pack ./pipelines/level-pack/main.go
    (cd pipelines/tex-prep && go build -trimpath -o ../../dist/artery-tex-prep .)
    go build -trimpath -o dist/artery-sculpt-3d ./pipelines/sculpt-3d/main.go
    (cd pipelines/figure-pack && go build -trimpath -o ../../dist/artery-figure .)
    (cd pipelines/art-pack && go build -trimpath -o ../../dist/artery-art .)
    (cd pipelines/ui-pack && go build -trimpath -o ../../dist/artery-ui-pack .)
    (cd pipelines/sfx-pack && go build -trimpath -o ../../dist/artery-sfx-pack .)
    (cd pipelines/vo-pack && go build -trimpath -o ../../dist/artery-vo-pack .)
    (cd pipelines/dialogue-pack && go build -trimpath -o ../../dist/artery-dialogue-pack .)
    go build -trimpath -o dist/artery-slot-bell-synth ./pipelines/slot-bell-synth/main.go
    go build -trimpath -o dist/artery-standalone ./pipelines/standalone-pack/main.go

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

# Everything that has to pass before a release. The parts don't depend on each other, so they run side by side.
[parallel]
verify: test field-check check-render check-art

# Native <-> WASM battle checksums, docs coverage, coplanar/UV geometry and in-scene HTML panels
[parallel]
check-render: _check-engine _check-geometry _check-panels

_check-engine:
    ./dist/artery verify
    node pipelines/check-docs.mjs

_check-geometry:
    node pipelines/check-geometry.mjs

_check-panels:
    node pipelines/check-html-panel.mjs
    node pipelines/check-html-panel-lifecycle.mjs

# The art catalog tool and the demo it ships with
check-art:
    (cd pipelines/art-pack && go vet ./... && go test ./...)
    (cd demos/pier-walk && ../../dist/artery-art check)

# Compile the reference levels again after a change to a .level.json or the level packer
levels:
    go run pipelines/level-pack/main.go --in demos/cellar-ref/cellar.level.json --out demos/cellar-ref/cellar.alevel.json
    go run pipelines/level-pack/main.go --demo --out studio/assets/levels/iron-canyon.alevel.json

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

# Show unblocked Bleeds issues ready to work on
ready:
    bd ready

# List open Bleeds issues
issues:
    bd list --status open

# Snapshot Bleeds to .bleeds/bleeds-backup/
sync:
    bd backup

# Every SDK behaviour test, the Go tools' own tests and the SDK lock
[parallel]
field-check: _sdk-tests _tool-tests _sdk-lock

_sdk-tests:
    node --test pipelines/*.test.mjs

_tool-tests:
    go vet pipelines/playtest/main.go pipelines/playtest/main_test.go
    go test pipelines/playtest/main.go pipelines/playtest/main_test.go
    go test pipelines/level-pack/main.go pipelines/level-pack/main_test.go
    (cd pipelines/tex-prep && go vet . && go test .)
    (cd pipelines/figure-pack && go vet . && go test .)

_sdk-lock:
    (cd pipelines/sdk-pack && go vet . && go run . check --sdk ../../sdk --target ../../studio/src)

# Remake the starters' stand-in sounds after a change to their sounds.json
starter-sounds:
    for kind in 2d fps; do \
      raw=$(mktemp -d) && \
      go run pipelines/stand-in-sounds/main.go --list starters/$kind/sounds.json --out "$raw" && \
      go run pipelines/sfx-pack/main.go --manifest starters/$kind/sounds.json --cache "$raw" --out starters/$kind/site/assets/audio --js-out starters/$kind/site/src/sfx-sprites.js || exit 1; \
    done

# Play a local browser scenario on mini. Add -review to test a visually chosen branch.
playtest *args:
    go run pipelines/playtest/main.go {{args}}

# Play every branch of Studio on mini and compare with the last accepted build. Run `just studio` first.
playtest-studio *args:
    go run pipelines/playtest/main.go -scenario pipelines/playtest/studio.json -url "http://localhost:4888/?skipBoot=1" -jobs 3 {{args}}

# Play the 3D and 2D engines' own test rooms on mini. Serve the repo root first: `python3 -m http.server 4911`.
engines *args:
    go run pipelines/playtest/main.go -scenario pipelines/playtest/engines/playtest.json -url "http://localhost:4911/pipelines/playtest/engines/yard.html" -shorten 0 {{args}}

# Which engine and which Artery version each game is on. The games are in games.json.
games:
    dist/artery-sdk games

# Compile the engine and SDK tools without installing a CLI or republishing Studio.
runtime-build:
    mkdir -p dist
    blood check
    blood build cli --release -o dist/artery
    (cd pipelines/sdk-pack && go build -trimpath -o /dev/null .)
    go build -trimpath -o /dev/null ./pipelines/playtest/main.go
