// Artery Game Audio Director (`artery-audio.js`)
// Powered by vendored Howler.js v2.2.4 (`howler.core` + `howler.spatial`) + `artery-sfx-pack` dual-codec
// studio-foley audio sprite sheets (`sfx-atlas.webm` Opus + `sfx-atlas.mp3` Safari/iOS fallback).
//
// Features:
//   - Round-robin multi-variant foley pools (zero robotic machine-gun repetition)
//   - Camera-relative spatial stereo panning + off-screen distance rolloff
//   - Per-category polyphony & voice-rate throttling (clean mix during 30-unit bridge clashes)
//   - WebAudio Master Bus DynamicsCompressorNode (-14 dB, 5:1) so stacked explosions punch without clipping
//   - Seamless equal-power crossfaded war-zone ambience loop with event ducking & tab-visibility auto-pause

import { Howl, Howler } from './howler.js';
import { SFX_VERSION, SFX_SPRITES, HAS_AMBIENCE_LOOP } from './sfx-sprites.js';

export const FOLEY_POOLS = {
  rifle: ['rifle_1', 'rifle_2', 'rifle_3'],
  tank_cannon: ['tank_cannon_1', 'tank_cannon_2'],
  explode_he: ['explode_he_1', 'explode_siege_3'],
  demon_axe: ['demon_axe_1', 'demon_axe_2'],
};

const MIN_GAP_MS = {
  rifle: 54,
  autocannon: 80,
  cannon: 92,
  explosion: 70,
  airstrike: 170,
  melee: 66,
  siege: 220,
  reel_tick: 42,
  reel_stop: 50,
  slot: 35,
  ui: 26,
};

const BASE_AMBIENCE_VOL = 0.16;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export class ArteryAudioDirector {
  constructor() {
    this.muted = false;
    this.sfxHowl = null;
    this.ambienceHowl = null;
    this.ambienceId = null;
    this.voHowls = new Map();
    this.activeVoHowl = null;
    this.activeVoId = null;
    this.combatGainScale = 1.0;
    this._compressorWired = false;
    this._unlockedByUser = false;
    this._lastPlayMs = new Map();
    this._lastPoolChoice = new Map();
    this._duckTimer = null;

    document.addEventListener('visibilitychange', () => {
      if (!this.ambienceHowl || this.ambienceId === null) return;
      if (document.hidden) {
        if (this.ambienceHowl.playing(this.ambienceId)) {
          this.ambienceHowl.pause(this.ambienceId);
        }
      } else if (this._unlockedByUser && !this.muted && !this.ambienceHowl.playing(this.ambienceId)) {
        this.ambienceHowl.play(this.ambienceId);
      }
    });
  }

  // Call after initial LCP & 3D scene load so audio sprite bytes never compete with Frame-1 paint
  init(basePath = './assets/audio') {
    if (this.sfxHowl) return;

    this.sfxHowl = new Howl({
      src: [
        `${basePath}/sfx-atlas.webm?v=${SFX_VERSION}`,
        `${basePath}/sfx-atlas.mp3?v=${SFX_VERSION}`,
      ],
      sprite: SFX_SPRITES,
      pool: 28,
      // Non-zero default stereo keeps Howler's StereoPannerNode permanently attached across pool resets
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

    this._wireMasterCompressor();
  }

  _wireMasterCompressor() {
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

      master.disconnect();
      master.connect(comp);
      comp.connect(ctx.destination);
      this._compressorWired = true;
    } catch (_) {
      // Safe fallback: leave Howler.masterGain directly connected to ctx.destination
    }
  }

  unlock() {
    this._unlockedByUser = true;
    if (!this.sfxHowl) this.init();
    if (Howler.ctx && Howler.ctx.state === 'suspended') {
      Howler.ctx.resume().catch(() => {});
    }
    this._wireMasterCompressor();

    if (this.ambienceHowl && !this.muted && !document.hidden) {
      if (this.ambienceId === null) {
        this.ambienceId = this.ambienceHowl.play();
      } else if (!this.ambienceHowl.playing(this.ambienceId)) {
        this.ambienceHowl.play(this.ambienceId);
      }
    }
  }

  setMuted(nextMuted) {
    this.muted = Boolean(nextMuted);
    Howler.mute(this.muted);
    if (!this.muted && this._unlockedByUser && this.ambienceHowl && !document.hidden) {
      if (this.ambienceId === null) {
        this.ambienceId = this.ambienceHowl.play();
      } else if (!this.ambienceHowl.playing(this.ambienceId)) {
        this.ambienceHowl.play(this.ambienceId);
      }
    }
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

  // Play centered tactile UI / Slot Machine / Stinger cue
  playUi(poolOrCue, opts = {}) {
    if (this.muted || !this.sfxHowl) return null;
    const throttleKey = opts.category || (typeof poolOrCue === 'string' ? poolOrCue : 'ui');
    if (!this._allowThrottle(throttleKey, opts.minGapMs)) return null;

    const cue = this._pickCue(poolOrCue);
    if (!SFX_SPRITES[cue]) return null;

    const baseRate = opts.rate ?? 1.0;
    const jitter = opts.jitter ?? 0.04;
    const rate = clamp(baseRate * (1 + (Math.random() - 0.5) * jitter), 0.65, 1.55);
    const vol = clamp(opts.volume ?? 0.75, 0.02, 1.0);
    const pan = clamp(opts.pan ?? 0.0001, -0.85, 0.85) || 0.0001;

    const id = this.sfxHowl.play(cue);
    if (id === null) return null;
    this.sfxHowl.volume(vol, id);
    this.sfxHowl.rate(rate, id);
    this.sfxHowl.stereo(pan, id);
    return id;
  }

  // Play camera-anchored 3D battlefield foley (stereo pan + off-screen distance attenuation)
  playSpatial(poolOrCue, worldX, camPanX, visibleHalfSpanX, opts = {}) {
    if (this.muted || !this.sfxHowl) return null;
    const throttleKey = opts.category || (typeof poolOrCue === 'string' ? poolOrCue : 'rifle');
    if (!this._allowThrottle(throttleKey, opts.minGapMs)) return null;

    const cue = this._pickCue(poolOrCue);
    if (!SFX_SPRITES[cue]) return null;

    const halfSpan = Math.max(5.5, (visibleHalfSpanX || 10.5) * 1.15);
    const rel = (worldX - (camPanX || 0)) / halfSpan;
    const absRel = Math.abs(rel);

    // Off-screen combat smoothly attenuates with distance instead of cutting off or blasting full volume
    const distGain = absRel <= 1.0 ? 1.0 : Math.max(0.24, 1.0 / (1.0 + (absRel - 1.0) * 0.85));
    const vol = clamp((opts.volume ?? 0.72) * distGain * this.combatGainScale, 0.02, 1.0);
    if (vol < 0.04) return null;

    const pan = clamp(rel, -0.82, 0.82) || 0.0001;
    const baseRate = opts.rate ?? 1.0;
    const jitter = opts.jitter ?? 0.09;
    const rate = clamp(baseRate * (1 + (Math.random() - 0.5) * jitter), 0.68, 1.45);

    const id = this.sfxHowl.play(cue);
    if (id === null) return null;
    this.sfxHowl.volume(vol, id);
    this.sfxHowl.rate(rate, id);
    this.sfxHowl.stereo(pan, id);
    return id;
  }

  duckAmbience(duckVol = 0.05, holdMs = 1350) {
    if (!this.ambienceHowl || this.ambienceId === null || this.muted) return;
    if (this._duckTimer) clearTimeout(this._duckTimer);
    this.ambienceHowl.fade(this.ambienceHowl.volume(), duckVol, 90, this.ambienceId);
    this._duckTimer = setTimeout(() => {
      this._duckTimer = null;
      if (this.ambienceHowl && this.ambienceId !== null && !this.muted) {
        this.ambienceHowl.fade(duckVol, BASE_AMBIENCE_VOL, 650, this.ambienceId);
      }
    }, holdMs);
  }

  // Stream & play a dual-codec voiced cutscene (`intro`, `stage2`, `bridge_locked`, `stage3`, `victory`, `gameover`)
  // Automatically ducks background combat gunfire & ambience so General Vance's voice cuts through crystal-clear!
  playVoiceScene(sceneId, version = '1', onEnded = null) {
    this.unlock();
    this.stopVoiceScene();

    let howl = this.voHowls.get(sceneId);
    if (!howl) {
      howl = new Howl({
        src: [
          `./assets/audio/vo/${sceneId}.webm?v=${version}`,
          `./assets/audio/vo/${sceneId}.mp3?v=${version}`,
        ],
        volume: 1.0,
        preload: true,
      });
      this.voHowls.set(sceneId, howl);
    }

    this.combatGainScale = 0.28;
    this.duckAmbience(0.05, 22000);

    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      if (this.activeVoHowl === howl) {
        this.activeVoHowl = null;
        this.activeVoId = null;
        this.combatGainScale = 1.0;
        this.duckAmbience(0.12, 200);
      }
      if (typeof onEnded === 'function') onEnded();
    };

    howl.off('end');
    howl.off('loaderror');
    howl.off('playerror');
    howl.once('end', finish);
    howl.once('loaderror', finish);
    howl.once('playerror', finish);

    this.activeVoHowl = howl;
    this.activeVoId = howl.play();
    return howl;
  }

  getVoiceSeekMs() {
    if (!this.activeVoHowl || this.activeVoId === null) return null;
    if (!this.activeVoHowl.playing(this.activeVoId)) return null;
    const sec = this.activeVoHowl.seek(this.activeVoId);
    return typeof sec === 'number' && !Number.isNaN(sec) ? sec * 1000 : null;
  }

  stopVoiceScene() {
    if (this.activeVoHowl) {
      try {
        this.activeVoHowl.off('end');
        this.activeVoHowl.stop();
      } catch (_) {}
      this.activeVoHowl = null;
      this.activeVoId = null;
    }
    this.combatGainScale = 1.0;
  }
}
