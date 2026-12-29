// artery-dialogue-pack — Artery Video Game Portrait Atlas & Branching Dialogue Graph Compiler (Go CLI)
// 1. Packs painted PS2 character bust portraits into a 1-request crisp WebP horizontal strip (`portraits-atlas.webp`).
// 2. Statically verifies branching dialogue graphs (speaker refs, entry & target nodes, zero orphan nodes,
//    bounded termination with zero infinite loops, console line-length budgets, zero semicolons, zero AI buzzwords).
// 3. Emits a zero-dependency ES module (`--js-out site/src/dialogue-data.js`) consumed by `ArteryDialogueDirector`.
//
// Usage:
//   artery-dialogue-pack --manifest pipelines/dialogue-manifest.json --ui-out site/assets/ui --js-out site/src/dialogue-data.js
package main

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"flag"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
)

var bannedBuzzwords = []string{
	"seamless", "powerful", "unlock", "supercharge", "elevate", "effortless",
	"game-changing", "revolutionary", "delve", "tapestry", "vibrant",
	"streamline", "cutting-edge", "next-gen", "empower", "leverage",
}

type SpeakerSpec struct {
	ID          string `json:"id"`
	Name        string `json:"name"`
	Role        string `json:"role"`
	Freq        string `json:"freq"`
	Faction     string `json:"faction"`     // "army" | "demon" | "occult"
	Side        string `json:"side"`        // "left" | "right"
	VoiceID     int    `json:"voiceId"`     // 0=COMMAND_BRASS, 1=TANK_INTERCOM, 2=HELL_OVERLORD, 3=ARCANE_COVEN
	PortraitSrc string `json:"portraitSrc"` // source square JPG/PNG portrait
}

type CameraFocus struct {
	PanX    float64 `json:"panX"`
	Yaw     float64 `json:"yaw,omitempty"`
	Pitch   float64 `json:"pitch,omitempty"`
	Dist    float64 `json:"dist,omitempty"`
	TargetY float64 `json:"targetY,omitempty"`
}

type ChoiceSpec struct {
	Label       string `json:"label"`
	Tag         string `json:"tag"`
	Tone        string `json:"tone,omitempty"` // "brass" | "iron" | "crimson"
	EffectCode  int    `json:"effectCode,omitempty"`
	EffectLabel string `json:"effectLabel,omitempty"`
	SetFlag     string `json:"setFlag,omitempty"`
	Next        string `json:"next"`
}

type NodeSpec struct {
	ID          string       `json:"id"`
	Speaker     string       `json:"speaker"`
	Listener    string       `json:"listener,omitempty"`
	Mood        string       `json:"mood,omitempty"`
	Text        string       `json:"text"`
	EffectCode  int          `json:"effectCode,omitempty"`
	EffectLabel string       `json:"effectLabel,omitempty"`
	ReqFlag     string       `json:"reqFlag,omitempty"`
	SetFlag     string       `json:"setFlag,omitempty"`
	CamFocus    *CameraFocus `json:"camFocus,omitempty"`
	Next        string       `json:"next,omitempty"`
	Choices     []ChoiceSpec `json:"choices,omitempty"`
}

type SceneSpec struct {
	ID          string     `json:"id"`
	Title       string     `json:"title"`
	Location    string     `json:"location"`
	Stage       int        `json:"stage,omitempty"`
	OnceOnly    bool       `json:"onceOnly"`
	DefaultEff  int        `json:"defaultEffectCode,omitempty"`
	DefaultTag  string     `json:"defaultEffectLabel,omitempty"`
	Entry       string     `json:"entry"`
	Nodes       []NodeSpec `json:"nodes"`
}

type BarkSpec struct {
	ID         string `json:"id"`
	Speaker    string `json:"speaker"`
	Trigger    string `json:"trigger"`
	Text       string `json:"text"`
	DurationMs int    `json:"durationMs,omitempty"`
	CooldownMs int    `json:"cooldownMs,omitempty"`
	Repeatable bool   `json:"repeatable,omitempty"`
}

type DialogueManifest struct {
	TileSize     int           `json:"tileSize"`
	AtlasQuality int           `json:"atlasQuality"`
	Speakers     []SpeakerSpec `json:"speakers"`
	Scenes       []SceneSpec   `json:"scenes"`
	Barks        []BarkSpec    `json:"barks"`
}

type PackedSpeaker struct {
	ID       string `json:"id"`
	Name     string `json:"name"`
	Role     string `json:"role"`
	Freq     string `json:"freq"`
	Faction  string `json:"faction"`
	Side     string `json:"side"`
	VoiceID  int    `json:"voiceId"`
	Index    int    `json:"index"`
	AtlasPos string `json:"atlasPos"`
}

type PackedPack struct {
	Version       string                   `json:"version"`
	PortraitAtlas string                   `json:"portraitAtlas"`
	TileSize      int                      `json:"tileSize"`
	SpeakerCount  int                      `json:"speakerCount"`
	Speakers      map[string]PackedSpeaker `json:"speakers"`
	Scenes        map[string]SceneSpec     `json:"scenes"`
	Barks         map[string]BarkSpec      `json:"barks"`
}

func mustRun(name string, args ...string) {
	cmd := exec.Command(name, args...)
	out, err := cmd.CombinedOutput()
	if err != nil {
		fmt.Fprintf(os.Stderr, "artery-dialogue-pack: %s %v failed: %v\n%s\n", name, args, err, string(out))
		os.Exit(1)
	}
}

func validateCopy(ctx, text string, maxLen int) []string {
	var errs []string
	trimmed := strings.TrimSpace(text)
	if trimmed == "" {
		errs = append(errs, fmt.Sprintf("%s: empty dialogue text", ctx))
		return errs
	}
	if len([]rune(trimmed)) > maxLen {
		errs = append(errs, fmt.Sprintf("%s: length %d exceeds %d-char console box budget (%q)", ctx, len([]rune(trimmed)), maxLen, trimmed))
	}
	if strings.Contains(trimmed, ";") {
		errs = append(errs, fmt.Sprintf("%s: contains banned semicolon ';'", ctx))
	}
	lower := strings.ToLower(trimmed)
	for _, bw := range bannedBuzzwords {
		if strings.Contains(lower, bw) {
			errs = append(errs, fmt.Sprintf("%s: contains banned AI buzzword %q", ctx, bw))
		}
	}
	return errs
}

func verifyGraph(m DialogueManifest) error {
	var errs []string
	if len(m.Speakers) == 0 {
		errs = append(errs, "manifest must define at least 1 speaker")
	}
	speakerMap := make(map[string]SpeakerSpec, len(m.Speakers))
	for _, sp := range m.Speakers {
		if sp.ID == "" || sp.Name == "" {
			errs = append(errs, "speaker missing id or name")
			continue
		}
		if _, dup := speakerMap[sp.ID]; dup {
			errs = append(errs, fmt.Sprintf("duplicate speaker id %q", sp.ID))
		}
		speakerMap[sp.ID] = sp
	}

	sceneIDs := make(map[string]bool, len(m.Scenes))
	for _, sc := range m.Scenes {
		if sc.ID == "" {
			errs = append(errs, "scene missing id")
			continue
		}
		if sceneIDs[sc.ID] {
			errs = append(errs, fmt.Sprintf("duplicate scene id %q", sc.ID))
		}
		sceneIDs[sc.ID] = true

		nodeMap := make(map[string]NodeSpec, len(sc.Nodes))
		for _, n := range sc.Nodes {
			ctx := fmt.Sprintf("scene %s / node %s", sc.ID, n.ID)
			if n.ID == "" || n.ID == "end" {
				errs = append(errs, fmt.Sprintf("%s: invalid node id", ctx))
				continue
			}
			if _, dup := nodeMap[n.ID]; dup {
				errs = append(errs, fmt.Sprintf("%s: duplicate node id", ctx))
			}
			nodeMap[n.ID] = n
			if _, ok := speakerMap[n.Speaker]; !ok {
				errs = append(errs, fmt.Sprintf("%s: unknown speaker %q", ctx, n.Speaker))
			}
			if n.Listener != "" {
				if _, ok := speakerMap[n.Listener]; !ok {
					errs = append(errs, fmt.Sprintf("%s: unknown listener %q", ctx, n.Listener))
				}
			}
			errs = append(errs, validateCopy(ctx, n.Text, 168)...)
			if len(n.Choices) == 0 && n.Next == "" {
				errs = append(errs, fmt.Sprintf("%s: must specify either next (or \"end\") or choices[]", ctx))
			}
			if len(n.Choices) > 3 {
				errs = append(errs, fmt.Sprintf("%s: max 3 console choice blades per node (got %d)", ctx, len(n.Choices)))
			}
			for ci, ch := range n.Choices {
				cctx := fmt.Sprintf("%s / choice[%d]", ctx, ci)
				errs = append(errs, validateCopy(cctx, ch.Label, 68)...)
				if ch.Next == "" {
					errs = append(errs, fmt.Sprintf("%s: choice missing next target", cctx))
				}
			}
		}

		if _, ok := nodeMap[sc.Entry]; !ok {
			errs = append(errs, fmt.Sprintf("scene %s: entry node %q not found", sc.ID, sc.Entry))
			continue
		}

		// Reachability + Dangling Edge + Acyclic Termination Verification
		reachable := make(map[string]bool, len(sc.Nodes))
		visiting := make(map[string]bool, len(sc.Nodes))
		var dfs func(nid string, depth int)
		dfs = func(nid string, depth int) {
			if nid == "end" {
				return
			}
			n, exists := nodeMap[nid]
			if !exists {
				errs = append(errs, fmt.Sprintf("scene %s: dangling edge to missing node %q", sc.ID, nid))
				return
			}
			if visiting[nid] {
				errs = append(errs, fmt.Sprintf("scene %s: cycle detected involving node %q", sc.ID, nid))
				return
			}
			if depth > 32 {
				errs = append(errs, fmt.Sprintf("scene %s: path exceeds 32-beat safety cap at %q", sc.ID, nid))
				return
			}
			reachable[nid] = true
			visiting[nid] = true
			if len(n.Choices) > 0 {
				for _, ch := range n.Choices {
					dfs(ch.Next, depth+1)
				}
			} else if n.Next != "" {
				dfs(n.Next, depth+1)
			}
			visiting[nid] = false
		}
		dfs(sc.Entry, 0)

		for _, n := range sc.Nodes {
			if !reachable[n.ID] {
				errs = append(errs, fmt.Sprintf("scene %s: unreachable orphan node %q", sc.ID, n.ID))
			}
		}
	}

	barkIDs := make(map[string]bool, len(m.Barks))
	for _, bk := range m.Barks {
		ctx := fmt.Sprintf("bark %s", bk.ID)
		if bk.ID == "" {
			errs = append(errs, "bark missing id")
			continue
		}
		if barkIDs[bk.ID] {
			errs = append(errs, fmt.Sprintf("duplicate bark id %q", bk.ID))
		}
		barkIDs[bk.ID] = true
		if _, ok := speakerMap[bk.Speaker]; !ok {
			errs = append(errs, fmt.Sprintf("%s: unknown speaker %q", ctx, bk.Speaker))
		}
		errs = append(errs, validateCopy(ctx, bk.Text, 128)...)
	}

	if len(errs) > 0 {
		return fmt.Errorf("Artery Dialogue Graph Audit FAILED:\n  - %s", strings.Join(errs, "\n  - "))
	}
	return nil
}

func main() {
	manifestPath := flag.String("manifest", "pipelines/dialogue-manifest.json", "Path to dialogue manifest JSON")
	uiOut := flag.String("ui-out", "site/assets/ui", "Output directory for portraits-atlas.webp")
	jsOut := flag.String("js-out", "site/src/dialogue-data.js", "Output ES module path")
	auditOnly := flag.Bool("audit-only", false, "Validate dialogue graph & copy rules without packing portraits")
	flag.Parse()

	raw, err := os.ReadFile(*manifestPath)
	if err != nil {
		fmt.Fprintf(os.Stderr, "artery-dialogue-pack: read %s: %v\n", *manifestPath, err)
		os.Exit(1)
	}
	var m DialogueManifest
	if err := json.Unmarshal(raw, &m); err != nil {
		fmt.Fprintf(os.Stderr, "artery-dialogue-pack: parse %s: %v\n", *manifestPath, err)
		os.Exit(1)
	}
	if m.TileSize <= 0 {
		m.TileSize = 224
	}
	if m.AtlasQuality <= 0 {
		m.AtlasQuality = 85
	}

	if err := verifyGraph(m); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
	if *auditOnly {
		fmt.Printf("OK artery-dialogue-pack --audit-only · %d speakers, %d scenes, %d barks verified\n",
			len(m.Speakers), len(m.Scenes), len(m.Barks))
		return
	}

	manifestDir := filepath.Dir(filepath.Clean(*manifestPath))
	if err := os.MkdirAll(*uiOut, 0o755); err != nil {
		fmt.Fprintf(os.Stderr, "artery-dialogue-pack: mkdir %s: %v\n", *uiOut, err)
		os.Exit(1)
	}
	tmpDir, err := os.MkdirTemp("", "artery-dlg-pack-*")
	if err != nil {
		fmt.Fprintf(os.Stderr, "artery-dialogue-pack: tmpdir: %v\n", err)
		os.Exit(1)
	}
	defer os.RemoveAll(tmpDir)

	tileGeom := fmt.Sprintf("%dx%d^", m.TileSize, m.TileSize)
	cropGeom := fmt.Sprintf("%dx%d+0+0", m.TileSize, m.TileSize)
	tilePngs := make([]string, 0, len(m.Speakers))
	packedSpeakers := make(map[string]PackedSpeaker, len(m.Speakers))
	count := len(m.Speakers)

	for idx, sp := range m.Speakers {
		srcPath := sp.PortraitSrc
		if !filepath.IsAbs(srcPath) {
			srcPath = filepath.Join(manifestDir, srcPath)
		}
		tilePng := filepath.Join(tmpDir, fmt.Sprintf("portrait_%02d.png", idx))
		mustRun("magick",
			srcPath,
			"-resize", tileGeom,
			"-gravity", "center",
			"-crop", cropGeom, "+repage",
			"-sigmoidal-contrast", "3,50%",
			"-unsharp", "0x0.8+0.9+0.02",
			tilePng,
		)
		tilePngs = append(tilePngs, tilePng)

		pct := "0%"
		if count > 1 {
			pct = fmt.Sprintf("%.4f%%", float64(idx)*100.0/float64(count-1))
		}
		side := sp.Side
		if side == "" {
			if sp.Faction == "army" {
				side = "left"
			} else {
				side = "right"
			}
		}
		packedSpeakers[sp.ID] = PackedSpeaker{
			ID:       sp.ID,
			Name:     sp.Name,
			Role:     sp.Role,
			Freq:     sp.Freq,
			Faction:  sp.Faction,
			Side:     side,
			VoiceID:  sp.VoiceID,
			Index:    idx,
			AtlasPos: pct,
		}
	}

	stripPng := filepath.Join(tmpDir, "portraits_strip.png")
	appendArgs := append([]string{}, tilePngs...)
	appendArgs = append(appendArgs, "+append", stripPng)
	mustRun("magick", appendArgs...)

	atlasWebp := filepath.Join(*uiOut, "portraits-atlas.webp")
	mustRun("cwebp", "-quiet", "-q", fmt.Sprintf("%d", m.AtlasQuality), "-sharp_yuv", "-m", "6", stripPng, "-o", atlasWebp)

	atlasBytes, _ := os.ReadFile(atlasWebp)
	sum := sha256.Sum256(append(atlasBytes, raw...))
	ver := hex.EncodeToString(sum[:])[:8]

	scenesMap := make(map[string]SceneSpec, len(m.Scenes))
	for _, sc := range m.Scenes {
		scenesMap[sc.ID] = sc
	}
	barksMap := make(map[string]BarkSpec, len(m.Barks))
	for _, bk := range m.Barks {
		if bk.DurationMs <= 0 {
			bk.DurationMs = 3900
		}
		if bk.CooldownMs <= 0 {
			bk.CooldownMs = 6200
		}
		barksMap[bk.ID] = bk
	}

	pack := PackedPack{
		Version:       ver,
		PortraitAtlas: "./assets/ui/portraits-atlas.webp",
		TileSize:      m.TileSize,
		SpeakerCount:  count,
		Speakers:      packedSpeakers,
		Scenes:        scenesMap,
		Barks:         barksMap,
	}

	metaBytes, _ := json.MarshalIndent(pack, "", "  ")
	if err := os.WriteFile(filepath.Join(*uiOut, "portraits-meta.json"), append(metaBytes, '\n'), 0o644); err != nil {
		fmt.Fprintf(os.Stderr, "artery-dialogue-pack: write meta: %v\n", err)
		os.Exit(1)
	}

	var js bytes.Buffer
	js.WriteString("// Auto-generated by `artery-dialogue-pack` — Verified Artery Console Dialogue Graph & Portrait Strip\n")
	js.WriteString("export const DIALOGUE_PACK = ")
	js.Write(metaBytes)
	js.WriteString(";\n")

	if err := os.MkdirAll(filepath.Dir(*jsOut), 0o755); err != nil {
		fmt.Fprintf(os.Stderr, "artery-dialogue-pack: mkdir js-out: %v\n", err)
		os.Exit(1)
	}
	if err := os.WriteFile(*jsOut, js.Bytes(), 0o644); err != nil {
		fmt.Fprintf(os.Stderr, "artery-dialogue-pack: write %s: %v\n", *jsOut, err)
		os.Exit(1)
	}

	fmt.Printf("OK artery-dialogue-pack · %d portraits (%dx%d -> %d KB) · %d scenes · %d barks -> %s\n",
		count, m.TileSize*count, m.TileSize, len(atlasBytes)/1024, len(m.Scenes), len(m.Barks), *jsOut)
}
