package main

import (
	"fmt"
	"image"
	"image/draw"
	"math"
	"sort"
)

// Alpha below this is generator haze. It shows up as a grey fringe on a dark scene.
const alphaFloor = 24

func toNRGBA(src image.Image) *image.NRGBA {
	b := src.Bounds()
	out := image.NewNRGBA(image.Rect(0, 0, b.Dx(), b.Dy()))
	draw.Draw(out, out.Bounds(), src, b.Min, draw.Src)
	return out
}

type blob struct {
	area   int
	box    image.Rectangle
	sx, sy int64
	pixels []int32
}

func (b *blob) center() (float64, float64) {
	return float64(b.sx) / float64(b.area), float64(b.sy) / float64(b.area)
}

// blobs finds the connected shapes in the alpha channel, largest first.
func blobs(img *image.NRGBA) []blob {
	w, h := img.Rect.Dx(), img.Rect.Dy()
	seen := make([]bool, w*h)
	solid := func(i int32) bool {
		x, y := int(i)%w, int(i)/w
		return img.Pix[y*img.Stride+x*4+3] >= alphaFloor
	}
	var out []blob
	var stack []int32
	for start := int32(0); start < int32(w*h); start++ {
		if seen[start] || !solid(start) {
			continue
		}
		seen[start] = true
		stack = append(stack[:0], start)
		// A literal, because image.Rect would swap these corners and start with the whole canvas.
		b := blob{box: image.Rectangle{Min: image.Pt(w, h)}}
		for len(stack) > 0 {
			i := stack[len(stack)-1]
			stack = stack[:len(stack)-1]
			x, y := int(i)%w, int(i)/w
			b.area++
			b.sx += int64(x)
			b.sy += int64(y)
			b.pixels = append(b.pixels, i)
			b.box.Min.X, b.box.Min.Y = min(b.box.Min.X, x), min(b.box.Min.Y, y)
			b.box.Max.X, b.box.Max.Y = max(b.box.Max.X, x+1), max(b.box.Max.Y, y+1)
			for dy := -1; dy <= 1; dy++ {
				for dx := -1; dx <= 1; dx++ {
					nx, ny := x+dx, y+dy
					if nx < 0 || ny < 0 || nx >= w || ny >= h {
						continue
					}
					n := int32(ny*w + nx)
					if !seen[n] && solid(n) {
						seen[n] = true
						stack = append(stack, n)
					}
				}
			}
		}
		out = append(out, b)
	}
	sort.SliceStable(out, func(i, j int) bool { return out[i].area > out[j].area })
	return out
}

func copyBlobs(img *image.NRGBA, bs []blob) *image.NRGBA {
	w := img.Rect.Dx()
	box := image.Rectangle{}
	for _, b := range bs {
		box = box.Union(b.box)
	}
	out := image.NewNRGBA(image.Rect(0, 0, box.Dx(), box.Dy()))
	for _, b := range bs {
		for _, i := range b.pixels {
			x, y := int(i)%w, int(i)/w
			s, d := y*img.Stride+x*4, (y-box.Min.Y)*out.Stride+(x-box.Min.X)*4
			copy(out.Pix[d:d+4], img.Pix[s:s+4])
		}
	}
	return out
}

// isolate drops haze and stray specks, then trims to the art that is left. A speck is anything
// under 1/keep of the largest shape.
func isolate(img *image.NRGBA, keep int) (*image.NRGBA, image.Rectangle, error) {
	all := blobs(img)
	if len(all) == 0 {
		return nil, image.Rectangle{}, fmt.Errorf("the image is empty")
	}
	var kept []blob
	box := image.Rectangle{}
	for _, b := range all {
		if b.area*keep >= all[0].area {
			kept = append(kept, b)
			box = box.Union(b.box)
		}
	}
	return copyBlobs(img, kept), box, nil
}

// checkCutout refuses art that isn't really cut out, or that the generator cropped.
func checkCutout(src *image.NRGBA, box image.Rectangle, bleed []string) error {
	w, h := src.Rect.Dx(), src.Rect.Dy()
	solid := 0
	for i := 3; i < len(src.Pix); i += 4 {
		if src.Pix[i] >= 250 {
			solid++
		}
	}
	if share := float64(solid) / float64(w*h); share > 0.97 {
		return fmt.Errorf("no transparent background (%.0f%% of it is solid)", share*100)
	}
	allowed := map[string]bool{}
	for _, b := range bleed {
		allowed[b] = true
	}
	for _, e := range []struct {
		name string
		hit  bool
	}{{"top", box.Min.Y <= 0}, {"left", box.Min.X <= 0}, {"bottom", box.Max.Y >= h}, {"right", box.Max.X >= w}} {
		if e.hit && !allowed[e.name] {
			return fmt.Errorf("the art runs off the %s edge, so it's cropped", e.name)
		}
	}
	return nil
}

// splitSheet hands each painted shape to the cell that holds its center. Art that drifts over
// a grid line still comes out whole, which a straight crop would cut in half.
func splitSheet(img *image.NRGBA, cells, cols int) ([]*image.NRGBA, error) {
	rows := (cells + cols - 1) / cols
	cw, ch := float64(img.Rect.Dx())/float64(cols), float64(img.Rect.Dy())/float64(rows)
	all := blobs(img)
	if len(all) == 0 {
		return nil, fmt.Errorf("the sheet is empty")
	}
	per := make([][]blob, cells)
	for _, b := range all {
		if b.area*1500 < all[0].area {
			continue
		}
		if float64(b.box.Dx()) > cw*1.35 || float64(b.box.Dy()) > ch*1.35 {
			return nil, fmt.Errorf("two cells touch (one shape is %dx%d, a cell is %.0fx%.0f)", b.box.Dx(), b.box.Dy(), cw, ch)
		}
		x, y := b.center()
		i := min(int(y/ch), rows-1)*cols + min(int(x/cw), cols-1)
		if i >= cells {
			return nil, fmt.Errorf("found art past the last of the %d cells", cells)
		}
		per[i] = append(per[i], b)
	}
	out := make([]*image.NRGBA, cells)
	for i, bs := range per {
		if len(bs) == 0 {
			return nil, fmt.Errorf("cell %d is empty", i+1)
		}
		out[i] = copyBlobs(img, bs)
	}
	return out, nil
}

// checkSlice makes sure the stretched part of each edge is plain. A rivet or a notch between the
// corners would smear as soon as the panel is wider than the art.
func checkSlice(img *image.NRGBA, slice [4]float64) error {
	w, h := img.Rect.Dx(), img.Rect.Dy()
	t, r := int(slice[0]*float64(h)), int(slice[1]*float64(w))
	b, l := int(slice[2]*float64(h)), int(slice[3]*float64(w))
	alpha := func(x, y int) bool { return img.Pix[y*img.Stride+x*4+3] >= 128 }
	drift := func(name string, from, to, depth int, at func(i, d int) bool, size int) error {
		lo, hi := math.MaxInt, -1
		for i := from; i < to; i++ {
			d := 0
			for d < depth && !at(i, d) {
				d++
			}
			lo, hi = min(lo, d), max(hi, d)
		}
		if hi >= 0 && float64(hi-lo) > math.Max(4, float64(size)*0.02) {
			return fmt.Errorf("the %s edge isn't straight between its corners (%dpx of drift), so it would smear when stretched", name, hi-lo)
		}
		return nil
	}
	for _, e := range []error{
		drift("top", l, w-r, t, func(i, d int) bool { return alpha(i, d) }, h),
		drift("bottom", l, w-r, b, func(i, d int) bool { return alpha(i, h-1-d) }, h),
		drift("left", t, h-b, l, func(i, d int) bool { return alpha(d, i) }, h),
		drift("right", t, h-b, r, func(i, d int) bool { return alpha(w-1-d, i) }, h),
	} {
		if e != nil {
			return e
		}
	}
	return nil
}

// bleedColor pushes edge color into fully clear pixels so scaling can't pull in black or white.
func bleedColor(img *image.NRGBA, passes int) {
	w, h := img.Rect.Dx(), img.Rect.Dy()
	known := make([]bool, w*h)
	for i := range known {
		known[i] = img.Pix[i*4+3] > 0
	}
	for p := 0; p < passes; p++ {
		next := append([]bool(nil), known...)
		for y := 0; y < h; y++ {
			for x := 0; x < w; x++ {
				if known[y*w+x] {
					continue
				}
				var r, g, b, n int
				for _, d := range [4][2]int{{1, 0}, {-1, 0}, {0, 1}, {0, -1}} {
					nx, ny := x+d[0], y+d[1]
					if nx < 0 || ny < 0 || nx >= w || ny >= h || !known[ny*w+nx] {
						continue
					}
					i := (ny*w + nx) * 4
					r, g, b, n = r+int(img.Pix[i]), g+int(img.Pix[i+1]), b+int(img.Pix[i+2]), n+1
				}
				if n > 0 {
					i := (y*w + x) * 4
					img.Pix[i], img.Pix[i+1], img.Pix[i+2] = uint8(r/n), uint8(g/n), uint8(b/n)
					next[y*w+x] = true
				}
			}
		}
		known = next
	}
}
