// artery-sdk — Shared Artery v0.5.0 Runtime SDK Sync, Drift Auditor & Full Game Workspace Scaffolder (Go CLI)
// Eliminates copy-paste drift across Artery Studio and shipped Artery games (`league-of-light`, new slices).
//
// Commands:
//   artery-sdk sync  --sdk <artery/sdk> --target <game/site/src> [--target <studio/src> ...]
//   artery-sdk check --sdk <artery/sdk> --target <game/site/src>
//   artery-sdk init  --sdk <artery/sdk> --dir <new-game-dir> --slug <slug> --title "<Title>" [--2d]
package main

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"flag"
	"fmt"
	"os"
	"path/filepath"
	"sort"
	"strings"
)

type multiFlag []string

func (m *multiFlag) String() string { return strings.Join(*m, ",") }
func (m *multiFlag) Set(v string) error {
	*m = append(*m, v)
	return nil
}

type SdkLock struct {
	EngineVersion string            `json:"engineVersion"`
	Modules       map[string]string `json:"modules"`
}

func sha12(data []byte) string {
	h := sha256.Sum256(data)
	return hex.EncodeToString(h[:])[:12]
}

func listSdkModules(sdkDir string) ([]string, error) {
	ents, err := os.ReadDir(sdkDir)
	if err != nil {
		return nil, err
	}
	var names []string
	for _, e := range ents {
		if e.IsDir() || !strings.HasSuffix(e.Name(), ".js") {
			continue
		}
		names = append(names, e.Name())
	}
	sort.Strings(names)
	return names, nil
}

func cmdSync(sdkDir string, targets []string, writeLock bool) error {
	mods, err := listSdkModules(sdkDir)
	if err != nil {
		return fmt.Errorf("read sdk dir %s: %v", sdkDir, err)
	}
	if len(mods) == 0 {
		return fmt.Errorf("no .js modules found in %s", sdkDir)
	}

	lock := SdkLock{
		EngineVersion: "0.8.0",
		Modules:       make(map[string]string, len(mods)),
	}

	modBytes := make(map[string][]byte, len(mods))
	for _, m := range mods {
		b, err := os.ReadFile(filepath.Join(sdkDir, m))
		if err != nil {
			return err
		}
		modBytes[m] = b
		lock.Modules[m] = sha12(b)
	}

	if writeLock {
		lb, _ := json.MarshalIndent(lock, "", "  ")
		if err := os.WriteFile(filepath.Join(sdkDir, "sdk-lock.json"), append(lb, '\n'), 0o644); err != nil {
			return err
		}
	}

	for _, t := range targets {
		if err := os.MkdirAll(t, 0o755); err != nil {
			return err
		}
		updated := 0
		for _, m := range mods {
			dst := filepath.Join(t, m)
			cur, rErr := os.ReadFile(dst)
			if rErr == nil && bytes.Equal(cur, modBytes[m]) {
				continue
			}
			if err := os.WriteFile(dst, modBytes[m], 0o644); err != nil {
				return err
			}
			updated++
		}
		fmt.Printf("OK artery-sdk sync · %d/%d modules synced -> %s\n", updated, len(mods), t)
	}
	return nil
}

func cmdCheck(sdkDir string, targets []string) error {
	mods, err := listSdkModules(sdkDir)
	if err != nil {
		return err
	}
	drift := 0
	for _, t := range targets {
		for _, m := range mods {
			srcB, err := os.ReadFile(filepath.Join(sdkDir, m))
			if err != nil {
				return err
			}
			dstB, err := os.ReadFile(filepath.Join(t, m))
			if err != nil {
				fmt.Fprintf(os.Stderr, "DRIFT missing %s in %s\n", m, t)
				drift++
				continue
			}
			if !bytes.Equal(srcB, dstB) {
				fmt.Fprintf(os.Stderr, "DRIFT mismatch %s (%s != %s) in %s\n", m, sha12(srcB), sha12(dstB), t)
				drift++
			}
		}
		if drift == 0 {
			fmt.Printf("PASS artery-sdk check · %d modules match SHA-256 lock in %s\n", len(mods), t)
		}
	}
	if drift > 0 {
		return fmt.Errorf("%d SDK drift mismatch(es) detected — run `artery-sdk sync`", drift)
	}
	return nil
}

// main2D is a running 2D game with placeholder art. Swap the boxes for a packed scene.
const main2D = `// A 2D Artery game. The boxes are stand-ins until the art is painted:
//   artery-art concept title "start the game"
//   artery-art layers && artery-art pack
// Then import { ART, SCENES } from './data/art-kit.js' and call stage.addScene(SCENES.<id>).
import { ArteryStage2D, ArteryWalker2D } from './artery-2d.js';
import { ArteryJuiceDirector } from './artery-juice.js';

const world = { w: 2400, h: 900 };
const FLOOR = 760;
const platforms = [
  { x: 0, y: FLOOR, w: world.w },
  { x: 700, y: 600, w: 260 },
  { x: 1100, y: 470, w: 260 },
  { x: 1600, y: 600, w: 300 },
];

function box(color) {
  const c = Object.assign(document.createElement('canvas'), { width: 4, height: 4 });
  const g = c.getContext('2d');
  g.fillStyle = color;
  g.fillRect(0, 0, 4, 4);
  return c;
}

const canvas = document.getElementById('gl');
const stage = new ArteryStage2D(canvas, { world, viewHeight: 700 });
for (const [key, color] of Object.entries({ sky: '#1b2a41', hill: '#24405a', ground: '#a3e635', hero: '#ef4444' })) stage.addImage(key, box(color));
const hero = new ArteryWalker2D(new ArteryJuiceDirector(), { x: 300, y: FLOOR, speed: 460, jump: 1000, gravity: 2500 });

const keys = new Set();
let jump = false;
addEventListener('keydown', (e) => {
  if (e.code === 'Space' && !e.repeat) jump = true;
  if (['Space', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  keys.add(e.code);
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  hero.step(dt, { moveX: keys.has('ArrowRight') - keys.has('ArrowLeft'), jumpHeld: keys.has('Space'), jumpJustPressed: jump }, platforms, { x: 0, w: world.w });
  jump = false;
  stage.resize(Math.min(devicePixelRatio, 2));
  stage.follow(hero.x, hero.y - 150, dt);
  if (stage.begin()) {
    stage.image('sky', { x: 0, y: 0, w: world.w, h: world.h, depth: 0 });
    for (let i = 0; i < 6; i++) stage.image('hill', { x: i * 420, y: 420 + (i % 2) * 70, w: 300, h: 480, depth: 0.4 });
    for (const p of platforms) stage.image('ground', { ...p, h: p.y === FLOOR ? 140 : 24 });
    stage.image('hero', { x: hero.x - 24, y: hero.y - 96, w: 48, h: 96 });
    stage.end();
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
document.getElementById('boot-loader')?.remove();
`

func cmdInit(sdkDir, outDir, slug, title string, flat bool) error {
	if slug == "" {
		slug = filepath.Base(outDir)
	}
	if title == "" {
		title = slug
	}
	pkgIdent := strings.ReplaceAll(strings.ToLower(slug), "-", "_")

	dirs := []string{
		filepath.Join(outDir, "core", "src"),
		filepath.Join(outDir, "wasm", "src"),
		filepath.Join(outDir, "cli", "src"),
		filepath.Join(outDir, "site", "src"),
		filepath.Join(outDir, "site", "assets", "models"),
		filepath.Join(outDir, "site", "assets", "audio"),
		filepath.Join(outDir, "_PLANS"),
	}
	for _, d := range dirs {
		if err := os.MkdirAll(d, 0o755); err != nil {
			return err
		}
	}

	files := map[string]string{
		"workspace.blood": "Workspace {\n    members: [\"core\", \"wasm\", \"cli\"]\n}\n",
		"blood-lint.json": "{\n  \"lexicon\": false\n}\n",
		"core/package.blood": fmt.Sprintf("Package {\n    name: \"%s_core\"\n}\n", pkgIdent),
		"wasm/package.blood": fmt.Sprintf("Package {\n    name: \"%s_wasm\"\n    caps: []\n    ffi: Ffi {\n        symbols: [\"game_create\", \"game_step\"]\n    }\n    deps: [\n        Dep { name: \"%s_core\", source: .Path { path: \"../core\" } }\n    ]\n}\n", pkgIdent, pkgIdent),
		"cli/package.blood": fmt.Sprintf("Package {\n    name: \"%s_cli\"\n    entry: \"%s_cli.main\"\n    deps: [\n        Dep { name: \"%s_core\", source: .Path { path: \"../core\" } }\n    ]\n}\n", pkgIdent, pkgIdent, pkgIdent),
		"core/src/lib.blood": fmt.Sprintf(`namespace %s_core;

// Deterministic Q16.16 fixed-point Artery game simulation kernel
pub const ONE: i32 = 65536

@derive(Copy)
pub struct SimWorld {
    pub tick: u32
    pub seed: u32
    pub player_x: i32
    pub player_z: i32
}

pub fn world_new(seed: u32) -> SimWorld {
    SimWorld { tick: 0u32, seed: seed, player_x: 0, player_z: 0 }
}

pub fn world_step(mut w: SimWorld, dx_q: i32, dz_q: i32) {
    w.tick = w.tick + 1u32
    w.player_x = w.player_x + (dx_q / 12)
    w.player_z = w.player_z + (dz_q / 12)
}

@overflow(wrap)
pub fn world_checksum(w: SimWorld) -> u32 {
    let h: u32 = 2166136261u32 ^ w.tick ^ w.seed
    h = (h ^ w.player_x.to_u32()) * 16777619u32
    h = (h ^ w.player_z.to_u32()) * 16777619u32
    h
}

test "deterministic_step_checksum" {
    let a = world_new(2026u32)
    let b = world_new(2026u32)
    world_step(mut a, ONE, 0)
    world_step(mut b, ONE, 0)
    assert(world_checksum(a) == world_checksum(b))
}
`, pkgIdent),
		"wasm/src/lib.blood": fmt.Sprintf(`namespace %s_wasm;

@export("game_create")
pub fn game_create(seed: u32) -> u64 {
    std.hot.box_new<%s_core.SimWorld>(%s_core.world_new(seed))
}

@export("game_step")
pub fn game_step(h: u64, dx_q: i32, dz_q: i32) -> u32 {
    if h == 0u64 { return 0u32 }
    let w = std.hot.box_take<%s_core.SimWorld>(h)
    %s_core.world_step(mut w, dx_q, dz_q)
    let c = %s_core.world_checksum(w)
    std.hot.box_put<%s_core.SimWorld>(h, move w)
    c
}
`, pkgIdent, pkgIdent, pkgIdent, pkgIdent, pkgIdent, pkgIdent, pkgIdent),
		"cli/src/main.blood": fmt.Sprintf(`namespace %s_cli;

pub fn main() -> u8 fails { std.sys.IoError } {
    provide { std.sys.Host } {
        let w = %s_core.world_new(2026u32)
        %s_core.world_step(mut w, %s_core.ONE, 0)
        let hash = %s_core.world_checksum(w)
        std.sys.Stdio.write_out("OK %s verify · hash=$hash\n")?
        0u8
    }
}
`, pkgIdent, pkgIdent, pkgIdent, pkgIdent, pkgIdent, slug),
		"justfile": fmt.Sprintf(`set shell := ["bash", "-cu"]

test:
    blood check
    blood lint
    blood test

verify: test
    blood run cli

sync-sdk:
    /Users/wynterjones/Work/artery/dist/artery-sdk sync --sdk /Users/wynterjones/Work/artery/sdk --target site/src

# Concept art to game screen: concept, layers, cut, pack, compare
art *args:
    ~/Work/artery/dist/artery-art {{args}}

# Every screen needs a concept, and the shipped art has to match its cuts
art-check:
    ~/Work/artery/dist/artery-art check
`),
		"_PLANS/game-art.json": `{
  "style": "Describe this game's world, materials, palette and lettering before painting anything.",
  "html": "site/index.html",
  "views": ["title", "hud"],
  "refs": [],
  "groups": [],
  "prompts": {},
  "kit": { "dir": "site/assets/kit", "url": "/assets/kit", "css": "site/src/art-kit.css", "js": "site/src/data/art-kit.js", "parts": [] }
}
`,
		"site/src/sfx-sprites.js": "export const SFX_VERSION = 'init';\nexport const SFX_SPRITES = {};\nexport const HAS_AMBIENCE_LOOP = false;\n",
		"site/index.html": fmt.Sprintf(`<!doctype html>
<html lang="en" data-artery-ui="c_and_c_brass">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
  <title>%s — Powered by Artery v0.6</title>
</head>
<body>
  <main id="arena-shell" data-artery-game="%s" data-artery-chrome="console">
    <canvas id="gl" aria-label="%s 3D viewport"></canvas>
    <div id="boot-loader" class="artery-boot-loader" role="status" aria-live="off"></div>
  </main>
  <script type="module" src="./src/index.js"></script>
</body>
</html>
`, title, slug, title),
	}

	if flat {
		files["site/src/main.js"] = main2D
		files["site/index.html"] = strings.NewReplacer(
			`src="./src/index.js"`, `src="./src/main.js"`,
			`3D viewport"></canvas>`, `game view" tabindex="0"></canvas>`,
			`</head>`, "  <style>body{margin:0;background:#0a0c0e}#gl{display:block;width:100vw;height:100dvh}</style>\n</head>",
		).Replace(files["site/index.html"])
	}

	for rel, content := range files {
		p := filepath.Join(outDir, rel)
		if err := os.WriteFile(p, []byte(content), 0o644); err != nil {
			return err
		}
	}

	if err := cmdSync(sdkDir, []string{filepath.Join(outDir, "site", "src")}, false); err != nil {
		return err
	}
	fmt.Printf("OK artery-sdk init · scaffolded full Bloodlang + Artery v0.5 game workspace -> %s\n", outDir)
	return nil
}

func main() {
	if len(os.Args) < 2 {
		fmt.Fprintln(os.Stderr, "Usage: artery-sdk <sync | check | init> [flags]")
		os.Exit(2)
	}
	sub := os.Args[1]
	fs := flag.NewFlagSet(sub, flag.ExitOnError)
	sdkDir := fs.String("sdk", "/Users/wynterjones/Work/artery/sdk", "Path to artery/sdk directory")
	var targets multiFlag
	fs.Var(&targets, "target", "Target src directory to sync/check (repeatable)")
	outDir := fs.String("dir", "", "Output directory for init")
	slug := fs.String("slug", "", "Game slug for init")
	title := fs.String("title", "", "Game title for init")
	flat := fs.Bool("2d", false, "Start a 2D game with the layered 2D stage")
	_ = fs.Parse(os.Args[2:])

	var err error
	switch sub {
	case "sync":
		if len(targets) == 0 {
			targets = multiFlag{
				filepath.Join(filepath.Dir(*sdkDir), "studio", "src"),
			}
		}
		err = cmdSync(*sdkDir, targets, true)
	case "check":
		if len(targets) == 0 {
			targets = multiFlag{
				filepath.Join(filepath.Dir(*sdkDir), "studio", "src"),
			}
		}
		err = cmdCheck(*sdkDir, targets)
	case "init":
		if *outDir == "" {
			fmt.Fprintln(os.Stderr, "artery-sdk init requires --dir <path>")
			os.Exit(2)
		}
		err = cmdInit(*sdkDir, *outDir, *slug, *title, *flat)
	default:
		fmt.Fprintf(os.Stderr, "unknown command %q (expected sync, check, or init)\n", sub)
		os.Exit(2)
	}
	if err != nil {
		fmt.Fprintf(os.Stderr, "artery-sdk %s: %v\n", sub, err)
		os.Exit(1)
	}
}
