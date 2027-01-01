package main

import (
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"os"
	"path/filepath"
	"sort"
	"strings"
)

// A fat body needs two things an ordinary one doesn't. Bloodlathe ties skin to the bones that are
// near, and on a wide trunk that gives the flanks to the arms, so they tear when the arms swing. And
// its moves were recorded by somebody slim: on a belly the hands end up inside, and it then turns
// the arms up to half a circle to get them out. Both are put right between its steps `stand` and
// `arms`, while the body already has bones and moves and still has the arms that were drawn.

// Room is what was done for the arms of a wide body.
type Room struct {
	Loosened int                // points of the trunk that hung on arms or legs
	Held     map[string]Holding // by move, in degrees
}

// Holding is how an arm is held besides what was recorded: out to the side, turned outward at the
// elbow, and forward. In degrees, and by less the higher the arm is raised.
type Holding struct {
	Out     float64
	Around  float64
	Forward float64
}

const (
	tooLoose  = 0.01  // share of the points that may hang on an arm far above them
	handSinks = 0.015 // how deep a hand may press into the body, in metres

	sleeveBends = 0.44 // how much of a wide sleeve's bend it gets from the forearm
)

// Torso is a model at rest, with what belongs to the arms told from what doesn't.
type Torso struct {
	m        *Model
	bones    *Bones
	parts    []Skinned
	tall     float64
	mid      float64
	shoulder [2]point
	elbow    [2]point
	wrist    [2]point
	hangs    float64 // how far a sleeve hangs below the arm
	wide     float64 // how far the trunk reaches to the side
	hips     float64 // how high the legs begin
	spine    []int   // from the hips up
	spineAt  []point
}

// Skinned is one piece of the skin: where its points are, and what they hang on.
type Skinned struct {
	places  []float64
	on      []float64 // four places in `joints` for each point
	weights []float64
	at      int // the accessors of `on` and `weights`
	by      int
	joints  []int // bones
}

var bothSides = []string{"_l", "_r"}

func (m *Model) torso() (*Torso, error) {
	bones, err := m.bones()
	if err != nil {
		return nil, err
	}
	t := &Torso{m: m, bones: bones}
	for _, name := range []string{"pelvis", "spine_01", "spine_02", "spine_03"} {
		i, ok := bones.index[name]
		if !ok {
			return nil, fmt.Errorf("it has no bone called %s", name)
		}
		t.spine = append(t.spine, i)
		t.spineAt = append(t.spineAt, bones.joint(i, nil, 0).at)
	}
	t.mid = t.spineAt[3][0]
	for k, side := range bothSides {
		for name, to := range map[string]*point{"upperarm": &t.shoulder[k], "lowerarm": &t.elbow[k], "hand": &t.wrist[k]} {
			i, ok := bones.index[name+side]
			if !ok {
				return nil, fmt.Errorf("it has no bone called %s", name+side)
			}
			*to = bones.joint(i, nil, 0).at
		}
	}
	for _, side := range bothSides {
		i, ok := bones.index["thigh"+side]
		if !ok {
			return nil, fmt.Errorf("it has no bone called thigh%s", side)
		}
		t.hips += bones.joint(i, nil, 0).at[1] / 2
	}
	var meshes []struct {
		Primitives []struct {
			Attributes map[string]int `json:"attributes"`
		} `json:"primitives"`
	}
	var skins []struct {
		Joints []int `json:"joints"`
	}
	if err := json.Unmarshal(m.rest["meshes"], &meshes); err != nil {
		return nil, err
	}
	if err := json.Unmarshal(m.rest["skins"], &skins); err != nil || len(skins) != 1 {
		return nil, errors.New("it doesn't have one skeleton")
	}
	seen := map[int]bool{}
	for _, mesh := range meshes {
		for _, part := range mesh.Primitives {
			at, on := part.Attributes["JOINTS_0"]
			by, held := part.Attributes["WEIGHTS_0"]
			if !on || !held || seen[by] {
				continue
			}
			seen[by] = true
			s := Skinned{at: at, by: by, joints: skins[0].Joints}
			if s.places, _, err = m.numbers(part.Attributes["POSITION"]); err != nil {
				return nil, err
			}
			if s.on, _, err = m.numbers(at); err != nil {
				return nil, err
			}
			if s.weights, _, err = m.numbers(by); err != nil {
				return nil, err
			}
			if len(s.on) != len(s.weights) || len(s.on)*3 != len(s.places)*4 {
				return nil, errors.New("its skin has more points than weights")
			}
			for _, j := range s.on {
				if int(j) >= len(s.joints) || s.joints[int(j)] >= len(bones.rest) {
					return nil, errors.New("its skin hangs on a bone that isn't there")
				}
			}
			for i := 1; i < len(s.places); i += 3 {
				t.tall = max(t.tall, s.places[i])
			}
			t.parts = append(t.parts, s)
		}
	}
	if len(t.parts) == 0 || t.tall <= 0 {
		return nil, errors.New("it has no skin")
	}
	t.hangs, t.wide = t.sleeve(), t.flank()
	return t, nil
}

// arm says which bones belong to an arm, by their place in the file.
func (t *Torso) arm() []bool { return t.under("upperarm") }

// under says which bones hang on the left or right bone of that name, itself counted.
func (t *Torso) under(bone string) []bool {
	out := make([]bool, len(t.bones.rest))
	for i := range out {
		for at := i; at >= 0 && !out[i]; at = t.bones.above[at] {
			name := ""
			if at < len(t.m.nodes) {
				name = t.m.nodes[at].Name
			}
			out[i] = name == bone+"_l" || name == bone+"_r"
		}
	}
	return out
}

// sleeve measures how far the sleeve hangs below the arm, arms stretched out. A wide belly comes up
// to the elbow, so it's measured at the first place beyond where something ends below the arm.
func (t *Torso) sleeve() float64 {
	for _, f := range []float64{0, 0.15, 0.3, 0.45, 0.6} {
		below := []float64{}
		for _, s := range t.parts {
			for i := 0; i < len(s.places); i += 3 {
				for k := range bothSides {
					at := t.elbow[k].toward(t.wrist[k], f)
					if d := at[1] - s.places[i+1]; d > 0 && math.Abs(s.places[i]-at[0]) < 0.02*t.tall {
						below = append(below, d)
					}
				}
			}
		}
		sort.Float64s(below)
		far := 0.0
		for _, d := range below {
			if d-far > 0.03*t.tall {
				break
			}
			far = d
		}
		if far < 0.12*t.tall {
			return max(0.04*t.tall, far)
		}
	}
	return 0.12 * t.tall
}

// flank is how far the trunk reaches to the side, well below the arms. A sleeve can hang down that
// far too. It's wholly the arm's, and of a belly, however wide, an arm never held half.
func (t *Torso) flank() float64 {
	far, arm := 0.0, t.arm()
	for _, s := range t.parts {
		for i := 0; i < len(s.places); i += 3 {
			under, out := t.shoulder[0][1]-s.places[i+1], math.Abs(s.places[i]-t.mid)
			if under > 0.25*t.tall && under < 0.5*t.tall && out > far && s.held(i/3, arm) < 0.8 {
				far = out
			}
		}
	}
	return far
}

// held is how much of a point hangs on those bones, from 0 to 1.
func (s *Skinned) held(point int, bones []bool) float64 {
	sum := 0.0
	for c := point * 4; c < point*4+4; c++ {
		if bones[s.joints[int(s.on[c])]] {
			sum += s.weights[c]
		}
	}
	return sum
}

// share is the most an arm may hold of a point of the skin, with the arms stretched out.
func (t *Torso) share(p point) float64 {
	k := 0
	if p[0] < t.mid {
		k = 1
	}
	u, sx, ex := math.Abs(p[0]-t.mid), math.Abs(t.shoulder[k][0]-t.mid), math.Abs(t.elbow[k][0]-t.mid)
	along := rise(0.5*sx, sx+0.25*(ex-sx), u)
	under := t.shoulder[k][1] - p[1]
	below := 1 - rise(0.9*t.hangs, t.hangs+0.07*t.tall, under)
	beyond := max(ex, t.wide+0.01*t.tall)
	return max(min(along, below), rise(beyond, beyond+0.03*t.tall, u))
}

// loose counts the points that hang on an arm although they're well below it.
func (t *Torso) loose() (int, int) {
	arm, n, all := t.arm(), 0, 0
	for _, s := range t.parts {
		for i := 0; i < len(s.on); i += 4 {
			all++
			p := point(s.places[i/4*3 : i/4*3+3])
			k := 0
			if p[0] < t.mid {
				k = 1
			}
			if t.shoulder[k][1]-p[1] < t.hangs+0.07*t.tall || math.Abs(p[0]-t.mid) > t.wide {
				continue
			}
			if s.held(i/4, arm) > 0.25 {
				n++
			}
		}
	}
	return n, all
}

// stride is the most a leg may hold of a point of the skin.
func (t *Torso) stride(p point) float64 {
	return 1 - rise(t.hips-0.03*t.tall, t.hips+0.08*t.tall, p[1])
}

// loosen gives the trunk back what hung on the arms and legs, and says how many points that changed.
func (t *Torso) loosen() (int, error) {
	n := 0
	for _, limb := range []struct {
		bones []bool
		most  func(point) float64
	}{{t.arm(), t.share}, {t.under("thigh"), t.stride}} {
		changed, err := t.free(limb.bones, limb.most)
		if err != nil {
			return 0, err
		}
		n += changed
	}
	return n, nil
}

// free leaves limbs no more of any point than `most` says. The back gets the rest.
func (t *Torso) free(limb []bool, most func(point) float64) (int, error) {
	n := 0
	for _, s := range t.parts {
		slot := map[int]int{}
		for i, j := range s.joints {
			slot[j] = i
		}
		spine := make([]int, len(t.spine))
		for i, b := range t.spine {
			at, ok := slot[b]
			if !ok {
				return 0, errors.New("its skin doesn't know the bones of its back")
			}
			spine[i] = at
		}
		for i := 0; i < len(s.on); i += 4 {
			p := point(s.places[i/4*3 : i/4*3+3])
			held, may := s.held(i/4, limb), most(p)
			if held <= may+0.01 {
				continue
			}
			n++
			now := map[int]float64{}
			for c := range 4 {
				w := s.weights[i+c]
				if limb[s.joints[int(s.on[i+c])]] {
					w *= may / held
				}
				now[int(s.on[i+c])] += w
			}
			// The rest goes to the two bones of the back that are nearest in height
			lo := 0
			for lo+2 < len(spine) && t.spineAt[lo+1][1] < p[1] {
				lo++
			}
			u := min(1, max(0, (p[1]-t.spineAt[lo][1])/max(1e-6, t.spineAt[lo+1][1]-t.spineAt[lo][1])))
			now[spine[lo]] += (held - may) * (1 - u)
			now[spine[lo+1]] += (held - may) * u
			heaviest(now, s.on[i:i+4], s.weights[i:i+4])
		}
		if err := t.m.putSkin(s); err != nil {
			return 0, err
		}
	}
	return n, nil
}

// cloth is how much of a point is a wide sleeve and not the arm in it, from 0 to 1. Only the part
// that reaches past the elbow counts, not one that hangs from the wrist.
func (t *Torso) cloth(p point) float64 {
	k := 0
	if p[0] < t.mid {
		k = 1
	}
	from := math.Hypot(p[1]-t.elbow[k][1], p[2]-t.elbow[k][2])
	past := (p[0] - t.elbow[k][0]) / (t.wrist[k][0] - t.elbow[k][0])
	return rise(0.045*t.tall, 0.06*t.tall, from) * (1 - rise(0.5, 0.7, past))
}

// sleeves lets wide sleeves follow the upper arm more than the forearm. Bloodlathe takes all skin
// that follows the forearm most for solid, and lifts an arm until its sleeve is clear of the belly.
func (t *Torso) sleeves() error {
	arm, fore := t.arm(), t.under("lowerarm")
	for _, s := range t.parts {
		slot := map[int]int{}
		for i, j := range s.joints {
			slot[j] = i
		}
		upper := [2]int{}
		for k, side := range bothSides {
			at, ok := slot[t.bones.index["upperarm"+side]]
			if !ok {
				return errors.New("its skin doesn't know the bones of its arms")
			}
			upper[k] = at
		}
		for i := 0; i < len(s.on); i += 4 {
			p := point(s.places[i/4*3 : i/4*3+3])
			cloth := t.cloth(p)
			if cloth == 0 {
				continue
			}
			whole, below := s.held(i/4, arm), s.held(i/4, fore)
			most := whole * (1 - cloth*(1-sleeveBends))
			if below <= most {
				continue
			}
			now := map[int]float64{}
			for c := range 4 {
				w := s.weights[i+c]
				if fore[s.joints[int(s.on[i+c])]] {
					w *= most / below
				}
				now[int(s.on[i+c])] += w
			}
			k := 0
			if p[0] < t.mid {
				k = 1
			}
			now[upper[k]] += below - most
			heaviest(now, s.on[i:i+4], s.weights[i:i+4])
		}
		if err := t.m.putSkin(s); err != nil {
			return err
		}
	}
	return nil
}

// heaviest writes down the four bones that hold a point most, and makes their shares add up to one.
func heaviest(now map[int]float64, on, weights []float64) {
	slots := make([]int, 0, len(now))
	for j := range now {
		slots = append(slots, j)
	}
	sort.Slice(slots, func(a, b int) bool {
		if now[slots[a]] != now[slots[b]] {
			return now[slots[a]] > now[slots[b]]
		}
		return slots[a] < slots[b]
	})
	sum := 0.0
	for c := range on {
		on[c], weights[c] = 0, 0
		if c < len(slots) && now[slots[c]] > 0 {
			on[c], weights[c] = float64(slots[c]), now[slots[c]]
			sum += weights[c]
		}
	}
	for c := range weights {
		weights[c] /= max(1e-9, sum)
	}
}

// putSkin writes the bones and weights of a piece of skin back where they were read.
func (m *Model) putSkin(s Skinned) error {
	if err := m.putNumbers(s.at, s.on); err != nil {
		return err
	}
	// As whole numbers the shares still have to add up
	most := map[int]float64{kindUint8: 255, kindUint16: 65535}[m.accessors[s.by].ComponentType]
	if most == 0 {
		return m.putNumbers(s.by, s.weights)
	}
	out := make([]float64, len(s.weights))
	for i := 0; i < len(out); i += 4 {
		left, top := most, i
		for c := i; c < i+4; c++ {
			out[c] = math.Round(s.weights[c] * most)
			left -= out[c]
			if out[c] > out[top] {
				top = c
			}
		}
		out[top] += left
		for c := i; c < i+4; c++ {
			out[c] /= most
		}
	}
	return m.putNumbers(s.by, out)
}

// putNumbers writes values over the ones an accessor has, stored the same way.
func (m *Model) putNumbers(i int, values []float64) error {
	a, was, err := m.packed(i)
	if err != nil {
		return err
	}
	if len(values) != a.Count*shapeParts[a.Type] {
		return errors.New("there are more or fewer values than before")
	}
	size, scale := kindBytes[a.ComponentType], 1.0
	if a.Normalized {
		scale = map[int]float64{kindUint8: 255, kindUint16: 65535}[a.ComponentType]
	}
	for k, v := range values {
		switch a.ComponentType {
		case kindFloat32:
			binary.LittleEndian.PutUint32(was[k*4:], math.Float32bits(float32(v)))
		case kindUint16:
			binary.LittleEndian.PutUint16(was[k*2:], uint16(math.Round(v*scale)))
		case kindUint8:
			was[k] = uint8(math.Round(v * scale))
		default:
			return errors.New("its values are stored in a way this tool can't change")
		}
	}
	into, err := m.view(*a.BufferView)
	if err != nil {
		return err
	}
	wide := size * shapeParts[a.Type]
	stride := m.views[*a.BufferView].ByteStride
	if stride == 0 {
		stride = wide
	}
	for k := range a.Count {
		copy(into[a.ByteOffset+k*stride:], was[k*wide:k*wide+wide])
	}
	return nil
}

// tight says if a body is so wide that its trunk hangs on its arms.
func (t *Torso) tight() bool {
	n, all := t.loose()
	return float64(n) > tooLoose*float64(all)
}

// The body with its bones and moves as `stand` leaves it, and a finer one that's for close by.
const strung, finer = "game-strung.glb", "full-strung.glb"

// tight says if the arms of the character in this folder need room. Done once, they don't any more.
func tight(dir string) bool {
	m, err := modelAt(filepath.Join(dir, strung))
	if err != nil {
		return false
	}
	t, err := m.torso()
	return err == nil && t.tight() // without the usual bones there's nothing to go by
}

// makeRoom changes the files in the folder of a character that was found tight.
func makeRoom(dir string) error {
	// The one that's looked at goes last, so this is done again if it's broken off
	for _, name := range []string{finer, strung} {
		raw, err := os.ReadFile(filepath.Join(dir, name))
		if errors.Is(err, os.ErrNotExist) && name == finer {
			continue
		}
		if err != nil {
			return err
		}
		m, err := readModel(raw)
		if err != nil {
			return fmt.Errorf("%s: %w", name, err)
		}
		did, err := m.makeRoom()
		if err != nil {
			return fmt.Errorf("%s: %w", name, err)
		}
		if err := writeWhole(filepath.Join(dir, name), raw); err != nil {
			return err
		}
		if name == strung {
			fmt.Println("It's wide, so its arms get room:", did)
		}
	}
	return nil
}

// makeRoom puts both things right, in the bytes the model was read from.
func (m *Model) makeRoom() (*Room, error) {
	t, err := m.torso()
	if err != nil {
		return nil, err
	}
	did := &Room{Held: map[string]Holding{}}
	if did.Loosened, err = t.loosen(); err != nil {
		return nil, err
	}
	if err := t.sleeves(); err != nil {
		return nil, err
	}
	body := t.solid()
	done := map[int]bool{}
	for _, a := range m.animations {
		held, err := t.hold(a, body, done)
		if err != nil {
			return nil, fmt.Errorf("the move %s: %w", a.Name, err)
		}
		if held != (Holding{}) {
			did.Held[a.Name] = held
		}
	}
	return did, nil
}

func (r *Room) String() string {
	most := Holding{}
	for _, h := range r.Held {
		most = Holding{max(most.Out, h.Out), max(most.Around, h.Around), max(most.Forward, h.Forward)}
	}
	said := []string{fmt.Sprintf("%d points of its trunk let go of the arms and legs", r.Loosened)}
	if most != (Holding{}) {
		said = append(said, fmt.Sprintf("arms held up to %.0f degrees further out in %d moves", max(most.Out, most.Around, most.Forward), len(r.Held)))
	}
	return strings.Join(said, ", ")
}
