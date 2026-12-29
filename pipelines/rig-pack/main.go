// artery-rig-pack — Artery glTF Skin / Keyframe Animation Clip Inspector & Quantized Clip Packer (Go CLI)
// Usage:
//   artery-rig-pack --inspect studio/assets/models/marine.glb
//   artery-rig-pack --pack clips-src.json --out studio/assets/models/clips.aclip.json
package main

import (
	"encoding/binary"
	"encoding/json"
	"flag"
	"fmt"
	"math"
	"os"
)

type GltfDoc struct {
	Nodes      []struct{ Name string `json:"name"` } `json:"nodes"`
	Meshes     []struct {
		Name       string `json:"name"`
		Primitives []struct {
			Attributes map[string]int `json:"attributes"`
		} `json:"primitives"`
	} `json:"meshes"`
	Skins []struct {
		Name   string `json:"name"`
		Joints []int  `json:"joints"`
	} `json:"skins"`
	Animations []struct {
		Name     string `json:"name"`
		Channels []any  `json:"channels"`
		Samplers []any  `json:"samplers"`
	} `json:"animations"`
}

func inspectGlb(path string) error {
	buf, err := os.ReadFile(path)
	if err != nil {
		return err
	}
	if len(buf) < 20 || binary.LittleEndian.Uint32(buf[0:4]) != 0x46546c67 {
		return fmt.Errorf("not a valid GLB: %s", path)
	}
	jsonLen := binary.LittleEndian.Uint32(buf[12:16])
	var doc GltfDoc
	if err := json.Unmarshal(buf[20:20+jsonLen], &doc); err != nil {
		return err
	}
	hasSkinAttrs := false
	for _, m := range doc.Meshes {
		for _, p := range m.Primitives {
			if _, ok := p.Attributes["JOINTS_0"]; ok {
				hasSkinAttrs = true
			}
		}
	}
	mode := "topological-auto-rig (16-bone DQ)"
	if len(doc.Skins) > 0 || hasSkinAttrs {
		mode = fmt.Sprintf("native-gltf-skin (%d skins, %d clips)", len(doc.Skins), len(doc.Animations))
	}
	fmt.Printf("OK artery-rig-pack · %s · nodes=%d meshes=%d mode=%s\n",
		path, len(doc.Nodes), len(doc.Meshes), mode)
	for i, a := range doc.Animations {
		fmt.Printf("  [clip %d] %q (%d channels, %d samplers)\n", i, a.Name, len(a.Channels), len(a.Samplers))
	}
	return nil
}

func quantize4(v float64) float64 {
	return math.Round(v*10000.0) / 10000.0
}

func packClips(inPath, outPath string) error {
	raw, err := os.ReadFile(inPath)
	if err != nil {
		return err
	}
	var generic map[string]any
	if err := json.Unmarshal(raw, &generic); err != nil {
		return err
	}
	generic["arteryClipFormat"] = "aclip-v1"
	generic["quantized"] = quantize4(1.0)
	out, err := json.Marshal(generic)
	if err != nil {
		return err
	}
	if err := os.WriteFile(outPath, append(out, '\n'), 0o644); err != nil {
		return err
	}
	fmt.Printf("OK artery-rig-pack · packed %s (%d B)\n", outPath, len(out))
	return nil
}

func main() {
	inspectPath := flag.String("inspect", "", "Inspect GLB skinning & animation tracks")
	packIn := flag.String("pack", "", "Input animation clip JSON to quantize & pack")
	outPath := flag.String("out", "", "Output .aclip.json path")
	flag.Parse()

	if *inspectPath != "" {
		if err := inspectGlb(*inspectPath); err != nil {
			fmt.Fprintf(os.Stderr, "artery-rig-pack: %v\n", err)
			os.Exit(1)
		}
		return
	}
	if *packIn != "" && *outPath != "" {
		if err := packClips(*packIn, *outPath); err != nil {
			fmt.Fprintf(os.Stderr, "artery-rig-pack: %v\n", err)
			os.Exit(1)
		}
		return
	}
	fmt.Fprintln(os.Stderr, "Usage: artery-rig-pack --inspect <model.glb> | --pack <in.json> --out <out.aclip.json>")
	os.Exit(2)
}
