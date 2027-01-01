package main

import (
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
)

// The cut ends are small, so their picture is too
const cutPicture = 256

// Cut is what a model comes apart into when something blows it up, as the scene of its file tells it.
type Cut struct {
	Inside string `json:"inside"`
	Pieces []struct {
		Name   string   `json:"name"`
		Bone   string   `json:"bone"`
		Meshes []string `json:"meshes"`
		Kilos  float64  `json:"kilos"`
	} `json:"pieces"`
}

// cut reads the pieces of a file. A whole model has none.
func (m *Model) cut() (Cut, error) {
	var scenes []struct {
		Extras json.RawMessage `json:"extras"`
	}
	var c Cut
	if raw, ok := m.rest["scenes"]; ok {
		if err := json.Unmarshal(raw, &scenes); err != nil {
			return c, fmt.Errorf("its scenes can't be read: %w", err)
		}
	}
	shown := 0
	if raw, ok := m.rest["scene"]; ok {
		if err := json.Unmarshal(raw, &shown); err != nil {
			return c, fmt.Errorf("the scene it shows can't be read: %w", err)
		}
	}
	if shown < 0 || shown >= len(scenes) || len(scenes[shown].Extras) == 0 {
		return c, nil
	}
	notes := scenes[shown].Extras
	var about struct {
		Pieces json.RawMessage `json:"pieces"`
	}
	// Anything may stand in a scene's notes, so only a list called pieces is taken for one
	if json.Unmarshal(notes, &about) != nil || !strings.HasPrefix(strings.TrimSpace(string(about.Pieces)), "[") {
		return c, nil
	}
	if err := json.Unmarshal(notes, &c); err != nil {
		return c, fmt.Errorf("its pieces can't be read: %w", err)
	}
	return c, nil
}

// whole says what's wrong with a piece a game couldn't throw: one with no skin of its own, or no bone to start from.
func (m *Model) whole(c Cut) error {
	var meshes, nodes []struct {
		Name string `json:"name"`
	}
	for key, into := range map[string]any{"meshes": &meshes, "nodes": &nodes} {
		if raw, ok := m.rest[key]; ok {
			if err := json.Unmarshal(raw, into); err != nil {
				return fmt.Errorf("its %s can't be read: %w", key, err)
			}
		}
	}
	skin, bones := map[string]bool{}, map[string]bool{}
	for _, mesh := range meshes {
		skin[mesh.Name] = true
	}
	for _, n := range nodes {
		bones[n.Name] = true
	}
	for _, p := range c.Pieces {
		if !slices.ContainsFunc(p.Meshes, func(name string) bool { return skin[name] }) {
			return fmt.Errorf("its piece %s has nothing in it", p.Name)
		}
		if !bones[p.Bone] {
			return fmt.Errorf("its piece %s hangs on %q, and there's no such bone", p.Name, p.Bone)
		}
	}
	return nil
}

func piecesFile(out string) string { return strings.TrimSuffix(out, filepath.Ext(out)) + "-pieces.glb" }

// pieces cuts the very model a game gets, so the pieces fit it corner for corner.
func (l Lathe) pieces(name, model string) ([]byte, error) {
	cutter := filepath.Join(l.repo(), "out", "explode")
	at, err := l.result(name)
	if err != nil {
		return nil, err
	}
	own := filepath.Join(filepath.Dir(at), name+"-pieces.glb")
	if missing(cutter) || missing(own) {
		// Its first cut builds the cutter too. It may end badly and still have cut
		if err := l.run("./bloodlathe", "explode", name); missing(cutter) || missing(own) {
			return nil, uncut(err)
		}
	}
	raw, err := os.ReadFile(own)
	if err != nil {
		return nil, err
	}
	m, err := readModel(raw)
	if err != nil {
		return nil, fmt.Errorf("%s: %w", own, err)
	}
	first, err := m.cut()
	if err != nil {
		return nil, fmt.Errorf("%s: %w", own, err)
	}
	kilos := 0.0
	for _, p := range first.Pieces {
		kilos += p.Kilos
	}
	order := []string{model, "", fmt.Sprintf("picture=%d", cutPicture)}
	if first.Inside == "steel" {
		order = append(order, "inside=steel")
	}
	if kilos > 0 {
		order = append(order, fmt.Sprintf("kilos=%.0f", kilos))
	}
	dir, err := os.MkdirTemp("", "artery-pieces-")
	if err != nil {
		return nil, err
	}
	defer os.RemoveAll(dir)
	order[1] = filepath.Join(dir, "pieces.glb")
	err = l.run(cutter, order...)
	var ended *exec.ExitError
	if errors.As(err, &ended) && ended.ExitCode() == 2 && !missing(order[1]) {
		fmt.Println("The pieces are there, but something about them isn't right. The lines above say what")
	} else if err != nil || missing(order[1]) {
		return nil, uncut(err)
	}
	return os.ReadFile(order[1])
}

func uncut(err error) error {
	if err == nil {
		err = errors.New("Bloodlathe wrote nothing. The lines above may say why")
	}
	return fmt.Errorf("it couldn't be cut into pieces: %w", err)
}

func missing(file string) bool {
	_, err := os.Stat(file)
	return err != nil
}

// packPieces leaves out every picture the model itself has already. The game paints the pieces with those.
func packPieces(raw, model []byte, o Options) ([]byte, error) {
	m, err := readModel(raw)
	if err != nil {
		return nil, err
	}
	if c, err := m.cut(); err != nil {
		return nil, err
	} else if len(c.Pieces) == 0 {
		return nil, errors.New("there are no pieces in it")
	} else if err := m.whole(c); err != nil {
		return nil, err
	}
	whole, err := readModel(model)
	if err != nil {
		return nil, err
	}
	if err := m.borrow(whole); err != nil {
		return nil, err
	}
	return pack(nil, Options{Size: cutPicture, Quality: o.Quality, model: m})
}

// borrow empties the materials another model has under the same name, and drops the pictures nothing shows any more.
func (m *Model) borrow(from *Model) error {
	read := func(m *Model, key string) (out []map[string]any, err error) {
		if raw, ok := m.rest[key]; ok {
			if err = json.Unmarshal(raw, &out); err != nil {
				return nil, fmt.Errorf("its %s can't be read: %w", key, err)
			}
		}
		return out, nil
	}
	theirs, err := read(from, "materials")
	if err != nil {
		return err
	}
	materials, err := read(m, "materials")
	if err != nil {
		return err
	}
	textures, err := read(m, "textures")
	if err != nil {
		return err
	}
	// A number in a file may be anything, so it's looked at before it's used to count with
	entry := func(v any, n int) (int, bool) {
		at, ok := v.(float64)
		if !ok || !(at >= 0 && at < float64(n)) || at != math.Trunc(at) {
			return 0, false
		}
		return int(at), true
	}
	known := map[string]bool{}
	for _, mat := range theirs {
		if name, ok := mat["name"].(string); ok && name != "" {
			known[name] = true
		}
	}
	for i, mat := range materials {
		if name, ok := mat["name"].(string); ok && known[name] {
			materials[i] = map[string]any{"name": name}
		}
	}

	var keptTextures []map[string]any
	var keptImages []Image
	newTexture, newImage := map[int]int{}, map[int]int{}
	var bad error
	var visit func(any)
	visit = func(v any) {
		switch v := v.(type) {
		case []any:
			for _, x := range v {
				visit(x)
			}
		case map[string]any:
			for key, x := range v {
				info, ok := x.(map[string]any)
				if !ok || !strings.HasSuffix(key, "Texture") {
					visit(x)
					continue
				}
				at, ok := entry(info["index"], len(textures))
				if !ok {
					bad = errors.New("one of its materials shows a picture that isn't there")
					return
				}
				if _, ok := newTexture[at]; !ok {
					t := textures[at]
					if source, ok := t["source"]; ok {
						src, ok := entry(source, len(m.images))
						if !ok {
							bad = errors.New("one of its pictures isn't there")
							return
						}
						if _, ok := newImage[src]; !ok {
							newImage[src] = len(keptImages)
							keptImages = append(keptImages, m.images[src])
						}
						t["source"] = newImage[src]
					}
					newTexture[at] = len(keptTextures)
					keptTextures = append(keptTextures, t)
				}
				info["index"] = newTexture[at]
			}
		}
	}
	for _, mat := range materials {
		visit(mat)
	}
	if bad != nil {
		return bad
	}
	m.images = keptImages
	for key, list := range map[string][]map[string]any{"materials": materials, "textures": keptTextures} {
		if len(list) == 0 {
			delete(m.rest, key)
			continue
		}
		raw, err := json.Marshal(list)
		if err != nil {
			return err
		}
		m.rest[key] = raw
	}
	return nil
}

// shortColours stores the blood around the cuts in a byte each. The fourth is there to fill up, and says it's solid.
func shortColours(a Accessor, data []byte) (Accessor, []byte) {
	if a.ComponentType != kindFloat32 || a.Type != "VEC3" {
		return a, data
	}
	out := make([]byte, 0, a.Count*4)
	for k := range a.Count {
		for c := range 3 {
			x := float64(math.Float32frombits(binary.LittleEndian.Uint32(data[k*12+c*4:])))
			if !(x >= 0 && x <= 1) {
				return a, data
			}
			out = append(out, byte(math.Round(x*255)))
		}
		out = append(out, 255)
	}
	a.ComponentType, a.Type, a.Normalized, a.Min, a.Max = kindUint8, "VEC4", true, nil, nil
	return a, out
}
