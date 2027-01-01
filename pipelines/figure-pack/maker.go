package main

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"time"
)

// Bloodlathe changes daily, so one tried version is used until somebody moves this on.
const (
	latheSource = "https://github.com/Sstobo/bloodlathe"
	latheCommit = "47e384901055a62a9771523bc591e08a84efa926"
)

var (
	plainName = regexp.MustCompile(`^[a-z0-9][a-z0-9-]*$`)
	moveName  = regexp.MustCompile(`^[A-Za-z0-9_]+$`)
	bodies    = []string{"person", "animal", "fish", "beast", "snake", "crawler", "chain"}
)

// Lathe is a copy of Bloodlathe in a folder of its own. It installs its own version of Blood
// into a home folder beside it, so the one on this computer stays as it is.
type Lathe struct{ dir, commit string }

func openLathe(dir string) (Lathe, error) {
	if dir == "" {
		dir = os.Getenv("ARTERY_BLOODLATHE")
	}
	if dir == "" {
		cache, err := os.UserCacheDir()
		if err != nil {
			return Lathe{}, err
		}
		dir = filepath.Join(cache, "artery", "bloodlathe")
	}
	full, err := filepath.Abs(dir)
	return Lathe{full, latheCommit}, err
}

func (l Lathe) repo() string { return filepath.Join(l.dir, "repo") }

// result is where a finished body ends up. People stand in one folder, everything else in another.
func (l Lathe) result(name string) (string, error) {
	for _, kind := range []string{"figure", "beast"} {
		at := filepath.Join(l.repo(), "out", kind, name, name+".glb")
		if _, err := os.Stat(at); err == nil {
			return at, nil
		}
	}
	return "", fmt.Errorf("Bloodlathe made no model called %s. What it said is above", name)
}

// creature is the folder with what a character is made from: its picture, moves and joints.
func (l Lathe) creature(name string) string {
	return filepath.Join(l.repo(), "studio", "creatures", name)
}

func (l Lathe) env() []string {
	home := filepath.Join(l.dir, "home")
	codex := os.Getenv("CODEX_HOME")
	if codex == "" {
		if own, err := os.UserHomeDir(); err == nil {
			codex = filepath.Join(own, ".codex")
		}
	}
	// Without NOOPEN it opens every model it builds in the browser, which adds up to a lot of tabs
	env := []string{"HOME=" + home, "CODEX_HOME=" + codex, "NOOPEN=1"}
	for _, pair := range os.Environ() {
		if !strings.HasPrefix(pair, "HOME=") && !strings.HasPrefix(pair, "CODEX_HOME=") && !strings.HasPrefix(pair, "NOOPEN=") {
			env = append(env, pair)
		}
	}
	return env
}

func (l Lathe) run(name string, args ...string) error {
	c := exec.Command(name, args...)
	c.Dir, c.Env = l.repo(), l.env()
	c.Stdout, c.Stderr = os.Stdout, os.Stderr
	return c.Run()
}

// built runs the steps that build a character. Bloodlathe ends with 3 when that went well and
// only the pieces it can fly apart into are missing. Nothing here uses those. That it went well
// shows in the file those steps write beside the model, or in the model itself if none is named.
func (l Lathe) built(name, writes string, args ...string) error {
	age := func() (t time.Time) {
		if at, err := l.result(name); err == nil {
			if writes != "" {
				at = filepath.Join(filepath.Dir(at), writes)
			}
			if s, err := os.Stat(at); err == nil {
				t = s.ModTime()
			}
		}
		return t
	}
	before := age()
	err := l.run("./bloodlathe", args...)
	var ended *exec.ExitError
	if errors.As(err, &ended) && ended.ExitCode() == 3 && !age().Equal(before) {
		return nil
	}
	return err
}

// What was going on with a character when its work was broken off. It's written down before
// the work and rubbed out after, so the next run does it again and never packs half of it.
const (
	making     = "make"
	reshaping  = "shape"
	rebuilding = "build"
)

func (l Lathe) note(name string) string { return filepath.Join(l.dir, "unfinished", name) }

func (l Lathe) unfinished(name string) string {
	raw, _ := os.ReadFile(l.note(name))
	return string(raw)
}

func (l Lathe) starts(name, what string) error {
	if err := os.MkdirAll(filepath.Dir(l.note(name)), 0o755); err != nil {
		return err
	}
	return os.WriteFile(l.note(name), []byte(what), 0o644)
}

func (l Lathe) finished(name string) error {
	if err := os.Remove(l.note(name)); err != nil && !errors.Is(err, os.ErrNotExist) {
		return err
	}
	return nil
}

// current says whether the copy here is the version this tool was tried with.
func (l Lathe) current() bool {
	c := exec.Command("git", "rev-parse", "HEAD")
	c.Dir = l.repo()
	out, err := c.Output()
	return err == nil && strings.TrimSpace(string(out)) == l.commit
}

func (l Lathe) setup() error {
	for _, tool := range []string{"git", "node", "clang", "codex"} {
		if _, err := exec.LookPath(tool); err != nil {
			return fmt.Errorf("it needs %s, which isn't installed", tool)
		}
	}
	for _, dir := range []string{l.repo(), filepath.Join(l.dir, "home")} {
		if err := os.MkdirAll(dir, 0o755); err != nil {
			return err
		}
	}
	if !l.current() {
		if _, err := os.Stat(filepath.Join(l.repo(), ".git")); err != nil {
			if err := l.run("git", "init", "--quiet"); err != nil {
				return err
			}
		}
		if err := l.run("git", "fetch", "--quiet", "--depth", "1", latheSource, l.commit); err != nil {
			return fmt.Errorf("the download failed: %w", err)
		}
		if err := l.run("git", "checkout", "--quiet", "--detach", l.commit); err != nil {
			return err
		}
		if !l.current() {
			return errors.New("the download isn't the version that was asked for")
		}
	}
	return l.run("./bloodlathe", "setup")
}

// Order is one character to make.
type Order struct {
	Name, Picture, Who, Body string
	Moves                    []string
	Triangles                int
	// Build is how fat, thin or broad it's drawn: a name from `builds`, or words
	Build string
	// Shape widens or slims the body that was carved, without drawing it again
	Shape Shape
	// Again has the steps from the skeleton on done over, for a character whose joints were put right by hand
	Again bool
}

func (o Order) check() error {
	if !plainName.MatchString(o.Name) {
		return errors.New("-name takes small letters, digits and hyphens")
	}
	if strings.TrimSpace(o.Who) == "" {
		return errors.New("-who is missing. Say in a line who it is and what they wear")
	}
	if !slices.Contains(bodies, o.Body) {
		return fmt.Errorf("-body is one of %s", strings.Join(bodies, ", "))
	}
	if o.Body != "person" && (o.Build != "" || o.Shape != (Shape{})) {
		return errors.New("-build, -girth and -belly are for a person")
	}
	if o.Body != "person" && len(o.Moves) > 0 {
		return errors.New("only a person can be given moves. Make it without -moves, see what it has with info, then choose from those with slim")
	}
	if _, err := os.Stat(o.Picture); err != nil {
		return fmt.Errorf("-picture: %w", err)
	}
	return o.changes()
}

// changes checks the part of an order that a finished character can be given too.
func (o Order) changes() error {
	if o.Triangles != 0 && (o.Triangles < 1000 || o.Triangles > 200000) {
		return errors.New("-triangles is between 1000 and 200000")
	}
	for _, m := range o.Moves {
		if !moveName.MatchString(m) {
			return fmt.Errorf("%q isn't the name of a move", m)
		}
	}
	return o.Shape.check()
}

// knows says which of the asked moves Bloodlathe has never heard of. It would leave them out
// and carry on, and the mistake would only show after all the work.
func (l Lathe) knows(moves []string) error {
	if len(moves) == 0 {
		return nil
	}
	names, err := l.library()
	if err != nil {
		return err
	}
	for _, m := range moves {
		if !slices.Contains(names, m) {
			return fmt.Errorf("there is no move called %s. There are %s", m, strings.Join(names, ", "))
		}
	}
	return nil
}

// library gives the names of every move a person can be given.
func (l Lathe) library() ([]string, error) {
	raw, err := os.ReadFile(filepath.Join(l.repo(), "library", "parts", "humanoid", "moves.json"))
	if err != nil {
		return nil, err
	}
	var all []struct{ Name string }
	if err := json.Unmarshal(raw, &all); err != nil {
		return nil, fmt.Errorf("the list of moves can't be read: %w", err)
	}
	names := []string{}
	for _, m := range all {
		names = append(names, m.Name)
	}
	return names, nil
}

// known gives the moves of a model that came from the library. Bloodlathe adds a few of its
// own making to every model, and those can't be asked for.
func (l Lathe) known(m *Model) ([]string, error) {
	names, err := l.library()
	if err != nil {
		return nil, err
	}
	has := []string{}
	for _, a := range m.animations {
		if slices.Contains(names, a.Name) {
			has = append(has, a.Name)
		}
	}
	return has, nil
}

// Brief is the part of what Bloodlathe writes about a character that says what it came from.
type Brief struct {
	Line       string
	References struct {
		Master string `json:"master_sha256"`
	}
}

// brief gives nothing for a character that hasn't got one yet.
func (l Lathe) brief(name string) (*Brief, error) {
	at := filepath.Join(l.creature(name), "brief.json")
	raw, err := os.ReadFile(at)
	if errors.Is(err, os.ErrNotExist) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	var b Brief
	if err := json.Unmarshal(raw, &b); err != nil {
		return nil, fmt.Errorf("%s: %w", at, err)
	}
	return &b, nil
}

// fits compares an order with what a character of that name was made from before. Bloodlathe
// goes on with the old one whatever it's given, so another character needs another name.
func (l Lathe) fits(o Order, picture string) error {
	old, err := l.brief(o.Name)
	if old == nil {
		return err
	}
	raw, err := os.ReadFile(picture)
	if err != nil {
		return err
	}
	if sum := sha256.Sum256(raw); old.References.Master != "" && old.References.Master != hex.EncodeToString(sum[:]) {
		return fmt.Errorf("there is a %s already, made from another picture. Give this one another -name", o.Name)
	}
	if strings.Join(strings.Fields(old.Line), " ") != strings.Join(strings.Fields(o.Who), " ") {
		return fmt.Errorf("there is a %s already, and its -who was %q. Leave -who out to go on with it, or give this one another -name", o.Name, old.Line)
	}
	c := exec.Command("node", "studio/bloodlathe/skill/scripts/skeletons.mjs", "kind", filepath.Join("studio", "creatures", o.Name))
	c.Dir, c.Env = l.repo(), l.env()
	kind, err := c.Output()
	if err != nil {
		return fmt.Errorf("what kind of body %s has can't be read: %w", o.Name, err)
	}
	if was := strings.TrimSpace(string(kind)); was != o.Body {
		return fmt.Errorf("there is a %s already, and its -body was %s. Give this one another -name", o.Name, was)
	}
	return nil
}

// make has Bloodlathe build a character and gives back where the model is.
func (l Lathe) make(o Order) (string, error) {
	if plainName.MatchString(o.Name) && o.Who == "" {
		old, err := l.brief(o.Name)
		if err != nil {
			return "", err
		}
		if old != nil {
			o.Who = old.Line
		}
	}
	if err := o.check(); err != nil {
		return "", err
	}
	picture, err := filepath.Abs(o.Picture)
	if err != nil {
		return "", err
	}
	if !l.current() {
		return "", errors.New("run artery-figure setup first")
	}
	if err := l.knows(o.Moves); err != nil {
		return "", err
	}
	if err := l.fits(o, picture); err != nil {
		return "", err
	}
	if err := l.starts(o.Name, making); err != nil {
		return "", err
	}
	if err := l.build(o, picture); err != nil {
		return "", err
	}
	if err := l.built(o.Name, "", "make", o.Name, picture, o.Who, o.Body); err != nil {
		return "", fmt.Errorf("Bloodlathe stopped: %w", err)
	}
	if err := l.finished(o.Name); err != nil {
		return "", err
	}
	return l.lighter(o)
}

// again gives a finished character the shape and the moves that were asked for, unless it has
// them. Its maker picks a list of moves of its own every time it starts, so ours can only go
// in afterwards, and the steps from there on are then done again. They take a minute or two.
func (l Lathe) again(o Order) error {
	left := l.unfinished(o.Name)
	if left == making {
		return fmt.Errorf("the last make of %s was broken off. Run it again first", o.Name)
	}
	at, err := l.result(o.Name)
	if err != nil {
		return err
	}
	m, err := modelAt(at)
	if err != nil {
		return err
	}
	lacks, moves := m.lacks(o.Moves), o.Moves
	if left != "" && len(moves) == 0 {
		// The list on disk may be the one of the order that was broken off
		if moves, err = l.known(m); err != nil {
			return err
		}
	}
	person := filepath.Base(filepath.Dir(filepath.Dir(at))) == "figure"
	if (lacks || o.Again) && !person {
		return fmt.Errorf("%s isn't a person, so it only has the joints and moves it was made with. Leave -moves and -again out", o.Name)
	}
	if lacks {
		if err := l.knows(o.Moves); err != nil {
			return err
		}
	}
	dir := filepath.Dir(at)
	wider, err := l.reshape(o, dir)
	if err != nil {
		return err
	}
	var better []byte
	moved := false
	if person && !wider {
		if better, moved, err = l.straighten(o.Name, dir); err != nil {
			return err
		}
	}
	if !lacks && !o.Again && !wider && !moved && left == "" {
		// As it was just made, or by an older version of this tool: only its arms may need room
		if !person || !tight(dir) {
			return nil
		}
		if err := l.starts(o.Name, rebuilding); err != nil {
			return err
		}
		return l.clothe(o.Name, dir)
	}
	if !wider {
		if err := l.starts(o.Name, rebuilding); err != nil {
			return err
		}
	}
	if lacks || left != "" && len(moves) > 0 {
		list := filepath.Join(l.creature(o.Name), "moves.txt")
		if err := writeWhole(list, []byte(strings.Join(moves, "\n")+"\n")); err != nil {
			return err
		}
	}
	if wider {
		// The joints are looked for anew on the new shape, and may be off again
		if err := l.built(o.Name, "joints.txt", "build", o.Name, "light"); err != nil {
			return fmt.Errorf("its joints couldn't be found again: %w", err)
		}
		if better, moved, err = l.straighten(o.Name, dir); err != nil {
			return err
		}
	}
	if moved {
		if err := l.putJoints(o.Name, better); err != nil {
			return err
		}
		if better != nil {
			fmt.Println("Some joints were found in a hood or a sleeve, so they're put where they belong before it's built again")
		}
	}
	if err := l.built(o.Name, strung, "build", o.Name, "stand"); err != nil {
		return fmt.Errorf("it couldn't be built again: %w", err)
	}
	return l.clothe(o.Name, dir)
}

// clothe gives a body that has its bones its hands, moves and clothes, with room for the arms first.
func (l Lathe) clothe(name, dir string) error {
	if tight(dir) {
		if err := makeRoom(dir); err != nil {
			return fmt.Errorf("there's no room for its arms: %w", err)
		}
	}
	if err := l.built(name, "", "build", name, "arms", "move", "wear", "fit"); err != nil {
		return fmt.Errorf("it couldn't be built again: %w", err)
	}
	return l.finished(name)
}

func (m *Model) lacks(moves []string) bool {
	return slices.ContainsFunc(moves, func(name string) bool {
		return !slices.ContainsFunc(m.animations, func(a Animation) bool { return a.Name == name })
	})
}

// lighter slims a finished model to the asked number of triangles, or gives it as it is.
// It sees to the shape and the moves first, so both can change without it being made again.
func (l Lathe) lighter(o Order) (string, error) {
	if err := l.again(o); err != nil {
		return "", err
	}
	at, err := l.result(o.Name)
	if err != nil || o.Triangles == 0 {
		return at, err
	}
	if err := l.run("./bloodlathe", "far", o.Name, fmt.Sprintf("triangles=%d", o.Triangles)); err != nil {
		return "", fmt.Errorf("it couldn't be slimmed: %w", err)
	}
	return filepath.Join(filepath.Dir(at), "far", "lighter.glb"), nil
}
