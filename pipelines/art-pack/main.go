// artery-art turns AI concept art into a real game screen, one checked step at a time.
//
//	concept  Paint the whole screen first, from the game's art direction and a live screenshot.
//	layers   Split that painting into aligned transparent layers with Nano Banana 3.
//	cut      Recreate each panel, icon, character and background as its own clean layer.
//	pack     Trim, defringe, 9-slice, split sheets and write hashed WebP + CSS + JS. Free to re-run.
//	compare  Put the concept beside the running game.
//	check    Build gate: no screen without a concept, no stale or hand-edited kit.
package main

import (
	"flag"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"time"
)

const usage = `artery-art <command> [--dir <game>] ...

  init                                 start _PLANS/game-art.json
  brief   <view> "<player goal>"       print the image prompt, spend nothing
  concept <view> "<player goal>"       paint the screen (--portrait, --shot <live.png>, --redo)
          pass more view/goal pairs to paint several at once
  layers  [scene ...]                  split a concept into aligned layers (--via gemini|replicate)
  cut     [part ...]                   lift parts out of those layers, or repaint them (default: the missing ones)
  pack                                 build the kit from the saved cuts
  compare <view> <shot> [out.png]      concept beside the running game (--portrait)
  check                                build gate
`

// A view is "title", "place/docks" or "raid-alert".
var viewNameRe = regexp.MustCompile(`^[a-z0-9]+(?:[-/][a-z0-9]+)*$`)

type options struct {
	dir      string
	portrait bool
	redo     bool
	parallel int
	via      string
	timeout  time.Duration
	shots    multi
	args     []string
}

type multi []string

func (m *multi) String() string     { return strings.Join(*m, ",") }
func (m *multi) Set(v string) error { *m = append(*m, v); return nil }

// parse lets flags sit before or after the words, which is how people type them.
func parse(argv []string) (options, error) {
	o := options{}
	fs := flag.NewFlagSet("artery-art", flag.ContinueOnError)
	fs.StringVar(&o.dir, "dir", ".", "game project root")
	fs.BoolVar(&o.portrait, "portrait", false, "phone composition")
	fs.BoolVar(&o.redo, "redo", false, "replace art that already exists")
	fs.IntVar(&o.parallel, "parallel", 4, "generations at once")
	fs.DurationVar(&o.timeout, "timeout", 8*time.Minute, "limit per generation")
	fs.StringVar(&o.via, "via", "", "layers: gemini or replicate (default: Gemini, then Replicate if it has no credit)")
	fs.Var(&o.shots, "shot", "live screenshot the concept should build on (repeatable)")
	for {
		if err := fs.Parse(argv); err != nil {
			return o, err
		}
		rest := fs.Args()
		if len(rest) == 0 {
			break
		}
		o.args = append(o.args, rest[0])
		argv = rest[1:]
	}
	var err error
	o.dir, err = filepath.Abs(o.dir)
	return o, err
}

const starter = `{
  "style": "",
  "html": "site/index.html",
  "views": [],
  "refs": [],
  "groups": [],
  "prompts": {},
  "kit": { "dir": "site/assets/kit", "url": "/assets/kit", "css": "site/src/art-kit.css", "js": "site/src/data/art-kit.js", "parts": [] }
}
`

func cmdInit(o options) error {
	p := filepath.Join(o.dir, catalogRel)
	if _, err := os.Stat(p); err == nil {
		return fmt.Errorf("%s already exists", catalogRel)
	}
	if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
		return err
	}
	if err := os.WriteFile(p, []byte(starter), 0o644); err != nil {
		return err
	}
	fmt.Println("OK wrote " + catalogRel + ". Fill in \"style\", then paint the first screen with `artery-art concept`.")
	return nil
}

func pairs(args []string) ([][2]string, error) {
	if len(args) == 0 || len(args)%2 != 0 {
		return nil, fmt.Errorf("give each view with the player's goal: concept title \"start the first case\"")
	}
	var out [][2]string
	for i := 0; i < len(args); i += 2 {
		if !viewNameRe.MatchString(args[i]) || strings.TrimSpace(args[i+1]) == "" {
			return nil, fmt.Errorf("%q needs to be a view name followed by a goal", args[i])
		}
		out = append(out, [2]string{args[i], args[i+1]})
	}
	return out, nil
}

func direction(c *Catalog, view string) string {
	if g := c.group(view); g != nil {
		return g.Direction
	}
	return ""
}

func absAll(root string, rels []string) ([]string, error) {
	var out []string
	for _, r := range rels {
		p := r
		if !filepath.IsAbs(p) {
			p = filepath.Join(root, r)
		}
		if _, err := os.Stat(p); err != nil {
			return nil, fmt.Errorf("reference image: %w", err)
		}
		out = append(out, p)
	}
	return out, nil
}

func cmdConcept(o options, c *Catalog) error {
	want, err := pairs(o.args)
	if err != nil {
		return err
	}
	cwd, err := os.Getwd()
	if err != nil {
		return err
	}
	shots, err := absAll(cwd, o.shots)
	if err != nil {
		return err
	}
	if len(shots) > 0 && len(shots) != len(want) {
		return fmt.Errorf("pass one --shot per view, in the same order")
	}
	refs, err := absAll(o.dir, c.Refs)
	if err != nil {
		return err
	}
	tmp, err := os.MkdirTemp("", "artery-art-concept-*")
	if err != nil {
		return err
	}
	defer os.RemoveAll(tmp)
	var jobs []job
	var rels []string
	for i, w := range want {
		name := strings.ReplaceAll(w[0], "/", "-")
		if o.portrait {
			name += "-tall"
		}
		rel := "_PLANS/art/concepts/" + name + ".webp"
		if _, err := os.Stat(filepath.Join(o.dir, rel)); err == nil && !o.redo {
			return fmt.Errorf("%s already exists. Pass --redo to replace it", rel)
		}
		prompt := conceptPrompt(c, w[0], w[1], o.portrait, direction(c, w[0]))
		var in []string
		if len(shots) > 0 {
			in = append(in, shots[i])
			prompt += "\nThe first attached image is the running game today. Keep its 3D world look, camera and real copy. Replace its flat interface with the art-directed one."
		}
		if g := c.group(w[0]); o.portrait && g != nil && g.Art != "" {
			in = append(in, filepath.Join(o.dir, g.Art))
			prompt += "\nThe next attached image is the approved desktop concept. Keep the same pieces, cast and palette."
		}
		if len(refs) > 0 {
			prompt += "\nThe remaining attached images are official brand art. Reproduce the logo as it is, never redraw it."
		}
		jobs = append(jobs, job{name: rel, prompt: prompt, refs: append(in, refs...), out: filepath.Join(tmp, name+".png")})
		rels = append(rels, rel)
	}
	return paintAll(jobs, o.parallel, o.timeout, func(i int) error {
		dst := filepath.Join(o.dir, rels[i])
		if err := os.MkdirAll(filepath.Dir(dst), 0o755); err != nil {
			return err
		}
		if err := magick(jobs[i].out, "-resize", "1600x1600>", "-quality", "86", dst); err != nil {
			return err
		}
		// Generations take minutes. Start from the file as it is now, so edits made meanwhile survive.
		c, err := loadCatalog(o.dir)
		if err != nil {
			return err
		}
		if c.Prompts == nil {
			c.Prompts = map[string]string{}
		}
		c.Prompts[rels[i]] = jobs[i].prompt
		g := c.group(want[i][0])
		if g == nil {
			c.Groups = append(c.Groups, Group{Views: []string{want[i][0]}})
			g = &c.Groups[len(c.Groups)-1]
		}
		if o.portrait {
			g.Portrait = rels[i]
		} else {
			g.Art = rels[i]
		}
		return c.save(o.dir)
	})
}

func cmdCut(o options, c *Catalog) error {
	if c.Kit == nil || len(c.Kit.Parts) == 0 {
		return fmt.Errorf("list the layers under kit.parts in %s first", catalogRel)
	}
	named := map[string]bool{}
	for _, a := range o.args {
		named[a] = true
	}
	tmp, err := os.MkdirTemp("", "artery-art-cut-*")
	if err != nil {
		return err
	}
	defer os.RemoveAll(tmp)
	var jobs []job
	var ids []string
	lifted := 0
	if err := os.MkdirAll(filepath.Join(o.dir, cutDir), 0o755); err != nil {
		return err
	}
	for _, p := range c.Kit.Parts {
		_, statErr := os.Stat(cutPath(o.dir, p.ID))
		if (len(named) > 0 && !named[p.ID]) || (len(named) == 0 && statErr == nil && !o.redo) {
			delete(named, p.ID)
			continue
		}
		delete(named, p.ID)
		if p.Layer != "" {
			if err := lift(o.dir, p); err != nil {
				return err
			}
			lifted++
			continue
		}
		concept := filepath.Join(o.dir, c.group(p.From).Art)
		refs := []string{concept}
		prompt := partPrompt(c, p)
		if p.Box[2] > 0 && p.Box[3] > 0 {
			img, err := decode(concept)
			if err != nil {
				return err
			}
			w, h := float64(img.Rect.Dx()), float64(img.Rect.Dy())
			crop := filepath.Join(tmp, p.ID+".crop.png")
			geom := fmt.Sprintf("%dx%d+%d+%d", int(p.Box[2]*w), int(p.Box[3]*h), int(p.Box[0]*w), int(p.Box[1]*h))
			if err := magick(concept, "-crop", geom, "+repage", crop); err != nil {
				return err
			}
			refs = append(refs, crop)
			prompt += "\nThe second attached image is a close-up of the exact piece to recreate."
		}
		extra, err := absAll(o.dir, p.Refs)
		if err != nil {
			return err
		}
		if len(extra) > 0 {
			prompt += "\nThe remaining attached images fix the identity. Match those faces, clothes or shapes."
		}
		jobs = append(jobs, job{name: p.ID, prompt: prompt, refs: append(refs, extra...), out: filepath.Join(tmp, p.ID+".png"), alpha: p.Kind != KindPlate})
		ids = append(ids, p.ID)
	}
	for id := range named {
		return fmt.Errorf("no part called %q in the catalog", id)
	}
	if lifted > 0 {
		fmt.Printf("OK lifted %d parts out of their layers, no painting needed\n", lifted)
	}
	if len(jobs) == 0 {
		if lifted == 0 {
			fmt.Println("OK every part is already cut. Name one to redo it.")
		}
		return nil
	}
	return paintAll(jobs, o.parallel, o.timeout, func(i int) error {
		return magick(jobs[i].out, "-quality", "95", "-define", "webp:alpha-quality=100", cutPath(o.dir, ids[i]))
	})
}

func cmdCompare(o options, c *Catalog) error {
	if len(o.args) < 2 {
		return fmt.Errorf("usage: compare <view> <screenshot> [out.png]")
	}
	g := c.group(o.args[0])
	if g == nil {
		return fmt.Errorf("no concept for %q", o.args[0])
	}
	art := g.Art
	if o.portrait {
		art = g.Portrait
	}
	if art == "" {
		return fmt.Errorf("%q has no concept for that shape", o.args[0])
	}
	out := strings.ReplaceAll(o.args[0], "/", "-") + "-compare.png"
	if len(o.args) > 2 {
		out = o.args[2]
	}
	if err := magick("(", filepath.Join(o.dir, art), "-resize", "x900", ")", "(", o.args[1], "-resize", "x900", ")",
		"-background", "#0b0d10", "-gravity", "center", "+smush", "24", "-bordercolor", "#0b0d10", "-border", "24", out); err != nil {
		return err
	}
	fmt.Println("OK concept on the left, game on the right -> " + out)
	return nil
}

func cmdCheck(o options, c *Catalog) error {
	views, images, problems, err := c.checkConcepts(o.dir)
	if err != nil {
		return err
	}
	layers, more := checkKit(o.dir, c)
	if problems = append(problems, more...); len(problems) > 0 {
		return fmt.Errorf("%d problem(s):\n  - %s", len(problems), strings.Join(problems, "\n  - "))
	}
	fmt.Printf("OK artery-art check · %d views on %d concepts · %d kit layers\n", views, images, layers)
	return nil
}

func run(argv []string) error {
	if len(argv) == 0 {
		return fmt.Errorf("%s", usage)
	}
	o, err := parse(argv[1:])
	if err != nil {
		return err
	}
	if argv[0] == "init" {
		return cmdInit(o)
	}
	cmds := map[string]func(options, *Catalog) error{
		"concept": cmdConcept, "layers": cmdLayers, "cut": cmdCut, "compare": cmdCompare, "check": cmdCheck,
		"pack": func(o options, c *Catalog) error { return pack(o.dir, c) },
		"brief": func(o options, c *Catalog) error {
			want, err := pairs(o.args)
			if err != nil {
				return err
			}
			for _, w := range want {
				fmt.Println(conceptPrompt(c, w[0], w[1], o.portrait, direction(c, w[0])))
			}
			return nil
		},
	}
	cmd := cmds[argv[0]]
	if cmd == nil {
		return fmt.Errorf("unknown command %q\n\n%s", argv[0], usage)
	}
	c, err := loadCatalog(o.dir)
	if err != nil {
		return err
	}
	return cmd(o, c)
}

func main() {
	if err := run(os.Args[1:]); err != nil {
		fmt.Fprintln(os.Stderr, "artery-art:", err)
		os.Exit(1)
	}
}
