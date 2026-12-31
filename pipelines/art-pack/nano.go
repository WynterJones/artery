package main

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"net/http"
	"os"
	"strings"
	"time"
)

// Nano Banana 3 is the only image model with layer decomposition. Gemini returns every layer from
// one request. Replicate hosts the same model but returns one image, so it takes a call per layer.
const (
	geminiModel    = "gemini-nano-banana-3"
	geminiURL      = "https://generativelanguage.googleapis.com/v1beta/interactions"
	replicateURL   = "https://api.replicate.com/v1/models/google/nano-banana-3/predictions"
	maxImageBytes  = 64 << 20
	layersPerShot  = 6 // the most Gemini splits an image into at once
	replicateBurst = 4 // Replicate allows 5 at once on a small balance
)

var errNoCredit = errors.New("the account is out of credit")

type splitter interface {
	name() string
	// split returns one image per layer, the opaque background first. A service that paints layers
	// one at a time leaves out those want rules out.
	split(concept []byte, ratio string, layers []Layer, want []bool, timeout time.Duration) ([][]byte, error)
}

// ratios are the shapes the model can return. A concept is stretched to the nearest one on the way
// in and back again on the way out, because the model stretches it silently otherwise.
var ratios = []struct {
	name string
	w, h int
}{{"1:1", 1, 1}, {"5:4", 5, 4}, {"4:5", 4, 5}, {"4:3", 4, 3}, {"3:4", 3, 4}, {"3:2", 3, 2}, {"2:3", 2, 3},
	{"16:9", 16, 9}, {"9:16", 9, 16}, {"21:9", 21, 9}, {"4:1", 4, 1}, {"1:4", 1, 4}}

func nearestRatio(w, h int) (string, int, int) {
	best, gap := 0, math.Inf(1)
	want := math.Log(float64(w) / float64(h))
	for i, r := range ratios {
		if d := math.Abs(math.Log(float64(r.w)/float64(r.h)) - want); d < gap {
			best, gap = i, d
		}
	}
	return ratios[best].name, ratios[best].w, ratios[best].h
}

const exactPlace = "Keep every element at its EXACT original pixel position and scale on the full original canvas. Do not re-center, enlarge, crop, redraw or restyle anything."

func layerNames(ls []Layer) string {
	var out []string
	for _, l := range ls {
		out = append(out, l.Prompt)
	}
	return strings.Join(out, "; ")
}

// backPrompt removes everything the other layers hold and paints in what was behind it.
func backPrompt(ls []Layer) string {
	return "Edit this game screen. Remove these completely and cleanly paint in what is behind them: " + layerNames(ls[1:]) +
		".\nWhat stays: " + ls[0].Prompt + ". Keep every remaining pixel, the camera, the lighting and the line art exactly as they are."
}

func layerPrompt(l Layer) string {
	return "Isolate only this from the game screen: " + l.Prompt + ".\n" + exactPlace +
		" Finish any part of it that something else was covering. Everything that isn't part of it is empty."
}

func sheetPrompt(ls []Layer) string {
	var b strings.Builder
	fmt.Fprintf(&b, "Decompose this game screen into %d separate full-canvas registered layers. %s\n", len(ls), exactPlace)
	fmt.Fprintf(&b, "(1) the clean, fully inpainted background with everything named below removed: %s\n", ls[0].Prompt)
	for i, l := range ls[1:] {
		fmt.Fprintf(&b, "(%d) isolated on a transparent background: %s\n", i+2, l.Prompt)
	}
	b.WriteString("Finish any part of a layer that another one was covering. Return them in that order.")
	return b.String()
}

func postJSON(url, header, secret string, extra map[string]string, body any, timeout time.Duration) (int, []byte, error) {
	raw, err := json.Marshal(body)
	if err != nil {
		return 0, nil, err
	}
	req, err := http.NewRequest(http.MethodPost, url, bytes.NewReader(raw))
	if err != nil {
		return 0, nil, err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set(header, secret)
	for k, v := range extra {
		req.Header.Set(k, v)
	}
	return do(req, timeout)
}

func do(req *http.Request, timeout time.Duration) (int, []byte, error) {
	res, err := (&http.Client{Timeout: timeout}).Do(req)
	if err != nil {
		return 0, nil, err
	}
	defer res.Body.Close()
	b, err := io.ReadAll(io.LimitReader(res.Body, maxImageBytes*layersPerShot))
	return res.StatusCode, b, err
}

type gemini struct{ key, url string }

func (g gemini) name() string { return "Gemini" }

func (g gemini) split(concept []byte, ratio string, layers []Layer, _ []bool, timeout time.Duration) ([][]byte, error) {
	if len(layers) < 3 || len(layers) > layersPerShot {
		return nil, fmt.Errorf("Gemini splits a screen into 3 to %d layers, and this scene has %d", layersPerShot, len(layers))
	}
	// No "background": "transparent" here. It would punch holes in the background layer too.
	code, raw, err := postJSON(g.url, "x-goog-api-key", g.key, map[string]string{"Api-Revision": "2026-05-20"}, map[string]any{
		"model": geminiModel,
		"input": []any{
			map[string]any{"type": "image", "mime_type": "image/png", "data": base64.StdEncoding.EncodeToString(concept)},
			map[string]any{"type": "text", "text": sheetPrompt(layers)},
		},
		"generation_config": map[string]any{"thinking_level": "high"},
		"response_format":   map[string]any{"type": "image", "mime_type": "image/png", "aspect_ratio": ratio, "image_size": "2K"},
	}, timeout)
	if err != nil {
		return nil, err
	}
	var out struct {
		Steps []struct {
			Type    string
			Content []struct{ Type, Data string }
		}
		Error struct{ Message string }
	}
	jerr := json.Unmarshal(raw, &out)
	if code == http.StatusPaymentRequired {
		return nil, errNoCredit
	}
	if code != http.StatusOK || jerr != nil {
		return nil, fmt.Errorf("HTTP %d: %s", code, clip(out.Error.Message))
	}
	var imgs [][]byte
	for _, s := range out.Steps {
		if s.Type != "model_output" {
			continue // thought images are drafts
		}
		for _, c := range s.Content {
			if c.Type != "image" {
				continue
			}
			b, err := base64.StdEncoding.DecodeString(c.Data)
			if err != nil {
				return nil, err
			}
			imgs = append(imgs, b)
		}
	}
	if len(imgs) != len(layers) {
		return nil, fmt.Errorf("asked for %d layers and got %d. Run it again, or name the layers more plainly", len(layers), len(imgs))
	}
	return imgs, nil
}

type replicate struct{ key, url string }

func (r replicate) name() string { return "Replicate" }

func (r replicate) split(concept []byte, ratio string, layers []Layer, want []bool, timeout time.Duration) ([][]byte, error) {
	uri := "data:image/png;base64," + base64.StdEncoding.EncodeToString(concept)
	out := make([][]byte, len(layers))
	errs := make([]error, len(layers))
	sem, done := make(chan struct{}, replicateBurst), make(chan struct{})
	for i := range layers {
		go func(i int) {
			sem <- struct{}{}
			defer func() { <-sem; done <- struct{}{} }()
			if !want[i] {
				return
			}
			prompt := layerPrompt(layers[i])
			if i == 0 {
				prompt = backPrompt(layers)
			}
			out[i], errs[i] = r.one(uri, ratio, prompt, i > 0, timeout)
		}(i)
	}
	for range layers {
		<-done
	}
	// One refused layer shouldn't throw away the others that were already paid for.
	got := 0
	for i := range out {
		if out[i] != nil {
			got++
		}
	}
	for i, err := range errs {
		if err != nil && got == 0 {
			return nil, fmt.Errorf("%s: %w", layers[i].ID, err)
		}
		if err != nil {
			fmt.Fprintf(os.Stderr, "FAIL %s: %v\n", layers[i].ID, err)
		}
	}
	return out, nil
}

func (r replicate) one(uri, ratio, prompt string, clear bool, timeout time.Duration) ([]byte, error) {
	type prediction struct {
		Status, Output, Detail string
		Error                  any
		URLs                   struct{ Get string } `json:"urls"`
	}
	deadline := time.Now().Add(timeout)
	auth := "Bearer " + r.key
	var p prediction
	for {
		code, raw, err := postJSON(r.url, "Authorization", auth, map[string]string{"Prefer": "wait=60"}, map[string]any{"input": map[string]any{
			"prompt": prompt, "image_input": []string{uri}, "aspect_ratio": ratio, "resolution": "2K",
			"output_format": "png", "transparent_background": clear, "thinking_level": "medium",
		}}, 90*time.Second)
		if err != nil {
			return nil, err
		}
		p = prediction{}
		_ = json.Unmarshal(raw, &p)
		if code == http.StatusTooManyRequests && time.Now().Before(deadline) {
			time.Sleep(6 * time.Second)
			continue
		}
		if code == http.StatusPaymentRequired {
			return nil, errNoCredit
		}
		if code >= 300 {
			return nil, fmt.Errorf("HTTP %d: %s", code, clip(p.Detail))
		}
		break
	}
	for p.Status == "starting" || p.Status == "processing" {
		if time.Now().After(deadline) {
			return nil, fmt.Errorf("no image after %s", timeout)
		}
		time.Sleep(2 * time.Second)
		req, err := http.NewRequest(http.MethodGet, p.URLs.Get, nil)
		if err != nil {
			return nil, err
		}
		req.Header.Set("Authorization", auth)
		_, raw, err := do(req, 30*time.Second)
		if err != nil {
			continue // a dropped poll doesn't lose the picture
		}
		_ = json.Unmarshal(raw, &p)
	}
	if p.Status != "succeeded" || p.Output == "" {
		return nil, fmt.Errorf("%s: %s", p.Status, clip(fmt.Sprint(p.Error)))
	}
	req, err := http.NewRequest(http.MethodGet, p.Output, nil)
	if err != nil {
		return nil, err
	}
	code, raw, err := do(req, 60*time.Second)
	if err == nil && code != http.StatusOK {
		err = fmt.Errorf("HTTP %d while downloading the layer", code)
	}
	return raw, err
}

func clip(s string) string {
	if s = strings.TrimSpace(s); len(s) > 300 {
		s = s[:300] + "..."
	}
	return s
}

// splitters lists the services to try, in order. Only an empty balance moves on to the next one.
func splitters(via string) ([]splitter, error) {
	var out []splitter
	if key := os.Getenv("GEMINI_API_KEY"); key != "" && via != "replicate" {
		out = append(out, gemini{key, geminiURL})
	}
	if key := os.Getenv("REPLICATE_API_TOKEN"); key != "" && via != "gemini" {
		out = append(out, replicate{key, replicateURL})
	}
	if via != "" && via != "gemini" && via != "replicate" {
		return nil, fmt.Errorf("--via is gemini or replicate, not %q", via)
	}
	if len(out) == 0 {
		return nil, fmt.Errorf("splitting layers needs GEMINI_API_KEY or REPLICATE_API_TOKEN")
	}
	return out, nil
}

func splitWith(list []splitter, concept []byte, ratio string, layers []Layer, want []bool, timeout time.Duration) ([][]byte, string, error) {
	for i, s := range list {
		imgs, err := s.split(concept, ratio, layers, want, timeout)
		if errors.Is(err, errNoCredit) && i+1 < len(list) {
			fmt.Printf("note %s is out of credit, so this uses %s\n", s.name(), list[i+1].name())
			continue
		}
		if err != nil {
			return nil, "", fmt.Errorf("%s: %w", s.name(), err)
		}
		return imgs, s.name(), nil
	}
	return nil, "", errNoCredit
}
