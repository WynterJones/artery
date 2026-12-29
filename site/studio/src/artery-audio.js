// Artery Engine — Studio-Foley Spatial Game Audio Director (`artery-audio.js`)
// Powered by vendored Howler.js v2.2.4 + `artery-sfx-pack` dual-codec studio-foley sprite sheets
// (`sfx-atlas.webm` Opus + `sfx-atlas.mp3` Safari/iOS fallback) & `ambience-loop`.
//
// Features:
//   - Round-robin multi-variant foley pools (zero robotic machine-gun repetition)
//   - Camera-relative 3D spatial stereo panning + off-screen distance rolloff
//   - Per-category polyphony & voice-rate throttling for clean mix clarity
//   - WebAudio Master Bus DynamicsCompressorNode (-14 dB, 5:1) + real-time AnalyserNode waveform tap
//   - Seamless war-zone ambience bed with explosion ducking, toggle & tab-visibility auto-pause

import { Howl, Howler } from './howler.js?v=cdd77fabb8';
import { SFX_VERSION, SFX_SPRITES, HAS_AMBIENCE_LOOP } from './sfx-sprites.js?v=cdd77fabb8';

export const FOLEY_POOLS = {
  rifle: ['rifle_1', 'rifle_2', 'rifle_3'],
  tank_cannon: ['tank_cannon_1', 'tank_cannon_2'],
  explode_he: ['explode_he_1', 'explode_siege_3'],
  demon_axe: ['demon_axe_1', 'demon_axe_2'],
};

const MIN_GAP_MS = {
  rifle: 54,
  autocannon: 78,
  cannon: 90,
  explosion: 68,
  airstrike: 165,
  melee: 64,
  roar: 240,
  ui: 26,
  preview: 0,
};

const BASE_AMBIENCE_VOL = 0.14;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export class ArteryAudioDirector {
  constructor() {
    this.muted = false;
    this.ambienceEnabled = true;
    this.sfxHowl = null;
    this.ambienceHowl = null;
    this.ambienceId = null;
    this.combatGainScale = 1.0;
    this._compressorWired = false;
    this._analyser = null;
    this._waveBuf = new Float32Array(256);
    this._unlockedByUser = false;
    this._lastPlayMs = new Map();
    this._lastPoolChoice = new Map();
    this._duckTimer = null;
    this._previewLoopTimer = null;
    this._activePreviewId = null;

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.stopPreviewLoop();
        if (this.ambienceHowl && this.ambienceId !== null && this.ambienceHowl.playing(this.ambienceId)) {
          this.ambienceHowl.pause(this.ambienceId);
        }
      } else if (this._unlockedByUser && !this.muted && this.ambienceEnabled && this.ambienceHowl) {
        if (this.ambienceId !== null && !this.ambienceHowl.playing(this.ambienceId)) {
          this.ambienceHowl.play(this.ambienceId);
        }
      }
    });
  }

  init(basePath = './assets/audio') {
    if (this.sfxHowl) return;

    this.sfxHowl = new Howl({
      src: [
        `${basePath}/sfx-atlas.webm?v=${SFX_VERSION}`,
        `${basePath}/sfx-atlas.mp3?v=${SFX_VERSION}`,
      ],
      sprite: SFX_SPRITES,
      pool: 28,
      stereo: 0.0001,
      volume: 0.94,
      preload: true,
    });

    if (HAS_AMBIENCE_LOOP) {
      this.ambienceHowl = new Howl({
        src: [
          `${basePath}/ambience-loop.webm?v=${SFX_VERSION}`,
          `${basePath}/ambience-loop.mp3?v=${SFX_VERSION}`,
        ],
        loop: true,
        volume: BASE_AMBIENCE_VOL,
        preload: true,
      });
    }

    this._wireMasterBus();
  }

  _wireMasterBus() {
    if (this._compressorWired) return;
    const ctx = Howler.ctx;
    const master = Howler.masterGain;
    if (!ctx || !master || typeof ctx.createDynamicsCompressor !== 'function') return;
    try {
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.setValueAtTime(-14, ctx.currentTime);
      comp.knee.setValueAtTime(18, ctx.currentTime);
      comp.ratio.setValueAtTime(5.0, ctx.currentTime);
      comp.attack.setValueAtTime(0.003, ctx.currentTime);
      comp.release.setValueAtTime(0.18, ctx.currentTime);

      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.72;

      master.disconnect();
      master.connect(comp);
      comp.connect(analyser);
      analyser.connect(ctx.destination);
      this._analyser = analyser;
      this._compressorWired = true;
    } catch (_) {
      // Fallback: leave Howler.masterGain directly connected
    }
  }

  unlock() {
    this._unlockedByUser = true;
    if (!this.sfxHowl) this.init();
    if (Howler.ctx && Howler.ctx.state === 'suspended') {
      Howler.ctx.resume().catch(() => {});
    }
    this._wireMasterBus();
    this._syncAmbiencePlayback();
  }

  _syncAmbiencePlayback() {
    if (!this.ambienceHowl) return;
    const shouldPlay = this._unlockedByUser && !this.muted && this.ambienceEnabled && !document.hidden;
    if (shouldPlay) {
      if (this.ambienceId === null) {
        this.ambienceId = this.ambienceHowl.play();
      } else if (!this.ambienceHowl.playing(this.ambienceId)) {
        this.ambienceHowl.play(this.ambienceId);
      }
    } else if (this.ambienceId !== null && this.ambienceHowl.playing(this.ambienceId)) {
      this.ambienceHowl.pause(this.ambienceId);
    }
  }

  setAmbienceEnabled(on) {
    this.ambienceEnabled = Boolean(on);
    this._syncAmbiencePlayback();
  }

  setMuted(nextMuted) {
    this.muted = Boolean(nextMuted);
    Howler.mute(this.muted);
    if (this.muted) this.stopPreviewLoop();
    this._syncAmbiencePlayback();
  }

  _pickCue(poolOrCue) {
    const list = Array.isArray(poolOrCue) ? poolOrCue : FOLEY_POOLS[poolOrCue];
    if (!list) return poolOrCue;
    if (list.length === 1) return list[0];
    const key = Array.isArray(poolOrCue) ? list.join('|') : poolOrCue;
    const prev = this._lastPoolChoice.get(key);
    let pick = list[Math.floor(Math.random() * list.length)];
    if (pick === prev) {
      const idx = list.indexOf(pick);
      pick = list[(idx + 1 + Math.floor(Math.random() * (list.length - 1))) % list.length];
    }
    this._lastPoolChoice.set(key, pick);
    return pick;
  }

  _allowThrottle(throttleKey, customGapMs) {
    const gap = customGapMs !== undefined ? customGapMs : (MIN_GAP_MS[throttleKey] ?? 35);
    if (gap <= 0) return true;
    const now = performance.now();
    const last = this._lastPlayMs.get(throttleKey) || 0;
    if (now - last < gap) return false;
    this._lastPlayMs.set(throttleKey, now);
    return true;
  }

  playUi(poolOrCue, opts = {}) {
    if (this.muted) return null;
    if (!this.sfxHowl) this.init();
    const throttleKey = opts.category || (typeof poolOrCue === 'string' ? poolOrCue : 'ui');
    if (!this._allowThrottle(throttleKey, opts.minGapMs)) return null;

    const cue = this._pickCue(poolOrCue);
    if (!SFX_SPRITES[cue]) return null;

    const baseRate = opts.rate ?? 1.0;
    const jitter = opts.jitter ?? 0.04;
    const rate = clamp(baseRate * (1 + (Math.random() - 0.5) * jitter), 0.58, 1.55);
    const vol = clamp(opts.volume ?? 0.72, 0.02, 1.0);
    const pan = clamp(opts.pan ?? 0.0001, -0.88, 0.88) || 0.0001;

    const id = this.sfxHowl.play(cue);
    if (id === null) return null;
    this.sfxHowl.volume(vol, id);
    this.sfxHowl.rate(rate, id);
    this.sfxHowl.stereo(pan, id);
    return id;
  }

  playSpatial(poolOrCue, worldX, camCenterX = 0, visibleHalfSpanX = 13.0, opts = {}) {
    if (this.muted) return null;
    if (!this.sfxHowl) this.init();
    const throttleKey = opts.category || (typeof poolOrCue === 'string' ? poolOrCue : 'rifle');
    if (!this._allowThrottle(throttleKey, opts.minGapMs)) return null;

    const cue = this._pickCue(poolOrCue);
    if (!SFX_SPRITES[cue]) return null;

    const halfSpan = Math.max(6.5, (visibleHalfSpanX || 13.0) * 1.15);
    const rel = (worldX - (camCenterX || 0)) / halfSpan;
    const absRel = Math.abs(rel);
    const distGain = absRel <= 1.0 ? 1.0 : Math.max(0.24, 1.0 / (1.0 + (absRel - 1.0) * 0.85));
    const vol = clamp((opts.volume ?? 0.72) * distGain * this.combatGainScale, 0.02, 1.0);
    if (vol < 0.035) return null;

    const pan = clamp(rel, -0.82, 0.82) || 0.0001;
    const baseRate = opts.rate ?? 1.0;
    const jitter = opts.jitter ?? 0.08;
    const rate = clamp(baseRate * (1 + (Math.random() - 0.5) * jitter), 0.62, 1.45);

    const id = this.sfxHowl.play(cue);
    if (id === null) return null;
    this.sfxHowl.volume(vol, id);
    this.sfxHowl.rate(rate, id);
    this.sfxHowl.stereo(pan, id);
    return id;
  }

  duckAmbience(duckVol = 0.045, holdMs = 1200) {
    if (!this.ambienceHowl || this.ambienceId === null || this.muted || !this.ambienceEnabled) return;
    if (this._duckTimer) clearTimeout(this._duckTimer);
    this.ambienceHowl.fade(this.ambienceHowl.volume(), duckVol, 85, this.ambienceId);
    this._duckTimer = setTimeout(() => {
      this._duckTimer = null;
      if (this.ambienceHowl && this.ambienceId !== null && !this.muted && this.ambienceEnabled) {
        this.ambienceHowl.fade(duckVol, BASE_AMBIENCE_VOL, 620, this.ambienceId);
      }
    }, holdMs);
  }

  stopPreviewLoop() {
    if (this._previewLoopTimer) {
      clearTimeout(this._previewLoopTimer);
      this._previewLoopTimer = null;
    }
    if (this._activePreviewId !== null && this.sfxHowl) {
      this.sfxHowl.stop(this._activePreviewId);
      this._activePreviewId = null;
    }
  }

  playStudioPreview(poolOrCue, { volume = 0.78, rate = 1.0, pan = 0.0, loop = false } = {}) {
    this.unlock();
    this.stopPreviewLoop();

    const triggerOnce = () => {
      const cue = this._pickCue(poolOrCue);
      const sprite = SFX_SPRITES[cue];
      if (!sprite || !this.sfxHowl) return;
      const id = this.sfxHowl.play(cue);
      this._activePreviewId = id;
      if (id !== null) {
        this.sfxHowl.volume(clamp(volume, 0.04, 1.0), id);
        this.sfxHowl.rate(clamp(rate, 0.58, 1.55), id);
        this.sfxHowl.stereo(clamp(pan, -0.88, 0.88) || 0.0001, id);
      }
      if (loop) {
        const durMs = Math.max(180, Math.round((sprite[1] || 500) / Math.max(0.58, rate)) + 95);
        this._previewLoopTimer = setTimeout(triggerOnce, durMs);
      }
    };
    triggerOnce();
  }

  readLiveWaveform() {
    if (this._analyser && typeof this._analyser.getFloatTimeDomainData === 'function') {
      this._analyser.getFloatTimeDomainData(this._waveBuf);
      return this._waveBuf;
    }
    this._waveBuf.fill(0);
    return this._waveBuf;
  }
}
