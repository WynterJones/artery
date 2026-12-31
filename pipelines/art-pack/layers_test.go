package main

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"errors"
	"image"
	"image/color"
	"image/png"
	"math"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"
)

// paintScene draws a textured backdrop with a bright box on it, shifted by dx, dy.
func paintScene(w, h, dx, dy int, back bool) *image.NRGBA {
	img := image.NewNRGBA(image.Rect(0, 0, w, h))
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			u, v := x-dx-w/3, y-dy-h/3
			in := u >= 0 && v >= 0 && u < w/4 && v < h/3
			switch {
			case in:
				img.SetNRGBA(x, y, color.NRGBA{uint8(120 + (u/9%2)*110), uint8(90 + (v/11%2)*130), 60, 255})
			case back:
				img.SetNRGBA(x, y, color.NRGBA{uint8(x * 90 / w), 40, uint8(y * 90 / h), 255})
			}
		}
	}
	return img
}

func pngBytes(t *testing.T, img image.Image) []byte {
	t.Helper()
	var b bytes.Buffer
	if err := png.Encode(&b, img); err != nil {
		t.Fatal(err)
	}
	return b.Bytes()
}

func TestRegisterFindsDriftAndLeavesGoodLayersAlone(t *testing.T) {
	concept := paintScene(960, 600, 0, 0, true)
	if p := register(concept, paintScene(960, 600, 0, 0, false), nil); p.moved() || p.match < 0.99 {
		t.Fatalf("an aligned layer moved: %+v", p)
	}
	p := register(concept, paintScene(960, 600, 12, -8, false), nil)
	if math.Abs(p.dx*960+12) > 1 || math.Abs(p.dy*960-8) > 1 || p.match < 0.9 {
		t.Fatalf("missed a 12,-8 drift: %+v", p)
	}
	other := image.NewNRGBA(image.Rect(0, 0, 960, 600))
	for i := range other.Pix {
		other.Pix[i] = 255
	}
	if p := register(concept, other, nil); p.match >= minMatch {
		t.Fatalf("unrelated paint passed: %+v", p)
	}
}

func TestBackgroundIsJudgedOnlyWhereItShowed(t *testing.T) {
	concept := paintScene(960, 600, 0, 0, true)
	back := paintScene(960, 600, 5000, 0, true) // the box is gone
	for y := 0; y < 600; y++ {                  // and what it hid, plus everything beside it, is new
		for x := 300; x < 960; x++ {
			back.SetNRGBA(x, y, color.NRGBA{250, 250, 250, 255})
		}
	}
	front := image.NewNRGBA(concept.Rect)
	for y := 0; y < 600; y++ {
		for x := 300; x < 960; x++ {
			front.SetNRGBA(x, y, concept.NRGBAAt(x, y))
		}
	}
	covered := make([]float64, measureWidth*measureWidth)
	if p := register(concept, back, covered); p.match >= minMatch {
		t.Fatalf("a mostly new background passed: %+v", p)
	}
	cover(covered, front)
	if p := register(concept, back, covered); p.match < 0.95 {
		t.Fatalf("a good background failed: %+v", p)
	}
}

func TestCheckLayer(t *testing.T) {
	full, part, none := paintScene(90, 60, 0, 0, true), paintScene(90, 60, 0, 0, false), image.NewNRGBA(image.Rect(0, 0, 90, 60))
	if checkLayer(full, true) != nil || checkLayer(part, false) != nil {
		t.Fatal("good layers must pass")
	}
	wantErr(t, checkLayer(part, true), "holes")
	wantErr(t, checkLayer(none, false), "empty")
	wantErr(t, checkLayer(full, false), "nothing was removed")
}

func TestNearestRatio(t *testing.T) {
	for _, c := range []struct {
		w, h int
		want string
	}{{1586, 992, "3:2"}, {1672, 941, "16:9"}, {738, 1600, "9:16"}, {500, 500, "1:1"}} {
		if got, _, _ := nearestRatio(c.w, c.h); got != c.want {
			t.Errorf("%dx%d -> %s, want %s", c.w, c.h, got, c.want)
		}
	}
}

var trio = []Layer{{ID: "back", Prompt: "sky"}, {ID: "mid", Prompt: "truck"}, {ID: "front", Prompt: "rail"}}

func TestGeminiReadsLayersInOrderAndSkipsDrafts(t *testing.T) {
	code, images := 200, 3
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var body map[string]any
		_ = json.NewDecoder(r.Body).Decode(&body)
		format := body["response_format"].(map[string]any)
		if format["background"] != nil || format["mime_type"] != "image/png" || r.Header.Get("x-goog-api-key") != "k" {
			t.Errorf("bad request: %v", format)
		}
		w.WriteHeader(code)
		var content []map[string]string
		for i := 0; i < images; i++ {
			content = append(content, map[string]string{"type": "image", "data": base64.StdEncoding.EncodeToString([]byte{byte(i)})})
		}
		_ = json.NewEncoder(w).Encode(map[string]any{"steps": []any{
			map[string]any{"type": "thought", "content": []any{map[string]string{"type": "image", "data": "/w=="}}},
			map[string]any{"type": "model_output", "content": content},
		}})
	}))
	defer srv.Close()
	g := gemini{"k", srv.URL}
	got, err := g.split([]byte("x"), "3:2", trio, nil, time.Second)
	if err != nil || len(got) != 3 || got[0][0] != 0 || got[2][0] != 2 {
		t.Fatalf("got %v, %v", got, err)
	}
	images = 2
	_, err = g.split([]byte("x"), "3:2", trio, nil, time.Second)
	wantErr(t, err, "asked for 3 layers and got 2")
	code = 402
	if _, err = g.split([]byte("x"), "3:2", trio, nil, time.Second); !errors.Is(err, errNoCredit) {
		t.Fatalf("want no credit, got %v", err)
	}
	_, err = g.split([]byte("x"), "3:2", trio[:2], nil, time.Second)
	wantErr(t, err, "3 to 6")
}

func TestReplicateAsksOnlyForWhatIsMissing(t *testing.T) {
	clear := map[bool]int{}
	seen := make(chan bool, 9)
	var srv *httptest.Server
	srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodGet {
			_, _ = w.Write([]byte("layer"))
			return
		}
		var body struct{ Input map[string]any }
		_ = json.NewDecoder(r.Body).Decode(&body)
		seen <- body.Input["transparent_background"].(bool)
		_ = json.NewEncoder(w).Encode(map[string]string{"status": "succeeded", "output": srv.URL + "/out.png"})
	}))
	defer srv.Close()
	got, err := replicate{"k", srv.URL}.split([]byte("x"), "3:2", trio, []bool{true, false, true}, 5*time.Second)
	if err != nil || string(got[0]) != "layer" || got[1] != nil || string(got[2]) != "layer" {
		t.Fatalf("got %q, %v", got, err)
	}
	close(seen)
	for c := range seen {
		clear[c]++
	}
	if clear[true] != 1 || clear[false] != 1 {
		t.Fatalf("the background must be opaque and the rest clear: %v", clear)
	}
}

type fake struct {
	label string
	err   error
}

func (f fake) name() string { return f.label }
func (f fake) split([]byte, string, []Layer, []bool, time.Duration) ([][]byte, error) {
	return [][]byte{{1}}, f.err
}

func TestOnlyAnEmptyBalanceMovesOn(t *testing.T) {
	_, via, err := splitWith([]splitter{fake{"A", errNoCredit}, fake{"B", nil}}, nil, "", trio, nil, 0)
	if err != nil || via != "B" {
		t.Fatalf("via %q, %v", via, err)
	}
	_, _, err = splitWith([]splitter{fake{"A", errors.New("refused")}, fake{"B", nil}}, nil, "", trio, nil, 0)
	wantErr(t, err, "refused")
}

func TestScenePackKeepsPositionsAndLiftsParts(t *testing.T) {
	root, _ := game(t, "<main></main>", func(c *Catalog) {
		c.Kit = &Kit{Dir: "site/kit", URL: "/kit", CSS: "site/kit.css", JS: "site/kit.js"}
		c.Kit.Scenes = []Scene{{ID: "yard", From: c.Groups[0].Views[0], Width: 480, Layers: []Layer{
			{ID: "back", Prompt: "sky", Depth: 0.5}, {ID: "box", Prompt: "box", Depth: 1}}}}
		c.Kit.Parts = []Part{{ID: "crate", Kind: KindCutout, From: c.Groups[0].Views[0], Layer: "yard/box", Box: [4]float64{0.3, 0.3, 0.35, 0.45}, Width: 100}}
	})
	writePNG(t, filepath.Join(root, "b.png"), paintScene(960, 600, 0, 0, true))
	writePNG(t, filepath.Join(root, "f.png"), paintScene(960, 600, 0, 0, false))
	for id, src := range map[string]string{"back": "b.png", "box": "f.png"} {
		dst := layerPath(root, "yard", id)
		if err := os.MkdirAll(filepath.Dir(dst), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := magick(filepath.Join(root, src), dst); err != nil {
			t.Fatal(err)
		}
	}
	if err := run([]string{"cut", "--dir", root}); err != nil {
		t.Fatal(err)
	}
	if err := run([]string{"pack", "--dir", root}); err != nil {
		t.Fatal(err)
	}
	c, err := loadCatalog(root)
	if err != nil {
		t.Fatal(err)
	}
	js, err := os.ReadFile(filepath.Join(root, c.Kit.JS))
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{"'crate'", "SCENES", "'yard': { w: 480, h: 300", "id: 'box'", "x: 160, y: 100, w: 120, h: 100, depth: 1"} {
		if !strings.Contains(string(js), want) {
			t.Errorf("no %q in\n%s", want, js)
		}
	}
	if p := problemsOf(t, root, c); strings.Contains(p, "yard") || strings.Contains(p, "crate") {
		t.Fatal(p)
	}
	if err := os.WriteFile(layerPath(root, "yard", "box"), []byte("changed"), 0o644); err != nil {
		t.Fatal(err)
	}
	if n, bad := checkKit(root, c); n == 0 || !strings.Contains(strings.Join(bad, " "), "yard-box changed") {
		t.Fatalf("a changed layer must fail the gate: %v", bad)
	}
}

func TestCatalogRefusesBadScenes(t *testing.T) {
	for want, edit := range map[string]func(*Kit){
		"no concept":     func(k *Kit) { k.Scenes[0].From = "nowhere" },
		"at least one":   func(k *Kit) { k.Parts, k.Scenes[0].Layers = nil, k.Scenes[0].Layers[:1] },
		"needs a prompt": func(k *Kit) { k.Scenes[0].Layers[1].Prompt = "" },
		"scene/layer":    func(k *Kit) { k.Parts[0].Layer = "yard/ghost" },
	} {
		_, c := game(t, "", nil)
		v := c.Groups[0].Views[0]
		c.Kit = &Kit{Dir: "site/kit", URL: "/kit", CSS: "site/kit.css", JS: "site/kit.js"}
		c.Kit.Scenes = []Scene{{ID: "yard", From: v, Layers: []Layer{{ID: "back", Prompt: "a"}, {ID: "box", Prompt: "b"}}}}
		c.Kit.Parts = []Part{{ID: "crate", Kind: KindCutout, From: v, Layer: "yard/box", Box: [4]float64{0, 0, 1, 1}, Width: 9}}
		if err := c.validate(); err != nil {
			t.Fatalf("a good scene failed: %v", err)
		}
		edit(c.Kit)
		wantErr(t, c.validate(), want)
	}
}
