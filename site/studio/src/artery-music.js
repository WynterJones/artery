// Artery Engine SDK v0.5.0 — Phase-Locked 3-Stem Adaptive Music Director (`artery-music.js`)
// Drives three sample-exact 125.0 BPM synchronized WebAudio stem loops (`explore`, `combat`, `climax`)
// started at an identical `AudioContext.currentTime` timestamp (zero inter-stem phase drift forever!),
// crossfaded smoothly by live battle tension `0..1`, with automatic 880 Hz Biquad low-pass ducking
// during Voiced Codec Dialogue, Intro/Endgame Narration, or Tactical Pause Menus.

import { getAudioContext } from './artery-audio.js?v=9ab5fca23d';

export const ARTERY_MUSIC_MODES = [
  { id: 'auto',    code: 'M0', name: 'Adaptive Combat Tension', tag: 'Live 0..100% battlefield tension crossfades Recon -> Clash -> Siege' },
  { id: 'explore', code: 'M1', name: 'Stem 01 · Tactical Recon', tag: '125 BPM · Sub-bass pulse, dark Dm9 analog pad & sonar field toms' },
  { id: 'combat',  code: 'M2', name: 'Stem 02 · Frontline Clash', tag: '125 BPM · Industrial war drums, tube-driven bass riff & horn stabs' },
  { id: 'climax',  code: 'M3', name: 'Stem 03 · Siege Overdrive', tag: '125 BPM · Double-time war taikos, minor choir brass & tactical arp' },
];

export class ArteryMusicDirector {
  constructor(opts = {}) {
    this.basePath = (opts.basePath || './assets/audio').replace(/\/$/, '');
    this.saveManager = opts.saveManager || null;

    const saved = this.saveManager ? this.saveManager.getSettings() : null;
    this.enabled = saved && typeof saved.musicEnabled === 'boolean'
      ? saved.musicEnabled
      : (opts.enabled !== undefined ? Boolean(opts.enabled) : true);
    this.volume = saved && typeof saved.musicVolume === 'number'
      ? Math.max(0, Math.min(1, saved.musicVolume))
      : (opts.volume ?? 0.44);

    this.mode = opts.mode || 'auto'; // 'auto' | 'explore' | 'combat' | 'climax'
    this.tension = 0.15;
    this.ducked = false;

    this._buffers = { explore: null, combat: null, climax: null };
    this._sources = null;
    this._gains = null;
    this._duckFilter = null;
    this._masterGain = null;
    this._loadingPromise = null;
    this._started = false;
    this._levels = { explore: 0, combat: 0, climax: 0 };
  }

  async _fetchAndDecode(ctx, stemName) {
    // Prefer Opus `.webm` for tiny payload; gracefully fall back to `.mp3` on Safari/iOS WebKit
    const exts = ['webm', 'mp3'];
    for (const ext of exts) {
      try {
        const res = await fetch(`${this.basePath}/music-${stemName}.${ext}`);
        if (!res.ok) continue;
        const arr = await res.arrayBuffer();
        const decoded = await ctx.decodeAudioData(arr.slice(0));
        if (decoded) return decoded;
      } catch (_err) {
        // try fallback format
      }
    }
    return null;
  }

  async preload() {
    if (this._loadingPromise) return this._loadingPromise;
    const ctx = getAudioContext();
    if (!ctx) return false;
    this._loadingPromise = Promise.all([
      this._fetchAndDecode(ctx, 'explore'),
      this._fetchAndDecode(ctx, 'combat'),
      this._fetchAndDecode(ctx, 'climax'),
    ]).then(([bExp, bCom, bCli]) => {
      this._buffers.explore = bExp;
      this._buffers.combat = bCom;
      this._buffers.climax = bCli;
      return Boolean(bExp && bCom && bCli);
    });
    return this._loadingPromise;
  }

  async start() {
    if (!this.enabled) return false;
    const ctx = getAudioContext();
    if (!ctx) return false;
    if (ctx.state === 'suspended') {
      try { await ctx.resume(); } catch (_e) {}
    }
    if (this._started && this._sources) {
      this._applyRouting(0.08);
      return true;
    }

    const ok = await this.preload();
    if (!ok || !this._buffers.explore || !this._started && this._sources) {
      if (!ok) return false;
    }
    if (this._started && this._sources) return true;
    if (!this.enabled) return false;

    const duck = ctx.createBiquadFilter();
    duck.type = 'lowpass';
    duck.frequency.value = this.ducked ? 880 : 18500;
    duck.Q.value = 0.65;

    const master = ctx.createGain();
    master.gain.value = this.enabled ? this.volume * (this.ducked ? 0.42 : 1.0) : 0.0;
    duck.connect(master);
    master.connect(ctx.destination);

    // Enforce identical loop duration across all 3 buffers so phase stays locked to 0 samples forever
    const loopEnd = Math.min(
      this._buffers.explore.duration,
      this._buffers.combat.duration,
      this._buffers.climax.duration,
    );

    const gains = {};
    const sources = {};
    const t0 = ctx.currentTime + 0.035;

    for (const key of ['explore', 'combat', 'climax']) {
      const g = ctx.createGain();
      g.gain.value = 0.0;
      g.connect(duck);

      const src = ctx.createBufferSource();
      src.buffer = this._buffers[key];
      src.loop = true;
      src.loopStart = 0;
      src.loopEnd = loopEnd;
      src.connect(g);
      src.start(t0);

      gains[key] = g;
      sources[key] = src;
    }

    this._duckFilter = duck;
    this._masterGain = master;
    this._gains = gains;
    this._sources = sources;
    this._started = true;
    this._applyRouting(0.18);
    return true;
  }

  stop() {
    if (this._sources) {
      for (const k of ['explore', 'combat', 'climax']) {
        try { this._sources[k].stop(); } catch (_e) {}
        try { this._sources[k].disconnect(); } catch (_e) {}
      }
    }
    this._sources = null;
    this._gains = null;
    this._started = false;
    this._levels = { explore: 0, combat: 0, climax: 0 };
  }

  setEnabled(on) {
    this.enabled = Boolean(on);
    if (this.saveManager) {
      this.saveManager.updateSettings({ musicEnabled: this.enabled });
    }
    if (!this.enabled) {
      this._applyRouting(0.10);
    } else if (!this._started) {
      this.start();
    } else {
      this._applyRouting(0.12);
    }
    return this.enabled;
  }

  toggle() {
    return this.setEnabled(!this.enabled);
  }

  setVolume(vol) {
    this.volume = Math.max(0, Math.min(1, Number(vol) || 0));
    if (this.saveManager) {
      this.saveManager.updateSettings({ musicVolume: this.volume });
    }
    this._applyRouting(0.08);
  }

  setMode(mode) {
    if (['auto', 'explore', 'combat', 'climax'].includes(mode)) {
      this.mode = mode;
      if (this.enabled && !this._started) this.start();
      this._applyRouting(0.14);
    }
  }

  setTension(t) {
    const clamped = Math.max(0, Math.min(1, Number(t) || 0));
    if (Math.abs(clamped - this.tension) < 0.008 && this._started) return;
    this.tension = clamped;
    this._applyRouting(0.32);
  }

  setDucked(isDucked) {
    const next = Boolean(isDucked);
    if (next === this.ducked && this._started) return;
    this.ducked = next;
    this._applyRouting(0.16);
  }

  getStemLevels() {
    return this._levels;
  }

  _computeTargetWeights() {
    if (!this.enabled) return { explore: 0, combat: 0, climax: 0 };
    if (this.mode === 'explore') return { explore: 1.0, combat: 0.0, climax: 0.0 };
    if (this.mode === 'combat')  return { explore: 0.45, combat: 1.0, climax: 0.0 };
    if (this.mode === 'climax')  return { explore: 0.40, combat: 0.85, climax: 1.0 };

    const t = this.tension;
    const wExplore = t < 0.5 ? 0.95 : (0.95 - (t - 0.5) * 0.50);
    const wCombat = Math.max(0, Math.min(1, (t - 0.16) / 0.36));
    const wClimax = Math.max(0, Math.min(1, (t - 0.58) / 0.34));
    return { explore: wExplore, combat: wCombat, climax: wClimax };
  }

  _applyRouting(tauSec = 0.22) {
    const weights = this._computeTargetWeights();
    this._levels = weights;
    const ctx = getAudioContext();
    if (!ctx || !this._started || !this._gains || !this._masterGain || !this._duckFilter) return;

    const now = ctx.currentTime;
    const tau = Math.max(0.03, tauSec);
    const masterVol = this.enabled ? (this.volume * (this.ducked ? 0.38 : 1.0)) : 0.0;
    const cutHz = this.ducked ? 880 : 18500;

    this._masterGain.gain.setTargetAtTime(masterVol, now, tau * 0.6);
    this._duckFilter.frequency.setTargetAtTime(cutHz, now, tau * 0.6);

    this._gains.explore.gain.setTargetAtTime(weights.explore, now, tau);
    this._gains.combat.gain.setTargetAtTime(weights.combat, now, tau);
    this._gains.climax.gain.setTargetAtTime(weights.climax, now, tau);
  }
}
