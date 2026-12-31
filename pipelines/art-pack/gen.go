package main

import (
	"context"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"time"
)

type job struct {
	name   string
	prompt string
	refs   []string // absolute paths, in the order the prompt describes them
	out    string   // absolute PNG path
	alpha  bool
}

var genPathRe = regexp.MustCompile("/[^\\s`'\"<>]+/generated_images/[^\\s`'\"<>]+\\.png")

// paint asks Codex for one image. Claude Code has no image generator and Codex needs no API key.
func paint(j job, timeout time.Duration) error {
	work, err := os.MkdirTemp("", "artery-art-*")
	if err != nil {
		return err
	}
	defer os.RemoveAll(work)
	var b strings.Builder
	b.WriteString("Call the built-in image_gen tool exactly once. Never use a CLI fallback, an API key or code to draw it.\n")
	if j.alpha {
		b.WriteString("Request a genuinely transparent background and keep the alpha channel.\n")
	}
	b.WriteString("Then copy the PNG it saved under $CODEX_HOME/generated_images to ./out.png unmodified and reply with that source path only.\n\n")
	b.WriteString(j.prompt)
	args := []string{"exec", "--ephemeral", "--skip-git-repo-check", "-s", "workspace-write",
		"-c", `model_reasoning_effort="low"`, "-C", work, "-o", filepath.Join(work, "msg.txt")}
	for _, r := range j.refs {
		args = append(args, "-i", r)
	}
	args = append(args, "-")
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()
	cmd := exec.CommandContext(ctx, "codex", args...)
	cmd.Stdin = strings.NewReader(b.String())
	log, runErr := cmd.CombinedOutput()
	got := filepath.Join(work, "out.png")
	raw, err := os.ReadFile(got)
	if err != nil {
		// Only take a path Codex named itself. "Newest file" could be another job's image.
		msg, _ := os.ReadFile(filepath.Join(work, "msg.txt"))
		if p := genPathRe.FindString(string(msg)); p != "" {
			raw, err = os.ReadFile(p)
		}
	}
	if (err != nil || !isImage(raw)) && strings.Contains(string(log), "moderation_blocked") {
		return fmt.Errorf("the image service refused this subject. Use the game's own art: save it as %s/<part>.webp and run pack", cutDir)
	}
	if err != nil || !isImage(raw) {
		tail := strings.TrimSpace(string(log))
		if len(tail) > 500 {
			tail = tail[len(tail)-500:]
		}
		return fmt.Errorf("no image came back (%v): %s", runErr, tail)
	}
	if err := os.MkdirAll(filepath.Dir(j.out), 0o755); err != nil {
		return err
	}
	return os.WriteFile(j.out, raw, 0o644)
}

// paintAll runs a few generations at once. done is called under a lock as each one lands.
func paintAll(jobs []job, parallel int, timeout time.Duration, done func(i int) error) error {
	sem := make(chan struct{}, max(1, parallel))
	var wg sync.WaitGroup
	var mu sync.Mutex
	var failed []string
	for i := range jobs {
		wg.Add(1)
		go func(i int) {
			defer wg.Done()
			sem <- struct{}{}
			defer func() { <-sem }()
			start := time.Now()
			err := paint(jobs[i], timeout)
			mu.Lock()
			defer mu.Unlock()
			if err == nil {
				err = done(i)
			}
			if err != nil {
				failed = append(failed, jobs[i].name)
				fmt.Fprintf(os.Stderr, "FAIL %s: %v\n", jobs[i].name, err)
				return
			}
			fmt.Printf("OK   %s (%.0fs)\n", jobs[i].name, time.Since(start).Seconds())
		}(i)
	}
	wg.Wait()
	if len(failed) > 0 {
		return fmt.Errorf("%d of %d failed: %s", len(failed), len(jobs), strings.Join(failed, ", "))
	}
	return nil
}

func magick(args ...string) error {
	out, err := exec.Command("magick", args...).CombinedOutput()
	if err != nil {
		return fmt.Errorf("magick: %v: %s", err, strings.TrimSpace(string(out)))
	}
	return nil
}

func conceptPrompt(c *Catalog, view, goal string, portrait bool, direction string) string {
	shape := "Landscape 16:10 desktop game frame."
	if portrait {
		shape = "Tall 9:19.5 phone game frame. Recompose for the phone, don't squeeze the desktop layout."
	}
	lines := []string{
		"Concept art for one finished, full-bleed in-game screen of a video game. It must look like a real screenshot of a polished shipped console game, not a website, app or slide.",
		"Art direction: " + c.Style,
		"Screen: " + view + ". What the player does here: " + goal + ".",
	}
	if direction != "" {
		lines = append(lines, "Decisions already made: "+direction)
	}
	return strings.Join(append(lines,
		shape,
		"Real content at gameplay scale, one obvious primary action, readable lettering, HUD hugging the edges.",
		"Build the interface from distinct physical pieces with clear gaps and simple outlines, because each panel, icon and character gets recreated later as its own layer.",
		"No browser chrome, no captions outside the frame, no watermark, no rounded web cards."), "\n")
}

func partPrompt(c *Catalog, p Part) string {
	lines := []string{
		"Recreate ONE isolated layer from the attached game concept as a clean production asset.",
		"The first attached image is the full concept. Match its line weight, materials, lighting and palette.",
		"Art direction: " + c.Style,
		"The asset: " + p.Prompt,
	}
	switch p.Kind {
	case KindFrame:
		lines = append(lines,
			"It's a 9-slice panel seen perfectly flat and straight on, with straight horizontal and vertical edges.",
			"Keep every rivet, notch, bracket and ornament inside the four corners. The edges between corners are plain and uniform so they can stretch.",
			"The inside is an empty, even, dark surface. No text, no icons, no numbers.")
	case KindSheet:
		rows := (len(p.Cells) + p.Cols - 1) / p.Cols
		lines = append(lines,
			fmt.Sprintf("Paint a sheet of exactly %d separate items in a %d column by %d row grid, in this reading order: %s.", len(p.Cells), p.Cols, rows, strings.Join(p.Cells, ", ")),
			"Each item is centered in its own cell at the same scale with wide empty gaps. Items never touch. No grid lines, labels, frames or numbers.")
	case KindCutout:
		lines = append(lines, "One subject only, complete, with a crisp silhouette and no cast shadow on the ground.")
		if len(p.Bleed) == 0 {
			lines = append(lines, "Leave empty space on all four sides so nothing is cropped.")
		} else {
			lines = append(lines, "It may run off the "+strings.Join(p.Bleed, " and ")+" edge. Leave empty space on every other side.")
		}
	}
	if p.Kind == KindPlate {
		lines = append(lines, "Full-bleed opaque scene. No interface, no text, no logos, no border.")
	} else {
		lines = append(lines, "Fully transparent background with real alpha. No checkerboard, backdrop, glow or scenery.")
	}
	return strings.Join(lines, "\n")
}
