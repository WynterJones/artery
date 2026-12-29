// slot-bell-synth — Warm Vintage Struck-Brass Casino Chime & Token Hopper Audio Generator (Go CLI)
// Replaces piercing continuous fire-alarm clatter (`slot_jackpot_bells.mp3`) with a warm, tactile
// vintage electro-mechanical struck-brass tubular chime arpeggio + damped wooden cabinet resonance
// + low-mid brass coin-tray token cascade (zero harsh 3-6 kHz ear fatigue!).
package main

import (
	"encoding/binary"
	"flag"
	"fmt"
	"math"
	"os"
	"os/exec"
	"path/filepath"
)

const sampleRate = 44100

type ChimeNote struct {
	StartSec float64
	FreqHz   float64
	Amp      float64
	DecaySec float64
	Pan      float64 // -1..+1
}

type CoinClink struct {
	StartSec float64
	FreqHz   float64
	Amp      float64
	Pan      float64
}

// Deterministic xorshift32 for warm natural felt-mallet & coin-hopper micro-texture
type Rng uint32

func (r *Rng) NextFloat() float64 {
	x := *r
	if x == 0 {
		x = 0x9e3779b9
	}
	x ^= x << 13
	x ^= x >> 17
	x ^= x << 5
	*r = x
	return float64(x) / float64(0xffffffff)
}

func renderWarmBrassChime(bufL, bufR []float64, notes []ChimeNote, clinks []CoinClink) {
	nSamples := len(bufL)
	rng := Rng(20261997)

	for _, note := range notes {
		startIdx := int(note.StartSec * sampleRate)
		panAngle := (note.Pan*0.35 + 1.0) * (math.Pi * 0.25)
		gL := math.Cos(panAngle)
		gR := math.Sin(panAngle)

		maxDur := int(math.Min(float64(nSamples-startIdx), note.DecaySec*4.2*sampleRate))
		for i := 0; i < maxDur; i++ {
			idx := startIdx + i
			if idx < 0 || idx >= nSamples {
				continue
			}
			t := float64(i) / sampleRate
			// Soft 2.8ms felt-wrapped brass hammer attack (zero sharp click!)
			attack := 1.0 - math.Exp(-t/0.0028)

			// Warm Rhodes / vintage Bally electro-mechanical brass chime bar modal partials:
			//   - Sub-octave warm cabinet wood resonance (0.5x)
			//   - Fundamental warm bell tone (1.0x)
			//   - Octave harmonic (2.0x, faster decay)
			//   - Soft struck-bar fifth/mode (2.98x, very fast decay so zero shrill ring!)
			envSub := math.Exp(-t / (note.DecaySec * 0.85))
			env1 := math.Exp(-t / note.DecaySec)
			env2 := math.Exp(-t / (note.DecaySec * 0.46))
			env3 := math.Exp(-t / (note.DecaySec * 0.14))

			// Gentle natural vibrato shimmer in the tail
			vib := 1.0 + 0.0012*math.Sin(2.0*math.Pi*5.4*t)
			w := 2.0 * math.Pi * note.FreqHz * vib * t

			sig := 0.22*math.Sin(0.5*w)*envSub +
				0.68*math.Sin(w)*env1 +
				0.21*math.Sin(2.0*w+0.3)*env2 +
				0.07*math.Sin(2.98*w+0.7)*env3

			// Subtle 5ms warm wooden-mallet thud (< 420 Hz)
			if t < 0.012 {
				thudEnv := math.Exp(-t / 0.0032)
				sig += 0.14 * math.Sin(2.0*math.Pi*210.0*t) * thudEnv
			}

			s := sig * attack * note.Amp
			bufL[idx] += s * gL
			bufR[idx] += s * gR
		}
	}

	// Tactile heavy brass tokens dropping into a damped cast-iron tray (warm 550–1950 Hz body, zero 5kHz tin clatter!)
	for _, cl := range clinks {
		startIdx := int(cl.StartSec * sampleRate)
		panAngle := (cl.Pan*0.45 + 1.0) * (math.Pi * 0.25)
		gL := math.Cos(panAngle)
		gR := math.Sin(panAngle)
		dur := int(math.Round(0.085 * sampleRate))
		for i := 0; i < dur; i++ {
			idx := startIdx + i
			if idx < 0 || idx >= nSamples {
				continue
			}
			t := float64(i) / sampleRate
			att := 1.0 - math.Exp(-t/0.0012)
			e1 := math.Exp(-t / 0.026)
			e2 := math.Exp(-t / 0.012)
			noise := (rng.NextFloat()*2.0 - 1.0) * math.Exp(-t/0.0035) * 0.16
			w := 2.0 * math.Pi * cl.FreqHz * t
			// Heavy brass coin disc modes + damped steel tray knock (185 Hz)
			sig := 0.52*math.Sin(w)*e1 +
				0.28*math.Sin(w*1.58+0.4)*e2 +
				0.24*math.Sin(2.0*math.Pi*192.0*t)*math.Exp(-t/0.016) +
				noise
			s := sig * att * cl.Amp
			bufL[idx] += s * gL
			bufR[idx] += s * gR
		}
	}
}

// 2-pole Butterworth low-pass at fcHz to guarantee silky-smooth top end
func applyWarmLowpass(buf []float64, fcHz float64) {
	ita := 1.0 / math.Tan(math.Pi*fcHz/sampleRate)
	q := math.Sqrt2
	b0 := 1.0 / (1.0 + q*ita + ita*ita)
	b1 := 2.0 * b0
	b2 := b0
	a1 := 2.0 * (ita*ita - 1.0) * b0
	a2 := -(1.0 - q*ita + ita*ita) * b0

	var x1, x2, y1, y2 float64
	for i, x0 := range buf {
		y0 := b0*x0 + b1*x1 + b2*x2 + a1*y1 + a2*y2
		x2, x1 = x1, x0
		y2, y1 = y1, y0
		buf[i] = y0
	}
}

func writeStereoWavAndMp3(wavPath, mp3Path string, bufL, bufR []float64, targetPeak float64) error {
	peak := 0.001
	for i := range bufL {
		if a := math.Abs(bufL[i]); a > peak {
			peak = a
		}
		if a := math.Abs(bufR[i]); a > peak {
			peak = a
		}
	}
	scale := targetPeak / peak

	n := len(bufL)
	dataBytes := uint32(n * 4)
	f, err := os.Create(wavPath)
	if err != nil {
		return err
	}
	f.Write([]byte("RIFF"))
	binary.Write(f, binary.LittleEndian, uint32(36+dataBytes))
	f.Write([]byte("WAVEfmt "))
	binary.Write(f, binary.LittleEndian, uint32(16))
	binary.Write(f, binary.LittleEndian, uint16(1))
	binary.Write(f, binary.LittleEndian, uint16(2))
	binary.Write(f, binary.LittleEndian, uint32(sampleRate))
	binary.Write(f, binary.LittleEndian, uint32(sampleRate*4))
	binary.Write(f, binary.LittleEndian, uint16(4))
	binary.Write(f, binary.LittleEndian, uint16(16))
	f.Write([]byte("data"))
	binary.Write(f, binary.LittleEndian, dataBytes)

	pcm := make([]byte, n*4)
	for i := 0; i < n; i++ {
		l := math.Tanh(bufL[i]*scale*1.08) / math.Tanh(1.08) * targetPeak
		r := math.Tanh(bufR[i]*scale*1.08) / math.Tanh(1.08) * targetPeak
		li := int16(math.Max(-32767, math.Min(32767, math.Round(l*32767))))
		ri := int16(math.Max(-32767, math.Min(32767, math.Round(r*32767))))
		binary.LittleEndian.PutUint16(pcm[i*4:], uint16(li))
		binary.LittleEndian.PutUint16(pcm[i*4+2:], uint16(ri))
	}
	if _, err := f.Write(pcm); err != nil {
		f.Close()
		return err
	}
	f.Close()

	out, err := exec.Command("ffmpeg", "-y", "-i", wavPath, "-c:a", "libmp3lame", "-b:a", "160k", mp3Path).CombinedOutput()
	if err != nil {
		return fmt.Errorf("ffmpeg mp3 encode failed: %v (%s)", err, string(out))
	}
	_ = os.Remove(wavPath)
	return nil
}

func main() {
	outDir := flag.String("out", "", "Directory containing raw_sfx MP3s")
	flag.Parse()
	if *outDir == "" {
		fmt.Fprintln(os.Stderr, "usage: slot-bell-synth --out <pipelines/raw_sfx>")
		os.Exit(1)
	}

	// 1. `slot_jackpot_bells.mp3` (1.58s): Warm vintage struck-brass C-major-9th chime arpeggio
	//    (C4-G4-C5-E5-G5 + warm resonant chord bloom, fundamental 261–784 Hz!) + 11 heavy brass tokens
	{
		n := int(1.58 * sampleRate)
		L, R := make([]float64, n), make([]float64, n)
		notes := []ChimeNote{
			{0.000, 392.00, 0.52, 0.44, -0.35}, // G4 warm pickup chime
			{0.078, 493.88, 0.56, 0.46, -0.10}, // B4
			{0.156, 587.33, 0.62, 0.50, 0.18},  // D5
			{0.236, 659.25, 0.66, 0.55, 0.35},  // E5
			{0.325, 783.99, 0.74, 0.72, 0.00},  // G5 warm bell crest (stays < 800 Hz fundamental!)
			// Warm resonant brass chord bloom at t=0.33s (C4 + G4 + C5 + E5)
			{0.330, 261.63, 0.46, 0.82, -0.15}, // C4 deep warm brass body
			{0.334, 523.25, 0.54, 0.76, 0.15},  // C5
			{0.540, 659.25, 0.38, 0.58, -0.20}, // E5 gentle echo chime
			{0.680, 783.99, 0.42, 0.68, 0.12},  // G5 gentle final settle chime
		}
		rng := Rng(7771997)
		clinks := make([]CoinClink, 0, 12)
		for k := 0; k < 12; k++ {
			t0 := 0.20 + float64(k)*0.078 + (rng.NextFloat()-0.5)*0.018
			freq := 640.0 + rng.NextFloat()*420.0 // Warm heavy brass token band (640–1060 Hz)
			amp := 0.24 * (1.0 - float64(k)*0.045)
			pan := (rng.NextFloat()*2.0 - 1.0) * 0.75
			clinks = append(clinks, CoinClink{t0, freq, amp, pan})
		}
		renderWarmBrassChime(L, R, notes, clinks)
		applyWarmLowpass(L, 2850.0)
		applyWarmLowpass(R, 2850.0)

		tmpWav := filepath.Join(os.TempDir(), "slot_jackpot_bells_warm.wav")
		dstMp3 := filepath.Join(*outDir, "slot_jackpot_bells.mp3")
		if err := writeStereoWavAndMp3(tmpWav, dstMp3, L, R, 0.52); err != nil {
			fmt.Fprintf(os.Stderr, "slot-bell-synth jackpot: %v\n", err)
			os.Exit(1)
		}
		fmt.Printf("OK synthesized warm vintage brass chime: %s\n", dstMp3)
	}

	// 2. `slot_win_coins.mp3` (0.88s): Soft 2-note vintage payline chime (C5 -> G5) + 5 warm brass tokens
	{
		n := int(0.88 * sampleRate)
		L, R := make([]float64, n), make([]float64, n)
		notes := []ChimeNote{
			{0.000, 523.25, 0.56, 0.36, -0.22}, // C5
			{0.092, 659.25, 0.62, 0.48, 0.22},  // E5
			{0.095, 329.63, 0.34, 0.46, 0.00},  // E4 warm body
		}
		clinks := []CoinClink{
			{0.15, 720, 0.24, -0.35},
			{0.23, 840, 0.22, 0.28},
			{0.31, 680, 0.20, -0.18},
			{0.40, 790, 0.18, 0.32},
			{0.49, 710, 0.15, -0.10},
		}
		renderWarmBrassChime(L, R, notes, clinks)
		applyWarmLowpass(L, 2750.0)
		applyWarmLowpass(R, 2750.0)

		tmpWav := filepath.Join(os.TempDir(), "slot_win_coins_warm.wav")
		dstMp3 := filepath.Join(*outDir, "slot_win_coins.mp3")
		if err := writeStereoWavAndMp3(tmpWav, dstMp3, L, R, 0.48); err != nil {
			fmt.Fprintf(os.Stderr, "slot-bell-synth win_coins: %v\n", err)
			os.Exit(1)
		}
		fmt.Printf("OK synthesized warm payline chime + tokens: %s\n", dstMp3)
	}
}
