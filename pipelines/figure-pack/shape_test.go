package main

import (
	"bytes"
	"encoding/binary"
	"hash/crc32"
	"image"
	"image/color"
	"math"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

const mannequinJoints = `pelvis 0 0.95 0
spine_02 0 1.15 0
neck_01 0 1.5 0
Head 0 1.6 0
upperarm_l 0.18 1.42 0
upperarm_r -0.18 1.42 0
lowerarm_l 0.45 1.42 0
lowerarm_r -0.45 1.42 0
hand_l 0.7 1.42 0
hand_r -0.7 1.42 0
foot_l 0.1 0.1 0
foot_r -0.1 0.1 0
it has 12 joints
`

// The points that say what shape a body is, each a name and a place
var marks = []struct {
	name string
	at   point
}{
	{"belly front", point{0, 1.15, 0.13}}, {"belly back", point{0, 1.15, -0.11}}, {"belly left", point{0.16, 1.15, 0}}, {"belly right", point{-0.16, 1.15, 0}},
	{"chest left", point{0.15, 1.34, 0}}, {"thigh", point{0.17, 0.75, 0}}, {"crown", point{0.02, 1.78, 0.05}}, {"chin", point{0, 1.6, 0.1}},
	{"palm left", point{0.75, 1.42, 0.02}}, {"palm right", point{-0.75, 1.42, 0.02}}, {"wrist", point{0.7, 1.44, 0}},
	{"upper arm top", point{0.4, 1.47, 0}}, {"upper arm below", point{0.4, 1.37, 0}}, {"sole", point{0.1, 0, 0.05}}, {"toe", point{0.1, 0.03, 0.18}},
}

func mannequin(t *testing.T) []byte {
	t.Helper()
	var places, faces []float32
	for _, m := range marks {
		for _, v := range m.at {
			places = append(places, float32(v))
		}
		faces = append(faces, 0, 0, 1)
	}
	w := &Writer{}
	corners := Accessor{ComponentType: kindFloat32, Type: "VEC3", Count: len(marks)}
	at := map[string]any{"POSITION": w.values(corners, bytesOf(places...), forCorners), "NORMAL": w.values(corners, bytesOf(faces...), forCorners)}
	raw, err := w.finish(map[string]any{"asset": map[string]any{"version": "2.0"}, "meshes": []any{map[string]any{"primitives": []any{map[string]any{"attributes": at}}}}})
	fine(t, err)
	return raw
}

// Where the named points of a body are
func measured(t *testing.T, file string) map[string]point {
	t.Helper()
	m, err := modelAt(file)
	fine(t, err)
	v := values(t, m, 0)
	out := map[string]point{}
	for i, mark := range marks {
		out[mark.name] = point{v[i*3], v[i*3+1], v[i*3+2]}
	}
	return out
}

func TestABodyGetsWiderAndNothingElseDoes(t *testing.T) {
	l, o, calls := wholeStandIn(t)
	_, err := l.make(o)
	fine(t, err)
	calls()
	body := filepath.Join(l.repo(), "out/figure/guard/body.glb")
	was := measured(t, body)
	shape := func(girth, belly float64, steps string) map[string]point {
		t.Helper()
		_, err := l.lighter(Order{Name: "guard", Shape: Shape{girth, belly}})
		fine(t, err)
		if c := calls(); c != steps {
			t.Fatalf("girth %v, belly %v ran %q", girth, belly, c)
		}
		return measured(t, body)
	}
	const all = "build guard light\nbuild guard stand\nbuild guard arms move wear fit\n"
	fat := shape(1.4, 1.8, all)
	if got := fat["belly left"][0] / was["belly left"][0]; got < 1.3 || got > 1.45 {
		t.Errorf("the belly is %.2f times as wide", got)
	}
	front, back := fat["belly front"][2]/was["belly front"][2], fat["belly back"][2]/was["belly back"][2]
	if front < 1.7 || back < 1.25 || back > 1.45 {
		t.Errorf("it sticks out %.2f times as far in front and %.2f behind", front, back)
	}
	if got := fat["chest left"][0] / was["chest left"][0]; got < 1.1 || got > 1.3 {
		t.Errorf("the chest is %.2f times as wide", got)
	}
	if math.Abs(fat["belly left"][0]+fat["belly right"][0]) > 1e-5 {
		t.Error("one side grew more than the other")
	}
	for _, still := range []string{"crown", "chin", "sole", "toe"} {
		if a, b := fat[still], was[still]; !same(a[:], b[:], 1e-5) {
			t.Errorf("the %s moved from %v to %v", still, was[still], fat[still])
		}
	}
	long := func(b map[string]point) float64 { return b["palm left"][0] - b["wrist"][0] }
	if math.Abs(long(fat)-long(was)) > 1e-5 || math.Abs(fat["palm left"][1]-was["palm left"][1]) > 1e-5 {
		t.Errorf("the hand changed from %v to %v", was["palm left"], fat["palm left"])
	}
	if got := fat["palm left"][0] - was["palm left"][0]; got < 0.02 || got > 0.06 {
		t.Errorf("the arm was carried %.3f m outwards", got)
	}
	thick := func(b map[string]point) float64 { return b["upper arm top"][1] - b["upper arm below"][1] }
	if got := thick(fat) / thick(was); got < 1.03 || got > 1.25 {
		t.Errorf("the arm is %.2f times as thick", got)
	}

	shape(1.4, 1.8, "")
	// What isn't asked for stays, and every shape is worked out from the drawn body, not the last one
	flat := shape(0, 1, all)
	if flat["belly left"] != fat["belly left"] || flat["belly front"][2] >= fat["belly front"][2] {
		t.Errorf("only the belly should be back: %v", flat["belly front"])
	}
	thin := shape(0.75, 1, all)
	if got := thin["belly left"][0] / was["belly left"][0]; got > 0.8 || got < 0.7 {
		t.Errorf("the thin one is %.2f times as wide", got)
	}
	for name, p := range shape(1, 1, all) {
		if p != was[name] {
			t.Errorf("as drawn again, but the %s is at %v, not %v", name, p, was[name])
		}
	}
}

func TestAShapeThatWasBrokenOffIsFinished(t *testing.T) {
	l, o, calls := wholeStandIn(t)
	_, err := l.make(o)
	fine(t, err)
	end := filepath.Join(l.dir, "end")
	fine(t, os.WriteFile(end, []byte("1"), 0o644))
	_, err = l.lighter(Order{Name: "guard", Shape: Shape{Girth: 1.3}})
	wants(t, err, "couldn't be found again")
	fine(t, os.Remove(end))
	calls()
	// Without a word about the shape, it still has to be built from the new body
	_, err = l.lighter(Order{Name: "guard"})
	fine(t, err)
	if c := calls(); !strings.Contains(c, "light\nbuild guard stand") {
		t.Fatalf("it ran %q", c)
	}
	_, err = l.lighter(Order{Name: "guard"})
	fine(t, err)
	if c := calls(); c != "" {
		t.Fatalf("and then once more: %q", c)
	}
	// A new make carves a new body, and the next shape starts from that one
	_, err = l.make(o)
	fine(t, err)
	_, err = l.lighter(Order{Name: "guard", Shape: Shape{Belly: 1.5}})
	fine(t, err)
	if got := measured(t, filepath.Join(l.repo(), "out/figure/guard/body.glb")); math.Abs(got["belly left"][0]-0.16) > 1e-5 {
		t.Fatalf("the old girth came along: %v", got["belly left"])
	}
}

func TestShapesThatCantBe(t *testing.T) {
	for words, s := range map[string]Shape{"-girth": {Girth: 3}, "-belly": {Belly: -1}, "-girth is": {Girth: math.NaN()}} {
		wants(t, s.check(), words)
	}
	_, err := joints([]byte("pelvis 0 1 0\nspine_02 a b c\n"))
	wants(t, err, "spine_02 wasn't found")
	l, o, _ := wholeStandIn(t)
	o.Body, o.Shape = "beast", Shape{Girth: 1.2}
	_, err = l.make(o)
	wants(t, err, "are for a person")
}

// figure is a body on a blue ground: a trunk, and arms straight out that are no part of its waist
func figure(wide int) image.Image {
	img := image.NewNRGBA(image.Rect(0, 0, 400, 400))
	for y := range 400 {
		for x := range 400 {
			c := color.NRGBA{40, 60, 200, 255}
			away := max(x-200, 200-x)
			if (y >= 50 && y < 350 && away < wide/2) || (y >= 95 && y < 115 && away < 150) {
				c = color.NRGBA{200, 170, 120, 255}
			}
			img.Set(x, y, c)
		}
	}
	return img
}

func TestAThinnerDrawingIsNoticed(t *testing.T) {
	for _, wide := range []int{60, 120} {
		got, ok := waist(figure(wide), image.Rect(0, 0, 400, 400))
		if want := float64(wide) / 300; !ok || math.Abs(got-want) > 0.02 {
			t.Errorf("a waist of %.2f was measured as %.2f, %v", want, got, ok)
		}
	}
	// Sleeves that hang into the ribs, and a light buckle where the trunk meets them
	busy := figure(120).(*image.NRGBA)
	for y := 150; y < 200; y++ {
		for x := 100; x < 300; x++ {
			busy.Set(x, y, color.NRGBA{200, 170, 120, 255})
		}
		for x := 180; x < 183 && y < 165; x++ {
			busy.Set(x, y, color.NRGBA{40, 60, 200, 255})
		}
	}
	for x := 150; x < 153; x++ {
		busy.Set(x, 210, color.NRGBA{40, 60, 200, 255})
	}
	if got, ok := waist(busy, busy.Bounds()); !ok || math.Abs(got-0.4) > 0.02 {
		t.Errorf("under wide sleeves a waist of 0.40 was measured as %.2f, %v", got, ok)
	}
	if _, ok := waist(image.NewNRGBA(image.Rect(0, 0, 400, 400)), image.Rect(0, 0, 400, 400)); ok {
		t.Error("it found a waist on an empty picture")
	}

	l, _ := standIn(t, "")
	source := filepath.Join(l.creature("guard"), "source")
	fine(t, os.MkdirAll(source, 0o755))
	// The sheet has eight views, and only the first one is looked at
	sheet := func(wide int) []byte {
		front := figure(wide)
		return painted(1600, 800, func(x, y int) color.NRGBA { return color.NRGBAModel.Convert(front.At(x%400, y%400)).(color.NRGBA) })
	}
	given := filepath.Join(l.dir, "given.png")
	front := figure(120)
	fine(t, os.WriteFile(given, painted(400, 400, func(x, y int) color.NRGBA { return front.At(x, y).(color.NRGBA) }), 0o644))
	o := Order{Name: "guard", Picture: given, Body: "person"}
	for wide, want := range map[int]string{90: "slim with -girth 1.3", 116: ""} {
		fine(t, os.WriteFile(filepath.Join(source, "body.png"), sheet(wide), 0o644))
		if got := l.slimmer(o); !strings.Contains(got, want) || (want == "") != (got == "") {
			t.Errorf("drawn %d wide, it said %q", wide, got)
		}
	}
	o.Picture = "nowhere.png"
	if got := l.slimmer(o); got != "" {
		t.Errorf("without a picture it said %q", got)
	}
}

func TestAHugePictureIsRefused(t *testing.T) {
	// The size a PNG says it has comes first, and the dots that would fill the memory after
	raw := painted(8, 8, func(x, y int) color.NRGBA { return color.NRGBA{1, 2, 3, 255} })
	copy(raw[16:], []byte{0, 1, 0, 0, 0, 1, 0, 0})
	binary.BigEndian.PutUint32(raw[29:], crc32.ChecksumIEEE(raw[12:29]))
	_, err := decode(bytes.NewReader(raw))
	wants(t, err, "65536 by 65536 is too large")
}
