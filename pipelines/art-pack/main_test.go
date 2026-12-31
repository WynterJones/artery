package main

import (
	"encoding/json"
	"image"
	"image/color"
	"image/png"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

func canvas(w, h int, rects ...image.Rectangle) *image.NRGBA {
	img := image.NewNRGBA(image.Rect(0, 0, w, h))
	for _, r := range rects {
		for y := r.Min.Y; y < r.Max.Y; y++ {
			for x := r.Min.X; x < r.Max.X; x++ {
				// A little texture, so encoded files are never trivially small.
				img.SetNRGBA(x, y, color.NRGBA{uint8(90 + (x*7+y*13)%90), uint8(60 + (x*11)%70), uint8(30 + (y*5)%60), 255})
			}
		}
	}
	return img
}

func writePNG(t *testing.T, path string, img image.Image) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	f, err := os.Create(path)
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	if err := png.Encode(f, img); err != nil {
		t.Fatal(err)
	}
}

func wantErr(t *testing.T, err error, part string) {
	t.Helper()
	if err == nil || !strings.Contains(err.Error(), part) {
		t.Fatalf("want an error containing %q, got %v", part, err)
	}
}

func TestIsolateDropsSpecksAndHaze(t *testing.T) {
	img := canvas(200, 100, image.Rect(40, 20, 160, 80), image.Rect(3, 3, 5, 5))
	img.SetNRGBA(190, 90, color.NRGBA{255, 255, 255, 10})
	out, box, err := isolate(img, partSpeck)
	if err != nil || box != image.Rect(40, 20, 160, 80) || out.Rect.Dx() != 120 || out.Rect.Dy() != 60 {
		t.Fatalf("box=%v size=%v err=%v", box, out.Rect, err)
	}
	if _, _, err := isolate(canvas(20, 20), partSpeck); err == nil {
		t.Fatal("an empty image must fail")
	}
}

func TestCutoutRefusesBackdropAndCrops(t *testing.T) {
	solid := canvas(100, 100, image.Rect(0, 0, 100, 100))
	wantErr(t, checkCutout(solid, solid.Rect, nil), "no transparent background")
	cropped := image.Rect(20, 20, 80, 100)
	wantErr(t, checkCutout(canvas(100, 100, cropped), cropped, nil), "bottom")
	if err := checkCutout(canvas(100, 100, cropped), cropped, []string{"bottom"}); err != nil {
		t.Fatal(err)
	}
}

func TestSheetKeepsDriftingArtWhole(t *testing.T) {
	// The second item crosses the middle grid line at x=100.
	img := canvas(200, 200, image.Rect(20, 20, 80, 80), image.Rect(94, 20, 170, 80), image.Rect(20, 120, 80, 180), image.Rect(120, 120, 180, 180))
	cells, err := splitSheet(img, 4, 2)
	if err != nil || cells[1].Rect.Dx() != 76 {
		t.Fatalf("err=%v", err)
	}
	_, err = splitSheet(canvas(200, 200, image.Rect(20, 20, 80, 80)), 4, 2)
	wantErr(t, err, "cell 2 is empty")
	_, err = splitSheet(canvas(200, 200, image.Rect(10, 20, 190, 80), image.Rect(20, 120, 80, 180)), 4, 2)
	wantErr(t, err, "touch")
}

func TestSliceRefusesOrnamentsBetweenCorners(t *testing.T) {
	s := [4]float64{0.25, 0.25, 0.25, 0.25}
	if err := checkSlice(canvas(400, 200, image.Rect(0, 0, 400, 200)), s); err != nil {
		t.Fatal(err)
	}
	notch := canvas(400, 200, image.Rect(0, 12, 400, 200), image.Rect(180, 0, 220, 12))
	wantErr(t, checkSlice(notch, s), "top edge")
}

func game(t *testing.T, html string, edit func(*Catalog)) (string, *Catalog) {
	t.Helper()
	root := t.TempDir()
	if err := os.MkdirAll(filepath.Join(root, "site"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(root, "site/index.html"), []byte(html), 0o644); err != nil {
		t.Fatal(err)
	}
	writePNG(t, filepath.Join(root, "_PLANS/title.png"), canvas(300, 200, image.Rect(0, 0, 300, 200)))
	c := &Catalog{Style: "ink", HTML: "site/index.html",
		Groups:  []Group{{Views: []string{"title"}, Art: "_PLANS/title.png", Direction: "logo left"}},
		Prompts: map[string]string{"_PLANS/title.png": "a title"}}
	if edit != nil {
		edit(c)
	}
	if err := c.save(root); err != nil {
		t.Fatal(err)
	}
	c, err := loadCatalog(root)
	if err != nil {
		t.Fatal(err)
	}
	return root, c
}

func problemsOf(t *testing.T, root string, c *Catalog) string {
	t.Helper()
	_, _, p, err := c.checkConcepts(root)
	if err != nil {
		t.Fatal(err)
	}
	return strings.Join(p, "\n")
}

func TestGateFindsScreensNobodyDesigned(t *testing.T) {
	page := `<section data-art-view="title"></section><!-- <dialog id="old"></dialog> -->`
	root, c := game(t, page, nil)
	if p := problemsOf(t, root, c); p != "" {
		t.Fatal(p)
	}
	root, c = game(t, page+`<div data-art-view="raid shop"></div><dialog id="pause"></dialog>`, nil)
	p := problemsOf(t, root, c)
	for _, want := range []string{`"raid"`, `"shop"`, `id="pause"`} {
		if !strings.Contains(p, want) {
			t.Fatalf("missing %s in:\n%s", want, p)
		}
	}
}

func TestGateNeedsPromptDecisionAndRealImage(t *testing.T) {
	root, c := game(t, `<i data-art-view="title"></i>`, func(c *Catalog) {
		c.Prompts = nil
		c.Groups[0].Direction = " "
		c.Groups = append(c.Groups, Group{Views: []string{"title"}, Art: "../outside.png", Direction: "x"})
	})
	p := problemsOf(t, root, c)
	for _, want := range []string{"save the prompt", "design decision", "two concepts claim", "outside the project"} {
		if !strings.Contains(p, want) {
			t.Fatalf("missing %q in:\n%s", want, p)
		}
	}
}

func TestCatalogRefusesBadKits(t *testing.T) {
	base := Part{ID: "plate", Kind: KindFrame, From: "title", Prompt: "steel", Width: 100, Slice: [4]float64{.2, .2, .2, .2}}
	for want, edit := range map[string]func(*Kit){
		"duplicate part":     func(k *Kit) { k.Parts = append(k.Parts, base) },
		"no concept":         func(k *Kit) { k.Parts[0].From = "shop" },
		"unknown kind":       func(k *Kit) { k.Parts[0].Kind = "sprite" },
		"leave a middle":     func(k *Kit) { k.Parts[0].Slice = [4]float64{.5, .2, .5, .2} },
		"kebab-case":         func(k *Kit) { k.Parts[0].ID = "../up" },
		"leaves the project": func(k *Kit) { k.Dir = "../site" },
	} {
		c := Catalog{Style: "ink", Groups: []Group{{Views: []string{"title"}}},
			Kit: &Kit{Dir: "site/kit", URL: "/kit", CSS: "site/kit.css", Parts: []Part{base}}}
		edit(c.Kit)
		wantErr(t, c.validate(), want)
	}
}

func TestPackRoundTrip(t *testing.T) {
	for _, tool := range []string{"magick", "cwebp"} {
		if _, err := exec.LookPath(tool); err != nil {
			t.Skip(tool + " isn't installed")
		}
	}
	root, c := game(t, `<i data-art-view="title"></i>`, func(c *Catalog) {
		c.Kit = &Kit{Dir: "site/kit", URL: "/kit", CSS: "site/src/kit.css", JS: "site/src/kit.js", Parts: []Part{
			{ID: "plate", Kind: KindFrame, From: "title", Prompt: "steel", Width: 200, Slice: [4]float64{.2, .1, .2, .1}},
			{ID: "icons", Kind: KindSheet, From: "title", Prompt: "gear", Width: 40, Cells: []string{"medkit", "decoy"}, Cols: 2},
		}}
	})
	cut := func(id string, img image.Image) {
		tmp := filepath.Join(t.TempDir(), "x.png")
		writePNG(t, tmp, img)
		if err := os.MkdirAll(filepath.Join(root, cutDir), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := magick(tmp, "-define", "webp:lossless=true", cutPath(root, id)); err != nil {
			t.Fatal(err)
		}
	}
	cut("plate", canvas(420, 220, image.Rect(10, 10, 410, 210)))
	wantErr(t, pack(root, c), "icons hasn't been cut")
	if _, err := os.Stat(filepath.Join(root, "site/src/kit.css")); err == nil {
		t.Fatal("a failed pack must not write a partial kit")
	}
	cut("icons", canvas(200, 100, image.Rect(20, 20, 80, 80), image.Rect(120, 20, 180, 80)))
	if err := pack(root, c); err != nil {
		t.Fatal(err)
	}
	if n, p := checkKit(root, c); n != 3 || len(p) > 0 {
		t.Fatalf("layers=%d problems=%v", n, p)
	}
	first, _ := os.ReadFile(filepath.Join(root, "site/src/kit.css"))
	if !strings.Contains(string(first), "border-width: 10px 10px 10px 10px") {
		t.Fatalf("wrong slice:\n%s", first)
	}
	if !strings.Contains(string(first), "20 20 20 20 fill / 1 stretch") {
		t.Fatalf("no ready-made frame value:\n%s", first)
	}
	if err := pack(root, c); err != nil {
		t.Fatal(err)
	}
	if again, _ := os.ReadFile(filepath.Join(root, "site/src/kit.css")); string(again) != string(first) {
		t.Fatal("packing twice must give the same kit")
	}

	// A damaged shipped file is rebuilt from its cut, not carried over.
	plate, _ := filepath.Glob(filepath.Join(root, "site/kit/plate.*.webp"))
	good, _ := os.ReadFile(plate[0])
	if err := os.WriteFile(plate[0], []byte("broken"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := pack(root, c); err != nil {
		t.Fatal(err)
	}
	if fixed, _ := os.ReadFile(plate[0]); string(fixed) != string(good) {
		t.Fatal("pack kept a damaged file")
	}

	// Drift the gate has to catch: new cut art, a changed spec, a hand-edited stylesheet.
	cut("plate", canvas(420, 220, image.Rect(12, 12, 408, 208)))
	if _, p := checkKit(root, c); len(p) != 1 || !strings.Contains(p[0], "plate changed") {
		t.Fatalf("%v", p)
	}
	if err := pack(root, c); err != nil {
		t.Fatal(err)
	}
	files, _ := filepath.Glob(filepath.Join(root, "site/kit/plate.*.webp"))
	if len(files) != 1 {
		t.Fatalf("the old plate should be gone: %v", files)
	}
	c.Kit.Parts[1].Width = 30
	if _, p := checkKit(root, c); len(p) != 1 || !strings.Contains(p[0], "icons changed") {
		t.Fatalf("%v", p)
	}
	c.Kit.Parts[1].Width = 40
	if err := os.WriteFile(filepath.Join(root, "site/src/kit.css"), []byte("x"), 0o644); err != nil {
		t.Fatal(err)
	}
	if _, p := checkKit(root, c); len(p) != 1 || !strings.Contains(p[0], "edited by hand") {
		t.Fatalf("%v", p)
	}
	c.Kit.Parts[0].Width = 2000
	wantErr(t, pack(root, c), "blurry")
}

func TestStarterCatalogParses(t *testing.T) {
	var c Catalog
	if err := json.Unmarshal([]byte(starter), &c); err != nil {
		t.Fatal(err)
	}
	wantErr(t, c.validate(), "art direction")
	c.Style = "ink"
	if err := c.validate(); err != nil {
		t.Fatal(err)
	}
}

func TestFlagsWorkOnEitherSide(t *testing.T) {
	o, err := parse([]string{"title", "start", "--portrait", "--shot", "a.png", "raid", "sneak"})
	if err != nil || !o.portrait || len(o.args) != 4 || len(o.shots) != 1 {
		t.Fatalf("%+v %v", o, err)
	}
}
