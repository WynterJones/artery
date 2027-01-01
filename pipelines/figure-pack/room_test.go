package main

import (
	"bytes"
	"encoding/json"
	"maps"
	"math"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// A body with its bones, arms straight out: a trunk as thick as asked, two arms in sleeves and two
// legs. On a wide one the flanks hang on the arms and the belly on the legs, as Bloodlathe leaves
// them. In Hang the arms hang straight down, in Bow they do too while the back bends and turns, in
// Still nothing moves.
func stout(t *testing.T, girth, sleeve float64) []byte { return stoutOn(t, girth, sleeve, nil) }

// stoutOn is the same body in the same moves, on bones that lie turned in themselves.
func stoutOn(t *testing.T, girth, sleeve float64, turned map[string]quat) []byte {
	t.Helper()
	still := quat{0, 0, 0, 1}
	lies := func(name string) quat {
		if q, ok := turned[name]; ok {
			return q
		}
		return still
	}
	bones := []struct {
		name  string
		above int
		at    point
	}{{"root", -1, point{}}, {"pelvis", 0, point{0, 0.9, 0}}, {"spine_01", 1, point{0, 1, 0}}, {"spine_02", 2, point{0, 1.1, 0}}, {"spine_03", 3, point{0, 1.25, 0}},
		{"upperarm_l", 4, point{0.2, 1.4, 0}}, {"lowerarm_l", 5, point{0.45, 1.4, 0}}, {"hand_l", 6, point{0.68, 1.4, 0}},
		{"upperarm_r", 4, point{-0.2, 1.4, 0}}, {"lowerarm_r", 8, point{-0.45, 1.4, 0}}, {"hand_r", 9, point{-0.68, 1.4, 0}},
		{"thigh_l", 1, point{0.1, 0.85, 0}}, {"thigh_r", 1, point{-0.1, 0.85, 0}}}
	slot := map[string]byte{}
	nodes := []any{}
	for i, b := range bones {
		slot[b.name] = byte(i)
		at, below, above := b.at, []int{}, still
		if b.above >= 0 {
			above = lies(bones[b.above].name)
			at = above.back().turn(at.minus(bones[b.above].at))
		}
		for k, c := range bones {
			if c.above == i {
				below = append(below, k)
			}
		}
		n := map[string]any{"name": b.name, "translation": at, "rotation": above.back().then(lies(b.name))}
		if len(below) > 0 {
			n["children"] = below
		}
		nodes = append(nodes, n)
	}
	var places []float32
	var on, weights []byte
	add := func(p point, first string, share float64, second string) {
		for _, v := range p {
			places = append(places, float32(v))
		}
		w := byte(math.Round(share * 255))
		on, weights = append(on, slot[first], slot[second], 0, 0), append(weights, w, 255-w, 0, 0)
	}
	const turns = 24
	for k := range turns {
		s, c := math.Sincos(2 * math.Pi * float64(k) / turns)
		for y := 0.7; y < 1.46; y += 0.03 {
			p, share, bone := point{girth * c, y, girth * s}, 0.0, "upperarm_l"
			if p[0] < 0 {
				bone = "upperarm_r"
			}
			if math.Abs(p[0]) > 0.25 && y > 0.9 {
				share = 0.6
			} else if math.Abs(p[0]) > 0.05 && girth > 0.25 && y > 1 && y < 1.2 {
				bone, share = strings.Replace(bone, "upperarm", "thigh", 1), 0.4
			}
			add(p, bone, share, "spine_02")
		}
		for _, side := range []struct {
			way  float64
			name string
		}{{1, "_l"}, {-1, "_r"}} {
			for x := 0.2; x < 0.78; x += 0.02 {
				r, upper := 0.05, rise(0.4, 0.5, x)
				if x < 0.55 {
					r = sleeve
				}
				if x < 0.6 {
					add(point{side.way * x, 1.4 + r*s, r * c}, "lowerarm"+side.name, upper, "upperarm"+side.name)
				} else {
					add(point{side.way * x, 1.4 + r*s, r * c}, "hand"+side.name, rise(0.64, 0.72, x), "lowerarm"+side.name)
				}
			}
			for y := 0.0; y < 0.7; y += 0.05 {
				add(point{side.way*0.1 + 0.07*c, y, 0.07 * s}, "thigh"+side.name, 1, "pelvis")
			}
		}
	}
	add(point{0, 1.7, 0}, "spine_03", 1, "pelvis")
	w := &Writer{}
	n := len(places) / 3
	skin := map[string]any{"attributes": map[string]any{
		"POSITION":  w.values(Accessor{ComponentType: kindFloat32, Type: "VEC3", Count: n}, bytesOf(places...), forCorners),
		"JOINTS_0":  w.values(Accessor{ComponentType: kindUint8, Type: "VEC4", Count: n}, on, forCorners),
		"WEIGHTS_0": w.values(Accessor{ComponentType: kindUint8, Type: "VEC4", Count: n, Normalized: true}, weights, forCorners)}}
	times := w.values(Accessor{ComponentType: kindFloat32, Type: "SCALAR", Count: 2}, bytesOf[float32](0, 1), 0)
	// Every bone is told how it turns in the room, seen from the bone it hangs on
	move := func(name string, turns map[string]quat) any {
		samplers, channels := []any{}, []any{}
		for _, b := range bones {
			q, ok := turns[b.name]
			if !ok {
				continue
			}
			q = lies(bones[b.above].name).back().then(q).then(lies(b.name))
			keys := []float32{float32(q[0]), float32(q[1]), float32(q[2]), float32(q[3])}
			out := w.values(Accessor{ComponentType: kindFloat32, Type: "VEC4", Count: 2}, bytesOf(append(keys, keys...)...), 0)
			channels = append(channels, map[string]any{"sampler": len(samplers), "target": map[string]any{"node": slot[b.name], "path": "rotation"}})
			samplers = append(samplers, map[string]any{"input": times, "output": out})
		}
		return map[string]any{"name": name, "samplers": samplers, "channels": channels}
	}
	arms := func(deg float64, more map[string]quat) map[string]quat {
		out := map[string]quat{"upperarm_l": about(point{0, 0, 1}, -deg*math.Pi/180), "upperarm_r": about(point{0, 0, 1}, deg*math.Pi/180)}
		maps.Copy(out, more)
		return out
	}
	bow := map[string]quat{"spine_02": about(point{1, 0, 0}, 0.4), "spine_03": about(point{0, 1, 0}, 0.6)}
	moves := []any{move("Hang", arms(88, nil)), move("Still", arms(0, nil)), move("Bow", arms(70, bow))}
	joints := make([]int, len(bones))
	for i := range joints {
		joints[i] = i
	}
	nodes = append(nodes, map[string]any{"name": "body", "mesh": 0, "skin": 0})
	raw, err := w.finish(map[string]any{"asset": map[string]any{"version": "2.0"}, "scene": 0, "scenes": []any{map[string]any{"nodes": []int{0, len(bones)}}},
		"nodes": nodes, "skins": []any{map[string]any{"joints": joints}}, "meshes": []any{map[string]any{"primitives": []any{skin}}}, "animations": moves})
	fine(t, err)
	return raw
}

func read(t *testing.T, raw []byte) (*Model, *Torso) {
	t.Helper()
	m, err := readModel(raw)
	fine(t, err)
	body, err := m.torso()
	fine(t, err)
	return m, body
}

// How deep the hands are in the trunk, by move
func sunk(t *testing.T, m *Model, body *Torso) map[string]float64 {
	t.Helper()
	trunk, out := body.solid(), map[string]float64{}
	for _, a := range m.animations {
		act, err := m.act(a)
		fine(t, err)
		g := body.glance(&act, 0.5)
		out[a.Name] = body.deep(&g, trunk, Holding{})
	}
	return out
}

func TestAWideBodyGetsRoomForItsArms(t *testing.T) {
	raw := stout(t, 0.4, 0.05)
	m, body := read(t, raw)
	if !body.tight() {
		n, all := body.loose()
		t.Fatalf("%d of its %d points hang on the arms, and that's no reason to help", n, all)
	}
	before := sunk(t, m, body)
	if before["Hang"] < 0.1 {
		t.Fatalf("hanging hands are only %.3f m in a belly that wide", before["Hang"])
	}
	long := len(raw)
	did, err := m.makeRoom()
	fine(t, err)
	if _, still := did.Held["Still"]; still || len(did.Held) != 2 {
		t.Errorf("it held the arms differently in %v", did.Held)
	}
	// What it changed has to be in the file itself, and nothing may have moved in there
	m, body = read(t, raw)
	if len(raw) != long || body.tight() {
		t.Error("the trunk still hangs on the arms")
	}
	after := sunk(t, m, body)
	if before["Bow"] < 0.1 || max(after["Hang"], after["Bow"]) > 0.03 || after["Still"] != before["Still"] {
		t.Errorf("the hands were %v deep and are %v now", before, after)
	}
	skin := body.parts[0]
	only := func(name string) []bool {
		out := make([]bool, len(body.bones.rest))
		out[body.bones.index[name]] = true
		return out
	}
	arm, leg, low, high := body.arm(), body.under("thigh"), only("pelvis"), only("spine_01")
	for i := 0; i < len(skin.on); i += 4 {
		sum, held := 0.0, skin.held(i/4, arm)
		for c := range 4 {
			sum += skin.weights[i+c]
		}
		p := point(skin.places[i/4*3 : i/4*3+3])
		if of := skin.held(i/4, leg); p[1] > 1 && of > 0.01 || p[1] < 0.6 && of < 0.99 {
			t.Fatalf("a leg holds %.2f of the point at %v", of, p)
		}
		// What the arms let go of goes to the nearest bone of the back: just above the hips, to the hips
		if hips, back := skin.held(i/4, low), skin.held(i/4, high); math.Abs(p[0]) > 0.26 && p[1] > 0.9 && p[1] < 0.92 && hips-back < 0.4 {
			t.Fatalf("the hips hold %.2f of the point at %v, the back %.2f", hips, p, back)
		}
		if math.Abs(sum-1) > 1e-6 {
			t.Fatalf("the shares of the point at %v add up to %v", p, sum)
		}
		if math.Abs(p[0]) > 0.5 && held < 0.99 {
			t.Fatalf("the arm let go of its own skin at %v", p)
		}
	}
	again, err := m.makeRoom()
	fine(t, err)
	if h := again.Held["Hang"]; again.Loosened > 0 || max(h.Out, h.Around, h.Forward) > 10 {
		t.Errorf("done twice, it did it all over again: %v", again)
	}
}

// How the bones lie in themselves is up to who made them. The arms have to end up in the same place.
func TestTurnedBonesMakeNoDifference(t *testing.T) {
	ends := func(turned map[string]quat) map[string][]point {
		raw, out := stoutOn(t, 0.4, 0.05, turned), map[string][]point{}
		m, _ := read(t, raw)
		_, err := m.makeRoom()
		fine(t, err)
		m, body := read(t, raw)
		for _, a := range m.animations {
			act, err := m.act(a)
			fine(t, err)
			for _, name := range []string{"lowerarm_l", "hand_l", "lowerarm_r", "hand_r"} {
				out[a.Name] = append(out[a.Name], body.bones.joint(body.bones.index[name], &act, 0.5).at)
			}
			// And so does a place on the belly, seen from the back as it stands
			for _, bone := range body.glance(&act, 0.5).spine {
				out[a.Name] = append(out[a.Name], bone.in(point{0.2, 1.1, 0.3}))
			}
		}
		return out
	}
	straight := ends(nil)
	across := about(point{0.6, 0, 0.8}, 1.1)
	for name, turned := range ends(map[string]quat{"pelvis": about(point{1, 0, 0}, 0.5), "spine_02": across, "spine_03": about(point{0, 0.6, 0.8}, -1.4), "upperarm_l": about(point{0, 1, 0}, 2)}) {
		for i, p := range turned {
			if off := p.minus(straight[name][i]).long(); off > 1e-3 {
				t.Errorf("%s: place %d is %.3f m from where it was with straight bones", name, i, off)
			}
		}
	}
}

func TestWhichWayArmsAreHeld(t *testing.T) {
	down, ahead := point{0, -1, 0}, point{0, 0, 1}
	for _, c := range []struct {
		what  string
		how   Holding
		side  int
		front point
		arm   point
		to    point
	}{
		{"the left arm out", Holding{Out: 30}, 0, ahead, down, point{0.5, 0, 0}},
		{"the right arm out", Holding{Out: 30}, 1, ahead, down, point{-0.5, 0, 0}},
		{"the left arm out, facing its left", Holding{Out: 30}, 0, point{1, 0, 0}, down, point{0, 0, -0.5}},
		{"an arm forward", Holding{Forward: 30}, 1, ahead, down, point{0, 0, 0.5}},
		{"an arm forward, facing its left", Holding{Forward: 30}, 0, point{1, 0, 0}, down, point{0.5, 0, 0}},
		{"the left forearm open", Holding{Around: 30}, 0, ahead, ahead, point{0.5, 0, 0}},
		{"the right forearm open", Holding{Around: 30}, 1, ahead, ahead, point{-0.5, 0, 0}},
	} {
		got := c.how.turn(c.side, 1, c.front).turn(c.arm)
		for i, v := range c.to {
			if v != 0 && math.Abs(got[i]-v) > 1e-9 || v == 0 && c.arm[i] == 0 && math.Abs(got[i]) > 1e-9 {
				t.Errorf("%s ends at %.2f", c.what, got)
				break
			}
		}
	}
}

func TestABellyUnderTheArmIsNoSleeve(t *testing.T) {
	// Seen from the elbow to past the wrist: the arm ends 6 cm down, and below that comes air and then the belly
	skin := Skinned{}
	for x := 0.4; x < 0.8; x += 0.01 {
		for _, y := range []float64{1.38, 1.34, 1, 0.95, 0.9} {
			skin.places = append(skin.places, x, y, 0, -x, y, 0)
		}
	}
	body := Torso{tall: 2, parts: []Skinned{skin}, elbow: [2]point{{0.45, 1.4, 0}, {-0.45, 1.4, 0}}, wrist: [2]point{{0.7, 1.4, 0}, {-0.7, 1.4, 0}}}
	if got := body.sleeve(); got > 0.09 {
		t.Errorf("the sleeve hangs %.2f m", got)
	}
}

func TestLongSleevesAreNoBelly(t *testing.T) {
	raw := stout(t, 0.15, 0.5)
	_, body := read(t, raw)
	if body.wide > 0.2 || body.tight() {
		t.Errorf("a slim body in long sleeves is %.2f m wide to each side, tight: %v", body.wide, body.tight())
	}
}

func TestAnOrdinaryBodyNeedsNoRoom(t *testing.T) {
	m, body := read(t, stout(t, 0.15, 0.05))
	if body.tight() {
		t.Error("a slim body was called tight")
	}
	did, err := m.makeRoom()
	fine(t, err)
	if len(did.Held) > 0 {
		t.Errorf("its arms were held out: %v", did)
	}
}

func TestAWideSleeveFollowsTheUpperArm(t *testing.T) {
	forearm := func(sleeve float64) int {
		raw := stout(t, 0.4, sleeve)
		m, _ := read(t, raw)
		_, err := m.makeRoom()
		fine(t, err)
		_, body := read(t, raw)
		n, fore, skin := 0, body.under("lowerarm"), body.parts[0]
		for i := 0; i < len(skin.on); i += 4 {
			held := 0.0
			for c := range 4 {
				if fore[skin.joints[int(skin.on[i+c])]] {
					held += skin.weights[i+c]
				}
			}
			if x := math.Abs(skin.places[i/4*3]); held > 0.5 && x > 0.46 && x < 0.55 {
				n++
			}
		}
		return n
	}
	if n := forearm(0.05); n == 0 {
		t.Error("a bare forearm was given to the upper arm")
	}
	if n := forearm(0.13); n > 0 {
		t.Errorf("%d points of a wide sleeve still count as forearm", n)
	}
}

func TestSleevesHaveAnInside(t *testing.T) {
	lined := func(names ...string) []bool {
		raw := sample(func(words map[string]any) {
			first := words["materials"].([]any)[0].(map[string]any)
			all := []any{}
			for _, name := range names {
				one := maps.Clone(first)
				one["name"] = name
				all = append(all, one)
			}
			words["materials"] = all
		})
		m := packed(t, raw, usual)
		var got []struct{ DoubleSided bool }
		fine(t, json.Unmarshal(m.rest["materials"], &got))
		out := []bool{}
		for _, g := range got {
			out = append(out, g.DoubleSided)
		}
		return out
	}
	// Only clothes that bare arms come out of can be looked into
	if got := lined("body", "arms"); !got[0] || got[1] {
		t.Errorf("of the body and the arms, these have an inside: %v", got)
	}
	if got := lined("body", "eye"); got[0] || got[1] {
		t.Errorf("without bare arms these got an inside: %v", got)
	}
}

func TestRoomIsMadeBetweenTheSteps(t *testing.T) {
	for girth, wide := range map[float64]bool{0.15: false, 0.4: true} {
		l, o, calls := wholeStandIn(t)
		raw := stout(t, girth, 0.05)
		fine(t, os.WriteFile(filepath.Join(l.dir, "strung.glb"), raw, 0o644))
		at := filepath.Join(l.repo(), "out/figure/guard", strung)
		changed := func() bool {
			now, err := os.ReadFile(at)
			fine(t, err)
			return !bytes.Equal(now, raw)
		}
		// Fresh from make it needs nothing else, so only the steps from the arms on are done again
		_, err := l.make(o)
		fine(t, err)
		if c := calls(); strings.Contains(c, "build guard arms move wear fit") != wide || strings.Contains(c, "stand") || changed() != wide {
			t.Errorf("girth %v ran %q, changed: %v", girth, c, changed())
		}
		_, err = l.lighter(Order{Name: "guard"})
		fine(t, err)
		if c := calls(); c != "" {
			t.Errorf("girth %v, and then once more: %q", girth, c)
		}
		// Bones put in anew hold the trunk by the arms again
		_, err = l.lighter(Order{Name: "guard", Again: true})
		fine(t, err)
		if c := calls(); c != "build guard stand\nbuild guard arms move wear fit\n" || changed() != wide {
			t.Errorf("girth %v, asked again, ran %q, changed: %v", girth, c, changed())
		}
	}
	// The model that's looked at stays as it was when the finer one can't be done, or nobody would try again
	dir, raw := t.TempDir(), stout(t, 0.4, 0.05)
	fine(t, os.WriteFile(filepath.Join(dir, strung), raw, 0o644))
	fine(t, os.WriteFile(filepath.Join(dir, finer), []byte("half a model"), 0o644))
	wants(t, makeRoom(dir), finer)
	if !tight(dir) {
		t.Error("it counts as done")
	}
	// Broken off in the middle, it starts from fresh bones
	l, o, calls := wholeStandIn(t)
	fine(t, os.WriteFile(filepath.Join(l.dir, "strung.glb"), stout(t, 0.4, 0.05), 0o644))
	_, err := l.make(o)
	fine(t, err)
	end := filepath.Join(l.dir, "end")
	fine(t, os.WriteFile(end, []byte("1"), 0o644))
	_, err = l.lighter(Order{Name: "guard", Again: true})
	wants(t, err, "couldn't be built again")
	fine(t, os.Remove(end))
	calls()
	_, err = l.lighter(Order{Name: "guard"})
	fine(t, err)
	if c := calls(); !strings.HasPrefix(c, "build guard stand\n") {
		t.Errorf("it ran %q", c)
	}
}
