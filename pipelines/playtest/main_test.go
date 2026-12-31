package main

import (
	"image"
	"image/color"
	"image/jpeg"
	"os"
	"path/filepath"
	"testing"
)

func TestFrames(t *testing.T) {
	dir := t.TempDir()
	img := image.NewRGBA(image.Rect(0, 0, 320, 240))
	if _, err := inspect(img); err == nil {
		t.Fatal("accepted black screen")
	}
	frame := func(name string, split int) string {
		for y := 0; y < 240; y++ {
			for x := 0; x < 320; x++ {
				if x < split {
					img.Set(x, y, color.White)
				} else {
					img.Set(x, y, color.Black)
				}
			}
		}
		path := filepath.Join(dir, name)
		f, err := os.Create(path)
		if err != nil {
			t.Fatal(err)
		}
		if err = jpeg.Encode(f, img, nil); err != nil {
			t.Fatal(err)
		}
		f.Close()
		return path
	}
	a, b := frame("a.jpg", 100), frame("b.jpg", 200)
	if inspectSequence([]string{a, a}) == nil {
		t.Fatal("accepted stalled feed")
	}
	if inspectSequence([]string{a}) == nil {
		t.Fatal("accepted single image")
	}
	if err := inspectSequence([]string{a, b}); err != nil {
		t.Fatal(err)
	}
}
