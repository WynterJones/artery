package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"image"
	"image/color"
	"image/jpeg"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"testing"
)

func TestFrames(t *testing.T) {
	dir := t.TempDir()
	img := image.NewRGBA(image.Rect(0, 0, 320, 240))
	if _, err := inspect(img); err == nil {
		t.Fatal("accepted black screen")
	}
	frame := func(name string, split int) string {
		for y := 0; y < 240; y++ {
			for x := 0; x < 320; x++ {
				if x < split {
					img.Set(x, y, color.White)
				} else {
					img.Set(x, y, color.Black)
				}
			}
		}
		path := filepath.Join(dir, name)
		f, err := os.Create(path)
		if err != nil {
			t.Fatal(err)
		}
		if err = jpeg.Encode(f, img, nil); err != nil {
			t.Fatal(err)
		}
		f.Close()
		return path
	}
	a, b := frame("a.jpg", 100), frame("b.jpg", 200)
	if inspectSequence([]string{a, a}) == nil {
		t.Fatal("accepted stalled feed")
	}
	if inspectSequence([]string{a}) == nil {
		t.Fatal("accepted single image")
	}
	if err := inspectSequence([]string{a, b}); err != nil {
		t.Fatal(err)
	}
}

func TestExpand(t *testing.T) {
	got, err := expand([]string{"click #go", "hold KeyW 900", "down KeyC", "up KeyC"})
	if err != nil || len(got) != 6 || got[2] != "wait 900" || !strings.Contains(got[1], "keydown', { code: 'KeyW'") || !strings.Contains(got[5], "keyup") {
		t.Fatal(err, got)
	}
	for _, bad := range []string{"hold KeyW", "hold KeyW soon", "hold KeyW 99999", "down a');x('", "", "up"} {
		if _, err := expand([]string{bad}); err == nil {
			t.Errorf("accepted %q", bad)
		}
	}
}

func TestShorten(t *testing.T) {
	steps := strings.Fields("a b c d e f g h i j")
	runs := 0
	need := func(list []string) bool {
		runs++
		return slices.Contains(list, "c") && slices.Contains(list, "h") && slices.Index(list, "c") < slices.Index(list, "h")
	}
	if got := shorten(steps, need, 100); !slices.Equal(got, []string{"c", "h"}) {
		t.Fatal(got)
	}
	if runs > 30 {
		t.Fatal("too many sessions", runs)
	}
	runs = 0
	if got := shorten(steps, need, 4); runs != 4 || !need(got) {
		t.Fatal("the limit must hold and the answer must still fail", runs, got)
	}
	if got := shorten(steps, func([]string) bool { return true }, 100); len(got) != 0 {
		t.Fatal(got)
	}
}

func TestCompare(t *testing.T) {
	steps := []string{"shot a", "shot b"}
	pass := func(name string, n map[string]float64) evidence {
		return evidence{Branch: name, Status: "pass", Numbers: n, steps: steps}
	}
	old := accepted{View: "800x600", Branches: map[string]acceptedBranch{
		base:   {fingerprint(steps), map[string]float64{"throughCover": 0, "p95": 17}},
		"hide": {fingerprint(steps), map[string]float64{"missedCues": 1}},
		live:   {fingerprint(steps), map[string]float64{"p95": 17}},
	}}
	good := []evidence{pass(base, map[string]float64{"throughCover": 0, "p95": 90}), pass("hide", map[string]float64{"missedCues": 0}), pass(live, map[string]float64{"p95": 20})}
	if notes, worse := compare(old, "800x600", good); worse || len(notes) != 0 {
		t.Fatal(notes)
	}
	for name, runs := range map[string][]evidence{
		"throughCover went from 0 to 2":                  {pass(base, map[string]float64{"throughCover": 2, "p95": 17}), good[1], good[2]},
		"live: p95 went from 17 to 48":                   {good[0], good[1], pass(live, map[string]float64{"p95": 48})},
		"Tested in the accepted build and not now: hide": {good[0], good[2]},
		"hide no longer reports missedCues":              {good[0], pass("hide", nil), good[2]},
		"It passed in the accepted build: hide":          {good[0], {Branch: "hide", Status: "fail", steps: steps}, good[2]},
	} {
		notes, worse := compare(old, "800x600", runs)
		if !worse || !strings.Contains(strings.Join(notes, "\n"), name) {
			t.Errorf("%s: %v", name, notes)
		}
	}
	if notes, worse := compare(old, "800x600", append(good, pass("new", nil))); worse || len(notes) != 1 {
		t.Fatal(notes)
	}
	if _, worse := compare(old, "375x812", good); worse {
		t.Fatal("another screen size isn't comparable")
	}
}

func TestScenarioRules(t *testing.T) {
	dir := t.TempDir()
	for why, body := range map[string]string{
		"eval":          `{"Goal":"g","Sequence":["shot a"],"Live":["eval win()"]}`,
		"branch name":   `{"Goal":"g","Sequence":["shot a"],"Choices":{"live":["shot a"]}}`,
		"goal":          `{"Sequence":["shot a"]}`,
		"unknown field": `{"Goal":"g","Sequence":["shot a"],"Sequnce":[]}`,
	} {
		path := filepath.Join(dir, "s.json")
		if err := os.WriteFile(path, []byte(body), 0600); err != nil {
			t.Fatal(err)
		}
		if _, _, err := load(path, false); err == nil || !strings.Contains(err.Error(), why) {
			t.Errorf("%s: %v", why, err)
		}
	}
}

// A pretend game where leaning after reloading breaks the lean branch, once it's told to.
func TestWholeRun(t *testing.T) {
	dir := t.TempDir()
	t.Chdir(dir)
	broken := false
	var lock sync.Mutex
	sessions := 0
	token := "AR2." + strings.Repeat("recording", 200) // far longer than one printed value
	real := play
	defer func() { play = real }()
	play = func(_, _ string, steps []string) (*session, error) {
		lock.Lock()
		defer lock.Unlock()
		sessions++
		s := &session{OK: true}
		reloaded := false
		for i, step := range steps {
			if step == "press r" {
				reloaded = true
			}
			if step == "expect leaning" && reloaded && broken {
				s.OK = false
				s.Fail = append(s.Fail, struct{ At, Why, Shot string }{step, "it came out false", ""})
				return s, nil
			}
			if isShot(step) {
				img := image.NewRGBA(image.Rect(0, 0, 320, 240))
				for y := 0; y < 240; y++ {
					for x := 0; x < 320; x++ {
						if x < 40+i*37%240 {
							img.Set(x, y, color.White)
						} else {
							img.Set(x, y, color.Black)
						}
					}
				}
				path := filepath.Join(dir, "raw-"+strings.Fields(step)[1]+".jpg")
				f, _ := os.Create(path)
				jpeg.Encode(f, img, nil)
				f.Close()
				s.Shots = append(s.Shots, path)
			}
			if strings.HasPrefix(step, "eval JSON.stringify(") {
				s.Out = append(s.Out, step+` => {"throughCover":0}`)
			}
			var from, to int
			if n, _ := fmt.Sscanf(step, "eval String(window.__report?.replay??'').slice(%d,%d)", &from, &to); n == 2 {
				s.Out = append(s.Out, step+" => "+token[min(from, len(token)):min(to, len(token))])
			}
		}
		return s, nil
	}
	scenarioJSON := `{"Goal":"g","Setup":["click #go"],"Sequence":["shot a","press w","shot b"],
		"Choices":{"hide":["shot a","press c","shot b"],"lean":["shot a","press w","press r","press c","press x","expect leaning","shot b"]},
		"Live":["shot a","hold KeyW 100","shot b"]}`
	if err := os.WriteFile("case.json", []byte(scenarioJSON), 0600); err != nil {
		t.Fatal(err)
	}
	start := func(more ...string) (report, error) {
		flag.CommandLine = flag.NewFlagSet("playtest", flag.ContinueOnError)
		os.Args = append([]string{"playtest", "-url", "x", "-scenario", "case.json"}, more...)
		os.RemoveAll("tmp")
		err := run()
		var r report
		found, _ := filepath.Glob("tmp/playtests/run-*/report.json")
		if len(found) != 1 {
			t.Fatal("expected one report", found)
		}
		raw, _ := os.ReadFile(found[0])
		if json.Unmarshal(raw, &r) != nil {
			t.Fatal(string(raw))
		}
		return r, err
	}
	r, err := start("-accept")
	if err != nil || r.Status != "captured" || len(r.Runs) != 4 || sessions != 4 || r.Runs[1].Numbers["throughCover"] != 0 {
		t.Fatal(err, r)
	}
	if _, err := os.Stat("case.accepted.json"); err != nil {
		t.Fatal(err)
	}
	broken = true
	r, err = start()
	if err == nil || r.Status != "fail" || r.Runs[0].Status != "pass" || r.Runs[1].Status != "pass" || r.Runs[3].Status != "pass" {
		t.Fatal("one bad branch must not hide the others", err, r)
	}
	f := r.Runs[2].Failure
	if !slices.Equal(f.Shortest, []string{"press r", "expect leaning"}) || f.Replay != token || len(f.Frames) != 1 {
		t.Fatalf("%+v", f)
	}
	if len(r.Compared) != 1 || !strings.Contains(r.Compared[0], "lean") {
		t.Fatal(r.Compared)
	}
	if r, err = start("-only", "hide"); err != nil || len(r.Runs) != 1 || !slices.Equal(r.Untested, []string{base, "lean", live}) {
		t.Fatal(err, r)
	}
}

// Long helpers live in their own file, and only setup may load one.
func TestHelperFile(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "s.json")
	for name, body := range map[string]string{
		"help.js":   "window.a = 1\n// ready\ntrue\n",
		"s.json":    `{"Goal":"g","Setup":["click #go","eval @help.js"],"Sequence":["shot a"]}`,
		"gone.json": `{"Goal":"g","Setup":["eval @missing.js"],"Sequence":["shot a"]}`,
	} {
		if err := os.WriteFile(filepath.Join(dir, name), []byte(body), 0600); err != nil {
			t.Fatal(err)
		}
	}
	s, _, err := load(path, false)
	if err != nil || s.Setup[1] != "eval window.a = 1\n// ready\ntrue" {
		t.Fatalf("%q %v", s.Setup, err)
	}
	if _, _, err = load(filepath.Join(dir, "gone.json"), false); err == nil {
		t.Error("a missing helper has to stop the run")
	}
}

func TestReportThatWasCutOff(t *testing.T) {
	step := reportStep("game()")
	if n, err := numbers([]string{step + ` => {"damage":3}`}, step); err != nil || n["damage"] != 3 {
		t.Error(n, err)
	}
	if n, err := numbers([]string{step + " => null"}, step); err != nil || n != nil {
		t.Error("a game without a report is fine", n, err)
	}
	if _, err := numbers([]string{step + ` => {"damage":3,"wro…`}, step); err == nil {
		t.Error("half a report has to be noticed")
	}
}
