// Artery Engine SDK v0.7.0 — 16-Bit SNES / SEGA Console Power-On Intro Title Cards (`artery-boot-cards.js`)
// Plays an authentic 1993 16-bit console boot bumper sequence while WASM & 3D GLBs stream behind the curtain:
//   - Card 01 (0.00s - 1.95s): WYNTER.AI — CRT phosphor power-on snap, SNES Mode-7 horizon grid, horizontal
//     raster-slice interlace lock-in of the official Wynter.ai brand mark, 45° chrome gleam & SPC700 bell arpeggio.
//   - Card 02 (1.95s - 4.15s): ARTERY ENGINE — SEGA-inspired dual chromatic speed-ribbon collision, official
//     Artery cyber-heart logo slam, 72-BPM arterial pulse ring, metallic sweep & 2-chord FM synth choir swell.
//   - Premium Entitlement Gate: Premium users (Wynter.ai Pro / Standalone Desktop App) can toggle `skipBootCards`
//     in Game Settings to bypass the title cards at 0ms on cold boot, or replay them anytime on demand.

const PREMIUM_STORAGE_KEY = 'artery_premium_v1';
const SKIP_BOOT_STORAGE_KEY = 'artery_skip_boot_cards_v1';
const SESSION_BOOT_KEY = 'artery_boot_cards_played_v1';

const BOOT_CARDS_CSS = `
.artery-boot-cards {
  position: fixed;
  inset: 0;
  z-index: 9990;
  background: #04050a;
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  user-select: none;
  -webkit-user-select: none;
  transition: opacity 220ms ease-out;
}
.artery-boot-cards[hidden] {
  display: none !important;
}
.artery-boot-cards.is-fading {
  opacity: 0;
  pointer-events: none;
}
.abc-crt-canvas {
  width: 100%;
  height: 100%;
  display: block;
  object-fit: contain;
  image-rendering: pixelated;
  image-rendering: crisp-edges;
  background: #04050a;
}
.abc-scanlines {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background:
    repeating-linear-gradient(
      180deg,
      rgba(0, 0, 0, 0) 0px,
      rgba(0, 0, 0, 0) 2px,
      rgba(0, 0, 0, 0.28) 3px,
      rgba(0, 0, 0, 0.28) 4px
    ),
    radial-gradient(circle at 50% 50%, rgba(0, 0, 0, 0) 58%, rgba(0, 0, 0, 0.68) 100%);
}
.abc-hud-bar {
  position: absolute;
  left: clamp(14px, 3vw, 32px);
  right: clamp(14px, 3vw, 32px);
  bottom: clamp(12px, 2.5vw, 24px);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  z-index: 3;
  font-family: "Chakra Petch", "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.09em;
  text-transform: uppercase;
  color: rgba(226, 232, 240, 0.85);
}
.abc-audio-pill,
.abc-skip-btn {
  appearance: none;
  border: 1px solid rgba(232, 162, 58, 0.48);
  background: rgba(9, 13, 22, 0.88);
  color: #f8fafc;
  font: inherit;
  letter-spacing: inherit;
  padding: 7px 12px;
  cursor: pointer;
  clip-path: polygon(6px 0, 100% 0, 100% calc(100% - 6px), calc(100% - 6px) 100%, 0 100%, 0 6px);
  display: inline-flex;
  align-items: center;
  gap: 7px;
}
.abc-audio-pill.is-live {
  border-color: rgba(198, 240, 60, 0.55);
  color: #d9f99d;
}
.abc-skip-btn:hover,
.abc-audio-pill:hover {
  border-color: #fbbf24;
  background: rgba(20, 27, 42, 0.95);
}
.abc-dot {
  width: 7px;
  height: 7px;
  background: #fbbf24;
  box-shadow: 0 0 8px #fbbf24;
}
.abc-audio-pill.is-live .abc-dot {
  background: #c6f03c;
  box-shadow: 0 0 8px #c6f03c;
}
`;

function loadImgWithFallback(urls) {
  return new Promise((resolve) => {
    let idx = 0;
    const tryNext = () => {
      if (idx >= urls.length) {
        resolve(null);
        return;
      }
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => {
        idx++;
        tryNext();
      };
      img.src = urls[idx];
    };
    tryNext();
  });
}

// ---------- Authentic 16-Bit SPC700 + Genesis YM2612 FM WebAudio Console Synth ----------
class ConsoleBootSynth {
  constructor() {
    this.ctx = null;
    this.card1Played = false;
    this.card2WhooshPlayed = false;
    this.card2ChoirPlayed = false;
  }

  ensureContext() {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) {
        try {
          this.ctx = new AC();
        } catch (_) {
          this.ctx = null;
        }
      }
    }
    return this.ctx;
  }

  async tryUnlock() {
    const ctx = this.ensureContext();
    if (!ctx) return false;
    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch (_) {}
    }
    return ctx.state === 'running';
  }

  isRunning() {
    return Boolean(this.ctx && this.ctx.state === 'running');
  }

  // Card 01: Classic 1993 SNES / Konami / Capcom Crystalline FM Bell Arpeggio (D5 -> F#5 -> A5 -> C#6 -> D6)
  playWynterSnesChime() {
    if (this.card1Played || !this.isRunning()) return;
    this.card1Played = true;
    const ctx = this.ctx;
    const now = ctx.currentTime + 0.01;

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.24, now);
    master.connect(ctx.destination);

    // Warm SNES SPC700 dotted-eighth stereo echo bus
    const delay = ctx.createDelay(0.4);
    delay.delayTime.setValueAtTime(0.115, now);
    const fb = ctx.createGain();
    fb.gain.setValueAtTime(0.30, now);
    const echoLp = ctx.createBiquadFilter();
    echoLp.type = 'lowpass';
    echoLp.frequency.setValueAtTime(3400, now);
    delay.connect(echoLp);
    echoLp.connect(fb);
    fb.connect(delay);
    echoLp.connect(master);

    // Warm D3 console power-on sub-triangle hum
    const sub = ctx.createOscillator();
    const subG = ctx.createGain();
    sub.type = 'triangle';
    sub.frequency.setValueAtTime(146.83, now);
    subG.gain.setValueAtTime(0.0001, now);
    subG.gain.linearRampToValueAtTime(0.22, now + 0.06);
    subG.gain.exponentialRampToValueAtTime(0.0008, now + 1.45);
    sub.connect(subG);
    subG.connect(master);
    sub.start(now);
    sub.stop(now + 1.5);

    const notes = [587.33, 739.99, 880.0, 1108.73, 1174.66];
    notes.forEach((freq, i) => {
      const t = now + 0.14 + i * 0.085;
      const dur = i === notes.length - 1 ? 1.15 : 0.52;

      // 2-Operator FM Crystal Bell (Carrier: Sine/Triangle, Modulator: 2.0x ratio)
      const car = ctx.createOscillator();
      const mod = ctx.createOscillator();
      const modG = ctx.createGain();
      const env = ctx.createGain();

      car.type = i === notes.length - 1 ? 'triangle' : 'sine';
      car.frequency.setValueAtTime(freq, t);
      mod.type = 'sine';
      mod.frequency.setValueAtTime(freq * 2.0, t);
      modG.gain.setValueAtTime(freq * 1.35, t);
      modG.gain.exponentialRampToValueAtTime(freq * 0.08, t + 0.22);

      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(i === notes.length - 1 ? 0.34 : 0.24, t + 0.012);
      env.gain.exponentialRampToValueAtTime(0.0008, t + dur);

      mod.connect(modG);
      modG.connect(car.frequency);
      car.connect(env);
      env.connect(master);
      env.connect(delay);

      mod.start(t);
      car.start(t);
      mod.stop(t + dur + 0.04);
      car.stop(t + dur + 0.04);
    });
  }

  // Card 02 Part A: High-Speed Chromatic Ribbon Whoosh
  playArteryRibbonWhoosh() {
    if (this.card2WhooshPlayed || !this.isRunning()) return;
    this.card2WhooshPlayed = true;
    const ctx = this.ctx;
    const now = ctx.currentTime + 0.01;

    // Short filtered noise + FM sweep across stereo field
    const len = Math.floor(ctx.sampleRate * 0.42);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let seed = 0x19930419;
    for (let i = 0; i < len; i++) {
      seed ^= seed << 13;
      seed ^= seed >>> 17;
      seed ^= seed << 5;
      data[i] = ((seed & 0xffff) / 32768 - 1) * 0.55;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.setValueAtTime(3.2, now);
    bp.frequency.setValueAtTime(280, now);
    bp.frequency.exponentialRampToValueAtTime(2600, now + 0.28);
    bp.frequency.exponentialRampToValueAtTime(620, now + 0.42);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.16, now + 0.14);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.42);

    src.connect(bp);
    bp.connect(g);
    g.connect(ctx.destination);
    src.start(now);
  }

  // Card 02 Part B: Classic SEGA-Inspired 2-Chord Harmonic Synth Choir ("AR-TERY!") + 16-Bit DAC Heartbeat
  playArterySegaChoir() {
    if (this.card2ChoirPlayed || !this.isRunning()) return;
    this.card2ChoirPlayed = true;
    const ctx = this.ctx;
    const now = ctx.currentTime + 0.01;

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.24, now);
    master.connect(ctx.destination);

    // Dual Vocal Formant Bandpass Filters ("AH" / "EH" 16-bit synth choir resonance!)
    const f1 = ctx.createBiquadFilter();
    f1.type = 'bandpass';
    f1.frequency.setValueAtTime(740, now);
    f1.Q.setValueAtTime(3.4, now);

    const f2 = ctx.createBiquadFilter();
    f2.type = 'bandpass';
    f2.frequency.setValueAtTime(1260, now);
    f2.Q.setValueAtTime(3.8, now);

    const bodyLp = ctx.createBiquadFilter();
    bodyLp.type = 'lowpass';
    bodyLp.frequency.setValueAtTime(2400, now);

    const choirMix = ctx.createGain();
    choirMix.gain.setValueAtTime(0.82, now);
    f1.connect(choirMix);
    f2.connect(choirMix);
    bodyLp.connect(master);
    choirMix.connect(master);

    // Two iconic rising harmonic chords: Syllable 1 (F4-C5-A5, 0.00..0.38s) -> Syllable 2 (G4-D5-B5, 0.38..1.42s)
    const chords = [
      { start: now,        dur: 0.38, freqs: [174.61, 349.23, 523.25, 698.46] },
      { start: now + 0.37, dur: 1.15, freqs: [196.00, 392.00, 587.33, 783.99] },
    ];

    for (const ch of chords) {
      for (const baseF of ch.freqs) {
        for (const det of [-5.5, 5.5]) {
          const osc = ctx.createOscillator();
          const eg = ctx.createGain();
          osc.type = baseF < 220 ? 'triangle' : 'sawtooth';
          osc.frequency.setValueAtTime(baseF, ch.start);
          osc.detune.setValueAtTime(det, ch.start);

          eg.gain.setValueAtTime(0.0001, ch.start);
          eg.gain.linearRampToValueAtTime(baseF < 220 ? 0.16 : 0.095, ch.start + 0.035);
          eg.gain.setValueAtTime(baseF < 220 ? 0.14 : 0.082, ch.start + ch.dur * 0.55);
          eg.gain.exponentialRampToValueAtTime(0.0006, ch.start + ch.dur);

          osc.connect(eg);
          eg.connect(f1);
          eg.connect(f2);
          if (baseF < 420) eg.connect(bodyLp);
          osc.start(ch.start);
          osc.stop(ch.start + ch.dur + 0.04);
        }
      }
    }

    // Two 16-bit DAC arterial cyber-heart bass thumps synced to the visual heartbeat rings!
    for (const beatOff of [0.02, 0.70]) {
      const bt = now + beatOff;
      const kick = ctx.createOscillator();
      const kg = ctx.createGain();
      kick.type = 'sine';
      kick.frequency.setValueAtTime(112, bt);
      kick.frequency.exponentialRampToValueAtTime(38, bt + 0.16);
      kg.gain.setValueAtTime(0.38, bt);
      kg.gain.exponentialRampToValueAtTime(0.001, bt + 0.22);
      kick.connect(kg);
      kg.connect(master);
      kick.start(bt);
      kick.stop(bt + 0.24);
    }
  }

  close() {
    if (this.ctx) {
      try {
        this.ctx.close();
      } catch (_) {}
      this.ctx = null;
    }
  }
}

export class ArteryBootCards {
  static isStandaloneApp() {
    if (typeof window === 'undefined') return false;
    if (window.__ARTERY_STANDALONE__ === true) return true;
    if (window.location && window.location.protocol === 'artery:') return true;
    if (typeof window.matchMedia === 'function' && window.matchMedia('(display-mode: standalone)').matches) {
      return true;
    }
    return false;
  }

  static isPremiumUnlocked(saveManager = null) {
    if (ArteryBootCards.isStandaloneApp()) return true;
    if (saveManager?.state?.settings?.isPremium === true) return true;
    try {
      if (typeof localStorage !== 'undefined') {
        if (localStorage.getItem(PREMIUM_STORAGE_KEY) === '1') return true;
        const hubRaw = localStorage.getItem('wynter_user') || localStorage.getItem('wynterhub_session');
        if (hubRaw) {
          const parsed = JSON.parse(hubRaw);
          if (parsed && (parsed.is_pro || parsed.premium || parsed.plan === 'pro' || parsed.tier === 'premium')) {
            return true;
          }
        }
      }
    } catch (_) {}
    return false;
  }

  static setPremiumUnlocked(enabled, saveManager = null) {
    const val = Boolean(enabled);
    try {
      if (typeof localStorage !== 'undefined') {
        if (val) localStorage.setItem(PREMIUM_STORAGE_KEY, '1');
        else localStorage.removeItem(PREMIUM_STORAGE_KEY);
      }
    } catch (_) {}
    if (saveManager?.state?.settings) {
      saveManager.state.settings.isPremium = val;
      if (!val) {
        saveManager.state.settings.skipBootCards = false;
        try { localStorage.removeItem(SKIP_BOOT_STORAGE_KEY); } catch (_) {}
      }
      saveManager.markDirty('premium_entitlement');
    }
    return val;
  }

  static getSkipBootPreference(saveManager = null) {
    if (saveManager?.state?.settings && typeof saveManager.state.settings.skipBootCards === 'boolean') {
      return saveManager.state.settings.skipBootCards;
    }
    try {
      return typeof localStorage !== 'undefined' && localStorage.getItem(SKIP_BOOT_STORAGE_KEY) === '1';
    } catch (_) {
      return false;
    }
  }

  static setSkipBootPreference(skip, saveManager = null) {
    if (skip && !ArteryBootCards.isPremiumUnlocked(saveManager)) {
      return { ok: false, reason: 'PREMIUM_REQUIRED', skipBootCards: false };
    }
    const next = Boolean(skip);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(SKIP_BOOT_STORAGE_KEY, next ? '1' : '0');
      }
    } catch (_) {}
    if (saveManager?.state?.settings) {
      saveManager.state.settings.skipBootCards = next;
      saveManager.markDirty('skip_boot_cards');
    }
    return { ok: true, skipBootCards: next };
  }

  static shouldAutoPlayOnBoot(opts = {}) {
    if (typeof window === 'undefined') return false;
    if (opts.force) return true;
    const params = new URLSearchParams(window.location.search || '');
    if (params.get('bootcards') === '1') return true;
    if (
      params.get('skipBoot') === '1' ||
      params.get('noboot') === '1' ||
      params.get('battle') === '1' ||
      params.get('autostart') === '1' ||
      params.get('dialogue') ||
      params.get('cinema')
    ) {
      return false;
    }
    if (typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return false;
    }
    const saveMgr = opts.saveManager || null;
    if (ArteryBootCards.isPremiumUnlocked(saveMgr) && ArteryBootCards.getSkipBootPreference(saveMgr)) {
      return false;
    }
    // Play once per tab/window session on cold power-on so quick F5 reloads stay snappy
    try {
      if (typeof sessionStorage !== 'undefined' && sessionStorage.getItem(SESSION_BOOT_KEY) === '1') {
        return false;
      }
    } catch (_) {}
    return true;
  }

  static async play(opts = {}) {
    if (typeof document === 'undefined') return;
    if (!opts.force && !ArteryBootCards.shouldAutoPlayOnBoot(opts)) return;
    try {
      if (!opts.force && typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem(SESSION_BOOT_KEY, '1');
      }
    } catch (_) {}
    const player = new ArteryBootCards(opts);
    window.__ARTERY_BOOT_CARDS__ = player;
    return player.run();
  }

  constructor(opts = {}) {
    this.opts = opts;
    this.totalSec = 4.15;
    this.cardSplitSec = 1.95;
    this.manualTimeSec = typeof opts.holdAtSec === 'number' ? opts.holdAtSec : null;
    this.done = false;
    this._resolveRun = null;
    this.synth = new ConsoleBootSynth();
    this.wynterImg = null;
    this.arteryImg = null;

    // Internal crisp 16-bit SNES/Genesis framebuffer (480 x 270 -> integer 4x at 1080p!)
    this.W = 480;
    this.H = 270;
    this._maskCanvas = document.createElement('canvas');
    this._maskCanvas.width = this.W;
    this._maskCanvas.height = this.H;
    this._maskCtx = this._maskCanvas.getContext('2d');

    this._stars = [];
    let s = 0x9316b170;
    for (let i = 0; i < 42; i++) {
      s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
      const x = ((s >>> 0) % 460) + 10;
      s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
      const y = ((s >>> 0) % 175) + 10;
      this._stars.push({ x, y, phase: (i * 0.67) % 6.28, bright: (i % 3) + 1 });
    }
  }

  seek(sec) {
    this.manualTimeSec = Math.max(0, Math.min(this.totalSec - 0.02, Number(sec) || 0));
    if (this.ctx) this._renderFrame(this.manualTimeSec);
    return this.manualTimeSec;
  }

  skip() {
    if (this.done) return;
    this.done = true;
    if (this.rootEl) {
      this.rootEl.classList.add('is-fading');
      setTimeout(() => {
        if (this.rootEl && this.rootEl.parentNode) this.rootEl.parentNode.removeChild(this.rootEl);
        this.synth.close();
        if (this._resolveRun) this._resolveRun();
      }, 210);
    } else {
      this.synth.close();
      if (this._resolveRun) this._resolveRun();
    }
  }

  async run() {
    if (!document.getElementById('artery-boot-cards-css')) {
      const st = document.createElement('style');
      st.id = 'artery-boot-cards-css';
      st.textContent = BOOT_CARDS_CSS;
      document.head.appendChild(st);
    }

    const baseBrand = this.opts.brandBasePath || '/assets/brand';
    const [wImg, aImg] = await Promise.all([
      loadImgWithFallback([
        `${baseBrand}/wynterai-logo-white.png`,
        './assets/brand/wynterai-logo-white.png?v=71acdb901f',
        'https://dl.wynter.ai/brand/wynterai-logo-white.png',
      ]),
      loadImgWithFallback([
        `${baseBrand}/artery-logo-transparent.webp`,
        './assets/brand/artery-logo-transparent.webp?v=71acdb901f',
        `${baseBrand}/artery-logo-transparent.png`,
        './assets/brand/artery-logo-transparent.png?v=71acdb901f',
      ]),
    ]);
    this.wynterImg = wImg;
    this.arteryImg = aImg;

    const root = document.createElement('div');
    root.className = 'artery-boot-cards';
    root.id = 'artery-boot-cards';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-label', 'Wynter.ai and Artery 16-bit console intro');

    const cnv = document.createElement('canvas');
    cnv.className = 'abc-crt-canvas';
    cnv.width = this.W;
    cnv.height = this.H;
    this.canvas = cnv;
    this.ctx = cnv.getContext('2d');
    this.ctx.imageSmoothingEnabled = true;

    const scan = document.createElement('div');
    scan.className = 'abc-scanlines';

    const bar = document.createElement('div');
    bar.className = 'abc-hud-bar';

    const audioBtn = document.createElement('button');
    audioBtn.type = 'button';
    audioBtn.className = 'abc-audio-pill';
    audioBtn.innerHTML = '<i class="abc-dot"></i><span class="abc-audio-txt">CLICK / SPACE · 16-BIT SOUND</span>';

    const skipBtn = document.createElement('button');
    skipBtn.type = 'button';
    skipBtn.className = 'abc-skip-btn';
    skipBtn.textContent = 'SKIP INTRO [ESC]';

    bar.append(audioBtn, skipBtn);
    root.append(cnv, scan, bar);
    document.body.appendChild(root);
    this.rootEl = root;

    const syncAudioPill = () => {
      const live = this.synth.isRunning();
      audioBtn.classList.toggle('is-live', live);
      const txt = audioBtn.querySelector('.abc-audio-txt');
      if (txt) txt.textContent = live ? '16-BIT STEREO FM · ACTIVE' : 'CLICK / SPACE · 16-BIT SOUND';
    };

    // Attempt immediate audio unlock (succeeds automatically in Standalone .app & user-triggered Replays!)
    await this.synth.tryUnlock();
    syncAudioPill();

    const unlockOrTriggerCurrentChime = async () => {
      const ok = await this.synth.tryUnlock();
      syncAudioPill();
      if (ok) {
        const curT = this.manualTimeSec !== null ? this.manualTimeSec : ((performance.now() - startTs) * 0.001);
        if (curT < this.cardSplitSec) this.synth.playWynterSnesChime();
        else this.synth.playArterySegaChoir();
      }
    };

    audioBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      unlockOrTriggerCurrentChime();
    });
    root.addEventListener('pointerdown', () => {
      if (!this.synth.isRunning()) unlockOrTriggerCurrentChime();
    });
    skipBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.skip();
    });

    const onKey = (e) => {
      if (this.done) return;
      if (e.code === 'Escape' || e.code === 'Enter') {
        e.preventDefault();
        this.skip();
      } else if (e.code === 'Space') {
        e.preventDefault();
        if (!this.synth.isRunning()) unlockOrTriggerCurrentChime();
        else this.skip();
      } else if (!this.synth.isRunning()) {
        unlockOrTriggerCurrentChime();
      }
    };
    window.addEventListener('keydown', onKey);

    const startTs = performance.now();
    return new Promise((resolve) => {
      this._resolveRun = () => {
        window.removeEventListener('keydown', onKey);
        resolve();
      };

      const tick = (now) => {
        if (this.done) return;
        const t = this.manualTimeSec !== null ? this.manualTimeSec : ((now - startTs) * 0.001);
        if (this.manualTimeSec === null && t >= this.totalSec) {
          this.skip();
          return;
        }
        this._triggerAudioCues(t);
        this._renderFrame(t);
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  }

  _triggerAudioCues(t) {
    if (!this.synth.isRunning()) return;
    if (t >= 0.06 && t < this.cardSplitSec) {
      this.synth.playWynterSnesChime();
    } else if (t >= this.cardSplitSec && t < this.cardSplitSec + 0.45) {
      this.synth.playArteryRibbonWhoosh();
    } else if (t >= this.cardSplitSec + 0.46) {
      this.synth.playArterySegaChoir();
    }
  }

  _drawPixelSparkle(ctx, cx, cy, size, col) {
    const x = Math.round(cx), y = Math.round(cy), s = Math.max(1, Math.round(size));
    ctx.fillStyle = col;
    ctx.fillRect(x - s * 2, y, s * 4 + 1, 1);
    ctx.fillRect(x, y - s * 2, 1, s * 4 + 1);
    ctx.fillRect(x - s, y - s, s * 2 + 1, s * 2 + 1);
  }

  _drawMaskedLogoWithSheen(ctx, img, dx, dy, dw, dh, sheenProg, rasterSplitAmt = 0, time = 0) {
    const mc = this._maskCtx;
    mc.clearRect(0, 0, this.W, this.H);

    if (img) {
      if (rasterSplitAmt > 0.002) {
        // Classic 16-bit SNES horizontal scanline raster-interlace slide!
        const stripH = 2;
        const rows = Math.ceil(dh / stripH);
        const srcRowH = img.height / rows;
        for (let r = 0; r < rows; r++) {
          const dir = (r & 1) === 0 ? -1 : 1;
          const wave = Math.sin(r * 0.35 + time * 14.0) * 6.0 * rasterSplitAmt;
          const offX = Math.round(dir * Math.pow(rasterSplitAmt, 1.7) * 185 + wave);
          mc.drawImage(
            img,
            0, r * srcRowH, img.width, Math.max(1, srcRowH),
            Math.round(dx + offX), Math.round(dy + r * stripH), Math.round(dw), stripH
          );
        }
      } else {
        mc.drawImage(img, Math.round(dx), Math.round(dy), Math.round(dw), Math.round(dh));
      }

      // 45-degree metallic specular gleam strictly inside the official logo alpha silhouette!
      if (sheenProg > 0 && sheenProg < 1) {
        mc.save();
        mc.globalCompositeOperation = 'source-atop';
        const sweepX = dx - dw * 0.45 + sheenProg * (dw * 1.9);
        const grad = mc.createLinearGradient(sweepX - 38, dy, sweepX + 38, dy + dh * 0.7);
        grad.addColorStop(0.0, 'rgba(255, 255, 255, 0.0)');
        grad.addColorStop(0.42, 'rgba(254, 240, 138, 0.72)');
        grad.addColorStop(0.50, 'rgba(255, 255, 255, 0.95)');
        grad.addColorStop(0.58, 'rgba(186, 230, 253, 0.65)');
        grad.addColorStop(1.0, 'rgba(255, 255, 255, 0.0)');
        mc.fillStyle = grad;
        mc.fillRect(dx - 60, dy - 10, dw + 120, dh + 20);
        mc.restore();
      }
    }

    ctx.drawImage(this._maskCanvas, 0, 0);
  }

  _renderFrame(t) {
    const ctx = this.ctx;
    const W = this.W, H = this.H;

    if (t < this.cardSplitSec) {
      this._renderWynterSnesCard(ctx, W, H, t);
    } else {
      this._renderArterySegaCard(ctx, W, H, t - this.cardSplitSec);
    }
  }

  // ---------- CARD 01: WYNTER.AI (1993 Super NES / Mode-7 Horizon + Raster Interlace + Chrome Gleam) ----------
  _renderWynterSnesCard(ctx, W, H, t) {
    ctx.fillStyle = '#050611';
    ctx.fillRect(0, 0, W, H);

    // CRT Power-On Vertical Tube Expansion (0.00 -> 0.18s)
    if (t < 0.18) {
      const openFrac = Math.max(0.01, t / 0.18);
      const bandH = Math.max(2, Math.round(H * openFrac * openFrac));
      const y0 = Math.round((H - bandH) * 0.5);
      ctx.fillStyle = '#e0f2fe';
      ctx.fillRect(0, y0, W, bandH);
      return;
    }

    // Deep 16-bit twilight sky gradient bands (discrete 16-bit BGR555 palette steps!)
    const skyBands = ['#050714', '#080b1f', '#0d1230', '#141a42', '#1d1c4f', '#2c1d54'];
    const horizonY = 188;
    const bh = Math.ceil(horizonY / skyBands.length);
    for (let i = 0; i < skyBands.length; i++) {
      ctx.fillStyle = skyBands[i];
      ctx.fillRect(0, i * bh, W, bh);
    }

    // Twinkling 16-bit pixel starfield
    for (const st of this._stars) {
      const tw = Math.sin(t * 7.5 + st.phase);
      if (tw > -0.35) {
        ctx.fillStyle = tw > 0.55 ? '#fef08a' : (st.bright === 3 ? '#bae6fd' : '#64748b');
        const sz = st.bright === 3 && tw > 0.7 ? 2 : 1;
        ctx.fillRect(st.x, st.y, sz, sz);
      }
    }

    // SNES Mode-7 Perspective Neon Horizon Grid (y = 188..270)
    ctx.fillStyle = '#080716';
    ctx.fillRect(0, horizonY, W, H - horizonY);
    ctx.fillStyle = '#f43f5e';
    ctx.fillRect(0, horizonY, W, 2);
    ctx.fillStyle = '#fda4af';
    ctx.fillRect(0, horizonY, W, 1);

    // Scrolling horizontal perspective scanbars
    const scroll = (t * 2.4) % 1;
    for (let k = 0; k < 10; k++) {
      const p = (k + scroll) / 10;
      const py = Math.round(horizonY + Math.pow(p, 2.15) * (H - horizonY));
      ctx.fillStyle = p > 0.65 ? 'rgba(244, 63, 94, 0.55)' : 'rgba(99, 102, 241, 0.42)';
      ctx.fillRect(0, py, W, 1);
    }
    // Perspective radial lines from vanishing point (240, 188)
    ctx.strokeStyle = 'rgba(129, 140, 248, 0.34)';
    ctx.lineWidth = 1;
    for (let i = -7; i <= 7; i++) {
      ctx.beginPath();
      ctx.moveTo(W * 0.5 + i * 12, horizonY + 1);
      ctx.lineTo(W * 0.5 + i * 64, H);
      ctx.stroke();
    }

    // Official Wynter.ai Logo (510x250 aspect = 2.04)
    const lw = 228;
    const lh = Math.round(lw * (250 / 510));
    const lx = Math.round((W - lw) * 0.5);
    const ly = 50;

    const rasterT = Math.max(0, Math.min(1, (0.76 - t) / 0.56));
    const sheenT = (t - 0.78) / 0.68;

    // Subtle crimson-indigo glow halo behind logo once locked
    if (t >= 0.74) {
      const pulse = 0.24 + 0.08 * Math.sin((t - 0.74) * 8.0);
      const g = ctx.createRadialGradient(W * 0.5, ly + lh * 0.55, 8, W * 0.5, ly + lh * 0.55, 130);
      g.addColorStop(0, `rgba(244, 63, 94, ${pulse.toFixed(3)})`);
      g.addColorStop(1, 'rgba(244, 63, 94, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(lx - 40, ly - 20, lw + 80, lh + 50);
    }

    this._drawMaskedLogoWithSheen(ctx, this.wynterImg, lx, ly, lw, lh, sheenT, rasterT, t);

    // Brief white pixel lock-in flash at t = 0.76s
    if (t >= 0.75 && t <= 0.84) {
      const a = 1.0 - Math.abs(t - 0.795) / 0.045;
      ctx.fillStyle = `rgba(255, 255, 255, ${(a * 0.38).toFixed(3)})`;
      ctx.fillRect(0, 0, W, H);
    }

    // 16-bit corner pixel sparkles along the chrome gleam
    if (t > 0.84 && t < 1.55) {
      this._drawPixelSparkle(ctx, lx + 34, ly + 26, 2, '#fef08a');
      if (t > 1.05) this._drawPixelSparkle(ctx, lx + lw - 32, ly + 34, 2, '#ffffff');
      if (t > 1.18) this._drawPixelSparkle(ctx, lx + 124, ly + lh - 16, 2, '#fda4af');
    }

    // Crisp 16-bit Arcade Stamp below logo
    if (t > 0.86) {
      ctx.save();
      ctx.font = '700 10px "Chakra Petch", "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#020617';
      ctx.fillText('★  W Y N T E R . A I   O R I G I N A L  ★', W * 0.5 + 1, 177);
      ctx.fillStyle = '#fde68a';
      ctx.fillText('★  W Y N T E R . A I   O R I G I N A L  ★', W * 0.5, 176);
      ctx.restore();
    }

    // Card transition CRT shutter dip (1.83 -> 1.95s)
    if (t > 1.83) {
      const k = Math.min(1, (t - 1.83) / 0.12);
      ctx.fillStyle = `rgba(4, 5, 10, ${k.toFixed(3)})`;
      ctx.fillRect(0, 0, W, H);
    }
  }

  // ---------- CARD 02: ARTERY ENGINE (SEGA-Style Chromatic Speed-Ribbons + Cyber-Heart Pulse + Choir Lock) ----------
  _renderArterySegaCard(ctx, W, H, lt) {
    ctx.fillStyle = '#05070d';
    ctx.fillRect(0, 0, W, H);

    // Subtle dark steel raster background grid
    ctx.fillStyle = 'rgba(30, 41, 59, 0.24)';
    for (let y = 16; y < H; y += 16) ctx.fillRect(0, y, W, 1);
    for (let x = 24; x < W; x += 24) ctx.fillRect(x, 0, 1, H);

    // Phase 1 (0.00 -> 0.52s): High-Speed Dual Chromatic Speed-Ribbons Streaking Across Screen!
    const ribbonColors = ['#ef4444', '#fbbf24', '#38bdf8', '#c6f03c', '#f43f5e', '#fde047'];
    if (lt < 0.62) {
      const p = Math.min(1, lt / 0.46);
      for (let i = 0; i < 10; i++) {
        const dir = (i & 1) === 0 ? 1 : -1;
        const ry = 66 + i * 12;
        const rh = (i % 3 === 0) ? 4 : 2;
        const len = 170 + (i % 4) * 45;
        const travel = (W + len * 1.6) * p;
        const rx = dir > 0 ? (-len + travel) : (W - travel);
        ctx.fillStyle = ribbonColors[i % ribbonColors.length];
        ctx.fillRect(Math.round(rx), ry, len, rh);
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(Math.round(dir > 0 ? rx + len - 18 : rx), ry, 18, rh);
      }
    }

    // Center collision shockwave & arterial heartbeat rings!
    const cx = Math.round(W * 0.5);
    const cy = 112;
    for (const beatStart of [0.46, 1.16]) {
      if (lt >= beatStart && lt <= beatStart + 0.62) {
        const bp = (lt - beatStart) / 0.62;
        const rad = Math.round(24 + bp * 155);
        ctx.strokeStyle = `rgba(239, 68, 68, ${((1 - bp) * 0.75).toFixed(3)})`;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(cx, cy, rad, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = `rgba(198, 240, 60, ${((1 - bp) * 0.45).toFixed(3)})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(cx, cy, Math.max(4, rad - 10), 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // Phase 2 (0.44 -> 2.20s): Official ARTERY Cyber-Heart + Wordmark Slam & Metallic Gleam!
    if (lt >= 0.42) {
      const slamT = Math.min(1, (lt - 0.42) / 0.18);
      // Crisp 16-bit spring overshoot (1.28 -> 0.97 -> 1.00) + subtle heartbeat throb at lt=1.16s
      let scale = slamT < 0.7
        ? (1.30 - (slamT / 0.7) * 0.34)
        : (0.96 + ((slamT - 0.7) / 0.3) * 0.04);
      if (lt >= 1.15 && lt <= 1.32) {
        scale *= 1.0 + Math.sin(((lt - 1.15) / 0.17) * Math.PI) * 0.045;
      }

      const aspect = this.arteryImg ? (this.arteryImg.height / Math.max(1, this.arteryImg.width)) : 0.318;
      const baseW = 304;
      const dw = Math.round(baseW * scale);
      const dh = Math.round(dw * aspect);
      const dx = Math.round((W - dw) * 0.5);
      const dy = Math.round(cy - dh * 0.5);

      // Crimson console backlight aura
      const aura = ctx.createRadialGradient(cx, cy, 10, cx, cy, 155);
      aura.addColorStop(0, 'rgba(239, 68, 68, 0.32)');
      aura.addColorStop(0.6, 'rgba(234, 179, 8, 0.10)');
      aura.addColorStop(1, 'rgba(239, 68, 68, 0)');
      ctx.fillStyle = aura;
      ctx.fillRect(dx - 40, dy - 30, dw + 80, dh + 60);

      const sheenT = (lt - 0.64) / 0.72;
      this._drawMaskedLogoWithSheen(ctx, this.arteryImg, dx, dy, dw, dh, sheenT, 0, lt);

      if (lt >= 0.44 && lt <= 0.53) {
        const fa = 1.0 - Math.abs(lt - 0.485) / 0.045;
        ctx.fillStyle = `rgba(255, 255, 255, ${(fa * 0.45).toFixed(3)})`;
        ctx.fillRect(0, 0, W, H);
      }

      if (lt > 0.72 && lt < 1.75) {
        this._drawPixelSparkle(ctx, dx + 46, dy + 22, 2, '#c6f03c');
        if (lt > 0.92) this._drawPixelSparkle(ctx, dx + dw - 24, dy + 24, 2, '#fef08a');
      }

      // 16-Bit Hardware Spec Plate underneath ARTERY
      if (lt > 0.62) {
        ctx.save();
        ctx.textAlign = 'center';
        ctx.font = '700 10px "Chakra Petch", "JetBrains Mono", monospace';
        ctx.fillStyle = '#020617';
        ctx.fillText('POWERED BY ARTERY ENGINE  ·  BLOODLANG × WEBGL2', cx + 1, 185);
        ctx.fillStyle = '#f8fafc';
        ctx.fillText('POWERED BY ARTERY ENGINE  ·  BLOODLANG × WEBGL2', cx, 184);

        ctx.font = '700 9px "JetBrains Mono", monospace';
        ctx.fillStyle = '#c6f03c';
        ctx.fillText('60HZ DETERMINISTIC CONSOLE RUNTIME', cx, 201);
        ctx.restore();
      }
    }
  }
}
