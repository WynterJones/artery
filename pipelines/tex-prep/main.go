// artery-tex-prep — Artery 3D Character Albedo Edge-Bleed, Normal-Map & Auto-UV Calibrator (Go CLI)
// Converts a white-background (#FFFFFF) character reference render into:
//   1. <out>/<name>_uv.jpg   — 512x512 border-flood-masked Voronoi-dilated UV albedo (zero white seam halo!)
//   2. <out>/<name>_uv_n.jpg — 512x512 multi-scale Sobel tangent-space normal map for gritty PS2 surface relief
//   3. <out>/<name>_uv.json  — Exact normalized silhouette bbox [uMin, uMax, yTop, yBot] for Baku Pixel-Match UVs
package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"image"
	"image/color"
	_ "image/jpeg"
	"image/jpeg"
	_ "image/png"
	"math"
	"os"
	"os/exec"
	"path/filepath"
)

type UvMeta struct {
	Name string     `json:"name"`
	BBox [4]float64 `json:"bbox"`
}

func clampU8(v float64) uint8 {
	if v < 0 {
		return 0
	}
	if v > 255 {
		return 255
	}
	return uint8(math.Round(v))
}

func isNearWhite(r, g, b uint8) bool {
	return r >= 238 && g >= 238 && b >= 238
}

func main() {
	inPath := flag.String("in", "", "Input reference image (JPG/PNG/WebP)")
	name := flag.String("name", "", "Asset base name (e.g. gore_hound)")
	outDir := flag.String("out", ".", "Output texture directory")
	size := flag.Int("size", 512, "Output square texture resolution")
	uvSheet := flag.Bool("uv-sheet", false, "Input is already a full 360 UV texture sheet (skip white-border flood mask)")
	flag.Parse()

	if *inPath == "" || *name == "" {
		fmt.Fprintln(os.Stderr, "usage: artery-tex-prep --in <ref.jpg> --name <asset> --out <texDir>")
		os.Exit(1)
	}
	if err := os.MkdirAll(*outDir, 0o755); err != nil {
		fmt.Fprintf(os.Stderr, "mkdir: %v\n", err)
		os.Exit(1)
	}

	// Normalize input via magick to an exact size x size PNG first so WebP/JPG/PNG all decode identically
	tmpPng := filepath.Join(os.TempDir(), fmt.Sprintf("artery_tex_%s.png", *name))
	defer os.Remove(tmpPng)
	geom := fmt.Sprintf("%dx%d!", *size, *size)
	if out, err := exec.Command("magick", *inPath, "-resize", geom, tmpPng).CombinedOutput(); err != nil {
		fmt.Fprintf(os.Stderr, "magick resize failed: %v (%s)\n", err, string(out))
		os.Exit(1)
	}

	f, err := os.Open(tmpPng)
	if err != nil {
		fmt.Fprintf(os.Stderr, "open tmp png: %v\n", err)
		os.Exit(1)
	}
	srcImg, _, err := image.Decode(f)
	f.Close()
	if err != nil {
		fmt.Fprintf(os.Stderr, "decode: %v\n", err)
		os.Exit(1)
	}

	w := *size
	h := *size
	nPix := w * h
	rgb := make([][3]uint8, nPix)
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			r16, g16, b16, _ := srcImg.At(x, y).RGBA()
			rgb[y*w+x] = [3]uint8{uint8(r16 >> 8), uint8(g16 >> 8), uint8(b16 >> 8)}
		}
	}

	// 1. Flood-fill background from all 4 outer borders so interior highlights (eyes/fangs/lava) stay intact!
	bg := make([]bool, nPix)
	if !*uvSheet {
		queue := make([]int, 0, nPix/2)
		pushIfBg := func(x, y int) {
			idx := y*w + x
			if bg[idx] {
				return
			}
			c := rgb[idx]
			if isNearWhite(c[0], c[1], c[2]) {
				bg[idx] = true
				queue = append(queue, idx)
			}
		}
		for x := 0; x < w; x++ {
			pushIfBg(x, 0)
			pushIfBg(x, h-1)
		}
		for y := 0; y < h; y++ {
			pushIfBg(0, y)
			pushIfBg(w-1, y)
		}
		for head := 0; head < len(queue); head++ {
			cur := queue[head]
			cx, cy := cur%w, cur/w
			if cx > 0 {
				pushIfBg(cx-1, cy)
			}
			if cx+1 < w {
				pushIfBg(cx+1, cy)
			}
			if cy > 0 {
				pushIfBg(cx, cy-1)
			}
			if cy+1 < h {
				pushIfBg(cx, cy+1)
			}
		}
	}

	// Also erode 2px inward from the white boundary so anti-aliased white fringe pixels get replaced by dark armor bleed!
	erode := make([]bool, nPix)
	copy(erode, bg)
	for pass := 0; pass < 2; pass++ {
		next := make([]bool, nPix)
		copy(next, erode)
		for y := 1; y < h-1; y++ {
			for x := 1; x < w-1; x++ {
				idx := y*w + x
				if !erode[idx] && (erode[idx-1] || erode[idx+1] || erode[idx-w] || erode[idx+w]) {
					next[idx] = true
				}
			}
		}
		erode = next
	}

	// 2. Measure exact foreground silhouette bounding box & seed Jump-Flood Voronoi dilation
	minX, maxX := w, 0
	minY, maxY := h, 0
	nearest := make([]int, nPix)
	for i := range nearest {
		if !erode[i] {
			nearest[i] = i
			x, y := i%w, i/w
			if x < minX {
				minX = x
			}
			if x > maxX {
				maxX = x
			}
			if y < minY {
				minY = y
			}
			if y > maxY {
				maxY = y
			}
		} else {
			nearest[i] = -1
		}
	}
	if minX >= maxX || minY >= maxY {
		minX, maxX = int(float64(w)*0.1), int(float64(w)*0.9)
		minY, maxY = int(float64(h)*0.06), int(float64(h)*0.95)
	}

	// Jump-Flood Algorithm (JFA) for exact nearest-foreground pixel Voronoi edge bleed in O(N log N)
	for step := w / 2; step >= 1; step >>= 1 {
		next := make([]int, nPix)
		copy(next, nearest)
		for y := 0; y < h; y++ {
			for x := 0; x < w; x++ {
				idx := y*w + x
				if !erode[idx] {
					continue
				}
				best := next[idx]
				bestD := int(1e9)
				if best >= 0 {
					dx, dy := (best%w)-x, (best/w)-y
					bestD = dx*dx + dy*dy
				}
				for oy := -1; oy <= 1; oy++ {
					ny := y + oy*step
					if ny < 0 || ny >= h {
						continue
					}
					for ox := -1; ox <= 1; ox++ {
						nx := x + ox*step
						if nx < 0 || nx >= w {
							continue
						}
						cand := nearest[ny*w+nx]
						if cand < 0 {
							continue
						}
						dx, dy := (cand%w)-x, (cand/w)-y
						d := dx*dx + dy*dy
						if d < bestD {
							bestD = d
							best = cand
						}
					}
				}
				next[idx] = best
			}
		}
		nearest = next
	}

	albedoImg := image.NewRGBA(image.Rect(0, 0, w, h))
	luma := make([]float64, nPix)
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			idx := y*w + x
			c := rgb[idx]
			if erode[idx] && nearest[idx] >= 0 {
				sc := rgb[nearest[idx]]
				// Slightly darken dilated background bleed (0.82x) so silhouette edges look extra grounded
				c = [3]uint8{uint8(float64(sc[0]) * 0.82), uint8(float64(sc[1]) * 0.82), uint8(float64(sc[2]) * 0.82)}
			}
			albedoImg.SetRGBA(x, y, color.RGBA{R: c[0], G: c[1], B: c[2], A: 255})
			luma[idx] = (0.299*float64(c[0]) + 0.587*float64(c[1]) + 0.114*float64(c[2])) / 255.0
		}
	}

	// 3. Multi-Scale Sobel Tangent-Space Normal Map (<name>_uv_n.jpg)
	normImg := image.NewRGBA(image.Rect(0, 0, w, h))
	atL := func(x, y int) float64 {
		if x < 0 {
			x = 0
		} else if x >= w {
			x = w - 1
		}
		if y < 0 {
			y = 0
		} else if y >= h {
			y = h - 1
		}
		return luma[y*w+x]
	}
	strength := 3.4
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			gx1 := (atL(x+1, y-1) + 2*atL(x+1, y) + atL(x+1, y+1)) - (atL(x-1, y-1) + 2*atL(x-1, y) + atL(x-1, y+1))
			gy1 := (atL(x-1, y+1) + 2*atL(x, y+1) + atL(x+1, y+1)) - (atL(x-1, y-1) + 2*atL(x, y-1) + atL(x+1, y-1))
			gx2 := (atL(x+2, y) - atL(x-2, y)) * 1.5
			gy2 := (atL(x, y+2) - atL(x, y-2)) * 1.5
			nx := -(gx1*0.7 + gx2*0.3) * strength
			ny := (gy1*0.7 + gy2*0.3) * strength
			nz := 1.0
			inv := 1.0 / math.Sqrt(nx*nx+ny*ny+nz*nz)
			normImg.SetRGBA(x, y, color.RGBA{
				R: clampU8((nx*inv*0.5 + 0.5) * 255.0),
				G: clampU8((ny*inv*0.5 + 0.5) * 255.0),
				B: clampU8((nz*inv*0.5 + 0.5) * 255.0),
				A: 255,
			})
		}
	}

	uvOut := filepath.Join(*outDir, *name+"_uv.jpg")
	uf, err := os.Create(uvOut)
	if err != nil {
		fmt.Fprintf(os.Stderr, "write uv: %v\n", err)
		os.Exit(1)
	}
	_ = jpeg.Encode(uf, albedoImg, &jpeg.Options{Quality: 90})
	uf.Close()

	nrmOut := filepath.Join(*outDir, *name+"_uv_n.jpg")
	nf, err := os.Create(nrmOut)
	if err != nil {
		fmt.Fprintf(os.Stderr, "write normal: %v\n", err)
		os.Exit(1)
	}
	_ = jpeg.Encode(nf, normImg, &jpeg.Options{Quality: 88})
	nf.Close()

	meta := UvMeta{
		Name: *name,
		BBox: [4]float64{
			float64(minX) / float64(w),
			float64(maxX) / float64(w),
			float64(minY) / float64(h),
			float64(maxY) / float64(h),
		},
	}
	mb, _ := json.MarshalIndent(meta, "", "  ")
	_ = os.WriteFile(filepath.Join(*outDir, *name+"_uv.json"), append(mb, '\n'), 0o644)
	fmt.Printf("OK artery-tex-prep · %s -> bbox=[%.4f, %.4f, %.4f, %.4f]\n",
		*name, meta.BBox[0], meta.BBox[1], meta.BBox[2], meta.BBox[3])
}
