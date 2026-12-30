// Artery Diegetic Console Dialogue, Multi-Actor Voiceover & Real-Time Voice DSP Pipeline (`artery-dialogue.js`)
// Reusable zero-web-UI video game dialogue & voice-FX director for Artery Bloodlang 3D browser games:
//   1. Multi-Actor Voiceover Atlas Playback (`dialogue-vo.webm` / `dialogue-vo.mp3` packed by `artery-dialogue-pack`):
//      - Decoded once into an in-memory WebAudio `AudioBuffer` for 0.0 ms seek latency & sample-exact sprite slicing
//      - Automatic fallback to Bloodlang WASM 22,050 Hz Codec Voice-Blip synthesis for unvoiced prototyping nodes
//   2. Real-Time Game-Design Voice DSP Graph (`ArteryVoiceFxChain`):
//      - `field_radio`:   HQ VHF Command Transceiver (310–3450 Hz bandpass, 2.15 kHz presence bite, soft-clip drive,
//                         gated VHF carrier static floor, PTT mic-click + 1.4 kHz squelch tail)
//      - `tank_intercom`: M41 Armored CVC Throat-Mic (440–2850 Hz narrowband, 1.38 kHz formant peak, transistor clip,
//                         procedural 24 ms steel-turret hull early-reflection convolver + dual-tone CVC Roger chirp)
//      - `abyssal_demon`: Hell-Gate Sub-Harmonic Warlord (105 Hz +6.5 dB sub-shelf, magma harmonic saturator,
//                         parallel 58 Hz sub-harmonic growl ring-modulator + 0.78 s Dark Obsidian Cavern stereo IR)
//      - `occult_echo`:   Abyssal Coven Whisper-Chorus (stereo quadrature LFO pitch-chorus 17 ms / 24 ms,
//                         165 ms dark feedback delay, 3.6 kHz air shelf + 0.78 s Obsidian Cathedral stereo IR)
//      - `clean_studio`:  Unfiltered dry actor master (for live A/B comparison inside Artery Studio)
//   3. Dual-Portrait PS2 / C&C / MGS Tactical Codec Plate (`playScene`) & Non-Blocking Combat Barks (`triggerBark`):
//      - Real-time `AnalyserNode` FFT spectrum driving the 6-bar CRT VU meters & Studio oscilloscope
//      - Automatic combat gunfire & ambience sidechain ducking (`onVoiceDuck`) so actor dialogue always cuts through

import { Howler } from './howler.js?v=f8dfe744a2';

const CODEC_STYLE_ID = 'artery-dialogue-console-css';

export const ARTERY_VOICE_DSP_PROFILES = [
  { id: 'auto',          label: 'Auto Character FX', badge: 'AUTO DSP',      desc: 'Routes each character through their signature diegetic radio or demonic DSP bus' },
  { id: 'field_radio',   label: 'VHF Field Radio',   badge: 'VHF 97.4',      desc: '310–3450 Hz military transceiver bandpass + soft tube drive + gated VHF carrier static + PTT squelch' },
  { id: 'tank_intercom', label: 'CVC Tank Intercom', badge: 'CVC THROAT',    desc: '440–2850 Hz throat-mic formant peak + 24 ms steel-turret hull reflections + CVC Roger beep' },
  { id: 'abyssal_demon', label: 'Abyssal Sub-Growl', badge: 'RIFT SUB-BASS', desc: '105 Hz chest boost + magma saturator + 58 Hz sub-harmonic ring growl + 0.78 s Obsidian Cavern IR' },
  { id: 'occult_echo',   label: 'Occult Coven Echo', badge: 'COVEN CHORUS',  desc: 'Stereo quadrature pitch-chorus LFO + 165 ms dark tape delay + 0.78 s Cathedral Convolver' },
  { id: 'clean_studio',  label: 'Dry Studio Master', badge: 'DRY MASTER',    desc: 'Unprocessed 44.1 kHz studio actor recording for A/B game-audio inspection' },
];
export const VOICE_FX_PROFILES = ARTERY_VOICE_DSP_PROFILES;

const DSP_BADGE_MAP = {
  field_radio:   'VHF RADIO',
  tank_intercom: 'CVC INTERCOM',
  abyssal_demon: 'RIFT SUB-FX',
  occult_echo:   'COVEN ECHO',
  clean_studio:  'DRY STUDIO',
};

const CODEC_CSS = `
.artery-codec-layer {
  position: absolute;
  inset: 0;
  z-index: 44;
  pointer-events: none;
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  align-items: center;
  padding: 12px 16px max(16px, env(safe-area-inset-bottom));
  background: linear-gradient(180deg, rgba(4, 6, 9, 0.0) 0%, rgba(4, 6, 9, 0.16) 56%, rgba(4, 6, 9, 0.72) 100%);
  opacity: 0;
  transform: translate3d(0, 14px, 0);
  transition: opacity 180ms cubic-bezier(0.23, 1, 0.32, 1), transform 180ms cubic-bezier(0.23, 1, 0.32, 1);
}
.artery-codec-layer.is-open {
  opacity: 1;
  transform: translate3d(0, 0, 0);
  pointer-events: auto;
}
.artery-codec-layer[hidden] {
  display: none !important;
}

.artery-codec-rig {
  width: min(940px, 100%);
  filter: drop-shadow(0 18px 34px rgba(0, 0, 0, 0.85));
}

.artery-codec-plate {
  position: relative;
  background:
    linear-gradient(180deg, var(--chassis-top, rgba(22, 29, 25, 0.96)) 0%, var(--chassis-bot, rgba(8, 12, 11, 0.98)) 100%);
  border: 2px solid var(--brass-rim, rgba(250, 204, 21, 0.74));
  clip-path: polygon(20px 0, calc(100% - 20px) 0, 100% 20px, 100% calc(100% - 14px), calc(100% - 14px) 100%, 14px 100%, 0 calc(100% - 14px), 0 20px);
  box-shadow:
    inset 0 1px 0 rgba(254, 240, 138, 0.32),
    inset 0 0 28px rgba(0, 0, 0, 0.78);
  padding: 10px 14px 12px;
  color: var(--ink, #f8fafc);
  font-family: var(--font-display, "Chakra Petch", system-ui, sans-serif);
}
.artery-codec-plate[data-faction="demon"] {
  border-color: rgba(248, 113, 113, 0.82);
}
.artery-codec-plate[data-faction="occult"] {
  border-color: rgba(232, 121, 249, 0.82);
}

.artery-codec-topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding-bottom: 8px;
  margin-bottom: 10px;
  border-bottom: 1px solid rgba(250, 204, 21, 0.22);
}

.artery-codec-chan {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.artery-codec-led {
  width: 8px;
  height: 8px;
  background: #4ade80;
  box-shadow: 0 0 8px #4ade80;
  flex-shrink: 0;
}
.artery-codec-plate[data-faction="demon"] .artery-codec-led {
  background: #f87171;
  box-shadow: 0 0 8px #ef4444;
}
.artery-codec-plate[data-faction="occult"] .artery-codec-led {
  background: #e879f9;
  box-shadow: 0 0 8px #d946ef;
}

.artery-codec-scenetag {
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.10em;
  text-transform: uppercase;
  color: #fde047;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.artery-codec-loc {
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.08em;
  color: #94a3b8;
  text-transform: uppercase;
}
.artery-codec-dsp-pill {
  box-sizing: border-box;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 8.6rem;
  padding: 2px 7px;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.09em;
  text-transform: uppercase;
  color: #86efac;
  background: rgba(12, 24, 18, 0.88);
  border: 1px solid rgba(74, 222, 128, 0.44);
  white-space: nowrap;
  flex-shrink: 0;
}
.artery-codec-plate[data-faction="demon"] .artery-codec-dsp-pill {
  color: #fca5a5;
  background: rgba(28, 11, 13, 0.88);
  border-color: rgba(248, 113, 113, 0.48);
}
.artery-codec-plate[data-faction="occult"] .artery-codec-dsp-pill {
  color: #f5d0fe;
  background: rgba(24, 10, 30, 0.88);
  border-color: rgba(232, 121, 249, 0.48);
}

.artery-codec-top-actions {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-shrink: 0;
}

.artery-codec-skip,
.artery-codec-replay {
  appearance: none;
  border: 1px solid rgba(250, 204, 21, 0.45);
  background: rgba(12, 17, 22, 0.92);
  color: #fef08a;
  font-family: inherit;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.09em;
  text-transform: uppercase;
  padding: 5px 11px;
  cursor: pointer;
  border-radius: 2px;
  clip-path: polygon(6px 0, calc(100% - 6px) 0, 100% 6px, 100% calc(100% - 6px), calc(100% - 6px) 100%, 6px 100%, 0 calc(100% - 6px), 0 6px);
  flex-shrink: 0;
  white-space: nowrap;
}
.artery-codec-skip:hover,
.artery-codec-replay:hover {
  background: rgba(250, 204, 21, 0.18);
  border-color: #fde047;
}
.artery-codec-skip:focus-visible,
.artery-codec-replay:focus-visible,
.artery-choice-blade:focus-visible,
.artery-codec-nextbtn:focus-visible {
  outline: none;
  box-shadow: inset 0 0 0 2px #fef9c3, inset 0 0 0 4px #090b0e !important;
}

.artery-codec-stage {
  display: grid;
  grid-template-columns: 122px minmax(0, 1fr) 122px;
  gap: 16px;
  min-height: 176px;
  align-items: stretch;
}

.artery-portrait-bay {
  position: relative;
  display: flex;
  flex-direction: column;
  min-height: 176px;
  box-sizing: border-box;
  background: #04080a;
  border: 2px solid rgba(148, 163, 184, 0.35);
  clip-path: polygon(10px 0, calc(100% - 10px) 0, 100% 10px, 100% calc(100% - 10px), calc(100% - 10px) 100%, 10px 100%, 0 calc(100% - 10px), 0 10px);
  overflow: hidden;
  opacity: 0.78;
  filter: saturate(0.72) brightness(0.92);
  transform: scale(0.97);
  transition: opacity 160ms ease, filter 160ms ease, transform 160ms ease, border-color 160ms ease;
}
.artery-portrait-bay.is-empty {
  visibility: hidden;
}
.artery-portrait-bay.is-active {
  opacity: 1;
  filter: saturate(1.06) brightness(1.04);
  transform: scale(1);
  border-color: #facc15;
  box-shadow: 0 0 16px rgba(250, 204, 21, 0.25);
}
.artery-portrait-bay.is-active[data-faction="army"] {
  border-color: #4ade80;
  box-shadow: 0 0 16px rgba(74, 222, 128, 0.28);
}
.artery-portrait-bay.is-active[data-faction="demon"] {
  border-color: #f87171;
  box-shadow: 0 0 16px rgba(239, 68, 68, 0.32);
}
.artery-portrait-bay.is-active[data-faction="occult"] {
  border-color: #e879f9;
  box-shadow: 0 0 16px rgba(217, 70, 239, 0.32);
}

.artery-portrait-art {
  width: 100%;
  flex: 1;
  min-height: 0;
  background-repeat: no-repeat;
  background-size: 400% 100%;
  position: relative;
}
.artery-portrait-art::after {
  content: "";
  position: absolute;
  inset: 0;
  background: repeating-linear-gradient(
    180deg,
    rgba(0, 0, 0, 0.0) 0px,
    rgba(0, 0, 0, 0.0) 2px,
    rgba(0, 12, 8, 0.24) 3px,
    rgba(0, 12, 8, 0.24) 4px
  );
  pointer-events: none;
}

.artery-portrait-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
  padding: 4px 7px;
  background: rgba(3, 6, 9, 0.94);
  border-top: 1px solid rgba(255, 255, 255, 0.12);
}
.artery-portrait-freq {
  font-size: 9.5px;
  font-weight: 700;
  letter-spacing: 0.08em;
  color: #cbd5e1;
  font-variant-numeric: tabular-nums;
}
.artery-vu-bars {
  display: flex;
  align-items: flex-end;
  gap: 2px;
  height: 10px;
}
.artery-vu-bars span {
  width: 2.5px;
  height: 3px;
  background: #4ade80;
  transition: height 45ms linear;
}
.artery-portrait-bay[data-faction="demon"] .artery-vu-bars span { background: #f87171; }
.artery-portrait-bay[data-faction="occult"] .artery-vu-bars span { background: #e879f9; }

.artery-codec-dialog {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  min-height: 176px;
  box-sizing: border-box;
  background: rgba(3, 6, 10, 0.90);
  border: 1px solid rgba(203, 213, 225, 0.24);
  clip-path: polygon(10px 0, calc(100% - 10px) 0, 100% 10px, 100% calc(100% - 10px), calc(100% - 10px) 100%, 10px 100%, 0 calc(100% - 10px), 0 10px);
  padding: 14px 18px;
  gap: 10px;
  cursor: pointer;
}

.artery-speaker-head {
  flex-shrink: 0;
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
}
.artery-speaker-name {
  font-size: clamp(1.02rem, 1.5vw, 1.22rem);
  font-weight: 800;
  letter-spacing: 0.07em;
  text-transform: uppercase;
  color: #fde047;
}
.artery-codec-plate[data-faction="army"] .artery-speaker-name { color: #86efac; }
.artery-codec-plate[data-faction="demon"] .artery-speaker-name { color: #fca5a5; }
.artery-codec-plate[data-faction="occult"] .artery-speaker-name { color: #f5d0fe; }

.artery-speaker-role {
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: #cbd5e1;
}

.artery-dialogue-line {
  flex: 1;
  min-height: 2.85em;
  font-family: var(--font-sans, "Inter", system-ui, sans-serif);
  font-size: clamp(1.08rem, 1.75vw, 1.32rem);
  font-weight: 650;
  line-height: 1.44;
  color: #f8fafc;
  letter-spacing: 0.01em;
}
.artery-line-ghost {
  visibility: hidden;
}

.artery-codec-footer {
  flex-shrink: 0;
  min-height: 56px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-top: auto;
}

.artery-effect-toast {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 9px;
  background: rgba(250, 204, 21, 0.16);
  border: 1px solid rgba(250, 204, 21, 0.55);
  color: #fef08a;
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.artery-effect-toast[hidden],
.artery-codec-nextbtn[hidden] {
  display: none !important;
}

.artery-codec-nextbtn {
  box-sizing: border-box;
  min-width: 11.2rem;
  min-height: 48px;
  text-align: center;
  margin-left: auto;
  appearance: none;
  border: 1.5px solid rgba(250, 204, 21, 0.78);
  background: linear-gradient(180deg, rgba(250, 204, 21, 0.28) 0%, rgba(161, 98, 7, 0.34) 100%);
  color: #fef08a;
  font-family: var(--font-display, "Chakra Petch", system-ui, sans-serif);
  font-size: 14px;
  font-weight: 800;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  padding: 8px 18px;
  cursor: pointer;
  border-radius: 2px;
  clip-path: polygon(8px 0, calc(100% - 8px) 0, 100% 8px, 100% calc(100% - 8px), calc(100% - 8px) 100%, 8px 100%, 0 calc(100% - 8px), 0 8px);
}
.artery-codec-nextbtn:hover {
  background: rgba(250, 204, 21, 0.40);
}

.artery-choices-stack {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  flex: 1;
  width: 100%;
  min-width: 0;
  gap: 12px;
  margin: 0;
}
.artery-choices-stack[hidden] {
  display: none !important;
}

.artery-choice-blade {
  appearance: none;
  min-width: 0;
  min-height: 58px;
  box-sizing: border-box;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  text-align: left;
  padding: 10px 16px 10px 12px;
  border: 2px solid rgba(250, 204, 21, 0.80);
  background: linear-gradient(180deg, #2d2614 0%, #16130b 100%);
  color: #fef9c3;
  font-family: var(--font-display, "Chakra Petch", system-ui, sans-serif);
  cursor: pointer;
  border-radius: 2px;
  clip-path: polygon(10px 0, calc(100% - 12px) 0, 100% 50%, calc(100% - 12px) 100%, 0 100%, 0 10px);
  transition: transform 120ms ease, background 120ms ease, border-color 120ms ease;
}
.artery-choice-blade:hover {
  transform: translate3d(2px, -1px, 0);
  background: linear-gradient(180deg, #433718 0%, #221c0e 100%);
  border-color: #fef08a;
}
.artery-choice-key {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  background: #facc15;
  color: #090b0e;
  font-size: 14px;
  font-weight: 900;
  flex-shrink: 0;
  clip-path: polygon(5px 0, calc(100% - 5px) 0, 100% 5px, 100% calc(100% - 5px), calc(100% - 5px) 100%, 5px 100%, 0 calc(100% - 5px), 0 5px);
}
.artery-choice-text {
  flex: 1;
  min-width: 0;
  font-size: clamp(0.98rem, 1.38vw, 1.12rem);
  font-weight: 800;
  line-height: 1.18;
  color: #ffffff;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.artery-choice-tag {
  padding: 5px 10px;
  background: rgba(34, 197, 94, 0.24);
  border: 1px solid rgba(74, 222, 128, 0.72);
  color: #bbf7d0;
  font-size: 12px;
  font-weight: 800;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  white-space: nowrap;
  flex-shrink: 0;
}

/* Non-Blocking Live Combat Picture-in-Picture Tactical Radio Bark Pod */
.artery-bark-pod {
  position: absolute;
  left: 14px;
  top: 76px;
  z-index: 36;
  width: min(398px, calc(100vw - 28px));
  display: grid;
  grid-template-columns: 58px minmax(0, 1fr);
  gap: 10px;
  align-items: center;
  padding: 7px 12px 7px 7px;
  background: linear-gradient(180deg, rgba(16, 23, 21, 0.94) 0%, rgba(7, 10, 12, 0.96) 100%);
  border: 1.5px solid rgba(74, 222, 128, 0.72);
  clip-path: polygon(10px 0, calc(100% - 12px) 0, 100% 12px, 100% 100%, 0 100%, 0 10px);
  box-shadow: 0 10px 24px rgba(0, 0, 0, 0.78);
  pointer-events: none;
  opacity: 0;
  transform: translate3d(-14px, 0, 0);
  transition: opacity 160ms ease, transform 160ms cubic-bezier(0.23, 1, 0.32, 1);
}
.artery-bark-pod.is-live {
  opacity: 1;
  transform: translate3d(0, 0, 0);
}
.artery-bark-pod[hidden] {
  display: none !important;
}
.artery-bark-pod[data-faction="demon"] {
  border-color: rgba(248, 113, 113, 0.82);
}
.artery-bark-pod[data-faction="occult"] {
  border-color: rgba(232, 121, 249, 0.84);
}
.artery-bark-face {
  width: 58px;
  height: 58px;
  background-repeat: no-repeat;
  background-size: 400% 100%;
  border: 1px solid rgba(255, 255, 255, 0.22);
  clip-path: polygon(6px 0, calc(100% - 6px) 0, 100% 6px, 100% calc(100% - 6px), calc(100% - 6px) 100%, 6px 100%, 0 calc(100% - 6px), 0 6px);
}
.artery-bark-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 6px;
  margin-bottom: 2px;
}
.artery-bark-who {
  font-family: var(--font-display, "Chakra Petch", system-ui, sans-serif);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: #86efac;
}
.artery-bark-pod[data-faction="demon"] .artery-bark-who { color: #fca5a5; }
.artery-bark-pod[data-faction="occult"] .artery-bark-who { color: #f5d0fe; }
.artery-bark-freq {
  font-family: var(--font-display, "Chakra Petch", system-ui, sans-serif);
  font-size: 9.5px;
  font-weight: 700;
  letter-spacing: 0.08em;
  color: #94a3b8;
}
.artery-bark-txt {
  font-family: var(--font-sans, "Inter", system-ui, sans-serif);
  font-size: 12.5px;
  font-weight: 600;
  line-height: 1.32;
  color: #f8fafc;
}

@media (max-width: 680px) {
  .artery-codec-layer {
    padding: 8px 8px max(10px, env(safe-area-inset-bottom));
  }
  .artery-codec-stage {
    grid-template-columns: 74px minmax(0, 1fr);
    gap: 10px;
    min-height: 164px;
  }
  .artery-portrait-bay,
  .artery-codec-dialog {
    min-height: 164px;
  }
  .artery-codec-dialog {
    padding: 11px 13px;
  }
  .artery-portrait-bay.bay-right {
    display: none;
  }
  .artery-codec-loc,
  .artery-codec-dsp-pill,
  .artery-codec-replay {
    display: none;
  }
  .artery-dialogue-line {
    font-size: 1.04rem;
    line-height: 1.42;
  }
  .artery-choices-stack {
    grid-template-columns: 1fr;
    gap: 9px;
  }
  .artery-choice-blade {
    min-height: 54px;
    padding: 8px 12px 8px 10px;
    gap: 8px;
  }
  .artery-choice-tag {
    padding: 4px 8px;
    font-size: 11px;
  }
  .artery-codec-nextbtn {
    width: 100%;
    min-height: 48px;
  }
  .artery-bark-pod {
    top: 66px;
    left: 8px;
    width: calc(100vw - 16px);
  }
}

@media (max-width: 480px) {
  .artery-codec-stage {
    grid-template-columns: minmax(0, 1fr);
  }
  .artery-portrait-bay.bay-left {
    display: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .artery-codec-layer,
  .artery-portrait-bay,
  .artery-choice-blade,
  .artery-bark-pod {
    transition: none !important;
  }
}
`;

export function injectArteryDialogueStyles() {
  if (typeof document === 'undefined' || document.getElementById(CODEC_STYLE_ID)) return;
  const st = document.createElement('style');
  st.id = CODEC_STYLE_ID;
  st.textContent = CODEC_CSS;
  document.head.appendChild(st);
}

function makeSoftClipCurve(drive = 2.4, asymmetry = 0.0) {
  const n = 512;
  const curve = new Float32Array(n);
  const norm = Math.tanh(drive) || 1;
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / (n - 1) - 1;
    const shifted = x + asymmetry * x * x;
    curve[i] = Math.tanh(shifted * drive) / norm;
  }
  return curve;
}

/**
 * Real-Time Game-Design Voiceover & Diegetic Radio/Demonic DSP Graph (`ArteryVoiceFxChain`).
 * Decodes the packed `dialogue-vo.{webm,mp3}` atlas once into WebAudio and routes each line
 * through an authentic character-matched (or Studio-overridden) real-time DSP signal chain.
 */
export class ArteryVoiceFxChain {
  constructor({ pack = null, codecPcmBuffers = null, isMuted = () => false, onVoiceDuck = null } = {}) {
    this.pack = pack;
    this.rawPcm = codecPcmBuffers;
    this.isMuted = isMuted;
    this.onVoiceDuck = onVoiceDuck;

    this.fxOverride = 'auto'; // 'auto' | 'field_radio' | 'tank_intercom' | 'abyssal_demon' | 'occult_echo' | 'clean_studio'
    this.fxIntensity = 1.0;   // 0.0 .. 1.6 (Radio grit / saturation / chorus depth)
    this.reverbSend = 1.0;    // 0.0 .. 1.6 (Turret hull / Obsidian cavern space mix)
    this.voiceGain = 1.0;     // 0.2 .. 1.4

    this.ctx = null;
    this.voBuffer = null;
    this.voLoadingPromise = null;
    this.voLoadFailed = false;
    this.blipBuffers = [];
    this.lastBlipMs = 0;

    this.turretHullIr = null;
    this.obsidianCavernIr = null;
    this.noiseBuffer = null;
    this.radioCurve = makeSoftClipCurve(2.6, 0.08);
    this.intercomCurve = makeSoftClipCurve(3.4, 0.16);
    this.demonCurve = makeSoftClipCurve(2.9, -0.10);

    this.analyser = null;
    this.fftBins = new Uint8Array(32);
    this.waveBuf = new Float32Array(256);
    this.vuBands = new Float32Array(6);

    this._activePlayback = null;
    this._lastResolvedProfile = 'field_radio';

    if (this.pack?.voAtlasWebm || this.pack?.voAtlasMp3) {
      this.preloadAtlas();
    }
  }

  _ensureCtx() {
    if (this.isMuted()) return null;
    if (!this.ctx) {
      const shared = (typeof Howler !== 'undefined' && Howler.ctx) ? Howler.ctx : null;
      const AC = shared ? null : (window.AudioContext || window.webkitAudioContext);
      this.ctx = shared || (AC ? new AC() : null);
      if (!this.ctx) return null;

      this._buildProceduralImpulseResponses();

      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 512;
      this.analyser.smoothingTimeConstant = 0.68;
      const dest = (typeof Howler !== 'undefined' && Howler.masterGain && Howler.ctx === this.ctx)
        ? Howler.masterGain
        : this.ctx.destination;
      this.analyser.connect(dest);

      if (Array.isArray(this.rawPcm)) {
        for (const pcm of this.rawPcm) {
          if (!pcm || !pcm.length) continue;
          const b = this.ctx.createBuffer(1, pcm.length, 22050);
          b.getChannelData(0).set(pcm);
          this.blipBuffers.push(b);
        }
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  _buildProceduralImpulseResponses() {
    const ctx = this.ctx;
    if (!ctx || this.turretHullIr) return;
    const sr = ctx.sampleRate || 44100;

    // 1. 28 ms M41 Steel Tank Turret Interior Early Reflections (tight metallic comb resonances)
    const hullLen = Math.floor(sr * 0.028);
    const hullBuf = ctx.createBuffer(2, hullLen, sr);
    const tapsMs = [2.4, 5.1, 8.7, 12.9, 17.6, 23.2];
    let seed = 0x51a7c3;
    const nextRand = () => {
      seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
      return ((seed >>> 0) / 4294967295) * 2 - 1;
    };
    for (let ch = 0; ch < 2; ch++) {
      const d = hullBuf.getChannelData(ch);
      for (let i = 0; i < hullLen; i++) {
        const t = i / sr;
        d[i] = nextRand() * Math.exp(-t * 145) * 0.22;
      }
      tapsMs.forEach((ms, idx) => {
        const sIdx = Math.min(hullLen - 1, Math.floor(((ms + ch * 0.7) / 1000) * sr));
        d[sIdx] += (idx % 2 === 0 ? 0.52 : -0.44) * Math.pow(0.76, idx);
      });
    }
    this.turretHullIr = hullBuf;

    // 2. 0.78 s Dark Obsidian Cavern / Abyssal Cathedral Stereo Reverb IR (damped HF, deep volcanic tail)
    const cavLen = Math.floor(sr * 0.78);
    const cavBuf = ctx.createBuffer(2, cavLen, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = cavBuf.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < cavLen; i++) {
        const t = i / sr;
        const env = Math.exp(-t * 4.6) * (1 - Math.exp(-t * 48));
        const white = nextRand();
        lp = lp * 0.74 + white * 0.26; // dark volcanic stone damping
        d[i] = lp * env * 0.58;
      }
    }
    this.obsidianCavernIr = cavBuf;

    // 3. 1.8 s Looped VHF Carrier Static Noise Buffer
    const nLen = Math.floor(sr * 1.8);
    const nBuf = ctx.createBuffer(1, nLen, sr);
    const nd = nBuf.getChannelData(0);
    for (let i = 0; i < nLen; i++) nd[i] = nextRand();
    this.noiseBuffer = nBuf;
  }

  async preloadAtlas() {
    if (this.voBuffer || this.voLoadFailed) return this.voBuffer;
    if (this.voLoadingPromise) return this.voLoadingPromise;
    const urls = [this.pack?.voAtlasWebm, this.pack?.voAtlasMp3].filter(Boolean);
    if (!urls.length) return null;

    this.voLoadingPromise = (async () => {
      for (const url of urls) {
        try {
          const res = await fetch(url);
          if (!res.ok) continue;
          const arr = await res.arrayBuffer();
          const AC = window.AudioContext || window.webkitAudioContext;
          const decodeCtx = this._ensureCtx() || (AC ? new AC() : null);
          if (!decodeCtx) return null;
          if (!this.ctx) {
            this.ctx = decodeCtx;
            this._buildProceduralImpulseResponses();
          }
          const decoded = await decodeCtx.decodeAudioData(arr.slice(0));
          this.voBuffer = decoded;
          return decoded;
        } catch (_) {
          // Try MP3 fallback URL next
        }
      }
      this.voLoadFailed = true;
      return null;
    })();
    return this.voLoadingPromise;
  }

  resolveProfile(speaker) {
    if (this.fxOverride && this.fxOverride !== 'auto') return this.fxOverride;
    if (speaker?.dspProfile) return speaker.dspProfile;
    const vid = speaker?.voiceId ?? 0;
    if (vid === 1) return 'tank_intercom';
    if (vid === 2) return 'abyssal_demon';
    if (vid === 3) return 'occult_echo';
    return 'field_radio';
  }

  getActiveBadge(speaker) {
    const prof = this.resolveProfile(speaker);
    return DSP_BADGE_MAP[prof] || 'VHF RADIO';
  }

  hasVoSprite(spriteKey) {
    return Boolean(this.pack?.voSprites?.[spriteKey]);
  }

  ensureLoaded() {
    return this.preloadAtlas();
  }

  get grit() {
    return this.fxIntensity;
  }

  setGrit(v) {
    this.fxIntensity = Math.max(0, Math.min(2.0, Number(v) || 0));
  }

  get space() {
    return this.reverbSend;
  }

  setSpace(v) {
    this.reverbSend = Math.max(0, Math.min(2.0, Number(v) || 0));
  }

  isPlaying() {
    return this.isPlayingVoice();
  }

  isPlayingVoice() {
    return Boolean(this._activePlayback && !this._activePlayback.ended);
  }

  stopActiveVoice(playCloseTransient = false) {
    const cur = this._activePlayback;
    if (!cur) return;
    this._activePlayback = null;
    cur.ended = true;
    if (cur.endTimer) clearTimeout(cur.endTimer);

    const ctx = this.ctx;
    if (ctx && cur.outGain) {
      const now = ctx.currentTime;
      try {
        cur.outGain.gain.cancelScheduledValues(now);
        cur.outGain.gain.setValueAtTime(Math.max(0.0001, cur.outGain.gain.value), now);
        cur.outGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.028);
      } catch (_) {}
      setTimeout(() => {
        for (const node of cur.stopNodes || []) {
          try { node.stop(); } catch (_) {}
          try { node.disconnect(); } catch (_) {}
        }
        try { cur.outGain.disconnect(); } catch (_) {}
      }, 38);
    }

    if (playCloseTransient) {
      this._playCloseCue(cur.profile);
    }
    if (this.onVoiceDuck) this.onVoiceDuck(false, 'none');
  }

  _playOpenCue(profile) {
    const ctx = this._ensureCtx();
    if (!ctx || !this.analyser) return;
    const now = ctx.currentTime;

    if (profile === 'field_radio' || profile === 'tank_intercom') {
      // Crisp PTT mic-click + short 42 ms VHF squelch burst
      if (this.noiseBuffer) {
        const ns = ctx.createBufferSource();
        ns.buffer = this.noiseBuffer;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = profile === 'tank_intercom' ? 1680 : 1420;
        bp.Q.value = 1.9;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.095 * this.voiceGain, now);
        g.gain.exponentialRampToValueAtTime(0.0008, now + 0.046);
        ns.connect(bp).connect(g).connect(this.analyser);
        ns.start(now, Math.random() * 0.8, 0.05);
      }
    } else if (profile === 'abyssal_demon') {
      // Low 68 Hz abyssal rift thrum swell
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(76, now);
      osc.frequency.exponentialRampToValueAtTime(52, now + 0.14);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 180;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.09 * this.voiceGain, now);
      g.gain.exponentialRampToValueAtTime(0.0008, now + 0.15);
      osc.connect(lp).connect(g).connect(this.analyser);
      osc.start(now);
      osc.stop(now + 0.16);
    } else if (profile === 'occult_echo') {
      // Eerie harmonic fifth glass shimmer transient
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(552, now);
      osc.frequency.exponentialRampToValueAtTime(828, now + 0.09);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.045 * this.voiceGain, now);
      g.gain.exponentialRampToValueAtTime(0.0006, now + 0.11);
      osc.connect(g).connect(this.analyser);
      osc.start(now);
      osc.stop(now + 0.12);
    }
  }

  _playCloseCue(profile) {
    const ctx = this._ensureCtx();
    if (!ctx || !this.analyser) return;
    const now = ctx.currentTime;

    if (profile === 'tank_intercom') {
      // Authentic M41 CVC Dual-Tone Roger Beep (1180 Hz -> 1560 Hz, 44 ms)
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1180, now);
      osc.frequency.setValueAtTime(1560, now + 0.022);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.055 * this.voiceGain, now);
      g.gain.exponentialRampToValueAtTime(0.0008, now + 0.050);
      osc.connect(g).connect(this.analyser);
      osc.start(now);
      osc.stop(now + 0.054);
    } else if (profile === 'field_radio') {
      this.playSquelch(0.085);
    }
  }

  /**
   * Plays a voiced line `[startMs, durMs]` from `dialogue-vo` through the speaker's real-time DSP graph.
   * Returns `{ played: boolean, durationMs: number, profile: string }`.
   */
  playVoSprite(spriteKey, speaker, { duckKind = 'scene', onEnded = null } = {}) {
    const sprite = this.pack?.voSprites?.[spriteKey];
    const profile = this.resolveProfile(speaker);
    this._lastResolvedProfile = profile;
    if (!sprite) return { played: false, durationMs: 0, profile };

    if (this.isMuted()) {
      return { played: false, durationMs: sprite[1], profile };
    }

    const ctx = this._ensureCtx();
    if (!ctx || !this.analyser) {
      return { played: false, durationMs: sprite[1], profile };
    }

    this.stopActiveVoice(false);

    if (!this.voBuffer) {
      // Atlas still decoding on slow network — trigger async start as soon as decode finishes
      this.preloadAtlas().then((buf) => {
        if (buf && !this.isPlayingVoice()) {
          this.playVoSprite(spriteKey, speaker, { duckKind, onEnded });
        }
      });
      return { played: true, durationMs: sprite[1], profile };
    }

    const [startMs, durMs] = sprite;
    const offsetSec = Math.max(0, startMs / 1000);
    const durSec = Math.max(0.15, Math.min(this.voBuffer.duration - offsetSec, durMs / 1000));
    if (durSec <= 0.05) return { played: false, durationMs: durMs, profile };

    this._playOpenCue(profile);
    if (this.onVoiceDuck) this.onVoiceDuck(true, duckKind);

    const now = ctx.currentTime + 0.018;
    const src = ctx.createBufferSource();
    src.buffer = this.voBuffer;

    const outGain = ctx.createGain();
    const baseGain = clampGain(this.voiceGain * 1.04);
    outGain.gain.setValueAtTime(0.001, now);
    outGain.gain.linearRampToValueAtTime(baseGain, now + 0.014);
    outGain.gain.setValueAtTime(baseGain, now + Math.max(0.03, durSec - 0.024));
    outGain.gain.exponentialRampToValueAtTime(0.0008, now + durSec + 0.12);
    outGain.connect(this.analyser);

    const stopNodes = [src];
    const grit = Math.max(0.0, Math.min(1.8, this.fxIntensity));
    const space = Math.max(0.0, Math.min(1.8, this.reverbSend));

    if (profile === 'field_radio') {
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 315;

      const pres = ctx.createBiquadFilter();
      pres.type = 'peaking';
      pres.frequency.value = 2150;
      pres.Q.value = 1.35;
      pres.gain.value = 4.6 * Math.max(0.35, grit);

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 3480;

      const shaper = ctx.createWaveShaper();
      shaper.curve = grit > 0.08 ? makeSoftClipCurve(1.4 + 1.4 * grit, 0.07) : null;
      shaper.oversample = '2x';

      src.connect(hp).connect(pres).connect(shaper).connect(lp).connect(outGain);

      // Envelope-gated VHF carrier static floor while transmitter is keyed
      if (this.noiseBuffer && grit > 0.05) {
        const ns = ctx.createBufferSource();
        ns.buffer = this.noiseBuffer;
        ns.loop = true;
        const nbp = ctx.createBiquadFilter();
        nbp.type = 'bandpass';
        nbp.frequency.value = 1850;
        nbp.Q.value = 1.6;
        const ng = ctx.createGain();
        ng.gain.value = 0.014 * grit;
        ns.connect(nbp).connect(ng).connect(outGain);
        ns.start(now);
        ns.stop(now + durSec + 0.02);
        stopNodes.push(ns);
      }
    } else if (profile === 'tank_intercom') {
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 435;

      const throat = ctx.createBiquadFilter();
      throat.type = 'peaking';
      throat.frequency.value = 1380;
      throat.Q.value = 2.15;
      throat.gain.value = 5.4 * Math.max(0.35, grit);

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 2880;

      const shaper = ctx.createWaveShaper();
      shaper.curve = grit > 0.08 ? makeSoftClipCurve(1.8 + 1.7 * grit, 0.14) : null;
      shaper.oversample = '2x';

      const dryG = ctx.createGain();
      dryG.gain.value = 0.88;
      src.connect(hp).connect(throat).connect(shaper).connect(lp);
      lp.connect(dryG).connect(outGain);

      if (this.turretHullIr && space > 0.04) {
        const conv = ctx.createConvolver();
        conv.buffer = this.turretHullIr;
        const wetG = ctx.createGain();
        wetG.gain.value = 0.24 * space;
        lp.connect(conv).connect(wetG).connect(outGain);
      }
    } else if (profile === 'abyssal_demon') {
      const subShelf = ctx.createBiquadFilter();
      subShelf.type = 'lowshelf';
      subShelf.frequency.value = 115;
      subShelf.gain.value = 6.2 * Math.max(0.4, grit);

      const bite = ctx.createBiquadFilter();
      bite.type = 'peaking';
      bite.frequency.value = 1950;
      bite.Q.value = 1.1;
      bite.gain.value = 2.6;

      const shaper = ctx.createWaveShaper();
      shaper.curve = grit > 0.08 ? makeSoftClipCurve(1.5 + 1.5 * grit, -0.10) : null;
      shaper.oversample = '2x';

      src.connect(subShelf).connect(shaper).connect(bite);
      bite.connect(outGain);

      // Parallel 58 Hz Sub-Harmonic Demonic Chest Growl Ring-Modulator (subtle 18% wet)
      if (grit > 0.08) {
        const ringLp = ctx.createBiquadFilter();
        ringLp.type = 'lowpass';
        ringLp.frequency.value = 310;
        const ringMod = ctx.createGain();
        ringMod.gain.value = 0.0;
        const subOsc = ctx.createOscillator();
        subOsc.type = 'sine';
        subOsc.frequency.value = 58;
        const subScale = ctx.createGain();
        subScale.gain.value = 0.22 * grit;
        subOsc.connect(subScale).connect(ringMod.gain);
        src.connect(ringLp).connect(ringMod).connect(outGain);
        subOsc.start(now);
        subOsc.stop(now + durSec + 0.05);
        stopNodes.push(subOsc);
      }

      if (this.obsidianCavernIr && space > 0.04) {
        const conv = ctx.createConvolver();
        conv.buffer = this.obsidianCavernIr;
        const wetG = ctx.createGain();
        wetG.gain.value = 0.32 * space;
        bite.connect(conv).connect(wetG).connect(outGain);
      }
    } else if (profile === 'occult_echo') {
      const air = ctx.createBiquadFilter();
      air.type = 'highshelf';
      air.frequency.value = 3500;
      air.gain.value = 3.4;

      src.connect(air);
      air.connect(outGain);

      // Stereo Quadrature Pitch-Chorus (17 ms L / 24 ms R modulated by 1.35 Hz LFO)
      if (grit > 0.05) {
        const dL = ctx.createDelay(0.1);
        const dR = ctx.createDelay(0.1);
        dL.delayTime.value = 0.017;
        dR.delayTime.value = 0.024;

        const lfo = ctx.createOscillator();
        lfo.type = 'sine';
        lfo.frequency.value = 1.35;
        const lfoGainL = ctx.createGain();
        const lfoGainR = ctx.createGain();
        lfoGainL.gain.value = 0.0021 * grit;
        lfoGainR.gain.value = -0.0021 * grit;
        lfo.connect(lfoGainL).connect(dL.delayTime);
        lfo.connect(lfoGainR).connect(dR.delayTime);

        const merger = ctx.createChannelMerger(2);
        const chorG = ctx.createGain();
        chorG.gain.value = 0.28 * grit;
        air.connect(dL).connect(merger, 0, 0);
        air.connect(dR).connect(merger, 0, 1);
        merger.connect(chorG).connect(outGain);

        lfo.start(now);
        lfo.stop(now + durSec + 0.25);
        stopNodes.push(lfo);
      }

      // 165 ms Dark Arcane Feedback Delay + Obsidian Cathedral Reverb
      if (space > 0.04) {
        const echo = ctx.createDelay(0.5);
        echo.delayTime.value = 0.165;
        const fbLp = ctx.createBiquadFilter();
        fbLp.type = 'lowpass';
        fbLp.frequency.value = 2250;
        const fbG = ctx.createGain();
        fbG.gain.value = Math.min(0.45, 0.26 * space);
        const echoOut = ctx.createGain();
        echoOut.gain.value = 0.22 * space;

        air.connect(echo);
        echo.connect(fbLp).connect(fbG).connect(echo);
        echo.connect(echoOut).connect(outGain);

        if (this.obsidianCavernIr) {
          const conv = ctx.createConvolver();
          conv.buffer = this.obsidianCavernIr;
          const revG = ctx.createGain();
          revG.gain.value = 0.28 * space;
          air.connect(conv).connect(revG).connect(outGain);
        }
      }
    } else {
      // `clean_studio`: 100% unprocessed dry actor master
      src.connect(outGain);
    }

    const playback = {
      key: spriteKey,
      profile,
      outGain,
      stopNodes,
      ended: false,
      endTimer: null,
    };
    this._activePlayback = playback;

    const finish = () => {
      if (playback.ended) return;
      playback.ended = true;
      if (this._activePlayback === playback) {
        this._activePlayback = null;
        this._playCloseCue(profile);
        if (this.onVoiceDuck) this.onVoiceDuck(false, duckKind);
      }
      if (typeof onEnded === 'function') onEnded();
    };

    src.onended = finish;
    playback.endTimer = setTimeout(finish, durMs + 280);
    src.start(now, offsetSec, durSec);
    return { played: true, durationMs: durMs, profile };
  }

  playSquelch(gainVal = 0.09) {
    const ctx = this._ensureCtx();
    if (!ctx || !this.analyser) return;
    const filt = ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.value = 1380;
    filt.Q.value = 1.4;
    if (this.blipBuffers[4]) {
      const src = ctx.createBufferSource();
      src.buffer = this.blipBuffers[4];
      const g = ctx.createGain();
      g.gain.value = gainVal * 0.72 * this.voiceGain;
      src.connect(filt).connect(g).connect(this.analyser);
      src.start();
      return;
    }
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(640, now);
    osc.frequency.setValueAtTime(880, now + 0.030);
    g.gain.setValueAtTime(gainVal * 0.42 * this.voiceGain, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.068);
    osc.connect(filt).connect(g).connect(this.analyser);
    osc.start(now);
    osc.stop(now + 0.072);
  }

  playCharBlip(voiceId = 0, charCode = 65, gainVal = 0.085) {
    const nowMs = performance.now();
    const minGap = voiceId === 2 ? 60 : 48;
    if (nowMs - this.lastBlipMs < minGap) return;
    this.lastBlipMs = nowMs;

    const ctx = this._ensureCtx();
    if (!ctx || !this.analyser) return;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = voiceId === 3 ? 1750 : 1280;

    const pitchJitter = 0.94 + ((charCode * 17) % 19) * 0.0065;
    const buf = this.blipBuffers[voiceId];
    if (buf) {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = pitchJitter;
      const g = ctx.createGain();
      g.gain.value = gainVal * 0.68 * this.voiceGain;
      src.connect(lp).connect(g).connect(this.analyser);
      src.start();
      return;
    }

    const baseFreqs = [132, 222, 84, 330];
    const types = ['triangle', 'triangle', 'sawtooth', 'sine'];
    const f = (baseFreqs[voiceId] || 180) * pitchJitter;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = types[voiceId] || 'triangle';
    osc.frequency.setValueAtTime(f, now);
    osc.frequency.exponentialRampToValueAtTime(f * 0.88, now + 0.050);
    g.gain.setValueAtTime(gainVal * 0.42 * this.voiceGain, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.054);
    osc.connect(lp).connect(g).connect(this.analyser);
    osc.start(now);
    osc.stop(now + 0.056);
  }

  readVuBands() {
    if (this.analyser && this.isPlayingVoice()) {
      this.analyser.getByteFrequencyData(this.fftBins);
      const binRanges = [[1, 3], [3, 6], [6, 10], [10, 15], [15, 21], [21, 28]];
      for (let b = 0; b < 6; b++) {
        const [lo, hi] = binRanges[b];
        let sum = 0;
        for (let k = lo; k < hi; k++) sum += this.fftBins[k] || 0;
        const avg = sum / Math.max(1, hi - lo);
        this.vuBands[b] = Math.min(1.0, (avg / 185) * 1.18);
      }
      return this.vuBands;
    }
    this.vuBands.fill(0);
    return this.vuBands;
  }

  readWaveform() {
    if (this.analyser && this.isPlayingVoice()) {
      this.analyser.getFloatTimeDomainData(this.waveBuf);
      return this.waveBuf;
    }
    this.waveBuf.fill(0);
    return this.waveBuf;
  }
}

function clampGain(v) {
  return v < 0.02 ? 0.02 : v > 1.5 ? 1.5 : v;
}

// Backwards-compatible export alias
export { ArteryVoiceFxChain as ArteryCodecVoiceSynth };

export class ArteryDialogueDirector {
  constructor({
    mountEl,
    pack,
    codecPcmBuffers = null,
    isMuted = () => false,
    reducedMotion = () => false,
    resolveSpeakerCamera = null,
    onCameraFocus = null,
    onEffect = null,
    onPauseSim = null,
    onVoiceDuck = null,
    onFlagSet = null,
  }) {
    injectArteryDialogueStyles();
    this.mountEl = mountEl;
    this.pack = pack;
    this.isMuted = isMuted;
    this.reducedMotion = reducedMotion;
    this.resolveSpeakerCamera = resolveSpeakerCamera;
    this.onCameraFocus = onCameraFocus;
    this.onEffect = onEffect;
    this.onPauseSim = onPauseSim;
    this.onFlagSet = onFlagSet;

    this.voiceFx = new ArteryVoiceFxChain({
      pack,
      codecPcmBuffers,
      isMuted,
      onVoiceDuck,
    });
    this.voiceSynth = this.voiceFx;

    this.seenScenes = new Set();
    this.seenBarks = new Set();
    this.flags = new Set();
    this.activeScene = null;
    this.activeNode = null;
    this.nodeMap = new Map();
    this.fullText = '';
    this.charCursor = 0;
    this.charAccumMs = 0;
    this.msPerChar = 21.0;
    this.pauseHoldMs = 0;
    this.typingDone = true;
    this.nodeVoActive = false;
    this.onSceneDone = null;
    this.effectAppliedInScene = false;

    this.activeBark = null;
    this.barkTimerMs = 0;
    this.barkCooldownMs = 0;
    this.vuPhase = 0;

    this._buildDom();
    this._bindInputs();
  }

  _buildDom() {
    const atlasCount = Math.max(1, this.pack?.speakerCount || Object.keys(this.pack?.speakers || {}).length || 4);
    const bgSize = `${atlasCount * 100}% 100%`;

    this.layerEl = document.createElement('section');
    this.layerEl.className = 'artery-codec-layer';
    this.layerEl.id = 'artery-dialogue-layer';
    this.layerEl.hidden = true;
    this.layerEl.setAttribute('aria-label', 'Tactical Radio Codec Transmission');
    this.layerEl.innerHTML = `
      <div class="artery-codec-rig">
        <div class="artery-codec-plate" id="ac-plate" data-faction="army">
          <div class="artery-codec-topbar">
            <div class="artery-codec-chan">
              <span class="artery-codec-led" aria-hidden="true"></span>
              <strong class="artery-codec-scenetag" id="ac-scene-title">TACTICAL CODEC · CH 97.4</strong>
              <span class="artery-codec-loc" id="ac-scene-loc">INTERSTATE 04</span>
              <span class="artery-codec-dsp-pill" id="ac-dsp-pill">VHF RADIO</span>
            </div>
            <div class="artery-codec-top-actions">
              <button type="button" class="artery-codec-replay" id="ac-replay-vo-btn" title="Replay Character Voiceover">
                VOICE ↻
              </button>
              <button type="button" class="artery-codec-skip" id="ac-skip-btn" title="Skip Transmission (Esc)">
                SKIP ▸▸
              </button>
            </div>
          </div>

          <div class="artery-codec-stage">
            <div class="artery-portrait-bay bay-left" id="ac-bay-left" data-faction="army">
              <div class="artery-portrait-art" id="ac-art-left" style="background-size:${bgSize}"></div>
              <div class="artery-portrait-foot">
                <span class="artery-portrait-freq" id="ac-freq-left">97.4 MHz</span>
                <div class="artery-vu-bars" id="ac-vu-left" aria-hidden="true">
                  <span></span><span></span><span></span><span></span><span></span><span></span>
                </div>
              </div>
            </div>

            <div class="artery-codec-dialog" id="ac-dialog-box" title="Click or press Space to advance">
              <div>
                <div class="artery-speaker-head">
                  <strong class="artery-speaker-name" id="ac-speaker-name">GEN. VANCE</strong>
                  <span class="artery-speaker-role" id="ac-speaker-role">TASK FORCE LIGHT</span>
                </div>
                <div class="artery-dialogue-line" id="ac-line-text"><span class="artery-line-rev" id="ac-line-rev"></span><span class="artery-line-ghost" id="ac-line-ghost" aria-hidden="true"></span></div>
              </div>

              <div class="artery-codec-footer">
                <span class="artery-effect-toast" id="ac-effect-toast" hidden></span>
                <div class="artery-choices-stack" id="ac-choices" hidden></div>
                <button type="button" class="artery-codec-nextbtn" id="ac-next-btn">
                  NEXT ▸ [SPACE]
                </button>
              </div>
            </div>

            <div class="artery-portrait-bay bay-right" id="ac-bay-right" data-faction="demon">
              <div class="artery-portrait-art" id="ac-art-right" style="background-size:${bgSize}"></div>
              <div class="artery-portrait-foot">
                <span class="artery-portrait-freq" id="ac-freq-right">66.6 THz</span>
                <div class="artery-vu-bars" id="ac-vu-right" aria-hidden="true">
                  <span></span><span></span><span></span><span></span><span></span><span></span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    this.barkEl = document.createElement('aside');
    this.barkEl.className = 'artery-bark-pod';
    this.barkEl.id = 'artery-bark-pod';
    this.barkEl.hidden = true;
    this.barkEl.setAttribute('aria-live', 'polite');
    this.barkEl.innerHTML = `
      <div class="artery-bark-face" id="ab-face" style="background-size:${bgSize}"></div>
      <div>
        <div class="artery-bark-meta">
          <strong class="artery-bark-who" id="ab-who">SGT. KOWALSKI</strong>
          <span class="artery-bark-freq" id="ab-freq">CH 97.4</span>
        </div>
        <div class="artery-bark-txt" id="ab-txt"></div>
      </div>
    `;

    this.mountEl.appendChild(this.layerEl);
    this.mountEl.appendChild(this.barkEl);

    const q = (id) => this.layerEl.querySelector(`#${id}`);
    this.plateEl = q('ac-plate');
    this.sceneTitleEl = q('ac-scene-title');
    this.sceneLocEl = q('ac-scene-loc');
    this.dspPillEl = q('ac-dsp-pill');
    this.replayVoBtn = q('ac-replay-vo-btn');
    this.skipBtn = q('ac-skip-btn');
    this.bayLeft = q('ac-bay-left');
    this.artLeft = q('ac-art-left');
    this.freqLeft = q('ac-freq-left');
    this.vuLeft = Array.from(q('ac-vu-left').children);
    this.bayRight = q('ac-bay-right');
    this.artRight = q('ac-art-right');
    this.freqRight = q('ac-freq-right');
    this.vuRight = Array.from(q('ac-vu-right').children);
    this.dialogBox = q('ac-dialog-box');
    this.speakerNameEl = q('ac-speaker-name');
    this.speakerRoleEl = q('ac-speaker-role');
    this.lineTextEl = q('ac-line-text');
    this.lineRevEl = q('ac-line-rev');
    this.lineGhostEl = q('ac-line-ghost');
    this.effectToastEl = q('ac-effect-toast');
    this.nextBtn = q('ac-next-btn');
    this.choicesEl = q('ac-choices');

    this.barkFaceEl = this.barkEl.querySelector('#ab-face');
    this.barkWhoEl = this.barkEl.querySelector('#ab-who');
    this.barkFreqEl = this.barkEl.querySelector('#ab-freq');
    this.barkTxtEl = this.barkEl.querySelector('#ab-txt');
  }

  _bindInputs() {
    this.skipBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.skipScene();
    });

    this.replayVoBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.replayCurrentNodeVoice();
    });

    const handleAdvanceTap = (e) => {
      e.stopPropagation();
      this.advanceOrComplete();
    };
    this.dialogBox.addEventListener('click', handleAdvanceTap);
    this.nextBtn.addEventListener('click', handleAdvanceTap);

    window.addEventListener('keydown', (e) => {
      if (!this.isSceneOpen()) return;
      if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
      const openDlg = document.querySelector('dialog[open]');
      if (openDlg) return;

      if (e.code === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        this.skipScene();
        return;
      }

      if (this.typingDone && this.activeNode?.choices?.length) {
        if (e.key === '1' || e.key === '2' || e.key === '3') {
          const idx = Number(e.key) - 1;
          if (idx < this.activeNode.choices.length) {
            e.preventDefault();
            e.stopImmediatePropagation();
            this.pickChoice(idx);
            return;
          }
        }
      }

      if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (this.typingDone && this.activeNode?.choices?.length) {
          this.pickChoice(0);
        } else {
          this.advanceOrComplete();
        }
      }
    }, true);
  }

  get voiceFxOverride() {
    return this.voiceFx.fxOverride || 'auto';
  }

  setVoiceFxOverride(profileId = 'auto') {
    this.setVoiceFxProfile(profileId);
  }

  setVoiceFxProfile(profileId = 'auto') {
    this.voiceFx.fxOverride = profileId || 'auto';
    if (this.activeScene && this.activeNode) {
      const sp = this.pack?.speakers?.[this.activeNode.speaker];
      if (this.dspPillEl) this.dspPillEl.textContent = this.voiceFx.getActiveBadge(sp);
      this.replayCurrentNodeVoice();
    } else if (this.activeBark) {
      this.voiceFx.playVoSprite(`bark:${this.activeBark.bk.id}`, this.activeBark.sp, { duckKind: 'bark' });
    }
  }

  setVoiceFxTunables({ intensity, reverb, gain } = {}) {
    if (typeof intensity === 'number') this.voiceFx.fxIntensity = intensity;
    if (typeof reverb === 'number') this.voiceFx.reverbSend = reverb;
    if (typeof gain === 'number') this.voiceFx.voiceGain = gain;
  }

  replayCurrentNodeVoice() {
    if (!this.activeScene || !this.activeNode) return false;
    const sp = this.pack?.speakers?.[this.activeNode.speaker];
    if (this.dspPillEl) this.dspPillEl.textContent = this.voiceFx.getActiveBadge(sp);
    const key = `${this.activeScene.id}:${this.activeNode.id}`;
    const res = this.voiceFx.playVoSprite(key, sp, { duckKind: 'scene' });
    this.nodeVoActive = res.played;
    return res.played;
  }

  async auditionSpeakerVoice(speakerId, dspOverride = null) {
    const baseSp = this.pack?.speakers?.[speakerId];
    if (!baseSp) return false;
    const sp = dspOverride && dspOverride !== 'auto' ? { ...baseSp, dspProfile: dspOverride } : baseSp;
    if (!this.voiceFx.voBuffer && !this.voiceFx.voLoadFailed) {
      await this.voiceFx.preloadAtlas();
    }
    // Pick a signature bark or opening dialogue line for this speaker!
    const barkMatch = Object.values(this.pack?.barks || {}).find((b) => b.speaker === speakerId);
    if (barkMatch && this.voiceFx.hasVoSprite(`bark:${barkMatch.id}`)) {
      return this.voiceFx.playVoSprite(`bark:${barkMatch.id}`, sp, { duckKind: 'bark' }).played;
    }
    for (const sc of Object.values(this.pack?.scenes || {})) {
      for (const n of sc.nodes || []) {
        if (n.speaker === speakerId && this.voiceFx.hasVoSprite(`${sc.id}:${n.id}`)) {
          return this.voiceFx.playVoSprite(`${sc.id}:${n.id}`, sp, { duckKind: 'bark' }).played;
        }
      }
    }
    this.voiceFx.playSquelch(0.14);
    return false;
  }

  exportState() {
    return {
      seenScenes: Array.from(this.seenScenes),
      seenBarks: Array.from(this.seenBarks),
      flags: Array.from(this.flags),
      voiceFxOverride: this.voiceFx.fxOverride,
    };
  }

  hydrateState(saved = {}) {
    if (Array.isArray(saved.seenScenes)) {
      this.seenScenes = new Set(saved.seenScenes);
    }
    if (Array.isArray(saved.seenBarks)) {
      this.seenBarks = new Set(saved.seenBarks);
    }
    if (Array.isArray(saved.flags)) {
      this.flags = new Set(saved.flags);
    }
    if (typeof saved.voiceFxOverride === 'string') {
      this.voiceFx.fxOverride = saved.voiceFxOverride;
    }
  }

  isSceneOpen() {
    return Boolean(this.activeScene);
  }

  getActiveSpeakerId() {
    return this.activeScene && this.activeNode ? (this.activeNode.speaker || null) : null;
  }

  isSpeaking() {
    return Boolean((this.activeScene && this.activeNode && !this.typingDone) || this.voiceFx.isPlayingVoice());
  }

  closeImmediate() {
    this._hideBarkImmediate();
    this.voiceFx.stopActiveVoice(false);
    if (!this.activeScene) return;
    this.activeScene = null;
    this.activeNode = null;
    this.onSceneDone = null;
    this._resetVuBars();
    this.layerEl.classList.remove('is-open');
    this.layerEl.hidden = true;
    if (this.onPauseSim) this.onPauseSim(false);
  }

  resetCampaignProgress() {
    this.seenScenes.clear();
    this.seenBarks.clear();
    this.flags.clear();
    this.barkCooldownMs = 0;
  }

  playScene(sceneId, { force = false, onComplete = null } = {}) {
    const sc = this.pack?.scenes?.[sceneId];
    if (!sc) {
      if (onComplete) onComplete();
      return false;
    }
    if (!force && sc.onceOnly && this.seenScenes.has(sceneId)) {
      if (onComplete) onComplete();
      return false;
    }

    this._hideBarkImmediate();
    this.seenScenes.add(sceneId);
    this.activeScene = sc;
    this.onSceneDone = onComplete;
    this.effectAppliedInScene = false;
    this.nodeMap.clear();
    for (const n of sc.nodes || []) {
      this.nodeMap.set(n.id, n);
    }

    this.sceneTitleEl.textContent = sc.title || 'TACTICAL CODEC';
    this.sceneLocEl.textContent = sc.location || '';
    this.layerEl.hidden = false;
    requestAnimationFrame(() => this.layerEl.classList.add('is-open'));
    if (this.onPauseSim) this.onPauseSim(true);

    this._primePortraitBays(sc);
    this._enterNode(sc.entry);
    return true;
  }

  _primePortraitBays(sc) {
    let leftSp = null;
    let rightSp = null;
    for (const n of sc.nodes || []) {
      const sp = this.pack.speakers[n.speaker];
      if (!sp) continue;
      if (sp.side === 'left' && !leftSp) leftSp = sp;
      else if (sp.side === 'right' && !rightSp) rightSp = sp;
    }
    if (!leftSp && sc.nodes?.[0]) leftSp = this.pack.speakers[sc.nodes[0].speaker];
    this._applyBaySpeaker(this.bayLeft, this.artLeft, this.freqLeft, leftSp);
    this._applyBaySpeaker(this.bayRight, this.artRight, this.freqRight, rightSp);
  }

  _applyBaySpeaker(bayEl, artEl, freqEl, sp) {
    if (!sp) {
      bayEl.classList.add('is-empty');
      return;
    }
    bayEl.classList.remove('is-empty');
    bayEl.dataset.faction = sp.faction || 'army';
    artEl.style.backgroundImage = `url("${this.pack.portraitAtlas}")`;
    artEl.style.backgroundPosition = `${sp.atlasPos} 50%`;
    freqEl.textContent = sp.freq || '97.4 MHz';
  }

  _enterNode(nodeId) {
    let curId = nodeId;
    let hops = 0;
    while (curId && curId !== 'end' && hops < 32) {
      const cand = this.nodeMap.get(curId);
      if (!cand) {
        this._finishScene();
        return;
      }
      if (!cand.reqFlag || this.flags.has(cand.reqFlag)) {
        this.activeNode = cand;
        break;
      }
      curId = cand.next;
      hops++;
    }
    if (!curId || curId === 'end' || !this.activeNode) {
      this._finishScene();
      return;
    }

    const n = this.activeNode;
    if (n.setFlag) {
      this.flags.add(n.setFlag);
      if (this.onFlagSet) this.onFlagSet(n.setFlag);
    }

    const sp = this.pack.speakers[n.speaker];
    const listener = n.listener ? this.pack.speakers[n.listener] : null;
    const isMobile = window.innerWidth <= 680;

    if (sp) {
      this.plateEl.dataset.faction = sp.faction || 'army';
      this.speakerNameEl.textContent = sp.name;
      this.speakerRoleEl.textContent = `${sp.role} · ${sp.freq}`;
      if (this.dspPillEl) this.dspPillEl.textContent = this.voiceFx.getActiveBadge(sp);

      if (isMobile || sp.side === 'left') {
        this._applyBaySpeaker(this.bayLeft, this.artLeft, this.freqLeft, sp);
        if (listener && !isMobile) {
          this._applyBaySpeaker(this.bayRight, this.artRight, this.freqRight, listener);
        }
        this.bayLeft.classList.add('is-active');
        this.bayRight.classList.remove('is-active');
      } else {
        this._applyBaySpeaker(this.bayRight, this.artRight, this.freqRight, sp);
        if (listener) {
          this._applyBaySpeaker(this.bayLeft, this.artLeft, this.freqLeft, listener);
        }
        this.bayRight.classList.add('is-active');
        this.bayLeft.classList.remove('is-active');
      }
    }

    let camPose = null;
    if (this.resolveSpeakerCamera) {
      camPose = this.resolveSpeakerCamera(n.speaker, sp, n, this.activeScene);
    }
    if (!camPose && n.camFocus) {
      camPose = n.camFocus;
    }
    if (camPose && this.onCameraFocus) {
      this.onCameraFocus(camPose);
    }

    if (n.effectCode && this.onEffect) {
      this.effectAppliedInScene = true;
      this.onEffect(n.effectCode, n.effectLabel || '');
    }

    if (n.effectLabel) {
      this.effectToastEl.hidden = false;
      this.effectToastEl.textContent = `★ ${n.effectLabel}`;
    } else {
      this.effectToastEl.hidden = true;
    }

    this.fullText = n.text || '';
    this.choicesEl.hidden = true;
    this.choicesEl.innerHTML = '';

    // Trigger real actor Voiceover + Real-Time Game-Design DSP Chain!
    const voKey = `${this.activeScene.id}:${n.id}`;
    const voRes = this.voiceFx.playVoSprite(voKey, sp, { duckKind: 'scene' });
    this.nodeVoActive = voRes.played;
    if (!voRes.played) {
      this.voiceFx.playSquelch(0.14);
    }

    // Pace typewriter reveal cleanly to match spoken delivery (~82% of clip duration so full sentence lands right on final words)
    if (voRes.durationMs > 400 && this.fullText.length > 0) {
      this.msPerChar = Math.max(15.5, Math.min(34.0, (voRes.durationMs * 0.78) / this.fullText.length));
    } else {
      this.msPerChar = 18.5;
    }

    if (this.reducedMotion()) {
      this.charCursor = this.fullText.length;
      this.lineRevEl.textContent = this.fullText;
      this.lineGhostEl.textContent = '';
      this._onTypingFinished();
    } else {
      this.charCursor = 0;
      this.charAccumMs = 0;
      this.pauseHoldMs = 0;
      this.typingDone = false;
      this.lineRevEl.textContent = '';
      this.lineGhostEl.textContent = this.fullText;
      this.nextBtn.hidden = false;
      this.nextBtn.textContent = 'FAST ▸▸';
    }
  }

  _onTypingFinished() {
    this.typingDone = true;
    if (!this.voiceFx.isPlayingVoice()) {
      this._resetVuBars();
    }
    const n = this.activeNode;
    if (!n) return;

    if (Array.isArray(n.choices) && n.choices.length > 0) {
      this.nextBtn.hidden = true;
      this.choicesEl.hidden = false;
      this.choicesEl.innerHTML = n.choices.map((ch, idx) => `
        <button type="button" class="artery-choice-blade" data-cidx="${idx}">
          <span class="artery-choice-key" aria-hidden="true">${idx + 1}</span>
          <span class="artery-choice-text">${ch.label}</span>
          ${ch.tag ? `<span class="artery-choice-tag">${ch.tag}</span>` : ''}
        </button>
      `).join('');
      this.choicesEl.querySelectorAll('.artery-choice-blade').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          this.pickChoice(Number(btn.dataset.cidx));
        });
      });
    } else {
      this.nextBtn.hidden = false;
      const isLast = !n.next || n.next === 'end';
      this.nextBtn.textContent = isLast ? 'ENGAGE ▸ [SPACE]' : 'NEXT ▸ [SPACE]';
    }
  }

  advanceOrComplete() {
    if (!this.activeScene || !this.activeNode) return;
    if (!this.typingDone) {
      this.charCursor = this.fullText.length;
      this.lineRevEl.textContent = this.fullText;
      this.lineGhostEl.textContent = '';
      this._onTypingFinished();
      return;
    }
    if (this.activeNode.choices?.length) return;
    this.voiceFx.stopActiveVoice(true);
    const nextId = this.activeNode.next;
    this.activeNode = null;
    if (!nextId || nextId === 'end') {
      this._finishScene();
    } else {
      this._enterNode(nextId);
    }
  }

  pickChoice(choiceIdx) {
    if (!this.activeScene || !this.activeNode?.choices?.[choiceIdx]) return;
    const ch = this.activeNode.choices[choiceIdx];
    this.voiceFx.stopActiveVoice(false);
    this.voiceFx.playSquelch(0.16);
    if (ch.setFlag) {
      this.flags.add(ch.setFlag);
      if (this.onFlagSet) this.onFlagSet(ch.setFlag);
    }
    if (ch.effectCode && this.onEffect) {
      this.effectAppliedInScene = true;
      this.onEffect(ch.effectCode, ch.effectLabel || ch.tag || '');
    }
    const nextId = ch.next;
    this.activeNode = null;
    if (!nextId || nextId === 'end') {
      this._finishScene();
    } else {
      this._enterNode(nextId);
    }
  }

  skipScene() {
    if (!this.activeScene) return;
    this.voiceFx.stopActiveVoice(false);
    if (!this.effectAppliedInScene && this.activeScene.defaultEffectCode && this.onEffect) {
      this.onEffect(this.activeScene.defaultEffectCode, this.activeScene.defaultEffectLabel || '');
    }
    this.voiceFx.playSquelch(0.11);
    this._finishScene();
  }

  _finishScene() {
    const doneCb = this.onSceneDone;
    this.voiceFx.stopActiveVoice(false);
    this.activeScene = null;
    this.activeNode = null;
    this.onSceneDone = null;
    this._resetVuBars();
    this.layerEl.classList.remove('is-open');
    this.layerEl.hidden = true;
    if (this.onPauseSim) this.onPauseSim(false);
    if (doneCb) doneCb();
  }

  triggerBark(barkId, { force = false } = {}) {
    if (this.isSceneOpen()) return false;
    const bk = this.pack?.barks?.[barkId];
    if (!bk) return false;
    if (!force) {
      if (this.barkCooldownMs > 0) return false;
      if (!bk.repeatable && this.seenBarks.has(barkId)) return false;
    }
    const sp = this.pack.speakers[bk.speaker];
    if (!sp) return false;

    this.seenBarks.add(barkId);
    const voRes = this.voiceFx.playVoSprite(`bark:${bk.id}`, sp, { duckKind: 'bark' });
    this.activeBark = {
      bk,
      sp,
      hasVo: voRes.played,
      blipTicks: voRes.played ? 0 : 5,
      blipAccum: 0,
    };
    const minHold = voRes.durationMs > 0 ? voRes.durationMs + 420 : 3900;
    this.barkTimerMs = Math.max(bk.durationMs || 3900, minHold);
    this.barkCooldownMs = bk.cooldownMs || 6200;

    const badge = this.voiceFx.getActiveBadge(sp);
    this.barkEl.dataset.faction = sp.faction || 'army';
    this.barkFaceEl.style.backgroundImage = `url("${this.pack.portraitAtlas}")`;
    this.barkFaceEl.style.backgroundPosition = `${sp.atlasPos} 50%`;
    this.barkWhoEl.textContent = sp.name;
    this.barkFreqEl.textContent = `${sp.freq || 'CH 97.4'} · ${badge}`;
    this.barkTxtEl.textContent = bk.text;
    this.barkEl.hidden = false;
    requestAnimationFrame(() => this.barkEl.classList.add('is-live'));
    if (!voRes.played) {
      this.voiceFx.playSquelch(0.11);
    }
    return true;
  }

  _hideBarkImmediate() {
    if (this.activeBark?.hasVo) {
      this.voiceFx.stopActiveVoice(false);
    }
    this.activeBark = null;
    this.barkTimerMs = 0;
    this.barkEl.classList.remove('is-live');
    this.barkEl.hidden = true;
  }

  _resetVuBars() {
    for (const b of this.vuLeft) b.style.height = '2px';
    for (const b of this.vuRight) b.style.height = '2px';
  }

  update(dtSec) {
    const dtMs = Math.min(80, Math.max(0, dtSec * 1000));
    this.vuPhase += dtSec * 24;

    if (this.barkCooldownMs > 0) {
      this.barkCooldownMs = Math.max(0, this.barkCooldownMs - dtMs);
    }

    if (this.activeBark) {
      this.barkTimerMs -= dtMs;
      if (!this.activeBark.hasVo && this.activeBark.blipTicks > 0) {
        this.activeBark.blipAccum += dtMs;
        if (this.activeBark.blipAccum >= 62) {
          this.activeBark.blipAccum = 0;
          this.activeBark.blipTicks--;
          this.voiceFx.playCharBlip(this.activeBark.sp.voiceId, 68 + this.activeBark.blipTicks * 5, 0.11);
        }
      }
      if (this.barkTimerMs <= 0) {
        this._hideBarkImmediate();
      }
    }

    if (!this.activeScene || !this.activeNode) return;

    const sp = this.pack.speakers[this.activeNode.speaker];
    const activeVu = (window.innerWidth <= 680 || sp?.side === 'left') ? this.vuLeft : this.vuRight;
    const inactiveVu = activeVu === this.vuLeft ? this.vuRight : this.vuLeft;
    for (const b of inactiveVu) b.style.height = '2px';

    if (this.voiceFx.isPlayingVoice()) {
      const bands = this.voiceFx.readVuBands();
      for (let i = 0; i < activeVu.length; i++) {
        const h = 2 + Math.round((bands[i] || 0) * 8);
        activeVu[i].style.height = `${h}px`;
      }
    } else if (!this.typingDone) {
      for (let i = 0; i < activeVu.length; i++) {
        const h = 2 + Math.round(Math.abs(Math.sin(this.vuPhase + i * 1.15)) * 8);
        activeVu[i].style.height = `${h}px`;
      }
    } else {
      for (const b of activeVu) b.style.height = '2px';
    }

    if (this.typingDone) return;

    if (this.pauseHoldMs > 0) {
      this.pauseHoldMs -= dtMs;
      return;
    }

    this.charAccumMs += dtMs;
    const msPerChar = this.msPerChar;
    while (this.charAccumMs >= msPerChar && this.charCursor < this.fullText.length) {
      this.charAccumMs -= msPerChar;
      const ch = this.fullText[this.charCursor];
      const code = this.fullText.charCodeAt(this.charCursor);
      this.charCursor++;
      this.lineRevEl.textContent = this.fullText.slice(0, this.charCursor);
      this.lineGhostEl.textContent = this.fullText.slice(this.charCursor);

      // Only play procedural Blood PCM blips when no recorded actor VO sprite is active on this node!
      if (!this.nodeVoActive && ch !== ' ' && (this.charCursor % 2 === 1)) {
        this.voiceFx.playCharBlip(sp ? sp.voiceId : 0, code, 0.14);
      }

      if (!this.nodeVoActive) {
        if (ch === '.' || ch === '!' || ch === '?') {
          const nextCh = this.fullText[this.charCursor];
          if (nextCh === ' ') {
            this.pauseHoldMs = 155;
            break;
          }
        } else if (ch === ',' || ch === '—') {
          this.pauseHoldMs = 75;
          break;
        }
      }
    }

    if (this.charCursor >= this.fullText.length) {
      this._onTypingFinished();
    }
  }
}
