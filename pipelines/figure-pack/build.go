package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
)

// Left alone, the painter evens every body out towards the same slim one, and the model is
// carved from what it draws. So the build is said first, in shares of the height, for the
// sides that show it. These are the builds with a name, anything else is passed on as written.
var builds = map[string]struct{ short, words string }{
	"fat":      {"very fat", "THE FIGURE IS VERY FAT, and it has to show in all eight views. THERE IS NO WAIST: from the armpits down to the thighs the outline bulges OUTWARD like a barrel and is widest at the belt, where the body is as wide as the shoulders are, at least two fifths of the whole height. IN EXACT PROFILE a big round belly sticks out in front far beyond the chest and the toes, and at the belt the body is as deep from front to back as it is wide. The back is broad and rounded, the neck is hidden, the thighs are thick and the legs are short. The clothes are stretched over the bulk."},
	"stocky":   {"stocky", "THE FIGURE IS STOCKY AND THICKSET, and it has to show in all eight views. The waist is NOT drawn in: from the armpits down to the hips the outline runs straight down like a cask, about three tenths of the whole height wide. IN EXACT PROFILE the chest and the belly are deep, about a quarter of the whole height from front to back. The neck is short and thick, the shoulders are broad, the arms and legs are short and heavy."},
	"thin":     {"very thin", "THE FIGURE IS VERY THIN, and it has to show in all eight views. The chest is narrow, the belly is hollow and the waist is no wider than an eighth of the whole height. IN EXACT PROFILE the body is flat, about a tenth of the whole height from front to back. The neck is long and thin, the shoulders are narrow and bony, the arms and legs are long and as thin as sticks. The clothes hang close to the bones."},
	"muscular": {"hugely muscular", "THE FIGURE IS HUGELY MUSCULAR, and it has to show in all eight views. The shoulders and the back are enormous, at least a third of the whole height wide, and the outline narrows from them down to the waist. IN EXACT PROFILE the chest is deep and the belly is flat. The neck is as wide as the head, the upper arms are as thick as the head is wide and the thighs are thicker still."},
}

const buildRules = " Draw these proportions even where they are unusual, never closer to an ordinary body. Where anything after this says otherwise about the shape of the body, this goes first. "

var otherBuild = regexp.MustCompile(`(?i)\b(very |rather |quite )?(stocky|slim|slender|lean|thin|skinny|burly|muscular|athletic|heavyset|heavy|stout|sturdy|fat|obese|chubby|bulky|thickset|wiry|lanky)[,]? `)

// Drawn is what a character's brief said about its body before a build was asked for.
type Drawn struct {
	Build string `json:"build"`
	Who   string `json:"who"`
	Sides string `json:"sides"`
}

func (d Drawn) asked() (who, sides string) {
	b, ok := builds[strings.ToLower(strings.TrimSpace(d.Build))]
	if !ok {
		words := strings.TrimRight(strings.TrimSpace(d.Build), ". ")
		return d.Who, "THE BUILD OF THE FIGURE MATTERS MOST, and it has to show in all eight views: " + words + "." + buildRules + d.Sides
	}
	who = otherBuild.ReplaceAllString(d.Who, "")
	if rest, found := strings.CutPrefix(who, "the "); found {
		who = "the " + b.short + " " + rest
	}
	return who, b.words + buildRules + d.Sides
}

// build writes the asked build into the brief a character is drawn from. When that changes
// the brief, the drawings of the body are put aside, and its maker orders them again.
func (l Lathe) build(o Order, picture string) error {
	if o.Build == "" {
		return nil
	}
	folder := l.creature(o.Name)
	at := filepath.Join(folder, "brief.json")
	if _, err := os.Stat(at); errors.Is(err, os.ErrNotExist) {
		if err := l.run("node", "studio/bloodlathe/skill/scripts/brief.mjs", filepath.Join("studio", "creatures", o.Name), picture, o.Who); err != nil {
			return fmt.Errorf("the picture couldn't be read: %w", err)
		}
	}
	raw, err := os.ReadFile(at)
	if err != nil {
		return err
	}
	var brief struct {
		Sheets map[string]json.RawMessage `json:"sheets"`
	}
	if err := json.Unmarshal(raw, &brief); err != nil {
		return fmt.Errorf("%s: %w", at, err)
	}
	var now, first Drawn
	if json.Unmarshal(brief.Sheets["who"], &now.Who) != nil || json.Unmarshal(brief.Sheets["sides"], &now.Sides) != nil {
		return fmt.Errorf("%s says nothing about the body, so -build can't change it", at)
	}
	notes := filepath.Join(folder, "build.json")
	if old, err := os.ReadFile(notes); err == nil {
		if err := json.Unmarshal(old, &first); err != nil {
			return fmt.Errorf("%s: %w", notes, err)
		}
	} else {
		first = now
	}
	first.Build = o.Build
	who, sides := first.asked()
	if who == now.Who && sides == now.Sides {
		return nil
	}
	said, err := json.MarshalIndent(first, "", "  ")
	if err != nil {
		return err
	}
	if raw, err = reworded(raw, map[string]string{"who": who, "sides": sides}); err != nil {
		return fmt.Errorf("%s: %w", at, err)
	}
	if err := writeWhole(notes, append(said, '\n')); err != nil {
		return err
	}
	if err := l.aside(o.Name); err != nil {
		return err
	}
	return writeWhole(at, raw)
}

// reworded puts other words into the sheets of a brief. Every other byte stays as its maker
// wrote it, also where the same words come up again outside of them.
func reworded(raw []byte, words map[string]string) ([]byte, error) {
	from, was, err := member(raw, "sheets")
	if err != nil {
		return nil, err
	}
	sheets := []byte(was)
	for key, text := range words {
		at, old, err := member(sheets, key)
		if err != nil {
			return nil, err
		}
		now, err := json.Marshal(text)
		if err != nil {
			return nil, err
		}
		sheets = slices.Concat(sheets[:at], now, sheets[at+len(old):])
	}
	return slices.Concat(raw[:from], sheets, raw[from+len(was):]), nil
}

// member finds the value of a key in an object, and where it begins.
func member(object []byte, key string) (int, json.RawMessage, error) {
	d := json.NewDecoder(bytes.NewReader(object))
	if open, err := d.Token(); err != nil || open != json.Delim('{') {
		return 0, nil, errors.New("it isn't an object")
	}
	at, found := 0, json.RawMessage(nil)
	for d.More() {
		name, err := d.Token()
		if err != nil {
			return 0, nil, err
		}
		var value json.RawMessage
		if err := d.Decode(&value); err != nil {
			return 0, nil, err
		}
		if name == key { // the last one counts, as it does for everything that reads JSON
			at, found = int(d.InputOffset())-len(value), value
		}
	}
	if found == nil {
		return 0, nil, fmt.Errorf("it has no %s", key)
	}
	return at, found, nil
}

// sheet is a drawing that shows some of the body, or the words it was ordered with. The head
// is one of them: it's drawn larger on its own and sewn on, so it has to fit the same neck.
var sheet = regexp.MustCompile(`^(body|head|hand|foot)(-[a-z]+)*\.(png|words\.txt)$`)

// aside moves the drawings of a body into a numbered folder of old ones, and the joints that
// were put right with them, since those only fit the body they were measured on.
func (l Lathe) aside(name string) error {
	source := filepath.Join(l.creature(name), "source")
	files := []string{"../joints.json", "../joints-artery.json", "../joints-drawn.json"}
	drawings, err := os.ReadDir(source)
	if err != nil && !errors.Is(err, os.ErrNotExist) {
		return err
	}
	for _, d := range drawings {
		if sheet.MatchString(d.Name()) {
			files = append(files, d.Name())
		}
	}
	old := ""
	for _, file := range files {
		from := filepath.Join(source, file)
		if _, err := os.Stat(from); err != nil {
			continue
		}
		for n := 1; old == ""; n++ {
			at := filepath.Join(source, "old", fmt.Sprint(n))
			if _, err := os.Stat(at); errors.Is(err, os.ErrNotExist) {
				if err := os.MkdirAll(at, 0o755); err != nil {
					return err
				}
				old = at
			}
		}
		if err := os.Rename(from, filepath.Join(old, filepath.Base(file))); err != nil {
			return err
		}
	}
	return nil
}
