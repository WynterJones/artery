package main

import (
	"bytes"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
)

var (
	contexts = regexp.MustCompile("getContext['\"`]?\\]?\\s*(?:\\?\\.)?\\s*\\(\\s*([^,)]*)")
	painting = regexp.MustCompile("^(?:['\"`](?:2d|bitmaprenderer)['\"`])?$") // nothing at all is somebody else's getContext
	renderer = regexp.MustCompile(`\bWebGL1?Renderer\b|\bWebGPURenderer\b|\bnavigator\s*\.\s*gpu\b|\bnew\s+(?:\w+\.)*Artery(?:Stage|Light)2D\b|\bnew\s+(?:PIXI|BABYLON|Phaser|pc)\.\w+`)
	imports  = regexp.MustCompile("\\b(?:from|import)\\s*\\(?\\s*['\"`]([^'\"`\\n]+)['\"`]")
	quoted   = regexp.MustCompile(`"([^"\n]+)"`)
	scripts  = regexp.MustCompile(`(?is)<script\b([^>]*)>(.*?)</script`)
	source   = regexp.MustCompile("(?i)\\bsrc\\s*=\\s*[\"']?([^\"'\\s>]+)")
	stamped  = regexp.MustCompile(`(-[0-9a-f]{8,64})\.js$`)
	// Another engine, by package name or in an address. A copy in the game's own folder is read like any other file
	strangers = regexp.MustCompile(`(?i)(?:^|[/@])(?:three|pixi(?:\.js)?|pixijs|babylonjs|phaser|playcanvas|kaplay|kaboom|excalibur)(?:[/@.]|$)`)
	classes   = regexp.MustCompile(`\bexport\s+class\s+(\w+)`)
)

// makes finds code that makes, extends or renames any of these classes.
func makes(names ...string) *regexp.Regexp {
	any := "(?:" + strings.Join(names, "|") + ")"
	return regexp.MustCompile(`\b(?:new|extends)\s+(?:\w+\.)*` + any + `\b|\b` + any + `\s+as\s+\w`)
}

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
func drawsWith(src, engine string, engines map[string]*regexp.Regexp, used map[string]bool) string {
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
	// Two slashes start an address on somebody else's site, one is this game's own folder
	local := strings.HasPrefix(from, ".") || strings.HasPrefix(from, "/") && !strings.HasPrefix(from, "//")
	return !local && strangers.MatchString(from)
}

// ownRenderers looks through everything a game ships for code that draws without Artery's engines. Improvements
// to an engine only reach the games that draw with it, so a game can't bring a second renderer.
func ownRenderers(sdkDir, target, engine string) ([]string, error) {
	// The SDK's own files are fine wherever a game keeps them
	shared := map[string]bool{}
	// and a game can have its engine made for it by one of them, like the side-scroller's view
	names := map[string][]string{"2d": {"Engine2D"}, "3d": {"Engine3D"}}
	direct := map[string]*regexp.Regexp{"2d": makes("Engine2D"), "3d": makes("Engine3D")}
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
		if m == filepath.Join("vendor", "three.js") {
			continue
		}
		_, bare := readCode(string(b))
		for name, use := range direct {
			if use.MatchString(bare) {
				for _, c := range classes.FindAllStringSubmatch(bare, -1) {
					names[name] = append(names[name], c[1])
				}
			}
		}
	}
	// So are the copies an older release handed out. A game that's only behind hasn't brought its own renderer
	all, err := releases(sdkDir)
	if err != nil {
		return nil, err
	}
	for _, old := range all[1:] {
		for name, sum := range old.modules {
			if _, still := all[0].modules[name]; still || name == "vendor/three.js" {
				shared[sum] = true
			}
		}
	}
	engines := map[string]*regexp.Regexp{"2d": makes(names["2d"]...), "3d": makes(names["3d"]...)}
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
		// A published copy has a stamp in its name, and in the names of the files it imports
		if m := stamped.FindStringSubmatch(d.Name()); m != nil && shared[sha12(bytes.ReplaceAll(b, []byte(m[1]+".js"), []byte(".js")))] {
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
				} else if w := drawsWith(m[2], engine, engines, used); what == "" {
					what = w
				}
			}
		} else {
			what = drawsWith(string(b), engine, engines, used)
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
