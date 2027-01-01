// @artery/sdk — Game Juice, Forgiving Controls & Arcade Feel Director (`artery-juice.js`)
// First-class zero-GC game-feel & forgiving-mechanics engine shared across Artery loops and titles:
//   - Platform & ledge Coyote Time (`130 ms` grace after leaving ground)
//   - Stealth Detection Coyote Grace (`1,350 ms` reaction buffer + 1.85x fast cover decay)
//   - Pre-allocated 8-slot Action / Jump / Reload / Cuff Input Ring-Buffer (`150 ms`)
//   - Variable Short-Hop Jump-Cut & Apex Hang-Time (`0.48x` gravity near jump peak)
//   - Ledge Corner-Nudge (`0.28 m` forgiving lip clearance on upward jumps)
//   - Soft Aim-Assist / Bullet Magnetism Cone (`3.2°` subtle chest/head attraction)
//   - Hit-Stop Freeze Frames (`35–55 ms` impact time-dilation), Camera Kick Spring & Delayed Trauma Bar
//   - Near-Miss Graze Detector, Decaying Combo Multiplier & Zero-Scroll Arcade Rank Medallion SVG

export const JUICE_PHASE = Object.freeze({
  IDLE: 0,
  HITSTOP: 1,
  RECOVER: 2,
});

export const GRADE_TIER = Object.freeze({
  S: 'S',
  A: 'A',
  B: 'B',
  C: 'C',
  KIA: 'KIA',
});

const ACTION_SLOTS = 8;

export class ArteryJuiceDirector {
  constructor(opts = {}) {
    this.coyoteTimeSec = (opts.coyoteTimeMs ?? 130) / 1000;
    this.stealthGraceSec = (opts.stealthGraceMs ?? 1350) / 1000;
    this.inputBufferSec = (opts.inputBufferMs ?? 150) / 1000;
    this.apexVyThreshold = opts.apexVyThreshold ?? 2.35;
    this.apexGravityScale = opts.apexGravityScale ?? 0.48;
    this.jumpCutGravityScale = opts.jumpCutGravityScale ?? 1.92;
    this.cornerNudgeMax = opts.cornerNudgeMax ?? 0.28;
    this.aimMagnetismDeg = opts.aimMagnetismDeg ?? 3.2;
    this.hitStopTimeScale = opts.hitStopTimeScale ?? 0.08;

    this.phase = JUICE_PHASE.IDLE;
    this.clockSec = 0;

    // Platform coyote timer
    this.coyoteRemaining = 0;
    this.grounded = false;

    // Fixed 8-slot zero-GC action ring buffer
    this._bufNames = new Array(ACTION_SLOTS).fill('');
    this._bufExpires = new Float64Array(ACTION_SLOTS);
    this._bufHead = 0;

    // Hit-stop & camera spring state
    this.hitStopRemaining = 0;
    this.recoverRemaining = 0;
    this.trauma = 0;
    this.kickX = 0;
    this.kickY = 0;
    this.kickVelX = 0;
    this.kickVelY = 0;
    this.shakeOffset = new Float32Array(3);
    this._rng = (opts.seed ?? 0x9e3779b9) >>> 0;

    // Delayed white-hot trauma bar (0..1)
    this.hpPct = 1.0;
    this.delayedHpPct = 1.0;
    this._traumaHoldSec = 0;

    // Combo & near-miss graze state
    this.comboCount = 0;
    this.comboMultiplier = 1.0;
    this.comboTimer = 0;
    this.comboWindowSec = opts.comboWindowSec ?? 3.2;
    this.grazeCount = 0;
    this._lastGrazeAt = -10;
  }

  reset() {
    this.phase = JUICE_PHASE.IDLE;
    this.coyoteRemaining = 0;
    this.grounded = false;
    this._bufExpires.fill(0);
    this.hitStopRemaining = 0;
    this.recoverRemaining = 0;
    this.trauma = 0;
    this.kickX = 0;
    this.kickY = 0;
    this.kickVelX = 0;
    this.kickVelY = 0;
    this.shakeOffset.fill(0);
    this.hpPct = 1.0;
    this.delayedHpPct = 1.0;
    this._traumaHoldSec = 0;
    this.comboCount = 0;
    this.comboMultiplier = 1.0;
    this.comboTimer = 0;
    this.grazeCount = 0;
  }

  _nextSignedNoise() {
    let x = this._rng || 1;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this._rng = x >>> 0;
    return ((this._rng / 4294967295) * 2.0) - 1.0;
  }

  /**
   * Advances timers, hit-stop state machine, camera kick spring, and delayed trauma bar.
   * Returns effective gameplay delta-time (`dt * hitStopTimeScale` while frozen on heavy impact).
   */
  step(rawDt) {
    const dt = Math.max(0, Math.min(0.1, rawDt));
    this.clockSec += dt;

    if (!this.grounded && this.coyoteRemaining > 0) {
      this.coyoteRemaining = Math.max(0, this.coyoteRemaining - dt);
    }

    // Explicit 3-state impact time-dilation machine
    let simDt = dt;
    if (this.phase === JUICE_PHASE.HITSTOP) {
      this.hitStopRemaining -= dt;
      simDt = dt * this.hitStopTimeScale;
      if (this.hitStopRemaining <= 0) {
        this.hitStopRemaining = 0;
        this.phase = JUICE_PHASE.RECOVER;
        this.recoverRemaining = 0.09;
      }
    } else if (this.phase === JUICE_PHASE.RECOVER) {
      this.recoverRemaining -= dt;
      simDt = dt * 1.08; // Crisp post-freeze catch-up snap
      if (this.recoverRemaining <= 0) {
        this.recoverRemaining = 0;
        this.phase = JUICE_PHASE.IDLE;
      }
    }

    // Under-damped spring camera kick + quadratic trauma decay
    const springK = 210.0;
    const damp = 22.0;
    // Small slices, because one slow frame used to throw this spring (and the camera) out of the world
    const slices = Math.max(1, Math.ceil(dt * 120));
    const h = dt / slices;
    for (let i = 0; i < slices; i++) {
      this.kickVelX += (-springK * this.kickX - damp * this.kickVelX) * h;
      this.kickVelY += (-springK * this.kickY - damp * this.kickVelY) * h;
      this.kickX += this.kickVelX * h;
      this.kickY += this.kickVelY * h;
    }

    if (this.trauma > 0) {
      const mag = this.trauma * this.trauma * 0.42;
      this.shakeOffset[0] = this.kickX + this._nextSignedNoise() * mag;
      this.shakeOffset[1] = this.kickY + this._nextSignedNoise() * mag * 0.68;
      this.shakeOffset[2] = this._nextSignedNoise() * mag * 0.5;
      this.trauma = Math.max(0, this.trauma - dt * 2.35);
    } else {
      this.shakeOffset[0] = this.kickX;
      this.shakeOffset[1] = this.kickY;
      this.shakeOffset[2] = 0;
    }

    // Delayed white-hot trauma bar drain
    if (this.delayedHpPct > this.hpPct) {
      if (this._traumaHoldSec > 0) {
        this._traumaHoldSec = Math.max(0, this._traumaHoldSec - dt);
      } else {
        this.delayedHpPct = Math.max(this.hpPct, this.delayedHpPct - dt * 0.95);
      }
    } else {
      this.delayedHpPct = this.hpPct;
    }

    // Combo decay
    if (this.comboCount > 0) {
      this.comboTimer -= simDt;
      if (this.comboTimer <= 0) {
        this.comboCount = 0;
        this.comboMultiplier = 1.0;
        this.comboTimer = 0;
      }
    }

    return simDt;
  }

  // --- 1. Coyote Time ---
  setGrounded(isOnGround) {
    if (isOnGround) {
      this.grounded = true;
      this.coyoteRemaining = this.coyoteTimeSec;
    } else {
      this.grounded = false;
    }
  }

  canJumpWithCoyote() {
    return this.grounded || this.coyoteRemaining > 0;
  }

  consumeCoyote() {
    this.grounded = false;
    this.coyoteRemaining = 0;
  }

  // --- 2. Pre-Land / Pre-Cooldown Action Ring Buffer ---
  bufferAction(actionName, customWindowSec = -1) {
    const win = customWindowSec > 0 ? customWindowSec : this.inputBufferSec;
    const exp = this.clockSec + win;
    for (let i = 0; i < ACTION_SLOTS; i++) {
      if (this._bufNames[i] === actionName) {
        this._bufExpires[i] = exp;
        return;
      }
    }
    const slot = this._bufHead;
    this._bufHead = (this._bufHead + 1) % ACTION_SLOTS;
    this._bufNames[slot] = actionName;
    this._bufExpires[slot] = exp;
  }

  hasBuffered(actionName) {
    for (let i = 0; i < ACTION_SLOTS; i++) {
      if (this._bufNames[i] === actionName && this._bufExpires[i] >= this.clockSec) {
        return true;
      }
    }
    return false;
  }

  consumeBuffered(actionName) {
    for (let i = 0; i < ACTION_SLOTS; i++) {
      if (this._bufNames[i] === actionName && this._bufExpires[i] >= this.clockSec) {
        this._bufExpires[i] = 0;
        return true;
      }
    }
    return false;
  }

  // --- 3. Variable Jump-Cut & Apex Hang-Time ---
  evalJumpGravity(vy, baseGravity, jumpButtonHeld) {
    // Ascending after releasing jump early -> crisp short-hop cut
    if (vy > 0.35 && !jumpButtonHeld) {
      return baseGravity * this.jumpCutGravityScale;
    }
    // Near apex -> buoyant hang-time so aerial aiming & platform placement feel natural
    if (Math.abs(vy) <= this.apexVyThreshold) {
      return baseGravity * this.apexGravityScale;
    }
    // Crisp downward fall
    if (vy < -0.35) {
      return baseGravity * 1.18;
    }
    return baseGravity;
  }

  // --- 4. Ledge Corner-Nudge (2.5D Platforming Forgiveness) ---
  resolveCornerNudge(x, y, vy, actorHalfW, actorHeight, platforms) {
    if (vy <= 0 || !platforms) return x;
    const headY = y + actorHeight;
    for (let i = 0; i < platforms.length; i++) {
      const p = platforms[i];
      const pLeft = p.x - p.w * 0.5;
      const pRight = p.x + p.w * 0.5;
      const pBot = p.y;
      if (headY >= pBot - 0.12 && y < pBot && x + actorHalfW > pLeft && x - actorHalfW < pRight) {
        const penLeft = (x + actorHalfW) - pLeft;
        const penRight = pRight - (x - actorHalfW);
        if (penLeft > 0 && penLeft <= this.cornerNudgeMax) {
          return pLeft - actorHalfW - 0.01;
        }
        if (penRight > 0 && penRight <= this.cornerNudgeMax) {
          return pRight + actorHalfW + 0.01;
        }
      }
    }
    return x;
  }

  // --- 5. Stealth Detection Coyote Grace ---
  stepStealthNotice(stateObj, hasLineOfSight, rawFillRatePerSec, dt) {
    if (stateObj.graceSec === undefined) stateObj.graceSec = this.stealthGraceSec;
    if (hasLineOfSight) {
      if (stateObj.graceSec > 0) {
        stateObj.graceSec = Math.max(0, stateObj.graceSec - dt);
        return stateObj.notice || 0;
      }
      stateObj.notice = Math.min(1.0, (stateObj.notice || 0) + rawFillRatePerSec * dt);
    } else {
      stateObj.notice = Math.max(0, (stateObj.notice || 0) - rawFillRatePerSec * 1.85 * dt);
      if (stateObj.notice <= 0.05) {
        stateObj.graceSec = Math.min(this.stealthGraceSec, stateObj.graceSec + dt * 2.2);
      }
    }
    return stateObj.notice;
  }

  // --- 6. Soft Aim-Assist / Bullet Magnetism Cone ---
  findMagnetizedAimDirection(ox, oy, oz, dx, dy, dz, targets, customDeg = -1, maxRange = 48.0) {
    const dLen = Math.hypot(dx, dy, dz) || 1;
    let nx = dx / dLen;
    let ny = dy / dLen;
    let nz = dz / dLen;
    const deg = customDeg > 0 ? customDeg : this.aimMagnetismDeg;
    const minCos = Math.cos((deg * Math.PI) / 180);
    let bestCos = minCos;
    let bestTarget = null;
    let btx = nx, bty = ny, btz = nz;

    for (let i = 0; i < targets.length; i++) {
      const t = targets[i];
      if (!t || t.alive === false) continue;
      const aimY = (t.y || 0) + (t.aimHeight ?? 1.22);
      const vx = t.x - ox;
      const vy = aimY - oy;
      const vz = t.z - oz;
      const dist = Math.hypot(vx, vy, vz);
      if (dist < 0.25 || dist > maxRange) continue;
      const ux = vx / dist, uy = vy / dist, uz = vz / dist;
      const c = nx * ux + ny * uy + nz * uz;
      // Widen cone slightly inside 4.5m CQB so close fast-moving enemies never whiff awkwardly
      const closeBoost = dist < 4.5 ? 0.0045 : 0;
      if (c + closeBoost > bestCos) {
        bestCos = c + closeBoost;
        bestTarget = t;
        // Blend 78% toward target center so shot placement still respects headshot vs body aim
        btx = nx * 0.22 + ux * 0.78;
        bty = ny * 0.22 + uy * 0.78;
        btz = nz * 0.22 + uz * 0.78;
      }
    }
    const bl = Math.hypot(btx, bty, btz) || 1;
    return { dx: btx / bl, dy: bty / bl, dz: btz / bl, magnetizedTarget: bestTarget };
  }

  // --- 7. Hit-Stop, Camera Kick & Delayed Trauma Bar ---
  triggerHitStop(durationMs = 42) {
    const sec = Math.max(0.012, Math.min(0.11, durationMs / 1000));
    this.hitStopRemaining = Math.max(this.hitStopRemaining, sec);
    this.phase = JUICE_PHASE.HITSTOP;
  }

  kickCamera(dx, dy, traumaAdd = 0.20) {
    this.kickVelX += dx * 9.5;
    this.kickVelY += dy * 9.5;
    this.trauma = Math.min(1.0, this.trauma + traumaAdd);
  }

  syncHealthRatio(ratio) {
    const clamped = Math.max(0, Math.min(1, ratio));
    if (clamped < this.hpPct - 0.005) {
      this._traumaHoldSec = 0.26;
    }
    this.hpPct = clamped;
    if (this.delayedHpPct < clamped) this.delayedHpPct = clamped;
  }

  recordComboHit(points = 1) {
    this.comboCount += Math.max(1, points);
    this.comboTimer = this.comboWindowSec;
    this.comboMultiplier = Math.min(3.0, 1.0 + Math.floor(this.comboCount / 2) * 0.25);
    return this.comboMultiplier;
  }

  checkProjectileGraze(px, py, pz, hx, hy, hz, hitRadius = 0.42, grazeRadius = 1.05) {
    if (this.clockSec - this._lastGrazeAt < 0.28) return false;
    const d = Math.hypot(px - hx, py - hy, pz - hz);
    if (d > hitRadius && d <= grazeRadius) {
      this._lastGrazeAt = this.clockSec;
      this.grazeCount++;
      this.comboTimer = Math.max(this.comboTimer, 1.6);
      return true;
    }
    return false;
  }
}

/**
 * Strips `$0` / zero-point spam rows from end-of-mission tallies so game debrief screens never scroll.
 */
export function filterNonZeroTallyRows(rows) {
  if (!Array.isArray(rows)) return [];
  return rows.filter((r) => r && Number(r.amount) !== 0);
}

/**
 * Builds an illustrated console/arcade Grade Medallion Crest SVG (`S`, `A`, `B`, `C`, `KIA`).
 */
export function buildArcadeGradeCrestSvg(grade = 'A') {
  const g = String(grade || 'B').toUpperCase();
  const palettes = {
    S:   { rim: '#fde047', mid: '#eab308', deep: '#422006', glow: '#fef08a', tag: 'SUPREME' },
    A:   { rim: '#4ade80', mid: '#16a34a', deep: '#052e16', glow: '#bbf7d0', tag: 'CLEAN OP' },
    B:   { rim: '#38bdf8', mid: '#0284c7', deep: '#082f49', glow: '#bae6fd', tag: 'TACTICAL' },
    C:   { rim: '#fb923c', mid: '#ea580c', deep: '#431407', glow: '#fed7aa', tag: 'CONTESTED' },
    KIA: { rim: '#f87171', mid: '#dc2626', deep: '#450a0a', glow: '#fecaca', tag: 'OFFICER DOWN' },
  };
  const p = palettes[g] || palettes.B;
  const fontSize = g.length > 1 ? 30 : 48;
  return `<svg viewBox="0 0 124 128" width="112" height="116" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <polygon points="62,4 114,24 118,80 62,122 6,80 10,24" fill="${p.deep}" stroke="${p.rim}" stroke-width="3"/>
    <polygon points="62,12 106,29 109,76 62,112 15,76 18,29" fill="none" stroke="${p.mid}" stroke-width="1.5" stroke-dasharray="6 3"/>
    <polygon points="48,18 62,10 76,18 62,24" fill="${p.rim}" opacity="0.88"/>
    <text x="62" y="72" text-anchor="middle" fill="${p.glow}" font-family="'Chakra Petch',system-ui,sans-serif" font-weight="700" font-size="${fontSize}" letter-spacing="1">${g}</text>
    <rect x="22" y="84" width="80" height="17" rx="2" fill="#090d14" stroke="${p.rim}" stroke-width="1.2"/>
    <text x="62" y="96" text-anchor="middle" fill="${p.rim}" font-family="'Chakra Petch',system-ui,sans-serif" font-weight="700" font-size="9.5" letter-spacing="1.4">${p.tag}</text>
  </svg>`;
}
