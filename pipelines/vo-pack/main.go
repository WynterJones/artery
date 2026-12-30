// artery-vo-pack — Artery Voiced Cutscene & Sample-Exact Beat Timeline Pipeline (Go CLI)
// Synthesizes/caches character voiceover beats via ElevenLabs TTS v1 (`eleven_multilingual_v2`),
// trims leading/trailing silence, masters vocal presence & loudness in sample-exact 44.1 kHz PCM,
// packs dual-codec per-scene voice streams (`site/assets/audio/vo/<scene>.{webm,mp3}`),
// and emits `site/src/story-cues.js` with exact [startMs, endMs, shot, title, subtitle] beat cues.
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
	"sync"
	"time"
)

type BeatSpec struct {
	ID           string `json:"id"`
	VoiceID      string `json:"voice_id"`
	OpenAiVoice  string `json:"openai_voice,omitempty"`
	Instructions string `json:"instructions,omitempty"`
	Shot         string `json:"shot"`
	Title        string `json:"title"`
	Subtitle     string `json:"subtitle"`
	TtsText      string `json:"tts_text"`
	PauseMs      int    `json:"pause_ms"`
}

type SceneSpec struct {
	ID    string     `json:"id"`
	Beats []BeatSpec `json:"beats"`
}

type VoManifest struct {
	DefaultVoiceID string      `json:"default_voice_id"`
	ModelID        string      `json:"model_id"`
	GainDB         float64     `json:"gain_db"`
	Scenes         []SceneSpec `json:"scenes"`
}

type PackedBeat struct {
	ID       string `json:"id"`
	Shot     string `json:"shot"`
	Title    string `json:"title"`
	Subtitle string `json:"subtitle"`
	StartMs  int    `json:"startMs"`
	EndMs    int    `json:"endMs"`
}

type PackedScene struct {
	ID         string       `json:"id"`
	Version    string       `json:"version"`
	DurationMs int          `json:"durationMs"`
	Beats      []PackedBeat `json:"beats"`
}

func fetchOpenAiBeat(openAiKey, openAiVoice, instructions, text, dstPath string) error {
	voicesToTry := []string{openAiVoice, "onyx", "coral"}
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
			"response_format": "mp3",
		}
		if instructions != "" {
			payload["instructions"] = instructions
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

func fetchTtsBeat(apiKey, openAiKey, voiceID, openAiVoice, instructions, modelID, text, dstPath string) error {
	if st, err := os.Stat(dstPath); err == nil && st.Size() > 1024 {
		return nil
	}
	var elevenErr error
	if apiKey != "" {
		payload := map[string]any{
			"text":     text,
			"model_id": modelID,
			"voice_settings": map[string]any{
				"stability":         0.42,
				"similarity_boost":  0.80,
				"style":             0.48,
				"use_speaker_boost": true,
			},
		}
		bodyBytes, _ := json.Marshal(payload)
		url := fmt.Sprintf("https://api.elevenlabs.io/v1/text-to-speech/%s?output_format=mp3_44100_128", voiceID)

		client := &http.Client{Timeout: 60 * time.Second}
		for attempt := 0; attempt < 3; attempt++ {
			if attempt > 0 {
				time.Sleep(time.Duration(attempt*1500) * time.Millisecond)
			}
			req, err := http.NewRequest("POST", url, bytes.NewReader(bodyBytes))
			if err != nil {
				elevenErr = err
				break
			}
			req.Header.Set("xi-api-key", apiKey)
			req.Header.Set("Content-Type", "application/json")

			resp, err := client.Do(req)
			if err != nil {
				elevenErr = err
				continue
			}
			data, readErr := io.ReadAll(resp.Body)
			resp.Body.Close()
			if readErr != nil {
				elevenErr = readErr
				continue
			}
			if resp.StatusCode == 429 || resp.StatusCode >= 500 {
				elevenErr = fmt.Errorf("HTTP %d: %s", resp.StatusCode, string(data))
				continue
			}
			if resp.StatusCode != 200 {
				elevenErr = fmt.Errorf("HTTP %d: %s", resp.StatusCode, string(data))
				break
			}
			return os.WriteFile(dstPath, data, 0o644)
		}
	}
	if openAiKey != "" {
		return fetchOpenAiBeat(openAiKey, openAiVoice, instructions, text, dstPath)
	}
	if elevenErr != nil {
		return elevenErr
	}
	return fmt.Errorf("neither ELEVENLABS_API_KEY nor OPENAI_API_KEY succeeded")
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
	manifestPath := flag.String("manifest", "pipelines/vo-manifest.json", "Path to VO manifest JSON")
	cacheDir := flag.String("cache", "pipelines/raw_vo", "Directory to cache raw TTS MP3 beats")
	outDir := flag.String("out", "site/assets/audio/vo", "Output directory for dual-codec scene VO streams")
	jsOut := flag.String("js-out", "site/src/story-cues.js", "Output ES module with sample-accurate story beat timelines")
	flag.Parse()

	raw, err := os.ReadFile(*manifestPath)
	if err != nil {
		fmt.Fprintf(os.Stderr, "artery-vo-pack: read manifest: %v\n", err)
		os.Exit(1)
	}
	var m VoManifest
	if err := json.Unmarshal(raw, &m); err != nil {
		fmt.Fprintf(os.Stderr, "artery-vo-pack: parse manifest: %v\n", err)
		os.Exit(1)
	}
	if m.DefaultVoiceID == "" {
		m.DefaultVoiceID = "N2lVS1w4EtoT3dr4eOWO" // Callum (Husky General Vance)
	}
	if m.ModelID == "" {
		m.ModelID = "eleven_multilingual_v2"
	}

	if err := os.MkdirAll(*cacheDir, 0o755); err != nil {
		fmt.Fprintf(os.Stderr, "artery-vo-pack: mkdir cache: %v\n", err)
		os.Exit(1)
	}
	if err := os.MkdirAll(*outDir, 0o755); err != nil {
		fmt.Fprintf(os.Stderr, "artery-vo-pack: mkdir out: %v\n", err)
		os.Exit(1)
	}

	apiKey := os.Getenv("ELEVENLABS_API_KEY")
	openAiKey := os.Getenv("OPENAI_API_KEY")

	// Stage 1: Synthesize all missing TTS beats with 3 parallel workers
	sem := make(chan struct{}, 3)
	var wg sync.WaitGroup
	var mu sync.Mutex
	var fetchErr error

	for _, sc := range m.Scenes {
		for _, b := range sc.Beats {
			beat := b
			vid := beat.VoiceID
			if vid == "" {
				vid = m.DefaultVoiceID
			}
			rawPath := filepath.Join(*cacheDir, beat.ID+".mp3")
			if st, err := os.Stat(rawPath); err == nil && st.Size() > 1024 {
				continue
			}
			if apiKey == "" && openAiKey == "" {
				fmt.Fprintf(os.Stderr, "artery-vo-pack: missing cached %s and neither ELEVENLABS_API_KEY nor OPENAI_API_KEY set\n", rawPath)
				os.Exit(1)
			}
			wg.Add(1)
			go func() {
				defer wg.Done()
				sem <- struct{}{}
				defer func() { <-sem }()
				fmt.Printf("[vo] synthesizing beat: %s...\n", beat.ID)
				if err := fetchTtsBeat(apiKey, openAiKey, vid, beat.OpenAiVoice, beat.Instructions, m.ModelID, beat.TtsText, rawPath); err != nil {
					mu.Lock()
					if fetchErr == nil {
						fetchErr = err
					}
					mu.Unlock()
				}
			}()
		}
	}
	wg.Wait()
	if fetchErr != nil {
		fmt.Fprintf(os.Stderr, "artery-vo-pack: TTS error: %v\n", fetchErr)
		os.Exit(1)
	}

	tmpDir, err := os.MkdirTemp("", "artery-vo-pack-*")
	if err != nil {
		fmt.Fprintf(os.Stderr, "artery-vo-pack: tmpdir: %v\n", err)
		os.Exit(1)
	}
	defer os.RemoveAll(tmpDir)

	const sampleRate = 44100
	const bytesPerFrame = 2 // 1 channel (mono) * 16-bit signed LE for crisp centered voiceover!

	packedScenes := make(map[string]PackedScene, len(m.Scenes))

	for _, sc := range m.Scenes {
		var scenePCM bytes.Buffer
		totalFrames := 0
		beatsOut := make([]PackedBeat, 0, len(sc.Beats))

		for idx, beat := range sc.Beats {
			rawPath := filepath.Join(*cacheDir, beat.ID+".mp3")
			// Crisp military tactical radio/cinema vocal presence EQ + leading/trailing dead-air trim
			af := fmt.Sprintf(
				"highpass=f=85,equalizer=f=2800:t=q:w=1.1:g=2.4,dynaudnorm=f=120:g=7:p=0.92,silenceremove=start_periods=1:start_duration=0.01:start_threshold=-42dB:detection=peak,areverse,silenceremove=start_periods=1:start_duration=0.02:start_threshold=-44dB:detection=peak,afade=t=in:st=0:d=0.025,areverse,volume=%.1fdB,alimiter=limit=0.93,afade=t=in:st=0:d=0.008",
				m.GainDB,
			)
			pcmBytes, err := runCmdStdout("ffmpeg", "-v", "error", "-i", rawPath, "-af", af, "-ar", "44100", "-ac", "1", "-f", "s16le", "-acodec", "pcm_s16le", "pipe:1")
			if err != nil {
				fmt.Fprintf(os.Stderr, "artery-vo-pack: master %s: %v\n", beat.ID, err)
				os.Exit(1)
			}
			beatFrames := len(pcmBytes) / bytesPerFrame
			pcmBytes = pcmBytes[:beatFrames*bytesPerFrame]

			startMs := int(math.Round(float64(totalFrames) * 1000.0 / float64(sampleRate)))
			durMs := int(math.Round(float64(beatFrames) * 1000.0 / float64(sampleRate)))
			if durMs < 200 {
				fmt.Fprintf(os.Stderr, "artery-vo-pack: FAIL beat %s too short (%dms)\n", beat.ID, durMs)
				os.Exit(1)
			}

			pauseMs := beat.PauseMs
			if pauseMs <= 0 {
				if idx == len(sc.Beats)-1 {
					pauseMs = 180
				} else {
					pauseMs = 280
				}
			}
			pauseFrames := (pauseMs * sampleRate) / 1000

			beatsOut = append(beatsOut, PackedBeat{
				ID:       beat.ID,
				Shot:     beat.Shot,
				Title:    beat.Title,
				Subtitle: beat.Subtitle,
				StartMs:  startMs,
				EndMs:    startMs + durMs + pauseMs,
			})

			scenePCM.Write(pcmBytes)
			scenePCM.Write(make([]byte, pauseFrames*bytesPerFrame))
			totalFrames += beatFrames + pauseFrames
		}

		rawScenePath := filepath.Join(tmpDir, sc.ID+".pcm")
		if err := os.WriteFile(rawScenePath, scenePCM.Bytes(), 0o644); err != nil {
			fmt.Fprintf(os.Stderr, "artery-vo-pack: write pcm: %v\n", err)
			os.Exit(1)
		}

		webmOut := filepath.Join(*outDir, sc.ID+".webm")
		mp3Out := filepath.Join(*outDir, sc.ID+".mp3")
		if err := runCmd("ffmpeg", "-y", "-f", "s16le", "-ar", "44100", "-ac", "1", "-i", rawScenePath, "-c:a", "libopus", "-b:a", "48k", "-vbr", "on", webmOut); err != nil {
			fmt.Fprintf(os.Stderr, "artery-vo-pack: encode webm %s: %v\n", sc.ID, err)
			os.Exit(1)
		}
		if err := runCmd("ffmpeg", "-y", "-f", "s16le", "-ar", "44100", "-ac", "1", "-i", rawScenePath, "-c:a", "libmp3lame", "-b:a", "64k", mp3Out); err != nil {
			fmt.Fprintf(os.Stderr, "artery-vo-pack: encode mp3 %s: %v\n", sc.ID, err)
			os.Exit(1)
		}

		wb, _ := os.ReadFile(webmOut)
		sum := sha256.Sum256(wb)
		ver := hex.EncodeToString(sum[:])[:8]
		totalMs := int(math.Round(float64(totalFrames) * 1000.0 / float64(sampleRate)))

		packedScenes[sc.ID] = PackedScene{
			ID:         sc.ID,
			Version:    ver,
			DurationMs: totalMs,
			Beats:      beatsOut,
		}
		fmt.Printf("OK vo scene %-14s · %d beats (%.1fs) -> %d KB webm\n", sc.ID, len(beatsOut), float64(totalMs)/1000.0, len(wb)/1024)
	}

	jsonBytes, _ := json.MarshalIndent(packedScenes, "", "  ")
	var js bytes.Buffer
	js.WriteString("// Auto-generated by `artery-vo-pack` — Sample-Exact Voiced Story Cutscene Timelines\n")
	js.WriteString("export const STORY_SCENES = ")
	js.Write(jsonBytes)
	js.WriteString(";\n")

	if err := os.MkdirAll(filepath.Dir(*jsOut), 0o755); err != nil {
		fmt.Fprintf(os.Stderr, "artery-vo-pack: mkdir js-out: %v\n", err)
		os.Exit(1)
	}
	if err := os.WriteFile(*jsOut, js.Bytes(), 0o644); err != nil {
		fmt.Fprintf(os.Stderr, "artery-vo-pack: write js: %v\n", err)
		os.Exit(1)
	}
}
