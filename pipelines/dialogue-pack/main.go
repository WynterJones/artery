// artery-dialogue-pack — Artery Video Game Portrait Atlas, Multi-Actor Voiceover & Dialogue Graph Compiler (Go CLI)
// 1. Packs painted PS2 character bust portraits into a 1-request crisp WebP horizontal strip (`portraits-atlas.webp`).
// 2. Statically verifies branching dialogue graphs (speaker refs, entry & target nodes, zero orphan nodes,
//    bounded termination with zero infinite loops, console line-length budgets, zero semicolons, zero AI buzzwords).
// 3. Synthesizes/caches multi-actor character voiceovers via ElevenLabs TTS (`eleven_multilingual_v2`) for every
//    dialogue node & live combat bark, applies per-character vocal timbre mastering (e.g. sub-harmonic baritone pitch
//    shift for Demon Overlords, crisp presence EQ for tactical comms), and packs a 1-request dual-codec voice sprite
//    atlas (`dialogue-vo.webm` Opus + `dialogue-vo.mp3` Safari/iOS fallback) when `--vo-out` is provided.
// 4. Emits a zero-dependency ES module (`--js-out site/src/dialogue-data.js`) consumed by `ArteryDialogueDirector`
//    and `ArteryVoiceFxChain`.
package main

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"math"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"
)

var bannedBuzzwords = []string{
	"seamless", "powerful", "unlock", "supercharge", "elevate", "effortless",
	"game-changing", "revolutionary", "delve", "tapestry", "vibrant",
	"streamline", "cutting-edge", "next-gen", "empower", "leverage",
}

type SpeakerSpec struct {
	ID             string  `json:"id"`
	Name           string  `json:"name"`
	Role           string  `json:"role"`
	Freq           string  `json:"freq"`
	Faction        string  `json:"faction"`                  // "army" | "demon" | "occult"
	Side           string  `json:"side"`                     // "left" | "right"
	VoiceID        int     `json:"voiceId"`                  // 0=COMMAND_BRASS, 1=TANK_INTERCOM, 2=HELL_OVERLORD, 3=ARCANE_COVEN
	PortraitSrc    string  `json:"portraitSrc"`              // source square JPG/PNG portrait
	ElevenVoiceID  string  `json:"elevenVoiceId,omitempty"`  // ElevenLabs actor voice ID (auto-mapped by voiceId if omitted)
	OpenAiVoice    string  `json:"openAiVoice,omitempty"`    // OpenAI gpt-4o-mini-tts fallback actor voice
	VoiceInstruct  string  `json:"voiceInstruct,omitempty"`  // Actor performance direction for gpt-4o-mini-tts
	DspProfile     string  `json:"dspProfile,omitempty"`     // "field_radio" | "tank_intercom" | "abyssal_demon" | "occult_echo" | "clean_studio"
	PitchRate      float64 `json:"pitchRate,omitempty"`      // Formant/pitch ratio (e.g. 0.85 for colossal demon warlord)
	VoiceStability float64 `json:"voiceStability,omitempty"` // ElevenLabs stability (0..1)
	VoiceStyle     float64 `json:"voiceStyle,omitempty"`     // ElevenLabs style exaggeration (0..1)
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
	TtsText     string       `json:"ttsText,omitempty"`
	EffectCode  int          `json:"effectCode,omitempty"`
	EffectLabel string       `json:"effectLabel,omitempty"`
	ReqFlag     string       `json:"reqFlag,omitempty"`
	SetFlag     string       `json:"setFlag,omitempty"`
	CamFocus    *CameraFocus `json:"camFocus,omitempty"`
	Next        string       `json:"next,omitempty"`
	Choices     []ChoiceSpec `json:"choices,omitempty"`
}

type SceneSpec struct {
	ID         string     `json:"id"`
	Title      string     `json:"title"`
	Location   string     `json:"location"`
	Stage      int        `json:"stage,omitempty"`
	OnceOnly   bool       `json:"onceOnly"`
	DefaultEff int        `json:"defaultEffectCode,omitempty"`
	DefaultTag string     `json:"defaultEffectLabel,omitempty"`
	Entry      string     `json:"entry"`
	Nodes      []NodeSpec `json:"nodes"`
}

type BarkSpec struct {
	ID         string `json:"id"`
	Speaker    string `json:"speaker"`
	Trigger    string `json:"trigger"`
	Text       string `json:"text"`
	TtsText    string `json:"ttsText,omitempty"`
	DurationMs int    `json:"durationMs,omitempty"`
	CooldownMs int    `json:"cooldownMs,omitempty"`
	Repeatable bool   `json:"repeatable,omitempty"`
}

type DialogueManifest struct {
	TileSize     int           `json:"tileSize"`
	AtlasQuality int           `json:"atlasQuality"`
	ModelID      string        `json:"modelId,omitempty"`
	GainDB       float64       `json:"gainDb,omitempty"`
	Speakers     []SpeakerSpec `json:"speakers"`
	Scenes       []SceneSpec   `json:"scenes"`
	Barks        []BarkSpec    `json:"barks"`
}

type PackedSpeaker struct {
	ID         string `json:"id"`
	Name       string `json:"name"`
	Role       string `json:"role"`
	Freq       string `json:"freq"`
	Faction    string `json:"faction"`
	Side       string `json:"side"`
	VoiceID    int    `json:"voiceId"`
	DspProfile string `json:"dspProfile"`
	Index      int    `json:"index"`
	AtlasPos   string `json:"atlasPos"`
}

type PackedPack struct {
	Version       string                   `json:"version"`
	PortraitAtlas string                   `json:"portraitAtlas"`
	TileSize      int                      `json:"tileSize"`
	SpeakerCount  int                      `json:"speakerCount"`
	VoAtlasWebm   string                   `json:"voAtlasWebm,omitempty"`
	VoAtlasMp3    string                   `json:"voAtlasMp3,omitempty"`
	VoVersion     string                   `json:"voVersion,omitempty"`
	VoSprites     map[string][2]int        `json:"voSprites,omitempty"`
	Speakers      map[string]PackedSpeaker `json:"speakers"`
	Scenes        map[string]SceneSpec     `json:"scenes"`
	Barks         map[string]BarkSpec      `json:"barks"`
}

type voItem struct {
	Key       string
	CacheBase string
	Speaker   SpeakerSpec
	Text      string
	BarkID    string
}

func resolveSpeakerDefaults(sp SpeakerSpec) SpeakerSpec {
	switch sp.VoiceID {
	case 0: // Command Brass (Gen. Vance)
		if sp.ElevenVoiceID == "" {
			sp.ElevenVoiceID = "N2lVS1w4EtoT3dr4eOWO" // Callum — Husky Command Brass
		}
		if sp.OpenAiVoice == "" {
			sp.OpenAiVoice = "onyx"
		}
		if sp.VoiceInstruct == "" {
			sp.VoiceInstruct = "Speak as a battle-hardened, gravelly 55-year-old US Army armored division general giving sharp, authoritative tactical radio orders under combat pressure. Crisp military cadence, dry humor, zero hesitation."
		}
		if sp.DspProfile == "" {
			sp.DspProfile = "field_radio"
		}
		if sp.PitchRate == 0 {
			sp.PitchRate = 0.97
		}
		if sp.VoiceStability == 0 {
			sp.VoiceStability = 0.44
		}
		if sp.VoiceStyle == 0 {
			sp.VoiceStyle = 0.46
		}
	case 1: // Tank Intercom (Sgt. Kowalski)
		if sp.ElevenVoiceID == "" {
			sp.ElevenVoiceID = "SOYHLrjzK2X1ezoPC6cr" // Harry — Fierce Young Tanker
		}
		if sp.OpenAiVoice == "" {
			sp.OpenAiVoice = "ash"
		}
		if sp.VoiceInstruct == "" {
			sp.VoiceInstruct = "Speak as a gritty, fast-talking 28-year-old American M41 tank commander calling targets over a loud armored tank intercom. High combat adrenaline, punchy delivery, cocky tanker attitude."
		}
		if sp.DspProfile == "" {
			sp.DspProfile = "tank_intercom"
		}
		if sp.PitchRate == 0 {
			sp.PitchRate = 1.02
		}
		if sp.VoiceStability == 0 {
			sp.VoiceStability = 0.38
		}
		if sp.VoiceStyle == 0 {
			sp.VoiceStyle = 0.54
		}
	case 2: // Hell Overlord (Lord Malakor)
		if sp.ElevenVoiceID == "" {
			sp.ElevenVoiceID = "pNInz6obpgDQGcFmaJgB" // Adam — Dominant Deep
		}
		if sp.OpenAiVoice == "" {
			sp.OpenAiVoice = "cedar"
		}
		if sp.VoiceInstruct == "" {
			sp.VoiceInstruct = "Speak as a colossal, ancient, thunderous demon warlord roaring with deep guttural menace and arrogant fury across a burning battlefield. Heavy weight on every syllable."
		}
		if sp.DspProfile == "" {
			sp.DspProfile = "abyssal_demon"
		}
		if sp.PitchRate == 0 {
			sp.PitchRate = 0.85
		}
		if sp.VoiceStability == 0 {
			sp.VoiceStability = 0.42
		}
		if sp.VoiceStyle == 0 {
			sp.VoiceStyle = 0.58
		}
	default: // Arcane Coven (Warlock Vexia)
		if sp.ElevenVoiceID == "" {
			sp.ElevenVoiceID = "pFZP5JQG7iQjIQuC4Bku" // Lily — Velvety Sorceress
		}
		if sp.OpenAiVoice == "" {
			sp.OpenAiVoice = "marin"
		}
		if sp.VoiceInstruct == "" {
			sp.VoiceInstruct = "Speak as a sinister, cold, aristocratic dark sorceress whispering lethal occult threats with velvety confidence and dangerous calm."
		}
		if sp.DspProfile == "" {
			sp.DspProfile = "occult_echo"
		}
		if sp.PitchRate == 0 {
			sp.PitchRate = 0.96
		}
		if sp.VoiceStability == 0 {
			sp.VoiceStability = 0.40
		}
		if sp.VoiceStyle == 0 {
			sp.VoiceStyle = 0.52
		}
	}
	return sp
}

func mustRun(name string, args ...string) {
	cmd := exec.Command(name, args...)
	out, err := cmd.CombinedOutput()
	if err != nil {
		fmt.Fprintf(os.Stderr, "artery-dialogue-pack: %s %v failed: %v\n%s\n", name, args, err, string(out))
		os.Exit(1)
	}
}

func runStdout(name string, args ...string) ([]byte, error) {
	cmd := exec.Command(name, args...)
	var stdout, stderr bytes.Buffer
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr
	if err := cmd.Run(); err != nil {
		return nil, fmt.Errorf("%s %v failed: %v\n%s", name, args, err, stderr.String())
	}
	return stdout.Bytes(), nil
}

func fetchOpenAiTtsLine(openAiKey string, sp SpeakerSpec, text, dstPath string) error {
	voicesToTry := []string{sp.OpenAiVoice, "onyx", "coral"}
	client := &http.Client{Timeout: 60 * time.Second}
	var lastErr error
	for _, voiceName := range voicesToTry {
		if voiceName == "" {
			continue
		}
		payload := map[string]any{
			"model":           "gpt-4o-mini-tts",
			"voice":           voiceName,
			"input":           text,
			"instructions":    sp.VoiceInstruct,
			"response_format": "mp3",
		}
		bodyBytes, _ := json.Marshal(payload)
		for attempt := 0; attempt < 4; attempt++ {
			if attempt > 0 {
				time.Sleep(time.Duration(attempt*1400) * time.Millisecond)
			}
			req, err := http.NewRequest("POST", "https://api.openai.com/v1/audio/speech", bytes.NewReader(bodyBytes))
			if err != nil {
				return err
			}
			req.Header.Set("Authorization", "Bearer "+openAiKey)
			req.Header.Set("Content-Type", "application/json")
			resp, err := client.Do(req)
			if err != nil {
				lastErr = err
				continue
			}
			data, readErr := io.ReadAll(resp.Body)
			resp.Body.Close()
			if readErr != nil {
				lastErr = readErr
				continue
			}
			if resp.StatusCode == 429 || resp.StatusCode >= 500 {
				lastErr = fmt.Errorf("OpenAI TTS HTTP %d: %s", resp.StatusCode, string(data))
				continue
			}
			if resp.StatusCode == 400 {
				// Voice enum fallback (e.g. if cedar/marin unsupported on older tier, fall back to onyx/coral)
				lastErr = fmt.Errorf("OpenAI TTS HTTP 400 (%s): %s", voiceName, string(data))
				break
			}
			if resp.StatusCode != 200 {
				return fmt.Errorf("OpenAI TTS HTTP %d: %s", resp.StatusCode, string(data))
			}
			return os.WriteFile(dstPath, data, 0o644)
		}
	}
	return lastErr
}

func fetchTtsLine(elevenKey, openAiKey, modelID string, sp SpeakerSpec, text, dstPath string) error {
	if st, err := os.Stat(dstPath); err == nil && st.Size() > 800 {
		return nil
	}
	if elevenKey != "" {
		payload := map[string]any{
			"text":     text,
			"model_id": modelID,
			"voice_settings": map[string]any{
				"stability":         sp.VoiceStability,
				"similarity_boost":  0.80,
				"style":             sp.VoiceStyle,
				"use_speaker_boost": true,
			},
		}
		bodyBytes, _ := json.Marshal(payload)
		url := fmt.Sprintf("https://api.elevenlabs.io/v1/text-to-speech/%s?output_format=mp3_44100_128", sp.ElevenVoiceID)

		client := &http.Client{Timeout: 60 * time.Second}
		var lastErr error
		quotaHit := false
		for attempt := 0; attempt < 3; attempt++ {
			if attempt > 0 {
				time.Sleep(time.Duration(attempt*1500) * time.Millisecond)
			}
			req, err := http.NewRequest("POST", url, bytes.NewReader(bodyBytes))
			if err != nil {
				return err
			}
			req.Header.Set("xi-api-key", elevenKey)
			req.Header.Set("Content-Type", "application/json")

			resp, err := client.Do(req)
			if err != nil {
				lastErr = err
				continue
			}
			data, readErr := io.ReadAll(resp.Body)
			resp.Body.Close()
			if readErr != nil {
				lastErr = readErr
				continue
			}
			if resp.StatusCode == 200 {
				return os.WriteFile(dstPath, data, 0o644)
			}
			if strings.Contains(string(data), "quota_exceeded") || resp.StatusCode == 401 || resp.StatusCode == 402 {
				quotaHit = true
				lastErr = fmt.Errorf("ElevenLabs HTTP %d: %s", resp.StatusCode, string(data))
				break
			}
			if resp.StatusCode == 429 || resp.StatusCode >= 500 {
				lastErr = fmt.Errorf("ElevenLabs HTTP %d: %s", resp.StatusCode, string(data))
				continue
			}
			lastErr = fmt.Errorf("ElevenLabs HTTP %d: %s", resp.StatusCode, string(data))
			break
		}
		if !quotaHit && openAiKey == "" {
			return lastErr
		}
	}
	if openAiKey != "" {
		return fetchOpenAiTtsLine(openAiKey, sp, text, dstPath)
	}
	return fmt.Errorf("neither ELEVENLABS_API_KEY (with quota) nor OPENAI_API_KEY available for %s", dstPath)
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

func buildVoiceAtlas(m DialogueManifest, speakerMap map[string]SpeakerSpec, voCacheDir, voOutDir, tmpDir string) (string, map[string][2]int, map[string]int, error) {
	if err := os.MkdirAll(voCacheDir, 0o755); err != nil {
		return "", nil, nil, err
	}
	if err := os.MkdirAll(voOutDir, 0o755); err != nil {
		return "", nil, nil, err
	}

	modelID := m.ModelID
	if modelID == "" {
		modelID = "eleven_multilingual_v2"
	}
	gainDB := m.GainDB
	if gainDB == 0 {
		gainDB = 2.4
	}

	var items []voItem
	for _, sc := range m.Scenes {
		for _, n := range sc.Nodes {
			sp := resolveSpeakerDefaults(speakerMap[n.Speaker])
			txt := strings.TrimSpace(n.TtsText)
			if txt == "" {
				txt = strings.TrimSpace(n.Text)
			}
			h := sha256.Sum256([]byte(sp.ElevenVoiceID + "|" + modelID + "|" + txt))
			tag := hex.EncodeToString(h[:])[:10]
			items = append(items, voItem{
				Key:       fmt.Sprintf("%s:%s", sc.ID, n.ID),
				CacheBase: fmt.Sprintf("%s__%s_%s.mp3", sc.ID, n.ID, tag),
				Speaker:   sp,
				Text:      txt,
			})
		}
	}
	for _, bk := range m.Barks {
		sp := resolveSpeakerDefaults(speakerMap[bk.Speaker])
		txt := strings.TrimSpace(bk.TtsText)
		if txt == "" {
			txt = strings.TrimSpace(bk.Text)
		}
		h := sha256.Sum256([]byte(sp.ElevenVoiceID + "|" + modelID + "|" + txt))
		tag := hex.EncodeToString(h[:])[:10]
		items = append(items, voItem{
			Key:       fmt.Sprintf("bark:%s", bk.ID),
			CacheBase: fmt.Sprintf("bark__%s_%s.mp3", bk.ID, tag),
			Speaker:   sp,
			Text:      txt,
			BarkID:    bk.ID,
		})
	}

	sort.Slice(items, func(i, j int) bool { return items[i].Key < items[j].Key })

	elevenKey := os.Getenv("ELEVENLABS_API_KEY")
	openAiKey := os.Getenv("OPENAI_API_KEY")
	sem := make(chan struct{}, 3)
	var wg sync.WaitGroup
	var mu sync.Mutex
	var firstErr error

	for _, it := range items {
		item := it
		dstPath := filepath.Join(voCacheDir, item.CacheBase)
		if st, err := os.Stat(dstPath); err == nil && st.Size() > 800 {
			continue
		}
		if elevenKey == "" && openAiKey == "" {
			return "", nil, nil, fmt.Errorf("missing cached dialogue VO %s and neither ELEVENLABS_API_KEY nor OPENAI_API_KEY is set", dstPath)
		}
		wg.Add(1)
		go func() {
			defer wg.Done()
			sem <- struct{}{}
			defer func() { <-sem }()
			fmt.Printf("[dialogue-vo] synthesizing %s (%s)...\n", item.Key, item.Speaker.Name)
			if err := fetchTtsLine(elevenKey, openAiKey, modelID, item.Speaker, item.Text, dstPath); err != nil {
				mu.Lock()
				if firstErr == nil {
					firstErr = fmt.Errorf("%s: %w", item.Key, err)
				}
				mu.Unlock()
			}
		}()
	}
	wg.Wait()
	if firstErr != nil {
		return "", nil, nil, firstErr
	}

	const sampleRate = 44100
	const bytesPerFrame = 2 // 16-bit mono PCM
	const padMs = 150
	const padFrames = (padMs * sampleRate) / 1000

	var masterPCM bytes.Buffer
	totalFrames := 0
	sprites := make(map[string][2]int, len(items))
	barkDurs := make(map[string]int)

	for _, item := range items {
		rawMp3 := filepath.Join(voCacheDir, item.CacheBase)
		pr := item.Speaker.PitchRate
		if pr <= 0 {
			pr = 1.0
		}
		// Compensate tempo moderately when formant/pitch-shifting deep demon voices so cadence stays commanding!
		tempoComp := 1.0
		if math.Abs(pr-1.0) > 0.015 {
			tempoComp = math.Min(1.22, math.Max(0.86, 1.0/math.Pow(pr, 0.78)))
		}
		pitchChain := ""
		if math.Abs(pr-1.0) > 0.015 {
			pitchChain = fmt.Sprintf("asetrate=%.1f,aresample=44100,atempo=%.3f,", 44100.0*pr, tempoComp)
		}
		extraEq := "equalizer=f=2750:t=q:w=1.1:g=2.4,"
		if item.Speaker.DspProfile == "abyssal_demon" {
			extraEq = "equalizer=f=95:t=q:w=0.9:g=4.5,equalizer=f=2100:t=q:w=1.2:g=2.2,"
		} else if item.Speaker.DspProfile == "occult_echo" {
			extraEq = "equalizer=f=3400:t=q:w=1.1:g=2.8,"
		}

		af := fmt.Sprintf(
			"%shighpass=f=68,%sdynaudnorm=f=120:g=7:p=0.92,silenceremove=start_periods=1:start_duration=0.01:start_threshold=-42dB:detection=peak,areverse,silenceremove=start_periods=1:start_duration=0.02:start_threshold=-44dB:detection=peak,afade=t=in:st=0:d=0.022,areverse,volume=%.1fdB,alimiter=limit=0.93,afade=t=in:st=0:d=0.008",
			pitchChain, extraEq, gainDB,
		)
		pcmBytes, err := runStdout("ffmpeg", "-v", "error", "-i", rawMp3, "-af", af, "-ar", "44100", "-ac", "1", "-f", "s16le", "-acodec", "pcm_s16le", "pipe:1")
		if err != nil {
			return "", nil, nil, fmt.Errorf("master %s: %w", item.Key, err)
		}
		frames := len(pcmBytes) / bytesPerFrame
		pcmBytes = pcmBytes[:frames*bytesPerFrame]
		startMs := int(math.Round(float64(totalFrames) * 1000.0 / float64(sampleRate)))
		durMs := int(math.Round(float64(frames) * 1000.0 / float64(sampleRate)))
		if durMs < 180 {
			return "", nil, nil, fmt.Errorf("VO clip %s unexpectedly short (%dms)", item.Key, durMs)
		}
		sprites[item.Key] = [2]int{startMs, durMs}
		if item.BarkID != "" {
			barkDurs[item.BarkID] = durMs
		}
		masterPCM.Write(pcmBytes)
		masterPCM.Write(make([]byte, padFrames*bytesPerFrame))
		totalFrames += frames + padFrames
	}

	pcmPath := filepath.Join(tmpDir, "dialogue-vo.pcm")
	if err := os.WriteFile(pcmPath, masterPCM.Bytes(), 0o644); err != nil {
		return "", nil, nil, err
	}

	webmOut := filepath.Join(voOutDir, "dialogue-vo.webm")
	mp3Out := filepath.Join(voOutDir, "dialogue-vo.mp3")
	mustRun("ffmpeg", "-y", "-f", "s16le", "-ar", "44100", "-ac", "1", "-i", pcmPath, "-c:a", "libopus", "-b:a", "48k", "-vbr", "on", webmOut)
	mustRun("ffmpeg", "-y", "-f", "s16le", "-ar", "44100", "-ac", "1", "-i", pcmPath, "-c:a", "libmp3lame", "-b:a", "64k", mp3Out)

	wb, _ := os.ReadFile(webmOut)
	sum := sha256.Sum256(wb)
	voVer := hex.EncodeToString(sum[:])[:8]
	totalSec := float64(totalFrames) / float64(sampleRate)
	fmt.Printf("OK artery-dialogue-pack VO atlas · %d actor lines (%.1fs) -> %d KB Opus webm (ver=%s)\n",
		len(items), totalSec, len(wb)/1024, voVer)
	return voVer, sprites, barkDurs, nil
}

func main() {
	manifestPath := flag.String("manifest", "pipelines/dialogue-manifest.json", "Path to dialogue manifest JSON")
	uiOut := flag.String("ui-out", "site/assets/ui", "Output directory for portraits-atlas.webp")
	voCache := flag.String("vo-cache", "", "Directory to cache raw ElevenLabs dialogue TTS clips")
	voOut := flag.String("vo-out", "", "Optional output directory for dual-codec dialogue-vo.{webm,mp3} voice atlas")
	voPublicBase := flag.String("vo-public", "./assets/audio", "Public URL prefix for dialogue-vo.{webm,mp3}")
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
	speakerByID := make(map[string]SpeakerSpec, len(m.Speakers))
	count := len(m.Speakers)

	for idx, rawSp := range m.Speakers {
		sp := resolveSpeakerDefaults(rawSp)
		speakerByID[sp.ID] = sp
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
			ID:         sp.ID,
			Name:       sp.Name,
			Role:       sp.Role,
			Freq:       sp.Freq,
			Faction:    sp.Faction,
			Side:       side,
			VoiceID:    sp.VoiceID,
			DspProfile: sp.DspProfile,
			Index:      idx,
			AtlasPos:   pct,
		}
	}

	stripPng := filepath.Join(tmpDir, "portraits_strip.png")
	appendArgs := append([]string{}, tilePngs...)
	appendArgs = append(appendArgs, "+append", stripPng)
	mustRun("magick", appendArgs...)

	atlasWebp := filepath.Join(*uiOut, "portraits-atlas.webp")
	mustRun("cwebp", "-quiet", "-q", fmt.Sprintf("%d", m.AtlasQuality), "-sharp_yuv", "-m", "6", stripPng, "-o", atlasWebp)

	var voVer string
	var voSprites map[string][2]int
	var barkDurs map[string]int
	if *voOut != "" {
		resolvedCache := *voCache
		if resolvedCache == "" {
			resolvedCache = filepath.Join(manifestDir, "raw_dialogue_vo")
		}
		var voErr error
		voVer, voSprites, barkDurs, voErr = buildVoiceAtlas(m, speakerByID, resolvedCache, *voOut, tmpDir)
		if voErr != nil {
			fmt.Fprintf(os.Stderr, "artery-dialogue-pack: build voice atlas: %v\n", voErr)
			os.Exit(1)
		}
	}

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
		if vd, ok := barkDurs[bk.ID]; ok && vd+500 > bk.DurationMs {
			bk.DurationMs = vd + 500
		}
		if bk.CooldownMs <= 0 {
			bk.CooldownMs = 6200
		}
		barksMap[bk.ID] = bk
	}

	pubBase := strings.TrimRight(*voPublicBase, "/")
	pack := PackedPack{
		Version:       ver,
		PortraitAtlas: "./assets/ui/portraits-atlas.webp",
		TileSize:      m.TileSize,
		SpeakerCount:  count,
		Speakers:      packedSpeakers,
		Scenes:        scenesMap,
		Barks:         barksMap,
	}
	if voVer != "" {
		pack.VoVersion = voVer
		pack.VoAtlasWebm = fmt.Sprintf("%s/dialogue-vo.webm?v=%s", pubBase, voVer)
		pack.VoAtlasMp3 = fmt.Sprintf("%s/dialogue-vo.mp3?v=%s", pubBase, voVer)
		pack.VoSprites = voSprites
	}

	metaBytes, _ := json.MarshalIndent(pack, "", "  ")
	if err := os.WriteFile(filepath.Join(*uiOut, "portraits-meta.json"), append(metaBytes, '\n'), 0o644); err != nil {
		fmt.Fprintf(os.Stderr, "artery-dialogue-pack: write meta: %v\n", err)
		os.Exit(1)
	}

	var js bytes.Buffer
	js.WriteString("// Auto-generated by `artery-dialogue-pack` — Verified Artery Console Dialogue Graph, Portrait Strip & Multi-Actor VO Atlas\n")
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
