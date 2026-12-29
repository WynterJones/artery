// Artery Diegetic Console Dialogue & Tactical Codec Pipeline (`artery-dialogue.js`)
// Reusable zero-web-UI video game dialogue director for Artery Bloodlang 3D browser games:
//   1. Dual-Portrait PS2 / C&C / MGS Tactical Codec Plate (`playScene`):
//      - Chamfered war-brass & cast-iron armor geometry (`clip-path: polygon(...)`, zero SaaS pill borders)
//      - Opposing Left/Right CRT Portrait Bays with phosphor scanlines, frequency tags & live 7-bar voice oscilloscope
//      - Bloodlang WASM 22,050 Hz Character Codec Voice-Blip Playback with vowel-pitch inflection & punctuation cadence
//      - Interactive Chamfered Choice Blades (`[1]` / `[2]` hotkeys + click/tap) triggering real deterministic gameplay effects
//      - Dynamic 3D Battlefield Camera Focus (`onCameraFocus`) keeping the live 3D world framed behind the lower-third codec
//   2. Non-Blocking Live Combat EVA / Codec Radio Barks (`triggerBark`):
//      - Picture-in-Picture chamfered transmission pod for mid-battle jackpots, boss breaches, bridge welds & low-HP alerts

const CODEC_STYLE_ID = 'artery-dialogue-console-css';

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

.artery-codec-skip {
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
}
.artery-codec-skip:hover {
  background: rgba(250, 204, 21, 0.18);
  border-color: #fde047;
}
.artery-codec-skip:focus-visible,
.artery-choice-blade:focus-visible,
.artery-codec-nextbtn:focus-visible {
  outline: none;
  box-shadow: inset 0 0 0 2px #fef9c3, inset 0 0 0 4px #090b0e !important;
}

.artery-codec-stage {
  display: grid;
  grid-template-columns: 114px minmax(0, 1fr) 114px;
  gap: 14px;
  height: 146px;
  align-items: stretch;
}

.artery-portrait-bay {
  position: relative;
  display: flex;
  flex-direction: column;
  height: 146px;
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
  transition: height 55ms linear;
}
.artery-portrait-bay[data-faction="demon"] .artery-vu-bars span { background: #f87171; }
.artery-portrait-bay[data-faction="occult"] .artery-vu-bars span { background: #e879f9; }

.artery-codec-dialog {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  height: 146px;
  box-sizing: border-box;
  overflow: hidden;
  background: rgba(3, 6, 10, 0.86);
  border: 1px solid rgba(203, 213, 225, 0.20);
  clip-path: polygon(10px 0, calc(100% - 10px) 0, 100% 10px, 100% calc(100% - 10px), calc(100% - 10px) 100%, 10px 100%, 0 calc(100% - 10px), 0 10px);
  padding: 9px 14px;
  cursor: pointer;
}

.artery-speaker-head {
  flex-shrink: 0;
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
  height: 20px;
  margin-bottom: 4px;
}
.artery-speaker-name {
  font-size: 14px;
  font-weight: 700;
  letter-spacing: 0.07em;
  text-transform: uppercase;
  color: #fde047;
}
.artery-codec-plate[data-faction="army"] .artery-speaker-name { color: #86efac; }
.artery-codec-plate[data-faction="demon"] .artery-speaker-name { color: #fca5a5; }
.artery-codec-plate[data-faction="occult"] .artery-speaker-name { color: #f5d0fe; }

.artery-speaker-role {
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.09em;
  text-transform: uppercase;
  color: #94a3b8;
}

.artery-dialogue-line {
  flex-shrink: 0;
  height: 64px;
  overflow: hidden;
  font-family: var(--font-sans, "Inter", system-ui, sans-serif);
  font-size: clamp(13.5px, 1.38vw, 15.5px);
  font-weight: 600;
  line-height: 1.38;
  color: #f8fafc;
  letter-spacing: 0.01em;
}
.artery-line-ghost {
  visibility: hidden;
}

.artery-codec-footer {
  flex-shrink: 0;
  height: 36px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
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
  margin-left: auto;
  appearance: none;
  border: 1px solid rgba(250, 204, 21, 0.62);
  background: linear-gradient(180deg, rgba(250, 204, 21, 0.24) 0%, rgba(161, 98, 7, 0.28) 100%);
  color: #fef08a;
  font-family: var(--font-display, "Chakra Petch", system-ui, sans-serif);
  font-size: 11.5px;
  font-weight: 700;
  letter-spacing: 0.09em;
  text-transform: uppercase;
  padding: 5px 13px;
  cursor: pointer;
  border-radius: 2px;
  clip-path: polygon(7px 0, calc(100% - 7px) 0, 100% 7px, 100% calc(100% - 7px), calc(100% - 7px) 100%, 7px 100%, 0 calc(100% - 7px), 0 7px);
}
.artery-codec-nextbtn:hover {
  background: rgba(250, 204, 21, 0.34);
}

.artery-choices-stack {
  display: flex;
  flex: 1;
  min-width: 0;
  gap: 8px;
  height: 36px;
  margin: 0;
}
.artery-choices-stack[hidden] {
  display: none !important;
}

.artery-choice-blade {
  appearance: none;
  flex: 1;
  min-width: 0;
  height: 36px;
  box-sizing: border-box;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 7px;
  text-align: left;
  padding: 0 11px 0 8px;
  border: 1.5px solid rgba(250, 204, 21, 0.72);
  background: linear-gradient(180deg, #272214 0%, #14120b 100%);
  color: #fef9c3;
  font-family: var(--font-display, "Chakra Petch", system-ui, sans-serif);
  cursor: pointer;
  border-radius: 2px;
  clip-path: polygon(8px 0, calc(100% - 10px) 0, 100% 50%, calc(100% - 10px) 100%, 0 100%, 0 8px);
  transition: transform 120ms ease, background 120ms ease, border-color 120ms ease;
}
.artery-choice-blade:hover {
  transform: translate3d(2px, -1px, 0);
  background: linear-gradient(180deg, #3b3116 0%, #1e190d 100%);
  border-color: #fef08a;
}
.artery-choice-key {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  background: #facc15;
  color: #090b0e;
  font-size: 11.5px;
  font-weight: 700;
  flex-shrink: 0;
  clip-path: polygon(4px 0, calc(100% - 4px) 0, 100% 4px, 100% calc(100% - 4px), calc(100% - 4px) 100%, 4px 100%, 0 calc(100% - 4px), 0 4px);
}
.artery-choice-text {
  flex: 1;
  min-width: 0;
  font-size: 11px;
  font-weight: 700;
  line-height: 1.14;
  color: #f8fafc;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  white-space: normal;
}
.artery-choice-tag {
  padding: 3px 7px;
  background: rgba(34, 197, 94, 0.20);
  border: 1px solid rgba(74, 222, 128, 0.60);
  color: #86efac;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.07em;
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
  width: min(390px, calc(100vw - 28px));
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
    gap: 9px;
    height: 150px;
  }
  .artery-portrait-bay,
  .artery-codec-dialog {
    height: 150px;
  }
  .artery-portrait-bay.bay-right {
    display: none;
  }
  .artery-codec-loc,
  .artery-choice-tag {
    display: none;
  }
  .artery-bark-pod {
    top: 66px;
    left: 8px;
    width: calc(100vw - 16px);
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

/**
 * WebAudio synthesizer / player for Bloodlang-generated 22,050 Hz Codec Voice Blip PCM buffers
 * (with automatic procedural WebAudio oscillator fallback if WASM PCM buffers aren't passed).
 */
export class ArteryCodecVoiceSynth {
  constructor(codecPcmBuffers = null, isMutedFn = () => false) {
    this.rawPcm = codecPcmBuffers; // Array of 5 Float32Arrays (22050 Hz) from Bloodlang WASM
    this.isMutedFn = isMutedFn;
    this.ctx = null;
    this.buffers = [];
    this.lastBlipMs = 0;
  }

  _ensureCtx() {
    if (this.isMutedFn()) return null;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      if (Array.isArray(this.rawPcm)) {
        for (const pcm of this.rawPcm) {
          if (!pcm || !pcm.length) continue;
          const b = this.ctx.createBuffer(1, pcm.length, 22050);
          b.getChannelData(0).set(pcm);
          this.buffers.push(b);
        }
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  playSquelch(gainVal = 0.09) {
    const ctx = this._ensureCtx();
    if (!ctx) return;
    const filt = ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.value = 1380;
    filt.Q.value = 1.4;
    if (this.buffers[4]) {
      const src = ctx.createBufferSource();
      src.buffer = this.buffers[4];
      const g = ctx.createGain();
      g.gain.value = gainVal * 0.72;
      src.connect(filt).connect(g).connect(ctx.destination);
      src.start();
      return;
    }
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(640, now);
    osc.frequency.setValueAtTime(880, now + 0.030);
    g.gain.setValueAtTime(gainVal * 0.42, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.068);
    osc.connect(filt).connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.072);
  }

  playCharBlip(voiceId = 0, charCode = 65, gainVal = 0.085) {
    const nowMs = performance.now();
    const minGap = voiceId === 2 ? 60 : 48;
    if (nowMs - this.lastBlipMs < minGap) return;
    this.lastBlipMs = nowMs;

    const ctx = this._ensureCtx();
    if (!ctx) return;

    // Warm low-pass military radio filter so codec voice blips never pierce or buzz harshly
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = voiceId === 3 ? 1750 : 1280;

    // Deterministic vowel/letter pitch contour so spoken lines sound expressive instead of monotone!
    const pitchJitter = 0.94 + ((charCode * 17) % 19) * 0.0065;
    const buf = this.buffers[voiceId];
    if (buf) {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.value = pitchJitter;
      const g = ctx.createGain();
      g.gain.value = gainVal * 0.68;
      src.connect(lp).connect(g).connect(ctx.destination);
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
    g.gain.setValueAtTime(gainVal * 0.42, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.054);
    osc.connect(lp).connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.056);
  }
}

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
    this.voiceSynth = new ArteryCodecVoiceSynth(codecPcmBuffers, isMuted);

    this.seenScenes = new Set();
    this.seenBarks = new Set();
    this.flags = new Set();
    this.activeScene = null;
    this.activeNode = null;
    this.nodeMap = new Map();
    this.fullText = '';
    this.charCursor = 0;
    this.charAccumMs = 0;
    this.pauseHoldMs = 0;
    this.typingDone = true;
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
            </div>
            <button type="button" class="artery-codec-skip" id="ac-skip-btn" title="Skip Transmission (Esc)">
              SKIP ▸▸
            </button>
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

  isSceneOpen() {
    return Boolean(this.activeScene);
  }

  getActiveSpeakerId() {
    return this.activeScene && this.activeNode ? (this.activeNode.speaker || null) : null;
  }

  isSpeaking() {
    return Boolean(this.activeScene && this.activeNode && !this.typingDone);
  }

  closeImmediate() {
    this._hideBarkImmediate();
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
    this.voiceSynth.playSquelch(0.16);

    // Pre-populate left & right portrait bays from first two distinct sides in scene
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
    if (n.setFlag) this.flags.add(n.setFlag);

    const sp = this.pack.speakers[n.speaker];
    const listener = n.listener ? this.pack.speakers[n.listener] : null;
    const isMobile = window.innerWidth <= 680;

    if (sp) {
      this.plateEl.dataset.faction = sp.faction || 'army';
      this.speakerNameEl.textContent = sp.name;
      this.speakerRoleEl.textContent = `${sp.role} · ${sp.freq}`;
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
    this._resetVuBars();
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
    this.voiceSynth.playSquelch(0.11);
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
    this.voiceSynth.playSquelch(0.18);
    if (ch.setFlag) this.flags.add(ch.setFlag);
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
    if (!this.effectAppliedInScene && this.activeScene.defaultEffectCode && this.onEffect) {
      this.onEffect(this.activeScene.defaultEffectCode, this.activeScene.defaultEffectLabel || '');
    }
    this.voiceSynth.playSquelch(0.12);
    this._finishScene();
  }

  _finishScene() {
    const doneCb = this.onSceneDone;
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
    this.activeBark = { bk, sp, blipTicks: 5, blipAccum: 0 };
    this.barkTimerMs = bk.durationMs || 3900;
    this.barkCooldownMs = bk.cooldownMs || 6200;

    this.barkEl.dataset.faction = sp.faction || 'army';
    this.barkFaceEl.style.backgroundImage = `url("${this.pack.portraitAtlas}")`;
    this.barkFaceEl.style.backgroundPosition = `${sp.atlasPos} 50%`;
    this.barkWhoEl.textContent = sp.name;
    this.barkFreqEl.textContent = sp.freq || 'CH 97.4';
    this.barkTxtEl.textContent = bk.text;
    this.barkEl.hidden = false;
    requestAnimationFrame(() => this.barkEl.classList.add('is-live'));
    this.voiceSynth.playSquelch(0.11);
    return true;
  }

  _hideBarkImmediate() {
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
      if (this.activeBark.blipTicks > 0) {
        this.activeBark.blipAccum += dtMs;
        if (this.activeBark.blipAccum >= 62) {
          this.activeBark.blipAccum = 0;
          this.activeBark.blipTicks--;
          this.voiceSynth.playCharBlip(this.activeBark.sp.voiceId, 68 + this.activeBark.blipTicks * 5, 0.11);
        }
      }
      if (this.barkTimerMs <= 0) {
        this._hideBarkImmediate();
      }
    }

    if (!this.activeScene || !this.activeNode || this.typingDone) return;

    const sp = this.pack.speakers[this.activeNode.speaker];
    const activeVu = (window.innerWidth <= 680 || sp?.side === 'left') ? this.vuLeft : this.vuRight;
    for (let i = 0; i < activeVu.length; i++) {
      const h = 2 + Math.round(Math.abs(Math.sin(this.vuPhase + i * 1.15)) * 8);
      activeVu[i].style.height = `${h}px`;
    }

    if (this.pauseHoldMs > 0) {
      this.pauseHoldMs -= dtMs;
      return;
    }

    this.charAccumMs += dtMs;
    const msPerChar = 18.5; // ~54 chars/sec crisp arcade codec cadence
    while (this.charAccumMs >= msPerChar && this.charCursor < this.fullText.length) {
      this.charAccumMs -= msPerChar;
      const ch = this.fullText[this.charCursor];
      const code = this.fullText.charCodeAt(this.charCursor);
      this.charCursor++;
      this.lineRevEl.textContent = this.fullText.slice(0, this.charCursor);
      this.lineGhostEl.textContent = this.fullText.slice(this.charCursor);

      if (ch !== ' ' && (this.charCursor % 2 === 1)) {
        this.voiceSynth.playCharBlip(sp ? sp.voiceId : 0, code, 0.14);
      }

      if (ch === '.' || ch === '!' || ch === '?') {
        const nextCh = this.fullText[this.charCursor];
        if (nextCh === ' ') {
          this.pauseHoldMs = 175;
          break;
        }
      } else if (ch === ',' || ch === '—') {
        this.pauseHoldMs = 85;
        break;
      }
    }

    if (this.charCursor >= this.fullText.length) {
      this._onTypingFinished();
    }
  }
}
