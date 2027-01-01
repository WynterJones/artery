package main

import (
	"fmt"
	"image"
	"os"
	"path/filepath"
	"slices"
)

// waist measures a figure on a plain background: how wide it is where it's narrow between the
// hips and the ribs, as a share of its height. False when the picture can't be read that way.
// A light buckle or a shine can look like the background, so small gaps are stepped over and
// a few odd rows don't count.
func waist(img image.Image, r image.Rectangle) (float64, bool) {
	type dot [4]int
	at := func(x, y int) dot {
		r, g, b, a := img.At(x, y).RGBA()
		return dot{int(r >> 8), int(g >> 8), int(b >> 8), int(a >> 8)}
	}
	apart := func(a, b dot) bool {
		if a[3] < 128 || b[3] < 128 {
			return a[3] >= 128 || b[3] >= 128
		}
		d := 0
		for i := range 3 {
			d += (a[i] - b[i]) * (a[i] - b[i])
		}
		return d > 60*60
	}
	r = r.Inset(min(r.Dx(), r.Dy()) / 100)
	if r.Dx() < 32 || r.Dy() < 32 {
		return 0, false
	}
	back := at(r.Min.X, r.Min.Y)
	for _, p := range []image.Point{{r.Max.X - 1, r.Min.Y}, {r.Min.X, r.Max.Y - 1}, {r.Max.X - 1, r.Max.Y - 1}} {
		if apart(back, at(p.X, p.Y)) {
			return 0, false
		}
	}
	top, low := r.Max.Y, r.Min.Y
	for y := r.Min.Y; y < r.Max.Y; y++ {
		n := 0
		for x := r.Min.X; x < r.Max.X; x++ {
			if apart(back, at(x, y)) {
				n++
			}
		}
		if n > r.Dx()/200+1 {
			top, low = min(top, y), max(low, y)
		}
	}
	tall := low - top
	if tall < r.Dy()/3 {
		return 0, false
	}
	// The middle of the trunk, then the run of figure through it, row by row
	sum, n := 0, 0
	for y := top + tall*35/100; y < top+tall*45/100; y++ {
		for x := r.Min.X; x < r.Max.X; x++ {
			if apart(back, at(x, y)) {
				sum, n = sum+x, n+1
			}
		}
	}
	if n == 0 {
		return 0, false
	}
	mid, gap := sum/n, max(tall/100, 1)
	// the last dot of the figure one way from the middle, or nowhere when none is near
	edge := func(y, way int) (int, bool) {
		last, found := mid, false
		for x := mid; x >= r.Min.X && x < r.Max.X && (x-last)*way <= gap; x += way {
			if apart(back, at(x, y)) {
				last, found = x, true
			}
		}
		return last, found
	}
	rows := []int{}
	for y := top + tall*35/100; y < top+tall*58/100; y++ {
		a, left := edge(y, -1)
		b, right := edge(y, 1)
		if left && right {
			rows = append(rows, b-a+1)
		}
	}
	if len(rows) < tall/20 {
		return 0, false
	}
	slices.Sort(rows)
	return float64(rows[len(rows)/10]) / float64(tall), true
}

func picture(file string) (image.Image, error) {
	f, err := os.Open(file)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	return decode(f)
}

// slimmer compares the drawing a person was carved from with the picture it was made after,
// and says so when the painter has lost some of them. It says nothing when it can't tell.
func (l Lathe) slimmer(o Order) string {
	if o.Body != "person" || o.Build != "" {
		return ""
	}
	given, err := picture(o.Picture)
	if err != nil {
		return ""
	}
	sheet, err := picture(filepath.Join(l.creature(o.Name), "source", "body.png"))
	if err != nil {
		return ""
	}
	// Eight views, four across and two down. The first is from the front
	b := sheet.Bounds()
	front := image.Rect(b.Min.X, b.Min.Y, b.Min.X+b.Dx()/4, b.Min.Y+b.Dy()/2)
	want, ok := waist(given, given.Bounds())
	got, fine := waist(sheet, front)
	if !ok || !fine || got > 0.88*want {
		return ""
	}
	return fmt.Sprintf("The body came out thinner than your picture: its waist is %.0f%% of its height across, in the picture it's %.0f%%.\n"+
		"Run the same make again with -build fat or -build stocky to have it drawn again, or slim with -girth %.1f to widen this one", got*100, want*100, min(want/got, 1.6))
}
