// artery-ui-pack — Artery Video Game UI Sprite Atlas, Material Housing & Anti-Web-UI Audit Pipeline (Go CLI)
// 1. Packs raw AI-painted PS2 tactical emblems (auto-trimmed to 88% silhouette fill) into a 1-request WebP atlas.
// 2. Packs multiple painted diegetic game-chrome material textures (cast-iron chassis, war-brass blades, arcade push-button lenses).
// 3. Enforces Artery's Zero-Web-UI Console Chrome Standard (`--audit <html-file>`) so web-style `<header>` navbars,
//    prose `<p>` title blurbs, or SaaS pill toolbars can never ship inside an Artery game arena.
//
// Usage:
//   artery-ui-pack --manifest pipelines/ui-atlas.json --out site/assets/ui [--audit site/index.html]
package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
)

type EmblemSpec struct {
	ID    int    `json:"id"`
	Key   string `json:"key"`
	Label string `json:"label"`
	Tone  string `json:"tone"`
	Src   string `json:"src"`
}

type MaterialSpec struct {
	Key      string `json:"key"`
	Src      string `json:"src"`
	Out      string `json:"out"`
	Size     int    `json:"size"`
	Quality  int    `json:"quality"`
	Contrast string `json:"contrast"`
}

type Manifest struct {
	TileSize     int            `json:"tile_size"`
	BgColor      string         `json:"bg_color"`
	PlateSrc     string         `json:"plate_src"`
	PlateSize    int            `json:"plate_size"`
	AtlasQuality int            `json:"atlas_quality"`
	Materials    []MaterialSpec `json:"materials"`
	Emblems      []EmblemSpec   `json:"emblems"`
}

type AtlasMeta struct {
	TileSize   int               `json:"tileSize"`
	TileCount  int               `json:"tileCount"`
	AtlasWidth int               `json:"atlasWidth"`
	AtlasFile  string            `json:"atlasFile"`
	PlateFile  string            `json:"plateFile"`
	Materials  map[string]string `json:"materials,omitempty"`
	Emblems    []EmblemMeta      `json:"emblems"`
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

func packMaterial(tmpDir, outDir, key, src, outFile string, size, quality int, contrast string) string {
	if size <= 0 {
		size = 256
	}
	if quality <= 0 {
		quality = 90
	}
	if outFile == "" {
		outFile = key + ".webp"
	}
	pngPath := filepath.Join(tmpDir, "mat_"+key+".png")
	geom := fmt.Sprintf("%dx%d^", size, size)
	crop := fmt.Sprintf("%dx%d+0+0", size, size)
	args := []string{
		src,
		"-resize", geom,
		"-gravity", "center",
		"-crop", crop, "+repage",
	}
	if contrast != "" {
		args = append(args, "-sigmoidal-contrast", contrast)
	}
	args = append(args, "-unsharp", "0x1.0+1.25+0", pngPath)
	mustRun("magick", args...)

	webpPath := filepath.Join(outDir, outFile)
	mustRun("cwebp", "-quiet", "-q", fmt.Sprintf("%d", quality), "-sharp_yuv", "-m", "6", pngPath, "-o", webpPath)
	return outFile
}

// auditGameHTML enforces Artery's Zero-Web-UI Console Chrome Standard against an HTML entrypoint.
func auditGameHTML(htmlPath string) error {
	raw, err := os.ReadFile(htmlPath)
	if err != nil {
		return fmt.Errorf("read %s: %w", htmlPath, err)
	}
	html := string(raw)

	arenaStart := strings.Index(html, `id="arena-shell"`)
	if arenaStart < 0 {
		arenaStart = strings.Index(html, `data-artery-game`)
	}
	if arenaStart < 0 {
		return nil
	}
	arenaEnd := strings.Index(html[arenaStart:], "</main>")
	arena := html[arenaStart:]
	if arenaEnd > 0 {
		arena = arena[:arenaEnd]
	}

	var errs []string

	// Rule 1: Ban full-width semantic web <header> navbars inside the game arena viewport.
	if regexp.MustCompile(`(?i)<header\b`).MatchString(arena) {
		errs = append(errs, "banned web <header> navbar found inside game arena (use detached corner diegetic HUD armor pods with open sky between them)")
	}

	// Rule 2: Ban marketing prose <p> paragraphs and centered .title-card modal boxes inside #title-screen.
	if tsIdx := strings.Index(arena, `id="title-screen"`); tsIdx >= 0 {
		tsSlice := arena[tsIdx:]
		if tsEnd := strings.Index(tsSlice, "</section>"); tsEnd > 0 {
			tsSlice = tsSlice[:tsEnd]
		}
		if regexp.MustCompile(`(?i)<p\b`).MatchString(tsSlice) {
			errs = append(errs, "banned prose <p> marketing paragraph found inside #title-screen (console title screens use floating brand crest + angled arcade menu blades, zero paragraph blurbs)")
		}
		if strings.Contains(tsSlice, "title-card") || strings.Contains(tsSlice, "theater-route") {
			errs = append(errs, "banned web-style .title-card / 3-column .theater-route box found inside #title-screen")
		}
	}

	// Rule 3: Ensure game arena explicitly declares data-artery-chrome="console" so runtime CSS & DOM checks lock console mode.
	if !strings.Contains(arena, `data-artery-chrome="console"`) {
		errs = append(errs, `game arena missing data-artery-chrome="console" contract attribute`)
	}

	if len(errs) > 0 {
		return fmt.Errorf("Artery Zero-Web-UI Audit FAILED (%s):\n  - %s", htmlPath, strings.Join(errs, "\n  - "))
	}
	fmt.Printf("OK artery-ui-pack --audit · 0 web-UI violations in %s\n", htmlPath)
	return nil
}

func main() {
	manifestPath := flag.String("manifest", "", "Path to UI atlas JSON manifest")
	outDir := flag.String("out", "site/assets/ui", "Output directory for packed WebP HUD assets")
	auditPath := flag.String("audit", "", "Optional HTML file to audit for Zero-Web-UI Console Chrome compliance")
	flag.Parse()

	if *auditPath != "" && *manifestPath == "" {
		if err := auditGameHTML(*auditPath); err != nil {
			fmt.Fprintln(os.Stderr, err)
			os.Exit(1)
		}
		return
	}

	if *manifestPath == "" {
		*manifestPath = "pipelines/ui-atlas.json"
	}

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
		plateFile = packMaterial(tmpDir, *outDir, "gunmetal", m.PlateSrc, "gunmetal-plate.webp", m.PlateSize, 92, "5,18%")
	}

	packedMats := make(map[string]string)
	for _, mat := range m.Materials {
		if mat.Src == "" {
			continue
		}
		outName := packMaterial(tmpDir, *outDir, mat.Key, mat.Src, mat.Out, mat.Size, mat.Quality, mat.Contrast)
		packedMats[mat.Key] = outName
	}

	meta := AtlasMeta{
		TileSize:   m.TileSize,
		TileCount:  count,
		AtlasWidth: m.TileSize * count,
		AtlasFile:  "emblems-atlas.webp",
		PlateFile:  plateFile,
		Materials:  packedMats,
		Emblems:    metas,
	}
	metaBytes, _ := json.MarshalIndent(meta, "", "  ")
	metaOut := filepath.Join(*outDir, "atlas-meta.json")
	if err := os.WriteFile(metaOut, append(metaBytes, '\n'), 0o644); err != nil {
		fmt.Fprintf(os.Stderr, "artery-ui-pack: write meta: %v\n", err)
		os.Exit(1)
	}

	atlasStat, _ := os.Stat(atlasWebp)
	fmt.Printf("OK artery-ui-pack · %d emblems (%dx%d) + %d materials -> %s (%d bytes)\n",
		count, meta.AtlasWidth, m.TileSize, len(packedMats), atlasWebp, atlasStat.Size())

	if *auditPath != "" {
		if err := auditGameHTML(*auditPath); err != nil {
			fmt.Fprintln(os.Stderr, err)
			os.Exit(1)
		}
	}
}
