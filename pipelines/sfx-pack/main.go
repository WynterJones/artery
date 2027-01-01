// artery-sfx-pack — Artery Studio-Foley & Howler.js Audio Sprite Sheet Pipeline (Go CLI)
// Generates/caches studio-grade foley via ElevenLabs Sound Generation v2 (or local CC0 WAV/MP3 files),
// strips leading dead-air silence for <3ms zero-latency game attack, loudness-balances & peak-limits
// every cue via ffmpeg, and packs:
//   1. Dual-codec Howler.js Audio Sprite Sheet (`sfx-atlas.webm` Opus + `sfx-atlas.mp3` Safari/iOS)
//   2. Optional seamless crossfaded background ambience loop (`ambience-loop.webm` + `ambience-loop.mp3`)
//   3. Auto-generated ES module `sfx-sprites.js` with exact [offsetMs, durationMs] coordinates.
//
// Usage:
//   artery-sfx-pack --manifest pipelines/sfx-manifest.json --cache pipelines/raw_sfx --out site/assets/audio --js-out site/src/sfx-sprites.js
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
	"regexp"
	"strconv"
	"sync"
	"time"
)

type CueSpec struct {
	ID         string  `json:"id"`
	Category   string  `json:"category"`
	Prompt     string  `json:"prompt"`
	GenDurSec  float64 `json:"gen_duration"`
	MaxDurSec  float64 `json:"max_duration"`
	GainDB     float64 `json:"gain_db"`
	Influence  float64 `json:"prompt_influence"`
	IsLoop     bool    `json:"is_loop"`
}

type SfxManifest struct {
	PadMs int       `json:"pad_ms"`
	Cues  []CueSpec `json:"cues"`
}

type SpriteEntry struct {
	OffsetMs   int    `json:"offsetMs"`
	DurationMs int    `json:"durationMs"`
	Category   string `json:"category"`
}

var maxVolRe = regexp.MustCompile(`max_volume:\s*(-?[0-9.]+)\s*dB`)

func probeMaxVolumeDB(filePath string) (float64, error) {
	cmd := exec.Command("ffmpeg", "-i", filePath, "-af", "volumedetect", "-f", "null", "-")
	out, _ := cmd.CombinedOutput()
	m := maxVolRe.FindSubmatch(out)
	if len(m) < 2 {
		return -99.0, fmt.Errorf("volumedetect failed on %s", filePath)
	}
	return strconv.ParseFloat(string(m[1]), 64)
}

const tangoFluxVersion = "fcdc421786888a045329d7c4e1874764433a2516b21f4c34bd3da4e054d04cf9"

func fetchReplicateTangoCue(repToken string, cue CueSpec, dstPath string) error {
	dur := int(math.Round(math.Max(2.0, math.Min(10.0, cue.GenDurSec))))
	reqBody, _ := json.Marshal(map[string]any{
		"version": tangoFluxVersion,
		"input": map[string]any{
			"prompt":         cue.Prompt,
			"duration":       dur,
			"steps":          28,
			"guidance_scale": 4.2,
		},
	})
	client := &http.Client{Timeout: 90 * time.Second}
	var lastErr error
	for attempt := 0; attempt < 3; attempt++ {
		if attempt > 0 {
			time.Sleep(time.Duration(attempt*1500) * time.Millisecond)
		}
		req, err := http.NewRequest("POST", "https://api.replicate.com/v1/predictions", bytes.NewReader(reqBody))
		if err != nil {
			return err
		}
		req.Header.Set("Authorization", "Bearer "+repToken)
		req.Header.Set("Content-Type", "application/json")
		req.Header.Set("Prefer", "wait=60")
		resp, err := client.Do(req)
		if err != nil {
			lastErr = err
			continue
		}
		raw, _ := io.ReadAll(resp.Body)
		resp.Body.Close()
		if resp.StatusCode >= 400 {
			lastErr = fmt.Errorf("Replicate HTTP %d: %s", resp.StatusCode, string(raw))
			continue
		}
		var pred struct {
			ID     string `json:"id"`
			Status string `json:"status"`
			Output any    `json:"output"`
			Error  any    `json:"error"`
		}
		if err := json.Unmarshal(raw, &pred); err != nil {
			lastErr = err
			continue
		}
		deadline := time.Now().Add(120 * time.Second)
		for pred.Status != "succeeded" && pred.Status != "failed" && pred.Status != "canceled" {
			if time.Now().After(deadline) {
				return fmt.Errorf("Replicate timeout for %s (%s)", cue.ID, pred.ID)
			}
			time.Sleep(1800 * time.Millisecond)
			pReq, _ := http.NewRequest("GET", "https://api.replicate.com/v1/predictions/"+pred.ID, nil)
			pReq.Header.Set("Authorization", "Bearer "+repToken)
			pResp, pErr := client.Do(pReq)
			if pErr != nil {
				continue
			}
			pRaw, _ := io.ReadAll(pResp.Body)
			pResp.Body.Close()
			_ = json.Unmarshal(pRaw, &pred)
		}
		if pred.Status != "succeeded" {
			lastErr = fmt.Errorf("Replicate %s failed: %v", cue.ID, pred.Error)
			continue
		}
		outURL, _ := pred.Output.(string)
		if outURL == "" {
			if arr, ok := pred.Output.([]any); ok && len(arr) > 0 {
				outURL, _ = arr[0].(string)
			}
		}
		if outURL == "" {
			lastErr = fmt.Errorf("Replicate %s empty output URL", cue.ID)
			continue
		}
		dlResp, dlErr := client.Get(outURL)
		if dlErr != nil {
			lastErr = dlErr
			continue
		}
		wavBytes, _ := io.ReadAll(dlResp.Body)
		dlResp.Body.Close()
		tmpWav := dstPath + ".tmp.wav"
		if err := os.WriteFile(tmpWav, wavBytes, 0o644); err != nil {
			return err
		}
		err = runCmd("ffmpeg", "-y", "-v", "error", "-i", tmpWav, "-ar", "44100", "-ac", "2", "-c:a", "libmp3lame", "-b:a", "160k", dstPath)
		_ = os.Remove(tmpWav)
		if err != nil {
			lastErr = err
			continue
		}
		return nil
	}
	return lastErr
}

func fetchStudioCue(elevenKey, repToken string, cue CueSpec, dstPath string) error {
	if elevenKey != "" {
		err := fetchElevenLabsCue(elevenKey, cue, dstPath)
		if err == nil {
			return nil
		}
		if repToken != "" {
			fmt.Printf("[fallback] ElevenLabs unavailable for %s (%v); using Replicate TangoFlux...\n", cue.ID, err)
			return fetchReplicateTangoCue(repToken, cue, dstPath)
		}
		return err
	}
	if repToken != "" {
		return fetchReplicateTangoCue(repToken, cue, dstPath)
	}
	return fmt.Errorf("neither ELEVENLABS_API_KEY nor REPLICATE_API_TOKEN is set")
}

func fetchElevenLabsCue(apiKey string, cue CueSpec, dstPath string) error {
	minPeakDB := -24.0
	if cue.IsLoop {
		minPeakDB = -22.0
	}
	if st, err := os.Stat(dstPath); err == nil && st.Size() > 512 {
		if peak, pErr := probeMaxVolumeDB(dstPath); pErr == nil && peak >= minPeakDB {
			return nil
		}
		_ = os.Remove(dstPath)
	}
	inf := cue.Influence
	if inf <= 0 {
		inf = 0.55
	}
	// Minimum 0.85s generation window prevents diffusion edge-clipping on ultra-short gunshots/clicks
	genDur := math.Max(0.85, math.Min(22.0, cue.GenDurSec))
	payload := map[string]any{
		"text":             cue.Prompt,
		"duration_seconds": genDur,
		"prompt_influence": inf,
	}
	bodyBytes, _ := json.Marshal(payload)

	client := &http.Client{Timeout: 60 * time.Second}
	var lastErr error
	for attempt := 0; attempt < 4; attempt++ {
		if attempt > 0 {
			time.Sleep(time.Duration(attempt*1500) * time.Millisecond)
		}
		req, err := http.NewRequest("POST", "https://api.elevenlabs.io/v1/sound-generation", bytes.NewReader(bodyBytes))
		if err != nil {
			return err
		}
		req.Header.Set("xi-api-key", apiKey)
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
			lastErr = fmt.Errorf("HTTP %d: %s", resp.StatusCode, string(data))
			continue
		}
		if resp.StatusCode != 200 {
			return fmt.Errorf("HTTP %d for %s: %s", resp.StatusCode, cue.ID, string(data))
		}
		if err := os.WriteFile(dstPath, data, 0o644); err != nil {
			return err
		}
		peak, pErr := probeMaxVolumeDB(dstPath)
		if pErr == nil && peak < minPeakDB {
			fmt.Printf("[retry] %s peak %.1f dB < %.1f dB floor, regenerating...\n", cue.ID, peak, minPeakDB)
			_ = os.Remove(dstPath)
			lastErr = fmt.Errorf("cue %s too quiet (%.1f dB)", cue.ID, peak)
			continue
		}
		return nil
	}
	return lastErr
}

func runCmd(name string, args ...string) error {
	cmd := exec.Command(name, args...)
	out, err := cmd.CombinedOutput()
	if err != nil {
		return fmt.Errorf("%s %v failed: %v\n%s", name, args, err, string(out))
	}
	return nil
}

func runCmdStdout(name string, args ...string) ([]byte, error) {
	cmd := exec.Command(name, args...)
	var stdout, stderr bytes.Buffer
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr
	if err := cmd.Run(); err != nil {
		return nil, fmt.Errorf("%s %v failed: %v\n%s", name, args, err, stderr.String())
	}
	return stdout.Bytes(), nil
}

func main() {
	manifestPath := flag.String("manifest", "pipelines/sfx-manifest.json", "Path to SFX manifest JSON")
	cacheDir := flag.String("cache", "pipelines/raw_sfx", "Directory to cache raw studio foley MP3s")
	outDir := flag.String("out", "site/assets/audio", "Output directory for packed WebM/MP3 sprite sheets")
	jsOut := flag.String("js-out", "site/src/sfx-sprites.js", "Output ES module with Howler sprite offsets")
	flag.Parse()

	raw, err := os.ReadFile(*manifestPath)
	if err != nil {
		fmt.Fprintf(os.Stderr, "artery-sfx-pack: read manifest: %v\n", err)
		os.Exit(1)
	}
	var m SfxManifest
	if err := json.Unmarshal(raw, &m); err != nil {
		fmt.Fprintf(os.Stderr, "artery-sfx-pack: parse manifest: %v\n", err)
		os.Exit(1)
	}
	if m.PadMs <= 0 {
		m.PadMs = 140
	}

	if err := os.MkdirAll(*cacheDir, 0o755); err != nil {
		fmt.Fprintf(os.Stderr, "artery-sfx-pack: mkdir cache: %v\n", err)
		os.Exit(1)
	}
	if err := os.MkdirAll(*outDir, 0o755); err != nil {
		fmt.Fprintf(os.Stderr, "artery-sfx-pack: mkdir out: %v\n", err)
		os.Exit(1)
	}

	apiKey := os.Getenv("ELEVENLABS_API_KEY")
	repToken := os.Getenv("REPLICATE_API_TOKEN")

	// Stage 1: Fetch missing studio foley cues with 5 parallel workers
	sem := make(chan struct{}, 5)
	var wg sync.WaitGroup
	var mu sync.Mutex
	var fetchErr error

	for _, c := range m.Cues {
		cue := c
		rawPath := filepath.Join(*cacheDir, cue.ID+".mp3")
		minPeakDB := -24.0
		if cue.IsLoop {
			minPeakDB = -22.0
		}
		if st, err := os.Stat(rawPath); err == nil && st.Size() > 512 {
			if peak, pErr := probeMaxVolumeDB(rawPath); pErr == nil && peak >= minPeakDB {
				continue
			}
			fmt.Printf("[audit] cached %s below %.1f dB peak floor, regenerating...\n", cue.ID, minPeakDB)
			_ = os.Remove(rawPath)
		}
		if apiKey == "" && repToken == "" {
			fmt.Fprintf(os.Stderr, "artery-sfx-pack: missing cached %s and neither ELEVENLABS_API_KEY nor REPLICATE_API_TOKEN set\n", rawPath)
			os.Exit(1)
		}
		wg.Add(1)
		go func() {
			defer wg.Done()
			sem <- struct{}{}
			defer func() { <-sem }()
			fmt.Printf("[fetch] generating studio foley: %s (%.1fs)...\n", cue.ID, cue.GenDurSec)
			if err := fetchStudioCue(apiKey, repToken, cue, rawPath); err != nil {
				mu.Lock()
				if fetchErr == nil {
					fetchErr = err
				}
				mu.Unlock()
			}
		}()
	}
	wg.Wait()
	if fetchErr != nil {
		fmt.Fprintf(os.Stderr, "artery-sfx-pack: generation error: %v\n", fetchErr)
		os.Exit(1)
	}

	tmpDir, err := os.MkdirTemp("", "artery-sfx-pack-*")
	if err != nil {
		fmt.Fprintf(os.Stderr, "artery-sfx-pack: tmpdir: %v\n", err)
		os.Exit(1)
	}
	defer os.RemoveAll(tmpDir)

	// Stage 2: Master every one-shot cue into sample-exact 44.1 kHz 16-bit stereo PCM in memory (0ms drift)
	const sampleRate = 44100
	const bytesPerFrame = 4 // 2 channels * 16-bit signed LE
	padFrames := (m.PadMs * sampleRate) / 1000
	padPCM := make([]byte, padFrames*bytesPerFrame)

	var masterPCM bytes.Buffer
	sprites := make([]struct {
		ID  string
		Ent SpriteEntry
	}, 0, len(m.Cues))

	totalFrames := 0
	hasLoop := false

	for _, cue := range m.Cues {
		rawPath := filepath.Join(*cacheDir, cue.ID+".mp3")
		if cue.IsLoop {
			hasLoop = true
			// Build true zero-seam equal-power crossfaded stereo ambience loop (end wraps continuously into t=0.9s start)!
			loopWav := filepath.Join(tmpDir, "loop.wav")
			endSec := math.Max(2.5, cue.MaxDurSec)
			fc := fmt.Sprintf(
				"[0:a]highpass=f=45,lowpass=f=9500,volume=%.1fdB,asplit=2[a][b];[a]atrim=0.90:%.2f,asetpts=PTS-STARTPTS[main];[b]atrim=0.00:0.90,asetpts=PTS-STARTPTS[head];[main][head]acrossfade=d=0.86:c1=qsin:c2=qsin[out]",
				cue.GainDB, endSec,
			)
			if err := runCmd("ffmpeg", "-y", "-i", rawPath, "-filter_complex", fc, "-map", "[out]", "-ar", "44100", "-ac", "2", "-c:a", "pcm_s16le", loopWav); err != nil {
				fmt.Fprintf(os.Stderr, "artery-sfx-pack: loop master %s: %v\n", cue.ID, err)
				os.Exit(1)
			}
			if err := runCmd("ffmpeg", "-y", "-i", loopWav, "-c:a", "libopus", "-b:a", "56k", filepath.Join(*outDir, "ambience-loop.webm")); err != nil {
				fmt.Fprintf(os.Stderr, "artery-sfx-pack: loop webm: %v\n", err)
				os.Exit(1)
			}
			if err := runCmd("ffmpeg", "-y", "-i", loopWav, "-c:a", "libmp3lame", "-b:a", "80k", filepath.Join(*outDir, "ambience-loop.mp3")); err != nil {
				fmt.Fprintf(os.Stderr, "artery-sfx-pack: loop mp3: %v\n", err)
				os.Exit(1)
			}
			continue
		}

		maxDur := cue.MaxDurSec
		if maxDur <= 0 {
			maxDur = cue.GenDurSec
		}
		fadeOutDur := math.Min(0.038, maxDur*0.22)

		// Category-tuned warm console high-cut + 3.6 kHz anti-shrill de-harshing EQ (zero piercing whistle/ear fatigue!)
		lpHz := 7600
		deHarshDB := -3.5
		bassBoostDB := 0.0
		switch cue.Category {
		case "airstrike":
			lpHz = 2900
			deHarshDB = -8.5
			bassBoostDB = 4.5
		case "explosion", "cannon", "siege":
			lpHz = 4800
			deHarshDB = -5.0
			bassBoostDB = 3.0
		case "weapon", "melee", "weld", "occult":
			lpHz = 5800
			deHarshDB = -4.5
			bassBoostDB = 1.8
		case "jackpot":
			lpHz = 4100
			deHarshDB = -7.5
			bassBoostDB = 1.6
		case "slot", "ui":
			lpHz = 5200
			deHarshDB = -5.5
			bassBoostDB = 1.4
		}

		// Normalize BEFORE peak-based leading silence strip so fast transients are never misclassified as silence
		af := fmt.Sprintf(
			"highpass=f=32,equalizer=f=110:t=q:w=0.9:g=%.1f,equalizer=f=3600:t=q:w=1.1:g=%.1f,lowpass=f=%d,dynaudnorm=f=75:g=5:p=0.92,silenceremove=start_periods=1:start_duration=0.002:start_threshold=-38dB:detection=peak,atrim=0:%.3f,asetpts=PTS-STARTPTS,volume=%.1fdB,alimiter=limit=0.92,afade=t=in:st=0:d=0.002,areverse,afade=t=in:st=0:d=%.3f,areverse",
			bassBoostDB, deHarshDB, lpHz, maxDur, cue.GainDB, fadeOutDur,
		)
		pcmBytes, err := runCmdStdout("ffmpeg", "-v", "error", "-i", rawPath, "-af", af, "-ar", "44100", "-ac", "2", "-f", "s16le", "-acodec", "pcm_s16le", "pipe:1")
		if err != nil {
			fmt.Fprintf(os.Stderr, "artery-sfx-pack: master %s: %v\n", cue.ID, err)
			os.Exit(1)
		}
		// Align strictly to 4-byte stereo frame boundary
		cueFrames := len(pcmBytes) / bytesPerFrame
		pcmBytes = pcmBytes[:cueFrames*bytesPerFrame]

		offsetMs := int(math.Round(float64(totalFrames) * 1000.0 / float64(sampleRate)))
		durMs := int(math.Round(float64(cueFrames) * 1000.0 / float64(sampleRate)))
		if durMs < 45 {
			fmt.Fprintf(os.Stderr, "artery-sfx-pack: FAIL cue %s mastered to %dms (<45ms floor)\n", cue.ID, durMs)
			os.Exit(1)
		}

		sprites = append(sprites, struct {
			ID  string
			Ent SpriteEntry
		}{
			ID: cue.ID,
			Ent: SpriteEntry{
				OffsetMs:   offsetMs,
				DurationMs: durMs,
				Category:   cue.Category,
			},
		})

		masterPCM.Write(pcmBytes)
		masterPCM.Write(padPCM)
		totalFrames += cueFrames + padFrames
	}

	rawMasterPath := filepath.Join(tmpDir, "atlas_master.pcm")
	if err := os.WriteFile(rawMasterPath, masterPCM.Bytes(), 0o644); err != nil {
		fmt.Fprintf(os.Stderr, "artery-sfx-pack: write master pcm: %v\n", err)
		os.Exit(1)
	}

	webmOut := filepath.Join(*outDir, "sfx-atlas.webm")
	mp3Out := filepath.Join(*outDir, "sfx-atlas.mp3")
	if err := runCmd("ffmpeg", "-y", "-f", "s16le", "-ar", "44100", "-ac", "2", "-i", rawMasterPath, "-c:a", "libopus", "-b:a", "72k", "-vbr", "on", webmOut); err != nil {
		fmt.Fprintf(os.Stderr, "artery-sfx-pack: encode webm: %v\n", err)
		os.Exit(1)
	}
	if err := runCmd("ffmpeg", "-y", "-f", "s16le", "-ar", "44100", "-ac", "2", "-i", rawMasterPath, "-c:a", "libmp3lame", "-b:a", "96k", mp3Out); err != nil {
		fmt.Fprintf(os.Stderr, "artery-sfx-pack: encode mp3: %v\n", err)
		os.Exit(1)
	}
	cursorMs := int(math.Round(float64(totalFrames) * 1000.0 / float64(sampleRate)))

	// Stage 3: Emit ES module `sfx-sprites.js` for Howler.js + ArteryAudioDirector
	webmBytes, _ := os.ReadFile(webmOut)
	sum := sha256.Sum256(webmBytes)
	ver := hex.EncodeToString(sum[:])[:8]

	var js bytes.Buffer
	js.WriteString("// Auto-generated by `artery-sfx-pack` — Howler.js Studio-Foley Audio Sprite Map\n")
	fmt.Fprintf(&js, "export const SFX_VERSION = '%s';\n\n", ver)
	js.WriteString("export const SFX_SPRITES = {\n")
	for _, sp := range sprites {
		fmt.Fprintf(&js, "  %s: [%d, %d],\n", jsKey(sp.ID), sp.Ent.OffsetMs, sp.Ent.DurationMs)
	}
	js.WriteString("};\n\n")
	fmt.Fprintf(&js, "export const HAS_AMBIENCE_LOOP = %v;\n", hasLoop)

	if err := os.MkdirAll(filepath.Dir(*jsOut), 0o755); err != nil {
		fmt.Fprintf(os.Stderr, "artery-sfx-pack: mkdir js-out: %v\n", err)
		os.Exit(1)
	}
	if err := os.WriteFile(*jsOut, js.Bytes(), 0o644); err != nil {
		fmt.Fprintf(os.Stderr, "artery-sfx-pack: write js: %v\n", err)
		os.Exit(1)
	}

	stWebm, _ := os.Stat(webmOut)
	stMp3, _ := os.Stat(mp3Out)
	fmt.Printf("OK artery-sfx-pack · %d studio cues (%.1fs) -> %s (%d KB) + %s (%d KB)\n",
		len(sprites), float64(cursorMs)/1000.0, webmOut, stWebm.Size()/1024, mp3Out, stMp3.Size()/1024)
}

var plainKey = regexp.MustCompile(`^[A-Za-z_$][\w$]*$`)

// jsKey quotes a cue name that JavaScript wouldn't take as it is, like mag-out.
func jsKey(id string) string {
	if plainKey.MatchString(id) {
		return id
	}
	return strconv.Quote(id)
}
