package main

import (
	"bytes"
	"encoding/binary"
	"encoding/json"
	"image"
	"image/color"
	"image/png"
	"math"
	"math/rand"
	"slices"
	"strings"
	"testing"
)

func bytesOf[T any](values ...T) []byte {
	var b bytes.Buffer
	if err := binary.Write(&b, binary.LittleEndian, values); err != nil {
		panic(err)
	}
	return b.Bytes()
}

func painted(w, h int, at func(x, y int) color.NRGBA) []byte {
	p := image.NewNRGBA(image.Rect(0, 0, w, h))
	for y := range h {
		for x := range w {
			p.SetNRGBA(x, y, at(x, y))
		}
	}
	var b bytes.Buffer
	if err := png.Encode(&b, p); err != nil {
		panic(err)
	}
	return b.Bytes()
}

// sample is a square with two bones and two moves, as another tool might write it.
func sample(change func(map[string]any)) []byte {
	var bin []byte
	views, accessors := []map[string]any{}, []map[string]any{}
	view := func(data []byte) int {
		for len(bin)%4 != 0 {
			bin = append(bin, 0)
		}
		views = append(views, map[string]any{"buffer": 0, "byteOffset": len(bin), "byteLength": len(data)})
		bin = append(bin, data...)
		return len(views) - 1
	}
	add := func(data []byte, kind int, shape string, count int, more map[string]any) int {
		a := map[string]any{"bufferView": view(data), "componentType": kind, "type": shape, "count": count}
		for k, v := range more {
			a[k] = v
		}
		accessors = append(accessors, a)
		return len(accessors) - 1
	}
	// Places and normals share one view, with the two taking turns
	both := view(bytesOf[float32](0, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, 1, 1, 1, 0, 0, 0, 1, 0, 1, 0, 0, 0, 1))
	views[both]["byteStride"] = 24
	for _, offset := range []int{0, 12} {
		accessors = append(accessors, map[string]any{"bufferView": both, "byteOffset": offset, "componentType": kindFloat32, "type": "VEC3", "count": 4})
	}
	uv := add(bytesOf[float32](0, 0, 1, 0, 1, 1, 0, 0.25), kindFloat32, "VEC2", 4, nil)
	index := add(bytesOf[uint32](0, 1, 2, 0, 2, 3), kindUint32, "SCALAR", 6, nil)
	inverse := add(make([]byte, 128), kindFloat32, "MAT4", 2, nil)
	times := add(bytesOf[float32](0, 0.5, 1), kindFloat32, "SCALAR", 3, map[string]any{"min": []float64{0}, "max": []float64{1}})
	bend := add(bytesOf[float32](0, 0, 0, 1, 0.6, 0, 0, 0.8, 0, 0, 0, 1), kindFloat32, "VEC4", 3, nil)
	// The same turn twice, once written as its negative
	held := add(bytesOf[float32](0, 0.6, 0, 0.8, 0, -0.6, 0, -0.8, 0, 0.6, 0, 0.8), kindFloat32, "VEC4", 3, nil)
	rest := add(bytesOf[float32](0, 1, 0, 0, 1, 0, 0, 1, 0), kindFloat32, "VEC3", 3, nil)
	colour := view(painted(64, 64, func(x, y int) color.NRGBA { return color.NRGBA{uint8(x * 4), uint8(y * 4), 90, 128} }))
	normal := view(painted(64, 64, func(x, y int) color.NRGBA { return color.NRGBA{uint8(100 + x), uint8(100 + y), 250, 255} }))
	rough := view(painted(64, 64, func(x, y int) color.NRGBA { return color.NRGBA{200, uint8(x * 3), 10, 255} }))

	move := func(name string, outputs map[string]int) map[string]any {
		var samplers, channels []map[string]any
		for i, key := range []string{"bend", "held", "rest"} {
			out, ok := outputs[key]
			if !ok {
				continue
			}
			path := "rotation"
			if key == "rest" {
				path = "translation"
			}
			samplers = append(samplers, map[string]any{"input": times, "output": out})
			channels = append(channels, map[string]any{"sampler": len(samplers) - 1, "target": map[string]any{"node": min(i, 1), "path": path}})
		}
		return map[string]any{"name": name, "samplers": samplers, "channels": channels, "extras": map[string]any{"loop": false, "hits": []float64{0.5}}}
	}
	words := map[string]any{
		"asset": map[string]any{"version": "2.0"}, "scene": 0, "scenes": []any{map[string]any{"nodes": []int{0, 2}}},
		"nodes":  []any{map[string]any{"name": "root", "children": []int{1}}, map[string]any{"name": "arm", "translation": []float64{0, 1, 0}}, map[string]any{"name": "body", "mesh": 0, "skin": 0}},
		"skins":  []any{map[string]any{"joints": []int{0, 1}, "inverseBindMatrices": inverse}},
		"meshes": []any{map[string]any{"primitives": []any{map[string]any{"attributes": map[string]any{"POSITION": 0, "NORMAL": 1, "TEXCOORD_0": uv}, "indices": index, "material": 0}}}},
		"materials": []any{map[string]any{"normalTexture": map[string]any{"index": 1}, "occlusionTexture": map[string]any{"index": 2},
			"pbrMetallicRoughness": map[string]any{"baseColorTexture": map[string]any{"index": 0}, "metallicRoughnessTexture": map[string]any{"index": 2}}}},
		"textures":   []any{map[string]any{"source": 0}, map[string]any{"source": 1}, map[string]any{"source": 2}},
		"images":     []any{map[string]any{"bufferView": colour, "mimeType": "image/png"}, map[string]any{"bufferView": normal, "mimeType": "image/png"}, map[string]any{"bufferView": rough, "mimeType": "image/png"}},
		"animations": []any{move("Swing", map[string]int{"bend": bend, "held": held, "rest": rest}), move("Still", map[string]int{"rest": rest})},
		"accessors":  accessors, "bufferViews": views,
	}
	words["buffers"] = []any{map[string]any{"byteLength": len(bin)}}
	if change != nil {
		change(words)
	}
	text, err := json.Marshal(words)
	if err != nil {
		panic(err)
	}
	for len(text)%4 != 0 {
		text = append(text, ' ')
	}
	for len(bin)%4 != 0 {
		bin = append(bin, 0)
	}
	return slices.Concat(bytesOf(uint32(0x46546c67), 2, uint32(28+len(text)+len(bin)), uint32(len(text)), 0x4e4f534a), text, bytesOf(uint32(len(bin)), 0x004e4942), bin)
}

var usual = Options{Size: 32, Quality: 86}

func packed(t *testing.T, raw []byte, o Options) *Model {
	t.Helper()
	small, err := pack(raw, o)
	if err != nil {
		t.Fatal(err)
	}
	if int(binary.LittleEndian.Uint32(small[8:])) != len(small) {
		t.Fatal("the file doesn't say its own length")
	}
	m, err := readModel(small)
	if err != nil {
		t.Fatal(err)
	}
	for i, v := range m.views {
		if v.ByteOffset%4 != 0 {
			t.Fatalf("view %d starts at %d, which graphics chips refuse", i, v.ByteOffset)
		}
	}
	return m
}

func values(t *testing.T, m *Model, i int) []float64 {
	t.Helper()
	v, _, err := m.numbers(i)
	if err != nil {
		t.Fatal(err)
	}
	return v
}

func same(a, b []float64, most float64) bool {
	return slices.EqualFunc(a, b, func(x, y float64) bool { return math.Abs(x-y) <= most })
}

func TestTheShapeStaysTheSame(t *testing.T) {
	m := packed(t, sample(nil), usual)
	var meshes []struct {
		Primitives []struct {
			Attributes map[string]int
			Indices    int
		}
	}
	if err := json.Unmarshal(m.rest["meshes"], &meshes); err != nil {
		t.Fatal(err)
	}
	p := meshes[0].Primitives[0]
	if got := values(t, m, p.Attributes["POSITION"]); !same(got, []float64{0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0}, 0) {
		t.Fatalf("corners moved: %v", got)
	}
	if got := values(t, m, p.Attributes["NORMAL"]); !same(got, []float64{0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1}, 0) {
		t.Fatalf("normals changed: %v", got)
	}
	if got := values(t, m, p.Attributes["TEXCOORD_0"]); !same(got, []float64{0, 0, 1, 0, 1, 1, 0, 0.25}, 1e-5) {
		t.Fatalf("the picture slid: %v", got)
	}
	if got := values(t, m, p.Indices); !same(got, []float64{0, 1, 2, 0, 2, 3}, 0) || m.accessors[p.Indices].ComponentType != kindUint16 {
		t.Fatalf("triangles changed: %v", got)
	}
}

func TestPicturesPastTheirEdgeKeepTheirPlaces(t *testing.T) {
	raw := bytesOf[float32](0, 0, 1.5, 0)
	a, data := shortUVs(Accessor{ComponentType: kindFloat32, Count: 2, Type: "VEC2"}, raw)
	if a.ComponentType != kindFloat32 || !bytes.Equal(data, raw) {
		t.Fatal("a repeating picture was squeezed")
	}
}

func TestAMoveKeepsItsLengthAndItsBlows(t *testing.T) {
	m := packed(t, sample(nil), Options{Moves: []string{"Swing"}, Size: 32, Quality: 86})
	if len(m.animations) != 1 {
		t.Fatalf("%d moves were kept", len(m.animations))
	}
	a := m.animations[0]
	if len(a.Channels) != 2 {
		t.Fatalf("%d tracks, when one of the three only repeats where the bone rests", len(a.Channels))
	}
	swing, held := a.Samplers[0], a.Samplers[1]
	if got := values(t, m, swing.Output); !same(got, []float64{0, 0, 0, 1, 0.6, 0, 0, 0.8, 0, 0, 0, 1}, 1e-4) {
		t.Fatalf("the arm bends differently: %v", got)
	}
	if got := values(t, m, held.Output); !same(got, []float64{0, 0.6, 0, 0.8, 0, 0.6, 0, 0.8}, 1e-4) {
		t.Fatalf("a held turn should be two keys: %v", got)
	}
	if got := values(t, m, held.Input); !same(got, []float64{0, 1}, 0) {
		t.Fatalf("a held turn lost its time: %v", got)
	}
	if !strings.Contains(string(a.Extras), `"hits":[0.5]`) {
		t.Fatalf("its blows are gone: %s", a.Extras)
	}
}

func TestAMoveThatStandsStillStillLasts(t *testing.T) {
	m := packed(t, sample(nil), Options{Moves: []string{"Still"}, Size: 32, Quality: 86})
	a := m.animations[0]
	if len(a.Channels) != 1 || !same(values(t, m, a.Samplers[0].Input), []float64{0, 1}, 0) {
		t.Fatal("a move where nothing moves lost its length")
	}
}

func TestAMissingMoveIsNamed(t *testing.T) {
	_, err := pack(sample(nil), Options{Moves: []string{"Swim"}, Size: 32, Quality: 86})
	if err == nil || !strings.Contains(err.Error(), "Swim") || !strings.Contains(err.Error(), "Swing, Still") {
		t.Fatalf("got %v", err)
	}
}

func TestPicturesShrinkByWhatTheyHold(t *testing.T) {
	m := packed(t, sample(nil), usual)
	for i, want := range []int{32, 32, 16} {
		raw, err := m.view(*m.images[i].BufferView)
		if err != nil {
			t.Fatal(err)
		}
		p, kind, err := image.Decode(bytes.NewReader(raw))
		if err != nil || kind != "jpeg" || m.images[i].MimeType != "image/jpeg" || p.Bounds().Dx() != want {
			t.Fatalf("picture %d: %v %s %v", i, err, kind, p.Bounds())
		}
	}
	// See-through paint stays the file it was
	see := sample(func(w map[string]any) { w["materials"].([]any)[0].(map[string]any)["alphaMode"] = "MASK" })
	if m = packed(t, see, usual); m.images[0].MimeType != "image/png" || m.images[1].MimeType != "image/jpeg" {
		t.Fatal("a leaf lost its holes")
	}
}

func TestAveragingKeepsBrightnessAndDirection(t *testing.T) {
	board := image.NewNRGBA(image.Rect(0, 0, 2, 2))
	for i := range 4 {
		v := uint8(255 * ((i + i/2) % 2))
		board.SetNRGBA(i%2, i/2, color.NRGBA{v, v, v, 255})
	}
	if got := shrink(board, 1, useColour).RGBAAt(0, 0).R; got < 186 || got > 189 {
		t.Fatalf("half black and half white came out as %d, not 188", got)
	}
	if got := shrink(board, 1, useData).RGBAAt(0, 0).R; got < 127 || got > 128 {
		t.Fatalf("plain numbers came out as %d, not 128", got)
	}
	bumps := image.NewNRGBA(image.Rect(0, 0, 2, 1))
	bumps.SetNRGBA(0, 0, color.NRGBA{217, 128, 217, 255})
	bumps.SetNRGBA(1, 0, color.NRGBA{38, 128, 217, 255})
	if c := shrink(bumps, 1, useNormal).RGBAAt(0, 0); c.B < 254 {
		t.Fatalf("two slopes should average to one that points straight out: %v", c)
	}
	wide := shrink(image.NewNRGBA(image.Rect(0, 0, 300, 100)), 64, useColour).Bounds()
	if wide.Dx() != 64 || wide.Dy() != 21 {
		t.Fatalf("a wide picture became %v", wide)
	}
}

func TestEveryRowOfAPictureCounts(t *testing.T) {
	// 10 rows into 4, so rows are shared between neighbours
	raw := painted(6, 10, func(x, y int) color.NRGBA { return color.NRGBA{uint8(y * 20), uint8(x * 30), 0, 255} })
	src, err := decode(bytes.NewReader(raw))
	if err != nil {
		t.Fatal(err)
	}
	small := shrink(src, 4, useData)
	// 2.5 rows each: 0, 20 and half of 40 come to 16 and so on down
	for y, want := range []uint8{16, 64, 116, 164} {
		if got := small.RGBAAt(0, y).R; got != want {
			t.Errorf("row %d is %d, not %d", y, got, want)
		}
	}
}

func TestFilesItCantReadSayWhy(t *testing.T) {
	for want, change := range map[string]func(map[string]any){
		"KHR_draco": func(w map[string]any) { w["extensionsRequired"] = []string{"KHR_draco_mesh_compression"} },
		"one .glb":  func(w map[string]any) { w["buffers"] = []any{map[string]any{"byteLength": 4, "uri": "body.bin"}} },
		"sparse":    func(w map[string]any) { w["accessors"].([]map[string]any)[0]["sparse"] = map[string]any{"count": 1} },
	} {
		if _, err := pack(sample(change), usual); err == nil || !strings.Contains(err.Error(), want) {
			t.Errorf("%s: got %v", want, err)
		}
	}
	if _, err := pack([]byte("not a model, just some words"), usual); err == nil {
		t.Error("words were read as a model")
	}
}

func TestBrokenFilesNeverCrashIt(t *testing.T) {
	good := sample(nil)
	words := 20 + int(binary.LittleEndian.Uint32(good[12:]))
	dice := rand.New(rand.NewSource(7))
	for range 1500 {
		bad := slices.Clone(good)
		for range 1 + dice.Intn(3) {
			if dice.Intn(2) == 0 { // a wrong number in the description does the most harm
				at := 20 + dice.Intn(words-20)
				if bad[at] >= '0' && bad[at] <= '9' {
					bad[at] = byte('0' + dice.Intn(10))
				}
			} else {
				bad[dice.Intn(len(bad))] = byte(dice.Intn(256))
			}
		}
		if dice.Intn(4) == 0 {
			bad = bad[:dice.Intn(len(bad))]
		}
		pack(bad, Options{Size: 8, Quality: 50})
		summary(bad)
	}
}

func TestPicturePlacesOfTheWrongShapeDontCrashIt(t *testing.T) {
	for _, shape := range []string{"SCALAR", "VEC3", "VEC4"} {
		for _, key := range []string{"TEXCOORD_0", "COLOR_0", "indices"} {
			raw := sample(func(w map[string]any) {
				views, accessors := w["bufferViews"].([]map[string]any), w["accessors"].([]map[string]any)
				kind := kindFloat32
				if key == "indices" {
					kind = kindUint32
				}
				views = append(views, map[string]any{"buffer": 0, "byteOffset": 0, "byteLength": 4 * shapeParts[shape]})
				accessors = append(accessors, map[string]any{"bufferView": len(views) - 1, "componentType": kind, "type": shape, "count": 1})
				w["bufferViews"], w["accessors"] = views, accessors
				piece := w["meshes"].([]any)[0].(map[string]any)["primitives"].([]any)[0].(map[string]any)
				if key == "indices" {
					piece[key] = len(accessors) - 1
				} else {
					piece["attributes"].(map[string]any)[key] = len(accessors) - 1
				}
			})
			pack(raw, Options{Size: 8, Quality: 50})
		}
	}
}

func TestNumbersTooLargeToAddAreRefused(t *testing.T) {
	for name, change := range map[string]func(w map[string]any){
		"view":   func(w map[string]any) { w["bufferViews"].([]map[string]any)[0]["byteOffset"] = math.MaxInt64 - 8 },
		"length": func(w map[string]any) { w["bufferViews"].([]map[string]any)[1]["byteLength"] = math.MaxInt64 },
		"stride": func(w map[string]any) { w["bufferViews"].([]map[string]any)[0]["byteStride"] = math.MaxInt64 / 2 },
		"count":  func(w map[string]any) { w["accessors"].([]map[string]any)[0]["count"] = math.MaxInt64 / 12 },
		"offset": func(w map[string]any) { w["accessors"].([]map[string]any)[0]["byteOffset"] = math.MaxInt64 - 20 },
	} {
		if _, err := pack(sample(change), usual); err == nil {
			t.Errorf("a file with a huge %s was packed", name)
		}
	}
}

func TestEveryCornerStartsOnAMultipleOfFour(t *testing.T) {
	// Three bytes of colour for each of the four corners, as some painting tools write them
	raw := sample(func(w map[string]any) {
		views, accessors := w["bufferViews"].([]map[string]any), w["accessors"].([]map[string]any)
		views = append(views, map[string]any{"buffer": 0, "byteOffset": 3, "byteLength": 12})
		accessors = append(accessors, map[string]any{"bufferView": len(views) - 1, "componentType": kindUint8, "normalized": true, "type": "VEC3", "count": 4})
		w["bufferViews"], w["accessors"] = views, accessors
		w["meshes"].([]any)[0].(map[string]any)["primitives"].([]any)[0].(map[string]any)["attributes"].(map[string]any)["COLOR_0"] = len(accessors) - 1
	})
	before, err := readModel(raw)
	if err != nil {
		t.Fatal(err)
	}
	m := packed(t, raw, usual)
	found := false
	for i, a := range m.accessors {
		if a.ComponentType != kindUint8 || a.Type != "VEC3" {
			continue
		}
		found = true
		if got := m.views[*a.BufferView].ByteStride; got != 4 {
			t.Errorf("colours are %d bytes apart", got)
		}
		if !same(values(t, m, i), values(t, before, len(before.accessors)-1), 1e-9) {
			t.Error("the colours changed")
		}
	}
	if !found {
		t.Fatal("the colours are gone")
	}
}

func TestTheSummaryCounts(t *testing.T) {
	s, err := summary(sample(nil))
	if err != nil || !strings.Contains(s, "2 triangles, 2 bones, 3 pictures, 2 moves") || !strings.Contains(s, "Swing, 1.00 s, lands at 0.50") {
		t.Fatalf("%v\n%s", err, s)
	}
}

func TestCommandsSayWhatIsMissing(t *testing.T) {
	for want, args := range map[string][]string{
		"rigged characters": {}, "there is no bake": {"bake"}, "-out is missing": {"pack", "a.glb"}, "which .glb": {"info"},
		"-size": {"pack", "-out", "b.glb", "-size", "4", "a.glb"}, "-quality": {"pack", "-out", "b.glb", "-quality", "0", "a.glb"}, "name one .glb": {"pack", "-out", "b.glb"},
		"-triangles is": {"slim", "-dir", t.TempDir(), "-out", "b.glb", "-name", "a", "-triangles", "-5"}, "isn't the name of a move": {"slim", "-dir", t.TempDir(), "-out", "b.glb", "-name", "a", "-moves", "../x"},
	} {
		if err := run(args); err == nil || !strings.Contains(err.Error(), want) {
			t.Errorf("%v: got %v", args, err)
		}
	}
}
