package main

import (
	"errors"
	"math"
)

// Solid is a trunk at rest as a pile of slices. Each says how far out the skin is, all the way round.
type Solid struct {
	low, step float64
	middle    [2]float64 // across, and from back to front
	out       [][around]float64
}

const around = 48

// solid measures the trunk, without the arms and the head.
func (t *Torso) solid() *Solid {
	arm := t.arm()
	top := max(t.shoulder[0][1], t.shoulder[1][1]) + 0.02*t.tall
	s := &Solid{low: 0.2 * t.tall, step: 0.02 * t.tall, middle: [2]float64{t.mid, t.spineAt[1][2]}}
	s.out = make([][around]float64, int((top-s.low)/s.step)+1)
	for _, skin := range t.parts {
		for i := 0; i < len(skin.on); i += 4 {
			p, held := point(skin.places[i/4*3:i/4*3+3]), 0.0
			for c := range 4 {
				if arm[skin.joints[int(skin.on[i+c])]] {
					held += skin.weights[i+c]
				}
			}
			row := int(math.Floor((p[1] - s.low) / s.step))
			if held > 0.5 || row < 0 || row >= len(s.out) {
				continue
			}
			k, far := s.bearing(p)
			s.out[row][k] = max(s.out[row][k], far)
		}
	}
	// A direction no point lies in gets what is beside it, or above and below
	for range around {
		for r := range s.out {
			was := s.out[r]
			for k := range was {
				if was[k] == 0 {
					s.out[r][k] = max(was[(k+1)%around], was[(k+around-1)%around])
				}
			}
		}
	}
	return s
}

func (s *Solid) bearing(p point) (int, float64) {
	x, z := p[0]-s.middle[0], p[2]-s.middle[1]
	k := int(math.Floor((math.Atan2(z, x) + math.Pi) / (2 * math.Pi) * around))
	return (k + around) % around, math.Hypot(x, z)
}

// sinks is how deep a ball is in the trunk, at rest.
func (s *Solid) sinks(p point, r float64) float64 {
	row := int(math.Floor((p[1] - s.low) / s.step))
	if row < 0 || row >= len(s.out) {
		return 0
	}
	k, far := s.bearing(p)
	return max(0, s.out[row][k]-far+r)
}

// Glance is one look at a move: how the trunk stands, and both arms as recorded.
type Glance struct {
	spine []Joint    // takes a place in the room back to the trunk at rest
	arms  [2]Joint   // the shoulder, turned as recorded
	balls [2][]point // what mustn't sink in, seen from the shoulder
	low   [2]float64 // how much the arm hangs, from 0 to 1
	front point      // where the chest faces
}

// hangs is how much of a holding an arm gets: all of it hanging, none of it level or raised.
func hangs(along point) float64 {
	return rise(0, 1, min(1, max(0, -along[1]/max(1e-9, along.long()))))
}

func (h Holding) turn(side int, low float64, front point) quat {
	way := 1.0
	if side == 1 {
		way = -1
	}
	deg := low * math.Pi / 180
	across := point{front[2], 0, -front[0]} // to its left
	out := about(front, way*h.Out*deg)
	open := about(point{0, 1, 0}, way*h.Around*deg)
	lift := about(across, -h.Forward*deg)
	return open.then(out).then(lift)
}

func (t *Torso) glance(a *Act, at float64) Glance {
	g := Glance{}
	for i, b := range t.spine {
		now := t.bones.joint(b, a, at)
		rest := t.bones.joint(b, nil, 0)
		back := now.turn.then(rest.turn.back())
		g.spine = append(g.spine, Joint{now.at.minus(back.turn(t.spineAt[i])), back})
	}
	g.front = g.spine[3].turn.turn(point{0, 0, 1})
	g.front[1] = 0
	if long := g.front.long(); long > 1e-6 {
		g.front = g.front.times(1 / long)
	} else {
		g.front = point{0, 0, 1}
	}
	for k, side := range bothSides {
		upper, fore, hand := t.bones.index["upperarm"+side], t.bones.index["lowerarm"+side], t.bones.index["hand"+side]
		g.arms[k] = t.bones.joint(upper, a, at)
		elbow, wrist := t.bones.joint(fore, a, at), t.bones.joint(hand, a, at)
		tip := wrist.at.plus(wrist.at.minus(elbow.at).times(0.09 * t.tall / max(1e-6, wrist.at.minus(elbow.at).long())))
		if finger, ok := t.bones.index["middle_01"+side]; ok {
			to := t.bones.joint(finger, a, at).at.minus(wrist.at)
			tip = wrist.at.plus(to.times(0.09 * t.tall / max(1e-6, to.long())))
		}
		for _, p := range []point{elbow.at.toward(wrist.at, 0.55), elbow.at.toward(wrist.at, 0.8), wrist.at, wrist.at.toward(tip, 0.5), tip} {
			g.balls[k] = append(g.balls[k], p.minus(g.arms[k].at))
		}
		g.low[k] = hangs(elbow.at.minus(g.arms[k].at))
	}
	return g
}

// deep is how far the hands and forearms sink in when the arms are held that way.
func (t *Torso) deep(g *Glance, body *Solid, h Holding) float64 {
	worst := 0.0
	for k := range g.arms {
		q := h.turn(k, g.low[k], g.front)
		for _, b := range g.balls[k] {
			p := g.arms[k].at.plus(q.turn(b))
			for i := range g.spine {
				at := g.spine[i].in(p)
				if i > 0 && at[1] < t.spineAt[i][1] || i+1 < len(g.spine) && at[1] >= t.spineAt[i+1][1] {
					continue
				}
				worst = max(worst, body.sinks(at, 0.025*t.tall))
			}
		}
	}
	return worst
}

// hold finds the least both arms have to be held further out for a move to stay clear of the
// body, the same from start to end so nothing wobbles, and writes that into the move.
func (t *Torso) hold(a Animation, body *Solid, done map[int]bool) (Holding, error) {
	act, err := t.m.act(a)
	if err != nil || act.seconds <= 0 {
		return Holding{}, err
	}
	looks := min(40, max(8, int(act.seconds*15)))
	seen := make([]Glance, looks+1)
	for i := range seen {
		seen[i] = t.glance(&act, act.seconds*float64(i)/float64(looks))
	}
	best, least := Holding{}, math.Inf(1)
	for out := 0.0; out <= 60; out += 5 {
		for open := 0.0; open <= 60; open += 10 {
			for lift := 0.0; lift <= 40; lift += 10 {
				h := Holding{out, open, lift}
				price := (out*out + 0.6*open*open + lift*lift) / 900
				if price >= least {
					continue
				}
				worst, sum := 0.0, 0.0
				for i := range seen {
					d := max(0, t.deep(&seen[i], body, h)-handSinks)
					worst, sum = max(worst, d), sum+d
				}
				// A centimetre too deep all the time is worth some degrees, and so is the worst of it
				price += 40*sum/float64(len(seen)) + 15*worst
				if price < least {
					best, least = h, price
				}
			}
		}
	}
	if best == (Holding{}) {
		return best, nil
	}
	for k, side := range bothSides {
		upper, fore := t.bones.index["upperarm"+side], t.bones.index["lowerarm"+side]
		for _, c := range a.Channels {
			if c.Target.Node == nil || *c.Target.Node != upper || c.Target.Path != "rotation" {
				continue
			}
			s := a.Samplers[c.Sampler]
			if done[s.Output] {
				return best, errors.New("its keys are shared with another move")
			}
			done[s.Output] = true
			keys := act.turns[upper]
			fresh := make([]float64, 0, len(keys.values))
			for i, at := range keys.times {
				g := t.glance(&act, at)
				above := Joint{turn: quat{0, 0, 0, 1}}
				if up := t.bones.above[upper]; up >= 0 {
					above = t.bones.joint(up, &act, at)
				}
				was := quat(keys.values[i*4 : i*4+4]).whole()
				along := above.turn.then(was).turn(t.bones.rest[fore].at)
				q := above.turn.back().then(best.turn(k, hangs(along), g.front)).then(above.turn).then(was).whole()
				if n := len(fresh); n >= 4 && q[0]*fresh[n-4]+q[1]*fresh[n-3]+q[2]*fresh[n-2]+q[3]*fresh[n-1] < 0 {
					q = quat{-q[0], -q[1], -q[2], -q[3]}
				}
				fresh = append(fresh, q[:]...)
			}
			if err := t.m.putNumbers(s.Output, fresh); err != nil {
				return best, err
			}
		}
	}
	return best, nil
}
