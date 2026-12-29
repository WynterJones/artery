// artery-sculpt-3d — Zero-API Deterministic Anatomical Silhouette + Medial-Axis SDF 3D Mesh Generator (Go CLI)
// Converts a front A-pose character/monster reference render into a watertight, 2-manifold 3D OBJ sculpt
// with round circular-cross-section limbs/horns/claws, archetype-tuned 3D posture (predator muzzle, flowing robes,
// 3D arched dorsal bat-wings), and luminance armor/muscle relief — ready for Baku (Blender 5.3) Smooth + PS2 Decimate.
package main

import (
	"bufio"
	"flag"
	"fmt"
	"image"
	_ "image/jpeg"
	_ "image/png"
	"math"
	"os"
	"os/exec"
	"path/filepath"
)

func clamp(v, lo, hi float64) float64 {
	if v < lo {
		return lo
	}
	if v > hi {
		return hi
	}
	return v
}

func smoothstep(e0, e1, x float64) float64 {
	if e1 == e0 {
		return 0
	}
	t := clamp((x-e0)/(e1-e0), 0, 1)
	return t * t * (3 - 2*t)
}

func smoothWindow(x, a, b, feather float64) float64 {
	return smoothstep(a-feather, a+feather, x) * (1.0 - smoothstep(b-feather, b+feather, x))
}

func mix(a, b, t float64) float64 {
	return a + (b-a)*t
}

func isNearWhite(r, g, b uint8) bool {
	return r >= 238 && g >= 238 && b >= 238
}

// Exact 1D squared Euclidean Distance Transform (Felzenszwalb & Huttenlocher 2012)
func edt1D(f []float64, n int) []float64 {
	d := make([]float64, n)
	v := make([]int, n)
	z := make([]float64, n+1)
	k := 0
	v[0] = 0
	z[0] = -1e20
	z[1] = 1e20
	for q := 1; q < n; q++ {
		var s float64
		for {
			vk := v[k]
			s = ((f[q] + float64(q*q)) - (f[vk] + float64(vk*vk))) / float64(2*(q-vk))
			if s > z[k] {
				break
			}
			k--
		}
		k++
		v[k] = q
		z[k] = s
		z[k+1] = 1e20
	}
	k = 0
	for q := 0; q < n; q++ {
		for z[k+1] < float64(q) {
			k++
		}
		dx := float64(q - v[k])
		d[q] = dx*dx + f[v[k]]
	}
	return d
}

func computeEDT(fg []bool, w, h int) []float64 {
	const inf = 1e12
	grid := make([]float64, w*h)
	for i, inside := range fg {
		if inside {
			grid[i] = inf
		} else {
			grid[i] = 0
		}
	}
	col := make([]float64, h)
	for x := 0; x < w; x++ {
		for y := 0; y < h; y++ {
			col[y] = grid[y*w+x]
		}
		res := edt1D(col, h)
		for y := 0; y < h; y++ {
			grid[y*w+x] = res[y]
		}
	}
	row := make([]float64, w)
	out := make([]float64, w*h)
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			row[x] = grid[y*w+x]
		}
		res := edt1D(row, w)
		for x := 0; x < w; x++ {
			out[y*w+x] = math.Sqrt(res[x])
		}
	}
	return out
}

func main() {
	inPath := flag.String("in", "", "Input white-BG reference image")
	outObj := flag.String("out", "", "Output watertight 3D OBJ path")
	archetype := flag.String("archetype", "biped", "Anatomical depth archetype: beast | caster | winged_boss | biped")
	height := flag.Float64("height", 2.0, "Target character height in meters")
	gridRes := flag.Int("grid", 264, "Sculpt sampling grid resolution")
	flag.Parse()

	if *inPath == "" || *outObj == "" {
		fmt.Fprintln(os.Stderr, "usage: artery-sculpt-3d --in <ref.jpg> --out <mesh.obj> [--archetype beast|caster|winged_boss|biped] [--height 2.0]")
		os.Exit(1)
	}

	N := *gridRes
	tmpPng := filepath.Join(os.TempDir(), fmt.Sprintf("artery_sculpt_%d.png", os.Getpid()))
	defer os.Remove(tmpPng)
	geom := fmt.Sprintf("%dx%d!", N, N)
	if out, err := exec.Command("magick", *inPath, "-resize", geom, tmpPng).CombinedOutput(); err != nil {
		fmt.Fprintf(os.Stderr, "magick failed: %v (%s)\n", err, string(out))
		os.Exit(1)
	}

	f, err := os.Open(tmpPng)
	if err != nil {
		fmt.Fprintf(os.Stderr, "open: %v\n", err)
		os.Exit(1)
	}
	img, _, err := image.Decode(f)
	f.Close()
	if err != nil {
		fmt.Fprintf(os.Stderr, "decode: %v\n", err)
		os.Exit(1)
	}

	nPix := N * N
	rgb := make([][3]uint8, nPix)
	luma := make([]float64, nPix)
	for y := 0; y < N; y++ {
		for x := 0; x < N; x++ {
			r16, g16, b16, _ := img.At(x, y).RGBA()
			r, g, b := uint8(r16>>8), uint8(g16>>8), uint8(b16>>8)
			rgb[y*N+x] = [3]uint8{r, g, b}
			luma[y*N+x] = (0.299*float64(r) + 0.587*float64(g) + 0.114*float64(b)) / 255.0
		}
	}

	// 1. Border flood-fill white background
	bg := make([]bool, nPix)
	q := make([]int, 0, nPix/2)
	pushBg := func(x, y int) {
		idx := y*N + x
		if bg[idx] {
			return
		}
		c := rgb[idx]
		if isNearWhite(c[0], c[1], c[2]) {
			bg[idx] = true
			q = append(q, idx)
		}
	}
	for x := 0; x < N; x++ {
		pushBg(x, 0)
		pushBg(x, N-1)
	}
	for y := 0; y < N; y++ {
		pushBg(0, y)
		pushBg(N-1, y)
	}
	for h := 0; h < len(q); h++ {
		cur := q[h]
		cx, cy := cur%N, cur/N
		if cx > 0 {
			pushBg(cx-1, cy)
		}
		if cx+1 < N {
			pushBg(cx+1, cy)
		}
		if cy > 0 {
			pushBg(cx, cy-1)
		}
		if cy+1 < N {
			pushBg(cx, cy+1)
		}
	}

	// Smooth 3x3 majority filter + keep largest 4-connected foreground component so zero floating specks exist
	rawFg := make([]bool, nPix)
	for y := 1; y < N-1; y++ {
		for x := 1; x < N-1; x++ {
			cnt := 0
			for dy := -1; dy <= 1; dy++ {
				for dx := -1; dx <= 1; dx++ {
					if !bg[(y+dy)*N+(x+dx)] {
						cnt++
					}
				}
			}
			rawFg[y*N+x] = cnt >= 5
		}
	}

	comp := make([]int, nPix)
	bestComp, bestCnt := 0, 0
	cid := 0
	for i := 0; i < nPix; i++ {
		if !rawFg[i] || comp[i] != 0 {
			continue
		}
		cid++
		cq := []int{i}
		comp[i] = cid
		for h := 0; h < len(cq); h++ {
			cur := cq[h]
			cx, cy := cur%N, cur/N
			for _, nb := range [4][2]int{{cx - 1, cy}, {cx + 1, cy}, {cx, cy - 1}, {cx, cy + 1}} {
				nx, ny := nb[0], nb[1]
				if nx >= 0 && nx < N && ny >= 0 && ny < N {
					ni := ny*N + nx
					if rawFg[ni] && comp[ni] == 0 {
						comp[ni] = cid
						cq = append(cq, ni)
					}
				}
			}
		}
		if len(cq) > bestCnt {
			bestCnt = len(cq)
			bestComp = cid
		}
	}

	fg := make([]bool, nPix)
	minX, maxX, minY, maxY := N, 0, N, 0
	for i := 0; i < nPix; i++ {
		if comp[i] == bestComp {
			fg[i] = true
			x, y := i%N, i/N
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
		}
	}
	if bestCnt < 64 {
		fmt.Fprintln(os.Stderr, "foreground component too small")
		os.Exit(1)
	}

	// 2. Exact Euclidean Distance Transform & Medial-Ball Covering Radius
	edt := computeEDT(fg, N, N)
	medialRad := make([]float64, nPix)
	for i := 0; i < nPix; i++ {
		if fg[i] {
			medialRad[i] = math.Max(1.0, edt[i])
		}
	}
	for cy := minY; cy <= maxY; cy++ {
		for cx := minX; cx <= maxX; cx++ {
			ci := cy*N + cx
			r := edt[ci]
			if r < 1.2 {
				continue
			}
			// Check if near medial ridge (at least 92% of immediate 4-neighbor max) so we only splat near ridge centers
			maxNb := r
			if cx > 0 && edt[ci-1] > maxNb {
				maxNb = edt[ci-1]
			}
			if cx+1 < N && edt[ci+1] > maxNb {
				maxNb = edt[ci+1]
			}
			if cy > 0 && edt[ci-N] > maxNb {
				maxNb = edt[ci-N]
			}
			if cy+1 < N && edt[ci+N] > maxNb {
				maxNb = edt[ci+N]
			}
			if r < maxNb*0.92 {
				continue
			}
			ir := int(math.Ceil(r + 1.2))
			r2 := (r + 1.15) * (r + 1.15)
			y0, y1 := cy-ir, cy+ir
			if y0 < minY {
				y0 = minY
			}
			if y1 > maxY {
				y1 = maxY
			}
			x0, x1 := cx-ir, cx+ir
			if x0 < minX {
				x0 = minX
			}
			if x1 > maxX {
				x1 = maxX
			}
			for ny := y0; ny <= y1; ny++ {
				dy := float64(ny - cy)
				for nx := x0; nx <= x1; nx++ {
					ni := ny*N + nx
					if !fg[ni] {
						continue
					}
					dx := float64(nx - cx)
					if dx*dx+dy*dy <= r2 && r > medialRad[ni] {
						medialRad[ni] = r
					}
				}
			}
		}
	}

	// Smooth medialRad slightly (2 passes) so transitions between limbs and torso are ultra-smooth
	for pass := 0; pass < 2; pass++ {
		next := make([]float64, nPix)
		copy(next, medialRad)
		for y := minY; y <= maxY; y++ {
			for x := minX; x <= maxX; x++ {
				idx := y*N + x
				if !fg[idx] {
					continue
				}
				sum, cnt := medialRad[idx]*2.0, 2.0
				for _, nb := range [4]int{idx - 1, idx + 1, idx - N, idx + N} {
					if nb >= 0 && nb < nPix && fg[nb] {
						sum += medialRad[nb]
						cnt += 1.0
					}
				}
				next[idx] = math.Max(edt[idx], sum/cnt)
			}
		}
		medialRad = next
	}

	// 3. Build active vertices: include all fg pixels + 1-ring boundary seam pixels (where edt == 0 -> front == back welded!)
	active := make([]bool, nPix)
	isSeam := make([]bool, nPix)
	for y := 1; y < N-1; y++ {
		for x := 1; x < N-1; x++ {
			idx := y*N + x
			if fg[idx] {
				active[idx] = true
			} else {
				// 8-connected neighbor in fg -> watertight silhouette seam vertex!
				for dy := -1; dy <= 1; dy++ {
					for dx := -1; dx <= 1; dx++ {
						if fg[(y+dy)*N+(x+dx)] {
							active[idx] = true
							isSeam[idx] = true
						}
					}
				}
			}
		}
	}

	spanPixZ := math.Max(1.0, float64(maxY-minY))
	metersPerPix := *height / spanPixZ
	centerX := float64(minX+maxX) * 0.5
	H := *height

	frontIdx := make([]int, nPix)
	backIdx := make([]int, nPix)
	for i := range frontIdx {
		frontIdx[i] = -1
		backIdx[i] = -1
	}

	type Vec3 struct{ x, y, z float64 }
	verts := make([]Vec3, 0, bestCnt*2)

	for y := 0; y < N; y++ {
		for x := 0; x < N; x++ {
			idx := y*N + x
			if !active[idx] {
				continue
			}
			// Blender Z-up coordinates: X = left-right, -Y = front, +Y = back, Z = height (0..H)
			wx := (float64(x) - centerX) * metersPerPix
			wz := clamp(float64(maxY-y)*metersPerPix, 0, H)
			nx := wx / H
			nz := wz / H
			absNx := math.Abs(nx)

			var yCenter, frontHalf, backHalf float64

			// Evaluate anatomical 3D centerline yCenter(nx, nz) even at seam vertices so curved wings/horns/robes bend in 3D!
			switch *archetype {
			case "beast":
				// Gore-Stalker Hellhound: deep 3D hunched predator posture — lunging bone-skull & jaws (-Y),
				// swept-back pelvic haunches (+Y), digitigrade hocks, and arched dorsal ridge
				skullMask := math.Exp(-math.Pow(nx/0.165, 2)) * smoothWindow(nz, 0.56, 0.90, 0.09)
				hornTip := math.Exp(-math.Pow(nx/0.24, 2)) * smoothstep(0.80, 0.99, nz)
				chestFwd := math.Exp(-math.Pow(nx/0.30, 2)) * smoothWindow(nz, 0.36, 0.62, 0.11)
				haunchBack := smoothWindow(nz, 0.20, 0.48, 0.08) * (0.35 + 0.65*smoothstep(0.03, 0.16, absNx))
				kneeFwd := smoothWindow(nz, 0.09, 0.24, 0.05) * smoothstep(0.05, 0.16, absNx)
				clawReach := smoothstep(0.22, 0.46, absNx) * smoothWindow(nz, 0.14, 0.54, 0.08)
				yCenter = H * (-0.23*skullMask - 0.12*hornTip - 0.055*chestFwd + 0.14*haunchBack - 0.06*kneeFwd - 0.14*clawReach)

			case "caster":
				// Abyssal Demon Warlock: tall horns sweeping forward, armored pauldrons, chest sigil forward, tattered robes flaring back
				hornSweep := smoothstep(0.76, 1.00, nz) * math.Exp(-math.Pow(nx/0.16, 2))
				chestPlate := smoothWindow(nz, 0.46, 0.72, 0.07) * math.Exp(-math.Pow(nx/0.20, 2))
				armCastFwd := smoothstep(0.16, 0.34, absNx) * smoothWindow(nz, 0.34, 0.64, 0.07)
				robeBillow := (1.0 - smoothstep(0.06, 0.46, nz)) * (0.50 + 0.50*smoothstep(0.04, 0.18, absNx))
				yCenter = H * (-0.12*hornSweep - 0.065*chestPlate - 0.11*armCastFwd + 0.11*robeBillow)

			case "winged_boss":
				// Winged Arch-Demon Overlord: spread bat-wings arched behind shoulders (+Y), massive armored torso in front (-Y)!
				// Notice body/arms occupy |nx| < 0.29 below nz=0.62; giant wings sweep across |nx| > 0.24 and nz > 0.44
				armZone := smoothWindow(nz, 0.26, 0.64, 0.06) * (1.0 - smoothstep(0.27, 0.35, absNx))
				wWing := clamp(smoothstep(0.21, 0.31, absNx)*smoothstep(0.43, 0.54, nz)*(1.0-armZone*0.85), 0, 1)
				wingSpanT := clamp((absNx-0.20)/0.34, 0, 1.2)
				wingY := H * (0.11 + 0.14*math.Sin(wingSpanT*1.85) - 0.04*smoothstep(0.78, 0.98, nz))
				hornCrown := smoothstep(0.74, 0.98, nz) * math.Exp(-math.Pow(nx/0.18, 2))
				furnaceChest := smoothWindow(nz, 0.42, 0.70, 0.07) * math.Exp(-math.Pow(nx/0.18, 2))
				bodyY := H * (-0.085*hornCrown - 0.055*furnaceChest)
				yCenter = mix(bodyY, wingY, wWing)

			default:
				yCenter = 0
			}

			if isSeam[idx] {
				vIdx := len(verts) + 1 // 1-based OBJ index
				verts = append(verts, Vec3{x: wx, y: yCenter, z: wz})
				frontIdx[idx] = vIdx
				backIdx[idx] = vIdx
				continue
			}

			t := clamp(edt[idx]/math.Max(1.0, medialRad[idx]), 0.02, 1.0)
			circ := math.Sqrt(t * (2.0 - t))
			radWorld := medialRad[idx] * metersPerPix

			maxBodyHalf := 0.195 * H
			if *archetype == "beast" {
				maxBodyHalf = 0.235 * H
			} else if *archetype == "winged_boss" {
				maxBodyHalf = 0.175 * H
			} else if *archetype == "caster" {
				maxBodyHalf = 0.175 * H
			}
			halfDepth := math.Min(radWorld*0.96, maxBodyHalf) * circ

			if *archetype == "winged_boss" {
				armZone := smoothWindow(nz, 0.26, 0.64, 0.06) * (1.0 - smoothstep(0.27, 0.35, absNx))
				wWing := clamp(smoothstep(0.21, 0.31, absNx)*smoothstep(0.43, 0.54, nz)*(1.0-armZone*0.85), 0, 1)
				wingThickness := H * (0.022 + 0.024*luma[idx]) * circ
				halfDepth = mix(halfDepth, wingThickness, wWing)
			}

			relief := (luma[idx] - 0.40) * 0.024 * H * circ
			frontHalf = math.Max(0.002*H, halfDepth+relief)
			backHalf = math.Max(0.002*H, halfDepth*0.92+relief*0.55)
			if *archetype == "beast" {
				// Muscular hunched dorsal spine/ribcage on back of Gore-Stalker
				hump := math.Exp(-math.Pow(nx/0.21, 2)) * smoothWindow(nz, 0.38, 0.82, 0.09) * circ
				backHalf += 0.145 * H * hump
			}

			fIdx := len(verts) + 1
			verts = append(verts, Vec3{x: wx, y: yCenter - frontHalf, z: wz})
			bIdx := len(verts) + 1
			verts = append(verts, Vec3{x: wx, y: yCenter + backHalf, z: wz})
			frontIdx[idx] = fIdx
			backIdx[idx] = bIdx
		}
	}

	// 4. Emit watertight front (-Y normal) & back (+Y normal) triangles across every active cell
	type Tri struct{ a, b, c int }
	tris := make([]Tri, 0, bestCnt*4)
	addPair := func(i0, i1, i2 int) {
		f0, f1, f2 := frontIdx[i0], frontIdx[i1], frontIdx[i2]
		if f0 > 0 && f1 > 0 && f2 > 0 && !(f0 == f1 || f1 == f2 || f0 == f2) {
			// In grid (x right, y down => z down): (0,0)->(1,0)->(1,1) has cross((+dx,0,0),(+dx,0,-dz)) = (0, +dx*dz, 0) (+Y)
			// So for outward FRONT normal (-Y), wind (f0, f2, f1)!
			tris = append(tris, Tri{f0, f2, f1})
		}
		b0, b1, b2 := backIdx[i0], backIdx[i1], backIdx[i2]
		if b0 > 0 && b1 > 0 && b2 > 0 && !(b0 == b1 || b1 == b2 || b0 == b2) {
			// Outward BACK normal (+Y): wind (b0, b1, b2)!
			tris = append(tris, Tri{b0, b1, b2})
		}
	}

	for y := 0; y < N-1; y++ {
		for x := 0; x < N-1; x++ {
			i00 := y*N + x
			i10 := y*N + (x + 1)
			i01 := (y+1)*N + x
			i11 := (y+1)*N + (x + 1)
			a00, a10, a01, a11 := active[i00], active[i10], active[i01], active[i11]
			cnt := 0
			if a00 {
				cnt++
			}
			if a10 {
				cnt++
			}
			if a01 {
				cnt++
			}
			if a11 {
				cnt++
			}
			if cnt == 4 {
				// Avoid emitting a triangle whose 3 vertices are all seam vertices (zero volume web)
				if !(isSeam[i00] && isSeam[i10] && isSeam[i11]) {
					addPair(i00, i10, i11)
				}
				if !(isSeam[i00] && isSeam[i11] && isSeam[i01]) {
					addPair(i00, i11, i01)
				}
			} else if cnt == 3 {
				if !a00 && !(isSeam[i10] && isSeam[i11] && isSeam[i01]) {
					addPair(i10, i11, i01)
				} else if !a10 && !(isSeam[i00] && isSeam[i11] && isSeam[i01]) {
					addPair(i00, i11, i01)
				} else if !a11 && !(isSeam[i00] && isSeam[i10] && isSeam[i01]) {
					addPair(i00, i10, i01)
				} else if !a01 && !(isSeam[i00] && isSeam[i10] && isSeam[i11]) {
					addPair(i00, i10, i11)
				}
			}
		}
	}

	// 4B. For `beast` archetype (Gore-Stalker Hellhound), add a 3D S-curved barbed predator demon tail (+Y dorsal rear)
	// so side-on 3/4 RTS camera views show a full horizontal predator silhouette instead of a flat biped back!
	if *archetype == "beast" {
		const tailRings = 12
		const tailSides = 8
		ringStart := make([]int, tailRings)
		for r := 0; r < tailRings; r++ {
			t := float64(r) / float64(tailRings-1)
			cy := H * (0.14 + 0.48*t)
			cz := H * (0.43 - 0.07*math.Sin(t*math.Pi) + 0.22*t*t)
			rad := H * mix(0.058, 0.014, t)
			if r == tailRings-2 {
				rad = H * 0.036 // barbed spade flare near tail tip
			} else if r == tailRings-1 {
				rad = H * 0.005
			}
			ringStart[r] = len(verts) + 1
			for s := 0; s < tailSides; s++ {
				ang := (float64(s) / float64(tailSides)) * 2.0 * math.Pi
				vx := math.Cos(ang) * rad * 0.88
				vz := cz + math.Sin(ang)*rad
				vy := cy - math.Sin(ang)*rad*0.28
				verts = append(verts, Vec3{x: vx, y: vy, z: vz})
			}
		}
		baseCapCenter := len(verts) + 1
		verts = append(verts, Vec3{x: 0, y: H * 0.13, z: H * 0.43})
		for s := 0; s < tailSides; s++ {
			sn := (s + 1) % tailSides
			tris = append(tris, Tri{baseCapCenter, ringStart[0] + sn, ringStart[0] + s})
		}
		for r := 0; r < tailRings-1; r++ {
			a0 := ringStart[r]
			b0 := ringStart[r+1]
			for s := 0; s < tailSides; s++ {
				sn := (s + 1) % tailSides
				tris = append(tris, Tri{a0 + s, a0 + sn, b0 + sn})
				tris = append(tris, Tri{a0 + s, b0 + sn, b0 + s})
			}
		}
	}

	if err := os.MkdirAll(filepath.Dir(*outObj), 0o755); err != nil {
		fmt.Fprintf(os.Stderr, "mkdir: %v\n", err)
		os.Exit(1)
	}
	outF, err := os.Create(*outObj)
	if err != nil {
		fmt.Fprintf(os.Stderr, "create obj: %v\n", err)
		os.Exit(1)
	}
	bw := bufio.NewWriterSize(outF, 1<<20)
	fmt.Fprintf(bw, "# artery-sculpt-3d (%s, height=%.2fm)\n", *archetype, H)
	for _, v := range verts {
		fmt.Fprintf(bw, "v %.5f %.5f %.5f\n", v.x, v.y, v.z)
	}
	for _, t := range tris {
		fmt.Fprintf(bw, "f %d %d %d\n", t.a, t.b, t.c)
	}
	_ = bw.Flush()
	outF.Close()
	fmt.Printf("OK artery-sculpt-3d · %s (%s) -> %d verts, %d tris (%s)\n",
		filepath.Base(*outObj), *archetype, len(verts), len(tris), *outObj)
}
