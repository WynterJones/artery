// Artery Video Game UI Pipeline Runtime (`artery-ui.js`)
// Reusable diegetic & tactical game-chrome engine for Artery Bloodlang 3D browser games:
//   1. Switchable physical Game HUD Material Skins (C&C Brass Command, Tac-Ops CRT Phosphor, Hellfire Iron, Spec-Ops Carbon)
//   2. 60 FPS Interactive CRT Tactical Bridge Radar Minimap (live unit blips, Boss markers, & draggable Camera Frustum `[  ]`)
//   3. PS2 Delayed-Damage Hit-Trail Armor Gauges (white-hot impact flash + delayed catch-up bar)
//   4. Zero-file WebAudio tactile mechanical cockpit switch clicks

export const ARTERY_UI_SKINS = [
  {
    id: 'c_and_c_brass',
    name: '01 C&C Brass Command',
    tag: 'Default PS2 War Rig',
    desc: 'Brushed dark gunmetal armor plates, hammered war-brass chamfered trims, and tactile amber strike triggers.',
  },
  {
    id: 'tac_phosphor',
    name: '02 Tac-Ops Phosphor',
    tag: 'Field Radar Visor',
    desc: 'Olive-slate titanium housing with emerald CRT phosphor telemetry and high-contrast ordnance triggers.',
  },
  {
    id: 'hellfire_iron',
    name: '03 Hellfire Ironclad',
    tag: 'Siege Foundry',
    desc: 'Scorched obsidian cast-iron plates with forged bronze rivets and volcanic ember warning lamps.',
  },
  {
    id: 'spec_ops_stealth',
    name: '04 Spec-Ops Stealth',
    tag: 'Night Raid Carbon',
    desc: 'Matte stealth carbon armor with cold steel bevels and high-visibility tactical gold readouts.',
  },
];

export class ArteryUiSkinManager {
  constructor(root = document.documentElement) {
    this.root = root;
    this.activeId = 'c_and_c_brass';
    this.setSkin('c_and_c_brass');
  }

  setSkin(id) {
    const found = ARTERY_UI_SKINS.find((s) => s.id === id) || ARTERY_UI_SKINS[0];
    this.activeId = found.id;
    this.root.dataset.arteryUi = found.id;
    return found;
  }

  cycleSkin() {
    const idx = ARTERY_UI_SKINS.findIndex((s) => s.id === this.activeId);
    const next = ARTERY_UI_SKINS[(idx + 1) % ARTERY_UI_SKINS.length];
    return this.setSkin(next.id);
  }
}

export class ArteryDelayedArmorGauge {
  constructor(fillEl, trailEl) {
    this.fillEl = fillEl;
    this.trailEl = trailEl;
    this.actual = 100;
    this.trail = 100;
    this.holdTimer = 0;
  }

  update(dt, hp, maxHp) {
    const pct = Math.max(0, Math.min(100, (hp / Math.max(1, maxHp)) * 100));
    if (pct < this.actual - 0.15) {
      // Fresh damage hit: hold white-gold trail bar briefly before draining
      this.holdTimer = Math.max(this.holdTimer, 0.28);
    } else if (pct > this.trail) {
      this.trail = pct;
    }
    this.actual = pct;

    if (this.holdTimer > 0) {
      this.holdTimer = Math.max(0, this.holdTimer - dt);
    } else if (this.trail > this.actual) {
      this.trail = Math.max(this.actual, this.trail - dt * 46.0);
    }

    if (this.fillEl) this.fillEl.style.width = `${this.actual.toFixed(1)}%`;
    if (this.trailEl) this.trailEl.style.width = `${this.trail.toFixed(1)}%`;
  }
}

export class ArteryBridgeRadar {
  constructor(canvas, onScrubWorldX) {
    this.canvas = canvas;
    this.ctx = canvas ? canvas.getContext('2d') : null;
    this.onScrubWorldX = onScrubWorldX;
    this.halfWorldX = 19.0;
    this.halfWorldZ = 4.6;
    this.dragging = false;

    if (this.canvas) {
      this._bindPointer();
    }
  }

  _clientToWorldX(clientX) {
    const r = this.canvas.getBoundingClientRect();
    if (r.width <= 1) return 0;
    const norm = Math.max(0, Math.min(1, (clientX - r.left) / r.width));
    return (norm * 2 - 1) * 16.5;
  }

  _bindPointer() {
    this.canvas.addEventListener('pointerdown', (e) => {
      this.dragging = true;
      try { this.canvas.setPointerCapture(e.pointerId); } catch (_) {}
      if (this.onScrubWorldX) this.onScrubWorldX(this._clientToWorldX(e.clientX));
    });
    this.canvas.addEventListener('pointermove', (e) => {
      if (!this.dragging) return;
      if (this.onScrubWorldX) this.onScrubWorldX(this._clientToWorldX(e.clientX));
    });
    const end = (e) => {
      if (!this.dragging) return;
      this.dragging = false;
      try { this.canvas.releasePointerCapture(e.pointerId); } catch (_) {}
    };
    this.canvas.addEventListener('pointerup', end);
    this.canvas.addEventListener('pointercancel', end);
  }

  render(units, camPanX, visibleHalfSpanX, timeSec = 0) {
    if (!this.canvas || !this.ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(60, this.canvas.clientWidth);
    const h = Math.max(20, this.canvas.clientHeight);
    const pw = Math.floor(w * dpr);
    const ph = Math.floor(h * dpr);
    if (this.canvas.width !== pw || this.canvas.height !== ph) {
      this.canvas.width = pw;
      this.canvas.height = ph;
    }

    const ctx = this.ctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // 1. Recessed CRT Phosphor Scope Background
    ctx.fillStyle = '#060a0e';
    ctx.fillRect(0, 0, w, h);

    // Subtle bridge lane deck & range gridlines
    const deckTop = Math.round(h * 0.20);
    const deckH = Math.round(h * 0.60);
    ctx.fillStyle = 'rgba(26, 38, 52, 0.72)';
    ctx.fillRect(6, deckTop, w - 12, deckH);

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
    ctx.lineWidth = 1;
    for (const gx of [0.25, 0.5, 0.75]) {
      const px = Math.round(w * gx) + 0.5;
      ctx.beginPath();
      ctx.moveTo(px, 2);
      ctx.lineTo(px, h - 2);
      ctx.stroke();
    }

    // West Army Bastion & East Demon Hell-Rift end blocks
    ctx.fillStyle = '#22c55e';
    ctx.fillRect(2, deckTop - 1, 4, deckH + 2);
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(w - 6, deckTop - 1, 4, deckH + 2);

    // 2. Live Unit Blips
    const mapX = (wx) => 7 + ((wx + this.halfWorldX) / (this.halfWorldX * 2)) * (w - 14);
    const mapY = (wz) => deckTop + 2 + ((wz + this.halfWorldZ) / (this.halfWorldZ * 2)) * Math.max(4, deckH - 4);

    for (const u of units) {
      if (!u.alive) continue;
      const px = mapX(u.x);
      const py = mapY(u.z);
      const isBoss = u.elite === 2;
      if (isBoss) {
        const pulse = 3.4 + Math.sin(timeSec * 8.0) * 0.8;
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(Math.PI * 0.25);
        ctx.fillStyle = u.team === 0 ? '#fde047' : '#fb7185';
        ctx.fillRect(-pulse * 0.7, -pulse * 0.7, pulse * 1.4, pulse * 1.4);
        ctx.restore();
      } else if (u.kind === 1) {
        // M41 Bulldog Tank: crisp gold square pip
        ctx.fillStyle = '#facc15';
        ctx.fillRect(px - 2.3, py - 2.0, 4.6, 4.0);
      } else {
        ctx.fillStyle = u.team === 0 ? '#4ade80' : '#f87171';
        ctx.beginPath();
        ctx.arc(px, py, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 3. Active Camera Frustum Bracket `[   ]`
    const leftX = Math.max(2, mapX(camPanX - visibleHalfSpanX));
    const rightX = Math.min(w - 2, mapX(camPanX + visibleHalfSpanX));
    const bw = Math.max(12, rightX - leftX);

    ctx.fillStyle = 'rgba(250, 204, 21, 0.10)';
    ctx.fillRect(leftX, 2, bw, h - 4);

    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 1.5;
    const arm = 4.5;
    ctx.beginPath();
    // Left bracket `[`
    ctx.moveTo(leftX + arm, 2.5);
    ctx.lineTo(leftX, 2.5);
    ctx.lineTo(leftX, h - 2.5);
    ctx.lineTo(leftX + arm, h - 2.5);
    // Right bracket `]`
    ctx.moveTo(leftX + bw - arm, 2.5);
    ctx.lineTo(leftX + bw, 2.5);
    ctx.lineTo(leftX + bw, h - 2.5);
    ctx.lineTo(leftX + bw - arm, h - 2.5);
    ctx.stroke();
  }
}

export class ArteryUiClickSynth {
  constructor(audioBank) {
    this.audioBank = audioBank;
  }

  click(freq = 640, dur = 0.032, gainVal = 0.06) {
    const bank = this.audioBank;
    if (!bank || bank.muted) return;
    bank.unlock();
    const ctx = bank.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.48, now + dur);
    g.gain.setValueAtTime(gainVal, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.005);
  }
}
