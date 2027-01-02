// @artery/sdk — Built-In Genre Loop Controllers (`artery-loops.js`)
// Three drop-in 60 Hz 3D genre loops powered by `ArteryJuiceDirector`:
//   1. `ArteryRpgLoop`          (Slice 03: Action-RPG Dungeon Crawler — 3-hit buffered cleave, i-frame dodge, relic chests, XP boons)
//   2. `ArteryFpsLoop`          (Slice 04: 1st-Person Helmet-Cam Tactical Shooter — 3D viewmodel recoil, 3.2° magnetism, active reload)
//   3. `ArterySideScrollerLoop` (Slice 05: 2.5D Arcade Run-and-Gun Platformer — 130 ms coyote time, 150 ms jump buffer, head-stomp bounce)

import { ArteryJuiceDirector } from './artery-juice.js?v=ec38af387e';

export const LOOP_STATE = Object.freeze({
  PLAYING: 0,
  WAVE_CLEAR: 1,
  DEFEATED: 2,
});

export const ACTOR_ANIM = Object.freeze({
  IDLE: 0,
  RUN: 1,
  ATTACK: 2,
  STRAFE: 3,
  COMBO: 4,
  DODGE: 5,
  DEAD: 6,
  CHEER: 7,
  STAGGER: 8,
});

const RPG_BOONS = [
  { id: 'vampiric', name: 'Vampiric Edge', dmgMul: 1.18, speedMul: 1.04, leech: 10 },
  { id: 'cleave',   name: 'Storm Cleave',  dmgMul: 1.32, speedMul: 1.08, leech: 6 },
  { id: 'haste',    name: 'Blitz Greaves', dmgMul: 1.45, speedMul: 1.16, leech: 8 },
  { id: 'overlord', name: 'Relic Breaker', dmgMul: 1.65, speedMul: 1.20, leech: 12 },
];

function wrapAngle(a) {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

function makeRng(seed) {
  let s = (seed >>> 0) || 2026;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) / 4294967296);
  };
}

// ============================================================================
// 1. ACTION-RPG DUNGEON CRAWLER LOOP (`ArteryRpgLoop`)
// ============================================================================
export class ArteryRpgLoop {
  constructor(opts = {}) {
    this.juice = new ArteryJuiceDirector({ seed: opts.seed || 303 });
    this.units = [];
    this.projectiles = [];
    this.lasers = [];
    this.extraBlocks = [];
    this.events = [];
    this.reset(opts.seed || 2026);
  }

  reset(seed = 2026) {
    this.seed = seed >>> 0;
    this.rand = makeRng(this.seed);
    this.juice.reset();
    this.state = LOOP_STATE.PLAYING;
    this.wave = 1;
    this.kills = 0;
    this.level = 1;
    this.xp = 0;
    this.nextXp = 100;
    this.activeBoon = 'Iron Vanguard';
    this.dmgMul = 1.0;
    this.speedMul = 1.0;
    this.leechHp = 4;

    this.comboStep = 0;
    this.attackTimer = 0;
    this.comboChainTimer = 0;
    this.dodgeTimer = 0;
    this.dodgeCd = 0;
    this.novaCd = 0;
    this.dodgeDirX = 1;
    this.dodgeDirZ = 0;

    this.units.length = 0;
    this.projectiles.length = 0;
    this.extraBlocks.length = 0;
    this.events.length = 0;

    this.hero = {
      id: 0, team: 0, kind: 0, alive: true,
      x: -14.0, y: 0, z: 0.0, yaw: 0, turretYaw: 0,
      hp: 160, maxHp: 160,
      animState: ACTOR_ANIM.IDLE, animT: 0, recoil: 0, flash: 0,
      selected: true, targetIdx: -1,
    };
    this.units.push(this.hero);
    this._spawnDungeonWave(1);
  }

  _spawnDungeonWave(waveNum) {
    this.units.length = 1;
    this.extraBlocks.length = 0;
    const baseCount = Math.min(8, 4 + waveNum);
    for (let i = 0; i < baseCount; i++) {
      const kind = i === baseCount - 1 && waveNum >= 2 ? 5 : (i % 3 === 0 ? 2 : (i % 3 === 1 ? 3 : 4));
      const maxHp = kind === 5 ? 240 : (kind === 2 ? 120 : 82);
      this.units.push({
        id: i + 1, team: 1, kind, alive: true,
        x: -2.0 + i * 3.8 + (this.rand() - 0.5) * 1.5,
        y: 0,
        z: ((i % 2 === 0 ? 1 : -1) * (1.8 + this.rand() * 3.4)),
        yaw: Math.PI, turretYaw: Math.PI,
        hp: maxHp, maxHp,
        animState: ACTOR_ANIM.IDLE, animT: 0, recoil: 0, flash: 0,
        selected: false, targetIdx: 0,
        aiCd: 0.7 + this.rand() * 0.8,
      });
    }
    // 2 golden Relic Chests along the bridge flanks
    this.extraBlocks.push(
      { kind: 'chest', x: -3.5, y: 0.42, z: -4.8, w: 1.1, h: 0.84, d: 0.85, opened: false },
      { kind: 'chest', x: 8.5,  y: 0.42, z:  4.8, w: 1.1, h: 0.84, d: 0.85, opened: false },
    );
  }

  _grantXp(amount, worldX, worldZ) {
    this.xp += amount;
    while (this.xp >= this.nextXp) {
      this.xp -= this.nextXp;
      this.level++;
      this.nextXp = Math.round(this.nextXp * 1.35);
      const boon = RPG_BOONS[(this.level - 2) % RPG_BOONS.length];
      this.activeBoon = boon.name;
      this.dmgMul = boon.dmgMul;
      this.speedMul = boon.speedMul;
      this.leechHp = boon.leech;
      this.hero.maxHp += 24;
      this.hero.hp = this.hero.maxHp;
      this.juice.triggerHitStop(48);
      this.events.push({ kind: 'popup', x: worldX, y: 2.35, z: worldZ, text: `LV.${this.level} ${boon.name.toUpperCase()}`, col: '#a3e635' });
      this.events.push({ kind: 'fx', presetIdx: 5, x: this.hero.x, z: this.hero.z, cue: 'deploy_comms' });
    }
  }

  step(rawDt, input) {
    this.events.length = 0;
    if (input.attackJustPressed) this.juice.bufferAction('attack');
    if (input.dodgeJustPressed) this.juice.bufferAction('dodge');
    if (input.skillJustPressed) this.juice.bufferAction('nova');

    const dt = this.juice.step(rawDt);
    this.dodgeCd = Math.max(0, this.dodgeCd - dt);
    this.novaCd = Math.max(0, this.novaCd - dt);
    this.comboChainTimer = Math.max(0, this.comboChainTimer - dt);

    const h = this.hero;
    if (!h.alive) {
      h.animT += dt;
      if (h.animT > 1.8) this.reset(this.seed + 1);
      return;
    }

    h.flash = Math.max(0, h.flash - dt * 3.8);
    h.recoil = Math.max(0, h.recoil - dt * 5.0);

    // Aim toward cursor ground point or movement direction
    if (input.aimWorld) {
      const ax = input.aimWorld.x - h.x;
      const az = input.aimWorld.z - h.z;
      if (ax * ax + az * az > 0.08) h.yaw = Math.atan2(az, ax);
    }

    // 1. Buffered I-Frame Dodge Roll
    if (this.dodgeTimer <= 0 && this.dodgeCd <= 0 && this.juice.consumeBuffered('dodge')) {
      this.dodgeTimer = 0.24;
      this.dodgeCd = 0.58;
      const mLen = Math.hypot(input.moveX, input.moveZ);
      this.dodgeDirX = mLen > 0.1 ? input.moveX / mLen : Math.cos(h.yaw);
      this.dodgeDirZ = mLen > 0.1 ? input.moveZ / mLen : Math.sin(h.yaw);
      h.yaw = Math.atan2(this.dodgeDirZ, this.dodgeDirX);
      h.animState = ACTOR_ANIM.DODGE;
      h.animT = 0;
      this.events.push({ kind: 'sfx', cue: 'ui_switch', x: h.x });
    }

    // 2. Movement / Dodge Kinematics
    if (this.dodgeTimer > 0) {
      this.dodgeTimer -= dt;
      h.x += this.dodgeDirX * 14.5 * dt;
      h.z += this.dodgeDirZ * 14.5 * dt;
      h.animState = ACTOR_ANIM.DODGE;
      h.animT = Math.min(1, 1 - this.dodgeTimer / 0.24);
    } else {
      const spd = 7.4 * this.speedMul * (this.attackTimer > 0 ? 0.55 : 1.0);
      h.x += input.moveX * spd * dt;
      h.z += input.moveZ * spd * dt;
      if (this.attackTimer <= 0) {
        const moving = Math.hypot(input.moveX, input.moveZ) > 0.12;
        h.animState = moving ? ACTOR_ANIM.RUN : ACTOR_ANIM.IDLE;
        if (moving && !input.aimWorld) h.yaw = Math.atan2(input.moveZ, input.moveX);
      }
    }
    h.x = Math.max(-26, Math.min(26, h.x));
    h.z = Math.max(-6.6, Math.min(6.6, h.z));

    // 3. Open Nearby Relic Chests Automatically on Touch or Attack
    for (let i = 0; i < this.extraBlocks.length; i++) {
      const ch = this.extraBlocks[i];
      if (ch.opened) continue;
      if (Math.hypot(ch.x - h.x, ch.z - h.z) < 2.15) {
        ch.opened = true;
        ch.h = 0.34;
        ch.y = 0.17;
        h.hp = Math.min(h.maxHp, h.hp + 38);
        this.events.push({ kind: 'popup', x: ch.x, y: 1.7, z: ch.z, text: '+55 XP · RELIC', col: '#fde047' });
        this.events.push({ kind: 'sfx', cue: 'slot_jackpot_bells', x: ch.x });
        this._grantXp(55, ch.x, ch.z);
      }
    }

    // 4. Buffered 3-Hit Action-RPG Cleave & Bayonet Burst Combo
    if (this.attackTimer > 0) {
      this.attackTimer -= dt;
      h.animT = Math.min(1, h.animT + dt * 3.8);
    } else if (this.juice.consumeBuffered('attack')) {
      this.comboStep = this.comboChainTimer > 0 ? ((this.comboStep + 1) % 3) : 0;
      this.comboChainTimer = 0.85;
      this.attackTimer = this.comboStep === 2 ? 0.30 : 0.21;
      h.animState = this.comboStep === 2 ? ACTOR_ANIM.COMBO : ACTOR_ANIM.ATTACK;
      h.animT = 0;
      h.recoil = 0.85;
      // Lunge slightly into cleave
      h.x = Math.max(-26, Math.min(26, h.x + Math.cos(h.yaw) * 0.65));
      h.z = Math.max(-6.6, Math.min(6.6, h.z + Math.sin(h.yaw) * 0.65));

      const reach = this.comboStep === 2 ? 4.4 : 3.5;
      const baseDmg = (this.comboStep === 2 ? 62 : 36) * this.dmgMul;
      let hitCount = 0;
      for (let i = 1; i < this.units.length; i++) {
        const foe = this.units[i];
        if (!foe.alive) continue;
        const dx = foe.x - h.x, dz = foe.z - h.z;
        const dist = Math.hypot(dx, dz);
        if (dist > reach) continue;
        const ang = Math.abs(wrapAngle(Math.atan2(dz, dx) - h.yaw));
        if (ang <= 1.28 || dist < 1.55) {
          this._damageEnemy(foe, Math.round(baseDmg), this.comboStep === 2);
          hitCount++;
        }
      }
      // Also fire a magnetized short-range carbine tracer on step 1 for punchy hybrid feel
      const mag = this.juice.findMagnetizedAimDirection(
        h.x, 1.2, h.z, Math.cos(h.yaw), 0, Math.sin(h.yaw), this.units.slice(1), 5.0, 12.5,
      );
      if (hitCount === 0 && mag.magnetizedTarget) {
        this._damageEnemy(mag.magnetizedTarget, Math.round(28 * this.dmgMul), false);
        hitCount++;
      }
      const endX = h.x + mag.dx * 4.2, endZ = h.z + mag.dz * 4.2;
      this.events.push({ kind: 'slash', x: h.x + Math.cos(h.yaw) * 1.3, z: h.z + Math.sin(h.yaw) * 1.3, x1: endX, z1: endZ, finisher: this.comboStep === 2 });
      if (hitCount > 0) {
        const mult = this.juice.recordComboHit(hitCount);
        this.juice.triggerHitStop(this.comboStep === 2 ? 48 : 30);
        this.juice.kickCamera(-Math.cos(h.yaw) * 0.14, 0.10, this.comboStep === 2 ? 0.28 : 0.14);
        h.hp = Math.min(h.maxHp, h.hp + this.leechHp);
        void mult;
      }
    }

    // 5. Arcane Ordnance Nova (`Q`)
    if (this.novaCd <= 0 && this.juice.consumeBuffered('nova')) {
      this.novaCd = 5.0;
      this.juice.triggerHitStop(52);
      this.juice.kickCamera(0, 0.24, 0.36);
      this.events.push({ kind: 'fx', presetIdx: 0, x: h.x + Math.cos(h.yaw) * 2.4, z: h.z + Math.sin(h.yaw) * 2.4, cue: 'explode_he' });
      for (let i = 1; i < this.units.length; i++) {
        const foe = this.units[i];
        if (!foe.alive) continue;
        if (Math.hypot(foe.x - h.x, foe.z - h.z) <= 6.8) {
          this._damageEnemy(foe, Math.round(95 * this.dmgMul), true);
        }
      }
    }

    // 6. Step Enemies & Projectiles
    let aliveFoes = 0;
    for (let i = 1; i < this.units.length; i++) {
      const u = this.units[i];
      if (!u.alive) { u.animT += dt; continue; }
      aliveFoes++;
      u.flash = Math.max(0, u.flash - dt * 3.8);
      const dx = h.x - u.x, dz = h.z - u.z;
      const dist = Math.hypot(dx, dz) || 1;
      u.yaw = Math.atan2(dz, dx);
      u.turretYaw = u.yaw;

      const stopRange = u.kind === 4 ? 8.5 : 2.1;
      if (dist > stopRange) {
        const fSpd = u.kind === 3 ? 4.8 : (u.kind === 4 ? 2.8 : 3.4);
        u.x += (dx / dist) * fSpd * dt;
        u.z += (dz / dist) * fSpd * dt;
        u.animState = ACTOR_ANIM.RUN;
      } else {
        u.animState = ACTOR_ANIM.ATTACK;
        u.animT = (u.animT + dt * 1.4) % 1;
      }

      u.aiCd -= dt;
      if (u.aiCd <= 0 && dist <= (u.kind === 4 ? 11.5 : 2.45)) {
        u.aiCd = u.kind === 4 ? 1.85 : 1.35;
        if (u.kind === 4) {
          this.projectiles.push({
            kind: 1, x: u.x, y: 1.25, z: u.z,
            vx: (dx / dist) * 11.5, vy: 0, vz: (dz / dist) * 11.5, life: 2.2,
          });
        } else if (this.dodgeTimer <= 0) {
          h.hp = Math.max(0, h.hp - (u.kind === 5 ? 20 : 12));
          h.flash = 0.8;
          this.juice.kickCamera(0.15, -0.1, 0.22);
          this.events.push({ kind: 'popup', x: h.x, y: 2.1, z: h.z, text: `-${u.kind === 5 ? 20 : 12}`, col: '#f87171' });
          if (h.hp <= 0) { h.alive = false; h.animState = ACTOR_ANIM.DEAD; h.animT = 0; }
        } else {
          this.events.push({ kind: 'popup', x: h.x, y: 2.2, z: h.z, text: 'I-FRAME DODGE', col: '#38bdf8' });
        }
      }
    }

    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.x += pr.vx * dt;
      pr.z += pr.vz * dt;
      pr.life -= dt;
      if (this.juice.checkProjectileGraze(pr.x, 1.2, pr.z, h.x, 1.2, h.z, 0.52, 1.25)) {
        this.events.push({ kind: 'popup', x: h.x, y: 2.3, z: h.z, text: '+GRAZE XP', col: '#fde047' });
        this._grantXp(12, h.x, h.z);
      }
      if (Math.hypot(pr.x - h.x, pr.z - h.z) < 0.52) {
        if (this.dodgeTimer <= 0) {
          h.hp = Math.max(0, h.hp - 14);
          h.flash = 0.8;
          this.juice.kickCamera(0.12, -0.08, 0.18);
          if (h.hp <= 0) { h.alive = false; h.animState = ACTOR_ANIM.DEAD; h.animT = 0; }
        }
        this.projectiles.splice(i, 1);
        continue;
      }
      if (pr.life <= 0) this.projectiles.splice(i, 1);
    }

    this.juice.syncHealthRatio(h.hp / h.maxHp);

    if (aliveFoes === 0) {
      this.wave++;
      h.hp = Math.min(h.maxHp, h.hp + 35);
      this._spawnDungeonWave(this.wave);
      this.events.push({ kind: 'popup', x: h.x, y: 2.4, z: h.z, text: `FLOOR ${this.wave}`, col: '#4ade80' });
    }
  }

  _damageEnemy(foe, dmg, heavy) {
    const mult = this.juice.comboMultiplier;
    const total = Math.round(dmg * mult);
    foe.hp -= total;
    foe.flash = 1.0;
    foe.x += Math.cos(this.hero.yaw) * (heavy ? 1.15 : 0.45);
    this.events.push({
      kind: 'popup', x: foe.x, y: 2.1, z: foe.z,
      text: heavy ? `${total} CRIT` : `-${total}`,
      col: heavy ? '#fde047' : '#fb923c',
    });
    if (foe.hp <= 0) {
      foe.alive = false;
      foe.animState = ACTOR_ANIM.DEAD;
      foe.animT = 0;
      this.kills++;
      this._grantXp(foe.kind === 5 ? 90 : 34, foe.x, foe.z);
    }
  }
}

// ============================================================================
// 2. 1ST-PERSON TACTICAL HELMET-CAM SHOOTER LOOP (`ArteryFpsLoop`)
// ============================================================================
// Vertical field of view, from the hip and down the sights
const FPS_FOV = 0.96;
const FPS_AIM_FOV = 0.56;

export class ArteryFpsLoop {
  constructor(opts = {}) {
    this.juice = new ArteryJuiceDirector({ seed: opts.seed || 404, aimMagnetismDeg: 3.4 });
    this.units = [];
    this.projectiles = [];
    this.lasers = [];
    this.extraBlocks = [];
    this.events = [];
    this.firstPersonCam = {
      eye: new Float32Array([0, 1.65, 0]),
      target: new Float32Array([1, 1.65, 0]),
      up: new Float32Array([0, 1, 0]),
      yaw: 0, pitch: 0, roll: 0,
      fovY: FPS_FOV, aim: 0,
      recoil: 0, bobPhase: 0, spreadPx: 10, hitMarker: 0,
    };
    this.reset(opts.seed || 2026);
  }

  reset(seed = 2026) {
    this.seed = seed >>> 0;
    this.rand = makeRng(this.seed);
    this.juice.reset();
    this.wave = 1;
    this.kills = 0;
    this.hp = 120;
    this.maxHp = 120;
    this.x = -18.0;
    this.y = 0.0;
    this.z = 0.0;
    this.yaw = 0.0;
    this.pitch = -0.03;
    this.kick = 0;
    this.aim = 0;
    this.waveDelay = 1.2;
    this.mag = 30;
    this.magMax = 30;
    this.reloadTimer = 0;
    this.fireCd = 0;
    this.nadeCd = 0;
    this.spread = 0.15;
    this.hitMarker = 0;
    this.bobPhase = 0;
    this.roll = 0;

    this.units.length = 0;
    this.projectiles.length = 0;
    this.events.length = 0;
    this._spawnFpsWave(1);
    this._syncCam(0);
  }

  _spawnFpsWave(waveNum) {
    this.units.length = 0;
    const n = Math.min(7, 3 + waveNum);
    // Always a run away: past the gate end, or from the other end when you're already up there
    const side = this.x <= 4 ? 1 : -1;
    const nearest = side > 0 ? Math.max(4, this.x + 16) : Math.min(-4, this.x - 16);
    const gap = Math.min(4.2, (27 - Math.abs(nearest)) / Math.max(1, n - 1));
    const faceYou = side > 0 ? Math.PI : 0;
    for (let i = 0; i < n; i++) {
      const kind = i === n - 1 && waveNum >= 2 ? 5 : (i % 3 === 0 ? 2 : (i % 3 === 1 ? 4 : 3));
      const maxHp = kind === 5 ? 210 : (kind === 2 ? 110 : 75);
      this.units.push({
        id: i + 1, team: 1, kind, alive: true,
        x: nearest + side * i * gap,
        y: 0,
        z: (i % 2 === 0 ? 1 : -1) * (1.6 + (i % 3) * 1.6),
        yaw: faceYou, turretYaw: faceYou,
        hp: maxHp, maxHp,
        aimHeight: kind === 5 ? 1.85 : (kind === 3 ? 0.85 : 1.32),
        headHeight: kind === 5 ? 2.55 : (kind === 3 ? 1.15 : 1.78),
        animState: ACTOR_ANIM.RUN, animT: 0, recoil: 0, flash: 0,
        selected: false, targetIdx: -1,
        aiCd: 1.1 + this.rand() * 0.9,
      });
    }
  }

  step(rawDt, input) {
    this.events.length = 0;
    if (input.reloadJustPressed) this.juice.bufferAction('reload');
    if (input.skillJustPressed) this.juice.bufferAction('m203');
    if (input.attackJustPressed) this.juice.bufferAction('fire', 0.11);

    const dt = this.juice.step(rawDt);
    this.fireCd = Math.max(0, this.fireCd - dt);
    this.nadeCd = Math.max(0, this.nadeCd - dt);
    this.hitMarker = Math.max(0, this.hitMarker - dt * 4.5);
    this.spread = Math.max(0.12, this.spread - dt * 1.65);
    this.kick *= Math.exp(-dt * 9);

    // Aiming narrows the view, and slows the look by the same amount so the crosshair keeps its feel
    this.aim += ((input.aimHeld && this.reloadTimer <= 0 ? 1 : 0) - this.aim) * Math.min(1, rawDt * 14);
    const fovY = FPS_FOV + (FPS_AIM_FOV - FPS_FOV) * this.aim;
    const lookK = Math.tan(fovY / 2) / Math.tan(FPS_FOV / 2);

    // Positive lookDX turns right and positive lookDY looks down, the way a mouse or a stick moves
    this.yaw = wrapAngle(this.yaw + (input.lookDX || 0) * lookK);
    this.pitch = Math.max(-0.72, Math.min(0.68, this.pitch - (input.lookDY || 0) * lookK));

    // WASD forward/strafe in camera heading space
    const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
    const fwdInput = -(input.moveZ || 0);
    const strInput = input.moveX || 0;
    const sprinting = Boolean(input.sprintHeld) && fwdInput > 0.2;
    const spd = sprinting ? 8.8 : 6.2 - this.aim * 2.4;
    const vx = (cy * fwdInput - sy * strInput) * spd;
    const vz = (sy * fwdInput + cy * strInput) * spd;
    this.x = Math.max(-27, Math.min(27, this.x + vx * dt));
    this.z = Math.max(-6.8, Math.min(6.8, this.z + vz * dt));

    const moveMag = Math.min(1, Math.hypot(fwdInput, strInput));
    if (moveMag > 0.08) this.bobPhase += dt * (sprinting ? 13.5 : 9.6);
    const targetRoll = -strInput * 0.018;
    this.roll += (targetRoll - this.roll) * Math.min(1, dt * 12);

    // Tactical Reload (with active buffer)
    if (this.reloadTimer > 0) {
      this.reloadTimer -= dt;
      if (this.reloadTimer <= 0) {
        this.mag = this.magMax;
        this.events.push({ kind: 'sfx', cue: 'ui_switch', x: this.x });
      }
    } else if ((this.mag === 0 || this.juice.consumeBuffered('reload')) && this.mag < this.magMax) {
      this.reloadTimer = 0.95;
      this.events.push({ kind: 'popup', x: this.x + cy * 2.2, y: 1.5, z: this.z + sy * 2.2, text: 'RELOADING', col: '#fde047' });
    }

    // Fire the SCAR-H
    const wantsFire = (input.fireHeld || this.juice.consumeBuffered('fire')) && this.reloadTimer <= 0;
    if (wantsFire && this.fireCd <= 0 && this.mag > 0) {
      this.fireCd = 0.105;
      this.mag--;
      this.spread = Math.min(0.95, this.spread + 0.18);
      this.juice.kickCamera(-0.01, 0.03, 0.03);

      // The round goes where the crosshair points. Aim help only steps in when that would miss.
      const view = this.pitch + this.kick;
      const cp = Math.cos(view), sp = Math.sin(view);
      const eyeY = 1.66;
      let dir = { dx: cy * cp, dy: sp, dz: sy * cp };
      let hit = this._trace(dir, eyeY);
      if (!hit.foe) {
        const helped = this.juice.findMagnetizedAimDirection(
          this.x, eyeY, this.z, dir.dx, dir.dy, dir.dz, this.units, 3.4, 52.0,
        );
        const second = helped.magnetizedTarget ? this._trace(helped, eyeY) : hit;
        if (second.foe) { hit = second; dir = helped; }
      }
      const { foe: hitFoe, dist: hitDist, head: isHead } = hit;
      this.kick = Math.min(0.03, this.kick + 0.006 * (1 - this.aim * 0.4));

      const muzX = this.x + cy * 0.55 - sy * 0.20;
      const muzY = 1.48;
      const muzZ = this.z + sy * 0.55 + cy * 0.20;
      const endX = this.x + dir.dx * hitDist;
      const endY = eyeY + dir.dy * hitDist;
      const endZ = this.z + dir.dz * hitDist;
      this.events.push({ kind: 'shot', x0: muzX, y0: muzY, z0: muzZ, x1: endX, y1: endY, z1: endZ });

      if (hitFoe) {
        const dmg = isHead ? 78 : 34;
        hitFoe.hp -= dmg;
        hitFoe.flash = 0.55;
        this.hitMarker = isHead ? 1.0 : 0.65;
        this.juice.recordComboHit(1);
        if (isHead) this.juice.triggerHitStop(26);
        this.events.push({
          kind: 'popup', x: hitFoe.x, y: hitFoe.headHeight + 0.35, z: hitFoe.z,
          text: isHead ? `HEADSHOT -${dmg}` : `-${dmg}`,
          col: isHead ? '#fde047' : '#f8fafc',
        });
        if (hitFoe.hp <= 0) {
          hitFoe.alive = false;
          hitFoe.animState = ACTOR_ANIM.DEAD;
          hitFoe.animT = 0;
          this.kills++;
        }
      }
      if (this.mag === 0) this.reloadTimer = 0.95;
    }

    // Underbarrel M203 HE Grenade (`Q`)
    if (this.nadeCd <= 0 && this.juice.consumeBuffered('m203')) {
      this.nadeCd = 4.5;
      const bx = this.x + cy * 11.0;
      const bz = Math.max(-6.5, Math.min(6.5, this.z + sy * 11.0));
      this.juice.triggerHitStop(44);
      this.juice.kickCamera(0, 0.22, 0.32);
      this.events.push({ kind: 'fx', presetIdx: 0, x: bx, z: bz, cue: 'explode_he' });
      for (let i = 0; i < this.units.length; i++) {
        const u = this.units[i];
        if (!u.alive) continue;
        if (Math.hypot(u.x - bx, u.z - bz) <= 6.2) {
          u.hp -= 125;
          u.flash = 1.0;
          this.hitMarker = 1.0;
          if (u.hp <= 0) { u.alive = false; u.animState = ACTOR_ANIM.DEAD; u.animT = 0; this.kills++; }
        }
      }
    }

    // Step advancing enemies
    let alive = 0;
    for (let i = 0; i < this.units.length; i++) {
      const u = this.units[i];
      if (!u.alive) { u.animT += dt; continue; }
      alive++;
      u.flash = Math.max(0, u.flash - dt * 4.0);
      const dx = this.x - u.x, dz = this.z - u.z;
      const dist = Math.hypot(dx, dz) || 1;
      u.yaw = Math.atan2(dz, dx);
      u.turretYaw = u.yaw;
      if (dist > 2.6) {
        const spdE = u.kind === 3 ? 4.6 : 3.1;
        u.x += (dx / dist) * spdE * dt;
        u.z += (dz / dist) * spdE * dt;
        u.animState = ACTOR_ANIM.RUN;
      } else {
        u.animState = ACTOR_ANIM.ATTACK;
        u.animT = (u.animT + dt * 1.5) % 1;
        u.aiCd -= dt;
        if (u.aiCd <= 0) {
          u.aiCd = 1.25;
          this.hp = Math.max(0, this.hp - 14);
          this.juice.kickCamera(0.16, -0.14, 0.25);
          if (this.hp <= 0) {
            this.reset(this.seed + 1);
            this.events.push({ kind: 'popup', x: this.x + 3, y: 1.9, z: this.z, text: 'YOU WENT DOWN', col: '#f87171' });
            return;
          }
        }
      }
    }
    // Out-of-combat breathing regen up to 75%
    if (this.hp < 90) this.hp = Math.min(90, this.hp + dt * 4.5);
    this.juice.syncHealthRatio(this.hp / this.maxHp);

    // A breath between waves
    if (alive > 0) this.waveDelay = 1.2;
    else if ((this.waveDelay -= dt) <= 0) {
      this.wave++;
      this.hp = Math.min(this.maxHp, this.hp + 30);
      this._spawnFpsWave(this.wave);
      this.events.push({
        kind: 'popup', x: this.x + cy * 4, y: 2.1, z: this.z + sy * 4, col: '#fde047',
        text: (this.units[0].x - this.x) * cy >= 0 ? `WAVE ${this.wave}` : `WAVE ${this.wave} BEHIND YOU`,
      });
    }
    this._syncCam(moveMag);
  }

  // First enemy a round meets. Bodies are upright cylinders, and the top third of a metre is the head.
  _trace(dir, eyeY) {
    const best = { foe: null, dist: 52.0, head: false };
    const flat = dir.dx * dir.dx + dir.dz * dir.dz;
    for (const u of this.units) {
      if (!u.alive) continue;
      const t = ((u.x - this.x) * dir.dx + (u.z - this.z) * dir.dz) / flat;
      if (t < 0.4 || t > best.dist) continue;
      const off = Math.hypot(this.x + dir.dx * t - u.x, this.z + dir.dz * t - u.z);
      const y = eyeY + dir.dy * t;
      if (off > (u.kind === 5 ? 1.15 : 0.78) || y < -0.1 || y > u.headHeight + 0.45) continue;
      best.foe = u;
      best.dist = t;
      best.head = y >= u.headHeight - 0.34;
    }
    return best;
  }

  _syncCam(moveMag) {
    const fc = this.firstPersonCam;
    const bobY = Math.sin(this.bobPhase * 2.0) * 0.032 * moveMag;
    const bobSide = Math.cos(this.bobPhase) * 0.024 * moveMag;
    const cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
    const view = this.pitch + this.kick;
    const cp = Math.cos(view), sp = Math.sin(view);

    fc.eye[0] = this.x - sy * bobSide + this.juice.shakeOffset[0] * 0.22;
    fc.eye[1] = 1.66 + bobY + this.juice.shakeOffset[1] * 0.22;
    fc.eye[2] = this.z + cy * bobSide;
    fc.target[0] = fc.eye[0] + cy * cp;
    fc.target[1] = fc.eye[1] + sp;
    fc.target[2] = fc.eye[2] + sy * cp;
    fc.up[0] = -sy * Math.sin(this.roll);
    fc.up[1] = Math.cos(this.roll);
    fc.up[2] = cy * Math.sin(this.roll);
    fc.yaw = this.yaw;
    fc.pitch = view;
    fc.roll = this.roll;
    fc.aim = this.aim;
    fc.fovY = FPS_FOV + (FPS_AIM_FOV - FPS_FOV) * this.aim;
    fc.recoil = Math.min(1, this.fireCd / 0.105);
    fc.bobPhase = this.bobPhase;
    fc.spreadPx = Math.round((8 + this.spread * 22 + moveMag * 7) * (1 - this.aim * 0.45));
    fc.hitMarker = this.hitMarker;
    fc.reloading = this.reloadTimer > 0;
  }
}

// ============================================================================
// 3. 2.5D SIDE-SCROLLING RUN-AND-GUN PLATFORMER (`ArterySideScrollerLoop`)
// ============================================================================
export class ArterySideScrollerLoop {
  constructor(opts = {}) {
    this.juice = new ArteryJuiceDirector({
      seed: opts.seed || 505,
      coyoteTimeMs: 135,
      inputBufferMs: 155,
      cornerNudgeMax: 0.32,
    });
    this.units = [];
    this.projectiles = [];
    this.lasers = [];
    this.extraBlocks = [];
    this.events = [];
    this.reset(opts.seed || 2026);
  }

  reset(seed = 2026) {
    this.seed = seed >>> 0;
    this.rand = makeRng(this.seed);
    this.juice.reset();
    this.stage = 1;
    this.kills = 0;
    this.coins = 0;
    this.vy = 0;
    this.vx = 0;
    this.facing = 1;
    this.fireCd = 0;
    this.slamCd = 0;
    this.stompStreak = 0;

    this.platforms = [
      { kind: 'platform', x: -12.5, y: 1.65, z: 0, w: 5.4, h: 0.46, d: 3.0 },
      { kind: 'platform', x:  -4.5, y: 3.15, z: 0, w: 5.0, h: 0.46, d: 3.0 },
      { kind: 'platform', x:   3.8, y: 2.05, z: 0, w: 5.6, h: 0.46, d: 3.0 },
      { kind: 'platform', x:  12.2, y: 3.55, z: 0, w: 5.2, h: 0.46, d: 3.0 },
      { kind: 'platform', x:  19.8, y: 1.85, z: 0, w: 4.8, h: 0.46, d: 3.0 },
    ];
    this.extraBlocks = this.platforms.map((p) => ({
      kind: 'platform',
      x: p.x, y: p.y + p.h * 0.5, z: p.z,
      w: p.w, h: p.h, d: p.d,
    }));

    this.hero = {
      id: 0, team: 0, kind: 0, alive: true,
      x: -21.0, y: 0.0, z: 0.0, yaw: 0, turretYaw: 0,
      hp: 120, maxHp: 120,
      animState: ACTOR_ANIM.IDLE, animT: 0, recoil: 0, flash: 0,
      selected: true, targetIdx: -1,
    };
    this.units = [this.hero];
    this.projectiles.length = 0;
    this.events.length = 0;
    this._spawnStageEnemies(1);
  }

  _spawnStageEnemies(stageNum) {
    this.units.length = 1;
    const specs = [
      { kind: 3, x: -12.5, y: 2.11, patrolMin: -14.6, patrolMax: -10.4 },
      { kind: 2, x:  -1.5, y: 0.00, patrolMin:  -6.5, patrolMax:   2.5 },
      { kind: 4, x:   3.8, y: 2.51, patrolMin:   1.6, patrolMax:   6.0 },
      { kind: 3, x:  12.2, y: 4.01, patrolMin:  10.1, patrolMax:  14.2 },
      { kind: stageNum >= 2 ? 5 : 2, x: 21.0, y: 0.00, patrolMin: 16.5, patrolMax: 24.5 },
    ];
    specs.forEach((s, idx) => {
      const maxHp = s.kind === 5 ? 170 : (s.kind === 2 ? 95 : 64);
      this.units.push({
        id: idx + 1, team: 1, kind: s.kind, alive: true,
        x: s.x, y: s.y, z: 0.0,
        yaw: Math.PI, turretYaw: Math.PI,
        hp: maxHp, maxHp,
        aimHeight: 1.15,
        animState: ACTOR_ANIM.RUN, animT: 0, recoil: 0, flash: 0,
        selected: false, targetIdx: 0,
        dir: -1, patrolMin: s.patrolMin, patrolMax: s.patrolMax,
      });
    });
  }

  step(rawDt, input) {
    this.events.length = 0;
    if (input.jumpJustPressed) this.juice.bufferAction('jump');
    if (input.attackJustPressed) this.juice.bufferAction('shoot', 0.12);
    if (input.skillJustPressed) this.juice.bufferAction('slam');

    const dt = this.juice.step(rawDt);
    this.fireCd = Math.max(0, this.fireCd - dt);
    this.slamCd = Math.max(0, this.slamCd - dt);

    const h = this.hero;
    h.flash = Math.max(0, h.flash - dt * 4.0);
    h.recoil = Math.max(0, h.recoil - dt * 5.5);

    // 1. Snappy Horizontal Acceleration + Air Control
    const targetVx = (input.moveX || 0) * 8.6;
    const accel = this.juice.grounded ? 58.0 : 38.0;
    if (Math.abs(targetVx - this.vx) <= accel * dt) this.vx = targetVx;
    else this.vx += Math.sign(targetVx - this.vx) * accel * dt;

    if (Math.abs(input.moveX || 0) > 0.1) {
      this.facing = input.moveX > 0 ? 1 : -1;
    }
    h.yaw = this.facing > 0 ? 0 : Math.PI;

    // 2. Coyote Time + Jump Input Buffer!
    if (this.juice.canJumpWithCoyote() && this.juice.hasBuffered('jump')) {
      this.juice.consumeBuffered('jump');
      const wasCoyote = !this.juice.grounded;
      this.juice.consumeCoyote();
      this.vy = 11.4;
      if (wasCoyote) {
        this.events.push({ kind: 'popup', x: h.x, y: h.y + 2.2, z: 0, text: 'COYOTE JUMP', col: '#a3e635' });
      }
      this.events.push({ kind: 'sfx', cue: 'ui_switch', x: h.x });
    }

    // Dash-Slam (`Q`)
    if (this.slamCd <= 0 && this.juice.consumeBuffered('slam')) {
      this.slamCd = 3.2;
      if (!this.juice.grounded) {
        this.vy = -17.0;
      } else {
        this.vx = this.facing * 16.5;
      }
      this.juice.kickCamera(0, -0.16, 0.22);
      this.events.push({ kind: 'fx', presetIdx: 4, x: h.x, z: 0, cue: 'demon_axe' });
    }

    // 3. Variable Short-Hop Jump-Cut, Apex Hang-Time & Ledge Corner-Nudge
    const effGrav = this.juice.evalJumpGravity(this.vy, 27.5, Boolean(input.jumpHeld));
    const prevY = h.y;
    this.vy -= effGrav * dt;
    h.x = Math.max(-25.5, Math.min(25.5, h.x + this.vx * dt));
    h.y += this.vy * dt;
    h.x = this.juice.resolveCornerNudge(h.x, h.y, this.vy, 0.42, 1.75, this.platforms);

    // One-way top platform landing & bridge floor (`y = 0`)
    let onGround = false;
    if (this.vy <= 0) {
      for (let i = 0; i < this.platforms.length; i++) {
        const p = this.platforms[i];
        const top = p.y + p.h;
        if (Math.abs(h.x - p.x) <= p.w * 0.5 + 0.32 && prevY >= top - 0.16 && h.y <= top) {
          h.y = top;
          this.vy = 0;
          onGround = true;
          break;
        }
      }
      if (!onGround && h.y <= 0) {
        h.y = 0;
        this.vy = 0;
        onGround = true;
      }
    }
    this.juice.setGrounded(onGround);
    if (onGround) this.stompStreak = 0;

    h.animState = !onGround ? ACTOR_ANIM.DODGE : (Math.abs(this.vx) > 0.4 ? ACTOR_ANIM.RUN : ACTOR_ANIM.IDLE);

    // 4. Run-and-Gun Horizontal / Aimed Carbine Burst
    const wantsShoot = input.fireHeld || this.juice.consumeBuffered('shoot');
    if (wantsShoot && this.fireCd <= 0) {
      this.fireCd = 0.13;
      h.recoil = 0.75;
      h.animState = ACTOR_ANIM.ATTACK;
      const mag = this.juice.findMagnetizedAimDirection(
        h.x, h.y + 1.2, 0, this.facing, 0, 0, this.units.slice(1), 6.5, 19.0,
      );
      this.projectiles.push({
        kind: 0, x: h.x + this.facing * 0.85, y: h.y + 1.22, z: 0,
        vx: mag.dx * 28.0, vy: mag.dy * 28.0, vz: 0, life: 0.72,
      });
      this.events.push({
        kind: 'shot',
        x0: h.x + this.facing * 0.85, y0: h.y + 1.22, z0: 0,
        x1: h.x + mag.dx * 9.5, y1: h.y + 1.22 + mag.dy * 9.5, z1: 0,
      });
    }

    // 5. Player Bullets
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
      pr.life -= dt;
      let hit = false;
      for (let j = 1; j < this.units.length; j++) {
        const foe = this.units[j];
        if (!foe.alive) continue;
        if (Math.abs(pr.x - foe.x) < 0.85 && pr.y >= foe.y && pr.y <= foe.y + 2.15) {
          this._hitSideEnemy(foe, 28, false);
          hit = true;
          break;
        }
      }
      if (hit || pr.life <= 0) this.projectiles.splice(i, 1);
    }

    // 6. Patrol Enemies + Forgiving Head-Stomp Bounce Combos!
    let alive = 0;
    for (let i = 1; i < this.units.length; i++) {
      const u = this.units[i];
      if (!u.alive) { u.animT += dt; continue; }
      alive++;
      u.flash = Math.max(0, u.flash - dt * 4.0);
      u.x += u.dir * 2.75 * dt;
      if (u.x <= u.patrolMin) { u.x = u.patrolMin; u.dir = 1; }
      else if (u.x >= u.patrolMax) { u.x = u.patrolMax; u.dir = -1; }
      u.yaw = u.dir > 0 ? 0 : Math.PI;
      u.turretYaw = u.yaw;

      const dx = Math.abs(h.x - u.x);
      if (dx < 0.96) {
        // Forgiving stomp check: descending onto upper half of enemy!
        if (this.vy < -0.5 && h.y >= u.y + 0.72 && h.y <= u.y + 2.45) {
          this.stompStreak++;
          this.vy = 12.2;
          this.juice.triggerHitStop(45);
          this.juice.kickCamera(0, 0.18, 0.24);
          this._hitSideEnemy(u, 65 * this.stompStreak, true);
          this.events.push({ kind: 'popup', x: u.x, y: u.y + 2.5, z: 0, text: `STOMP x${this.stompStreak}`, col: '#fde047' });
        } else if (Math.abs(h.y - u.y) < 1.15 && h.flash <= 0.05) {
          h.hp = Math.max(0, h.hp - 15);
          h.flash = 1.0;
          this.vy = 6.2;
          this.vx = Math.sign(h.x - u.x || -this.facing) * 7.5;
          this.juice.kickCamera(0.14, -0.1, 0.22);
          if (h.hp <= 0) { this.reset(this.seed + 1); return; }
        }
      }
    }

    this.juice.syncHealthRatio(h.hp / h.maxHp);

    // Goal reached at east bridge gate or all demons cleared -> next stage!
    if (alive === 0 || h.x >= 24.6) {
      this.stage++;
      h.x = -21.0;
      h.y = 0;
      this.vy = 0;
      h.hp = Math.min(h.maxHp, h.hp + 30);
      this._spawnStageEnemies(this.stage);
      this.events.push({ kind: 'popup', x: -18.0, y: 2.4, z: 0, text: `STAGE ${this.stage}`, col: '#4ade80' });
    }
  }

  _hitSideEnemy(foe, dmg, isStomp) {
    foe.hp -= dmg;
    foe.flash = 1.0;
    this.juice.recordComboHit(1);
    if (!isStomp) {
      this.events.push({ kind: 'popup', x: foe.x, y: foe.y + 2.0, z: 0, text: `-${dmg}`, col: '#fb923c' });
    }
    if (foe.hp <= 0) {
      foe.alive = false;
      foe.animState = ACTOR_ANIM.DEAD;
      foe.animT = 0;
      this.kills++;
      this.coins += 10;
    }
  }
}
