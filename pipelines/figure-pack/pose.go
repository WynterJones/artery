package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"math"
)

// Turns and poses of a skeleton, as far as making room for the arms needs them.

type quat [4]float64

func (a quat) then(b quat) quat { // b first, a around it
	return quat{
		a[3]*b[0] + a[0]*b[3] + a[1]*b[2] - a[2]*b[1],
		a[3]*b[1] - a[0]*b[2] + a[1]*b[3] + a[2]*b[0],
		a[3]*b[2] + a[0]*b[1] - a[1]*b[0] + a[2]*b[3],
		a[3]*b[3] - a[0]*b[0] - a[1]*b[1] - a[2]*b[2],
	}
}

func (a quat) back() quat { return quat{-a[0], -a[1], -a[2], a[3]} }

func (a quat) turn(p point) point {
	q := a.then(quat{p[0], p[1], p[2]}).then(a.back())
	return point{q[0], q[1], q[2]}
}

func (a quat) whole() quat {
	long := math.Sqrt(a[0]*a[0] + a[1]*a[1] + a[2]*a[2] + a[3]*a[3])
	if long == 0 {
		return quat{0, 0, 0, 1}
	}
	return quat{a[0] / long, a[1] / long, a[2] / long, a[3] / long}
}

// about is a turn around an axis of length one.
func about(axis point, angle float64) quat {
	s := math.Sin(angle / 2)
	return quat{axis[0] * s, axis[1] * s, axis[2] * s, math.Cos(angle / 2)}
}

func (p point) plus(q point) point              { return point{p[0] + q[0], p[1] + q[1], p[2] + q[2]} }
func (p point) minus(q point) point             { return point{p[0] - q[0], p[1] - q[1], p[2] - q[2]} }
func (p point) times(k float64) point           { return point{p[0] * k, p[1] * k, p[2] * k} }
func (p point) long() float64                   { return math.Sqrt(p[0]*p[0] + p[1]*p[1] + p[2]*p[2]) }
func (p point) toward(q point, k float64) point { return p.plus(q.minus(p).times(k)) }

// Joint is where a bone starts and how it's turned, in the room.
type Joint struct {
	at   point
	turn quat
}

func (j Joint) out(p point) point { return j.at.plus(j.turn.turn(p)) }
func (j Joint) in(p point) point  { return j.turn.back().turn(p.minus(j.at)) }

// Bones is the skeleton of a model at rest.
type Bones struct {
	index map[string]int
	above []int
	rest  []Joint // from the bone above
}

func (m *Model) bones() (*Bones, error) {
	var tree []struct {
		Children []int     `json:"children"`
		Scale    []float64 `json:"scale"`
	}
	if err := json.Unmarshal(m.rest["nodes"], &tree); err != nil {
		return nil, err
	}
	b := &Bones{map[string]int{}, make([]int, len(tree)), make([]Joint, len(tree))}
	for i := range tree {
		b.above[i] = -1
	}
	for i, n := range tree {
		for _, c := range n.Children {
			if c < 0 || c >= len(tree) || c == i || b.above[c] >= 0 {
				return nil, errors.New("its bones don't hang together")
			}
			b.above[c] = i
		}
	}
	for i := range tree {
		// A ring of bones would never come to an end
		at := i
		for range tree {
			if at = b.above[at]; at < 0 {
				break
			}
		}
		if at >= 0 {
			return nil, errors.New("its bones hang from each other in a ring")
		}
		if _, two := b.index[m.nodes[i].Name]; !two {
			b.index[m.nodes[i].Name] = i
		}
		move, turn := m.nodes[i].at("translation"), m.nodes[i].at("rotation")
		if len(move) != 3 || len(turn) != 4 {
			return nil, fmt.Errorf("the bone %s is placed in a way this tool can't read", m.nodes[i].Name)
		}
		b.rest[i] = Joint{point(move), quat(turn).whole()}
	}
	return b, nil
}

// Keys is what one channel of a move does to a bone.
type Keys struct {
	times, values []float64
}

func (k Keys) around(t float64) (int, int, float64) {
	lo, hi := 0, len(k.times)-1
	if t >= k.times[hi] {
		return hi, hi, 0
	}
	for lo+1 < hi {
		if mid := (lo + hi) / 2; k.times[mid] <= t {
			lo = mid
		} else {
			hi = mid
		}
	}
	return lo, hi, min(1, max(0, (t-k.times[lo])/max(1e-9, k.times[hi]-k.times[lo])))
}

func (k Keys) turn(t float64) quat {
	lo, hi, u := k.around(t)
	a, b := quat(k.values[lo*4:lo*4+4]), quat(k.values[hi*4:hi*4+4])
	if a[0]*b[0]+a[1]*b[1]+a[2]*b[2]+a[3]*b[3] < 0 {
		b = quat{-b[0], -b[1], -b[2], -b[3]}
	}
	for i := range a {
		a[i] += (b[i] - a[i]) * u
	}
	return a.whole()
}

func (k Keys) move(t float64) point {
	lo, hi, u := k.around(t)
	return point(k.values[lo*3:lo*3+3]).toward(point(k.values[hi*3:hi*3+3]), u)
}

// Act is a move, ready to be asked for the pose at any time.
type Act struct {
	turns, moves map[int]Keys
	seconds      float64
}

func (m *Model) act(a Animation) (Act, error) {
	out := Act{map[int]Keys{}, map[int]Keys{}, 0}
	for _, c := range a.Channels {
		if c.Target.Node == nil || c.Target.Path != "rotation" && c.Target.Path != "translation" {
			continue
		}
		if c.Sampler < 0 || c.Sampler >= len(a.Samplers) {
			return out, errors.New("a move points at keys that aren't there")
		}
		s := a.Samplers[c.Sampler]
		times, _, err := m.numbers(s.Input)
		if err != nil {
			return out, err
		}
		values, wide, err := m.numbers(s.Output)
		if err != nil {
			return out, err
		}
		if s.Interpolation == "CUBICSPLINE" || len(values) != len(times)*wide {
			return out, errors.New("a move has keys this tool can't read")
		}
		if c.Target.Path == "rotation" && wide == 4 {
			out.turns[*c.Target.Node] = Keys{times, values}
		} else if c.Target.Path == "translation" && wide == 3 {
			out.moves[*c.Target.Node] = Keys{times, values}
		}
		out.seconds = max(out.seconds, times[len(times)-1])
	}
	return out, nil
}

// joint is where a bone is in the room, at rest or at a time of a move.
func (b *Bones) joint(i int, a *Act, t float64) Joint {
	here := b.rest[i]
	if a != nil {
		if k, ok := a.turns[i]; ok {
			here.turn = k.turn(t)
		}
		if k, ok := a.moves[i]; ok {
			here.at = k.move(t)
		}
	}
	if b.above[i] < 0 {
		return here
	}
	up := b.joint(b.above[i], a, t)
	return Joint{up.out(here.at), up.turn.then(here.turn)}
}
