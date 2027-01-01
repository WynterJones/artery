package main

import (
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"os"
	"path/filepath"
)

// Shape is how much wider and how much rounder a body is than it was drawn. 1 is as drawn.
type Shape struct {
	Girth float64 `json:"girth"`
	Belly float64 `json:"belly"`
}

var asDrawn = Shape{1, 1}

func (s Shape) check() error {
	if s.Girth != 0 && !(s.Girth >= 0.7 && s.Girth <= 1.6) {
		return errors.New("-girth is between 0.7 and 1.6. 1 is as it was drawn")
	}
	if s.Belly != 0 && !(s.Belly >= 0.6 && s.Belly <= 2) {
		return errors.New("-belly is between 0.6 and 2. 1 is as it was drawn")
	}
	return nil
}

// over fills in what wasn't asked for with what the body has already.
func (s Shape) over(had Shape) Shape {
	if s.Girth == 0 {
		s.Girth = had.Girth
	}
	if s.Belly == 0 {
		s.Belly = had.Belly
	}
	return s
}

// rise goes from 0 at a to 1 at b without a corner at either end.
func rise(a, b, x float64) float64 {
	t := min(max((x-a)/(b-a), 0), 1)
	return t * t * (3 - 2*t)
}

// reshaper gives the function that moves a point of a body standing with its arms out.
// The middle grows most, the chest and the thighs follow, the head, hands and feet stay.
// Arms are carried outwards and thickened round their own bones, so they don't get longer.
func reshaper(j map[string]point, s Shape) func(point) point {
	mid := j["spine_02"]
	ankle := (j["foot_l"][1] + j["foot_r"][1]) / 2
	crotch, neck := j["pelvis"][1], j["neck_01"][1]
	arm := (j["upperarm_l"][1] + j["upperarm_r"][1]) / 2
	trunk := arm - crotch
	navel := crotch + 0.5*trunk
	wide := func(y float64) float64 {
		up := rise(ankle+0.2*(crotch-ankle), navel, y)
		return up * (1 - 0.55*rise(navel, arm, y)) * (1 - rise(arm, neck+0.25*(neck-arm), y))
	}
	round := func(y float64) float64 {
		t := (y - navel + 0.08*trunk) / (0.58 * trunk)
		return math.Pow(max(1-t*t, 0), 1.4)
	}
	return func(p point) point {
		side := "_r"
		if p[0] > mid[0] {
			side = "_l"
		}
		shoulder, elbow, hand := j["upperarm"+side], j["lowerarm"+side], j["hand"+side]
		out := math.Abs(shoulder[0] - mid[0])
		away := math.Abs(p[0] - mid[0])
		// how much of an arm this is: past the shoulder, and about as high as one
		limb := rise(out, out+0.35*trunk, away) * rise(arm-0.5*trunk, arm-0.25*trunk, p[1])

		w := wide(p[1])
		depth := p[2] - mid[2]
		x := (s.Girth - 1) * w * (p[0] - mid[0])
		z := (s.Girth - 1) * w * depth
		z += (s.Belly - 1) * 0.2 * trunk * round(p[1]) * rise(0, 0.25*trunk, depth)
		if limb > 0 {
			bone, next := shoulder, elbow
			if away > math.Abs(elbow[0]-mid[0]) {
				bone, next = elbow, hand
			}
			t := min(max((p[0]-bone[0])/(next[0]-bone[0]), 0), 1)
			thick := 0.5 * (s.Girth - 1) * (1 - rise(0.3*out, math.Abs(hand[0]-shoulder[0]), away-out))
			carried := math.Copysign((s.Girth-1)*wide(arm)*out, p[0]-mid[0])
			x += (carried - x) * limb
			z += (thick*(p[2]-bone[2]-t*(next[2]-bone[2])) - z) * limb
			p[1] += limb * thick * (p[1] - bone[1] - t*(next[1]-bone[1]))
		}
		return point{p[0] + x, p[1], p[2] + z}
	}
}

// turned gives the direction a surface faces after its points were moved.
func turned(move func(point) point, p, n point) point {
	const step = 1e-3
	var by [3]point // by[i] is where a small step along i leads
	for i := range by {
		a, b := p, p
		a[i] -= step
		b[i] += step
		a, b = move(a), move(b)
		by[i] = point{b[0] - a[0], b[1] - a[1], b[2] - a[2]}
	}
	cross := func(a, b point) point {
		return point{a[1]*b[2] - a[2]*b[1], a[2]*b[0] - a[0]*b[2], a[0]*b[1] - a[1]*b[0]}
	}
	yz, zx, xy := cross(by[1], by[2]), cross(by[2], by[0]), cross(by[0], by[1])
	var out point
	for i := range out {
		out[i] = n[0]*yz[i] + n[1]*zx[i] + n[2]*xy[i]
	}
	long := math.Sqrt(out[0]*out[0] + out[1]*out[1] + out[2]*out[2])
	if !(long > 0) {
		return n
	}
	return point{out[0] / long, out[1] / long, out[2] / long}
}

type marked struct {
	Extras struct {
		Artery *Shape `json:"artery_shape"`
	} `json:"extras"`
}

// shaped says what this tool did to a body before, or nothing when it's as it was drawn.
func (m *Model) shaped() *Shape {
	var mark marked
	if json.Unmarshal(m.rest["asset"], &mark) != nil {
		return nil
	}
	return mark.Extras.Artery
}

// reshape moves every point of a body that has no bones yet, and writes down what it did.
func (m *Model) reshape(j map[string]point, s Shape) ([]byte, error) {
	var meshes []struct {
		Primitives []struct {
			Attributes map[string]int `json:"attributes"`
		} `json:"primitives"`
	}
	if err := json.Unmarshal(m.rest["meshes"], &meshes); err != nil {
		return nil, err
	}
	move := reshaper(j, s)
	done := map[int]bool{}
	for _, mesh := range meshes {
		for _, part := range mesh.Primitives {
			at, ok := part.Attributes["POSITION"]
			if !ok || done[at] {
				continue
			}
			done[at] = true
			places, err := m.triples(at)
			if err != nil {
				return nil, err
			}
			var faces []byte
			if n, ok := part.Attributes["NORMAL"]; ok {
				if faces, err = m.triples(n); err != nil {
					return nil, err
				}
				if len(faces) != len(places) {
					return nil, errors.New("its surface has more points than directions")
				}
			}
			low, high := point{1e9, 1e9, 1e9}, point{-1e9, -1e9, -1e9}
			for i := 0; i < len(places); i += 12 {
				p := triple(places[i:])
				q := move(p)
				if faces != nil {
					store(faces[i:], turned(move, p, triple(faces[i:])))
				}
				store(places[i:], q)
				q = triple(places[i:])
				for k := range q {
					low[k], high[k] = min(low[k], q[k]), max(high[k], q[k])
				}
			}
			m.accessors[at].Min, m.accessors[at].Max = low[:], high[:]
		}
	}
	var asset map[string]any
	if err := json.Unmarshal(m.rest["asset"], &asset); err != nil {
		return nil, err
	}
	asset["extras"] = map[string]any{"artery_shape": s}
	rest := map[string]any{}
	for key, value := range m.rest {
		rest[key] = value
	}
	rest["asset"] = asset
	return (&Writer{accessors: m.accessors, views: m.views, bin: m.bin}).finish(rest)
}

// triples gives the bytes of a list of points where they lie in the file, to be changed there.
func (m *Model) triples(i int) ([]byte, error) {
	if i < 0 || i >= len(m.accessors) {
		return nil, fmt.Errorf("it points at values %d, which aren't there", i)
	}
	a := m.accessors[i]
	if a.BufferView == nil || a.ComponentType != kindFloat32 || a.Type != "VEC3" || len(a.Sparse) > 0 {
		return nil, errors.New("its points are stored in a way this tool can't change")
	}
	from, err := m.view(*a.BufferView)
	if err != nil {
		return nil, err
	}
	stride := m.views[*a.BufferView].ByteStride
	if stride != 0 && stride != 12 || a.Count < 1 || a.ByteOffset < 0 || a.ByteOffset > len(from) || a.Count > (len(from)-a.ByteOffset)/12 {
		return nil, errors.New("its points are stored in a way this tool can't change")
	}
	return from[a.ByteOffset : a.ByteOffset+a.Count*12], nil
}

func triple(b []byte) (p point) {
	for k := range p {
		p[k] = float64(math.Float32frombits(binary.LittleEndian.Uint32(b[k*4:])))
	}
	return p
}

func store(b []byte, p point) {
	for k := range p {
		binary.LittleEndian.PutUint32(b[k*4:], math.Float32bits(float32(p[k])))
	}
}

// reshape gives a character another shape and says whether it has to be built again.
// The body as it was drawn is kept beside it, so every shape starts from that one.
func (l Lathe) reshape(o Order, dir string) (bool, error) {
	started := l.unfinished(o.Name) == reshaping
	if o.Shape == (Shape{}) && !started {
		return false, nil
	}
	if filepath.Base(filepath.Dir(dir)) != "figure" {
		return false, fmt.Errorf("%s isn't a person. Leave -girth and -belly out", o.Name)
	}
	if _, err := os.Stat(filepath.Join(dir, "body-drawn.glb")); err == nil {
		return false, fmt.Errorf("%s was drawn from nearer in Bloodlathe and can't be given another shape", o.Name)
	}
	body, kept := filepath.Join(dir, "body.glb"), filepath.Join(dir, "as-drawn.glb")
	found, keptFound := filepath.Join(dir, "joints.txt"), filepath.Join(dir, "as-drawn-joints.txt")
	m, err := modelAt(body)
	if err != nil {
		return false, err
	}
	had := asDrawn
	if before := m.shaped(); before != nil {
		had = *before
	} else if !started {
		// A body with no mark was carved after the last shape, if there was one. After a shape
		// that was broken off it's the kept one put back, and its joints may be half measured
		if err := copyFile(body, kept); err != nil {
			return false, err
		}
		if err := copyFile(found, keptFound); err != nil {
			return false, err
		}
	}
	want := o.Shape.over(had)
	if want == had && !started {
		return false, nil
	}
	if err := l.starts(o.Name, reshaping); err != nil {
		return false, err
	}
	if m, err = modelAt(kept); err != nil {
		return false, err
	}
	lines, err := os.ReadFile(keptFound)
	if err != nil {
		return false, err
	}
	places, err := joints(lines)
	if err != nil {
		return false, err
	}
	set, err := l.carried(o.Name, places, had, want)
	if err != nil {
		return false, err
	}
	if set == nil {
		set = misplaced(places, eyes(dir))
	}
	places = with(places, set)
	if want == asDrawn {
		return true, copyFile(kept, body)
	}
	if err := upright(places); err != nil {
		return false, err
	}
	raw, err := m.reshape(places, want)
	if err != nil {
		return false, fmt.Errorf("%s: %w", kept, err)
	}
	return true, writeWhole(body, raw)
}

func modelAt(file string) (*Model, error) {
	raw, err := os.ReadFile(file)
	if err != nil {
		return nil, err
	}
	m, err := readModel(raw)
	if err != nil {
		return nil, fmt.Errorf("%s: %w", file, err)
	}
	return m, nil
}

func copyFile(from, to string) error {
	raw, err := os.ReadFile(from)
	if err != nil {
		return err
	}
	return writeWhole(to, raw)
}

// writeWhole never leaves half a file behind.
func writeWhole(file string, raw []byte) error {
	if err := os.WriteFile(file+".new", raw, 0o644); err != nil {
		return err
	}
	return os.Rename(file+".new", file)
}
