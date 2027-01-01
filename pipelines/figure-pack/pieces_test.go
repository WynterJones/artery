package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"
)

// inPieces is the sample after a cutter was at it: two pieces, the paint it had, and a cut end with a picture of its own.
func inPieces(change func(map[string]any)) []byte {
	return sample(func(w map[string]any) {
		mesh := w["meshes"].([]any)[0].(map[string]any)["primitives"].([]any)[0].(map[string]any)
		paint := w["materials"].([]any)[0].(map[string]any)
		paint["name"] = "mail"
		inside := map[string]any{"name": "flesh", "pbrMetallicRoughness": map[string]any{"baseColorTexture": map[string]any{"index": 2}}}
		w["materials"] = []any{paint, inside}
		cut := map[string]any{}
		for k, v := range mesh {
			cut[k] = v
		}
		cut["material"] = 1
		// The other piece is a cut end and nothing else
		w["meshes"] = []any{map[string]any{"name": "arm_mail", "primitives": []any{mesh}}, map[string]any{"name": "arm_cut", "primitives": []any{cut}}, map[string]any{"name": "rest_cut", "primitives": []any{cut}}}
		w["nodes"] = append(w["nodes"].([]any), map[string]any{"name": "cut", "mesh": 1, "skin": 0})
		w["scenes"] = []any{map[string]any{"nodes": []int{0, 2, 3}, "extras": map[string]any{"inside": "steel", "pieces": []any{
			map[string]any{"name": "arm", "bone": "arm", "kilos": 30, "meshes": []string{"arm_mail", "arm_cut"}},
			map[string]any{"name": "rest", "bone": "root", "kilos": 45.4, "meshes": []string{"rest_cut"}},
		}}}}
		delete(w, "animations")
		if change != nil {
			change(w)
		}
	})
}

func whole() []byte {
	return sample(func(w map[string]any) { w["materials"].([]any)[0].(map[string]any)["name"] = "mail" })
}

func TestPiecesBorrowTheirPaint(t *testing.T) {
	small, err := packPieces(inPieces(nil), whole(), usual)
	fine(t, err)
	m, err := readModel(small)
	fine(t, err)
	if len(m.images) != 1 {
		t.Fatalf("it carries %d pictures, and only the inside needs one", len(m.images))
	}
	var materials []map[string]any
	fine(t, json.Unmarshal(m.rest["materials"], &materials))
	if len(materials) != 2 || len(materials[0]) != 1 || materials[0]["name"] != "mail" {
		t.Fatalf("the borrowed paint should be a name and nothing else: %v", materials)
	}
	shown := materials[1]["pbrMetallicRoughness"].(map[string]any)["baseColorTexture"].(map[string]any)["index"]
	if shown != 0.0 {
		t.Fatalf("the inside shows picture %v, and there's only 0", shown)
	}
	c, err := m.cut()
	fine(t, err)
	if c.Inside != "steel" || len(c.Pieces) != 2 || c.Pieces[0].Kilos != 30 || !slices.Equal(c.Pieces[0].Meshes, []string{"arm_mail", "arm_cut"}) {
		t.Fatalf("the list of pieces got lost: %+v", c)
	}
	// Paint the model doesn't have stays where it is
	all, err := packPieces(inPieces(nil), sample(nil), usual)
	fine(t, err)
	if m, err = readModel(all); err != nil || len(m.images) != 3 {
		t.Fatalf("%v, %d pictures of 3", err, len(m.images))
	}
}

func TestPiecesThatCantBePacked(t *testing.T) {
	_, err := packPieces(whole(), whole(), usual)
	wants(t, err, "no pieces in it")
	_, err = packPieces(inPieces(func(w map[string]any) {
		w["materials"].([]any)[1] = map[string]any{"name": "flesh", "normalTexture": map[string]any{"index": 9}}
	}), whole(), usual)
	wants(t, err, "a picture that isn't there")
	_, err = packPieces(inPieces(func(w map[string]any) { w["textures"].([]any)[2] = map[string]any{"source": 9} }), whole(), usual)
	wants(t, err, "isn't there")
	_, err = packPieces(inPieces(func(w map[string]any) {
		w["scenes"].([]any)[0].(map[string]any)["extras"].(map[string]any)["pieces"] = []any{map[string]any{"name": 7}}
	}), whole(), usual)
	wants(t, err, "pieces can't be read")
	// Numbers that count nothing, as large as they like
	for _, at := range []any{1e19, -1, 0.5, "0"} {
		_, err = packPieces(inPieces(func(w map[string]any) {
			w["materials"].([]any)[1] = map[string]any{"name": "flesh", "normalTexture": map[string]any{"index": at}}
		}), whole(), usual)
		wants(t, err, "a picture that isn't there")
		_, err = packPieces(inPieces(func(w map[string]any) { w["textures"].([]any)[2] = map[string]any{"source": at} }), whole(), usual)
		wants(t, err, "isn't there")
	}
	// A game couldn't throw these
	for what, change := range map[string]func(map[string]any){
		"has nothing in it":      func(p map[string]any) { p["meshes"] = []string{"nobody"} },
		"there's no such bone":   func(p map[string]any) { p["bone"] = "tail" },
		"rest has nothing in it": func(p map[string]any) { p["meshes"] = []string{} },
	} {
		_, err = packPieces(inPieces(func(w map[string]any) {
			change(w["scenes"].([]any)[0].(map[string]any)["extras"].(map[string]any)["pieces"].([]any)[1].(map[string]any))
		}), whole(), usual)
		wants(t, err, what)
	}
	// The scene a file shows isn't always its first
	second := inPieces(func(w map[string]any) {
		w["scenes"], w["scene"] = []any{map[string]any{"nodes": []int{0}}, w["scenes"].([]any)[0]}, 1
	})
	_, err = packPieces(second, whole(), usual)
	fine(t, err)
	said, err := summary(second)
	fine(t, err)
	if !strings.Contains(said, "cut into 2 pieces") {
		t.Fatal(said)
	}
	_, err = summary(sample(func(w map[string]any) {
		w["scenes"].([]any)[0].(map[string]any)["extras"] = map[string]any{"pieces": []string{"a"}}
	}))
	fine(t, err)
	// Notes of another kind are nobody's business
	for _, notes := range []any{"made by hand", map[string]any{"pieces": 12}, []int{1}} {
		m, err := readModel(sample(func(w map[string]any) { w["scenes"].([]any)[0].(map[string]any)["extras"] = notes }))
		fine(t, err)
		if c, err := m.cut(); err != nil || len(c.Pieces) != 0 {
			t.Fatalf("%v was taken for pieces: %v %v", notes, c, err)
		}
	}
}

func TestBloodTakesAByteEach(t *testing.T) {
	a, out := shortColours(Accessor{ComponentType: kindFloat32, Type: "VEC3", Count: 2}, bytesOf[float32](0, 0.5, 1, 0.2, 0, 0))
	if !slices.Equal(out, []byte{0, 128, 255, 255, 51, 0, 0, 255}) || a.ComponentType != kindUint8 || a.Type != "VEC4" || !a.Normalized {
		t.Fatalf("%v %+v", out, a)
	}
	bright := bytesOf[float32](0, 1.5, 1)
	if a, out = shortColours(Accessor{ComponentType: kindFloat32, Type: "VEC3", Count: 1}, bright); a.ComponentType != kindFloat32 || !slices.Equal(out, bright) {
		t.Fatal("colours past 1 don't fit in a byte, so they stay as they were")
	}
}

func TestPiecesAreCutFromTheModelItself(t *testing.T) {
	l, o, _ := wholeStandIn(t)
	_, err := l.make(o)
	fine(t, err)
	at, err := l.result("guard")
	fine(t, err)
	own := filepath.Join(filepath.Dir(at), "guard-pieces.glb")
	fine(t, os.RemoveAll(own))
	// No cutter yet, and none comes of trying
	_, err = l.pieces("guard", at)
	wants(t, err, "couldn't be cut into pieces")

	fine(t, os.WriteFile(own, inPieces(nil), 0o644))
	cutter, heard := filepath.Join(l.repo(), "out", "explode"), filepath.Join(l.dir, "heard")
	fine(t, os.MkdirAll(filepath.Dir(cutter), 0o755))
	script := func(end string) {
		fine(t, os.WriteFile(cutter, []byte("#!/bin/sh\necho \"$@\" > '"+heard+"'\n"+end), 0o755))
	}
	script("cp '" + own + "' \"$2\"; exit 2\n")
	raw, err := l.pieces("guard", at)
	fine(t, err)
	if !slices.Equal(raw, inPieces(nil)) {
		t.Fatal("that's not what the cutter wrote")
	}
	words, _ := os.ReadFile(heard)
	if !strings.HasPrefix(string(words), at+" ") || !strings.HasSuffix(strings.TrimSpace(string(words)), "picture=256 inside=steel kilos=75") {
		t.Fatalf("the cutter was asked for %s", words)
	}
	// 2 is a warning only when there's a file
	for _, end := range []string{"exit 2\n", "exit 0\n"} {
		script(end)
		_, err = l.pieces("guard", at)
		wants(t, err, "couldn't be cut into pieces")
	}
	if got := piecesFile("site/models/guard.glb"); got != "site/models/guard-pieces.glb" {
		t.Fatal(got)
	}
}
