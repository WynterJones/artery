package main

import (
	"encoding/json"
	"image"
	"image/color"
	"image/jpeg"
	"image/png"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func save(t *testing.T, path string, img image.Image) string {
	t.Helper()
	f, err := os.Create(path)
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	if strings.HasSuffix(path, ".jpg") {
		err = jpeg.Encode(f, img, nil)
	} else {
		err = png.Encode(f, img)
	}
	if err != nil {
		t.Fatal(err)
	}
	return path
}

// Two frames of a figure 4 wide and 20 tall, standing off centre, with its feet above the bottom edge.
func walker() *image.NRGBA {
	img := image.NewNRGBA(image.Rect(0, 0, 32, 24))
	for f, left := range []int{5, 7} {
		for y := 2; y < 22; y++ {
			for x := left; x < left+4; x++ {
				img.SetNRGBA(f*16+x, y, color.NRGBA{uint8(y * 9), 40, uint8(x * 6), 255})
			}
		}
		img.SetNRGBA(f*16+left+4, 5, color.NRGBA{255, 200, 0, 120}) // a soft edge pixel keeps its alpha
	}
	return img
}

func TestPixelArtKeepsEveryPixel(t *testing.T) {
	dir := t.TempDir()
	src := walker()
	m, err := packPixels(save(t, filepath.Join(dir, "in.png"), src), dir, "walker", pixelOptions{PPM: 10, Frames: 2})
	if err != nil {
		t.Fatal(err)
	}
	if err := sameAs(filepath.Join(dir, "walker.png"), src); err != nil {
		t.Fatal(err)
	}
	f, _ := os.Open(filepath.Join(dir, "walker.png"))
	defer f.Close()
	cfg, err := png.DecodeConfig(f)
	if err != nil {
		t.Fatal(err)
	}
	if _, ok := cfg.ColorModel.(color.Palette); !ok {
		t.Fatal("not indexed")
	}
	if m.Metres != [2]float64{1.6, 2.4} || m.Frames[0].Pivot != [2]float64{7, 22} || m.Frames[1].Pivot != [2]float64{9, 22} || m.Pivot != [2]float64{8, 22} || m.Contact != 0.2 || !m.Transparent {
		t.Fatalf("%+v", m)
	}
	raw, err := os.ReadFile(filepath.Join(dir, "walker.pixel.json"))
	var back PixelMeta
	if err != nil || json.Unmarshal(raw, &back) != nil || back.MinFilter != "nearest" || back.Schema != "artery.pixel.v1" {
		t.Fatal(err, string(raw))
	}
}

func TestTooManyColoursIsAChoice(t *testing.T) {
	dir := t.TempDir()
	img := image.NewNRGBA(image.Rect(0, 0, 40, 40))
	for i := 0; i < 1600; i++ {
		img.SetNRGBA(i%40, i/40, color.NRGBA{uint8(i % 40 * 6), uint8(i / 40 * 6), 90, 255})
	}
	img.SetNRGBA(0, 0, color.NRGBA{})
	in := save(t, filepath.Join(dir, "in.png"), img)
	if _, err := packPixels(in, dir, "wall", pixelOptions{PPM: 32, Frames: 1}); err == nil || !strings.Contains(err.Error(), "1600 colours") {
		t.Fatal(err)
	}
	m, err := packPixels(in, dir, "wall", pixelOptions{PPM: 32, Frames: 1, Colors: 16, Mips: true})
	if err != nil || m.Colors != 16 || m.MinFilter != "nearest-mipmap-linear" {
		t.Fatal(err, m)
	}
	f, _ := os.Open(filepath.Join(dir, "wall.png"))
	defer f.Close()
	got, _ := png.Decode(f)
	out := pixels(got)
	from := map[color.NRGBA]bool{}
	each(img, func(_, _ int, c color.NRGBA) { from[c] = true })
	each(out, func(_, _ int, c color.NRGBA) {
		if !from[c] {
			t.Fatalf("invented the colour %v", c)
		}
	})
	if out.NRGBAAt(0, 0).A != 0 {
		t.Fatal("clear pixels must stay clear")
	}
	first, _ := os.ReadFile(filepath.Join(dir, "wall.png"))
	if _, err := packPixels(in, dir, "wall", pixelOptions{PPM: 32, Frames: 1, Colors: 16, Mips: true}); err != nil {
		t.Fatal(err)
	}
	if second, _ := os.ReadFile(filepath.Join(dir, "wall.png")); string(first) != string(second) {
		t.Fatal("two runs differ")
	}
}

func TestPixelRefusals(t *testing.T) {
	dir := t.TempDir()
	good := save(t, filepath.Join(dir, "a.png"), walker())
	photo := save(t, filepath.Join(dir, "a.jpg"), walker())
	for _, c := range []struct {
		in, name string
		o        pixelOptions
		why      string
	}{
		{photo, "b", pixelOptions{PPM: 32, Frames: 1}, "already lost pixels"},
		{good, "b", pixelOptions{PPM: 32, Frames: 3}, "equal frames"},
		{good, "b", pixelOptions{PPM: 0, Frames: 1}, "above zero"},
		{good, "../b", pixelOptions{PPM: 32, Frames: 1}, "plain name"},
		{good, "a", pixelOptions{PPM: 32, Frames: 1}, "overwrite the original"},
	} {
		if _, err := packPixels(c.in, dir, c.name, c.o); err == nil || !strings.Contains(err.Error(), c.why) {
			t.Errorf("%s: got %v", c.why, err)
		}
	}
}
