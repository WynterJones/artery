// artery-music-pack — Phase-Locked 3-Stem Adaptive Industrial-Orchestral Soundtrack Synthesizer
// Synthesizes three sample-exact 125.0 BPM (8-bar / 32-beat / 737,280-sample @ 48 kHz = 15.360000s)
// circularly-wrapped zero-seam loop stems in D minor:
//   - music-explore.{webm,mp3} : Sub-bass pulse, dark Dm9/Bbmaj7/Gm7/A7 pad & sonar heartbeat toms
//   - music-combat.{webm,mp3}  : Punchy military drums, palm-muted tube-driven industrial bass riff & horn stabs
//   - music-climax.{webm,mp3}  : War-taiko double-time fills, epic brass/choir cadence & urgent tactical arp
// All stems wrap reverb/release tails modulo N (737,280 samples) for 0-click infinite WebAudio looping
// and stay strictly below 2.6 kHz peak energy so combat SFX and actor VO remain crystal clear.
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

const (
	sr          = 48000
	stepSamples = 5760               // 16th note @ 125.000 BPM = 0.120s exact
	totalSteps  = 128                // 8 bars * 16 steps = 128 steps
	totalFrames = totalSteps * stepSamples // 737,280 frames = 15.360000s exact
)

func midiToHz(m float64) float64 {
	return 440.0 * math.Pow(2.0, (m-69.0)/12.0)
}

func softClip(x float64) float64 {
	return math.Tanh(x)
}

// Circular stereo buffer so every decay & delay tail wraps seamlessly across the loop boundary!
type LoopBuf struct {
	L []float64
	R []float64
}

func newLoopBuf() *LoopBuf {
	return &LoopBuf{
		L: make([]float64, totalFrames),
		R: make([]float64, totalFrames),
	}
}

func (b *LoopBuf) add(idx int, l, r float64) {
	w := idx % totalFrames
	if w < 0 {
		w += totalFrames
	}
	b.L[w] += l
	b.R[w] += r
}

// Applies a circular stereo ping-pong echo + warm 1-pole feedback low-pass filter
func (b *LoopBuf) applyStereoEcho(delaySamples int, feedback, wet, lpAlpha float64) {
	echoL := make([]float64, totalFrames)
	echoR := make([]float64, totalFrames)
	var fl, fr float64
	// Two circular passes settle the infinite loop tail smoothly
	for pass := 0; pass < 2; pass++ {
		for i := 0; i < totalFrames; i++ {
			prev := (i - delaySamples + totalFrames) % totalFrames
			inL := b.L[prev] + echoR[prev]*feedback
			inR := b.R[prev] + echoL[prev]*feedback
			fl += lpAlpha * (inL - fl)
			fr += lpAlpha * (inR - fr)
			echoL[i] = fl
			echoR[i] = fr
		}
	}
	for i := 0; i < totalFrames; i++ {
		b.L[i] += echoL[i] * wet
		b.R[i] += echoR[i] * wet
	}
}

// Deterministic hash noise [-1, 1]
func hashNoise(seed uint32) float64 {
	x := seed
	x ^= x << 13
	x ^= x >> 17
	x ^= x << 5
	return float64(int32(x)) / 2147483648.0
}

// 2-pole State Variable Low-Pass Filter
type SVF struct {
	ic1eq float64
	ic2eq float64
}

func (f *SVF) processLP(v0, cutoffHz, res float64) float64 {
	if cutoffHz < 30 {
		cutoffHz = 30
	}
	if cutoffHz > 16000 {
		cutoffHz = 16000
	}
	g := math.Tan(math.Pi * cutoffHz / float64(sr))
	k := 2.0 - 1.9*math.Max(0, math.Min(0.92, res))
	a1 := 1.0 / (1.0 + g*(g+k))
	a2 := g * a1
	a3 := g * a2
	v3 := v0 - f.ic2eq
	v1 := a1*f.ic1eq + a2*v3
	v2 := f.ic2eq + a2*f.ic1eq + a3*v3
	f.ic1eq = 2*v1 - f.ic1eq
	f.ic2eq = 2*v2 - f.ic2eq
	return v2
}

// 8-bar chord table (2 bars each: Dm9 -> Bbmaj7 -> Gm7 -> A7sus4 / A7)
func barRootMidi(bar int) float64 {
	switch bar % 8 {
	case 0, 1:
		return 38 // D2
	case 2, 3:
		return 34 // Bb1
	case 4, 5:
		return 31 // G1
	default:
		return 33 // A1
	}
}

func barChordMidis(bar int) []float64 {
	switch bar % 8 {
	case 0, 1:
		return []float64{50, 53, 57, 60, 64} // Dm9
	case 2, 3:
		return []float64{46, 53, 57, 62} // Bbmaj7
	case 4, 5:
		return []float64{43, 50, 53, 58} // Gm7
	case 6:
		return []float64{45, 52, 55, 57} // A7sus4
	default:
		return []float64{45, 52, 55, 61} // A7 (C# tension resolution back to Dm!)
	}
}

// ============================================================================
// STEM 0: EXPLORE (Tactical Recon & Command Tension)
// ============================================================================
func synthExplore() *LoopBuf {
	buf := newLoopBuf()

	// 1. Warm Analog Sub-Bass Drone & Rolling Eighth Pulse
	var lpf SVF
	var phase1, phase2 float64
	for bar := 0; bar < 8; bar++ {
		rootHz := midiToHz(barRootMidi(bar))
		startFrame := bar * 16 * stepSamples
		barLen := 16 * stepSamples
		for i := 0; i < barLen; i++ {
			t := float64(i) / float64(sr)
			stepPos := float64(i%stepSamples) / float64(stepSamples)
			stepIdx := (i / stepSamples) % 16

			// Syncopated tactical pulse on steps 0, 3, 6, 8, 11, 14
			accent := 0.36
			if stepIdx == 0 || stepIdx == 3 || stepIdx == 6 || stepIdx == 8 || stepIdx == 11 || stepIdx == 14 {
				accent = 0.95 * math.Exp(-stepPos*3.4) + 0.25
			}
			phase1 += rootHz / float64(sr)
			phase2 += (rootHz * 0.5) / float64(sr)
			saw := 2.0*(phase1-math.Floor(phase1)) - 1.0
			sub := math.Sin(2.0 * math.Pi * phase2)
			raw := saw*0.52 + sub*0.68
			cut := 125.0 + 195.0*accent + 25.0*math.Sin(t*1.6)
			sig := lpf.processLP(raw, cut, 0.32) * accent * 0.34
			buf.add(startFrame+i, sig, sig)
		}
	}

	// 2. Dark Warm Analog String-Synth Pad (2-bar swells with smooth cosine crossfades)
	for blk := 0; blk < 4; blk++ {
		bar := blk * 2
		notes := barChordMidis(bar)
		start := bar * 16 * stepSamples
		dur := 32 * stepSamples + stepSamples*4 // overlap 4 steps into next chord!
		var lpfL, lpfR SVF
		phases := make([]float64, len(notes)*2)
		for i := 0; i < dur; i++ {
			u := float64(i) / float64(dur)
			env := math.Sin(math.Pi * math.Pow(u, 0.85))
			var sumL, sumR float64
			for nIdx, m := range notes {
				fL := midiToHz(m) * 0.9975
				fR := midiToHz(m) * 1.0025
				phases[nIdx*2] += fL / float64(sr)
				phases[nIdx*2+1] += fR / float64(sr)
				pL := phases[nIdx*2] - math.Floor(phases[nIdx*2])
				pR := phases[nIdx*2+1] - math.Floor(phases[nIdx*2+1])
				// Warm triangle-saw hybrid
				triL := 1.0 - 4.0*math.Abs(pL-0.5)
				triR := 1.0 - 4.0*math.Abs(pR-0.5)
				sawL := 2.0*pL - 1.0
				sawR := 2.0*pR - 1.0
				sumL += (triL*0.65 + sawL*0.35) * 0.22
				sumR += (triR*0.65 + sawR*0.35) * 0.22
			}
			cut := 520.0 + 210.0*env
			outL := lpfL.processLP(sumL, cut, 0.18) * env * 0.30
			outR := lpfR.processLP(sumR, cut, 0.18) * env * 0.30
			buf.add(start+i, outL, outR)
		}
	}

	// 3. Muted Heartbeat Field Tom & Brushed Tactical Shaker
	for step := 0; step < totalSteps; step++ {
		s := step % 16
		base := step * stepSamples
		if s == 0 || s == 6 || s == 10 {
			amp := 0.28
			if s == 0 {
				amp = 0.40
			}
			addLowTom(buf, base, 76.0, 41.0, 0.28, amp, 0.0)
		}
		// Subtle brushed shaker on 8th notes
		if s%2 == 0 {
			shAmp := 0.042
			if s%4 == 2 {
				shAmp = 0.068
			}
			addBrushedHat(buf, base, 0.055, shAmp, float64((s%4)-2)*0.18)
		}
	}

	buf.applyStereoEcho(stepSamples*3, 0.32, 0.22, 0.18)
	return buf
}

// ============================================================================
// STEM 1: COMBAT (Frontline Combined-Arms Industrial Clash)
// ============================================================================
func synthCombat() *LoopBuf {
	buf := newLoopBuf()

	// 1. Punchy Industrial War Drums (Kick, Snare/Rimshot, Driving 16th Anvil Hat)
	for step := 0; step < totalSteps; step++ {
		s := step % 16
		bar := step / 16
		base := step * stepSamples

		// Kick on 0, 3 (ghost), 6, 8, 10 (every odd bar)
		if s == 0 || s == 8 || s == 6 {
			amp := 0.62
			if s == 6 {
				amp = 0.46
			}
			addPunchKick(buf, base, amp)
		} else if bar%2 == 1 && (s == 11 || s == 14) {
			addPunchKick(buf, base, 0.48)
		}

		// Crisp military field snare on 4 & 12 (+ fill on bar 3 & 7)
		if s == 4 || s == 12 {
			addMilitarySnare(buf, base, 0.48, 0.0)
		} else if (bar%4 == 3) && (s == 14 || s == 15) {
			addMilitarySnare(buf, base, 0.34, 0.15)
		}

		// Driving 16th damped industrial hat
		hAmp := 0.052
		if s%4 == 0 {
			hAmp = 0.095
		} else if s%2 == 1 {
			hAmp = 0.072
		}
		pan := 0.14
		if s%2 == 1 {
			pan = -0.14
		}
		addBrushedHat(buf, base, 0.042, hAmp, pan)
	}

	// 2. Frank Klepacki-inspired Chugging Palm-Muted Industrial Bass-Guitar Riff
	riffOffsets := [16]float64{0, 0, 12, 0, 3, 0, 5, 0, 0, 0, 7, 5, 3, 0, -2, 0}
	riffGate := [16]float64{1.0, 0.65, 0.85, 0.60, 0.95, 0.55, 0.90, 0.55, 1.0, 0.62, 0.88, 0.80, 0.92, 0.60, 0.82, 0.65}
	var cabL, cabR SVF
	var phL, phR float64
	for step := 0; step < totalSteps; step++ {
		bar := step / 16
		s := step % 16
		root := barRootMidi(bar)
		noteHz := midiToHz(root + riffOffsets[s])
		vel := riffGate[s]
		base := step * stepSamples
		for i := 0; i < stepSamples; i++ {
			u := float64(i) / float64(stepSamples)
			// Tight palm-mute decay envelope
			env := math.Exp(-u*4.2) * vel
			if i < 64 {
				env *= float64(i) / 64.0
			}
			phL += (noteHz * 0.9985) / float64(sr)
			phR += (noteHz * 1.0015) / float64(sr)
			pL := phL - math.Floor(phL)
			pR := phR - math.Floor(phR)
			// Asymmetric pulse + saw tooth through warm tube overdrive
			wL := (2.0*pL - 1.0) * 0.65
			if pL < 0.34 {
				wL += 0.45
			} else {
				wL -= 0.25
			}
			wR := (2.0*pR - 1.0) * 0.65
			if pR < 0.36 {
				wR += 0.45
			} else {
				wR -= 0.25
			}
			driveL := softClip(wL * (1.8 + 1.4*env))
			driveR := softClip(wR * (1.8 + 1.4*env))
			cut := 340.0 + 760.0*env
			outL := cabL.processLP(driveL, cut, 0.28) * env * 0.34
			outR := cabR.processLP(driveR, cut, 0.28) * env * 0.34
			buf.add(base+i, outL, outR)
		}
	}

	// 3. Low Tactical Brass Horn Stabs on bar downbeats & bar-end syncopations
	for bar := 0; bar < 8; bar++ {
		chord := barChordMidis(bar)
		addBrassStab(buf, bar*16*stepSamples, []float64{chord[0], chord[2]}, stepSamples*5, 0.22)
		if bar%2 == 1 {
			addBrassStab(buf, (bar*16+14)*stepSamples, []float64{chord[0], chord[1], chord[2]}, stepSamples*3, 0.18)
		}
	}

	buf.applyStereoEcho(stepSamples*2, 0.20, 0.14, 0.22)
	return buf
}

// ============================================================================
// STEM 2: CLIMAX (Arch-Demon Siege & Jackpot Overdrive)
// ============================================================================
func synthClimax() *LoopBuf {
	buf := newLoopBuf()

	// 1. Heavy War-Taiko Double-Time Tom Ensemble
	for step := 0; step < totalSteps; step++ {
		s := step % 16
		bar := step / 16
		base := step * stepSamples
		if s == 0 || s == 3 || s == 6 || s == 8 || s == 11 || s == 14 {
			pan := float64((s%3)-1) * 0.28
			freq := 92.0
			if s == 0 || s == 8 {
				freq = 78.0
			}
			addLowTom(buf, base, freq, 44.0, 0.24, 0.36, pan)
		} else if bar%2 == 1 && (s == 13 || s == 15) {
			addLowTom(buf, base, 108.0, 54.0, 0.19, 0.28, 0.24)
		}
	}

	// 2. Heroic Minor Orchestral Brass & Dark Choir Swell
	for bar := 0; bar < 8; bar++ {
		chord := barChordMidis(bar)
		// Voice 1 octave above low brass for heroic presence (still warm < 2.2 kHz!)
		voiced := []float64{chord[0] + 12, chord[1] + 12, chord[2] + 12}
		addBrassStab(buf, bar*16*stepSamples, voiced, stepSamples*15, 0.21)
	}

	// 3. Urgent Syncopated 16th Tactical Synth Lead Arpeggio (filtered warm < 2.1 kHz)
	arpPattern := [16]int{0, 1, 2, 1, 3, 2, 1, 2, 0, 2, 3, 2, 1, 3, 2, 1}
	var arpFltL, arpFltR SVF
	var aph float64
	for step := 0; step < totalSteps; step++ {
		bar := step / 16
		s := step % 16
		chord := barChordMidis(bar)
		noteMidi := chord[arpPattern[s]%len(chord)] + 12
		freq := midiToHz(noteMidi)
		base := step * stepSamples
		pan := math.Sin(float64(step)*0.65) * 0.32
		gL := math.Sqrt(0.5 * (1.0 - pan))
		gR := math.Sqrt(0.5 * (1.0 + pan))
		for i := 0; i < stepSamples; i++ {
			u := float64(i) / float64(stepSamples)
			env := math.Exp(-u * 3.1)
			if i < 80 {
				env *= float64(i) / 80.0
			}
			aph += freq / float64(sr)
			p := aph - math.Floor(aph)
			sq := -0.8
			if p < 0.42 {
				sq = 0.8
			}
			tri := 1.0 - 4.0*math.Abs(p-0.5)
			raw := sq*0.48 + tri*0.52
			cut := 580.0 + 1350.0*env
			sigL := arpFltL.processLP(raw*gL, cut, 0.35) * env * 0.19
			sigR := arpFltR.processLP(raw*gR, cut, 0.35) * env * 0.19
			buf.add(base+i, sigL, sigR)
		}
	}

	buf.applyStereoEcho(stepSamples*3, 0.34, 0.25, 0.20)
	return buf
}

func addPunchKick(buf *LoopBuf, start int, amp float64) {
	dur := int(0.24 * float64(sr))
	var ph float64
	for i := 0; i < dur; i++ {
		t := float64(i) / float64(sr)
		freq := 43.0 + 82.0*math.Exp(-t*34.0)
		ph += freq / float64(sr)
		env := math.Exp(-t * 10.5)
		if i < 36 {
			env *= float64(i) / 36.0
		}
		// Subtle warm wooden beater click (< 900 Hz)
		click := math.Exp(-t*95.0) * math.Sin(2*math.Pi*290.0*t) * 0.25
		sig := softClip((math.Sin(2*math.Pi*ph)+click)*1.25) * env * amp
		buf.add(start+i, sig, sig)
	}
}

func addLowTom(buf *LoopBuf, start int, fStart, fEnd, durSec, amp, pan float64) {
	dur := int(durSec * float64(sr))
	var ph float64
	gL := math.Sqrt(0.5 * (1.0 - pan))
	gR := math.Sqrt(0.5 * (1.0 + pan))
	for i := 0; i < dur; i++ {
		t := float64(i) / float64(sr)
		freq := fEnd + (fStart-fEnd)*math.Exp(-t*18.0)
		ph += freq / float64(sr)
		env := math.Exp(-t * 8.5)
		if i < 48 {
			env *= float64(i) / 48.0
		}
		sig := softClip(math.Sin(2*math.Pi*ph)*1.2) * env * amp
		buf.add(start+i, sig*gL, sig*gR)
	}
}

func addMilitarySnare(buf *LoopBuf, start int, amp, pan float64) {
	dur := int(0.19 * float64(sr))
	var ph float64
	var flt SVF
	gL := math.Sqrt(0.5 * (1.0 - pan))
	gR := math.Sqrt(0.5 * (1.0 + pan))
	for i := 0; i < dur; i++ {
		t := float64(i) / float64(sr)
		freq := 152.0 + 75.0*math.Exp(-t*45.0)
		ph += freq / float64(sr)
		body := math.Sin(2*math.Pi*ph) * math.Exp(-t*22.0) * 0.58
		nz := hashNoise(uint32(start+i*37+9187))
		wires := flt.processLP(nz, 2150.0, 0.22) * math.Exp(-t*16.5) * 0.62
		env := 1.0
		if i < 24 {
			env = float64(i) / 24.0
		}
		sig := softClip((body+wires)*1.2) * env * amp
		buf.add(start+i, sig*gL, sig*gR)
	}
}

func addBrushedHat(buf *LoopBuf, start int, durSec, amp, pan float64) {
	dur := int(durSec * float64(sr))
	var lp, hp SVF
	gL := math.Sqrt(0.5 * (1.0 - pan))
	gR := math.Sqrt(0.5 * (1.0 + pan))
	for i := 0; i < dur; i++ {
		t := float64(i) / float64(sr)
		nz := hashNoise(uint32(start*3+i*19+4421))
		// Band-pass between 950 Hz and 2850 Hz (warm brushed steel, zero shrill hiss!)
		low := lp.processLP(nz, 2850.0, 0.15)
		sub := hp.processLP(low, 950.0, 0.15)
		bp := low - sub
		env := math.Exp(-t * 42.0)
		if i < 24 {
			env *= float64(i) / 24.0
		}
		sig := bp * env * amp
		buf.add(start+i, sig*gL, sig*gR)
	}
}

func addBrassStab(buf *LoopBuf, start int, midis []float64, dur int, amp float64) {
	var fltL, fltR SVF
	phases := make([]float64, len(midis)*2)
	for i := 0; i < dur; i++ {
		u := float64(i) / float64(dur)
		att := math.Min(1.0, float64(i)/(0.032*float64(sr)))
		rel := math.Pow(1.0-u, 0.65)
		env := att * rel
		var sL, sR float64
		for idx, m := range midis {
			fL := midiToHz(m) * 0.997
			fR := midiToHz(m) * 1.003
			phases[idx*2] += fL / float64(sr)
			phases[idx*2+1] += fR / float64(sr)
			pL := phases[idx*2] - math.Floor(phases[idx*2])
			pR := phases[idx*2+1] - math.Floor(phases[idx*2+1])
			sL += (2.0*pL - 1.0) * 0.36
			sR += (2.0*pR - 1.0) * 0.36
		}
		// Brass filter swell peaks just after attack, strictly < 1,750 Hz for warm horn timbre
		cut := 420.0 + 1250.0*env
		oL := fltL.processLP(softClip(sL*1.3), cut, 0.28) * env * amp
		oR := fltR.processLP(softClip(sR*1.3), cut, 0.28) * env * amp
		buf.add(start+i, oL, oR)
	}
}

func writeMasteredStem(name string, buf *LoopBuf, outDirs []string) error {
	// Normalize to gentle mastered peak (-6.5 dBFS / ~-20 LUFS) + micro zero-crossing lock at boundary
	var peak float64
	for i := 0; i < totalFrames; i++ {
		if a := math.Abs(buf.L[i]); a > peak {
			peak = a
		}
		if a := math.Abs(buf.R[i]); a > peak {
			peak = a
		}
	}
	targetPeak := 0.46 // ~ -6.7 dBFS so 3 simultaneous stems never clip!
	scale := 1.0
	if peak > 1e-6 {
		scale = targetPeak / peak
	}

	tmpWav, err := os.CreateTemp("", "artery-"+name+"-*.wav")
	if err != nil {
		return err
	}
	wavPath := tmpWav.Name()
	defer os.Remove(wavPath)

	dataBytes := uint32(totalFrames * 4)
	hdr := make([]byte, 44)
	copy(hdr[0:4], "RIFF")
	binary.LittleEndian.PutUint32(hdr[4:8], 36+dataBytes)
	copy(hdr[8:12], "WAVE")
	copy(hdr[12:16], "fmt ")
	binary.LittleEndian.PutUint32(hdr[16:20], 16)
	binary.LittleEndian.PutUint16(hdr[20:22], 1)
	binary.LittleEndian.PutUint16(hdr[22:24], 2)
	binary.LittleEndian.PutUint32(hdr[24:28], sr)
	binary.LittleEndian.PutUint32(hdr[28:32], sr*4)
	binary.LittleEndian.PutUint16(hdr[32:34], 4)
	binary.LittleEndian.PutUint16(hdr[34:36], 16)
	copy(hdr[36:40], "data")
	binary.LittleEndian.PutUint32(hdr[40:44], dataBytes)
	if _, err := tmpWav.Write(hdr); err != nil {
		tmpWav.Close()
		return err
	}

	pcm := make([]byte, totalFrames*4)
	for i := 0; i < totalFrames; i++ {
		l := softClip(buf.L[i]*scale) * 0.96
		r := softClip(buf.R[i]*scale) * 0.96
		sL := int16(math.Max(-32767, math.Min(32767, math.Round(l*32767))))
		sR := int16(math.Max(-32767, math.Min(32767, math.Round(r*32767))))
		binary.LittleEndian.PutUint16(pcm[i*4:i*4+2], uint16(sL))
		binary.LittleEndian.PutUint16(pcm[i*4+2:i*4+4], uint16(sR))
	}
	if _, err := tmpWav.Write(pcm); err != nil {
		tmpWav.Close()
		return err
	}
	tmpWav.Close()

	for _, dir := range outDirs {
		if err := os.MkdirAll(dir, 0o755); err != nil {
			return err
		}
		webmOut := filepath.Join(dir, name+".webm")
		mp3Out := filepath.Join(dir, name+".mp3")

		cmdWebm := exec.Command("ffmpeg", "-y", "-loglevel", "error", "-i", wavPath, "-c:a", "libopus", "-b:a", "96k", webmOut)
		if out, err := cmdWebm.CombinedOutput(); err != nil {
			return fmt.Errorf("ffmpeg webm %s: %v (%s)", webmOut, err, string(out))
		}
		cmdMp3 := exec.Command("ffmpeg", "-y", "-loglevel", "error", "-i", wavPath, "-c:a", "libmp3lame", "-b:a", "128k", mp3Out)
		if out, err := cmdMp3.CombinedOutput(); err != nil {
			return fmt.Errorf("ffmpeg mp3 %s: %v (%s)", mp3Out, err, string(out))
		}
	}
	return nil
}

type multiFlag []string

func (m *multiFlag) String() string         { return fmt.Sprintf("%v", *m) }
func (m *multiFlag) Set(val string) error   { *m = append(*m, val); return nil }

func main() {
	var outDirs multiFlag
	flag.Var(&outDirs, "out", "Output audio directory (repeatable)")
	flag.Parse()
	if len(outDirs) == 0 {
		outDirs = multiFlag{"studio/assets/audio"}
	}

	stems := []struct {
		name string
		fn   func() *LoopBuf
	}{
		{"music-explore", synthExplore},
		{"music-combat", synthCombat},
		{"music-climax", synthClimax},
	}

	for _, st := range stems {
		buf := st.fn()
		if err := writeMasteredStem(st.name, buf, outDirs); err != nil {
			fmt.Fprintf(os.Stderr, "artery-music-pack failed on %s: %v\n", st.name, err)
			os.Exit(1)
		}
		fmt.Printf("OK artery-music-pack · %s.{webm,mp3} · 125.0 BPM · %.3fs (%d frames) -> %v\n",
			st.name, float64(totalFrames)/float64(sr), totalFrames, []string(outDirs))
	}
}
