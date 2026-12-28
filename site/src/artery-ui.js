// Artery Video Game UI & Cutscene Pipeline Runtime (`artery-ui.js`)
// Reusable zero-web-UI diegetic console chrome & 3D cutscene engine for Artery Bloodlang 3D browser games:
//   1. Switchable physical Game HUD Material Skins (C&C Brass Command, Tac-Ops CRT Phosphor, Hellfire Iron, Spec-Ops Carbon)
//   2. Canonical PS2 / Arcade Polygon Blade & Diegetic Pod Silhouettes (`ARTERY_BLADE_CLIPS` — zero rectangular web cards)
//   3. 60 FPS Interactive CRT Tactical Bridge Radar Minimap (live unit blips, Boss markers, & draggable Camera Frustum `[  ]`)
//   4. PS2 Delayed-Damage Hit-Trail Armor Gauges (white-hot impact flash + delayed catch-up bar)
//   5. `ArteryCutsceneDirector` — Keyframed 3D Camera Crane/Dolly/Whip-Pan & Actor Sequencer synced to voice timelines
//   6. `auditArteryGameUiDom()` — Deterministic runtime DOM audit refusing web `<header>` navbars, prose `<p>` title blurbs,
//      pill toolbars, or HUD bars leaking onto the Title Screen.

export const ARTERY_BLADE_CLIPS = {
  menuHero: 'polygon(16px 0, calc(100% - 22px) 0, 100% 50%, calc(100% - 22px) 100%, 0 100%, 0 16px)',
  menuBlade: 'polygon(12px 0, calc(100% - 16px) 0, 100% 50%, calc(100% - 16px) 100%, 0 100%, 0 12px)',
  hudPodLeft: 'polygon(0 0, calc(100% - 16px) 0, 100% 16px, calc(100% - 8px) 100%, 0 100%)',
  hudPodRight: 'polygon(16px 0, 100% 0, 100% 100%, 8px 100%, 0 16px)',
  radarScope: 'polygon(12px 0, calc(100% - 12px) 0, 100% 12px, calc(100% - 8px) 100%, 8px 100%, 0 12px)',
  slotCabinet: 'polygon(22px 0, calc(100% - 22px) 0, 100% 24px, 100% calc(100% - 8px), calc(100% - 8px) 100%, 8px 100%, 0 calc(100% - 8px), 0 24px)',
};

export const ARTERY_UI_SKINS = [
  {
    id: 'c_and_c_brass',
    name: '01 C&C Brass Command',
    tag: 'Default PS2 War Rig',
    desc: 'Cast olive-iron armor pods, hammered war-brass chamfered arcade blades, and illuminated ruby-amber push triggers.',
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
  constructor(canvas, onScrubWorldX, opts = {}) {
    this.canvas = canvas;
    this.ctx = canvas ? canvas.getContext('2d') : null;
    this.onScrubWorldX = onScrubWorldX;
    this.halfWorldX = opts.halfWorldX ?? 35.5;
    this.halfWorldZ = opts.halfWorldZ ?? 7.8;
    this.dragging = false;

    if (this.canvas) {
      this._bindPointer();
    }
  }

  _clientToWorldX(clientX) {
    const r = this.canvas.getBoundingClientRect();
    if (r.width <= 1) return 0;
    const norm = Math.max(0, Math.min(1, (clientX - r.left) / r.width));
    return (norm * 2 - 1) * (this.halfWorldX * 0.88);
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

    // 1. Recessed CRT Phosphor Scope Background + Subtle Phosphor Scanlines
    ctx.fillStyle = '#040907';
    ctx.fillRect(0, 0, w, h);

    const deckTop = Math.round(h * 0.20);
    const deckH = Math.round(h * 0.60);
    ctx.fillStyle = 'rgba(18, 42, 30, 0.78)';
    ctx.fillRect(6, deckTop, w - 12, deckH);

    ctx.strokeStyle = 'rgba(74, 222, 128, 0.18)';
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
      const isBoss = u.elite === 2 || u.kind === 5;
      if (isBoss) {
        const pulse = 3.5 + Math.sin(timeSec * 8.0) * 0.8;
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(Math.PI * 0.25);
        ctx.fillStyle = u.team === 0 ? '#fde047' : '#fb7185';
        ctx.fillRect(-pulse * 0.7, -pulse * 0.7, pulse * 1.4, pulse * 1.4);
        ctx.restore();
      } else if (u.kind === 1) {
        ctx.fillStyle = '#facc15';
        ctx.fillRect(px - 2.4, py - 2.0, 4.8, 4.0);
      } else if (u.kind === 4) {
        // Warlock caster blip (magenta arcane diamond)
        ctx.fillStyle = '#e879f9';
        ctx.fillRect(px - 1.9, py - 1.9, 3.8, 3.8);
      } else {
        ctx.fillStyle = u.team === 0 ? '#4ade80' : (u.kind === 3 ? '#fb923c' : '#f87171');
        ctx.beginPath();
        ctx.arc(px, py, 1.85, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 3. Active Camera Frustum Bracket `[   ]`
    const leftX = Math.max(2, mapX(camPanX - visibleHalfSpanX));
    const rightX = Math.min(w - 2, mapX(camPanX + visibleHalfSpanX));
    const bw = Math.max(12, rightX - leftX);

    ctx.fillStyle = 'rgba(250, 204, 21, 0.12)';
    ctx.fillRect(leftX, 2, bw, h - 4);

    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 1.6;
    const arm = 4.5;
    ctx.beginPath();
    ctx.moveTo(leftX + arm, 2.5);
    ctx.lineTo(leftX, 2.5);
    ctx.lineTo(leftX, h - 2.5);
    ctx.lineTo(leftX + arm, h - 2.5);
    ctx.moveTo(leftX + bw - arm, 2.5);
    ctx.lineTo(leftX + bw, 2.5);
    ctx.lineTo(leftX + bw, h - 2.5);
    ctx.lineTo(leftX + bw - arm, h - 2.5);
    ctx.stroke();
  }
}

function easeSmooth(t) {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

function easeOutCubic(t) {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 3);
}

function lerpNum(a, b, t) {
  return a + (b - a) * t;
}

/**
 * ArteryCutsceneDirector — Keyframed 3D Camera Crane/Dolly/Whip-Pan & Timed Event Sequencer.
 * Evaluates smooth multi-keyframe camera paths + one-shot story FX callbacks synced to millisecond voice timelines.
 */
export class ArteryCutsceneDirector {
  constructor() {
    this.keyframes = [];
    this.events = [];
    this.fired = new Set();
  }

  loadTimeline(keyframes = [], events = []) {
    this.keyframes = [...keyframes].sort((a, b) => a.ms - b.ms);
    this.events = [...events].sort((a, b) => a.ms - b.ms);
    this.fired.clear();
  }

  evaluateCamera(curMs, reducedMotion = false) {
    if (this.keyframes.length === 0) return null;
    if (curMs <= this.keyframes[0].ms) {
      return { ...this.keyframes[0], snap: true };
    }
    const last = this.keyframes[this.keyframes.length - 1];
    if (curMs >= last.ms) {
      return { ...last, snap: true };
    }
    let idx = 0;
    for (let i = 0; i < this.keyframes.length - 1; i++) {
      if (curMs >= this.keyframes[i].ms && curMs < this.keyframes[i + 1].ms) {
        idx = i;
        break;
      }
    }
    const k0 = this.keyframes[idx];
    const k1 = this.keyframes[idx + 1];
    if (k1.cut || reducedMotion) {
      return { ...(curMs >= k1.ms - 16 ? k1 : k0), snap: true };
    }
    const span = Math.max(1, k1.ms - k0.ms);
    const rawT = (curMs - k0.ms) / span;
    const t = k1.ease === 'whip' ? easeOutCubic(rawT) : (k1.ease === 'linear' ? rawT : easeSmooth(rawT));
    return {
      panX: lerpNum(k0.panX ?? 0, k1.panX ?? 0, t),
      yaw: lerpNum(k0.yaw ?? 0, k1.yaw ?? 0, t),
      pitch: lerpNum(k0.pitch ?? 0.36, k1.pitch ?? 0.36, t),
      dist: lerpNum(k0.dist ?? 18, k1.dist ?? 18, t),
      targetY: lerpNum(k0.targetY ?? 1.35, k1.targetY ?? 1.35, t),
      targetZ: lerpNum(k0.targetZ ?? 0.08, k1.targetZ ?? 0.08, t),
      vfov: lerpNum(k0.vfov ?? 0.50, k1.vfov ?? 0.50, t),
      snap: true,
    };
  }

  stepEvents(curMs, ctx) {
    for (let i = 0; i < this.events.length; i++) {
      const ev = this.events[i];
      if (curMs >= ev.ms && !this.fired.has(i)) {
        this.fired.add(i);
        if (typeof ev.run === 'function') ev.run(ctx);
      }
    }
  }
}

/**
 * Hard 3-pass elliptical Tank-Hull vs Infantry/Monster actor separation for 3D cutscenes & dioramas.
 * Guarantees soldiers and monsters never clip through M41 Tank hulls or 3D Slot Rig props during choreographed shots!
 */
export function resolveActorHullCollisions(units = [], slotProp = null) {
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < units.length; i++) {
      const a = units[i];
      if (!a || !a.alive || (a.y ?? 0) > 1.8 || (a.y ?? 0) < -1.6) continue;

      if (slotProp && slotProp.visible && (slotProp.y ?? 0) <= 1.8) {
        const rx = (a.kind === 1 ? 3.55 : 1.85) * (slotProp.scale || 1);
        const rz = (a.kind === 1 ? 2.65 : 1.65) * (slotProp.scale || 1);
        const dx = a.x - (slotProp.x || 0);
        const dz = a.z - (slotProp.z || 0);
        const n = Math.hypot(dx / rx, dz / rz);
        if (n < 1.0) {
          const ux = n > 0.02 ? (dx / rx) / n : 0;
          const uz = n > 0.02 ? (dz / rz) / n : (i % 2 === 0 ? 1 : -1);
          a.x = (slotProp.x || 0) + ux * (rx + 0.08);
          a.z = (slotProp.z || 0) + uz * (rz + 0.08);
        }
      }

      for (let j = i + 1; j < units.length; j++) {
        const b = units[j];
        if (!b || !b.alive || (b.y ?? 0) > 1.8 || (b.y ?? 0) < -1.6) continue;
        const aTank = a.kind === 1;
        const bTank = b.kind === 1;
        if (aTank !== bTank) {
          const tk = aTank ? a : b;
          const inf = aTank ? b : a;
          const infR = (inf.kind === 5 ? 1.52 : (inf.kind === 2 ? 0.98 : 0.78)) * (inf.scale || 1);
          const rx = 2.52 * (tk.scale || 1) + infR;
          const rz = 1.66 * (tk.scale || 1) + infR;
          const dx = inf.x - tk.x;
          const dz = inf.z - tk.z;
          const n = Math.hypot(dx / rx, dz / rz);
          if (n < 1.0) {
            const ux = n > 0.02 ? (dx / rx) / n : 0;
            const uz = n > 0.02 ? (dz / rz) / n : ((i + j) % 2 === 0 ? 1 : -1);
            inf.x = tk.x + ux * (rx + 0.08);
            inf.z = tk.z + uz * (rz + 0.08);
          }
        } else if (!aTank && !bTank) {
          const ra = (a.kind === 5 ? 1.45 : 0.76) * (a.scale || 1);
          const rb = (b.kind === 5 ? 1.45 : 0.76) * (b.scale || 1);
          const minSep = ra + rb;
          const dx = b.x - a.x;
          const dz = b.z - a.z;
          const d = Math.hypot(dx, dz);
          if (d < minSep) {
            const push = (minSep - d) * 0.52;
            const nx = d > 0.02 ? dx / d : 1;
            const nz = d > 0.02 ? dz / d : 0;
            a.x -= nx * push; a.z -= nz * push;
            b.x += nx * push; b.z += nz * push;
          }
        }
      }
    }
  }
  return units;
}

/**
 * Deterministic runtime DOM verifier refusing web-style UI inside any Artery game arena.
 */
export function auditArteryGameUiDom(arenaRoot = document.getElementById('arena-shell')) {
  const issues = [];
  if (!arenaRoot) return { ok: false, issues: ['missing #arena-shell'] };

  if (arenaRoot.dataset.arteryChrome !== 'console') {
    issues.push('arena missing data-artery-chrome="console"');
  }
  if (arenaRoot.querySelector('header')) {
    issues.push('banned <header> web navbar inside game arena');
  }

  const titleScreen = arenaRoot.querySelector('#title-screen');
  if (titleScreen && titleScreen.querySelector('p')) {
    issues.push('banned <p> marketing paragraph inside #title-screen');
  }

  const battleHud = arenaRoot.querySelector('#battle-hud');
  if (arenaRoot.dataset.screen === 'title' && battleHud) {
    const cs = window.getComputedStyle(battleHud);
    if (cs.display !== 'none' && cs.visibility !== 'hidden') {
      issues.push('in-match #battle-hud visible on Title Screen');
    }
  }

  if (arenaRoot.dataset.screen === 'battle' && battleHud) {
    const r = battleHud.getBoundingClientRect();
    const cs = window.getComputedStyle(battleHud);
    if (r.width >= window.innerWidth * 0.94 && cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundImage !== 'none') {
      issues.push('full-width opaque navbar background across #battle-hud (must be transparent container with detached corner armor pods)');
    }
  }

  for (const btn of arenaRoot.querySelectorAll('button')) {
    const cs = window.getComputedStyle(btn);
    const br = parseFloat(cs.borderTopLeftRadius) || 0;
    if (br > 14) {
      issues.push(`SaaS pill border-radius (${br}px) on game button #${btn.id || btn.className}`);
    }
  }

  return { ok: issues.length === 0, issues };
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
