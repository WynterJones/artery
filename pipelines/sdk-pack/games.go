package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"os/exec"
	"path/filepath"
	"sort"
	"strings"
)

// A Game is one line of games.json. Its paths are read from the folder that file is in.
type Game struct {
	Name string `json:"name"`
	// SDK is the folder that holds the game's copies of Artery's files.
	SDK string `json:"sdk"`
}

// A release is the hash of each SDK file in one version.
type release struct {
	version string
	modules map[string]string
}

// releases are the SDK as it is now, then every version in Artery's own history, newest first.
// The last commit of a version is the one that counts.
func releases(sdkDir string) ([]release, error) {
	mods, err := listSdkModules(sdkDir)
	if err != nil {
		return nil, err
	}
	now := release{modules: map[string]string{}}
	for _, m := range mods {
		b, err := os.ReadFile(filepath.Join(sdkDir, m))
		if err != nil {
			return nil, err
		}
		now.modules[m] = sha12(b)
	}
	var lock SdkLock
	b, err := os.ReadFile(filepath.Join(sdkDir, "sdk-lock.json"))
	if err != nil {
		return nil, err
	}
	if err := json.Unmarshal(b, &lock); err != nil {
		return nil, fmt.Errorf("sdk-lock.json: %v", err)
	}
	now.version = lock.EngineVersion
	all := []release{now}
	log, err := exec.Command("git", "-C", sdkDir, "log", "--format=%H", "--", "sdk-lock.json").Output()
	if err != nil {
		// Without the history an old copy is still seen to be old, only not which version it is.
		return all, nil
	}
	seen := map[string]bool{}
	for _, commit := range strings.Fields(string(log)) {
		b, err := exec.Command("git", "-C", sdkDir, "show", commit+":./sdk-lock.json").Output()
		if err != nil {
			continue
		}
		var old SdkLock
		if json.Unmarshal(b, &old) != nil || seen[old.EngineVersion] {
			continue
		}
		seen[old.EngineVersion] = true
		all = append(all, release{old.EngineVersion, old.Modules})
	}
	return all, nil
}

// copies hashes the files in a game's SDK folder that carry the name of an Artery file.
func copies(dir string, all []release) (map[string]string, error) {
	ents, err := os.ReadDir(dir)
	if err != nil {
		return nil, err
	}
	have := map[string]string{}
	for _, e := range ents {
		// A game's own index.js or main file isn't Artery's just because the names match.
		if e.IsDir() || !strings.HasPrefix(e.Name(), "artery-") {
			continue
		}
		for _, r := range all {
			if _, ours := r.modules[e.Name()]; !ours {
				continue
			}
			b, err := os.ReadFile(filepath.Join(dir, e.Name()))
			if err != nil {
				return nil, err
			}
			have[e.Name()] = sha12(b)
			break
		}
	}
	return have, nil
}

// versionOf names the newest version in which every copy is exactly Artery's file. When there's none
// it names the closest one, and the files that differ from it.
func versionOf(have map[string]string, all []release) (version string, differ []string, current bool) {
	best := -1
	for i, r := range all {
		var bad []string
		for name, hash := range have {
			if r.modules[name] != hash {
				bad = append(bad, name)
			}
		}
		sort.Strings(bad)
		if best < 0 || len(bad) < len(differ) {
			best, version, differ = i, r.version, bad
		}
		if len(bad) == 0 {
			break
		}
	}
	return version, differ, best == 0 && len(differ) == 0
}

// cmdGames shows which engine and which SDK version each game in the list is on. It fails when one of
// them draws for itself, and only says so when one is behind.
func cmdGames(sdkDir, list string) error {
	b, err := os.ReadFile(list)
	if err != nil {
		return err
	}
	var games []Game
	dec := json.NewDecoder(bytes.NewReader(b))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&games); err != nil {
		return fmt.Errorf("%s: %v", list, err)
	}
	all, err := releases(sdkDir)
	if err != nil {
		return err
	}
	home, own, behind := filepath.Dir(list), 0, 0
	fmt.Printf("Artery %s\n\n%-26s %-8s %-9s %s\n", all[0].version, "GAME", "ENGINE", "SDK", "STATE")
	for _, g := range games {
		if g.Name == "" || g.SDK == "" {
			return fmt.Errorf("%s: every game needs a name and an sdk folder", list)
		}
		dir := filepath.Join(home, g.SDK)
		have, err := copies(dir, all)
		if errors.Is(err, fs.ErrNotExist) {
			fmt.Printf("%-26s %-8s %-9s %s\n", g.Name, "?", "?", "not on this computer")
			continue
		}
		if err != nil {
			return err
		}
		if len(have) == 0 {
			fmt.Printf("%-26s %-8s %-9s %s\n", g.Name, "?", "none", "has no Artery files in "+g.SDK)
			continue
		}
		engine, err := engineOf(dir)
		if err != nil {
			return err
		}
		version, differ, current := versionOf(have, all)
		state := "up to date, 1 file"
		if len(have) > 1 {
			state = fmt.Sprintf("up to date, %d files", len(have))
		}
		switch {
		case len(differ) > 0:
			state = fmt.Sprintf("%d of %d files aren't Artery's: %s", len(differ), len(have), some(differ, 3))
			behind++
		case !current:
			state = "behind, run its sync-sdk"
			behind++
		}
		if engine == "" {
			engine = "its own"
			state += ", not on an engine yet"
		} else {
			found, err := ownRenderers(sdkDir, dir, engine)
			if err != nil {
				return err
			}
			if len(found) > 0 {
				state += fmt.Sprintf(", and %d files draw without Artery", len(found))
				own++
			}
		}
		fmt.Printf("%-26s %-8s %-9s %s\n", g.Name, engine, version, state)
	}
	if behind > 0 {
		fmt.Printf("\n%d behind. A game keeps working on an old version, it only misses what's new.\n", behind)
	}
	if own > 0 {
		return fmt.Errorf("%d game(s) say they use an engine and still draw for themselves", own)
	}
	return nil
}

func some(names []string, most int) string {
	if len(names) <= most {
		return strings.Join(names, ", ")
	}
	return fmt.Sprintf("%s and %d more", strings.Join(names[:most], ", "), len(names)-most)
}
