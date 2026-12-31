package main

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
)

// Kind says what a part has to survive once it leaves the concept image.
type Kind string

const (
	KindFrame  Kind = "frame"  // 9-sliced panel, blade or bezel that stretches to any size
	KindCutout Kind = "cutout" // one transparent sprite: character, prop, weapon
	KindSheet  Kind = "sheet"  // a grid of cutouts painted together so they match, split into cells
	KindPlate  Kind = "plate"  // opaque background or scene card

	kindLayer Kind = "layer" // one depth of a scene. Scenes make these, so a catalog can't ask for one
)

// Group links one or more views to the concept image that directs them.
type Group struct {
	Views     []string `json:"views"`
	Art       string   `json:"art"`
	Portrait  string   `json:"portrait,omitempty"`
	Direction string   `json:"direction"`
}

// Part is one layer recreated from a concept as its own clean asset.
type Part struct {
	ID     string     `json:"id"`
	Kind   Kind       `json:"kind"`
	From   string     `json:"from"`             // view whose concept this part belongs to
	Layer  string     `json:"layer,omitempty"`  // "scene/layer" to lift this part out of, instead of painting it again
	Box    [4]float64 `json:"box,omitempty"`    // x, y, w, h as fractions of the concept, used as a close-up reference
	Refs   []string   `json:"refs,omitempty"`   // extra references, e.g. a portrait that fixes a character's face
	Prompt string     `json:"prompt"`           // what to paint, without the shared rules the tool adds
	Width  int        `json:"width"`            // shipped width in pixels (per cell for a sheet)
	Slice  [4]float64 `json:"slice,omitempty"`  // frame: top, right, bottom, left as fractions of the trimmed art
	Scale  float64    `json:"scale,omitempty"`  // frame: CSS px per image px for the border (default 0.5, i.e. retina)
	Hollow bool       `json:"hollow,omitempty"` // frame: leave the middle out, for bezels over live canvas
	Cells  []string   `json:"cells,omitempty"`  // sheet: ids in reading order
	Cols   int        `json:"cols,omitempty"`   // sheet: columns
	Bleed  []string   `json:"bleed,omitempty"`  // cutout: edges it may run off, e.g. ["bottom"] for a waist-up character
	MaxKB  int        `json:"max_kb,omitempty"` // download budget per file (default 120)

	scene, layer string // set on a scene's own layers
	depth        float64
}

// Kit describes where the finished layers land in the game.
type Kit struct {
	Dir    string  `json:"dir"`           // e.g. site/assets/kit
	URL    string  `json:"url"`           // e.g. /assets/kit
	CSS    string  `json:"css,omitempty"` // generated stylesheet
	JS     string  `json:"js,omitempty"`  // generated ES module for canvas and WebGL games
	Scenes []Scene `json:"scenes,omitempty"`
	Parts  []Part  `json:"parts"`
}

// Catalog is _PLANS/game-art.json. It keeps the GangstaBricks fields, so that file loads unchanged.
type Catalog struct {
	Style   string              `json:"style"`
	HTML    string              `json:"html,omitempty"`  // page scanned for data-art-view and dialogs
	Views   []string            `json:"views,omitempty"` // views that only exist in code
	Refs    []string            `json:"refs,omitempty"`  // images attached to every generation
	Groups  []Group             `json:"groups"`
	Prompts map[string]string   `json:"prompts"`
	Legacy  map[string][]string `json:"legacy,omitempty"` // older art whose prompt was never saved
	Kit     *Kit                `json:"kit,omitempty"`
}

const catalogRel = "_PLANS/game-art.json"

var idRe = regexp.MustCompile(`^[a-z0-9]+(?:-[a-z0-9]+)*$`)

func loadCatalog(root string) (*Catalog, error) {
	raw, err := os.ReadFile(filepath.Join(root, catalogRel))
	if err != nil {
		return nil, fmt.Errorf("%w (start one with `artery-art init`)", err)
	}
	var c Catalog
	dec := json.NewDecoder(strings.NewReader(string(raw)))
	if err := dec.Decode(&c); err != nil {
		return nil, fmt.Errorf("%s: %w", catalogRel, err)
	}
	return &c, c.validate()
}

func (c *Catalog) validate() error {
	if strings.TrimSpace(c.Style) == "" {
		return fmt.Errorf("%s: write the game's art direction in \"style\"", catalogRel)
	}
	if c.Kit == nil {
		return nil
	}
	if c.Kit.Dir == "" || c.Kit.URL == "" || c.Kit.CSS+c.Kit.JS == "" {
		return fmt.Errorf("kit needs dir, url and a css or js file to write")
	}
	for _, p := range []string{c.Kit.Dir, c.Kit.CSS, c.Kit.JS} {
		if p != "" && !insideProject(p) {
			return fmt.Errorf("kit path leaves the project: %s", p)
		}
	}
	seen := map[string]bool{}
	claim := func(id string) error {
		if !idRe.MatchString(id) {
			return fmt.Errorf("part id %q must be kebab-case", id)
		}
		if seen[id] {
			return fmt.Errorf("duplicate part id %q", id)
		}
		seen[id] = true
		return nil
	}
	for _, p := range c.Kit.Parts {
		if err := claim(p.ID); err != nil {
			return err
		}
		if (strings.TrimSpace(p.Prompt) == "" && p.Layer == "") || p.Width <= 0 {
			return fmt.Errorf("part %s needs a width, and a prompt or a layer to come from", p.ID)
		}
		if p.Layer != "" && (!c.Kit.hasLayer(p.Layer) || p.Box[2] <= 0 || p.Box[3] <= 0) {
			return fmt.Errorf("part %s needs a real \"scene/layer\" and a box around it, and %q isn't one", p.ID, p.Layer)
		}
		if c.group(p.From) == nil {
			return fmt.Errorf("part %s comes from %q, which has no concept", p.ID, p.From)
		}
		switch p.Kind {
		case KindFrame:
			s := p.Slice
			if s[0] <= 0 || s[1] <= 0 || s[2] <= 0 || s[3] <= 0 || s[0]+s[2] >= 1 || s[1]+s[3] >= 1 {
				return fmt.Errorf("frame %s needs slice [top,right,bottom,left] fractions that leave a middle", p.ID)
			}
		case KindSheet:
			if len(p.Cells) == 0 || p.Cols <= 0 {
				return fmt.Errorf("sheet %s needs cells and cols", p.ID)
			}
			for _, cell := range p.Cells {
				if err := claim(cell); err != nil {
					return fmt.Errorf("sheet %s: %w", p.ID, err)
				}
			}
		case KindCutout, KindPlate:
		default:
			return fmt.Errorf("part %s has unknown kind %q (frame, cutout, sheet or plate)", p.ID, p.Kind)
		}
	}
	return c.validateScenes(claim)
}

func insideProject(rel string) bool {
	return filepath.IsLocal(filepath.FromSlash(rel))
}

func (c *Catalog) group(view string) *Group {
	for i := range c.Groups {
		for _, v := range c.Groups[i].Views {
			if v == view {
				return &c.Groups[i]
			}
		}
	}
	return nil
}

func (c *Catalog) save(root string) error {
	f, err := os.CreateTemp(filepath.Join(root, "_PLANS"), ".game-art-*")
	if err != nil {
		return err
	}
	defer os.Remove(f.Name())
	enc := json.NewEncoder(f)
	enc.SetEscapeHTML(false)
	enc.SetIndent("", "  ")
	if err := enc.Encode(c); err != nil {
		return err
	}
	if err := f.Close(); err != nil {
		return err
	}
	if err := os.Chmod(f.Name(), 0o644); err != nil {
		return err
	}
	return os.Rename(f.Name(), filepath.Join(root, catalogRel))
}

var (
	commentRe = regexp.MustCompile(`(?s)<!--.*?-->`)
	viewRe    = regexp.MustCompile(`\bdata-art-view="([^"]+)"`)
	dialogRe  = regexp.MustCompile(`(?s)<dialog\b[^>]*>`)
	dlgIDRe   = regexp.MustCompile(`\bid="([^"]+)"`)
)

// requiredViews lists every screen the game has: the ones named in the catalog plus every
// data-art-view in the page. A <dialog> with no data-art-view is a popup nobody designed.
func (c *Catalog) requiredViews(root string) ([]string, []string, error) {
	set := map[string]bool{}
	var problems []string
	for _, v := range c.Views {
		set[v] = true
	}
	if c.HTML != "" {
		raw, err := os.ReadFile(filepath.Join(root, c.HTML))
		if err != nil {
			return nil, nil, err
		}
		html := commentRe.ReplaceAllString(string(raw), "")
		for _, m := range viewRe.FindAllStringSubmatch(html, -1) {
			for _, v := range strings.Fields(m[1]) {
				set[v] = true
			}
		}
		for _, tag := range dialogRe.FindAllString(html, -1) {
			if !viewRe.MatchString(tag) {
				name := "a <dialog>"
				if id := dlgIDRe.FindStringSubmatch(tag); id != nil {
					name = "<dialog id=\"" + id[1] + "\">"
				}
				problems = append(problems, name+" has no data-art-view, so no concept covers it")
			}
		}
	}
	views := make([]string, 0, len(set))
	for v := range set {
		views = append(views, v)
	}
	sort.Strings(views)
	return views, problems, nil
}

func isImage(b []byte) bool {
	png := len(b) > 8 && string(b[:8]) == "\x89PNG\r\n\x1a\n"
	webp := len(b) > 12 && string(b[:4]) == "RIFF" && string(b[8:12]) == "WEBP"
	return len(b) >= 1024 && (png || webp)
}

// checkConcepts is the build gate: every view has a real image, a saved prompt and a decision.
func (c *Catalog) checkConcepts(root string) (views, images int, problems []string, err error) {
	required, problems, err := c.requiredViews(root)
	if err != nil {
		return 0, 0, nil, err
	}
	covered := map[string]bool{}
	arts := map[string]bool{}
	for _, g := range c.Groups {
		if len(g.Views) == 0 || strings.TrimSpace(g.Direction) == "" {
			problems = append(problems, "no view or design decision recorded for "+g.Art)
		}
		if g.Portrait != "" && g.Portrait == g.Art {
			problems = append(problems, "use a different portrait composition than "+g.Art)
		}
		for _, v := range g.Views {
			if covered[v] {
				problems = append(problems, "two concepts claim the view "+v)
			}
			covered[v] = true
		}
		for _, art := range []string{g.Art, g.Portrait} {
			if art == "" || arts[art] {
				continue
			}
			arts[art] = true
			if !insideProject(art) {
				problems = append(problems, "concept is outside the project: "+art)
				continue
			}
			b, rerr := os.ReadFile(filepath.Join(root, art))
			if rerr != nil || !isImage(b) {
				problems = append(problems, "missing or invalid PNG/WebP concept: "+art)
			}
			if strings.TrimSpace(c.Prompts[art]) == "" && len(c.Legacy[art]) == 0 {
				problems = append(problems, "save the prompt for "+art)
			}
		}
	}
	for _, v := range required {
		if !covered[v] {
			problems = append(problems, "no concept art for the view \""+v+"\"")
		}
	}
	return len(covered), len(arts), problems, nil
}
