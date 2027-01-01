package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"math"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strconv"
	"strings"
)

type point [3]float64

// placed is a joint put somewhere by hand, or by `misplaced`, the way Bloodlathe reads it.
type placed struct {
	Name string `json:"name"`
	At   point  `json:"at"`
}

// joints reads the places Bloodlathe found: a name and three metres on each line.
func joints(raw []byte) (map[string]point, error) {
	found := map[string]point{}
	for line := range strings.Lines(string(raw)) {
		f := strings.Fields(line)
		if len(f) != 4 {
			continue
		}
		var p point
		good := true
		for i := range p {
			n, err := strconv.ParseFloat(f[i+1], 64)
			p[i], good = n, good && err == nil && !math.IsInf(n, 0) && !math.IsNaN(n)
		}
		if good {
			found[f[0]] = p
		}
	}
	for _, name := range []string{"pelvis", "spine_02", "foot_l", "foot_r", "upperarm_l", "upperarm_r", "lowerarm_l", "lowerarm_r", "hand_l", "hand_r", "neck_01"} {
		if _, ok := found[name]; !ok {
			return nil, fmt.Errorf("its %s wasn't found, so it can't be made wider or thinner", name)
		}
	}
	return found, nil
}

// upright says whether joints lie in an order a body can be widened by.
func upright(j map[string]point) error {
	arm := (j["upperarm_l"][1] + j["upperarm_r"][1]) / 2
	if j["neck_01"][1] < arm+0.01 || arm < j["pelvis"][1]+0.1 {
		return errors.New("its neck was found below its shoulders, so it can't be made wider or thinner. Put the neck right in a joints.json first")
	}
	return nil
}

// Bloodlathe looks for the joints in the outline. A hood hides the neck and a wide sleeve the
// shoulder, so on a fat or hooded body it takes the top of the hood for the head and the end
// of the sleeve for the shoulder. These are shares of the reach, from the middle of the body
// to the fingertips. On the bodies it gets right the shoulder lies at 0.21 to 0.26.
const (
	shoulderPast = 0.36 // further out than this is a sleeve
	shoulderMost = 0.33
	elbowAt      = 0.525
	handLong     = 0.11 // of the height, at least
)

// misplaced gives better places for the joints that can't be where they were found, and
// nothing for a body that's right. Eyes is how high they are, 0 when it has none to see.
func misplaced(j map[string]point, eyes float64) []placed {
	tall, mid := j["crown"][1], j["spine_02"][0]
	if !(tall > 0) {
		return nil
	}
	better := []placed{}
	arms := map[string]point{}
	out, known := math.Inf(1), true
	wrong := false
	for _, side := range []string{"_l", "_r"} {
		arms[side] = j["upperarm"+side]
		tip, ok := j["fingers"+side]
		reach := math.Abs(tip[0] - mid)
		known = known && ok && reach > 0.2*tall
		out = min(out, math.Abs(arms[side][0]-mid))
		wrong = wrong || math.Abs(arms[side][0]-mid) > shoulderPast*reach
	}
	if wrong && known {
		// It's drawn with both arms straight out, so they lie at one height and depth. What was
		// found in two loose sleeves differs by centimetres, and one arm would hang higher
		root, wrist := between(arms["_l"], arms["_r"]), between(j["hand_l"], j["hand_r"])
		for _, side := range []string{"_l", "_r"} {
			hand, reach := math.Abs(j["hand"+side][0]-mid), math.Abs(j["fingers"+side][0]-mid)
			way := math.Copysign(1, j["fingers"+side][0]-mid)
			// Short arms in wide sleeves also get their wrist halfway down the hand
			if most := reach - handLong*tall; most > (elbowAt+0.1)*reach {
				hand = min(hand, most)
			}
			in := min(out, shoulderMost*reach)
			t := min(max((elbowAt*reach-in)/(hand-in), 0), 1)
			arms[side] = point{mid + way*in, root[1], root[2]}
			better = append(better, placed{"upperarm" + side, arms[side]},
				placed{"lowerarm" + side, point{mid + way*elbowAt*reach, root[1] + t*(wrist[1]-root[1]), root[2] + t*(wrist[2]-root[2])}},
				placed{"hand" + side, point{mid + way*hand, wrist[1], wrist[2]}})
		}
	}
	level, deep := (arms["_l"][1]+arms["_r"][1])/2, (arms["_l"][2]+arms["_r"][2])/2
	high := level + 0.16*tall
	if eyes > level {
		high = min(high, eyes-0.02*tall)
	}
	if head, ok := j["Head"]; ok && head[1] > high {
		// Low, where a hood lies on the shoulders, so it turns as one piece
		at := point{j["neck_01"][0], level + 0.012*tall, deep - 0.015*tall}
		better = append(better, placed{"neck_01", at}, placed{"Head", point{at[0], level + 0.04*tall, at[2]}})
	}
	for i := range better {
		better[i].At = tidy(better[i].At)
	}
	return better
}

// between is the middle of two places.
func between(a, b point) point {
	return point{(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2}
}

// with gives the joints with some of them put elsewhere.
func with(j map[string]point, moved []placed) map[string]point {
	j = maps.Clone(j)
	for _, p := range moved {
		j[p.Name] = p.At
	}
	return j
}

var eyeAt = regexp.MustCompile(` mm at \S+ (\S+) `)

// eyes reads how high the eyes are from what Bloodlathe wrote down while carving.
func eyes(dir string) float64 {
	raw, _ := os.ReadFile(filepath.Join(dir, "report.txt"))
	sum, n := 0.0, 0.0
	for _, m := range eyeAt.FindAllSubmatch(raw, -1) {
		if y, err := strconv.ParseFloat(string(m[1]), 64); err == nil {
			sum, n = sum+y, n+1
		}
	}
	if n == 0 {
		return 0
	}
	return sum / n
}

// setByHand gives the joints somebody put right, and false when those there are this tool's
// own. An empty list counts as theirs: it keeps every joint where it was found.
func (l Lathe) setByHand(name string) ([]placed, bool, error) {
	at := filepath.Join(l.creature(name), "joints.json")
	raw, err := os.ReadFile(at)
	if errors.Is(err, os.ErrNotExist) {
		return nil, false, nil
	}
	if err != nil {
		return nil, false, err
	}
	if ours, err := os.ReadFile(l.ownJoints(name)); err == nil && bytes.Equal(ours, raw) {
		return nil, false, nil
	}
	var set []placed
	if err := json.Unmarshal(raw, &set); err != nil {
		return nil, false, fmt.Errorf("%s: %w", at, err)
	}
	return set, true, nil
}

// ownJoints is a copy of the joints.json this tool wrote, to tell it from one made by hand.
func (l Lathe) ownJoints(name string) string {
	return filepath.Join(l.creature(name), "joints-artery.json")
}

// straighten says what joints.json should hold for the body that was carved last, and whether
// that's different from what it holds. It leaves one that was made by hand alone.
func (l Lathe) straighten(name, dir string) ([]byte, bool, error) {
	if _, theirs, err := l.setByHand(name); theirs || err != nil {
		return nil, false, err
	}
	lines, err := os.ReadFile(filepath.Join(dir, "joints.txt"))
	if errors.Is(err, os.ErrNotExist) {
		return nil, false, nil
	}
	if err != nil {
		return nil, false, err
	}
	found, err := joints(lines)
	if err != nil {
		return nil, false, nil // too little was found to tell, so it stays as it is
	}
	var want []byte
	if better := misplaced(found, eyes(dir)); len(better) > 0 {
		rows := []string{}
		for _, p := range better {
			row, err := json.Marshal(p)
			if err != nil {
				return nil, false, err
			}
			rows = append(rows, string(row))
		}
		want = []byte("[" + strings.Join(rows, ",\n ") + "]\n")
	}
	has, err := os.ReadFile(filepath.Join(l.creature(name), "joints.json"))
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		return nil, false, err
	}
	return want, !bytes.Equal(has, want), nil
}

// putJoints writes this tool's own joints.json, or takes it away when nothing is misplaced.
func (l Lathe) putJoints(name string, raw []byte) error {
	at := filepath.Join(l.creature(name), "joints.json")
	if raw == nil {
		for _, file := range []string{at, l.ownJoints(name)} {
			if err := os.Remove(file); err != nil && !errors.Is(err, os.ErrNotExist) {
				return err
			}
		}
		return nil
	}
	// The copy goes first: broken off in between, the next run finds no joints.json or an
	// older one of its own, and never takes its own for somebody's work
	if old, err := os.ReadFile(at); err == nil && !bytes.Equal(old, raw) {
		if err := os.Remove(at); err != nil {
			return err
		}
	}
	if err := writeWhole(l.ownJoints(name), raw); err != nil {
		return err
	}
	return writeWhole(at, raw)
}

// Carried is a copy of a joints.json made by hand that was moved along with the body, and
// where its joints were on the body as drawn. Every other shape starts from those.
type Carried struct {
	Joints string   `json:"joints"`
	Drawn  []placed `json:"drawn"`
}

// carried moves the joints somebody put right along with a body that gets another shape, and
// gives where they'd be on the body as drawn. Nothing when none were put right.
func (l Lathe) carried(name string, found map[string]point, had, want Shape) ([]placed, error) {
	set, theirs, err := l.setByHand(name)
	if !theirs || err != nil {
		return nil, err
	}
	at, copied := filepath.Join(l.creature(name), "joints.json"), filepath.Join(l.creature(name), "joints-drawn.json")
	raw, err := os.ReadFile(at)
	if err != nil {
		return nil, err
	}
	var before Carried
	here := set
	if old, err := os.ReadFile(copied); err == nil && json.Unmarshal(old, &before) == nil && before.Joints == string(raw) {
		set = before.Drawn
	} else if had != asDrawn {
		set = drawn(set, found, had)
	}
	set = append([]placed{}, set...) // never nil: an empty list is an answer too
	to := reshaper(with(found, set), want)
	moved := slices.Clone(set)
	for i := range moved {
		moved[i].At = tidy(to(moved[i].At))
	}
	if slices.Equal(moved, here) {
		return set, nil
	}
	now, err := json.Marshal(moved)
	if err != nil {
		return nil, err
	}
	note, err := json.Marshal(Carried{string(now), set})
	if err != nil {
		return nil, err
	}
	// The note goes first, so joints that were moved already are never moved twice
	if err := writeWhole(copied, note); err != nil {
		return nil, err
	}
	return set, writeWhole(at, now)
}

// drawn works out where joints that were measured on a shaped body lie on the one as drawn.
// How a body is shaped hangs on its joints, so both are closed in on together.
func drawn(set []placed, found map[string]point, had Shape) []placed {
	was := slices.Clone(set)
	for range 80 {
		from := reshaper(with(found, was), had)
		for i := range was {
			now := from(was[i].At)
			for k := range now {
				was[i].At[k] += 0.6 * (set[i].At[k] - now[k])
			}
		}
	}
	return was
}

// tidy rounds a place to a tenth of a millimetre.
func tidy(p point) point {
	for k, v := range p {
		p[k] = math.Round(v*1e4) / 1e4
	}
	return p
}
