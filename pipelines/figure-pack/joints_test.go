package main

import (
	"encoding/json"
	"math"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// What Bloodlathe really found on a fat man in a hood, with his sleeves down to the elbow
const hooded = `foot_l 0.299 0.082 -0.016
foot_r -0.253 0.118 0.014
upperarm_l 0.468 1.142 0.004
lowerarm_l 0.577 1.160 0.025
hand_l 0.682 1.162 0.013
fingers_l 0.812 1.164 0.018
upperarm_r -0.302 1.126 -0.009
lowerarm_r -0.446 1.150 -0.009
hand_r -0.581 1.164 0.024
fingers_r -0.761 1.179 -0.001
neck_01 0.015 1.538 0.014
Head 0.015 1.606 -0.032
crown 0.039 1.675 -0.029
pelvis 0.015 0.334 0.055
spine_02 0.015 0.876 0.049
`

const hoodedEyes = "2 eyes; side 1, 25.1 mm at -0.0307 1.4231 0.1388; side 1, 25.1 mm at 0.0738 1.4231 0.1367\n"

// And on two it got right: a marine, and a brute in a closed helm with no eyes to go by
var good = map[string]float64{`foot_l 0.170 0.111 -0.033
foot_r -0.144 0.111 -0.020
upperarm_l 0.226 1.397 -0.016
lowerarm_l 0.415 1.388 -0.027
hand_l 0.588 1.379 -0.022
fingers_l 0.818 1.365 0
upperarm_r -0.195 1.398 -0.020
lowerarm_r -0.384 1.389 -0.026
hand_r -0.558 1.379 -0.017
fingers_r -0.787 1.373 0.002
neck_01 0.014 1.505 -0.023
Head 0.014 1.551 0.004
crown 0.008 1.787 0.017
pelvis 0.014 0.811 -0.001
spine_02 0.014 1.123 0.033
`: 1.66, `foot_l 0.286 0.121 0.015
foot_r -0.272 0.121 0.021
upperarm_l 0.232 1.721 0.001
lowerarm_l 0.477 1.731 -0.012
hand_l 0.736 1.731 -0.009
fingers_l 1.085 1.732 0.001
upperarm_r -0.217 1.722 -0.009
lowerarm_r -0.466 1.733 0
hand_r -0.725 1.734 0.002
fingers_r -1.074 1.734 -0.007
neck_01 0.008 1.770 -0.006
Head 0.008 1.853 -0.014
crown -0.007 2.202 0.023
pelvis 0.008 1.008 0.043
spine_02 0.008 1.351 0.064
`: 0}

func TestJointsInAHoodAreMoved(t *testing.T) {
	found, err := joints([]byte(hooded))
	fine(t, err)
	for _, high := range []float64{1.4231, 0} {
		at := with(found, misplaced(found, high))
		fine(t, upright(at))
		if head := at["Head"][1]; head > 1.3 || head < at["neck_01"][1]+0.02 {
			t.Errorf("with eyes at %v the head turns at %.2f", high, head)
		}
		for _, side := range []string{"_l", "_r"} {
			out := func(name string) float64 {
				return (at[name+side][0] - 0.015) / (found["fingers"+side][0] - 0.015)
			}
			if s, e := out("upperarm"), out("lowerarm"); s < 0.3 || s > 0.34 || e < s+0.15 || e > 0.56 || out("hand") < e+0.2 || out("hand") > 0.78 {
				t.Errorf("arm%s: shoulder at %.2f of its reach, elbow at %.2f, wrist at %.2f", side, s, e, out("hand"))
			}
		}
		for _, name := range []string{"upperarm", "hand"} {
			if l, r := at[name+"_l"], at[name+"_r"]; l[1] != r[1] || l[2] != r[2] {
				t.Errorf("one %s is higher or further forward than the other: %v and %v", name, l, r)
			}
		}
		if at["pelvis"] != found["pelvis"] || at["fingers_l"] != found["fingers_l"] {
			t.Error("joints that were right have moved")
		}
	}
	for raw, high := range good {
		found, err := joints([]byte(raw))
		fine(t, err)
		if moved := misplaced(found, high); len(moved) > 0 {
			t.Errorf("it moved joints that were right: %v", moved)
		}
	}
	// A head found at a height that could be right is still wrong when it's above the eyes
	head := with(found, []placed{{"Head", point{0, 1.4, 0}}})
	for eyes, stays := range map[float64]bool{0: true, 1.5: true, 1.35: false} {
		if got := with(head, misplaced(head, eyes))["Head"][1]; (got == 1.4) != stays || got > 1.4 {
			t.Errorf("with eyes at %v a head at 1.40 went to %.2f", eyes, got)
		}
	}
	// One sleeve that hides a shoulder: it goes as far out as the other one
	one := with(found, []placed{{"upperarm_r", point{-0.17, 1.13, 0}}})
	if at := with(one, misplaced(one, 0))["upperarm_l"][0]; math.Abs(at-0.2) > 1e-3 {
		t.Errorf("the hidden shoulder went to %.3f, not as far out as the other", at)
	}
	// Too little found to tell
	if moved := misplaced(map[string]point{}, 0); len(moved) > 0 {
		t.Errorf("out of nothing came %v", moved)
	}
}

func TestMisplacedJointsArePutRightOnce(t *testing.T) {
	l, o, calls := wholeStandIn(t)
	fine(t, os.WriteFile(filepath.Join(l.dir, "joints.txt"), []byte(hooded), 0o644))
	out := filepath.Join(l.repo(), "out/figure/guard")
	fine(t, os.MkdirAll(out, 0o755))
	fine(t, os.WriteFile(filepath.Join(out, "report.txt"), []byte(hoodedEyes), 0o644))
	at := filepath.Join(l.creature("guard"), "joints.json")
	has := func() string {
		raw, _ := os.ReadFile(at)
		return string(raw)
	}
	const rebuilt = "build guard stand\nbuild guard arms move wear fit\n"
	_, err := l.make(o)
	fine(t, err)
	if c := calls(); !strings.HasSuffix(c, rebuilt) || strings.Count(c, "build") != 2 {
		t.Fatalf("it ran %q", c)
	}
	var set []placed
	fine(t, json.Unmarshal([]byte(has()), &set))
	if len(set) != 8 {
		t.Fatalf("joints.json holds %s", has())
	}
	slim := func(s Shape, want string) {
		t.Helper()
		_, err := l.lighter(Order{Name: "guard", Shape: s})
		fine(t, err)
		if c := calls(); c != want {
			t.Fatalf("it ran %q, not %q", c, want)
		}
	}
	slim(Shape{}, "")
	// A body that gets another shape has its joints looked for again, and ours follow them
	fine(t, os.WriteFile(filepath.Join(l.repo(), "out/figure/guard/joints.txt"), []byte(strings.ReplaceAll(hooded, "hand_l 0.682 1.162", "hand_l 0.682 1.140")), 0o644))
	before := has()
	slim(Shape{Girth: 1.2}, "build guard light\n"+rebuilt)
	if has() == before {
		t.Fatal("its joints are still those of the old shape")
	}
	// Somebody's own are never touched, and an empty list keeps what was found
	for _, own := range []string{`[{"name":"Head","at":[0.01,1.3,0]}]`, `[]`} {
		fine(t, os.WriteFile(at, []byte(own), 0o644))
		slim(Shape{}, "")
		if has() != own {
			t.Fatalf("%s became %s", own, has())
		}
	}
	// Ours go again when the joints of a new body are found where they belong
	fine(t, os.Remove(at))
	slim(Shape{}, rebuilt)
	for raw := range good {
		fine(t, os.WriteFile(filepath.Join(out, "joints.txt"), []byte(raw), 0o644))
	}
	fine(t, os.Remove(filepath.Join(out, "report.txt")))
	slim(Shape{}, rebuilt)
	if has() != "" {
		t.Fatalf("joints.json still holds %s", has())
	}
	slim(Shape{}, "")
}

func TestJointsPutRightByHandMoveWithTheBody(t *testing.T) {
	l, o, _ := wholeStandIn(t)
	_, err := l.make(o)
	fine(t, err)
	at := filepath.Join(l.creature("guard"), "joints.json")
	set := func() point {
		t.Helper()
		var s []placed
		raw, err := os.ReadFile(at)
		fine(t, err)
		fine(t, json.Unmarshal(raw, &s))
		if len(s) != 2 || s[1].Name != "Head" || s[1].At != (point{0, 1.6, 0}) {
			t.Fatalf("joints.json holds %s", raw)
		}
		return s[0].At
	}
	apart := func(a, b point) float64 { return math.Hypot(math.Hypot(a[0]-b[0], a[1]-b[1]), a[2]-b[2]) }
	shape := func(girth float64) {
		t.Helper()
		_, err := l.lighter(Order{Name: "guard", Shape: Shape{Girth: girth}})
		fine(t, err)
	}
	hand := point{0.2, 1.4, 0.01}
	fine(t, os.WriteFile(at, []byte(`[{"name":"upperarm_l","at":[0.2,1.4,0.01]},{"name":"Head","at":[0,1.6,0]}]`), 0o644))
	shape(1.5)
	wide := set()
	if wide[0] < 0.22 {
		t.Fatalf("the shoulder stayed at %v on a body half as wide again", wide)
	}
	shape(0.8)
	shape(1)
	if back := set(); apart(back, hand) > 2e-4 {
		t.Fatalf("back as drawn the shoulder is at %v", back)
	}
	// Measured on the wide body: it has to come out where it would be on the one as drawn
	shape(1.5)
	fine(t, os.Remove(filepath.Join(l.creature("guard"), "joints-drawn.json")))
	shape(1)
	if back := set(); apart(back, hand) > 2e-3 {
		t.Fatalf("from the wide body the shoulder came back to %v", back)
	}
	// Broken off while it was being built, it's moved once and not twice
	end := filepath.Join(l.dir, "end")
	fine(t, os.WriteFile(end, []byte("1"), 0o644))
	_, err = l.lighter(Order{Name: "guard", Shape: Shape{Girth: 1.5}})
	wants(t, err, "couldn't be found again")
	fine(t, os.Remove(end))
	shape(0)
	if now := set(); apart(now, wide) > 2e-3 {
		t.Fatalf("after it was broken off the shoulder is at %v, not %v", now, wide)
	}
}
