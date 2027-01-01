// artery-sdk copies the SDK into games, checks it hasn't drifted, and starts new games.
// Eliminates copy-paste drift across Artery Studio and shipped Artery games (`league-of-light`, new slices).
//
// Commands:
//
//	artery-sdk sync  --sdk <artery/sdk> --target <game/site/src> [--target <studio/src> ...]
//	artery-sdk check --sdk <artery/sdk> --target <game/site/src>
//	Both also cover the title card art. --cards <dir> moves it, --only <a.js,b.js> narrows the modules.
//	artery-sdk init  --sdk <artery/sdk> --dir <new-game-dir> --slug <slug> --title "<Title>" [--2d | --3d]
package main

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"html"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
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

// engineOf reads which engine a game draws with, from the artery.json in the game's folder, which is the
// target or up to three folders above it, and never above the repo. A game from before the engines has none, and gets "".
func engineOf(target string) (string, error) {
	dir, err := filepath.Abs(target)
	if err != nil {
		return "", err
	}
	for i := 0; i < 4; i++ {
		file := filepath.Join(dir, "artery.json")
		b, err := os.ReadFile(file)
		if errors.Is(err, fs.ErrNotExist) {
			if _, err := os.Stat(filepath.Join(dir, ".git")); err == nil {
				return "", nil
			}
			dir = filepath.Dir(dir)
			continue
		}
		if err != nil {
			return "", err
		}
		var game struct {
			Engine string `json:"engine"`
		}
		if err := json.Unmarshal(b, &game); err != nil {
			return "", fmt.Errorf("%s: %v", file, err)
		}
		if game.Engine != "2d" && game.Engine != "3d" && game.Engine != "none" {
			return "", fmt.Errorf("%s: engine is %q, and it has to be \"2d\", \"3d\" or \"none\"", file, game.Engine)
		}
		return game.Engine, nil
	}
	return "", nil
}

var (
	contexts = regexp.MustCompile("getContext['\"`]?\\]?\\s*(?:\\?\\.)?\\s*\\(\\s*([^,)]*)")
	painting = regexp.MustCompile("^(?:['\"`](?:2d|bitmaprenderer)['\"`])?$") // nothing at all is somebody else's getContext
	renderer = regexp.MustCompile(`\bWebGL1?Renderer\b|\bWebGPURenderer\b|\bnavigator\s*\.\s*gpu\b|\bnew\s+(?:\w+\.)*Artery(?:Stage|Light)2D\b|\bnew\s+(?:PIXI|BABYLON|Phaser|pc)\.\w+`)
	imports  = regexp.MustCompile("\\b(?:from|import)\\s*\\(?\\s*['\"`]([^'\"`\\n]+)['\"`]")
	quoted   = regexp.MustCompile(`"([^"\n]+)"`)
	scripts  = regexp.MustCompile(`(?is)<script\b([^>]*)>(.*?)</script`)
	source   = regexp.MustCompile("(?i)\\bsrc\\s*=\\s*[\"']?([^\"'\\s>]+)")
	// Another engine, by package name or in an address. A copy in the game's own folder is read like any other file
	strangers = regexp.MustCompile(`(?i)(?:^|[/@])(?:three|pixi(?:\.js)?|pixijs|babylonjs|phaser|playcanvas|kaplay|kaboom|excalibur)(?:[/@.]|$)`)
	engines   = map[string]*regexp.Regexp{
		"3d": regexp.MustCompile(`\b(?:new|extends)\s+(?:\w+\.)*Engine3D\b|\bEngine3D\s+as\s+\w`),
		"2d": regexp.MustCompile(`\b(?:new|extends)\s+(?:\w+\.)*Engine2D\b|\bEngine2D\s+as\s+\w`),
	}
)

// readCode takes the comments out of JavaScript, minified or not. code keeps the words in quotes and bare
// leaves them out, so a game can talk about WebGL without being told off for it.
func readCode(src string) (code, bare string) {
	var full, quiet strings.Builder
	last, word := byte('\n'), "" // the last thing that counted, to tell a pattern from a division
	both := func(c byte) { full.WriteByte(c); quiet.WriteByte(c) }
	letter := func(c byte) bool {
		return c == '_' || c == '$' || c >= '0' && c <= '9' || c >= 'A' && c <= 'Z' || c >= 'a' && c <= 'z'
	}
	for i := 0; i < len(src); i++ {
		c := src[i]
		next := byte(0)
		if i+1 < len(src) {
			next = src[i+1]
		}
		pattern := strings.IndexByte("(,=:[!&|?{};+-*%~^<>\n", last) >= 0 || word == "return" || word == "typeof" || word == "case" || word == "of" || word == "in"
		switch {
		case c == '/' && next == '/':
			if n := strings.IndexByte(src[i:], '\n'); n >= 0 {
				i += n - 1
			} else {
				i = len(src)
			}
			continue
		case c == '/' && next == '*':
			if n := strings.Index(src[i+2:], "*/"); n >= 0 {
				i += n + 3
			} else {
				i = len(src)
			}
			both(' ')
			continue
		case c == '"' || c == '\'' || c == '`' || c == '/' && pattern:
			both(c)
			set := false
			for i++; i < len(src); i++ {
				d := src[i]
				if d == '\n' && c != '`' {
					both(d)
					break
				}
				if d == c && !set {
					both(d)
					break
				}
				full.WriteByte(d)
				if c == '`' {
					quiet.WriteByte(d) // it can have code in it
				}
				if d == '\\' && i+1 < len(src) {
					i++
					full.WriteByte(src[i])
				}
				if c == '/' {
					set = d == '[' || set && d != ']'
				}
			}
			last, word = '"', ""
			continue
		}
		both(c)
		if letter(c) {
			if !letter(last) || i > 0 && !letter(src[i-1]) {
				word = ""
			}
			word += string(c)
		} else if c != ' ' && c != '\t' && c != '\r' && c != '\n' {
			word = ""
		}
		if c != ' ' && c != '\t' && c != '\r' && c != '\n' {
			last = c
		}
	}
	return full.String(), quiet.String()
}

// drawsWith says what one piece of code draws with, when that isn't an engine, and notes which engines it makes.
func drawsWith(src, engine string, used map[string]bool) string {
	code, bare := readCode(src)
	// A bundle is one long line, where a quote read wrongly could hide all the rest. So those count as they are
	for _, line := range strings.Split(src, "\n") {
		if len(line) > 2000 {
			code, bare = code+"\n"+line, bare+"\n"+line
		}
	}
	for name, use := range engines {
		used[name] = used[name] || use.MatchString(bare)
	}
	if what := renderer.FindString(bare); what != "" {
		return what
	}
	for _, m := range contexts.FindAllStringSubmatch(code, -1) {
		if kind := strings.TrimSpace(m[1]); kind != "" && (engine == "none" || !painting.MatchString(kind)) {
			return "getContext(" + kind + ")"
		}
	}
	for _, m := range imports.FindAllStringSubmatch(code, -1) {
		if outside(m[1]) {
			return m[1]
		}
	}
	return ""
}

func outside(from string) bool {
	return !strings.HasPrefix(from, ".") && !strings.HasPrefix(from, "/") && strangers.MatchString(from)
}

// ownRenderers looks through everything a game ships for code that draws without Artery's engines. Improvements
// to an engine only reach the games that draw with it, so a game can't bring a second renderer.
func ownRenderers(sdkDir, target, engine string) ([]string, error) {
	// The SDK's own files are fine wherever a game keeps them
	shared := map[string]bool{}
	mods, err := listSdkModules(sdkDir)
	if err != nil {
		return nil, err
	}
	for _, m := range append(mods, filepath.Join("vendor", "three.js")) {
		b, err := os.ReadFile(filepath.Join(sdkDir, m))
		if err != nil {
			return nil, err
		}
		shared[sha12(b)] = true
	}
	var found []string
	used := map[string]bool{}
	err = filepath.WalkDir(filepath.Dir(filepath.Clean(target)), func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if d.IsDir() {
			if d.Name() == "node_modules" || d.Name() == ".git" {
				return filepath.SkipDir
			}
			return nil
		}
		ext := strings.ToLower(filepath.Ext(p))
		if !slices.Contains([]string{".js", ".mjs", ".cjs", ".jsx", ".ts", ".mts", ".tsx", ".html", ".htm"}, ext) {
			return nil
		}
		b, err := os.ReadFile(p)
		if err != nil {
			return err
		}
		if shared[sha12(b)] {
			return nil
		}
		what := ""
		if strings.HasPrefix(ext, ".htm") {
			for _, m := range scripts.FindAllStringSubmatch(string(b), -1) {
				if src := source.FindStringSubmatch(m[1]); what == "" && src != nil && outside(src[1]) {
					what = src[1]
				}
				if strings.Contains(strings.ToLower(m[1]), "importmap") {
					for _, q := range quoted.FindAllStringSubmatch(m[2], -1) {
						if what == "" && strings.Contains(q[1], "//") && outside(q[1]) {
							what = q[1]
						}
					}
				} else if w := drawsWith(m[2], engine, used); what == "" {
					what = w
				}
			}
		} else {
			what = drawsWith(string(b), engine, used)
		}
		if what != "" {
			found = append(found, fmt.Sprintf("%s draws for itself: %s", p, what))
		}
		return nil
	})
	if err != nil {
		return nil, err
	}
	for _, name := range []string{"2d", "3d"} {
		if engine == name && !used[name] {
			found = append(found, fmt.Sprintf("artery.json says %q, but nothing here makes an Engine%s", name, strings.ToUpper(name)))
		}
		// a 3D game may also draw flat things with the 2D engine, but only a 3D game gets Three.js
		if used[name] && (engine == "none" || engine == "2d" && name == "3d") {
			found = append(found, fmt.Sprintf("this game makes an Engine%s, but artery.json says %q", strings.ToUpper(name), engine))
		}
	}
	return found, nil
}

// leftovers are the parts of the 3D engine in a game that no longer uses it. A file the game has changed is its own.
func leftovers(sdkDir, target string, keep map[string]bool) ([]string, error) {
	var out []string
	for _, name := range []string{"artery-engine3d.js", filepath.Join("vendor", "three.js"), filepath.Join("vendor", licence)} {
		dst := filepath.Join(target, name)
		got, err := os.ReadFile(dst)
		if keep[dst] || errors.Is(err, fs.ErrNotExist) {
			continue
		}
		if err != nil {
			return nil, err
		}
		want, err := os.ReadFile(filepath.Join(sdkDir, name))
		if err != nil {
			return nil, err
		}
		if bytes.Equal(got, want) {
			out = append(out, dst)
		}
	}
	return out, nil
}

// licence is Three.js's, under a name of its own so it can't land on a licence the game already has.
const licence = "three-LICENSE"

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
	// The 3D engine brings Three.js with it, so only 3D games get the two
	engine := "3d"
	if target != "" {
		if engine, err = engineOf(target); err != nil {
			return nil, err
		}
	}
	solid := engine == "3d" || slices.Contains(only, "artery-engine3d.js")
	for _, m := range mods {
		if m == "artery-engine3d.js" && !solid {
			continue
		}
		if err := add(m, filepath.Join(target, m)); err != nil {
			return nil, err
		}
	}
	if solid && (len(only) == 0 || slices.Contains(only, "artery-engine3d.js")) {
		for _, v := range []string{"three.js", licence} {
			if err := add(filepath.Join("vendor", v), filepath.Join(target, "vendor", v)); err != nil {
				return nil, err
			}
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
		lock := SdkLock{EngineVersion: "0.15.0", Modules: map[string]string{}}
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
		if engine, err := engineOf(t); err != nil {
			return err
		} else if engine != "" && len(only) == 0 {
			old, err := leftovers(sdkDir, t, keep)
			if err != nil {
				return err
			}
			for _, f := range old {
				if err := os.Remove(f); err != nil {
					return err
				}
				fmt.Printf("OK artery-sdk sync · removed %s, which a game with this engine doesn't use\n", f)
			}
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
	drift, own := 0, 0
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
		engine, err := engineOf(t)
		if err != nil {
			return err
		}
		if engine == "" {
			fmt.Printf("NOTE %s has no artery.json, so nothing checked what draws it\n", t)
			continue
		}
		found, err := ownRenderers(sdkDir, t, engine)
		if err != nil {
			return err
		}
		for _, f := range found {
			fmt.Fprintf(os.Stderr, "ENGINE %s\n", f)
		}
		if len(found) == 0 {
			fmt.Printf("PASS artery-sdk check · nothing in %s draws without Artery (engine: %s)\n", t, engine)
		}
		own += len(found)
	}
	if drift > 0 {
		return fmt.Errorf("%d SDK drift mismatch(es) detected — run `artery-sdk sync`", drift)
	}
	if own > 0 {
		return errors.New("a game draws with Engine2D or Engine3D and never its own renderer. If an engine can't do something yet, add it to Artery")
	}
	return nil
}

var slugShape = regexp.MustCompile(`^[a-z][a-z0-9-]*$`)

// relativeTo finds Artery from the game's folder. A path is only worth writing down when the two sit
// near each other. Anything longer would name folders on this computer.
func relativeTo(game, artery string) string {
	from, err1 := filepath.Abs(game)
	to, err2 := filepath.Abs(artery)
	if err1 == nil && err2 == nil {
		if rel, err := filepath.Rel(from, to); err == nil && strings.Count(rel, "..") <= 3 {
			if rest := strings.TrimLeft(rel, "./"); rest == "" || rest == filepath.Base(to) {
				return rel
			}
		}
	}
	return "../artery"
}

func sameFolder(a, b string) bool {
	x, err1 := os.Stat(a)
	y, err2 := os.Stat(b)
	return err1 == nil && err2 == nil && os.SameFile(x, y)
}

// cmdInit starts a game from starters/shared and one of starters/empty, 2d or fps, then adds the SDK.
// A starter's from.json lists files it borrows from elsewhere in Artery, so nothing big is stored twice.
func cmdInit(sdkDir, outDir, slug, title, kind string) error {
	if slug == "" {
		slug = strings.Trim(regexp.MustCompile(`[^a-z0-9]+`).ReplaceAllString(strings.ToLower(filepath.Base(outDir)), "-"), "-")
	}
	if !slugShape.MatchString(slug) {
		return fmt.Errorf("%q can't be a slug. Pass --slug with small letters, numbers and dashes, starting with a letter", slug)
	}
	if title == "" {
		title = slug
	}
	if old, err := os.ReadDir(outDir); err == nil {
		for _, e := range old {
			if e.Name() != ".git" {
				return fmt.Errorf("%s already has files in it. Pick an empty folder", outDir)
			}
		}
	}
	root := filepath.Dir(filepath.Clean(sdkDir))
	fill := strings.NewReplacer("__TITLE__", title, "__SLUG__", slug, "__IDENT__", strings.ReplaceAll(slug, "-", "_"), "__ARTERY__", relativeTo(outDir, root))
	fillPage := strings.NewReplacer("__TITLE__", html.EscapeString(title), "__SLUG__", slug)

	put := func(src, rel string) error {
		b, err := os.ReadFile(src)
		if err != nil {
			return fmt.Errorf("a starter file is missing: %v", err)
		}
		switch filepath.Ext(rel) {
		case ".html":
			b = []byte(fillPage.Replace(string(b)))
		case ".js", ".mjs", ".css", ".json", ".md", ".just", ".blood", "":
			b = []byte(fill.Replace(string(b)))
		}
		dst := filepath.Join(outDir, rel)
		if err := os.MkdirAll(filepath.Dir(dst), 0o755); err != nil {
			return err
		}
		return os.WriteFile(dst, b, 0o644)
	}
	for _, part := range []string{"shared", kind} {
		base := filepath.Join(root, "starters", part)
		err := filepath.WalkDir(base, func(p string, d fs.DirEntry, err error) error {
			if err != nil || d.IsDir() || d.Name() == ".DS_Store" {
				return err
			}
			rel, err := filepath.Rel(base, p)
			if err != nil || rel == "from.json" {
				return err
			}
			return put(p, rel)
		})
		if err != nil {
			return err
		}
		borrowed := map[string]string{}
		b, err := os.ReadFile(filepath.Join(base, "from.json"))
		if errors.Is(err, fs.ErrNotExist) {
			continue
		}
		if err == nil {
			err = json.Unmarshal(b, &borrowed)
		}
		if err != nil {
			return err
		}
		for rel, src := range borrowed {
			if err := put(filepath.Join(root, src), rel); err != nil {
				return err
			}
		}
	}
	if err := cmdSync(sdkDir, []string{filepath.Join(outDir, "site", "src")}, "", nil, false); err != nil {
		return err
	}
	fmt.Printf("OK artery-sdk init · %s is ready. cd %s, run `just serve` and open http://localhost:4900\n", title, outDir)
	if to, err := filepath.Abs(root); err == nil && !sameFolder(filepath.Join(outDir, relativeTo(outDir, root)), to) {
		fmt.Printf("   Artery isn't next to this game, so its recipes need to know where it is: export ARTERY_ROOT=%q\n", to)
	}
	return nil
}

// findSdk looks beside this program, then in the folder it's run from.
func findSdk() string {
	if exe, err := os.Executable(); err == nil {
		if exe, err = filepath.EvalSymlinks(exe); err == nil {
			sdk := filepath.Join(filepath.Dir(exe), "..", "sdk")
			if _, err := os.Stat(filepath.Join(sdk, "sdk-lock.json")); err == nil {
				return sdk
			}
		}
	}
	return "sdk"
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
	flags := flag.NewFlagSet(sub, flag.ExitOnError)
	sdkDir := flags.String("sdk", findSdk(), "Path to artery/sdk directory")
	var targets multiFlag
	flags.Var(&targets, "target", "Target src directory to sync/check (repeatable)")
	cards := flags.String("cards", "", "Folder for the title card art (default: <target>/../assets/brand/cards)")
	only := flags.String("only", "", "Comma-separated modules, for a game that isn't on the full SDK")
	outDir := flags.String("dir", "", "Output directory for init")
	slug := flags.String("slug", "", "Game slug for init")
	title := flags.String("title", "", "Game title for init")
	flat := flags.Bool("2d", false, "Start from a playable side-scroller")
	fps := flags.Bool("fps", false, "Start from a playable first-person game")
	flags.BoolVar(fps, "3d", false, "The same as --fps, the starter for the 3D engine")
	_ = flags.Parse(os.Args[2:])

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
		kind := "empty"
		switch {
		case *flat && *fps:
			fmt.Fprintln(os.Stderr, "artery-sdk init takes --2d or --fps, not both")
			os.Exit(2)
		case *flat:
			kind = "2d"
		case *fps:
			kind = "fps"
		}
		err = cmdInit(*sdkDir, *outDir, *slug, *title, kind)
	default:
		fmt.Fprintf(os.Stderr, "unknown command %q (expected sync, check, or init)\n", sub)
		os.Exit(2)
	}
	if err != nil {
		fmt.Fprintf(os.Stderr, "artery-sdk %s: %v\n", sub, err)
		os.Exit(1)
	}
}
