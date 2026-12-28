// artery-ui-pack — Artery Video Game UI Sprite Atlas & Material Plate Pipeline (Go CLI)
// Takes raw AI-painted PS2 tactical emblems & metal surface plates, auto-trims outer dead margins
// so silhouettes read boldly at 40–64px on mobile & desktop, and packs a single 1-request WebP
// HUD emblem atlas + brushed armor plate texture.
//
// Usage:
//   go run ./pipelines/ui-pack --manifest pipelines/ui-atlas.json --out site/assets/ui
package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
)

type EmblemSpec struct {
	ID    int    `json:"id"`
	Key   string `json:"key"`
	Label string `json:"label"`
	Tone  string `json:"tone"`
	Src   string `json:"src"`
}

type Manifest struct {
	TileSize   int          `json:"tile_size"`
	BgColor    string       `json:"bg_color"`
	PlateSrc   string       `json:"plate_src"`
	PlateSize  int          `json:"plate_size"`
	AtlasQuality int        `json:"atlas_quality"`
	Emblems    []EmblemSpec `json:"emblems"`
}

type AtlasMeta struct {
	TileSize   int          `json:"tileSize"`
	TileCount  int          `json:"tileCount"`
	AtlasWidth int          `json:"atlasWidth"`
	AtlasFile  string       `json:"atlasFile"`
	PlateFile  string       `json:"plateFile"`
	Emblems    []EmblemMeta `json:"emblems"`
}

type EmblemMeta struct {
	ID     int    `json:"id"`
	Key    string `json:"key"`
	Label  string `json:"label"`
	Tone   string `json:"tone"`
	Index  int    `json:"index"`
	BgPosX string `json:"bgPosX"`
}

func mustRun(name string, args ...string) {
	cmd := exec.Command(name, args...)
	cmd.Stdout = os.Stdout
	cmd.Stderr = os.Stderr
	if err := cmd.Run(); err != nil {
		fmt.Fprintf(os.Stderr, "artery-ui-pack: %s failed: %v\n", name, err)
		os.Exit(1)
	}
}

func main() {
	manifestPath := flag.String("manifest", "pipelines/ui-atlas.json", "Path to UI atlas JSON manifest")
	outDir := flag.String("out", "site/assets/ui", "Output directory for packed WebP HUD assets")
	flag.Parse()

	raw, err := os.ReadFile(*manifestPath)
	if err != nil {
		fmt.Fprintf(os.Stderr, "artery-ui-pack: read manifest: %v\n", err)
		os.Exit(1)
	}
	var m Manifest
	if err := json.Unmarshal(raw, &m); err != nil {
		fmt.Fprintf(os.Stderr, "artery-ui-pack: parse manifest: %v\n", err)
		os.Exit(1)
	}
	if m.TileSize <= 0 {
		m.TileSize = 160
	}
	if m.BgColor == "" {
		m.BgColor = "#0c1117"
	}
	if m.PlateSize <= 0 {
		m.PlateSize = 256
	}
	if m.AtlasQuality <= 0 {
		m.AtlasQuality = 84
	}

	if err := os.MkdirAll(*outDir, 0o755); err != nil {
		fmt.Fprintf(os.Stderr, "artery-ui-pack: mkdir: %v\n", err)
		os.Exit(1)
	}

	tmpDir, err := os.MkdirTemp("", "artery-ui-pack-*")
	if err != nil {
		fmt.Fprintf(os.Stderr, "artery-ui-pack: tmpdir: %v\n", err)
		os.Exit(1)
	}
	defer os.RemoveAll(tmpDir)

	inner := int(float64(m.TileSize) * 0.88)
	innerGeom := fmt.Sprintf("%dx%d", inner, inner)
	tileGeom := fmt.Sprintf("%dx%d", m.TileSize, m.TileSize)

	tilePngs := make([]string, 0, len(m.Emblems))
	metas := make([]EmblemMeta, 0, len(m.Emblems))
	count := len(m.Emblems)

	for idx, emb := range m.Emblems {
		tilePng := filepath.Join(tmpDir, fmt.Sprintf("tile_%02d.png", idx))
		// Trim excess dark margin so painted game emblem fills ~88% of tile cleanly, then sharpen for PS2 crispness
		mustRun("magick",
			emb.Src,
			"-fuzz", "8%",
			"-trim", "+repage",
			"-resize", innerGeom,
			"-unsharp", "0x0.75+0.75+0.02",
			"-gravity", "center",
			"-background", m.BgColor,
			"-extent", tileGeom,
			tilePng,
		)
		tilePngs = append(tilePngs, tilePng)

		pct := "0%"
		if count > 1 {
			pct = fmt.Sprintf("%.4f%%", float64(idx)*100.0/float64(count-1))
		}
		metas = append(metas, EmblemMeta{
			ID:     emb.ID,
			Key:    emb.Key,
			Label:  emb.Label,
			Tone:   emb.Tone,
			Index:  idx,
			BgPosX: pct,
		})
	}

	stripPng := filepath.Join(tmpDir, "atlas_strip.png")
	appendArgs := append([]string{}, tilePngs...)
	appendArgs = append(appendArgs, "+append", stripPng)
	mustRun("magick", appendArgs...)

	atlasWebp := filepath.Join(*outDir, "emblems-atlas.webp")
	mustRun("cwebp", "-quiet", "-q", fmt.Sprintf("%d", m.AtlasQuality), "-m", "6", stripPng, "-o", atlasWebp)

	plateFile := ""
	if m.PlateSrc != "" {
		platePng := filepath.Join(tmpDir, "plate.png")
		plateGeom := fmt.Sprintf("%dx%d^", m.PlateSize, m.PlateSize)
		plateCrop := fmt.Sprintf("%dx%d+0+0", m.PlateSize, m.PlateSize)
		mustRun("magick",
			m.PlateSrc,
			"-resize", plateGeom,
			"-gravity", "center",
			"-crop", plateCrop, "+repage",
			"-sigmoidal-contrast", "5,18%",
			"-unsharp", "0x1.1+1.5+0",
			platePng,
		)
		plateWebp := filepath.Join(*outDir, "gunmetal-plate.webp")
		mustRun("cwebp", "-quiet", "-q", "93", "-sharp_yuv", "-m", "6", platePng, "-o", plateWebp)
		plateFile = "gunmetal-plate.webp"
	}

	meta := AtlasMeta{
		TileSize:   m.TileSize,
		TileCount:  count,
		AtlasWidth: m.TileSize * count,
		AtlasFile:  "emblems-atlas.webp",
		PlateFile:  plateFile,
		Emblems:    metas,
	}
	metaBytes, _ := json.MarshalIndent(meta, "", "  ")
	metaOut := filepath.Join(*outDir, "atlas-meta.json")
	if err := os.WriteFile(metaOut, append(metaBytes, '\n'), 0o644); err != nil {
		fmt.Fprintf(os.Stderr, "artery-ui-pack: write meta: %v\n", err)
		os.Exit(1)
	}

	atlasStat, _ := os.Stat(atlasWebp)
	fmt.Printf("OK artery-ui-pack · %d emblems (%dx%d) -> %s (%d bytes)\n",
		count, meta.AtlasWidth, m.TileSize, atlasWebp, atlasStat.Size())
}
