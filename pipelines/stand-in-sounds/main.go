// artery-stand-in-sounds makes simple sounds from the "synth" part of a sound list, so a new game
// is never silent. Run artery-sfx-pack on the same list later and recorded sounds take their place.
//
//	go run pipelines/stand-in-sounds/main.go --list starters/2d/sounds.json --out /tmp/raw
package main

import (
	"encoding/binary"
	"encoding/json"
	"flag"
	"fmt"
	"math"
	"math/rand"
	"os"
	"path/filepath"
)

const rate = 44100

// layer is one tone or one band of noise. Hz slides from the first number to the second.
type layer struct {
	Tone   []float64 `json:"tone"`
	Shape  string    `json:"shape"` // sine, square or triangle
	Noise  []float64 `json:"noise"`
	Narrow float64   `json:"narrow"` // how tight the noise band is
	At     float64   `json:"at"`
	Attack float64   `json:"attack"`
	Length float64   `json:"length"`
	Gain   float64   `json:"gain"`
	Drive  float64   `json:"drive"`
}

type list struct {
	Cues []struct {
		ID     string  `json:"id"`
		IsLoop bool    `json:"is_loop"`
		Synth  []layer `json:"synth"`
	} `json:"cues"`
}

func slide(r []float64, t float64) float64 {
	if len(r) < 2 {
		return r[0]
	}
	return r[0] * math.Pow(r[1]/r[0], t)
}

func (l layer) render(out []float64, rnd *rand.Rand, loop bool) {
	start, n := int(l.At*rate), int(l.Length*rate)
	attack := math.Max(l.Attack, 0.002) * rate
	narrow := math.Max(l.Narrow, 0.7)
	var phase, low, band float64
	for i := 0; i < n && start+i < len(out); i++ {
		t := float64(i) / float64(n)
		var v float64
		if len(l.Tone) > 0 {
			phase += slide(l.Tone, t) / rate
			cycle := phase - math.Floor(phase)
			switch l.Shape {
			case "square":
				v = -0.6
				if cycle < 0.5 {
					v = 0.6
				}
			case "triangle":
				v = 4*math.Abs(cycle-0.5) - 1
			default:
				v = math.Sin(2 * math.Pi * phase)
			}
		} else {
			// A state variable filter, so the band can slide without clicks
			f := 2 * math.Sin(math.Pi*math.Min(slide(l.Noise, t), rate/6)/rate)
			white := rnd.Float64()*2 - 1
			low += f * band
			band += f * (white - low - band/narrow)
			v = band * 1.6
		}
		env := math.Min(1, float64(i)/attack)
		if !loop {
			env *= math.Pow(1-t, 2.2)
		}
		v *= env
		if l.Drive > 0 {
			v = math.Tanh(v * l.Drive)
		}
		out[start+i] += v * l.Gain
	}
}

func wav(samples []float64) []byte {
	b := make([]byte, 0, 44+len(samples)*2)
	b = append(b, "RIFF"...)
	b = binary.LittleEndian.AppendUint32(b, uint32(36+len(samples)*2))
	b = append(b, "WAVEfmt "...)
	b = binary.LittleEndian.AppendUint32(b, 16)
	b = binary.LittleEndian.AppendUint16(b, 1)
	b = binary.LittleEndian.AppendUint16(b, 1)
	b = binary.LittleEndian.AppendUint32(b, rate)
	b = binary.LittleEndian.AppendUint32(b, rate*2)
	b = binary.LittleEndian.AppendUint16(b, 2)
	b = binary.LittleEndian.AppendUint16(b, 16)
	b = append(b, "data"...)
	b = binary.LittleEndian.AppendUint32(b, uint32(len(samples)*2))
	for _, v := range samples {
		b = binary.LittleEndian.AppendUint16(b, uint16(int16(v*32000)))
	}
	return b
}

func run(path, dir string) error {
	raw, err := os.ReadFile(path)
	if err != nil {
		return err
	}
	var all list
	if err := json.Unmarshal(raw, &all); err != nil {
		return err
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return err
	}
	for i, cue := range all.Cues {
		if len(cue.Synth) == 0 {
			return fmt.Errorf("%s has no synth layers", cue.ID)
		}
		long := 0.0
		for _, l := range cue.Synth {
			if l.Length <= 0 || l.Gain <= 0 || (len(l.Tone) == 0) == (len(l.Noise) == 0) {
				return fmt.Errorf("%s: a layer needs length, gain and either tone or noise", cue.ID)
			}
			long = math.Max(long, l.At+l.Length)
		}
		// Seeded by its place in the list, so the same list always makes the same files
		rnd := rand.New(rand.NewSource(int64(i) + 1))
		out := make([]float64, int(long*rate))
		for _, l := range cue.Synth {
			l.render(out, rnd, cue.IsLoop)
		}
		peak := 0.0
		for _, v := range out {
			peak = math.Max(peak, math.Abs(v))
		}
		for i := range out {
			out[i] *= 0.85 / peak
		}
		// The packer looks for .mp3 names and reads what's inside, so a WAV is fine
		if err := os.WriteFile(filepath.Join(dir, cue.ID+".mp3"), wav(out), 0o644); err != nil {
			return err
		}
	}
	fmt.Printf("OK artery-stand-in-sounds · %d cues -> %s\n", len(all.Cues), dir)
	return nil
}

func main() {
	path := flag.String("list", "", "Sound list with synth layers")
	dir := flag.String("out", "", "Folder for the raw sounds")
	flag.Parse()
	if *path == "" || *dir == "" {
		flag.Usage()
		os.Exit(2)
	}
	if err := run(*path, *dir); err != nil {
		fmt.Fprintf(os.Stderr, "artery-stand-in-sounds: %v\n", err)
		os.Exit(1)
	}
}
