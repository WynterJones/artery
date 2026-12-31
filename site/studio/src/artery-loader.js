// Artery loading screen (`artery-loader.js`): the game's key art and real progress from the first paint,
// with the standard Wynter.ai and Artery title cards playing over it on a fresh visit.

import { ArteryBootCards } from './artery-boot-cards.js?v=12d19132d5';

export const ARTERY_BOOT_CSS = `
.artery-boot-loader {
  position: absolute;
  inset: 0;
  z-index: 65;
  overflow: hidden;
  background: #06080c;
  color: #f8fafc;
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  padding: clamp(16px, 3.8vw, 44px);
  user-select: none;
  transition: opacity 240ms ease-out, transform 240ms ease-out;
}
.artery-boot-loader[hidden] {
  display: none !important;
}
.artery-boot-loader.is-closing {
  opacity: 0;
  transform: scale(1.018);
  pointer-events: none;
}
.abl-art {
  position: absolute;
  inset: 0;
  background-position: center center;
  background-size: cover;
  background-repeat: no-repeat;
  opacity: 0.44;
  transform: scale(1.03);
  animation: ablArtDrift 8s ease-out forwards;
}
.abl-vignette {
  position: absolute;
  inset: 0;
  background:
    repeating-linear-gradient(180deg, rgba(0,0,0,0) 0px, rgba(0,0,0,0) 2px, rgba(0,0,0,0.22) 3px, rgba(0,0,0,0.22) 4px),
    radial-gradient(circle at 50% 38%, rgba(8,11,16,0.20) 0%, rgba(6,8,12,0.82) 72%, rgba(4,6,10,0.96) 100%),
    linear-gradient(180deg, rgba(5,7,11,0.35) 0%, rgba(5,7,11,0.18) 46%, rgba(5,7,11,0.95) 100%);
}
.abl-deck {
  position: relative;
  z-index: 2;
  width: min(620px, 100%);
  padding: clamp(16px, 2.4vw, 24px) clamp(18px, 2.8vw, 28px);
  background: linear-gradient(180deg, rgba(16, 21, 30, 0.94) 0%, rgba(9, 12, 18, 0.97) 100%);
  border: 1px solid rgba(232, 162, 58, 0.48);
  clip-path: polygon(0 14px, 14px 0, calc(100% - 14px) 0, 100% 14px, 100% 100%, 0 100%);
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.12), 0 22px 54px rgba(0, 0, 0, 0.85);
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.abl-crest-row {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
}
.abl-logo {
  max-width: min(290px, 62vw);
  max-height: 82px;
  width: auto;
  height: auto;
  display: block;
  transform: rotate(-2.2deg);
  transform-origin: bottom left;
  filter: drop-shadow(0 8px 18px rgba(0, 0, 0, 0.85));
}
.abl-title-fallback {
  font-family: "Chakra Petch", system-ui, -apple-system, sans-serif;
  font-size: clamp(1.35rem, 2.8vw, 1.95rem);
  font-weight: 700;
  letter-spacing: 0.05em;
  color: #f8fafc;
  text-transform: uppercase;
}
.abl-pct {
  font-family: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: clamp(1.25rem, 2.4vw, 1.65rem);
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  min-width: 4.2ch;
  text-align: right;
  color: var(--abl-accent, #e8a23a);
  line-height: 1;
  white-space: nowrap;
}
.abl-sr-progress {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  clip-path: inset(50%);
  border: 0;
  appearance: none;
}
.abl-hw-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  font-family: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.72rem;
  font-weight: 700;
  letter-spacing: 0.06em;
  color: #cbd5e1;
}
.abl-hw-tag {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  white-space: nowrap;
}
.abl-led {
  width: 8px;
  height: 8px;
  background: var(--abl-hi, #c6f03c);
  box-shadow: 0 0 10px var(--abl-hi, #c6f03c);
  animation: ablLedBlink 640ms steps(2, end) infinite;
}
.abl-led.is-fault {
  background: #ef4444;
  box-shadow: 0 0 10px #ef4444;
  animation: none;
}
.abl-segments {
  display: grid;
  grid-template-columns: repeat(16, minmax(0, 1fr));
  gap: 5px;
  height: 16px;
  padding: 2px 3px;
  background: rgba(4, 6, 10, 0.88);
  border: 1px solid rgba(226, 232, 240, 0.2);
}
.abl-seg {
  display: block;
  height: 100%;
  transform: skewX(-16deg);
  background: rgba(148, 163, 184, 0.16);
  transition: background-color 90ms ease, box-shadow 90ms ease;
}
.abl-seg.is-boot-pulse {
  animation: ablPreJsPulse 1.1s ease-in-out infinite alternate;
}
.abl-seg.is-lit {
  background: linear-gradient(180deg, var(--abl-accent-bright, #fde68a) 0%, var(--abl-accent, #e8a23a) 100%);
  box-shadow: 0 0 10px rgba(232, 162, 58, 0.45);
  animation: none;
}
.abl-seg.is-head {
  background: var(--abl-hi, #c6f03c);
  box-shadow: 0 0 12px var(--abl-hi, #c6f03c);
}
.abl-stage-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  font-family: "Chakra Petch", system-ui, -apple-system, sans-serif;
  font-size: 0.80rem;
  font-weight: 700;
  letter-spacing: 0.04em;
  color: #f8fafc;
}
.abl-tip {
  font-family: "Inter", system-ui, -apple-system, sans-serif;
  font-size: 0.78rem;
  line-height: 1.38;
  color: #cbd5e1;
  border-top: 1px solid rgba(226, 232, 240, 0.12);
  padding-top: 8px;
}
@keyframes ablLedBlink {
  0%, 55% { opacity: 1; }
  56%, 100% { opacity: 0.25; }
}
@keyframes ablPreJsPulse {
  from { background: rgba(232, 162, 58, 0.22); }
  to { background: rgba(232, 162, 58, 0.78); }
}
@keyframes ablArtDrift {
  from { transform: scale(1.045); }
  to { transform: scale(1.0); }
}
@media (prefers-reduced-motion: reduce) {
  .abl-art, .abl-led, .abl-seg.is-boot-pulse { animation: none !important; }
  .artery-boot-loader { transition-duration: 0.01ms !important; }
}
`;

export class ArteryBootLoader {
  static attach(opts = {}) {
    return new ArteryBootLoader(opts);
  }

  constructor(opts = {}) {
    this.id = opts.id || 'boot-loader';
    this.pct = 0;
    this.closed = false;
    this.tips = Array.isArray(opts.tips) && opts.tips.length ? opts.tips : null;
    this._tipIdx = 0;
    this._tipTimer = null;

    if (!document.getElementById('artery-boot-css')) {
      const st = document.createElement('style');
      st.id = 'artery-boot-css';
      st.textContent = ARTERY_BOOT_CSS;
      document.head.appendChild(st);
    }

    this.el = document.getElementById(this.id);
    if (!this.el) {
      const host = opts.host || document.getElementById('arena-shell') || document.getElementById('game') || document.body;
      this.el = document.createElement('div');
      this.el.id = this.id;
      this.el.className = 'artery-boot-loader';
      this.el.setAttribute('role', 'status');
      this.el.setAttribute('aria-live', 'off');
      host.appendChild(this.el);
    } else {
      this.el.classList.add('artery-boot-loader');
    }

    if (opts.accent) this.el.style.setProperty('--abl-accent', opts.accent);
    if (opts.accentBright) this.el.style.setProperty('--abl-accent-bright', opts.accentBright);
    if (opts.highlight) this.el.style.setProperty('--abl-hi', opts.highlight);

    // Ensure 16 physical slanted console progress segments are wired
    let segWrap = this.el.querySelector('.abl-segments');
    if (!segWrap && opts.autoBuild !== false) {
      this._populateMarkup(opts);
      segWrap = this.el.querySelector('.abl-segments');
    }

    this.segs = segWrap ? Array.from(segWrap.querySelectorAll('.abl-seg')) : [];
    if (segWrap && this.segs.length < 16) {
      segWrap.replaceChildren();
      this.segs = [];
      for (let i = 0; i < 16; i++) {
        const s = document.createElement('i');
        s.className = 'abl-seg';
        segWrap.appendChild(s);
        this.segs.push(s);
      }
    }

    this.pctEl = this.el.querySelector('#abl-pct, .abl-pct');
    this.stageEl = this.el.querySelector('#loader-msg, #abl-stage, .abl-stage');
    this.tipEl = this.el.querySelector('#abl-tip, .abl-tip');
    this.ledEl = this.el.querySelector('.abl-led');
    this.fillEl = this.el.querySelector('#loader-fill');
    this.progEl = this.el.querySelector('progress.abl-sr-progress');
    if (!this.progEl) {
      const pr = document.createElement('progress');
      pr.className = 'abl-sr-progress';
      pr.max = 100;
      pr.value = 12;
      if (this.stageEl && this.stageEl.id) pr.setAttribute('aria-labelledby', this.stageEl.id);
      else pr.setAttribute('aria-label', 'Loading game assets');
      this.el.appendChild(pr);
      this.progEl = pr;
    }

    if (this.tips && this.tipEl && this.tips.length > 1) {
      this._tipTimer = setInterval(() => {
        if (this.closed || !this.tipEl) return;
        this._tipIdx = (this._tipIdx + 1) % this.tips.length;
        this.tipEl.textContent = this.tips[this._tipIdx];
      }, 2400);
    }

    this.setProgress(opts.initialPct ?? 0.12, opts.initialStage || 'MOUNTING BLOOD WASM KERNEL');

    // The title cards play on top while everything below loads.
    this._bootCardsPromise = (opts.bootCards === false)
      ? Promise.resolve()
      : ArteryBootCards.play({
          saveManager: opts.saveManager || null,
          brandBasePath: opts.brandBasePath || '/assets/brand',
          cards: opts.cards,
        }).catch((err) => console.error('Title cards:', err));
  }

  _populateMarkup(opts) {
    this.el.replaceChildren();
    if (opts.artUrl) {
      const art = document.createElement('div');
      art.className = 'abl-art';
      art.style.backgroundImage = `url("${opts.artUrl}")`;
      this.el.appendChild(art);
    }
    const vig = document.createElement('div');
    vig.className = 'abl-vignette';
    this.el.appendChild(vig);

    const deck = document.createElement('div');
    deck.className = 'abl-deck';

    const crestRow = document.createElement('div');
    crestRow.className = 'abl-crest-row';
    if (opts.logoUrl) {
      const img = document.createElement('img');
      img.className = 'abl-logo';
      img.src = opts.logoUrl;
      img.alt = opts.title || 'Game';
      crestRow.appendChild(img);
    } else {
      const tf = document.createElement('strong');
      tf.className = 'abl-title-fallback';
      tf.textContent = opts.title || 'ARTERY 3D';
      crestRow.appendChild(tf);
    }
    const pct = document.createElement('span');
    pct.id = 'abl-pct';
    pct.className = 'abl-pct';
    pct.textContent = '12%';
    crestRow.appendChild(pct);

    const hwRow = document.createElement('div');
    hwRow.className = 'abl-hw-row';
    const hwTag = document.createElement('span');
    hwTag.className = 'abl-hw-tag';
    const led = document.createElement('i');
    led.className = 'abl-led';
    const hwText = document.createElement('span');
    hwText.textContent = opts.engineLabel || 'POWERED BY ARTERY';
    hwTag.append(led, hwText);
    const subTag = document.createElement('span');
    subTag.textContent = opts.subtitle || '60 FPS CONSOLE RUNTIME';
    hwRow.append(hwTag, subTag);

    const segs = document.createElement('div');
    segs.className = 'abl-segments';
    segs.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < 16; i++) {
      const s = document.createElement('i');
      s.className = 'abl-seg';
      segs.appendChild(s);
    }

    const stageRow = document.createElement('div');
    stageRow.className = 'abl-stage-row';
    const stageLbl = document.createElement('span');
    stageLbl.id = 'loader-msg';
    stageLbl.className = 'abl-stage';
    stageLbl.textContent = opts.initialStage || 'MOUNTING BLOOD WASM KERNEL';
    stageRow.appendChild(stageLbl);

    deck.append(crestRow, hwRow, segs, stageRow);

    if (opts.tip || (this.tips && this.tips[0])) {
      const tip = document.createElement('div');
      tip.id = 'abl-tip';
      tip.className = 'abl-tip';
      tip.textContent = opts.tip || this.tips[0];
      deck.appendChild(tip);
    }

    this.el.appendChild(deck);
  }

  setProgress(pct01, stageLabel = null) {
    if (this.closed) return;
    const clamped = Math.max(this.pct, Math.max(0, Math.min(1, Number(pct01) || 0)));
    this.pct = clamped;
    const pctInt = Math.round(clamped * 100);
    if (this.pctEl) this.pctEl.textContent = `${String(pctInt).padStart(2, '0')}%`;
    if (this.fillEl) this.fillEl.style.width = `${pctInt}%`;
    if (this.progEl) this.progEl.value = pctInt;
    if (stageLabel && this.stageEl) this.stageEl.textContent = stageLabel;

    const litCount = Math.max(1, Math.round(clamped * this.segs.length));
    for (let i = 0; i < this.segs.length; i++) {
      const seg = this.segs[i];
      seg.classList.remove('is-boot-pulse');
      const lit = i < litCount;
      seg.classList.toggle('is-lit', lit);
      seg.classList.toggle('is-head', i === litCount - 1 && pctInt < 100);
    }
  }

  fail(message = 'WEBGL2 + WASM REQUIRED') {
    ArteryBootCards.stop();
    if (this.el) this.el.style.visibility = '';
    if (this._tipTimer) {
      clearInterval(this._tipTimer);
      this._tipTimer = null;
    }
    if (this.ledEl) this.ledEl.classList.add('is-fault');
    if (this.stageEl) this.stageEl.textContent = `BOOT FAULT · ${message}`;
  }

  async finish(finalStage = 'FIRST FRAME LOCKED') {
    if (this.closed) return;
    this.setProgress(1.0, finalStage);
    if (this._tipTimer) {
      clearInterval(this._tipTimer);
      this._tipTimer = null;
    }
    // Two drawn frames, so the canvas behind the splash is really painted.
    await new Promise((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(resolve));
    });
    // If the title cards are still up, the last one opens straight onto the game.
    const covered = Boolean(this.el) && ArteryBootCards.isPlaying();
    if (covered) this.el.style.visibility = 'hidden';
    await this._bootCardsPromise;
    this.closed = true;
    if (!this.el) return;
    if (covered) {
      this.el.hidden = true;
      return;
    }
    this.el.classList.add('is-closing');
    const reduced = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    await new Promise((resolve) => setTimeout(resolve, reduced ? 20 : 240));
    this.el.hidden = true;
  }
}
