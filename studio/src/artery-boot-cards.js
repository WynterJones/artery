// Artery title cards: Wynter.ai presents, then Powered by Artery. Every Artery game opens with this pair.
// They play over the loading screen while the game downloads, so they cost no extra time on a slow
// connection. The scenes are painted, the logos are the official files laid on top, and both ship in
// sdk/cards/. `artery-sdk sync` copies them to assets/brand/cards/.

const PREMIUM_STORAGE_KEY = 'artery_premium_v1';
const SKIP_BOOT_STORAGE_KEY = 'artery_skip_boot_cards_v1';
const SESSION_BOOT_KEY = 'artery_boot_cards_played_v1';

// Hashed names, so a repaint never fights a cached copy. Changing a file means renaming it here.
const ART = {
  wynter: { wide: 'wynter-wide-5d4daa5896.webp', tall: 'wynter-tall-44b396f885.webp', mark: 'wynter-mark-ba80bc671e.webp' },
  artery: { wide: 'artery-wide-6ddd1a398a.webp', tall: 'artery-tall-68344665ea.webp', mark: 'artery-mark-68df9de78d.webp' },
};

/** The standard pair. A game can add its own card in the same shape. */
export const ARTERY_TITLE_CARDS = Object.freeze({
  wynter: { id: 'wynter', name: 'Wynter.ai', below: 'Presents', motes: 'snow', background: '#020a1c', width: 510, height: 250, ...ART.wynter },
  artery: { id: 'artery', name: 'Artery', above: 'Powered by', motes: 'embers', background: '#0b0a0c', width: 960, height: 301, ...ART.artery },
});

const CARD_MS = 2100;
const ART_WAIT_MS = 1500;

const BOOT_CARDS_CSS = `
@font-face {
  font-family: "Artery Card";
  src: url(data:font/woff;base64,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) format("woff");
}
.artery-boot-cards {
  position: fixed;
  inset: 0;
  width: 100%;
  height: 100dvh;
  max-width: none;
  max-height: none;
  margin: 0;
  padding: 0;
  border: 0;
  overflow: hidden;
  background: #020308;
  color: #fff;
  outline: 0;
  cursor: pointer;
  user-select: none;
  -webkit-user-select: none;
  animation: abcIn 200ms ease-out;
  transition: opacity 260ms ease-out;
}
.artery-boot-cards::backdrop { background: transparent; }
.artery-boot-cards.is-fading { opacity: 0; }
.abc-card {
  position: absolute;
  inset: 0;
  opacity: 0;
  transition: opacity 300ms ease-out;
}
.abc-card.is-on { opacity: 1; }
.abc-scene {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  max-width: none;
  object-fit: cover;
}
.abc-motes {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
}
.abc-lockup {
  position: absolute;
  top: 41%;
  left: 50%;
  translate: -50% -50%;
  display: grid;
  justify-items: center;
  gap: clamp(8px, 2.6dvh, 28px);
  font: 600 clamp(17px, min(2.3vw, 4dvh), 36px)/1.2 "Artery Card", system-ui, sans-serif;
  text-shadow: 0 2px 12px rgba(0, 0, 0, 0.8);
}
.abc-mark {
  position: relative;
  width: min(44vw, 74dvh, 640px);
  filter: drop-shadow(0 10px 26px rgba(0, 0, 0, 0.6));
}
.abc-card[data-card="artery"] .abc-mark { width: min(56vw, 98dvh, 900px); }
.abc-mark img { display: block; width: 100%; max-width: none; height: auto; }
.abc-sheen {
  position: absolute;
  inset: 0;
  -webkit-mask: var(--abc-mark) center / 100% 100% no-repeat;
  mask: var(--abc-mark) center / 100% 100% no-repeat;
  background: linear-gradient(105deg, transparent 42%, rgba(255, 255, 255, 0.85) 50%, transparent 58%) 160% 0 / 260% 100% no-repeat;
}
.abc-skip {
  position: absolute;
  right: max(16px, env(safe-area-inset-right));
  bottom: max(16px, env(safe-area-inset-bottom));
  min-height: 44px;
  padding: 0 18px;
  border: 1px solid rgba(255, 255, 255, 0.34);
  border-radius: 6px;
  background: rgba(4, 6, 12, 0.72);
  color: #fff;
  font: 600 16px/1 "Artery Card", system-ui, sans-serif;
  cursor: pointer;
}
.abc-skip:hover { background: rgba(40, 46, 62, 0.86); }
.abc-skip:focus-visible { outline: 2px solid #fff; outline-offset: 3px; }
@media (max-aspect-ratio: 4/5) {
  .abc-lockup { font-size: clamp(18px, 5.2vw, 34px); }
  .abc-mark { width: min(70vw, 560px); }
  .abc-card[data-card="artery"] .abc-mark { width: min(84vw, 760px); }
}
@media (prefers-reduced-motion: no-preference) {
  .abc-card.is-on .abc-scene { animation: abcPush 3.4s cubic-bezier(0.2, 0.6, 0.3, 1) both; }
  .abc-card.is-on .abc-mark { animation: abcLand 520ms cubic-bezier(0.16, 1, 0.3, 1) both; }
  .abc-card.is-on .abc-sheen { animation: abcSheen 900ms 520ms ease-in-out both; }
  .abc-card.is-on .abc-caption { animation: abcRise 380ms 300ms ease-out both; }
}
@keyframes abcIn { from { opacity: 0; } }
@keyframes abcPush { from { transform: scale(1.07); } }
@keyframes abcLand { from { opacity: 0; transform: scale(1.16); } }
@keyframes abcSheen { to { background-position: -60% 0; } }
@keyframes abcRise { from { opacity: 0; transform: translateY(8px); } }
`;

// The opening sounds, synthesized so there is nothing to download.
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
    // Once per tab, so a reload goes straight to the game
    try {
      if (typeof sessionStorage !== 'undefined' && sessionStorage.getItem(SESSION_BOOT_KEY) === '1') {
        return false;
      }
    } catch (_) {}
    return true;
  }

  static isPlaying() {
    return typeof window !== 'undefined' && Boolean(window.__ARTERY_BOOT_CARDS__);
  }

  /** Take the cards down, for example when loading failed and the player needs to see why. */
  static stop() {
    if (ArteryBootCards.isPlaying()) window.__ARTERY_BOOT_CARDS__.skip();
  }

  static async play(opts = {}) {
    if (typeof document === 'undefined') return;
    if (!opts.force && !ArteryBootCards.shouldAutoPlayOnBoot(opts)) return;
    // A second call joins the cards already on screen.
    if (window.__ARTERY_BOOT_CARDS__) return window.__ARTERY_BOOT_CARDS__.finished;
    const player = new ArteryBootCards(opts);
    window.__ARTERY_BOOT_CARDS__ = player;
    player.finished = player.run().finally(() => { window.__ARTERY_BOOT_CARDS__ = null; });
    return player.finished;
  }

  /**
   * opts.cards          ids or card objects, in order. Default: ['wynter', 'artery']
   * opts.brandBasePath  folder that holds cards/. Default: '/assets/brand'
   * opts.hold           a card id to stop on until the player skips, for screenshots
   */
  constructor(opts = {}) {
    this.opts = opts;
    const base = `${opts.brandBasePath || '/assets/brand'}/cards/`;
    this.cards = (opts.cards || ['wynter', 'artery']).map((c) => {
      const card = typeof c === 'string' ? ARTERY_TITLE_CARDS[c] : c;
      if (!card) throw new Error(`No title card called ${c}`);
      const at = (file) => (/^(\.{0,2}\/|https:|data:)/.test(file) ? file : base + file);
      return { ...card, wide: at(card.wide), tall: at(card.tall), mark: at(card.mark) };
    });
    this.synth = new ConsoleBootSynth();
    this.current = null;
    this._closed = new Promise((resolve) => { this._close = resolve; });
  }

  skip() {
    this.skipped = true;
    this._close();
  }

  _build() {
    if (!document.getElementById('artery-boot-cards-css')) {
      const st = document.createElement('style');
      st.id = 'artery-boot-cards-css';
      st.textContent = BOOT_CARDS_CSS;
      document.head.appendChild(st);
    }
    const make = (tag, className, props = {}) => Object.assign(document.createElement(tag), { className, ...props });
    const root = make('dialog', 'artery-boot-cards', { id: 'artery-boot-cards', tabIndex: -1, autofocus: true });
    root.setAttribute('aria-label', 'Opening titles');
    for (const card of this.cards) {
      const el = make('section', 'abc-card');
      el.dataset.card = card.id;
      el.style.background = card.background;
      const picture = make('picture', '');
      picture.append(
        Object.assign(document.createElement('source'), { media: '(max-aspect-ratio: 4/5)', srcset: card.tall }),
        make('img', 'abc-scene', { src: card.wide, alt: '', fetchPriority: 'high' }),
      );
      const lockup = make('div', 'abc-lockup');
      const mark = make('div', 'abc-mark');
      const logo = make('img', '', { src: card.mark, alt: card.name, width: card.width, height: card.height, fetchPriority: 'high' });
      const sheen = make('i', 'abc-sheen');
      sheen.style.setProperty('--abc-mark', `url("${logo.src}")`);
      mark.append(logo, sheen);
      if (card.above) lockup.append(make('span', 'abc-caption', { textContent: card.above }));
      lockup.append(mark);
      if (card.below) lockup.append(make('span', 'abc-caption', { textContent: card.below }));
      card.canvas = make('canvas', 'abc-motes');
      el.append(picture, card.canvas, lockup);
      root.append(el);
      card.el = el;
      card.logo = logo;
      card.ready = Promise.all([...el.querySelectorAll('img')].map((img) => img.decode().catch(() => null)));
    }
    root.append(make('button', 'abc-skip', { type: 'button', textContent: 'Skip intro' }));

    // The game underneath must never hear a key or a click meant for the cards.
    root.addEventListener('click', (e) => { e.stopPropagation(); this.skip(); });
    root.addEventListener('cancel', (e) => { e.preventDefault(); this.skip(); });
    for (const type of ['keydown', 'keyup', 'pointerdown', 'pointerup']) {
      root.addEventListener(type, (e) => {
        e.stopPropagation();
        if (type !== 'keydown' || e.repeat || e.metaKey || e.ctrlKey || e.altKey || ['Tab', 'Shift'].includes(e.key)) return;
        e.preventDefault();
        this.skip();
      });
    }
    return root;
  }

  async run() {
    const root = this._build();
    document.body.appendChild(root);
    root.showModal();
    // Browsers only allow sound after a click, so this plays on a replay and in the desktop app.
    this.synth.tryUnlock();
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    let shown = 0;
    for (const card of this.cards) {
      await Promise.race([card.ready, this._closed, wait(ART_WAIT_MS)]);
      if (this.skipped) break;
      // A card with no logo says nothing, so a failed download skips it.
      if (!card.logo.naturalWidth) continue;
      for (const c of this.cards) c.el.classList.toggle('is-on', c === card);
      root.dataset.card = card.id;
      this.current = card;
      shown++;
      this._animate(card);
      this._sound(card);
      await Promise.race([this.opts.hold === card.id ? this._closed : wait(CARD_MS), this._closed]);
      if (this.skipped) break;
    }
    // If a download failed, the cards get another chance on the next load.
    if (!this.opts.force && (this.skipped || shown === this.cards.length)) {
      try { sessionStorage.setItem(SESSION_BOOT_KEY, '1'); } catch (_) {}
    }
    root.classList.add('is-fading');
    await wait(260);
    this.current = null;
    root.close();
    root.remove();
    this.synth.close();
  }

  _sound(card) {
    if (!this.synth.isRunning()) return;
    if (card.id === 'wynter') this.synth.playWynterSnesChime();
    if (card.id === 'artery') {
      this.synth.playArteryRibbonWhoosh();
      setTimeout(() => this.synth.playArterySegaChoir(), 460);
    }
  }

  // Snow falls, embers rise. Each mote's place comes from the clock, so there's nothing to update.
  _animate(card) {
    const ctx = card.canvas.getContext('2d');
    if (!card.motes || !ctx || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const embers = card.motes === 'embers';
    const w = card.canvas.width = Math.round(card.canvas.clientWidth * 0.75);
    const h = card.canvas.height = Math.round(card.canvas.clientHeight * 0.75);
    const unit = Math.max(w, h) / 1000;
    const frac = (n) => n - Math.floor(n);
    const start = performance.now();
    const draw = (now) => {
      if (this.current !== card) return;
      const t = (now - start) / 1000;
      ctx.clearRect(0, 0, w, h);
      for (let i = 0; i < 90; i++) {
        const a = frac(i * 0.618034);
        const near = frac(i * 0.7548777);
        const life = frac(frac(i * 0.5698403) + t * (0.05 + near * 0.13));
        const x = frac(a + Math.sin(t * 0.9 + i) * 0.008 + t * (embers ? 0.006 : 0.016)) * w;
        const y = (embers ? 1 - life : life) * h;
        ctx.globalAlpha = (embers ? 1 - life : 0.85) * (0.25 + near * 0.65);
        ctx.fillStyle = embers ? (near > 0.6 ? '#ffb27a' : '#ff4a3d') : '#eaf3ff';
        ctx.beginPath();
        ctx.arc(x, y, unit * (0.8 + near * near * 2.6), 0, Math.PI * 2);
        ctx.fill();
      }
      requestAnimationFrame(draw);
    };
    requestAnimationFrame(draw);
  }
}
