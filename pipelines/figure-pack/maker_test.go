package main

import (
	"bytes"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

// Writes a brief the way Bloodlathe does: what came in, and the words each drawing is ordered with
const briefMaker = `import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
const [folder, picture, line] = process.argv.slice(2)
if (existsSync(folder + '/brief.json')) throw Error('there is a brief')
mkdirSync(folder + '/source', { recursive: true })
writeFileSync(folder + '/brief.json', JSON.stringify({ line, tall: 1.8, references: { master_sha256: createHash('sha256').update(readFileSync(picture)).digest('hex') },
  sheets: { who: 'the stocky guard', sides: 'A man <in> mail. Broad & calm.', off: 'No props.' } }, null, 2) + '\n')
`

// A stand-in for Bloodlathe that writes down how it was called
func standIn(t *testing.T, script string) (Lathe, string) {
	t.Helper()
	dir := t.TempDir()
	l := Lathe{dir: dir}
	if err := os.MkdirAll(l.repo(), 0o755); err != nil {
		t.Fatal(err)
	}
	for file, words := range map[string]string{
		"bloodlathe":                                    "#!/bin/sh\n" + script,
		"library/parts/humanoid/moves.json":             `[{"name":"Swing"},{"name":"Still"},{"name":"Walk_Loop"}]`,
		"studio/bloodlathe/skill/scripts/skeletons.mjs": `console.log('person')`,
		"studio/bloodlathe/skill/scripts/brief.mjs":     briefMaker,
	} {
		at := filepath.Join(l.repo(), file)
		if err := os.MkdirAll(filepath.Dir(at), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(at, []byte(words), 0o755); err != nil {
			t.Fatal(err)
		}
	}
	for _, args := range [][]string{{"init", "-q"}, {"add", "."}, {"-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false", "commit", "-qm", "x"}} {
		c := exec.Command("git", args...)
		c.Dir = l.repo()
		if out, err := c.CombinedOutput(); err != nil {
			t.Fatalf("git %v: %v %s", args, err, out)
		}
	}
	c := exec.Command("git", "rev-parse", "HEAD")
	c.Dir = l.repo()
	out, err := c.Output()
	if err != nil {
		t.Fatal(err)
	}
	l.commit = strings.TrimSpace(string(out))
	picture := filepath.Join(dir, "guard.png")
	if err := os.WriteFile(picture, []byte("x"), 0o644); err != nil {
		t.Fatal(err)
	}
	return l, picture
}

func TestMakingACharacter(t *testing.T) {
	// Like the real one, it writes a list of its own and only takes ours when it builds again
	l, picture := standIn(t, `printf '%s\n' "$HOME" "$@" >> calls
[ "$NOOPEN" = 1 ] || exit 9 # or every build opens another browser tab
case $1 in
make) mkdir -p out/figure/$2 studio/creatures/$2; echo Roll > studio/creatures/$2/moves.txt; cp ../other.glb out/figure/$2/$2.glb ;;
build) cp ../asked.glb out/figure/$2/$2.glb ;;
far) mkdir -p out/figure/$2/far; echo small > out/figure/$2/far/lighter.glb ;;
esac
`)
	for file, raw := range map[string][]byte{"asked.glb": sample(nil), "other.glb": bytes.ReplaceAll(sample(nil), []byte(`"Swing"`), []byte(`"Other"`))} {
		if err := os.WriteFile(filepath.Join(l.dir, file), raw, 0o644); err != nil {
			t.Fatal(err)
		}
	}
	o := Order{Name: "guard", Picture: picture, Who: "a guard; rm -rf $HOME", Body: "person", Moves: []string{"Swing", "Still"}, Triangles: 9000}
	at, err := l.make(o)
	if err != nil {
		t.Fatal(err)
	}
	if got, _ := os.ReadFile(at); string(got) != "small\n" {
		t.Fatalf("it gave back %s", at)
	}
	calls, _ := os.ReadFile(filepath.Join(l.repo(), "calls"))
	home := filepath.Join(l.dir, "home")
	want := strings.Join([]string{home, "make", "guard", picture, o.Who, "person", home, "build", "guard", "stand", home, "build", "guard", "arms", "move", "wear", "fit", home, "far", "guard", "triangles=9000", ""}, "\n")
	if string(calls) != want {
		t.Fatalf("it was called with\n%s", calls)
	}
	if moves, _ := os.ReadFile(filepath.Join(l.repo(), "studio/creatures/guard/moves.txt")); string(moves) != "Swing\nStill\n" {
		t.Fatalf("its moves were %q", moves)
	}
	if err := os.Remove(filepath.Join(l.repo(), "calls")); err != nil {
		t.Fatal(err)
	}
	if _, err := l.lighter(o); err != nil {
		t.Fatal(err)
	}
	if calls, _ := os.ReadFile(filepath.Join(l.repo(), "calls")); strings.Contains(string(calls), "build") {
		t.Fatal("it was built again though it had every move")
	}
	o.Again = true
	if _, err := l.lighter(o); err != nil {
		t.Fatal(err)
	}
	if calls, _ := os.ReadFile(filepath.Join(l.repo(), "calls")); strings.Count(string(calls), "build") != 2 {
		t.Fatalf("it wasn't built again when that was asked for:\n%s", calls)
	}
}

func TestAnOrderIsCheckedBeforeTheWork(t *testing.T) {
	l, picture := standIn(t, "touch started\n")
	good := Order{Name: "guard", Picture: picture, Who: "a guard", Body: "person"}
	for name, spoil := range map[string]func(*Order){
		"name":      func(o *Order) { o.Name = "../guard" },
		"who":       func(o *Order) { o.Who = " " },
		"body":      func(o *Order) { o.Body = "chair" },
		"picture":   func(o *Order) { o.Picture = "nowhere.png" },
		"move":      func(o *Order) { o.Moves = []string{"Walk Loop"} },
		"triangles": func(o *Order) { o.Triangles = 5 },
	} {
		o := good
		spoil(&o)
		if _, err := l.make(o); err == nil {
			t.Errorf("a wrong %s went through", name)
		}
	}
	other := l
	other.commit = "0000"
	if _, err := other.make(good); err == nil || !strings.Contains(err.Error(), "setup") {
		t.Errorf("another version was used: %v", err)
	}
	if _, err := os.Stat(filepath.Join(l.repo(), "started")); err == nil {
		t.Error("Bloodlathe was started for an order that can't work")
	}
	if _, err := l.make(good); err == nil || !strings.Contains(err.Error(), "no model called guard") {
		t.Errorf("no model, and it said %v", err)
	}
}

// Like the real one, it writes the brief when there is none, draws what is missing and builds from that
const wholeMaker = `echo "$@" >> calls
me=studio/creatures/$2; o=out/figure/$2
case $1 in
make) [ -f $me/brief.json ] || node studio/bloodlathe/skill/scripts/brief.mjs $me "$3" "$4"
  [ -f $me/source/body.png ] || { echo drawn >> calls; echo sheet > $me/source/body.png; }
  mkdir -p $o; echo Roll > $me/moves.txt; cp ../other.glb $o/$2.glb; cp ../body.glb $o/body.glb; cp ../joints.txt $o/joints.txt; stood=1 ;;
build) cp ../asked.glb $o/$2.glb; case $3 in stand) stood=1 ;; light) touch $o/joints.txt ;; esac ;;
esac
[ -z "$stood" ] || [ ! -f ../strung.glb ] || cp ../strung.glb $o/game-strung.glb
[ ! -f ../end ] || exit $(cat ../end)
`

func wholeStandIn(t *testing.T) (Lathe, Order, func() string) {
	t.Helper()
	l, picture := standIn(t, wholeMaker)
	for file, raw := range map[string][]byte{
		"asked.glb": sample(nil), "other.glb": bytes.ReplaceAll(sample(nil), []byte(`"Swing"`), []byte(`"Other"`)),
		"body.glb": mannequin(t), "joints.txt": []byte(mannequinJoints),
	} {
		if err := os.WriteFile(filepath.Join(l.dir, file), raw, 0o644); err != nil {
			t.Fatal(err)
		}
	}
	// What was called since the last time it was asked
	return l, Order{Name: "guard", Picture: picture, Who: "a guard in mail", Body: "person"}, func() string {
		at := filepath.Join(l.repo(), "calls")
		raw, _ := os.ReadFile(at)
		if err := os.Remove(at); err != nil && !os.IsNotExist(err) {
			t.Fatal(err)
		}
		return string(raw)
	}
}

func wants(t *testing.T, err error, words string) {
	t.Helper()
	if err == nil || !strings.Contains(err.Error(), words) {
		t.Fatalf("it should have said %q, and said %v", words, err)
	}
}

func fine(t *testing.T, err error) {
	t.Helper()
	if err != nil {
		t.Fatal(err)
	}
}

func TestANameIsOnlyUsedForOneCharacter(t *testing.T) {
	l, o, calls := wholeStandIn(t)
	_, err := l.make(o)
	fine(t, err)
	calls()
	other := o
	other.Who = "a cook"
	_, err = l.make(other)
	wants(t, err, `its -who was "a guard in mail"`)
	other = o
	other.Body = "animal"
	_, err = l.make(other)
	wants(t, err, "its -body was person")
	fine(t, os.WriteFile(o.Picture, []byte("another"), 0o644))
	_, err = l.make(o)
	wants(t, err, "from another picture")
	if c := calls(); c != "" {
		t.Fatalf("it went to work on the old one:\n%s", c)
	}
	// Going on with the same one needs no more than its name and picture
	fine(t, os.WriteFile(o.Picture, []byte("x"), 0o644))
	o.Who = ""
	_, err = l.make(o)
	fine(t, err)
	if c := calls(); !strings.HasSuffix(strings.TrimSpace(c), "a guard in mail person") {
		t.Fatalf("it was made as\n%s", c)
	}
}

func TestAnUnknownMoveIsNamedBeforeTheWork(t *testing.T) {
	l, o, calls := wholeStandIn(t)
	o.Moves = []string{"Swing", "Walk"}
	_, err := l.make(o)
	wants(t, err, "no move called Walk. There are Swing, Still, Walk_Loop")
	beast := o
	beast.Body = "beast"
	_, err = l.make(beast)
	wants(t, err, "only a person can be given moves")
	if c := calls(); c != "" {
		t.Fatalf("it was started:\n%s", c)
	}
	o.Moves = nil
	_, err = l.make(o)
	fine(t, err)
	calls()
	_, err = l.lighter(Order{Name: "guard", Moves: []string{"Walk"}})
	wants(t, err, "no move called Walk")
	if c := calls(); c != "" {
		t.Fatalf("it was built again for a move that isn't there:\n%s", c)
	}
}

func TestACharacterWithoutItsPiecesIsDone(t *testing.T) {
	l, o, _ := wholeStandIn(t)
	end := filepath.Join(l.dir, "end")
	fine(t, os.WriteFile(end, []byte("3"), 0o644))
	fine(t, os.WriteFile(filepath.Join(l.dir, "strung.glb"), stout(t, 0.4, 0.05), 0o644))
	_, err := l.make(o)
	fine(t, err)
	// Every step of a build ends with it, also the ones that don't write a model
	for _, again := range []Order{{Again: true}, {Moves: []string{"Swing"}}, {Shape: Shape{Girth: 1.2}}, {}} {
		again.Name = "guard"
		_, err = l.lighter(again)
		fine(t, err)
	}
	// 3 from a step that left its file as it was is no success
	fine(t, os.Remove(filepath.Join(l.dir, "strung.glb")))
	_, err = l.lighter(Order{Name: "guard", Again: true})
	wants(t, err, "couldn't be built again")
	fine(t, os.WriteFile(end, []byte("1"), 0o644))
	_, err = l.make(o)
	wants(t, err, "Bloodlathe stopped")
	// 3 with no new model is a failure like any other
	still, _ := standIn(t, "exit 3\n")
	_, err = still.make(o)
	wants(t, err, "Bloodlathe stopped")
}

func TestBrokenOffWorkIsDoneAgain(t *testing.T) {
	l, o, calls := wholeStandIn(t)
	end := filepath.Join(l.dir, "end")
	fine(t, os.WriteFile(end, []byte("1"), 0o644))
	_, err := l.make(o)
	wants(t, err, "Bloodlathe stopped")
	_, err = l.lighter(Order{Name: "guard"})
	wants(t, err, "was broken off. Run it again")
	fine(t, os.Remove(end))
	_, err = l.make(o)
	fine(t, err)

	// The model already has the moves when its build fails, but not when they hit
	fine(t, os.WriteFile(end, []byte("1"), 0o644))
	_, err = l.lighter(Order{Name: "guard", Moves: []string{"Swing"}})
	wants(t, err, "couldn't be built again")
	fine(t, os.Remove(end))
	calls()
	for _, want := range []string{"build guard stand\nbuild guard arms move wear fit\n", ""} {
		_, err = l.lighter(Order{Name: "guard", Moves: []string{"Swing"}})
		fine(t, err)
		if c := calls(); c != want {
			t.Fatalf("it ran %q, not %q", c, want)
		}
	}
}

func TestABuildIsDrawnAndCanBeChanged(t *testing.T) {
	l, o, calls := wholeStandIn(t)
	read := func(file string) string {
		raw, err := os.ReadFile(filepath.Join(l.creature("guard"), file))
		fine(t, err)
		return string(raw)
	}
	o.Build = "fat"
	_, err := l.make(o)
	fine(t, err)
	brief := read("brief.json")
	for _, part := range []string{`"who": "the very fat guard"`, "VERY FAT, and", `A man \u003cin\u003e mail. Broad \u0026 calm."`, `"off": "No props."`, `"tall": 1.8`} {
		if !strings.Contains(brief, part) {
			t.Fatalf("the brief has no %s:\n%s", part, brief)
		}
	}
	if c := calls(); strings.Count(c, "drawn") != 1 {
		t.Fatalf("it was drawn\n%s", c)
	}
	// The same again changes nothing, and nothing is drawn
	_, err = l.make(o)
	fine(t, err)
	if c := calls(); strings.Contains(c, "drawn") || read("brief.json") != brief {
		t.Fatalf("it was ordered again:\n%s", c)
	}
	// Another build starts from what the brief said at first, with the old drawing and its joints kept
	fine(t, os.WriteFile(filepath.Join(l.creature("guard"), "joints.json"), []byte("[]"), 0o644))
	for _, file := range []string{"head.png", "head-normal.png", "head.words.txt"} {
		fine(t, os.WriteFile(filepath.Join(l.creature("guard"), "source", file), []byte("old"), 0o644))
	}
	fine(t, os.WriteFile(filepath.Join(l.creature("guard"), "source", "master.png"), []byte("x"), 0o644))
	o.Build = "one shoulder far higher than the other."
	_, err = l.make(o)
	fine(t, err)
	brief = read("brief.json")
	if strings.Contains(brief, "FAT") || !strings.Contains(brief, `"who": "the stocky guard"`) || !strings.Contains(brief, "one shoulder far higher than the other. Draw these") {
		t.Fatalf("the second build came out as\n%s", brief)
	}
	if c := calls(); strings.Count(c, "drawn") != 1 || read("source/old/1/body.png") != "sheet\n" || read("source/old/1/joints.json") != "[]" {
		t.Fatalf("the old drawing wasn't put aside:\n%s", c)
	}
	if _, err := os.Stat(filepath.Join(l.creature("guard"), "joints.json")); err == nil {
		t.Fatal("joints measured on the old body are still in use")
	}
	// A head drawn for the old body doesn't fit the neck of the new one
	for _, file := range []string{"head.png", "head-normal.png", "head.words.txt"} {
		if _, err := os.Stat(filepath.Join(l.creature("guard"), "source", file)); err == nil || read("source/old/1/"+file) != "old" {
			t.Errorf("%s is still in use", file)
		}
	}
	if read("source/master.png") != "x" {
		t.Error("the picture it was made from went too")
	}
}

func TestOnlyTheWordsOfTheSheetsChange(t *testing.T) {
	// The same words outside the sheets, a key that comes twice, and spaces nobody asked about
	raw := []byte(`{ "line":"a guard",  "who": "a guard", "sheets" : {"off":"a guard","who":"x","sides":"a guard" , "who":"a guard"},"tall":1.80 }`)
	got, err := reworded(raw, map[string]string{"who": "a \"fat\" guard", "sides": "round"})
	fine(t, err)
	if want := `{ "line":"a guard",  "who": "a guard", "sheets" : {"off":"a guard","who":"x","sides":"round" , "who":"a \"fat\" guard"},"tall":1.80 }`; string(got) != want {
		t.Fatalf("it became\n%s", got)
	}
	for words, bad := range map[string]string{"no sheets": "{}", "no sides": `{"sheets":{"who":""}}`, "an object": "[]"} {
		_, err := reworded([]byte(bad), map[string]string{"sides": "x"})
		wants(t, err, words)
	}
}

func TestABriefThatCantBeReadStopsIt(t *testing.T) {
	l, o, calls := wholeStandIn(t)
	_, err := l.make(o)
	fine(t, err)
	calls()
	fine(t, os.WriteFile(filepath.Join(l.creature("guard"), "brief.json"), []byte(`{"line":`), 0o644))
	_, err = l.make(o)
	wants(t, err, "brief.json")
	if c := calls(); c != "" {
		t.Fatalf("it went on with %q", c)
	}
}

func TestMovesOfABrokenOffOrderAreForgotten(t *testing.T) {
	l, o, calls := wholeStandIn(t)
	o.Moves = []string{"Swing", "Still"}
	_, err := l.make(o)
	fine(t, err)
	end := filepath.Join(l.dir, "end")
	fine(t, os.WriteFile(end, []byte("1"), 0o644))
	_, err = l.lighter(Order{Name: "guard", Moves: []string{"Walk_Loop"}})
	wants(t, err, "couldn't be built again")
	fine(t, os.Remove(end))
	calls()
	// Without a word about moves it keeps those the model has, not the ones that never got in
	_, err = l.lighter(Order{Name: "guard"})
	fine(t, err)
	if raw, _ := os.ReadFile(filepath.Join(l.creature("guard"), "moves.txt")); string(raw) != "Swing\nStill\n" || !strings.Contains(calls(), "build") {
		t.Fatalf("its moves are now %q", raw)
	}
}
