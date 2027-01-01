package main

import (
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"math"
	"slices"
	"strings"
)

// Two turns this close look the same: about a hundredth of a degree, and a tenth of a millimetre
const (
	sameTurn  = 1e-4
	samePlace = 1e-4
)

// Options say how small a model has to get.
type Options struct {
	Moves   []string // the moves to keep, all of them when empty
	Size    int      // the longest side of a picture, in dots
	Quality int      // of the JPEG pictures, 1 to 100

	model *Model // pieces that were read and thinned out already, instead of a file
}

// pack writes the model again with only what a game needs, in plain glTF any loader can read.
func pack(raw []byte, o Options) ([]byte, error) {
	m, pieces := o.model, o.model != nil
	if !pieces {
		var err error
		if m, err = readModel(raw); err != nil {
			return nil, err
		}
	}
	w := &Writer{}
	rest := map[string]any{}
	for k, v := range m.rest {
		rest[k] = v
	}
	if err := errors.Join(m.lineSleeves(rest), m.packMeshes(w, rest, pieces), m.packSkins(w, rest), m.packMoves(w, rest, o.Moves), m.packPictures(w, rest, o)); err != nil {
		return nil, err
	}
	return w.finish(rest)
}

func list(rest map[string]any, key string) ([]map[string]any, error) {
	raw, ok := rest[key].(json.RawMessage)
	if !ok {
		return nil, nil
	}
	var out []map[string]any
	if err := json.Unmarshal(raw, &out); err != nil {
		return nil, fmt.Errorf("its %s can't be read: %w", key, err)
	}
	return out, nil
}

func (m *Model) packMeshes(w *Writer, rest map[string]any, pieces bool) error {
	meshes, err := list(rest, "meshes")
	if err != nil {
		return err
	}
	moved := map[int]int{}
	corner := func(key string, i int) (int, error) {
		if to, ok := moved[i]; ok {
			return to, nil
		}
		a, data, err := m.packed(i)
		if err != nil {
			return 0, err
		}
		target := forCorners
		switch {
		case key == "indices":
			target = forIndices
			if a.ComponentType == kindUint32 && a.Type == "SCALAR" {
				a, data = shortIndices(a, data)
			}
		case strings.HasPrefix(key, "TEXCOORD") && a.ComponentType == kindFloat32 && a.Type == "VEC2":
			a, data = shortUVs(a, data)
		case key == "COLOR_0" && pieces:
			a, data = shortColours(a, data)
		}
		moved[i] = w.values(a, data, target)
		return moved[i], nil
	}
	for _, mesh := range meshes {
		pieces, _ := mesh["primitives"].([]any)
		for _, piece := range pieces {
			p, _ := piece.(map[string]any)
			if p["extensions"] != nil {
				return errors.New("its mesh is compressed. Export it without compression")
			}
			attributes, _ := p["attributes"].(map[string]any)
			groups := []map[string]any{attributes}
			if targets, ok := p["targets"].([]any); ok {
				for _, t := range targets {
					if g, ok := t.(map[string]any); ok {
						groups = append(groups, g)
					}
				}
			}
			for _, g := range groups {
				for _, key := range slices.Sorted(maps.Keys(g)) {
					i, ok := g[key].(float64)
					if !ok {
						return fmt.Errorf("its %s can't be read", key)
					}
					if g[key], err = corner(key, int(i)); err != nil {
						return err
					}
				}
			}
			if i, ok := p["indices"].(float64); ok {
				if p["indices"], err = corner("indices", int(i)); err != nil {
					return err
				}
			}
		}
	}
	if meshes != nil {
		rest["meshes"] = meshes
	}
	return nil
}

func shortIndices(a Accessor, data []byte) (Accessor, []byte) {
	out := make([]byte, 0, len(data)/2)
	for k := range a.Count {
		i := binary.LittleEndian.Uint32(data[k*4:])
		if i >= 65535 {
			return a, data
		}
		out = binary.LittleEndian.AppendUint16(out, uint16(i))
	}
	a.ComponentType = kindUint16
	return a, out
}

// shortUVs halves the places on the picture. Ones that run past its edges have to stay as they are.
func shortUVs(a Accessor, data []byte) (Accessor, []byte) {
	out := make([]byte, 0, len(data)/2)
	for k := range a.Count * 2 {
		x := float64(math.Float32frombits(binary.LittleEndian.Uint32(data[k*4:])))
		if !(x >= 0 && x <= 1) {
			return a, data
		}
		out = binary.LittleEndian.AppendUint16(out, uint16(math.Round(x*65535)))
	}
	a.ComponentType, a.Normalized, a.Min, a.Max = kindUint16, true, nil, nil
	return a, out
}

func (m *Model) packSkins(w *Writer, rest map[string]any) error {
	skins, err := list(rest, "skins")
	if err != nil || skins == nil {
		return err
	}
	for _, s := range skins {
		i, ok := s["inverseBindMatrices"].(float64)
		if !ok {
			continue
		}
		a, data, err := m.packed(int(i))
		if err != nil {
			return err
		}
		s["inverseBindMatrices"] = w.values(a, data, 0)
	}
	rest["skins"] = skins
	return nil
}

func (m *Model) packMoves(w *Writer, rest map[string]any, wanted []string) error {
	var names []string
	for _, a := range m.animations {
		names = append(names, a.Name)
	}
	for _, want := range wanted {
		if !slices.Contains(names, want) {
			return fmt.Errorf("it has no move called %s. It has %s", want, strings.Join(names, ", "))
		}
	}
	var kept []Animation
	for _, a := range m.animations {
		if len(wanted) > 0 && !slices.Contains(wanted, a.Name) {
			continue
		}
		small, err := m.packMove(w, a)
		if err != nil {
			return fmt.Errorf("the move %s: %w", a.Name, err)
		}
		kept = append(kept, small)
	}
	if len(kept) > 0 {
		rest["animations"] = kept
	}
	return nil
}

func (m *Model) packMove(w *Writer, a Animation) (Animation, error) {
	out := Animation{Name: a.Name, Extras: a.Extras}
	type track struct {
		channel       Channel
		times, values []float64
		wide          int
		how           string
		resting       bool
	}
	var tracks []track
	var long float64
	for _, c := range a.Channels {
		if c.Target.Node == nil || *c.Target.Node < 0 || *c.Target.Node >= len(m.nodes) || c.Sampler < 0 || c.Sampler >= len(a.Samplers) {
			continue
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
		t := track{channel: c, times: times, values: values, wide: wide, how: s.Interpolation}
		if t.how != "CUBICSPLINE" && c.Target.Path != "weights" {
			if len(values) != len(times)*wide {
				return out, errors.New("its keys and its times don't match")
			}
			still := steady(values, wide, c.Target.Path == "rotation")
			if still && len(times) > 2 {
				t.times = []float64{times[0], times[len(times)-1]}
				t.values = slices.Concat(values[:wide], values[:wide])
			}
			t.resting = still && near(values[:wide], m.nodes[*c.Target.Node].at(c.Target.Path), c.Target.Path == "rotation")
		}
		long = math.Max(long, times[len(times)-1])
		tracks = append(tracks, t)
	}
	// A bone that stays where it rests needs no keys, as long as another one still says how long the move is
	keepsTime := slices.ContainsFunc(tracks, func(t track) bool { return !t.resting && t.times[len(t.times)-1] >= long })
	for _, t := range tracks {
		if t.resting && (keepsTime || t.times[len(t.times)-1] < long) {
			continue
		}
		keepsTime = true
		kind := "VEC3"
		output := Accessor{ComponentType: kindFloat32, Count: len(t.values) / t.wide}
		var data []byte
		switch t.channel.Target.Path {
		case "rotation":
			kind = "VEC4"
			if t.how != "CUBICSPLINE" {
				output.ComponentType, output.Normalized = kindInt16, true
				for _, x := range t.values {
					data = binary.LittleEndian.AppendUint16(data, uint16(int16(math.Round(math.Min(1, math.Max(-1, x))*32767))))
				}
			}
		case "weights":
			kind, output.Count = "SCALAR", len(t.values)
		}
		if data == nil {
			data = floats(t.values)
		}
		output.Type = kind
		input := Accessor{ComponentType: kindFloat32, Count: len(t.times), Type: "SCALAR", Min: []float64{t.times[0]}, Max: []float64{t.times[len(t.times)-1]}}
		out.Samplers = append(out.Samplers, Sampler{Input: w.keys(input, floats(t.times)), Output: w.keys(output, data), Interpolation: t.how})
		t.channel.Sampler = len(out.Samplers) - 1
		out.Channels = append(out.Channels, t.channel)
	}
	if len(out.Channels) == 0 {
		return out, errors.New("nothing in it moves")
	}
	return out, nil
}

// at is where a node rests, for one kind of movement.
func (n Node) at(path string) []float64 {
	switch {
	case path == "rotation" && len(n.Rotation) == 4:
		return n.Rotation
	case path == "rotation":
		return []float64{0, 0, 0, 1}
	case path == "translation" && len(n.Translation) == 3:
		return n.Translation
	case path == "translation":
		return []float64{0, 0, 0}
	case path == "scale" && len(n.Scale) == 3:
		return n.Scale
	case path == "scale":
		return []float64{1, 1, 1}
	}
	return nil
}

// near compares two places, or two turns. A turn and its negative are the same turn.
func near(a, b []float64, turn bool) bool {
	if len(a) != len(b) {
		return false
	}
	side, most := 1.0, samePlace
	if turn {
		most = sameTurn
		var dot float64
		for k := range a {
			dot += a[k] * b[k]
		}
		if dot < 0 {
			side = -1
		}
	}
	for k := range a {
		if math.Abs(a[k]-side*b[k]) > most {
			return false
		}
	}
	return true
}

func steady(values []float64, wide int, turn bool) bool {
	for k := wide; k < len(values); k += wide {
		if !near(values[:wide], values[k:k+wide], turn) {
			return false
		}
	}
	return true
}

func floats(values []float64) []byte {
	out := make([]byte, 0, len(values)*4)
	for _, x := range values {
		out = binary.LittleEndian.AppendUint32(out, math.Float32bits(float32(x)))
	}
	return out
}

func (m *Model) packPictures(w *Writer, rest map[string]any, o Options) error {
	uses, err := m.pictureUses()
	if err != nil {
		return err
	}
	var out []Image
	for i, img := range m.images {
		if img.BufferView == nil {
			return errors.New("one of its pictures is in another file. Export it as one .glb")
		}
		raw, err := m.view(*img.BufferView)
		if err != nil {
			return err
		}
		data, kind, err := repaint(raw, img.MimeType, o.Size, o.Quality, uses[i])
		if err != nil {
			return err
		}
		view := w.put(data, 0)
		out = append(out, Image{Name: img.Name, MimeType: kind, BufferView: &view})
	}
	if out != nil {
		rest["images"] = out
	}
	return nil
}

// lineSleeves shows the inside of the clothes too. Ready-made arms come out of sleeves that are open,
// and without this one looks straight through them.
func (m *Model) lineSleeves(rest map[string]any) error {
	materials, err := list(rest, "materials")
	if err != nil {
		return err
	}
	named := func(name string) int {
		return slices.IndexFunc(materials, func(mat map[string]any) bool { return mat["name"] == name })
	}
	if body := named("body"); body >= 0 && named("arms") >= 0 {
		materials[body]["doubleSided"] = true
		rest["materials"] = materials
	}
	return nil
}

// pictureUses works out from the materials what each picture is for.
func (m *Model) pictureUses() (map[int]pictureUse, error) {
	type ref struct {
		Index int `json:"index"`
	}
	var textures []struct {
		Source *int `json:"source"`
	}
	var materials []struct {
		Normal    *ref   `json:"normalTexture"`
		Occlusion *ref   `json:"occlusionTexture"`
		Alpha     string `json:"alphaMode"`
		PBR       struct {
			Colour *ref `json:"baseColorTexture"`
			Rough  *ref `json:"metallicRoughnessTexture"`
		} `json:"pbrMetallicRoughness"`
	}
	for key, into := range map[string]any{"textures": &textures, "materials": &materials} {
		if raw, ok := m.rest[key]; ok {
			if err := json.Unmarshal(raw, into); err != nil {
				return nil, fmt.Errorf("its %s can't be read: %w", key, err)
			}
		}
	}
	uses := map[int]pictureUse{}
	mark := func(r *ref, use pictureUse) {
		if r != nil && r.Index >= 0 && r.Index < len(textures) && textures[r.Index].Source != nil {
			uses[*textures[r.Index].Source] = use
		}
	}
	for _, mat := range materials {
		mark(mat.Occlusion, useData)
		mark(mat.PBR.Rough, useData)
		mark(mat.Normal, useNormal)
		if mat.Alpha == "MASK" || mat.Alpha == "BLEND" {
			mark(mat.PBR.Colour, useHoles)
		}
	}
	return uses, nil
}
