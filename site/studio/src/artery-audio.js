// Artery Engine SDK — Studio-Foley Spatial Game Audio & Voice Cutscene Director (`artery-audio.js`)
// Unified single-source SDK module shared across Artery Studio & every Artery game (`artery-sdk sync`).
// Powered by vendored Howler.js v2.2.4 + `artery-sfx-pack` dual-codec studio-foley sprite sheets
// (`sfx-atlas.webm` Opus + `sfx-atlas.mp3` Safari/iOS fallback), `ambience-loop`, and streamed cutscene VO.

import { Howl, Howler } from './howler.js?v=5d37b85ff4';
import { SFX_VERSION, SFX_SPRITES, HAS_AMBIENCE_LOOP } from './sfx-sprites.js?v=5d37b85ff4';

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
  siege: 220,
  threat: 90,
  reel_tick: 42,
  reel_stop: 50,
  slot: 35,
  ui: 26,
  preview: 0,
};

const BASE_AMBIENCE_VOL = 0.14;

let _fallbackAudioCtx = null;
export function getAudioContext() {
  if (Howler && Howler.ctx) return Howler.ctx;
  if (_fallbackAudioCtx) return _fallbackAudioCtx;
  if (typeof window !== 'undefined') {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC) _fallbackAudioCtx = new AC();
  }
  return _fallbackAudioCtx;
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

// Where a sound sits for someone standing at `ear` and looking along ear.yaw. Yaw zero faces -Z and
// grows to the right, like artery-fps.js. `angle` is 0 straight ahead, positive to the right.
export function placeSound(ear, source, { near = 2.5, far = 28 } = {}) {
  const dx = source.x - ear.x, dz = source.z - ear.z;
  const distance = Math.hypot(dx, dz);
  const right = dx * Math.cos(ear.yaw) + dz * Math.sin(ear.yaw);
  const ahead = dx * Math.sin(ear.yaw) - dz * Math.cos(ear.yaw);
  const angle = distance ? Math.atan2(right, ahead) : 0;
  // Something right beside you is in both ears
  const width = Math.min(1, distance / 1.2);
  const behind = Math.max(0, -Math.cos(angle)) * width;
  const fall = distance <= near ? 1 : near / (near + (distance - near) * 0.75);
  const edge = clamp((far - distance) / (far * 0.2), 0, 1);
  return { distance, angle, pan: Math.sin(angle) * width * 0.82, gain: fall * edge * (1 - 0.2 * behind) };
}

export class ArteryAudioDirector {
  constructor() {
    this.muted = false;
    this.ambienceEnabled = true;
    this.sfxHowl = null;
    this.ambienceHowl = null;
    this.ambienceId = null;
    this.voHowls = new Map();
    this.activeVoHowl = null;
    this.activeVoId = null;
    this.combatGainScale = 1.0;
    this.ear = { x: 0, z: 0, yaw: 0 };
    // Called for every threat, heard or not: { id, angle, distance, seconds }. Draw a marker with it.
    this.onThreat = null;
    this._ducks = new Map();
    this._ambienceScale = 1;
    this._effectScale = 1;
    this._basePath = './assets/audio';
    this._compressorWired = false;
    this._analyser = null;
    this._waveBuf = new Float32Array(256);
    this._unlockedByUser = false;
    this._lastPlayMs = new Map();
    this._lastPoolChoice = new Map();
    this._duckTimer = null;
    this._previewLoopTimer = null;
    this._activePreviewId = null;

    if (typeof document !== 'undefined') {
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
  }

  init(basePath = './assets/audio') {
    this._basePath = basePath;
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

  getAudioContext() {
    return Howler.ctx || null;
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
    if (!this.sfxHowl) this.init(this._basePath);
    if (Howler.ctx && Howler.ctx.state === 'suspended') {
      Howler.ctx.resume().catch(() => {});
    }
    this._wireMasterBus();
    this._syncAmbiencePlayback();
  }

  _syncAmbiencePlayback() {
    if (!this.ambienceHowl) return;
    const hidden = typeof document !== 'undefined' && document.hidden;
    const shouldPlay = this._unlockedByUser && !this.muted && this.ambienceEnabled && !hidden;
    if (shouldPlay) {
      if (this.ambienceId === null) {
        this.ambienceId = this.ambienceHowl.play();
        this._fadeAmbience(0);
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
    const last = this._lastPlayMs.get(throttleKey) ?? -Infinity;
    if (now - last < gap) return false;
    this._lastPlayMs.set(throttleKey, now);
    return true;
  }

  playUi(poolOrCue, opts = {}) {
    if (this.muted) return null;
    if (!this.sfxHowl) this.init(this._basePath);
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
    if (!this.sfxHowl) this.init(this._basePath);
    const throttleKey = opts.category || (typeof poolOrCue === 'string' ? poolOrCue : 'rifle');
    if (!this._allowThrottle(throttleKey, opts.minGapMs)) return null;

    const cue = this._pickCue(poolOrCue);
    if (!SFX_SPRITES[cue]) return null;

    const halfSpan = Math.max(5.5, (visibleHalfSpanX || 11.5) * 1.15);
    const rel = (worldX - (camCenterX || 0)) / halfSpan;
    const absRel = Math.abs(rel);
    const distGain = absRel <= 1.0 ? 1.0 : Math.max(0.24, 1.0 / (1.0 + (absRel - 1.0) * 0.85));
    const vol = clamp((opts.volume ?? 0.72) * distGain * this.combatGainScale * this._effectScale, 0.02, 1.0);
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

  // Where the player's head is. Call it every frame before playAt.
  setListener(x, z, yaw) {
    this.ear.x = x;
    this.ear.z = z;
    this.ear.yaw = yaw;
  }

  // A sound at a place in the level. `occluded` muffles something behind a wall, and `source` keeps
  // two actors that make the same sound at once from cancelling each other out.
  playAt(poolOrCue, at, { volume = 0.72, category = typeof poolOrCue === 'string' ? poolOrCue : 'rifle', source = '', occluded = false, warning = false, near, far, rate = 1, jitter = 0.08, minGapMs } = {}) {
    if (this.muted) return null;
    if (!this.sfxHowl) this.init(this._basePath);
    const heard = placeSound(this.ear, at, { near, far });
    const duck = warning ? 1 : this.combatGainScale * this._effectScale;
    let vol = volume * heard.gain * (occluded ? 0.55 : 1) * duck;
    if (warning) vol = Math.max(vol, 0.16);
    if (vol < 0.02 || !this._allowThrottle(`${category}:${source}`, minGapMs ?? MIN_GAP_MS[category])) return null;
    const cue = this._pickCue(poolOrCue);
    if (!SFX_SPRITES[cue]) return null;
    const id = this.sfxHowl.play(cue);
    if (id === null) return null;
    this.sfxHowl.volume(clamp(vol, 0.02, 1), id);
    this.sfxHowl.rate(clamp(rate * (1 + (Math.random() - 0.5) * jitter), 0.58, 1.55), id);
    this.sfxHowl.stereo(heard.pan || 0.0001, id);
    return id;
  }

  // Something is about to hit the player. The sound comes from the attacker, stays above dialogue,
  // and always has a visible partner, so it works with the sound off.
  //   threats({ warn: (g, a, beat) => audio.warnThreat({ id: a.id, x: a.x, z: a.z, cue: beat.cue, seconds: beat.wind }) })
  warnThreat({ id, x, z, cue, seconds = 0, occluded = false, volume = 0.9 }) {
    const { angle, distance } = placeSound(this.ear, { x, z });
    if (this.onThreat) this.onThreat({ id, angle, distance, seconds });
    return cue ? this.playAt(cue, { x, z }, { volume, occluded, source: id, warning: true, category: 'threat' }) : null;
  }

  // Lower the room while something else has the floor, until you hand it back with null. When two
  // things ask at once, the quieter one wins. `ambience` and `effects` run from 0 to 1.
  //   audio.duck('radio', { ambience: 0.3, effects: 0.5 }); ... audio.duck('radio', null);
  duck(name, levels) {
    if (levels) this._ducks.set(name, levels);
    else if (!this._ducks.delete(name)) return;
    this._ambienceScale = 1;
    this._effectScale = 1;
    for (const { ambience = 1, effects = 1 } of this._ducks.values()) {
      this._ambienceScale = Math.min(this._ambienceScale, clamp(ambience, 0, 1));
      this._effectScale = Math.min(this._effectScale, clamp(effects, 0, 1));
    }
    this._fadeAmbience(levels ? 85 : 620);
  }

  _fadeAmbience(ms) {
    if (!this.ambienceHowl || this.ambienceId === null) return;
    const to = BASE_AMBIENCE_VOL * this._ambienceScale, from = this.ambienceHowl.volume(this.ambienceId);
    if (ms && from !== to && this.ambienceHowl.playing(this.ambienceId)) this.ambienceHowl.fade(from, to, ms, this.ambienceId);
    else this.ambienceHowl.volume(to, this.ambienceId);
  }

  // A short dip, for one loud moment.
  duckAmbience(duckVol = 0.045, holdMs = 1250) {
    clearTimeout(this._duckTimer);
    this.duck('moment', { ambience: duckVol / BASE_AMBIENCE_VOL });
    this._duckTimer = setTimeout(() => this.duck('moment', null), holdMs);
  }

  playVoiceScene(sceneId, version = '1', onEnded = null) {
    this.unlock();
    this.stopVoiceScene();

    let howl = this.voHowls.get(sceneId);
    if (!howl) {
      howl = new Howl({
        src: [
          `${this._basePath}/vo/${sceneId}.webm?v=${version}`,
          `${this._basePath}/vo/${sceneId}.mp3?v=${version}`,
        ],
        volume: 1.0,
        preload: true,
      });
      this.voHowls.set(sceneId, howl);
    }

    this.duck('voice', { ambience: 0.32, effects: 0.28 });

    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      if (this.activeVoHowl === howl) {
        this.activeVoHowl = null;
        this.activeVoId = null;
        this.duck('voice', null);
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
    this.duck('voice', null);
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
