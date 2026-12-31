// artery-sdk — Shared Artery v0.5.0 Runtime SDK Sync, Drift Auditor & Full Game Workspace Scaffolder (Go CLI)
// Eliminates copy-paste drift across Artery Studio and shipped Artery games (`league-of-light`, new slices).
//
// Commands:
//
//	artery-sdk sync  --sdk <artery/sdk> --target <game/site/src> [--target <studio/src> ...]
//	artery-sdk check --sdk <artery/sdk> --target <game/site/src>
//	Both also cover the title card art. --cards <dir> moves it, --only <a.js,b.js> narrows the modules.
//	artery-sdk init  --sdk <artery/sdk> --dir <new-game-dir> --slug <slug> --title "<Title>" [--2d]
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
	"slices"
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

// asset is one file a game gets from the SDK.
type asset struct {
	name string
	data []byte
	dst  string
}

// sdkAssets lists the modules and title card art a target needs. The art goes beside the source:
// site/src gets site/assets/brand/cards. only narrows the modules, for a game that isn't on the full SDK.
func sdkAssets(sdkDir, target, cardsDir string, only []string) ([]asset, error) {
	mods, err := listSdkModules(sdkDir)
	if err != nil {
		return nil, fmt.Errorf("read sdk dir %s: %v", sdkDir, err)
	}
	if len(only) > 0 {
		for _, o := range only {
			if !slices.Contains(mods, o) {
				return nil, fmt.Errorf("the SDK has no module called %s", o)
			}
		}
		mods = only
	}
	if len(mods) == 0 {
		return nil, fmt.Errorf("no .js modules found in %s", sdkDir)
	}
	if cardsDir == "" {
		cardsDir = filepath.Join(target, "..", "assets", "brand", "cards")
	}
	var out []asset
	add := func(name, dst string) error {
		b, err := os.ReadFile(filepath.Join(sdkDir, name))
		if err == nil {
			out = append(out, asset{name, b, dst})
		}
		return err
	}
	for _, m := range mods {
		if err := add(m, filepath.Join(target, m)); err != nil {
			return nil, err
		}
	}
	cards, err := os.ReadDir(filepath.Join(sdkDir, "cards"))
	if err != nil {
		return nil, err
	}
	for _, c := range cards {
		if strings.HasSuffix(c.Name(), ".webp") {
			if err := add(filepath.Join("cards", c.Name()), filepath.Join(cardsDir, c.Name())); err != nil {
				return nil, err
			}
		}
	}
	return out, nil
}

func cmdSync(sdkDir string, targets []string, cardsDir string, only []string, writeLock bool) error {
	if writeLock {
		all, err := sdkAssets(sdkDir, "", "", nil)
		if err != nil {
			return err
		}
		lock := SdkLock{EngineVersion: "0.11.0", Modules: map[string]string{}}
		for _, a := range all {
			lock.Modules[a.name] = sha12(a.data)
		}
		lb, _ := json.MarshalIndent(lock, "", "  ")
		if err := os.WriteFile(filepath.Join(sdkDir, "sdk-lock.json"), append(lb, '\n'), 0o644); err != nil {
			return err
		}
	}
	for _, t := range targets {
		assets, err := sdkAssets(sdkDir, t, cardsDir, only)
		if err != nil {
			return err
		}
		updated := 0
		keep := map[string]bool{}
		for _, a := range assets {
			keep[a.dst] = true
			if cur, err := os.ReadFile(a.dst); err == nil && bytes.Equal(cur, a.data) {
				continue
			}
			if err := os.MkdirAll(filepath.Dir(a.dst), 0o755); err != nil {
				return err
			}
			if err := os.WriteFile(a.dst, a.data, 0o644); err != nil {
				return err
			}
			updated++
		}
		// Repainted cards get a new hashed name, so clear out the ones they replaced.
		dir := filepath.Dir(assets[len(assets)-1].dst)
		for _, id := range []string{"wynter", "artery"} {
			old, _ := filepath.Glob(filepath.Join(dir, id+"-*-??????????.webp"))
			for _, f := range old {
				if !keep[f] {
					if err := os.Remove(f); err != nil {
						return err
					}
				}
			}
		}
		fmt.Printf("OK artery-sdk sync · %d/%d files synced -> %s\n", updated, len(assets), t)
	}
	return nil
}

func cmdCheck(sdkDir string, targets []string, cardsDir string, only []string) error {
	drift := 0
	for _, t := range targets {
		assets, err := sdkAssets(sdkDir, t, cardsDir, only)
		if err != nil {
			return err
		}
		bad := 0
		for _, a := range assets {
			got, err := os.ReadFile(a.dst)
			switch {
			case err != nil:
				fmt.Fprintf(os.Stderr, "DRIFT missing %s\n", a.dst)
				bad++
			case !bytes.Equal(a.data, got):
				fmt.Fprintf(os.Stderr, "DRIFT mismatch %s (%s != %s)\n", a.dst, sha12(a.data), sha12(got))
				bad++
			}
		}
		if bad == 0 {
			fmt.Printf("PASS artery-sdk check · %d files match the SDK in %s\n", len(assets), t)
		}
		drift += bad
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
import { ArteryBootLoader } from './artery-loader.js';

const boot = ArteryBootLoader.attach({ title: document.title, brandBasePath: './assets/brand' });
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
await boot.finish('READY');
`

// main3D opens with the title cards, then hands over an empty scene.
const main3D = `import { ArteryBootLoader } from './artery-loader.js';

const boot = ArteryBootLoader.attach({ title: document.title, brandBasePath: './assets/brand' });
// Load your game here and report progress: boot.setProgress(0.5, 'LOADING MODELS');
await boot.finish('READY');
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
		"workspace.blood":    "Workspace {\n    members: [\"core\", \"wasm\", \"cli\"]\n}\n",
		"blood-lint.json":    "{\n  \"lexicon\": false\n}\n",
		"core/package.blood": fmt.Sprintf("Package {\n    name: \"%s_core\"\n}\n", pkgIdent),
		"wasm/package.blood": fmt.Sprintf("Package {\n    name: \"%s_wasm\"\n    caps: []\n    ffi: Ffi {\n        symbols: [\"game_create\", \"game_step\"]\n    }\n    deps: [\n        Dep { name: \"%s_core\", source: .Path { path: \"../core\" } }\n    ]\n}\n", pkgIdent, pkgIdent),
		"cli/package.blood":  fmt.Sprintf("Package {\n    name: \"%s_cli\"\n    entry: \"%s_cli.main\"\n    deps: [\n        Dep { name: \"%s_core\", source: .Path { path: \"../core\" } }\n    ]\n}\n", pkgIdent, pkgIdent, pkgIdent),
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
  <script type="module" src="./src/main.js"></script>
</body>
</html>
`, title, slug, title),
	}

	files["site/src/main.js"] = main3D
	if flat {
		files["site/src/main.js"] = main2D
		files["site/index.html"] = strings.NewReplacer(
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

	if err := cmdSync(sdkDir, []string{filepath.Join(outDir, "site", "src")}, "", nil, false); err != nil {
		return err
	}
	fmt.Printf("OK artery-sdk init · scaffolded full Bloodlang + Artery v0.5 game workspace -> %s\n", outDir)
	return nil
}

func splitList(s string) []string {
	return strings.FieldsFunc(s, func(r rune) bool { return r == ',' || r == ' ' })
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
	cards := fs.String("cards", "", "Folder for the title card art (default: <target>/../assets/brand/cards)")
	only := fs.String("only", "", "Comma-separated modules, for a game that isn't on the full SDK")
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
		err = cmdSync(*sdkDir, targets, *cards, splitList(*only), true)
	case "check":
		if len(targets) == 0 {
			targets = multiFlag{
				filepath.Join(filepath.Dir(*sdkDir), "studio", "src"),
			}
		}
		err = cmdCheck(*sdkDir, targets, *cards, splitList(*only))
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
