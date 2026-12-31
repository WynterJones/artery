package main

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"image"
	"image/png"
	"math"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"sort"
	"strings"
	"sync"
)

const (
	cutDir  = "_PLANS/art/cut" // isolated layers as generated, kept so a kit can be re-packed for free
	lockRel = "_PLANS/art/kit-lock.json"

	defaultMaxKB = 120

	partSpeck  = 400   // a part is one subject, so anything much smaller is dirt
	layerSpeck = 40000 // a layer can hold a truck and a gull
)

type asset struct {
	ID     string  `json:"id"`
	File   string  `json:"file"`
	W      int     `json:"w"`
	H      int     `json:"h"`
	Slice  *[4]int `json:"slice,omitempty"`
	Scale  float64 `json:"scale,omitempty"`
	Hollow bool    `json:"hollow,omitempty"`

	// Where a scene layer sits in its scene, in shipped pixels.
	X     int     `json:"x,omitempty"`
	Y     int     `json:"y,omitempty"`
	Scene string  `json:"scene,omitempty"`
	Layer string  `json:"layer,omitempty"`
	Depth float64 `json:"depth,omitempty"`
}

type lockEntry struct {
	Source string  `json:"source"`
	Spec   string  `json:"spec"`
	Assets []asset `json:"assets"`
}

type kitLock struct {
	Parts   map[string]lockEntry `json:"parts"`
	Outputs map[string]string    `json:"outputs"`
}

func hash(b []byte) string {
	h := sha256.Sum256(b)
	return hex.EncodeToString(h[:])[:16]
}

// packVersion goes into every spec hash. Raise it when the packer itself changes its pixels.
const packVersion = "2"

// specHash covers what changes the packed pixels. Rewording a prompt doesn't make a kit stale.
func specHash(p Part) string {
	p.Prompt, p.From, p.Layer, p.Refs, p.Box, p.MaxKB = "", "", "", nil, [4]float64{}, 0
	b, _ := json.Marshal(p)
	if p.scene != "" {
		b = fmt.Append(b, p.depth)
	}
	return hash(append(b, packVersion...))
}

func cutPath(root, id string) string { return filepath.Join(root, cutDir, id+".webp") }

func decode(path string) (*image.NRGBA, error) {
	out, err := exec.Command("magick", path, "-colorspace", "sRGB", "-depth", "8", "-define", "png:compression-level=1", "PNG32:-").Output()
	if err != nil {
		return nil, fmt.Errorf("read %s: %w", path, err)
	}
	img, err := png.Decode(bytes.NewReader(out))
	if err != nil {
		return nil, err
	}
	return toNRGBA(img), nil
}

// ship scales a layer to its final width and writes a content-hashed WebP.
func ship(img *image.NRGBA, id string, width int, dir, tmp string, opaque bool, maxKB int) (asset, error) {
	if img.Rect.Dx() < width {
		return asset{}, fmt.Errorf("%s: the cut art is %dpx wide but ships at %dpx, so it would be blurry", id, img.Rect.Dx(), width)
	}
	if !opaque {
		bleedColor(img, 6)
	}
	src := filepath.Join(tmp, id+".src.png")
	var buf bytes.Buffer
	enc := png.Encoder{CompressionLevel: png.BestSpeed}
	if err := enc.Encode(&buf, img); err != nil {
		return asset{}, err
	}
	if err := os.WriteFile(src, buf.Bytes(), 0o644); err != nil {
		return asset{}, err
	}
	h := int(math.Round(float64(img.Rect.Dy()) * float64(width) / float64(img.Rect.Dx())))
	small := filepath.Join(tmp, id+".png")
	if err := magick(src, "-filter", "Lanczos", "-resize", fmt.Sprintf("%dx%d!", width, h), "-define", "png:compression-level=1", small); err != nil {
		return asset{}, err
	}
	webp := filepath.Join(tmp, id+".webp")
	if maxKB <= 0 {
		maxKB = defaultMaxKB
	}
	var raw []byte
	// -m 4, because -m 6 takes about 90 times longer on transparent art to save a tenth of its size.
	for _, q := range []string{"88", "80", "70"} {
		if out, err := exec.Command("cwebp", "-quiet", "-q", q, "-alpha_q", "100", "-sharp_yuv", "-m", "4", small, "-o", webp).CombinedOutput(); err != nil {
			return asset{}, fmt.Errorf("cwebp %s: %v: %s", id, err, out)
		}
		var err error
		if raw, err = os.ReadFile(webp); err != nil {
			return asset{}, err
		}
		if len(raw) <= maxKB*1024 {
			break
		}
	}
	if len(raw) > maxKB*1024 {
		return asset{}, fmt.Errorf("%s is %d KB at quality 70, over its %d KB budget. Lower its width or raise max_kb", id, len(raw)/1024, maxKB)
	}
	file := id + "." + hash(raw)[:8] + ".webp"
	return asset{ID: id, File: file, W: width, H: h}, os.WriteFile(filepath.Join(dir, file), raw, 0o644)
}

// reuse carries an unchanged part over, after proving its shipped files are intact and in budget.
func reuse(old lockEntry, p Part, shipped, dir string) bool {
	budget := p.MaxKB
	if budget <= 0 {
		budget = defaultMaxKB
	}
	for _, a := range old.Assets {
		b, err := os.ReadFile(filepath.Join(shipped, filepath.Base(a.File)))
		if err != nil || a.File != a.ID+"."+hash(b)[:8]+".webp" || len(b) > budget*1024 {
			return false
		}
		if os.WriteFile(filepath.Join(dir, a.File), b, 0o644) != nil {
			return false
		}
	}
	return len(old.Assets) > 0
}

func packPart(root string, p Part, old *lockEntry, shipped, dir, tmp string) (lockEntry, error) {
	raw, err := os.ReadFile(p.source(root))
	if err != nil && p.scene != "" {
		return lockEntry{}, fmt.Errorf("%s hasn't been split yet. Run `artery-art layers %s`", p.scene, p.scene)
	}
	if err != nil {
		return lockEntry{}, fmt.Errorf("%s hasn't been cut yet. Run `artery-art cut %s`", p.ID, p.ID)
	}
	entry := lockEntry{Source: hash(raw), Spec: specHash(p)}
	if old != nil && old.Source == entry.Source && old.Spec == entry.Spec && reuse(*old, p, shipped, dir) {
		return *old, nil
	}
	img, err := decode(p.source(root))
	if err != nil {
		return entry, err
	}
	if p.scene != "" {
		a, err := shipLayer(img, p, dir, tmp)
		entry.Assets = []asset{a}
		return entry, err
	}
	if p.Kind == KindPlate {
		a, err := ship(img, p.ID, p.Width, dir, tmp, true, p.MaxKB)
		entry.Assets = []asset{a}
		return entry, err
	}
	if p.Kind == KindSheet {
		if err := checkCutout(img, image.Rect(1, 1, 2, 2), nil); err != nil {
			return entry, fmt.Errorf("%s: %w", p.ID, err)
		}
		cells, err := splitSheet(img, len(p.Cells), p.Cols)
		if err != nil {
			return entry, fmt.Errorf("%s: %w", p.ID, err)
		}
		for i, cell := range cells {
			// Cells keep their painted proportions, so a wide rifle never upscales past its pixels.
			a, err := ship(cell, p.Cells[i], min(p.Width, cell.Rect.Dx()), dir, tmp, false, p.MaxKB)
			if err != nil {
				return entry, err
			}
			entry.Assets = append(entry.Assets, a)
		}
		return entry, nil
	}
	art, box, err := isolate(img, partSpeck)
	if err != nil {
		return entry, fmt.Errorf("%s: %w", p.ID, err)
	}
	if err := checkCutout(img, box, p.Bleed); err != nil {
		return entry, fmt.Errorf("%s: %w", p.ID, err)
	}
	if p.Kind == KindFrame {
		if err := checkSlice(art, p.Slice); err != nil {
			return entry, fmt.Errorf("%s: %w", p.ID, err)
		}
	}
	a, err := ship(art, p.ID, p.Width, dir, tmp, false, p.MaxKB)
	if err != nil {
		return entry, err
	}
	if p.Kind == KindFrame {
		px := func(f float64, size int) int { return int(math.Round(f * float64(size))) }
		a.Slice = &[4]int{px(p.Slice[0], a.H), px(p.Slice[1], a.W), px(p.Slice[2], a.H), px(p.Slice[3], a.W)}
		a.Scale, a.Hollow = p.Scale, p.Hollow
		if a.Scale <= 0 {
			a.Scale = 0.5
		}
	}
	entry.Assets = []asset{a}
	return entry, nil
}

// shipLayer trims a scene layer to its art and remembers where that art sat.
func shipLayer(img *image.NRGBA, p Part, dir, tmp string) (asset, error) {
	art, box, opaque := img, img.Rect, p.Kind == KindPlate
	if !opaque {
		var err error
		if art, box, err = isolate(img, layerSpeck); err != nil {
			return asset{}, fmt.Errorf("%s: %w", p.ID, err)
		}
	}
	k := float64(p.Width) / float64(img.Rect.Dx())
	a, err := ship(art, p.ID, max(1, int(math.Round(float64(box.Dx())*k))), dir, tmp, opaque, p.MaxKB)
	a.X, a.Y = int(math.Round(float64(box.Min.X)*k)), int(math.Round(float64(box.Min.Y)*k))
	a.Scene, a.Layer, a.Depth = p.scene, p.layer, p.depth
	return a, err
}

// lift crops a part out of a layer that is already transparent, so it costs nothing to cut.
func lift(root string, p Part) error {
	scene, layer, _ := strings.Cut(p.Layer, "/")
	src := layerPath(root, scene, layer)
	img, err := decode(src)
	if err != nil {
		return fmt.Errorf("%s comes from %s, which isn't split yet. Run `artery-art layers %s`", p.ID, p.Layer, scene)
	}
	w, h := float64(img.Rect.Dx()), float64(img.Rect.Dy())
	geom := fmt.Sprintf("%dx%d+%d+%d", int(p.Box[2]*w), int(p.Box[3]*h), int(p.Box[0]*w), int(p.Box[1]*h))
	return magick(src, "-crop", geom, "+repage", "-quality", "95", "-define", "webp:alpha-quality=100", cutPath(root, p.ID))
}

func renderCSS(k *Kit, assets []asset) string {
	var b strings.Builder
	b.WriteString("/* Generated by artery-art pack from _PLANS/game-art.json. Edit the catalog, not this file. */\n:root {\n")
	for _, a := range assets {
		fmt.Fprintf(&b, "  --art-%s: url(\"%s/%s\");\n", a.ID, k.URL, a.File)
		if a.Slice != nil {
			// The whole border-image value, so a game's own classes never retype slice numbers.
			s, fill := *a.Slice, " fill"
			if a.Hollow {
				fill = ""
			}
			fmt.Fprintf(&b, "  --art-%s-frame: url(\"%s/%s\") %d %d %d %d%s / 1 stretch;\n", a.ID, k.URL, a.File, s[0], s[1], s[2], s[3], fill)
		}
	}
	b.WriteString("}\n")
	num := func(f float64) string { return strings.TrimSuffix(strings.TrimRight(fmt.Sprintf("%.2f", f), "0"), ".") }
	for _, a := range assets {
		if a.Slice == nil {
			fmt.Fprintf(&b, ".art-%s { background: var(--art-%s) center / contain no-repeat; aspect-ratio: %d / %d; }\n", a.ID, a.ID, a.W, a.H)
			continue
		}
		s := *a.Slice
		fmt.Fprintf(&b, ".art-%s { border-style: solid; border-color: transparent; border-width: %spx %spx %spx %spx; border-image: var(--art-%s-frame); }\n",
			a.ID, num(float64(s[0])*a.Scale), num(float64(s[1])*a.Scale), num(float64(s[2])*a.Scale), num(float64(s[3])*a.Scale), a.ID)
	}
	return b.String()
}

func renderJS(k *Kit, assets, scenes []asset) string {
	var b strings.Builder
	b.WriteString("// Generated by artery-art pack from _PLANS/game-art.json. Edit the catalog, not this file.\nexport const ART = Object.freeze({\n")
	for _, a := range assets {
		fmt.Fprintf(&b, "  '%s': { url: '%s/%s', w: %d, h: %d", a.ID, k.URL, a.File, a.W, a.H)
		if a.Slice != nil {
			fmt.Fprintf(&b, ", slice: [%d, %d, %d, %d]", a.Slice[0], a.Slice[1], a.Slice[2], a.Slice[3])
		}
		b.WriteString(" },\n")
	}
	b.WriteString("});\n")
	if len(scenes) == 0 {
		return b.String()
	}
	b.WriteString("\n// Back to front, ready for ArteryStage2D. Positions are in scene pixels.\nexport const SCENES = Object.freeze({\n")
	for i, a := range scenes {
		if i == 0 || scenes[i-1].Scene != a.Scene {
			fmt.Fprintf(&b, "  '%s': { w: %d, h: %d, layers: [\n", a.Scene, a.W, a.H) // the background is the whole scene
		}
		fmt.Fprintf(&b, "    { id: '%s', url: '%s/%s', x: %d, y: %d, w: %d, h: %d, depth: %g },\n", a.Layer, k.URL, a.File, a.X, a.Y, a.W, a.H, a.Depth)
		if i == len(scenes)-1 || scenes[i+1].Scene != a.Scene {
			b.WriteString("  ] },\n")
		}
	}
	b.WriteString("});\n")
	return b.String()
}

// pack rebuilds the whole kit from the saved cuts. It costs nothing and gives the same bytes back.
func pack(root string, c *Catalog) error {
	if c.Kit == nil || len(c.Kit.packed()) == 0 {
		return fmt.Errorf("the catalog has no kit parts or scenes yet")
	}
	k, parts := c.Kit, c.Kit.packed()
	dir := filepath.Join(root, k.Dir)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	tmp, err := os.MkdirTemp("", "artery-art-pack-*")
	if err != nil {
		return err
	}
	defer os.RemoveAll(tmp)
	old, _ := readLock(root) // no lock just means nothing can be reused
	entries := make([]lockEntry, len(parts))
	errs := make([]error, len(parts))
	sem := make(chan struct{}, max(1, min(4, runtime.NumCPU()/2)))
	var wg sync.WaitGroup
	for i, p := range parts {
		wg.Add(1)
		go func(i int, p Part) {
			defer wg.Done()
			sem <- struct{}{}
			defer func() { <-sem }()
			var prev *lockEntry
			if old != nil {
				if e, ok := old.Parts[p.ID]; ok {
					prev = &e
				}
			}
			entries[i], errs[i] = packPart(root, p, prev, dir, tmp, tmp)
		}(i, p)
	}
	wg.Wait()
	var bad []string
	for _, e := range errs {
		if e != nil {
			bad = append(bad, e.Error())
		}
	}
	if len(bad) > 0 {
		return fmt.Errorf("nothing was written:\n  - %s", strings.Join(bad, "\n  - "))
	}
	lock := kitLock{Parts: map[string]lockEntry{}, Outputs: map[string]string{}}
	var assets, scenes []asset
	fresh, total := map[string]bool{}, 0
	for i, p := range parts {
		lock.Parts[p.ID] = entries[i]
		for _, a := range entries[i].Assets {
			raw, err := os.ReadFile(filepath.Join(tmp, a.File))
			if err != nil {
				return err
			}
			total += len(raw)
			if err := os.WriteFile(filepath.Join(dir, a.File), raw, 0o644); err != nil {
				return err
			}
			if fresh[a.File] = true; a.Scene != "" {
				scenes = append(scenes, a)
			} else {
				assets = append(assets, a)
			}
		}
	}
	// Only files the last pack wrote are ours to remove.
	if old != nil {
		for _, e := range old.Parts {
			for _, a := range e.Assets {
				if !fresh[a.File] && a.File == filepath.Base(a.File) {
					_ = os.Remove(filepath.Join(dir, a.File))
				}
			}
		}
	}
	outputs := map[string]string{}
	if k.CSS != "" {
		outputs[k.CSS] = renderCSS(k, assets)
	}
	if k.JS != "" {
		outputs[k.JS] = renderJS(k, assets, scenes)
	}
	for rel, text := range outputs {
		p := filepath.Join(root, rel)
		if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
			return err
		}
		if err := os.WriteFile(p, []byte(text), 0o644); err != nil {
			return err
		}
		lock.Outputs[rel] = hash([]byte(text))
	}
	raw, _ := json.MarshalIndent(lock, "", "  ")
	if err := os.WriteFile(filepath.Join(root, lockRel), append(raw, '\n'), 0o644); err != nil {
		return err
	}
	fmt.Printf("OK artery-art pack · %d layers from %d cuts · %d KB -> %s\n", len(fresh), len(parts), total/1024, k.Dir)
	return nil
}

func readLock(root string) (*kitLock, error) {
	raw, err := os.ReadFile(filepath.Join(root, lockRel))
	if err != nil {
		return nil, err
	}
	var l kitLock
	if err := json.Unmarshal(raw, &l); err != nil {
		return nil, err
	}
	return &l, nil
}

// checkKit proves the shipped kit still matches its cuts and its catalog.
func checkKit(root string, c *Catalog) (int, []string) {
	if c.Kit == nil || len(c.Kit.packed()) == 0 {
		return 0, nil
	}
	lock, err := readLock(root)
	if err != nil {
		return 0, []string{"the kit was never packed. Run `artery-art pack`"}
	}
	var problems []string
	layers := 0
	for _, p := range c.Kit.packed() {
		e, ok := lock.Parts[p.ID]
		raw, rerr := os.ReadFile(p.source(root))
		switch {
		case rerr != nil:
			problems = append(problems, "no cut art for "+p.ID)
		case !ok || e.Spec != specHash(p) || e.Source != hash(raw):
			problems = append(problems, p.ID+" changed since the kit was packed. Run `artery-art pack`")
		}
		for _, a := range e.Assets {
			layers++
			b, err := os.ReadFile(filepath.Join(root, c.Kit.Dir, a.File))
			if err != nil || !strings.Contains(a.File, hash(b)[:8]) {
				problems = append(problems, "missing or altered kit file "+a.File)
			}
		}
	}
	rels := make([]string, 0, len(lock.Outputs))
	for rel := range lock.Outputs {
		rels = append(rels, rel)
	}
	sort.Strings(rels)
	for _, rel := range rels {
		b, err := os.ReadFile(filepath.Join(root, rel))
		if err != nil || hash(b) != lock.Outputs[rel] {
			problems = append(problems, rel+" was edited by hand or is missing. Run `artery-art pack`")
		}
	}
	return layers, problems
}
