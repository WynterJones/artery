package main

import (
	"bytes"
	"fmt"
	"image"
	"image/color"
	"image/jpeg"
	_ "image/png"
	"io"
	"math"
)

// What a picture holds decides how it may be shrunk
type pictureUse int

const (
	useColour pictureUse = iota // averaged as light, so small bright marks don't go dark
	useNormal                   // directions: averaged, then made a full length again
	useData                     // roughness, metal and shade: plain numbers
	useHoles                    // colour that is see-through in places, which JPEG can't hold
)

var toLight = func() (t [256]float64) {
	for i := range t {
		c := float64(i) / 255
		if c <= 0.04045 {
			t[i] = c / 12.92
		} else {
			t[i] = math.Pow((c+0.055)/1.055, 2.4)
		}
	}
	return
}()

func fromLight(x float64) float64 {
	if x <= 0.0031308 {
		return x * 12.92 * 255
	}
	return (1.055*math.Pow(x, 1/2.4) - 0.055) * 255
}

// decode reads a picture, unless it's so large that it would fill the memory. A small file
// can say it holds any number of dots, so that's looked at first.
func decode(r io.ReadSeeker) (image.Image, error) {
	c, _, err := image.DecodeConfig(r)
	if err != nil {
		return nil, err
	}
	if c.Width < 1 || c.Height < 1 || c.Width > mostDots/c.Height {
		return nil, fmt.Errorf("a picture of %d by %d is too large", c.Width, c.Height)
	}
	if _, err := r.Seek(0, io.SeekStart); err != nil {
		return nil, err
	}
	img, _, err := image.Decode(r)
	return img, err
}

const mostDots = 100_000_000

// shrink averages a picture down until neither side is longer than `most`.
func shrink(src image.Image, most int, use pictureUse) *image.RGBA {
	b := src.Bounds()
	w, h := b.Dx(), b.Dy()
	scale := math.Max(1, float64(max(w, h))/float64(most))
	tw, th := max(1, int(math.Round(float64(w)/scale))), max(1, int(math.Round(float64(h)/scale)))

	// One row of source dots at a time, as numbers that can be averaged. The last one of a
	// new row is often the first of the next, so it's kept
	from, held := make([][3]float64, w), -1
	read := func(y int) {
		if y == held {
			return
		}
		held = y
		for x := range w {
			c := color.NRGBAModel.Convert(src.At(b.Min.X+x, b.Min.Y+y)).(color.NRGBA)
			if use == useColour {
				from[x] = [3]float64{toLight[c.R], toLight[c.G], toLight[c.B]}
			} else {
				from[x] = [3]float64{float64(c.R), float64(c.G), float64(c.B)}
			}
		}
	}
	type tally struct {
		sum [3]float64
		all float64
	}
	row := make([]tally, tw)
	out := image.NewRGBA(image.Rect(0, 0, tw, th))
	for y := range th {
		y0, y1 := float64(y)*float64(h)/float64(th), float64(y+1)*float64(h)/float64(th)
		clear(row)
		for sy := int(y0); sy < h && float64(sy) < y1; sy++ {
			read(sy)
			tall := math.Min(y1, float64(sy+1)) - math.Max(y0, float64(sy))
			for x := range row {
				x0, x1 := float64(x)*float64(w)/float64(tw), float64(x+1)*float64(w)/float64(tw)
				for sx := int(x0); sx < w && float64(sx) < x1; sx++ {
					part := tall * (math.Min(x1, float64(sx+1)) - math.Max(x0, float64(sx)))
					for k, v := range from[sx] {
						row[x].sum[k] += v * part
					}
					row[x].all += part
				}
			}
		}
		for x := range row {
			sum, all := row[x].sum, row[x].all
			for k := range sum {
				sum[k] /= all
			}
			switch use {
			case useColour:
				for k := range sum {
					sum[k] = fromLight(sum[k])
				}
			case useNormal:
				nx, ny, nz := sum[0]-127.5, sum[1]-127.5, sum[2]-127.5
				if long := math.Sqrt(nx*nx + ny*ny + nz*nz); long > 1 {
					sum = [3]float64{127.5 + nx/long*127.5, 127.5 + ny/long*127.5, 127.5 + nz/long*127.5}
				}
			}
			byteOf := func(v float64) uint8 { return uint8(math.Round(math.Min(255, math.Max(0, v)))) }
			out.SetRGBA(x, y, color.RGBA{byteOf(sum[0]), byteOf(sum[1]), byteOf(sum[2]), 255})
		}
	}
	return out
}

// repaint makes a picture small enough to ship. One that is already smaller than it would
// become is left as it was, and so is one whose see-through parts are on show.
func repaint(raw []byte, kind string, most, quality int, use pictureUse) ([]byte, string, error) {
	if use == useHoles {
		return raw, kind, nil
	}
	src, err := decode(bytes.NewReader(raw))
	if err != nil {
		return nil, "", fmt.Errorf("one of its pictures can't be read: %w", err)
	}
	// Nobody sees roughness at half the detail, and it's the hardest kind to squeeze
	if use == useData {
		most = max(1, most/2)
	}
	big := max(src.Bounds().Dx(), src.Bounds().Dy()) > most
	var out bytes.Buffer
	if err := jpeg.Encode(&out, shrink(src, most, use), &jpeg.Options{Quality: quality}); err != nil {
		return nil, "", err
	}
	if !big && out.Len() >= len(raw) {
		return raw, kind, nil
	}
	return out.Bytes(), "image/jpeg", nil
}
