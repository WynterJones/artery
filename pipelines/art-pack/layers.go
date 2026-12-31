package main

import (
	"fmt"
	"image"
	"math"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"time"
)

const layerDir = "_PLANS/art/layers" // whole-canvas layers as split, kept so packing stays free

// Layer is one depth of a painted scene. The first in a scene is the opaque background.
type Layer struct {
	ID     string  `json:"id"`
	Prompt string  `json:"prompt"`          // what this layer holds, in plain words
	Depth  float64 `json:"depth,omitempty"` // how far it scrolls against the camera: 0.2 far away, 1 the play plane, 1.3 in front
}

// Scene splits one concept into aligned layers. A 2D game draws them with parallax. A 3D game
// takes its HUD plates, popups and characters out of them with a part's "layer".
type Scene struct {
	ID     string  `json:"id"`
	From   string  `json:"from"`             // view whose concept gets split
	Width  int     `json:"width,omitempty"`  // shipped width of the whole scene. Leave it out when parts only borrow from it
	MaxKB  int     `json:"max_kb,omitempty"` // download budget per layer
	Layers []Layer `json:"layers"`
}

func layerPath(root, scene, layer string) string {
	return filepath.Join(root, layerDir, scene, layer+".webp")
}

func (k *Kit) scene(id string) *Scene {
	for i := range k.Scenes {
		if k.Scenes[i].ID == id {
			return &k.Scenes[i]
		}
	}
	return nil
}

func (k *Kit) hasLayer(ref string) bool {
	id, layer, ok := strings.Cut(ref, "/")
	if s := k.scene(id); ok && s != nil {
		for _, l := range s.Layers {
			if l.ID == layer {
				return true
			}
		}
	}
	return false
}

func (c *Catalog) validateScenes(claim func(string) error) error {
	seen := map[string]bool{}
	for _, s := range c.Kit.Scenes {
		if !idRe.MatchString(s.ID) || seen[s.ID] {
			return fmt.Errorf("scene id %q must be kebab-case and used once", s.ID)
		}
		seen[s.ID] = true
		if g := c.group(s.From); g == nil || g.Art == "" {
			return fmt.Errorf("scene %s comes from %q, which has no concept", s.ID, s.From)
		}
		if len(s.Layers) < 2 || s.Width < 0 {
			return fmt.Errorf("scene %s needs a background and at least one layer over it", s.ID)
		}
		for _, l := range s.Layers {
			if strings.TrimSpace(l.Prompt) == "" || l.Depth < 0 {
				return fmt.Errorf("layer %s/%s needs a prompt, and its depth can't be negative", s.ID, l.ID)
			}
			if err := claim(s.ID + "-" + l.ID); err != nil {
				return err
			}
		}
	}
	return nil
}

// packed lists everything the kit ships: the named parts, then each layer of every shipped scene.
func (k *Kit) packed() []Part {
	out := append([]Part(nil), k.Parts...)
	for _, s := range k.Scenes {
		if s.Width == 0 {
			continue
		}
		for i, l := range s.Layers {
			kind := kindLayer
			if i == 0 {
				kind = KindPlate
			}
			out = append(out, Part{ID: s.ID + "-" + l.ID, Kind: kind, Width: s.Width, MaxKB: s.MaxKB, scene: s.ID, layer: l.ID, depth: l.Depth})
		}
	}
	return out
}

func (p Part) source(root string) string {
	if p.scene != "" {
		return layerPath(root, p.scene, p.layer)
	}
	return cutPath(root, p.ID)
}

// tiny is a small grey copy used only to measure alignment.
type tiny struct {
	w, h int
	lum  []float64
	a    []float64
}

func shrink(img *image.NRGBA, w int) tiny {
	iw, ih := img.Rect.Dx(), img.Rect.Dy()
	h := max(1, int(math.Round(float64(ih)*float64(w)/float64(iw))))
	t := tiny{w, h, make([]float64, w*h), make([]float64, w*h)}
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			var lum, a, n float64
			for sy := y * ih / h; sy < max((y+1)*ih/h, y*ih/h+1); sy++ {
				for sx := x * iw / w; sx < max((x+1)*iw/w, x*iw/w+1); sx++ {
					i := sy*img.Stride + sx*4
					pa := float64(img.Pix[i+3])
					lum += pa * (0.3*float64(img.Pix[i]) + 0.59*float64(img.Pix[i+1]) + 0.11*float64(img.Pix[i+2]))
					a += pa
					n++
				}
			}
			if a > 0 {
				t.lum[y*w+x] = lum / a
			}
			t.a[y*w+x] = a / n
		}
	}
	return t
}

func (t tiny) at(x, y float64) float64 {
	x, y = math.Max(0, math.Min(x, float64(t.w-1))), math.Max(0, math.Min(y, float64(t.h-1)))
	x0, y0 := int(x), int(y)
	x1, y1 := min(x0+1, t.w-1), min(y0+1, t.h-1)
	fx, fy := x-float64(x0), y-float64(y0)
	top := t.lum[y0*t.w+x0]*(1-fx) + t.lum[y0*t.w+x1]*fx
	bot := t.lum[y1*t.w+x0]*(1-fx) + t.lum[y1*t.w+x1]*fx
	return top*(1-fy) + bot*fy
}

// place is how to move a layer so it sits where the concept has it, in fractions of the canvas width.
type place struct {
	dx, dy, scale float64
	cx, cy        float64 // scale is around this point
	match         float64 // share of the layer that agrees with the concept
}

const (
	measureWidth = 480
	agree        = 28.0 // grey levels apart that still count as the same paint
)

// register finds the small shift and scale that best lines a layer up with its concept. Lettering
// that was removed on purpose disagrees at every offset, so it doesn't pull the answer around.
// covered marks where other layers sat in front, which is new paint with nothing to compare.
func register(concept, layer *image.NRGBA, covered []float64) place {
	c, l := shrink(concept, measureWidth), shrink(layer, measureWidth)
	type pt struct{ x, y, v float64 }
	var pts []pt
	var cx, cy float64
	for y := 0; y < l.h; y++ {
		for x := 0; x < l.w; x++ {
			if i := y*l.w + x; l.a[i] >= 200 && (covered == nil || covered[i] < 8) {
				pts = append(pts, pt{float64(x), float64(y), l.lum[y*l.w+x]})
				cx, cy = cx+float64(x), cy+float64(y)
			}
		}
	}
	if len(pts) == 0 {
		return place{scale: 1}
	}
	cx, cy = cx/float64(len(pts)), cy/float64(len(pts))
	step := max(1, len(pts)/12000)
	cost := func(dx, dy, s float64) float64 {
		sum, n := 0.0, 0.0
		for i := 0; i < len(pts); i += step {
			p := pts[i]
			sum += math.Min(agree*2, math.Abs(p.v-c.at(cx+(p.x-cx)*s+dx, cy+(p.y-cy)*s+dy)))
			n++
		}
		return sum / n
	}
	home := cost(0, 0, 1)
	best := place{scale: 1}
	low := home
	try := func(dx, dy, s float64) {
		if v := cost(dx, dy, s); v < low {
			low, best.dx, best.dy, best.scale = v, dx, dy, s
		}
	}
	for s := 0.96; s <= 1.0401; s += 0.01 {
		for dy := -10.0; dy <= 10; dy += 2 {
			for dx := -10.0; dx <= 10; dx += 2 {
				try(dx, dy, s)
			}
		}
	}
	for _, r := range []float64{1, 0.5, 0.25} {
		at := best
		for _, ds := range []float64{-0.004 * r, 0, 0.004 * r} {
			for _, dy := range []float64{-r, 0, r} {
				for _, dx := range []float64{-r, 0, r} {
					try(at.dx+dx, at.dy+dy, at.scale+ds)
				}
			}
		}
	}
	// A move has to earn its resample. Below this it's noise.
	if low > home*0.94 || (math.Hypot(best.dx, best.dy) < 0.4 && math.Abs(best.scale-1) < 0.002) {
		best = place{scale: 1}
	}
	same := 0
	for _, p := range pts {
		if math.Abs(p.v-c.at(cx+(p.x-cx)*best.scale+best.dx, cy+(p.y-cy)*best.scale+best.dy)) <= agree {
			same++
		}
	}
	w := float64(measureWidth)
	return place{best.dx / w, best.dy / w, best.scale, cx / w, cy / w, float64(same) / float64(len(pts))}
}

// cover adds a layer's shape to the map of what hides the background.
func cover(covered []float64, layer *image.NRGBA) {
	for i, a := range shrink(layer, measureWidth).a {
		covered[i] = math.Max(covered[i], a)
	}
}

func (p place) moved() bool { return p.dx != 0 || p.dy != 0 || p.scale != 1 }

// minMatch is how much of a layer has to be the concept's own paint. Under this the model drew
// something new.
const minMatch = 0.6

// checkLayer refuses a layer that didn't come apart.
func checkLayer(img *image.NRGBA, back bool) error {
	solid, clear := 0, 0
	for i := 3; i < len(img.Pix); i += 4 {
		if img.Pix[i] >= 250 {
			solid++
		} else if img.Pix[i] < alphaFloor {
			clear++
		}
	}
	n := len(img.Pix) / 4
	switch {
	case back && solid*1000 < n*995:
		return fmt.Errorf("the background has holes in it")
	case !back && solid*2000 < n:
		return fmt.Errorf("the layer is empty")
	case !back && clear*50 < n:
		return fmt.Errorf("nothing was removed, so it isn't a separate layer")
	}
	return nil
}

func cmdLayers(o options, c *Catalog) error {
	if c.Kit == nil || len(c.Kit.Scenes) == 0 {
		return fmt.Errorf("name the layers of a concept under kit.scenes in %s first", catalogRel)
	}
	list, err := splitters(o.via)
	if err != nil {
		return err
	}
	var todo []*Scene
	named := map[string]bool{}
	for _, a := range o.args {
		s := c.Kit.scene(a)
		if s == nil {
			return fmt.Errorf("no scene called %q in the catalog", a)
		}
		named[s.ID] = true
	}
	for i := range c.Kit.Scenes {
		if s := &c.Kit.Scenes[i]; len(named) == 0 || named[s.ID] {
			for _, l := range s.Layers {
				if _, err := os.Stat(layerPath(o.dir, s.ID, l.ID)); err != nil || o.redo {
					todo = append(todo, s)
					break
				}
			}
		}
	}
	if len(todo) == 0 {
		fmt.Println("OK every scene is already split. Add --redo to split one again.")
		return nil
	}
	for _, s := range todo {
		if err := splitScene(o, c, *s, list); err != nil {
			return fmt.Errorf("%s: %w", s.ID, err)
		}
	}
	return nil
}

func splitScene(o options, c *Catalog, s Scene, list []splitter) error {
	start := time.Now()
	tmp, err := os.MkdirTemp("", "artery-art-layers-*")
	if err != nil {
		return err
	}
	defer os.RemoveAll(tmp)
	concept, err := decode(filepath.Join(o.dir, c.group(s.From).Art))
	if err != nil {
		return err
	}
	w, h := concept.Rect.Dx(), concept.Rect.Dy()
	ratio, rw, rh := nearestRatio(w, h)
	in := filepath.Join(tmp, "in.png")
	fit := fmt.Sprintf("%dx%d!", 1536, 1536*rh/rw)
	if rh > rw {
		fit = fmt.Sprintf("%dx%d!", 1536*rw/rh, 1536)
	}
	if err := magick(filepath.Join(o.dir, c.group(s.From).Art), "-resize", fit, in); err != nil {
		return err
	}
	raw, err := os.ReadFile(in)
	if err != nil {
		return err
	}
	want := make([]bool, len(s.Layers))
	for i, l := range s.Layers {
		_, err := os.Stat(layerPath(o.dir, s.ID, l.ID))
		want[i] = err != nil || o.redo
	}
	imgs, via, err := splitWith(list, raw, ratio, s.Layers, want, o.timeout)
	if err != nil {
		return err
	}
	var bad []string
	saved := 0
	covered := make([]float64, measureWidth*measureWidth*8)
	// The background goes last, once every layer in front of it is known.
	for n := range s.Layers {
		i := (n + 1) % len(s.Layers)
		l := s.Layers[i]
		dst := layerPath(o.dir, s.ID, l.ID)
		if !want[i] {
			if img, err := decode(dst); err == nil && i > 0 {
				cover(covered, img)
			}
			continue
		}
		if imgs[i] == nil {
			bad = append(bad, l.ID+": no image came back")
			continue
		}
		png, square := filepath.Join(tmp, l.ID+".png"), filepath.Join(tmp, l.ID+".fit.png")
		if err := os.WriteFile(png, imgs[i], 0o644); err != nil {
			return err
		}
		size, err := exec.Command("magick", "identify", "-format", "%w", png).Output()
		if err != nil {
			return fmt.Errorf("%s isn't an image: %w", l.ID, err)
		}
		cw, err := strconv.Atoi(string(size))
		if err != nil {
			return err
		}
		// Undo the stretch, so every layer has the concept's own shape again.
		ch := int(math.Round(float64(cw) * float64(h) / float64(w)))
		if err := magick(png, "-resize", fmt.Sprintf("%dx%d!", cw, ch), "-define", "png:compression-level=1", "PNG32:"+square); err != nil {
			return err
		}
		img, err := decode(square)
		if err != nil {
			return err
		}
		if err := checkLayer(img, i == 0); err != nil {
			bad = append(bad, l.ID+": "+err.Error())
			continue
		}
		var hidden []float64
		if i == 0 {
			hidden = covered
		} else {
			cover(covered, img)
		}
		p := register(concept, img, hidden)
		if p.match < minMatch {
			bad = append(bad, fmt.Sprintf("%s: only %.0f%% of it matches the concept, so it was redrawn", l.ID, p.match*100))
			continue
		}
		note := "in place"
		if p.moved() {
			f, edge := float64(cw), "transparent"
			if i == 0 {
				edge = "edge"
			}
			srt := fmt.Sprintf("%.2f,%.2f %.5f 0 %.2f,%.2f", p.cx*f, p.cy*f, p.scale, (p.cx+p.dx)*f, (p.cy+p.dy)*f)
			if err := magick(square, "-virtual-pixel", edge, "-distort", "SRT", srt, "PNG32:"+square); err != nil {
				return err
			}
			note = fmt.Sprintf("moved %.1fpx, scaled %.1f%%", math.Hypot(p.dx, p.dy)*f, (p.scale-1)*100)
		}
		if err := os.MkdirAll(filepath.Dir(dst), 0o755); err != nil {
			return err
		}
		if err := magick(square, "-quality", "95", "-define", "webp:alpha-quality=100", dst); err != nil {
			return err
		}
		saved++
		fmt.Printf("OK   %s/%s · %.0f%% matches the concept · %s\n", s.ID, l.ID, p.match*100, note)
	}
	if len(bad) > 0 {
		return fmt.Errorf("%d saved. Run it again for the rest, or reword them:\n  - %s", saved, strings.Join(bad, "\n  - "))
	}
	fmt.Printf("OK artery-art layers · %s split into %d with Nano Banana 3 on %s (%.0fs)\n", s.ID, len(s.Layers), via, time.Since(start).Seconds())
	return nil
}
