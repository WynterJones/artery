package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"image"
	"image/color"
	"image/png"
	"math"
	"os"
	"path/filepath"
	"regexp"
	"sort"
)

type pixelOptions struct {
	PPM    float64
	Frames int
	Colors int
	Mips   bool
}

type pixelFrame struct {
	Pivot [2]float64 `json:"pivot"`
	Empty bool       `json:"empty,omitempty"`
}

// PixelMeta is what a game needs to draw the art at its real size, standing on its feet.
// Pivots are in pixels from the top left of the frame, and a pivot sits on the edge under the feet.
type PixelMeta struct {
	Schema      string       `json:"schema"`
	Name        string       `json:"name"`
	Image       string       `json:"image"`
	Width       int          `json:"width"` // of one frame
	Height      int          `json:"height"`
	PPM         float64      `json:"pixelsPerMetre"`
	Metres      [2]float64   `json:"metres"`
	Pivot       [2]float64   `json:"pivot"`
	Contact     float64      `json:"contactRadius"` // of the shadow under the feet, in metres
	Frames      []pixelFrame `json:"frames"`
	Colors      int          `json:"colors"`
	MagFilter   string       `json:"magFilter"`
	MinFilter   string       `json:"minFilter"`
	Transparent bool         `json:"transparent"`
}

var safeName = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9_-]*$`)

func packPixels(in, out, name string, o pixelOptions) (*PixelMeta, error) {
	if in == "" || !safeName.MatchString(name) {
		return nil, errors.New("give --in a PNG and --name a plain name, like crate_01")
	}
	if !(o.PPM > 0) || math.IsInf(o.PPM, 0) || o.Frames < 1 || o.Colors < 0 || o.Colors > 256 {
		return nil, errors.New("--ppm and --frames must be above zero, and --colors at most 256")
	}
	f, err := os.Open(in)
	if err != nil {
		return nil, err
	}
	src, format, err := image.Decode(f)
	f.Close()
	if err != nil {
		return nil, fmt.Errorf("%s: %w", in, err)
	}
	if format != "png" {
		return nil, fmt.Errorf("%s is a %s, which has already lost pixels. Export a PNG", in, format)
	}
	px := pixels(src)
	b := px.Bounds()
	if b.Dx()%o.Frames != 0 {
		return nil, fmt.Errorf("%d pixels wide doesn't split into %d equal frames", b.Dx(), o.Frames)
	}
	palette := count(px)
	if o.Colors > 0 && len(palette) > o.Colors {
		reduce(px, palette, o.Colors)
		palette = count(px)
	}
	if len(palette) > 256 {
		return nil, fmt.Errorf("%s has %d colours and an indexed image holds 256. Pass --colors 64 to reduce them", in, len(palette))
	}
	indexed := index(px, palette)

	m := measure(px, o)
	m.Name, m.Image, m.Colors = name, name+".png", len(palette)
	if err := os.MkdirAll(out, 0o755); err != nil {
		return nil, err
	}
	dest := filepath.Join(out, m.Image)
	if a, err := os.Stat(in); err == nil {
		if b, err := os.Stat(dest); err == nil && os.SameFile(a, b) {
			return nil, errors.New("that would overwrite the original. Pick another --out or --name")
		}
	}
	w, err := os.Create(dest)
	if err != nil {
		return nil, err
	}
	err = (&png.Encoder{CompressionLevel: png.BestCompression}).Encode(w, indexed)
	if closeErr := w.Close(); err == nil {
		err = closeErr
	}
	if err == nil {
		err = sameAs(dest, px)
	}
	if err != nil {
		return nil, err
	}
	body, err := json.MarshalIndent(m, "", "  ")
	if err != nil {
		return nil, err
	}
	return m, os.WriteFile(filepath.Join(out, name+".pixel.json"), append(body, '\n'), 0o644)
}

// Straight alpha, with every fully clear pixel the same, so clear areas cost one colour.
func pixels(src image.Image) *image.NRGBA {
	b := src.Bounds()
	out := image.NewNRGBA(image.Rect(0, 0, b.Dx(), b.Dy()))
	for y := 0; y < b.Dy(); y++ {
		for x := 0; x < b.Dx(); x++ {
			c := color.NRGBAModel.Convert(src.At(b.Min.X+x, b.Min.Y+y)).(color.NRGBA)
			if c.A == 0 {
				c = color.NRGBA{}
			}
			out.SetNRGBA(x, y, c)
		}
	}
	return out
}

type swatch struct {
	c color.NRGBA
	n int
}

func each(img *image.NRGBA, visit func(x, y int, c color.NRGBA)) {
	for y := 0; y < img.Rect.Dy(); y++ {
		for x := 0; x < img.Rect.Dx(); x++ {
			visit(x, y, img.NRGBAAt(x, y))
		}
	}
}

// Every colour in the image, clear first and then the most used, so the output never changes between runs.
func count(img *image.NRGBA) []swatch {
	seen := map[color.NRGBA]int{}
	each(img, func(_, _ int, c color.NRGBA) { seen[c]++ })
	out := make([]swatch, 0, len(seen))
	for c, n := range seen {
		out = append(out, swatch{c, n})
	}
	key := func(c color.NRGBA) uint32 { return uint32(c.R)<<24 | uint32(c.G)<<16 | uint32(c.B)<<8 | uint32(c.A) }
	sort.Slice(out, func(i, j int) bool {
		a, b := out[i], out[j]
		if (a.c.A == 0) != (b.c.A == 0) {
			return a.c.A == 0
		}
		if a.n != b.n {
			return a.n > b.n
		}
		return key(a.c) < key(b.c)
	})
	return out
}

func channel(c color.NRGBA, i int) int { return int([4]uint8{c.R, c.G, c.B, c.A}[i]) }

// Median cut, without dithering, because dithering is noise in pixel art. Clear stays clear.
func reduce(img *image.NRGBA, palette []swatch, limit int) {
	swap := map[color.NRGBA]color.NRGBA{}
	if palette[0].c.A == 0 {
		swap[palette[0].c] = palette[0].c
		palette = palette[1:]
		limit--
	}
	boxes := [][]swatch{append([]swatch(nil), palette...)}
	spread := func(box []swatch) (int, int) {
		best, at := 0, 0
		for i := 0; i < 4; i++ {
			lo, hi := 255, 0
			for _, s := range box {
				lo, hi = min(lo, channel(s.c, i)), max(hi, channel(s.c, i))
			}
			if hi-lo > best {
				best, at = hi-lo, i
			}
		}
		return best, at
	}
	for len(boxes) < max(1, limit) {
		pick, widest, axis := -1, 0, 0
		for i, box := range boxes {
			if w, a := spread(box); w > widest {
				pick, widest, axis = i, w, a
			}
		}
		if pick < 0 {
			break
		}
		box := boxes[pick]
		sort.SliceStable(box, func(i, j int) bool { return channel(box[i].c, axis) < channel(box[j].c, axis) })
		total, half, cut := 0, 0, 1
		for _, s := range box {
			total += s.n
		}
		for i := 0; i < len(box)-1; i++ {
			half += box[i].n
			cut = i + 1
			if half*2 >= total {
				break
			}
		}
		boxes[pick] = box[:cut]
		boxes = append(boxes, box[cut:])
	}
	for _, box := range boxes {
		// The most used colour in the box is one the artist chose. An average isn't.
		best := box[0]
		for _, s := range box {
			if s.n > best.n {
				best = s
			}
		}
		for _, s := range box {
			swap[s.c] = best.c
		}
	}
	each(img, func(x, y int, c color.NRGBA) { img.SetNRGBA(x, y, swap[c]) })
}

func index(img *image.NRGBA, palette []swatch) *image.Paletted {
	colors, at := make(color.Palette, len(palette)), map[color.NRGBA]uint8{}
	for i, s := range palette {
		colors[i], at[s.c] = s.c, uint8(i)
	}
	out := image.NewPaletted(img.Rect, colors)
	each(img, func(x, y int, c color.NRGBA) { out.SetColorIndex(x, y, at[c]) })
	return out
}

// Read the file back and compare every pixel. Lossless is a promise, so check it.
func sameAs(path string, want *image.NRGBA) error {
	f, err := os.Open(path)
	if err != nil {
		return err
	}
	defer f.Close()
	got, err := png.Decode(f)
	if err != nil {
		return err
	}
	if got.Bounds() != want.Rect {
		return fmt.Errorf("%s came back a different size", path)
	}
	back := pixels(got)
	each(want, func(x, y int, c color.NRGBA) {
		if err == nil && back.NRGBAAt(x, y) != c {
			err = fmt.Errorf("%s changed the pixel at %d,%d", path, x, y)
		}
	})
	return err
}

func measure(img *image.NRGBA, o pixelOptions) *PixelMeta {
	w, h := img.Rect.Dx()/o.Frames, img.Rect.Dy()
	m := &PixelMeta{
		Schema: "artery.pixel.v1", Width: w, Height: h, PPM: o.PPM,
		Metres: [2]float64{float64(w) / o.PPM, float64(h) / o.PPM}, MagFilter: "nearest", MinFilter: "nearest",
	}
	if o.Mips {
		m.MinFilter = "nearest-mipmap-linear"
	}
	var feet []float64
	widest, lowest := 0.0, 0
	for f := 0; f < o.Frames; f++ {
		solid := func(x, y int) bool { return img.NRGBAAt(f*w+x, y).A >= 128 }
		top, bottom := h, -1
		for y := 0; y < h; y++ {
			for x := 0; x < w; x++ {
				if img.NRGBAAt(f*w+x, y).A < 255 {
					m.Transparent = true
				}
				if solid(x, y) {
					top, bottom = min(top, y), max(bottom, y)
				}
			}
		}
		if bottom < 0 {
			m.Frames = append(m.Frames, pixelFrame{Pivot: [2]float64{float64(w) / 2, float64(h)}, Empty: true})
			continue
		}
		// Where it touches the ground: the bottom twelfth of the figure, one pixel at least
		left, right := w, -1
		for y := bottom - max(0, (bottom-top+1)/12-1); y <= bottom; y++ {
			for x := 0; x < w; x++ {
				if solid(x, y) {
					left, right = min(left, x), max(right, x)
				}
			}
		}
		at := float64(left+right+1) / 2
		m.Frames = append(m.Frames, pixelFrame{Pivot: [2]float64{at, float64(bottom + 1)}})
		feet = append(feet, at)
		widest, lowest = max(widest, float64(right-left+1)), max(lowest, bottom+1)
	}
	// One pivot for the whole strip, so a walk doesn't slide with every step
	m.Pivot = [2]float64{float64(w) / 2, float64(h)}
	if len(feet) > 0 {
		sort.Float64s(feet)
		m.Pivot = [2]float64{(feet[(len(feet)-1)/2] + feet[len(feet)/2]) / 2, float64(lowest)}
		m.Contact = widest / 2 / o.PPM
	}
	return m
}
