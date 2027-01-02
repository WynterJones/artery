// A battle camera on top of Engine3D.watch(): frames two sides across a lane or arena, tracks the clash
// with a critically-damped spring, swings to whoever's acting or speaking between turns, and keeps the
// battlefield centered in the clear space above bottom HUD panels.
//
//   const cam = new BattleCamera({ bounds: [-31.8, 31.8] });
//   cam.insets(topBarHeight, bottomConsoleHeight);
//   // Turn-based:  cam.frame(allies, foes);   or   cam.turn(attacker, target);
//   // Live battle: cam.track(units, { fallbackX: frontlineX });
//   // Each frame, after engine.step(dt): cam.apply(engine, dt);

const DEG = Math.PI / 180;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

function sideCenter(side) {
  if (!side) return null;
  if (!Array.isArray(side)) return { x: side.x ?? 0, z: side.z ?? 0, minX: side.x ?? 0, maxX: side.x ?? 0 };
  let sumX = 0, sumZ = 0, minX = Infinity, maxX = -Infinity, n = 0;
  for (const u of side) {
    if (u.alive === false) continue;
    const x = u.x ?? 0, z = u.z ?? 0;
    sumX += x; sumZ += z;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    n++;
  }
  return n ? { x: sumX / n, z: sumZ / n, minX, maxX } : null;
}

export class BattleCamera {
  constructor({
    bounds = [-31.8, 31.8],
    baseDist = 29.2,
    portraitDist = 33.5,
    minDist = 23.5,
    maxDist = 44.0,
    pitch = 0.42,
    portraitPitch = 0.45,
    targetY = 1.15,
    targetZ = 0.08,
    vfov = 0.56,
    portraitAspect = 0.95,
    minHalfTanH = 0.36,
    inwardYaw = 0.009,
    maxYaw = 0.28,
    fortressEdge = 18.0,
    fortressPull = 0.34,
    fortressLift = 0.14,
  } = {}) {
    this.bounds = bounds;
    this.cfg = {
      baseDist, portraitDist, minDist, maxDist,
      pitch, portraitPitch, targetY, targetZ, vfov,
      portraitAspect, minHalfTanH, inwardYaw, maxYaw,
      fortressEdge, fortressPull, fortressLift,
    };
    this.panX = 0;
    this.velX = 0;
    this.desiredX = 0;
    this.dist = baseDist;
    this.desiredDist = baseDist;
    this.yaw = 0;
    this.pitch = pitch;
    this.target = [0, targetY, targetZ];
    this.pos = new Float32Array(3);
    this.visibleHalfSpan = 9.5;
    this.trauma = 0;
    this.manual = false;
    this.manualTimer = 0;
    this.spotlightX = 0;
    this.spotlightZoom = 0;
    this.spotlightTimer = 0;
    this.safeTop = 0;
    this.safeBottom = 0;
    this.shot = null;
    this._time = 0;
    this._lastSpan = 8.5;
    this._tracked = false;
  }

  /** Safe HUD margins in CSS pixels; lifts the battlefield vertically into the unobstructed window. */
  insets(topPx = 0, bottomPx = 0) {
    this.safeTop = Math.max(0, topPx || 0);
    this.safeBottom = Math.max(0, bottomPx || 0);
  }

  /** Add camera shake trauma (0..1). Ignored when `engine.still` is true. */
  shake(amount) {
    this.trauma = Math.min(1, this.trauma + Math.max(0, amount));
  }

  /** Briefly draw the auto camera toward an event (`x`) with an optional zoom delta (`zoom < 0` zooms in). */
  spotlight(x, { zoom = -2.2, hold = 1.25 } = {}) {
    if (this.manual) return;
    const [lo, hi] = this.bounds;
    this.spotlightX = clamp(x, lo + 1.3, hi - 1.3);
    this.spotlightZoom = zoom;
    this.spotlightTimer = Math.max(this.spotlightTimer, hold);
  }

  /** Drag/nudge the camera manually along the battle axis; auto-returns after `hold` seconds. */
  pan(deltaWorldX, { hold = 5.0 } = {}) {
    const [lo, hi] = this.bounds;
    this.manual = true;
    this.manualTimer = hold;
    this.desiredX = clamp(this.panX + deltaWorldX, lo + 0.3, hi - 0.3);
    this.panX = this.desiredX;
    this.velX = 0;
  }

  /** Jump the manual target to `worldX` (e.g. from a minimap click); auto-returns after `hold` seconds. */
  jump(worldX, { hold = 5.0 } = {}) {
    const [lo, hi] = this.bounds;
    this.manual = true;
    this.manualTimer = hold;
    this.desiredX = clamp(worldX, lo + 0.3, hi - 0.3);
  }

  /** Return immediately to automatic battle tracking. */
  auto() {
    this.manual = false;
    this.manualTimer = 0;
  }

  /**
   * Take over the camera for a cutscene, dialogue speaker closeup, or orbit shot.
   * Call `release()` to hand control back to `frame()` / `track()`.
   */
  cut(shot) {
    this.shot = shot ? { ...shot } : null;
  }

  /** Release any `cut()` or `turn()` focus shot back to automatic battle framing. */
  release() {
    this.shot = null;
  }

  /**
   * Frame two sides (each a `{ x, z }` point or an array of units) cleanly in one wide shot.
   * Ideal for turn-based battles or skirmishes between two formations.
   */
  frame(left, right, { pad = 4.0, aspect = 16 / 9, snap = false } = {}) {
    const a = sideCenter(left), b = sideCenter(right);
    const [lo, hi] = this.bounds;
    if (a && b) {
      const midX = (a.x + b.x) * 0.5;
      const span = Math.max(5.5, Math.max(a.maxX, b.maxX) - Math.min(a.minX, b.minX) + pad);
      if (!this.manual) this.desiredX = clamp(midX, lo, hi);
      this._lastSpan = span;
      this.target[2] = (a.z + b.z) * 0.5;
    } else if (a || b) {
      const only = a || b;
      if (!this.manual) this.desiredX = clamp(only.x, lo, hi);
      this._lastSpan = Math.max(8.0, (only.maxX - only.minX) + pad);
      this.target[2] = only.z;
    }
    const isPortrait = aspect < this.cfg.portraitAspect;
    const base = isPortrait ? this.cfg.portraitDist : this.cfg.baseDist;
    this.desiredDist = clamp(base + (this._lastSpan - 8.5) * (isPortrait ? 0.48 : 0.30), this.cfg.minDist, this.cfg.maxDist);
    if (snap) {
      this.panX = this.desiredX;
      this.velX = 0;
      this.dist = this.desiredDist;
    }
  }

  /**
   * Move the camera onto an active actor (and optionally their target) for a turn, ability or codec line.
   * Call `release()` when the turn ends to pull back to the wide battle view.
   */
  turn(actor, target = null, { dist = 9.5, yaw = null, pitch = 0.24, targetY = 1.35, shift = 0, lerpSpeed = 5.2, snap = false } = {}) {
    if (!actor) { this.release(); return; }
    const ax = actor.x ?? 0, az = actor.z ?? 0;
    const tx = target ? (ax * 0.65 + (target.x ?? ax) * 0.35) : ax;
    const tz = target ? (az * 0.65 + (target.z ?? az) * 0.35) : az;
    const sideYaw = yaw ?? (actor.team === 1 ? -0.42 : 0.42);
    const extraDist = target ? Math.min(8, Math.hypot((target.x ?? ax) - ax, (target.z ?? az) - az) * 0.45) : 0;
    this.cut({ panX: tx, targetY, targetZ: tz, yaw: sideYaw, pitch, dist: dist + extraDist, yShiftNdc: shift, lerpSpeed, snap });
  }

  /**
   * Track a live multi-unit clash along the battle axis (`team === 0` west vs `team === 1` east).
   * Call once a frame before `apply(engine, dt)`.
   */
  track(units, dt, { fallbackX = 0, aspect = 16 / 9, boundLimit = 34.4 } = {}) {
    if (this.spotlightTimer > 0) this.spotlightTimer = Math.max(0, this.spotlightTimer - dt);
    if (this.manual) {
      this.manualTimer -= dt;
      if (this.manualTimer <= 0) this.manual = false;
    }

    let leftCount = 0, rightCount = 0;
    let leftLead = this.bounds[0], rightLead = this.bounds[1];
    let sumX = 0, weightSum = 0;

    for (const u of units) {
      if (!u.alive || Math.abs(u.x) > boundLimit) continue;
      if (u.team === 0) {
        leftCount++;
        if (u.x > leftLead) leftLead = u.x;
      } else {
        rightCount++;
        if (u.x < rightLead) rightLead = u.x;
      }
      const w = (u.animState === 2 ? 2.2 : 1.0) * ((u.elite === 2 || u.kind === 5) ? 2.4 : (u.kind === 1 ? 1.5 : 1.0));
      sumX += u.x * w;
      weightSum += w;
    }

    let targetX = fallbackX;
    let clashSpread = 8.5;
    if (leftCount > 0 && rightCount > 0) {
      const clashMid = (leftLead + rightLead) * 0.5;
      const centroid = weightSum > 0 ? sumX / weightSum : clashMid;
      targetX = clashMid * 0.68 + centroid * 0.32;
      clashSpread = clamp(Math.abs(rightLead - leftLead) + 4.0, 5.5, 26.0);
    } else if (leftCount > 0) {
      targetX = Math.min(this.bounds[1] - 3.3, leftLead + 3.2);
      clashSpread = 12.0;
    } else if (rightCount > 0) {
      targetX = Math.max(this.bounds[0] + 3.3, rightLead - 3.2);
      clashSpread = 12.0;
    } else {
      clashSpread = 16.0;
    }

    if (this.spotlightTimer > 0 && !this.manual) {
      const k = Math.min(1, this.spotlightTimer / 0.85) * 0.52;
      targetX = targetX * (1 - k) + this.spotlightX * k;
    }

    const [lo, hi] = this.bounds;
    targetX = clamp(targetX, lo + 1.8, hi - 1.8);
    if (!this.manual) this.desiredX = targetX;

    // Critically-damped spring for smooth, overshoot-free frontline tracking
    const omega = this.manual ? 11.0 : 4.4;
    const stepDt = Math.min(0.05, Math.max(0, dt));
    const accel = omega * omega * (this.desiredX - this.panX) - 2.0 * omega * this.velX;
    this.velX += accel * stepDt;
    this.panX = clamp(this.panX + this.velX * stepDt, lo, hi);

    const isPortrait = aspect < this.cfg.portraitAspect;
    const fortressPull = Math.max(0, (Math.abs(this.panX) - this.cfg.fortressEdge) * this.cfg.fortressPull);
    const baseDist = (isPortrait ? this.cfg.portraitDist : this.cfg.baseDist) + fortressPull;
    const spreadZoom = (clashSpread - 8.5) * (isPortrait ? 0.48 : 0.30);
    const spotZoom = this.spotlightTimer > 0 ? this.spotlightZoom * Math.min(1, this.spotlightTimer) : 0;
    this.desiredDist = clamp(baseDist + spreadZoom + spotZoom, this.cfg.minDist, this.cfg.maxDist);
    this.dist += (this.desiredDist - this.dist) * Math.min(1, dt * 3.8);
    this._tracked = true;
  }

  /**
   * Updates `engine.shift`, `engine.focus` and calls `engine.watch()` with the current battle or cut shot.
   * Call once each frame after `engine.step(dt)` and before `engine.draw()`.
   */
  apply(engine, dt) {
    this._time += dt;
    const cssW = engine.canvas?.clientWidth || innerWidth || 1280;
    const cssH = engine.canvas?.clientHeight || innerHeight || 720;
    const aspect = engine.aspect || (cssW / Math.max(1, cssH));
    const isPortrait = aspect < this.cfg.portraitAspect;
    const still = Boolean(engine.still);
    const view = engine.set?.view ?? { least: 69, most: 108, across: 0.61 };
    const baseFovDeg = Math.max(view.least, Math.min(view.most, (2 * Math.atan(view.across / aspect)) / DEG));

    let vfovRad = this.cfg.vfov;
    let shiftNdc = 0;

    if (this.shot) {
      const c = this.shot;
      const lerpK = Math.min(1, dt * (c.lerpSpeed || 3.4));
      let dPanX = c.panX ?? 0;
      let dTargetY = c.targetY ?? 1.35;
      let dTargetZ = c.targetZ ?? this.cfg.targetZ;
      let dYaw = c.yaw ?? 0;
      let dPitch = c.pitch ?? 0.38;
      let dDist = c.dist ?? 21.0;
      if (c.mode === 'orbit') {
        dPanX = Math.sin(this._time * 0.22) * 5.2;
        dYaw = Math.cos(this._time * 0.22) * 0.32;
        dPitch = isPortrait ? 0.40 : 0.36;
        dDist = isPortrait ? 24.5 : 20.5;
      }
      if (c.snap) {
        this.panX = dPanX;
        this.target[1] = dTargetY;
        this.target[2] = dTargetZ;
        this.yaw = dYaw;
        this.pitch = dPitch;
        this.dist = dDist;
        c.snap = false;
      } else {
        this.panX += (dPanX - this.panX) * lerpK;
        this.target[1] += (dTargetY - this.target[1]) * lerpK;
        this.target[2] += (dTargetZ - this.target[2]) * lerpK;
        this.yaw += (dYaw - this.yaw) * lerpK;
        this.pitch += (dPitch - this.pitch) * lerpK;
        this.dist += (dDist - this.dist) * lerpK;
      }
      this.target[0] = this.panX;
      vfovRad = c.vfov || 0.52;
      if (aspect < 1.15) vfovRad = Math.min(1.02, Math.max(vfovRad, 2.0 * Math.atan(0.35 / Math.max(0.32, aspect))));
      shiftNdc = c.yShiftNdc ?? 0;
    } else {
      if (!this._tracked) {
        const omega = this.manual ? 11.0 : 4.4;
        const stepDt = Math.min(0.05, Math.max(0, dt));
        const accel = omega * omega * (this.desiredX - this.panX) - 2.0 * omega * this.velX;
        this.velX += accel * stepDt;
        this.panX = clamp(this.panX + this.velX * stepDt, this.bounds[0], this.bounds[1]);
        this.dist += (this.desiredDist - this.dist) * Math.min(1, dt * 3.8);
      }
      this._tracked = false;
      const autoYaw = clamp(-this.panX * this.cfg.inwardYaw, -this.cfg.maxYaw, this.cfg.maxYaw);
      this.yaw += (autoYaw - this.yaw) * Math.min(1, dt * 4.5);
      this.pitch = isPortrait ? this.cfg.portraitPitch : this.cfg.pitch;
      const fortressLift = Math.max(0, (Math.abs(this.panX) - this.cfg.fortressEdge) * this.cfg.fortressLift);
      this.target[0] = this.panX;
      this.target[1] = this.cfg.targetY + fortressLift;
      this.target[2] = this.cfg.targetZ;
      vfovRad = this.cfg.vfov;
      if (aspect < 1.15) {
        const needed = 2.0 * Math.atan(this.cfg.minHalfTanH / Math.max(0.32, aspect));
        vfovRad = Math.min(1.06, Math.max(vfovRad, needed));
      }
      if (cssH > 120) shiftNdc = clamp((this.safeBottom - this.safeTop) / cssH, -0.20, 0.34);
    }

    const ox = Math.sin(this.yaw) * Math.cos(this.pitch) * this.dist;
    const oy = Math.sin(this.pitch) * this.dist;
    const oz = Math.cos(this.yaw) * Math.cos(this.pitch) * this.dist;
    let ex = this.target[0] + ox;
    let ey = this.target[1] + oy;
    let ez = this.target[2] + oz;

    if (this.trauma > 0) {
      if (!still) {
        const s = this.trauma * this.trauma * (this.shot ? 0.55 : 0.65);
        ex += (Math.random() - 0.5) * s;
        ey += (Math.random() - 0.5) * s * 0.6;
        if (!this.shot) ez += (Math.random() - 0.5) * s;
      }
      this.trauma = Math.max(0, this.trauma - dt * 2.4);
    }

    this.pos[0] = ex; this.pos[1] = ey; this.pos[2] = ez;
    this.visibleHalfSpan = clamp(this.dist * Math.tan(vfovRad * 0.5) * aspect * 0.92, 5.5, 28.0);

    engine.shift = shiftNdc;
    engine.focus = { x: this.panX, y: 0, z: this.target[2] };
    const wantedFovDeg = vfovRad / DEG;
    engine.watch(ex, ey, ez, this.target[0], this.target[1], this.target[2], baseFovDeg - wantedFovDeg);
  }
}
