// Artery Studio — Main Deterministic 60 Hz Simulation & Multi-Pipeline Workbench Loop
// Connects `artery.wasm` (Bloodlang 0.0.23, 55.7 KB, zero imports) to `ArteryRenderer` (WebGL2)
// and `mountArteryStudioUI` across Slice 01 (Overpass RTS) & Slice 02 (Iron Canyon Tank Blitz).

import { ArteryBloodEngine } from './blood-bridge.js?v=ec38af387e';
import { ArteryAudioDirector } from './artery-audio.js?v=ec38af387e';
import { ArteryRenderer } from './renderer.js?v=ec38af387e';
import { mountArteryStudioUI } from './studio-ui.js?v=ec38af387e';
import { ArteryDialogueDirector } from './artery-dialogue.js?v=ec38af387e';
import { DIALOGUE_PACK } from './dialogue-data.js?v=ec38af387e';
import {
  ArterySaveManager,
  ArteryCharacterRegistry,
  ArteryProgressionSystem,
} from './artery-systems.js?v=ec38af387e';
import { ArteryMusicDirector } from './artery-music.js?v=ec38af387e';
import { ArteryInput } from './artery-input.js?v=ec38af387e';
import { ArteryNetRoom } from './artery-net.js?v=ec38af387e';
import { ArteryReplayRecorder } from './artery-replay.js?v=ec38af387e';
import { defineActions } from './artery-actions.js?v=ec38af387e';
import { CoreSession } from './core-session.js?v=ec38af387e';
import { LevelOverlay } from './level-overlay.js?v=ec38af387e';
import { ArteryBootLoader } from './artery-loader.js?v=ec38af387e';
import { ArteryRpgLoop, ArteryFpsLoop, ArterySideScrollerLoop } from './artery-loops.js?v=ec38af387e';
import { MouseLook } from './mouse-look.js?v=ec38af387e';

const FIXED_DT = 1 / 60;
const TANK_RADIUS = 2.05; // where the core stops the player's tank from a wall

// The shooter's own controls. R reloads here, and nothing in this map can restart the game.
const SHOOTER_ACTIONS = defineActions({
  id: 'studio-shooter',
  actions: {
    fire: { label: 'Fire', key: 'Space', pad: 7, touch: 'hold' },
    aim: { label: 'Aim', pad: 6, touch: 'toggle' },
    sprint: { label: 'Sprint', key: ['ShiftLeft', 'ShiftRight'], pad: 10, touch: 'toggle', touchLabel: 'RUN' },
    reload: { label: 'Reload', key: 'KeyR', pad: 2 },
    ability: { label: 'Grenade', key: 'KeyQ', pad: 5 },
  },
});

async function boot() {
  const glCanvas = document.getElementById('gl');
  const hudCanvas = document.getElementById('hud-canvas');
  let notifySaveUi = () => {};
  const studioSave = new ArterySaveManager({
    gameId: 'artery-studio',
    onSavePulse: (meta) => notifySaveUi(meta),
    onSaveError: (meta) => notifySaveUi(meta),
  });

  const bootLoader = ArteryBootLoader.attach({
    id: 'loader',
    accent: '#ef4444',
    accentBright: '#fca5a5',
    highlight: '#a3e635',
    initialPct: 0.10,
    initialStage: 'MOUNTING ARTERY BLOOD WASM',
    saveManager: studioSave,
    brandBasePath: './assets/brand',
    tips: [
      'Cycle 10 PS2 & 3D LUT shaders live while inspecting 8,192 fire & smoke particles.',
      'Open Models or Dialogue in the right workbench drawer to inspect 3D turntables and radio VO.',
    ],
  });

  const setProgress = (pct, msg) => {
    bootLoader.setProgress(pct, msg ? String(msg).toUpperCase() : null);
  };

  const renderer = new ArteryRenderer(glCanvas, hudCanvas);
  let blood = null;
  let activeSliceIdx = 0;
  const rpgLoop = new ArteryRpgLoop({ seed: 2026 });
  const fpsLoop = new ArteryFpsLoop({ seed: 2026 });
  const sideLoop = new ArterySideScrollerLoop({ seed: 2026 });
  const getActiveLoop = () => (activeSliceIdx === 2 ? rpgLoop : (activeSliceIdx === 3 ? fpsLoop : (activeSliceIdx === 4 ? sideLoop : null)));
  let audio = null;
  let studioDialogue = null;
  const studioProfiles = new ArteryCharacterRegistry(undefined, studioSave);
  const studioProgression = new ArteryProgressionSystem({
    saveManager: studioSave,
  });
  const studioMusic = new ArteryMusicDirector({
    basePath: './assets/audio',
    saveManager: studioSave,
    volume: 0.38,
  });
  const studioInput = new ArteryInput({
    saveManager: studioSave,
  });
  studioInput.mountTouchTwinStick(document.body);
  studioInput.mountTouchDeck(document.body);
  const studioReplay = new ArteryReplayRecorder({ gameId: 'artery-studio' });
  const levelOverlay = new LevelOverlay();
  let session = null;
  const studioNet = new ArteryNetRoom({
    namespace: 'artery-studio',
    onCommand: (cmd, args) => {
      if (session && ['move', 'focus', 'strike'].includes(cmd)) session.remote(cmd, args);
    },
    onStatusChange: () => { if (studioUI) studioUI.render(); },
  });

  // Restore persisted shader & lighting defaults before URL query overrides
  if (studioSave.state.settings.shaderId) {
    renderer.pipeline.setShaderById(studioSave.state.settings.shaderId);
  }
  if (studioSave.state.settings.lightingId) {
    renderer.pipeline.setLightingById(studioSave.state.settings.lightingId);
  }

  const persistStudioSettings = (reason = 'settings') => {
    const st = studioSave.state.settings;
    st.shaderId = renderer.pipeline.getActiveShader()?.id || st.shaderId;
    st.lightingId = renderer.pipeline.getActiveLighting()?.id || st.lightingId;
    if (audio) {
      st.muted = audio.muted;
      st.ambience = audio.ambienceEnabled;
    }
    if (studioDialogue) {
      st.voiceFxOverride = studioDialogue.voiceFxOverride || 'auto';
      const dSnap = studioDialogue.exportState();
      studioSave.state.dialogue = { ...studioSave.state.dialogue, ...dSnap };
    }
    studioSave.markDirty(reason);
  };

  // Mount Studio UI synchronously before async WASM/GLB fetches so HUD targets exist immediately at load
  let switchSlice = () => {};
  let triggerFxPreset = () => {};
  let triggerDialogueItem = () => {};
  let syncVfxTunables = () => {};
  const studioUI = mountArteryStudioUI({
    pipeline: renderer.pipeline,
    getBlood: () => blood,
    getActiveSlice: () => activeSliceIdx,
    getAudio: () => audio,
    getMusic: () => studioMusic,
    getDialogue: () => studioDialogue,
    getInput: () => studioInput,
    getNet: () => studioNet,
    getReplay: () => studioReplay,
    getSession: () => session,
    getOverlay: () => levelOverlay,
    getHealth: () => renderer.health,
    systems: {
      save: studioSave,
      profiles: studioProfiles,
      progression: studioProgression,
    },
    onPersistSettings: (reason) => persistStudioSettings(reason),
    onSelectSlice: (sliceIdx, seed) => switchSlice(sliceIdx, seed),
    onTriggerFx: (fx, atCursor) => triggerFxPreset(fx, atCursor),
    onTriggerDialogue: (item) => triggerDialogueItem(item),
    onSyncVfxTunables: () => syncVfxTunables(),
    onLayoutChange: () => renderer.invalidateSafeViewport(),
  });
  notifySaveUi = (meta) => studioUI.pulseAutoSave(meta);
  window.addEventListener('resize', () => renderer.invalidateSafeViewport());

  setProgress(0.1, 'Instantiating zero-import artery.wasm…');
  blood = await ArteryBloodEngine.load('./assets/artery.wasm?v=ec38af387e');
  session = new CoreSession({
    blood,
    replay: studioReplay,
    onCommand: (name, args) => {
      if (['move', 'focus', 'strike'].includes(name)) studioNet.broadcastCommand(blood.tick(), name, args);
    },
    drive: () => vehicleControls(),
    onTick: (tick) => {
      if (tick % 60 === 0) studioNet.reportChecksum(tick, blood.checksum());
      processSimEvents(performance.now());
    },
  });
  levelOverlay.load('./assets/levels/iron-canyon.alevel.json');
  audio = new ArteryAudioDirector();

  syncVfxTunables = () => {
    if (!blood) return;
    const vt = renderer.pipeline.vfxTunables;
    blood.setVfxTunables(vt.fire, vt.smoke, vt.wind, vt.ash);
  };
  syncVfxTunables();

  await renderer.loadAll(blood, (p, label) => setProgress(0.15 + p * 0.80, `STREAMING ${label}`));
  setProgress(0.96, 'LOCKING WORKBENCH VIEWPORT');
  audio.init('./assets/audio');
  if (studioSave.state.settings.ambience === false) {
    audio.setAmbienceEnabled(false);
  }
  if (studioSave.state.settings.muted) {
    audio.setMuted(true);
  }

  const viewportShell = document.getElementById('viewport-shell');
  const reducedMotionMq = window.matchMedia('(prefers-reduced-motion: reduce)');
  studioDialogue = new ArteryDialogueDirector({
    mountEl: viewportShell,
    pack: DIALOGUE_PACK,
    codecPcmBuffers: blood.codecPcm,
    audioBaseUrl: './assets/audio',
    isMuted: () => (audio ? audio.muted : false),
    reducedMotion: () => reducedMotionMq.matches,
    onVoiceDuck: (isActive, kind) => {
      if (!audio) return;
      audio.duck('dialogue', isActive ? { ambience: 0.32, effects: kind === 'scene' ? 0.26 : 0.48 } : null);
    },
    resolveSpeakerCamera: (speakerId) => {
      const live = units.filter((u) => u.alive);
      // Prefer camera-side (+Z) foreground units so no vehicle/unit stands between camera & speaker
      const byCamSide = (arr) => arr.slice().sort((a, b) => b.z - a.z);
      if (speakerId === 'kowalski') {
        const tk = byCamSide(live.filter((u) => u.team === 0 && u.kind === 1))[0] || byCamSide(live.filter((u) => u.team === 0))[0];
        if (tk) return { panX: tk.x, targetY: tk.kind === 1 ? 0.96 : 1.02, targetZ: tk.z, yaw: 0.42, pitch: 0.23, dist: tk.kind === 1 ? 9.8 : 5.8 };
      } else if (speakerId === 'vance') {
        const mar = byCamSide(live.filter((u) => u.team === 0 && u.kind === 0))[0] || byCamSide(live.filter((u) => u.team === 0))[0];
        if (mar) return { panX: mar.x, targetY: mar.kind === 1 ? 0.96 : 1.02, targetZ: mar.z, yaw: 0.40, pitch: 0.21, dist: mar.kind === 1 ? 9.8 : 5.8 };
      } else if (speakerId === 'malakor') {
        const foe = byCamSide(live.filter((u) => u.team === 1 && u.kind === 5))[0]
          || byCamSide(live.filter((u) => u.team === 1 && u.kind === 2))[0]
          || byCamSide(live.filter((u) => u.team === 1))[0];
        if (foe) {
          const isBoss = foe.kind === 5;
          return { panX: foe.x, targetY: isBoss ? 1.44 : 1.24, targetZ: foe.z, yaw: -0.44, pitch: 0.22, dist: isBoss ? 9.6 : 7.4 };
        }
      } else if (speakerId === 'vexia') {
        const foe = byCamSide(live.filter((u) => u.team === 1 && u.kind === 4))[0]
          || byCamSide(live.filter((u) => u.team === 1 && u.kind === 2))[0]
          || byCamSide(live.filter((u) => u.team === 1))[0];
        if (foe) {
          const isBoss = foe.kind === 5;
          return { panX: foe.x, targetY: isBoss ? 1.44 : (foe.kind === 2 ? 1.24 : 1.12), targetZ: foe.z, yaw: -0.42, pitch: 0.22, dist: isBoss ? 9.6 : 6.8 };
        }
      }
      return null;
    },
    onCameraFocus: (cf) => {
      renderer.focusDialogueSpeaker(cf);
    },
    onEffect: (effCode) => {
      if (effCode === 1) {
        session.command('strike', [3.5, 0.0]);
      } else if (effCode === 2) {
        triggerFxPreset(renderer.pipeline.fxList[2], false);
      } else if (effCode === 3) {
        session.command('strike', [renderer.camTarget[0] + 4.5, 0.0]);
      } else if (effCode === 4) {
        applyCameraPresetForSlice(1, true);
      }
    },
    onPauseSim: (isOpen) => {
      paused = isOpen;
      studioMusic.setDucked(isOpen);
      if (isOpen) viewportShell.dataset.dialogue = 'open';
      else {
        delete viewportShell.dataset.dialogue;
        persistStudioSettings('dialogue');
      }
      renderer.setDialogueMode(isOpen);
    },
  });
  studioDialogue.hydrateState(studioSave.state.dialogue);
  if (studioSave.state.settings.voiceFxOverride) {
    studioDialogue.setVoiceFxOverride(studioSave.state.settings.voiceFxOverride);
  }

  triggerDialogueItem = (item) => {
    if (!item) return;
    audio.unlock();
    renderer.pipeline.inspectedModelId = null;
    if (item.kind === 'scene') {
      if (item.sliceIdx !== undefined && activeSliceIdx !== item.sliceIdx) {
        switchSlice(item.sliceIdx);
      }
      studioDialogue.playScene(item.sceneId, { force: true });
    } else if (item.kind === 'bark') {
      studioDialogue.closeImmediate();
      studioDialogue.triggerBark(item.barkId, { force: true });
    }
  };

  // Reusable view-state containers (minimal per-frame churn)
  const units = [];
  const projectiles = [];
  const lasers = [];
  const orderPings = [];
  let airstrikeMarker = null;
  let boxDrag = null;
  let attackMoveArmed = false;
  let paused = false;
  let waveResetTimer = 0;

  // Slice 02–05 direct player input state
  const keys = new Set();
  const justKeys = new Set();
  let mouseCssX = window.innerWidth * 0.62;
  let mouseCssY = window.innerHeight * 0.48;
  let mouseFireDown = false;
  let mouseFireJust = false;
  // First-person controls. A finger drags the view, a mouse goes through MouseLook.
  let fpsDragging = false;
  let fpsDragX = 0, fpsDragY = 0, fpsDragLastX = 0, fpsDragLastY = 0, fpsDragId = -1;
  const aimGate = document.getElementById('aim-gate');
  const aimSpeed = document.getElementById('aim-speed');
  const aimSpeedOut = document.getElementById('aim-speed-out');
  let drawerBeforePlay = false;
  const mouseLook = new MouseLook(glCanvas, {
    speed: studioSave.state.settings.lookSpeed || 1,
    onChange: (mode) => {
      const live = mode !== 'idle';
      if (live) {
        drawerBeforePlay = studioUI.isDrawerOpen();
        if (drawerBeforePlay) studioUI.setDrawerOpen(false);
        document.activeElement?.blur?.();
      } else {
        keys.clear();
        if (drawerBeforePlay) studioUI.setDrawerOpen(true);
        drawerBeforePlay = false;
      }
      glCanvas.classList.toggle('is-aiming', live);
    },
  });
  const showLookSpeed = () => { aimSpeedOut.textContent = `${Math.round(mouseLook.speed * 100)}%`; };
  aimSpeed.value = String(Math.round(mouseLook.speed * 100));
  showLookSpeed();
  aimSpeed.addEventListener('input', () => {
    mouseLook.speed = Number(aimSpeed.value) / 100;
    studioSave.state.settings.lookSpeed = mouseLook.speed;
    studioSave.markDirty('look-speed');
    showLookSpeed();
  });
  aimGate.addEventListener('click', (e) => {
    if (e.target.closest('.aim-speed-row') || !fpsWaiting()) return;
    audio.unlock();
    studioMusic.start();
    mouseLook.start();
  });

  // The fight waits until somebody has the controls: a grabbed mouse, a gamepad or a touch screen
  const fpsScreenOpen = () => activeSliceIdx === 3 && !renderer.pipeline.inspectedModelId && !studioDialogue.isSceneOpen();
  const fpsWaiting = () => activeSliceIdx === 3 && !mouseLook.playing
    && studioInput.device === 'keyboard' && !studioInput.isCoarsePointer;
  let lastRifleSfxAt = 0;
  let lastNitroSfxAt = 0;

  // Camera orbit drag state (middle-mouse or Alt+Left-Drag)
  let camDragging = false;
  let camLastX = 0;
  let camLastY = 0;

  // DOM HUD references
  const sliceBtns = Array.from(document.querySelectorAll('.slice-btn'));
  const statusModeEl = document.getElementById('status-mode');
  const statusScoreEl = document.getElementById('status-score');
  const selCountEl = document.getElementById('sel-count');
  const selLabelEl = document.getElementById('sel-label');
  const btnModeA = document.getElementById('btn-mode-a');
  const lblModeA = document.getElementById('lbl-mode-a');
  const btnStrike = document.getElementById('btn-strike');
  const lblStrike = document.getElementById('lbl-strike');
  const cdStrikeEl = document.getElementById('cd-strike');
  const btnCam = document.getElementById('btn-cam');
  const lblCam = document.getElementById('lbl-cam');
  const btnReset = document.getElementById('btn-reset');

  function applyCameraPresetForSlice(sliceId, closeUp = false) {
    renderer.camPreset = closeUp ? 'closeup' : 'rts';
    if (sliceId === 1) {
      renderer.camYaw = -0.12;
      renderer.camPitch = closeUp ? 0.44 : 0.58;
      renderer.camDist = closeUp ? 13.0 : 19.0;
      renderer.camTarget = [-5.0, 1.0, 0.0];
    } else if (sliceId === 2) {
      renderer.camYaw = 0.04;
      renderer.camPitch = closeUp ? 0.46 : 0.66;
      renderer.camDist = closeUp ? 10.8 : 15.6;
      renderer.camTarget = [rpgLoop.hero.x, 0.9, rpgLoop.hero.z * 0.5];
    } else if (sliceId === 4) {
      renderer.camYaw = 0.0;
      renderer.camPitch = closeUp ? 0.10 : 0.15;
      renderer.camDist = closeUp ? 12.2 : 16.8;
      renderer.camTarget = [sideLoop.hero.x, 1.85, 0.0];
    } else {
      renderer.camYaw = closeUp ? 0.14 : -0.06;
      renderer.camPitch = closeUp ? 0.36 : 0.54;
      renderer.camDist = closeUp ? 13.0 : 22.0;
      renderer.camTarget = [-1.5, 1.0, 0.0];
    }
    lblCam.textContent = sliceId === 3 ? '1st-Person' : (closeUp ? 'Tactical' : 'Close-Up');
    btnCam.classList.toggle('active', closeUp || sliceId === 3);
  }

  switchSlice = function (sliceIdx, seed = 2026) {
    activeSliceIdx = sliceIdx;
    if (sliceIdx !== 3) mouseLook.stop();
    session.reset(sliceIdx === 1 ? 1 : 0, seed);
    studioInput.useActions(sliceIdx === 3 ? SHOOTER_ACTIONS : null);
    if (sliceIdx === 2) rpgLoop.reset(seed);
    else if (sliceIdx === 3) fpsLoop.reset(seed);
    else if (sliceIdx === 4) sideLoop.reset(seed);
    syncVfxTunables();
    orderPings.length = 0;
    airstrikeMarker = null;
    attackMoveArmed = false;
    waveResetTimer = 0;
    renderer.decals.length = 0;
    renderer.tracers.length = 0;
    renderer.popups.length = 0;
    applyCameraPresetForSlice(sliceIdx, false);
    if (sliceIdx < 2) syncSnapshotFromWasm();

    sliceBtns.forEach((b) => b.classList.toggle('active', Number(b.dataset.slice) === sliceIdx));
    if (sliceIdx === 1) {
      statusModeEl.textContent = '3RD-PERSON TANK';
      lblModeA.textContent = 'Shift Nitro';
      lblStrike.textContent = 'HE Salvo';
    } else if (sliceIdx === 2) {
      statusModeEl.textContent = 'ACTION-RPG LOOP';
      lblModeA.textContent = 'Shift Dodge';
      lblStrike.textContent = 'Arcane Nova';
    } else if (sliceIdx === 3) {
      statusModeEl.textContent = '1ST-PERSON FPS';
      lblModeA.textContent = 'Reload';
      lblStrike.textContent = 'Grenade';
    } else if (sliceIdx === 4) {
      statusModeEl.textContent = '2.5D PLATFORMER';
      lblModeA.textContent = 'Coyote Jump';
      lblStrike.textContent = 'Dash-Slam';
    } else {
      statusModeEl.textContent = 'C&C LANE MICRO';
      lblModeA.textContent = 'Attack-Move';
      lblStrike.textContent = 'HE Airstrike';
    }
    btnModeA.classList.remove('active');
    // Name the key each game really uses. In the shooter R reloads and there's one camera, so Reset and 1st-Person get none.
    const kbdA = btnModeA.querySelector('kbd');
    const ownKey = { 0: 'A', 4: 'Space' }[sliceIdx];
    if (ownKey) {
      kbdA.removeAttribute('data-artery-glyph');
      kbdA.textContent = ownKey;
    } else {
      kbdA.setAttribute('data-artery-glyph', sliceIdx === 3 ? 'reload' : 'boost');
      studioInput.refreshGlyphs();
    }
    btnCam.querySelector('kbd').hidden = sliceIdx === 3;
    btnReset.querySelector('kbd').hidden = sliceIdx === 3;
    studioUI.render();
  };

  sliceBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      audio.unlock();
      renderer.pipeline.inspectedModelId = null;
      switchSlice(Number(btn.dataset.slice));
    });
  });

  function syncSnapshotFromWasm() {
    const { count, buf } = blood.readUnits();
    const stride = blood.unitStride || 18;
    units.length = count;
    for (let i = 0; i < count; i++) {
      const o = i * stride;
      const prev = units[i] || {};
      prev.id = Math.round(buf[o]);
      prev.team = Math.round(buf[o + 1]);
      prev.kind = Math.round(buf[o + 2]);
      prev.alive = buf[o + 3] > 0.5;
      prev.x = buf[o + 4];
      prev.z = buf[o + 5];
      prev.yaw = buf[o + 6];
      prev.turretYaw = buf[o + 7];
      prev.hp = buf[o + 8];
      prev.maxHp = buf[o + 9];
      prev.animState = Math.round(buf[o + 10]);
      prev.animT = buf[o + 11];
      prev.recoil = buf[o + 12];
      prev.flash = buf[o + 13];
      prev.selected = buf[o + 14] > 0.5;
      prev.targetIdx = Math.round(buf[o + 15]);
      prev.y = stride > 16 ? buf[o + 16] : 0;
      prev.coverPct = stride > 17 ? buf[o + 17] : 0;
      units[i] = prev;
    }

    const pSnap = blood.readProjectiles();
    projectiles.length = pSnap.count;
    for (let i = 0; i < pSnap.count; i++) {
      const o = i * 8;
      const pr = projectiles[i] || {};
      pr.kind = Math.round(pSnap.buf[o]);
      pr.x = pSnap.buf[o + 1];
      pr.y = pSnap.buf[o + 2];
      pr.z = pSnap.buf[o + 3];
      pr.vx = pSnap.buf[o + 4];
      pr.vy = pSnap.buf[o + 5];
      pr.vz = pSnap.buf[o + 6];
      pr.life = pSnap.buf[o + 7];
      projectiles[i] = pr;
    }

    lasers.length = 0;
    for (const u of units) {
      if (!u.alive || u.team !== 0 || u.kind !== 0 || u.targetIdx < 0 || u.targetIdx >= units.length) continue;
      const tgt = units[u.targetIdx];
      if (!tgt || !tgt.alive) continue;
      const cy = Math.cos(u.yaw), sy = Math.sin(u.yaw);
      lasers.push({
        x0: u.x + cy * 1.05 - sy * 0.05,
        y0: 1.29,
        z0: u.z + sy * 1.05 + cy * 0.05,
        x1: tgt.x,
        y1: 1.26,
        z1: tgt.z,
      });
    }
  }

  function processSimEvents(nowMs) {
    const evts = blood.drainEvents();
    const camX = renderer.camTarget[0];
    const halfSpan = renderer.visibleHalfSpanX || 13.0;
    for (const e of evts) {
      if (e.kind === 1) {
        // Marine SCAR-H 5.56mm round (3x round-robin studio foley pool + spatial stereo pan)
        const dx = e.x1 - e.x0, dz = e.z1 - e.z0;
        const len = Math.hypot(dx, dz) || 1;
        renderer.spawnMuzzleFlash(e.x0, e.y0, e.z0, dx / len, dz / len, 0.75);
        renderer.spawnTracer(e.x0, e.y0, e.z0, e.x1, e.y1, e.z1, [1.0, 0.88, 0.42], 0.055, 0.065);
        renderer.spawnSparks(e.x1, e.y1, e.z1, [1.0, 0.54, 0.16], 5, 4.0, 0.18, 0.22);
        if (nowMs - lastRifleSfxAt > 56) {
          lastRifleSfxAt = nowMs;
          audio.playSpatial('rifle', e.x0, camX, halfSpan, { category: 'rifle', volume: 0.48, jitter: 0.08 });
        }
      } else if (e.kind === 2) {
        // M41 Bulldog 90mm cannon fire (2x round-robin studio foley pool)
        renderer.spawnMuzzleFlash(e.x0, e.y0, e.z0, e.x1, e.z1, 2.05);
        renderer.flashLight(e.x0, e.y0, e.z0, 9.2, [1.0, 0.72, 0.28], 0.16);
        renderer.spawnSmoke(e.x0, e.y0, e.z0, 5, 0.85, 0.26);
        renderer.addShake(0.24);
        audio.playSpatial('tank_cannon', e.x0, camX, halfSpan, { category: 'cannon', volume: 0.84, jitter: 0.06 });
      } else if (e.kind === 3) {
        // HE Shell / Artillery detonation + master ambience ducking
        const isArt = e.z1 > 0.5;
        renderer.spawnExplosion(e.x0, e.y0, e.z0, e.x1);
        renderer.addDecal(e.x0, e.z0, 1.45 * e.x1, [0.06, 0.05, 0.05], 0, 11.0);
        renderer.addShake(0.30 * e.x1);
        if (e.val > 0.5) {
          renderer.addPopup(e.x0, 1.95, e.z0, isArt ? `-${Math.round(e.val)} HE` : `-${Math.round(e.val)}`, '#fde047');
        }
        audio.playSpatial(isArt ? 'explode_napalm_2' : 'explode_he', e.x0, camX, halfSpan, {
          category: 'explosion',
          volume: isArt ? 0.88 : 0.76,
          rate: isArt ? 0.94 : 1.0,
        });
        if (isArt || e.x1 > 1.15) audio.duckAmbience();
      } else if (e.kind === 4) {
        // Hellbrute Molten Great-Axe cleave (2x round-robin studio foley pool)
        renderer.spawnSlashArc(e.x0, 0.0, e.z0, e.y1, [1.0, 0.36, 0.08], 1.85);
        renderer.spawnSparks(e.y0, 1.15, e.x1, [1.0, 0.42, 0.12], 12, 5.5, 0.26, 0.30);
        renderer.addPopup(e.y0, 2.0, e.x1, `-${Math.round(e.z1)}`, '#f87171');
        renderer.addShake(0.16);
        audio.playSpatial('demon_axe', e.x0, camX, halfSpan, { category: 'melee', volume: 0.70, jitter: 0.09 });
      } else if (e.kind === 5) {
        // HE Airstrike target lock (low-pitched turbine run + squad radio confirmation)
        airstrikeMarker = { x: e.x0, z: e.z0, r: e.x1, life: 1.2 };
        audio.playUi('deploy_comms', { category: 'ui', volume: 0.56 });
        audio.playSpatial('airstrike_inbound', e.x0, camX, halfSpan, { category: 'airstrike', volume: 0.76, rate: 0.92 });
      } else if (e.kind === 6) {
        // Slice 02 Canyon Turbine Nitro exhaust
        renderer.spawnMuzzleFlash(e.x0 + e.x1 * 1.65, 0.62, e.z0 + e.z1 * 1.65, e.x1, e.z1, 1.15);
        renderer.spawnSmoke(e.x0 + e.x1 * 1.75, 0.55, e.z0 + e.z1 * 1.75, 2, 0.65, 0.20);
        if (nowMs - lastNitroSfxAt > 360) {
          lastNitroSfxAt = nowMs;
          audio.playSpatial('autocannon_50mm', e.x0, camX, halfSpan, { category: 'autocannon', volume: 0.52, rate: 0.86 });
        }
      }
    }
  }

  triggerFxPreset = (fxObj, atCursor = false) => {
    if (!blood) return;
    audio.unlock();
    renderer.pipeline.inspectedModelId = null;
    const hit = atCursor ? renderer.pickGround(mouseCssX, mouseCssY) : null;
    const tx = hit ? hit.x : (blood.sliceId === 1 ? renderer.camTarget[0] + 3.5 : 0.5);
    const tz = hit ? hit.z : 0.0;
    blood.spawnFxPreset(fxObj.presetIdx, tx, 0.1, tz);

    if (fxObj.presetIdx === 0 || fxObj.presetIdx === 2 || fxObj.presetIdx === 7) {
      const sc = fxObj.presetIdx === 7 ? 2.2 : 1.45;
      renderer.flashLight(tx, 1.8, tz, 16.0 * sc, [1.0, 0.62, 0.20], 0.36);
      renderer.addDecal(tx, tz, 2.2 * sc, [0.05, 0.04, 0.04], 0, 12.0);
      renderer.addShake(0.32 * Math.min(1.5, sc));
      audio.duckAmbience();
    } else if (fxObj.presetIdx === 1 || fxObj.presetIdx === 5) {
      renderer.flashLight(tx, 1.6, tz, 12.0, [1.0, 0.44, 0.16], 0.28);
    }
    if (fxObj.cue) {
      audio.playSpatial(fxObj.cue, tx, renderer.camTarget[0], renderer.visibleHalfSpanX || 13.0, {
        category: 'explosion',
        volume: 0.82,
        minGapMs: 0,
      });
    }
  };

  function triggerStrikeAtCursor(at) {
    audio.unlock();
    if (activeSliceIdx >= 2) {
      justKeys.add('Strike');
      studioInput.rumble(0.65, 120);
      return;
    }
    const hit = renderer.pickGround(mouseCssX, mouseCssY);
    let tx = hit ? hit.x : 4.5;
    let tz = hit ? hit.z : 0.0;
    if (!hit) {
      const aliveEnemy = units.find((u) => u.alive && u.team === 1);
      if (aliveEnemy) { tx = aliveEnemy.x; tz = aliveEnemy.z; }
    }
    session.command('strike', [tx, tz], at);
    studioInput.rumble(0.75, 160);
  }

  // Pointer & Tactical / Vehicle Controls on WebGL2 Canvas
  glCanvas.addEventListener('contextmenu', (e) => e.preventDefault());

  glCanvas.addEventListener('pointerdown', (e) => {
    audio.unlock();
    studioMusic.start();
    mouseCssX = e.clientX;
    mouseCssY = e.clientY;

    if (e.button === 1 || (e.button === 0 && e.altKey)) {
      camDragging = true;
      camLastX = e.clientX;
      camLastY = e.clientY;
      return;
    }

    if (renderer.pipeline.inspectedModelId) {
      camDragging = true;
      camLastX = e.clientX;
      camLastY = e.clientY;
      return;
    }

    if (activeSliceIdx === 3 && e.pointerType === 'mouse') {
      if (fpsScreenOpen()) mouseLook.start();
      return;
    }

    if (activeSliceIdx >= 1) {
      if (e.button === 0) {
        // In the shooter a finger on the screen looks around, and the Fire button shoots
        mouseFireDown = mouseFireJust = activeSliceIdx !== 3;
        if (activeSliceIdx === 3 && !fpsDragging) {
          fpsDragging = true;
          fpsDragId = e.pointerId;
          fpsDragLastX = e.clientX;
          fpsDragLastY = e.clientY;
        }
      } else if (e.button === 2) {
        triggerStrikeAtCursor(e.timeStamp);
      }
      return;
    }

    // Slice 01: C&C RTS Squad Controls
    if (e.button === 2 || (e.button === 0 && attackMoveArmed)) {
      const clickedEnemy = renderer.screenToWorldUnit(e.clientX, e.clientY, units, 1);
      if (clickedEnemy && !attackMoveArmed) {
        session.command('focus', [clickedEnemy.id], e.timeStamp);
        orderPings.push({ x: clickedEnemy.x, z: clickedEnemy.z, col: [1.0, 0.26, 0.18], life: 0.48, maxLife: 0.48 });
        audio.playUi('deploy_comms', { category: 'ui', volume: 0.46 });
      } else {
        const g = renderer.pickGround(e.clientX, e.clientY);
        if (g) {
          session.command('move', [g.x, g.z, attackMoveArmed ? 1 : 0], e.timeStamp);
          orderPings.push({
            x: g.x,
            z: g.z,
            col: attackMoveArmed ? [1.0, 0.62, 0.20] : [0.29, 0.87, 0.50],
            life: 0.5,
            maxLife: 0.5,
          });
          audio.playUi('deploy_comms', { category: 'ui', volume: 0.42 });
        }
        attackMoveArmed = false;
        btnModeA.classList.remove('active');
      }
      return;
    }

    if (e.button === 0) {
      boxDrag = { x0: e.clientX, y0: e.clientY, x1: e.clientX, y1: e.clientY };
    }
  });

  window.addEventListener('pointermove', (e) => {
    if (fpsDragging && fpsScreenOpen()) {
      if (e.pointerId !== fpsDragId) return;
      fpsDragX += (e.clientX - fpsDragLastX) * 0.0042;
      fpsDragY += (e.clientY - fpsDragLastY) * 0.0034;
      fpsDragLastX = e.clientX;
      fpsDragLastY = e.clientY;
      return;
    }
    mouseCssX = e.clientX;
    mouseCssY = e.clientY;
    if (camDragging) {
      const dx = e.clientX - camLastX;
      const dy = e.clientY - camLastY;
      camLastX = e.clientX;
      camLastY = e.clientY;
      if (renderer.pipeline.inspectedModelId) {
        if (e.altKey) renderer.ttOrbitYaw -= dx * 0.009;
        else renderer.turntableModelYaw += dx * 0.011;
        renderer.ttOrbitPitch = Math.max(-0.08, Math.min(0.82, renderer.ttOrbitPitch + dy * 0.006));
      } else {
        renderer.camYaw -= dx * 0.007;
        renderer.camPitch = Math.max(0.20, Math.min(1.15, renderer.camPitch + dy * 0.006));
      }
      return;
    }
    if (boxDrag) {
      boxDrag.x1 = e.clientX;
      boxDrag.y1 = e.clientY;
    }
  });

  window.addEventListener('pointerup', (e) => {
    if (e.button === 0) mouseFireDown = false;
    if (e.pointerId === fpsDragId) fpsDragging = false;
    if (camDragging) { camDragging = false; return; }
    if (!boxDrag) return;
    const { x0, y0, x1, y1 } = boxDrag;
    boxDrag = null;
    const w = Math.abs(x1 - x0), h = Math.abs(y1 - y0);
    if (w < 7 && h < 7) {
      const enemy = renderer.screenToWorldUnit(x1, y1, units, 1);
      if (enemy) {
        session.command('focus', [enemy.id], e.timeStamp);
        orderPings.push({ x: enemy.x, z: enemy.z, col: [1.0, 0.26, 0.18], life: 0.45, maxLife: 0.45 });
        audio.playUi('deploy_comms', { category: 'ui', volume: 0.46 });
        return;
      }
      const ally = renderer.screenToWorldUnit(x1, y1, units, 0);
      if (ally) {
        session.command('pick', [ally.id], e.timeStamp);
        audio.playUi('ui_switch', { category: 'ui', volume: 0.40 });
      }
      return;
    }
    const minX = Math.min(x0, x1), maxX = Math.max(x0, x1);
    const minY = Math.min(y0, y1), maxY = Math.max(y0, y1);
    let mask = 0;
    for (const u of units) {
      if (!u.alive || u.team !== 0) continue;
      const p = renderer.getUnitScreenPos(u);
      if (p && p.x >= minX && p.x <= maxX && p.y >= minY && p.y <= maxY) {
        mask |= (1 << u.id);
      }
    }
    if (mask !== 0) {
      session.command('box', [mask], e.timeStamp);
      audio.playUi('ui_switch', { category: 'ui', volume: 0.44 });
    }
  });

  window.addEventListener('pointercancel', (e) => {
    if (e.pointerId === fpsDragId) fpsDragging = false;
    mouseFireDown = false;
    camDragging = false;
    boxDrag = null;
  });

  glCanvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (renderer.pipeline.inspectedModelId) {
      const tt = renderer.pipeline.turntable;
      tt.userZoom = Math.max(0.62, Math.min(1.85, tt.userZoom + e.deltaY * 0.0011));
      return;
    }
    renderer.camDist = Math.max(8.0, Math.min(36.0, renderer.camDist + e.deltaY * 0.014));
  }, { passive: false });

  // Keyboard shortcuts & Slice 02–05 Controls
  window.addEventListener('keydown', (e) => {
    if (studioDialogue.isSceneOpen()) return;
    if (e.target && e.target.tagName === 'INPUT') return;
    if (!keys.has(e.code)) justKeys.add(e.code);
    keys.add(e.code);
    if (e.repeat) return;

    if (e.code === 'Digit1') {
      if (activeSliceIdx === 0) { session.command('mode', [0], e.timeStamp); audio.unlock(); audio.playUi('ui_switch', { category: 'ui', volume: 0.42 }); }
    } else if (e.code === 'Digit2') {
      if (activeSliceIdx === 0) { session.command('mode', [1], e.timeStamp); audio.unlock(); audio.playUi('ui_switch', { category: 'ui', volume: 0.42 }); }
    } else if (e.code === 'Digit3') {
      if (activeSliceIdx === 0) { session.command('mode', [2], e.timeStamp); audio.unlock(); audio.playUi('ui_switch', { category: 'ui', volume: 0.42 }); }
    } else if (e.code === 'KeyA' && activeSliceIdx === 0) {
      attackMoveArmed = !attackMoveArmed;
      btnModeA.classList.toggle('active', attackMoveArmed);
    } else if (e.code === studioInput.keymap.ability && activeSliceIdx < 2) {
      triggerStrikeAtCursor(e.timeStamp);
    } else if (e.code === 'KeyF' && activeSliceIdx < 4) {
      const fx = renderer.pipeline.fxList[renderer.pipeline.activeFxIdx] || renderer.pipeline.fxList[0];
      triggerFxPreset(fx, true);
    } else if (e.code === studioInput.keymap.camera) {
      applyCameraPresetForSlice(activeSliceIdx, renderer.camPreset !== 'closeup');
    } else if (e.code === studioInput.keymap.reset) {
      switchSlice(activeSliceIdx, blood.seed + 1);
    }
  });

  window.addEventListener('keyup', (e) => {
    keys.delete(e.code);
  });

  // Command bar tactile buttons
  btnModeA.addEventListener('click', () => {
    audio.unlock();
    if (activeSliceIdx === 0) {
      attackMoveArmed = !attackMoveArmed;
      btnModeA.classList.toggle('active', attackMoveArmed);
    } else if (activeSliceIdx === 2) {
      justKeys.add('ButtonA');
    } else if (activeSliceIdx === 3) {
      justKeys.add('ButtonA');
    } else if (activeSliceIdx === 4) {
      justKeys.add('Space');
    } else {
      studioInput.holdTouch('boost', true);
      setTimeout(() => studioInput.holdTouch('boost', false), 650);
    }
  });

  btnStrike.addEventListener('click', (e) => triggerStrikeAtCursor(e.timeStamp));
  btnCam.addEventListener('click', () => {
    if (activeSliceIdx !== 3) applyCameraPresetForSlice(activeSliceIdx, renderer.camPreset !== 'closeup');
  });
  btnReset.addEventListener('click', () => switchSlice(activeSliceIdx, blood.seed + 1));

  let lastRecordedKills = 0;
  function updateHudDom() {
    if (activeSliceIdx === 2) {
      statusScoreEl.textContent = `${rpgLoop.kills} Kills · Floor ${rpgLoop.wave}`;
      cdStrikeEl.textContent = rpgLoop.novaCd > 0.05 ? `${rpgLoop.novaCd.toFixed(1)}s` : 'READY';
      btnStrike.disabled = rpgLoop.novaCd > 0.05;
      selCountEl.textContent = `LV.${rpgLoop.level}`;
      selLabelEl.textContent = rpgLoop.activeBoon;
      return;
    }
    if (activeSliceIdx === 3) {
      statusScoreEl.textContent = `${fpsLoop.kills} Kills · Wave ${fpsLoop.wave}`;
      cdStrikeEl.textContent = fpsLoop.nadeCd > 0.05 ? `${fpsLoop.nadeCd.toFixed(1)}s` : 'READY';
      btnStrike.disabled = fpsLoop.nadeCd > 0.05;
      selCountEl.textContent = `${fpsLoop.mag}/${fpsLoop.magMax}`;
      selLabelEl.textContent = fpsLoop.reloadTimer > 0 ? 'Reloading SCAR-H' : 'SCAR-H / M203';
      return;
    }
    if (activeSliceIdx === 4) {
      statusScoreEl.textContent = `${sideLoop.kills} Kills · Stage ${sideLoop.stage}`;
      cdStrikeEl.textContent = sideLoop.slamCd > 0.05 ? `${sideLoop.slamCd.toFixed(1)}s` : 'READY';
      btnStrike.disabled = sideLoop.slamCd > 0.05;
      selCountEl.textContent = `${Math.round(sideLoop.juice.hpPct * 100)}%`;
      selLabelEl.textContent = sideLoop.juice.canJumpWithCoyote() ? 'Coyote Ready' : 'Airborne 2.5D';
      return;
    }
    const kills = blood.kills();
    if (kills < lastRecordedKills) {
      lastRecordedKills = kills;
    } else if (kills > lastRecordedKills) {
      studioProgression.recordEnemyKill(2, kills - lastRecordedKills);
      lastRecordedKills = kills;
    }
    const wave = blood.wave();
    statusScoreEl.textContent = `${kills} Kills · Wave ${wave}`;

    const cd = blood.strikeCdSec();
    cdStrikeEl.textContent = cd > 0.05 ? `${cd.toFixed(1)}s` : 'READY';
    btnStrike.disabled = cd > 0.05;

    if (blood.sliceId === 1) {
      const hero = units[0];
      const hpPct = hero && hero.alive ? Math.round((hero.hp / Math.max(1, hero.maxHp)) * 100) : 0;
      selCountEl.textContent = `${hpPct}%`;
      selLabelEl.textContent = 'M41 Interceptor';
      btnModeA.classList.toggle('active', studioInput.isDown('boost'));
    } else {
      let selN = 0, hasTank = false, hasMarine = false;
      for (const u of units) {
        if (u.alive && u.team === 0 && u.selected) {
          selN++;
          if (u.kind === 1) hasTank = true;
          else hasMarine = true;
        }
      }
      selCountEl.textContent = String(selN);
      selLabelEl.textContent = hasTank && hasMarine
        ? 'Combined Squad'
        : hasTank
          ? 'M41 Bulldog Tank'
          : hasMarine
            ? 'SCAR-H Marines'
            : 'No Unit Selected';
    }
  }

  // This tick's controls for the tank, or null when nobody's driving
  function vehicleControls() {
    if (blood.sliceId !== 1) return null;
    const ms = studioInput.moveStick;
    const throttle = ms.y < -0.22 ? 1 : (ms.y > 0.22 ? -1 : 0);
    const steer = ms.x > 0.22 ? 1 : (ms.x < -0.22 ? -1 : 0);
    const boost = studioInput.isDown('boost');
    const fire = mouseFireDown || studioInput.isDown('confirm') || keys.has('Space');
    const hero = units[0];
    let aimX, aimZ;
    if (studioInput.aimStick.mag > 0.22 && hero) {
      aimX = hero.x + studioInput.aimStick.x * 11.0;
      aimZ = hero.z + studioInput.aimStick.y * 11.0;
    } else {
      const g = renderer.pickGround(mouseCssX, mouseCssY);
      aimX = g ? g.x : (hero ? hero.x + 9.0 : 8.0);
      aimZ = g ? g.z : (hero ? hero.z : 0.0);
    }
    return [throttle, steer, boost, fire, aimX, aimZ];
  }

  function followTank() {
    const hero = blood.sliceId === 1 ? units[0] : null;
    // Smooth chase camera tracks the player M41 Interceptor Tank in Slice 02
    if (hero && hero.alive && !renderer.pipeline.inspectedModelId) {
      renderer.camTarget[0] += (hero.x * 0.72 - renderer.camTarget[0]) * 0.10;
      renderer.camTarget[1] += ((hero.y || 0) + 1.0 - renderer.camTarget[1]) * 0.12;
      renderer.camTarget[2] += (hero.z * 0.65 - renderer.camTarget[2]) * 0.10;
    }
  }

  // Expose deterministic automation & inspection handle for tests and look-dev scripting
  window.__artery = {
    blood,
    audio,
    music: studioMusic,
    input: studioInput,
    net: studioNet,
    replay: studioReplay,
    session,
    overlay: levelOverlay,
    renderer,
    pipeline: renderer.pipeline,
    studioUI,
    dialogue: studioDialogue,
    setCrowdBenchmark: (on) => {
      renderer.pipeline.crowdBenchmarkEnabled = Boolean(on);
      if (on) renderer.pipeline.inspectedModelId = null;
      studioUI.render();
      return renderer.pipeline.crowdBenchmarkEnabled;
    },
    systems: {
      save: studioSave,
      profiles: studioProfiles,
      progression: studioProgression,
    },
    playDialogue: (sceneId) => studioDialogue.playScene(sceneId, { force: true }),
    triggerBark: (barkId) => studioDialogue.triggerBark(barkId, { force: true }),
    auditionVoice: (speakerId, dspOverride = null) => {
      audio.unlock();
      return studioDialogue.auditionSpeakerVoice(speakerId, dspOverride);
    },
    getActiveSlice: () => activeSliceIdx,
    getLoop: () => getActiveLoop(),
    setSlice: (idx) => switchSlice(idx),
    setShader: (id) => { renderer.pipeline.setShaderById(id); studioUI.render(); },
    setLighting: (id) => { renderer.pipeline.setLightingById(id); studioUI.render(); },
    inspectModel: (id, meshDebug = 0) => {
      renderer.pipeline.inspectedModelId = id;
      renderer.pipeline.meshDebugMode = meshDebug;
      renderer.invalidateSafeViewport();
      studioUI.setTab('models');
    },
    setAnimState: (st) => { renderer.pipeline.turntable.animState = Number(st); studioUI.render(); },
    setMeshDebug: (m) => { renderer.pipeline.meshDebugMode = m; studioUI.render(); },
    setSplit: (enabled, x = 0.5) => {
      renderer.pipeline.splitEnabled = Boolean(enabled);
      renderer.pipeline.splitX = x;
      studioUI.render();
    },
    spawnFx: (idOrIdx, x = 0.0, z = 0.0) => {
      const idx = typeof idOrIdx === 'number'
        ? idOrIdx
        : renderer.pipeline.fxList.findIndex((f) => f.id === idOrIdx);
      const fx = renderer.pipeline.fxList[Math.max(0, idx)] || renderer.pipeline.fxList[0];
      renderer.pipeline.activeFxIdx = Math.max(0, idx);
      blood.spawnFxPreset(fx.presetIdx, x, 0.1, z);
      renderer.flashLight(x, 1.8, z, 16.0, [1.0, 0.62, 0.20], 0.35);
      studioUI.setTab('fx');
      return blood.particleCount();
    },
    setPaused: (v) => { paused = Boolean(v); },
    getPerf: () => ({
      fps: renderer.pipeline.fps,
      avgMs: renderer.pipeline.avgMs,
      low1Fps: renderer.pipeline.low1Fps,
      ...renderer.pipeline.frameStats,
      health: renderer.health.report(),
    }),
    getUnits: () => units.map((u) => ({ ...u })),
  };

  // What artery-playtest reads at the end of each branch
  window.__ARTERY_PLAYTEST__ = () => {
    const { p50, p95, worst, stallCount } = renderer.health.report();
    return { p50, p95, worst, stalls: stallCount, replay: studioReplay.recording ? '' : studioReplay.exportToken() };
  };

  // Initial snapshot, URL deep-link state (?slice=1&tab=fx&shader=...&model=...&wire=1&fx=...), & Main 60 Hz Loop
  const qp = new URLSearchParams(window.location.search);
  if (qp.get('room')) {
    studioNet.join(qp.get('room'));
  }
  if (qp.get('crowd') === '1') {
    renderer.pipeline.crowdBenchmarkEnabled = true;
    renderer.pipeline.inspectedModelId = null;
  }
  if (qp.get('slice') !== null) {
    const reqSl = Number(qp.get('slice'));
    if (Number.isFinite(reqSl) && reqSl >= 0 && reqSl <= 4) {
      switchSlice(reqSl);
    }
  }
  if (qp.get('shader')) {
    renderer.pipeline.setShaderById(qp.get('shader'));
  }
  if (qp.get('lighting')) {
    renderer.pipeline.setLightingById(qp.get('lighting'));
  }
  // After the slice, so nothing restarts it
  if (qp.get('replay') && studioReplay.importToken(qp.get('replay'))) session.play(switchSlice);
  if (qp.get('level') === '1') levelOverlay.on = true;
  if (qp.get('tab')) {
    studioUI.setTab(qp.get('tab'));
    studioUI.setDrawerOpen(true);
  }
  if (qp.get('model')) {
    renderer.pipeline.inspectedModelId = qp.get('model');
    renderer.pipeline.meshDebugMode = qp.get('wire') === '1' ? 1 : Number(qp.get('mesh') || '0');
    studioUI.setTab('models');
    studioUI.setDrawerOpen(true);
  }
  if (qp.get('fx')) {
    const idx = renderer.pipeline.fxList.findIndex((f) => f.id === qp.get('fx'));
    const fx = renderer.pipeline.fxList[Math.max(0, idx)] || renderer.pipeline.fxList[0];
    renderer.pipeline.activeFxIdx = Math.max(0, idx);
    blood.spawnFxPreset(fx.presetIdx, 0.5, 0.1, 0.0);
    renderer.flashLight(0.5, 1.8, 0.0, 18.0, [1.0, 0.62, 0.20], 0.36);
    studioUI.setTab('fx');
    studioUI.setDrawerOpen(true);
  }
  syncSnapshotFromWasm();
  if (qp.get('dialogue')) {
    studioUI.setTab('dialogue');
    studioDialogue.playScene(qp.get('dialogue'), { force: true });
  }
  studioUI.render();
  updateHudDom();

  function processLoopEvents(loopObj, nowMs) {
    const camX = renderer.camTarget[0];
    const halfSpan = renderer.visibleHalfSpanX || 13.0;
    for (const e of loopObj.events) {
      if (e.kind === 'shot') {
        const dx = e.x1 - e.x0, dz = e.z1 - e.z0;
        const len = Math.hypot(dx, dz) || 1;
        renderer.spawnMuzzleFlash(e.x0, e.y0, e.z0, dx / len, dz / len, 0.9);
        renderer.spawnTracer(e.x0, e.y0, e.z0, e.x1, e.y1, e.z1, [1.0, 0.90, 0.44], 0.065, 0.075);
        if (loopObj === fpsLoop) {
          // Down the barrel the big spark burst hides whoever you're shooting, so throw a few short ones
          for (let i = 0; i < 5; i++) {
            const a = Math.random() * Math.PI * 2, r = 0.12 + Math.random() * 0.22;
            renderer.spawnTracer(
              e.x1, e.y1, e.z1,
              e.x1 - (dx / len) * 0.1 + Math.cos(a) * r * (-dz / len), e.y1 + Math.sin(a) * r, e.z1 - (dz / len) * 0.1 + Math.cos(a) * r * (dx / len),
              [1.0, 0.78, 0.34], 0.022, 0.09,
            );
          }
        } else {
          blood.spawnFxPreset(4, e.x1, Math.max(0.1, e.y1), e.z1);
        }
        if (nowMs - lastRifleSfxAt > 56) {
          lastRifleSfxAt = nowMs;
          audio.playSpatial('rifle', e.x0, camX, halfSpan, { category: 'rifle', volume: 0.52, jitter: 0.07 });
        }
      } else if (e.kind === 'slash') {
        renderer.spawnSlashArc(e.x, 0.0, e.z);
        renderer.spawnTracer(e.x, 1.15, e.z, e.x1, 1.15, e.z1, e.finisher ? [0.64, 0.90, 0.21] : [1.0, 0.52, 0.16], 0.18, 0.12);
        blood.spawnFxPreset(4, e.x, 0.8, e.z);
        audio.playSpatial('demon_axe', e.x, camX, halfSpan, { category: 'melee', volume: 0.62, jitter: 0.08 });
      } else if (e.kind === 'popup') {
        renderer.addPopup(e.x, e.y, e.z, e.text, e.col || '#fde047');
      } else if (e.kind === 'fx') {
        blood.spawnFxPreset(e.presetIdx, e.x, 0.15, e.z);
        renderer.flashLight(e.x, 1.8, e.z, 15.0, [1.0, 0.62, 0.20], 0.32);
        renderer.addShake(0.28);
        if (e.cue) audio.playSpatial(e.cue, e.x, camX, halfSpan, { category: 'explosion', volume: 0.78 });
      } else if (e.kind === 'sfx') {
        audio.playUi(e.cue, { category: 'ui', volume: 0.48 });
      }
    }
  }

  function stepGenreLoop(dt, nowMs) {
    const ms = studioInput.moveStick;
    const kx = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
    const kz = (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) - (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0);
    const moveX = Math.abs(ms.x) > 0.18 ? ms.x : kx;
    const moveZ = Math.abs(ms.y) > 0.18 ? ms.y : kz;
    const attackJustPressed = mouseFireJust || justKeys.has('Space') || justKeys.has('KeyJ') || studioInput.justPressed('confirm');
    const skillJustPressed = justKeys.has('Strike') || studioInput.justPressed('ability');

    if (activeSliceIdx === 2) {
      const aimWorld = renderer.pickGround(mouseCssX, mouseCssY);
      rpgLoop.step(dt, {
        moveX, moveZ, aimWorld,
        attackJustPressed,
        dodgeJustPressed: justKeys.has('ButtonA') || justKeys.has('KeyK') || studioInput.justPressed('boost'),
        skillJustPressed,
      });
      processLoopEvents(rpgLoop, nowMs);
      renderer.camTarget[0] += (rpgLoop.hero.x + rpgLoop.juice.shakeOffset[0] - renderer.camTarget[0]) * 0.14;
      renderer.camTarget[1] = 1.0 + rpgLoop.juice.shakeOffset[1] * 0.4;
      renderer.camTarget[2] += (rpgLoop.hero.z * 0.55 - renderer.camTarget[2]) * 0.14;
    } else if (activeSliceIdx === 3) {
      const look = mouseLook.take(dt);
      const lookDX = look.x + fpsDragX + (Math.abs(studioInput.aimStick.x) > 0.18 ? studioInput.aimStick.x * dt * 2.4 : 0);
      const lookDY = look.y + fpsDragY + (Math.abs(studioInput.aimStick.y) > 0.18 ? studioInput.aimStick.y * dt * 1.8 : 0);
      fpsDragX = 0;
      fpsDragY = 0;
      fpsLoop.step(dt, {
        moveX, moveZ, lookDX, lookDY,
        fireHeld: mouseLook.fire || mouseFireDown || studioInput.isDown('fire'),
        attackJustPressed: attackJustPressed || mouseLook.fireJust || studioInput.justPressed('fire'),
        aimHeld: mouseLook.aim || studioInput.isDown('aim'),
        sprintHeld: studioInput.isDown('sprint'),
        reloadJustPressed: justKeys.has('ButtonA') || studioInput.justPressed('reload'),
        skillJustPressed,
      });
      mouseLook.fireJust = false;
      processLoopEvents(fpsLoop, nowMs);
    } else if (activeSliceIdx === 4) {
      const jumpJust = justKeys.has('Space') || justKeys.has('KeyW') || justKeys.has('ArrowUp');
      const jumpHeld = keys.has('Space') || keys.has('KeyW') || keys.has('ArrowUp');
      sideLoop.step(dt, {
        moveX,
        jumpJustPressed: jumpJust,
        jumpHeld,
        attackJustPressed: mouseFireJust || justKeys.has('KeyF') || justKeys.has('KeyJ'),
        fireHeld: mouseFireDown || keys.has('KeyF') || keys.has('KeyJ'),
        skillJustPressed,
      });
      processLoopEvents(sideLoop, nowMs);
      renderer.camTarget[0] += (sideLoop.hero.x + sideLoop.facing * 2.2 + sideLoop.juice.shakeOffset[0] - renderer.camTarget[0]) * 0.14;
      renderer.camTarget[1] += (Math.max(1.75, sideLoop.hero.y + 1.35) + sideLoop.juice.shakeOffset[1] - renderer.camTarget[1]) * 0.14;
      renderer.camTarget[2] = 0;
    }
    mouseFireJust = false;
    justKeys.clear();
  }

  let wasPlaying = false;
  let fxRepeatTimer = 0;
  let lastTs = performance.now();

  function frame(now) {
    const rawDtMs = Math.max(0.5, now - lastTs);
    const dt = Math.min(0.1, rawDtMs / 1000);
    lastTs = now;
    renderer.health.frame(now);

    studioInput.poll();
    studioInput.setVehicleModeActive(activeSliceIdx === 1 && !renderer.pipeline.inspectedModelId);
    // Keys are handled as they arrive, so this is only for the pad
    if (studioInput.gamepadConnected && studioInput.device !== 'keyboard') {
      if (studioInput.justPressed('ability')) triggerStrikeAtCursor(now);
      if (studioInput.justPressed('camera')) applyCameraPresetForSlice(activeSliceIdx, renderer.camPreset !== 'closeup');
      if (studioInput.justPressed('reset')) switchSlice(activeSliceIdx, blood.seed + 1);
    }

    studioDialogue.update(dt);

    const simOpts = renderer.pipeline.simOpts;
    const isSimPaused = paused || simOpts.paused;

    if (!renderer.pipeline.inspectedModelId) {
      if (renderer.pipeline.fxAutoRepeat) {
        fxRepeatTimer += dt;
        if (fxRepeatTimer >= 2.35) {
          fxRepeatTimer = 0;
          const fx = renderer.pipeline.fxList[renderer.pipeline.activeFxIdx] || renderer.pipeline.fxList[0];
          triggerFxPreset(fx, false);
        }
      } else {
        fxRepeatTimer = 0;
      }

      if (activeSliceIdx >= 2) {
        if (simOpts.stepOnce > 0) {
          simOpts.stepOnce--;
          stepGenreLoop(FIXED_DT, now);
        } else if (!isSimPaused && !fpsWaiting()) {
          stepGenreLoop(dt * (simOpts.speed || 1.0), now);
        }
      } else if (simOpts.stepOnce > 0) {
        simOpts.stepOnce--;
        session.advance(now, { paused: true });
        session.stepOnce();
        followTank();
        syncSnapshotFromWasm();
      } else if (isSimPaused) {
        session.advance(now, { paused: true });
        syncSnapshotFromWasm(); // orders given on pause show at once
      } else {
        const ran = session.advance(now, { rate: simOpts.speed || 1.0 });
        for (let i = 0; i < ran; i++) followTank();
        syncSnapshotFromWasm();

        // Update 3-stem dynamic battle music tension from active combat engagement & low HP!
        if (studioMusic.mode === 'auto') {
          let fighting = 0, totalLive = 0;
          for (const u of units) {
            if (!u.alive) continue;
            totalLive++;
            if (u.animState === 2 || u.flash > 0.05) fighting++;
          }
          const tension = Math.min(1, 0.18 + (fighting / Math.max(1, totalLive)) * 0.68 + (blood.sliceId === 1 ? 0.18 : 0));
          studioMusic.setTension(tension);
        }

        // Auto-advance skirmish wave in Slice 01 if one side clears the bridge so look-dev stays alive
        let alliesAlive = 0, demonsAlive = 0;
        for (const u of units) {
          if (!u.alive) continue;
          if (u.team === 0) alliesAlive++;
          else demonsAlive++;
        }
        // A recording is one battle, so it stays on the last tick until you stop it
        if ((alliesAlive === 0 || demonsAlive === 0) && !studioReplay.recording && !studioReplay.playing) {
          waveResetTimer += dt;
          if (waveResetTimer > 2.2) {
            waveResetTimer = 0;
            session.reset(blood.sliceId, blood.seed + 1);
            syncSnapshotFromWasm();
          }
        } else {
          waveResetTimer = 0;
        }
      }
    } else {
      session.advance(now, { paused: true });
    }

    for (let i = orderPings.length - 1; i >= 0; i--) {
      orderPings[i].life -= dt;
      if (orderPings[i].life <= 0) orderPings.splice(i, 1);
    }
    if (airstrikeMarker) {
      airstrikeMarker.life -= dt;
      if (airstrikeMarker.life <= 0) airstrikeMarker = null;
    }

    let particleSnap = null;
    if (!renderer.pipeline.inspectedModelId) {
      particleSnap = blood.stepAndPackParticles(isSimPaused ? 0.001 : dt, renderer.camPos);
    }

    const activeLoop = getActiveLoop();
    const viewUnits = activeLoop ? activeLoop.units : units;
    const viewProjs = activeLoop ? activeLoop.projectiles : projectiles;
    const viewLasers = activeLoop ? activeLoop.lasers : lasers;
    const loopHud = activeLoop ? {
      hpPct: activeLoop.juice.hpPct,
      delayedHpPct: activeLoop.juice.delayedHpPct,
      badgeText: activeSliceIdx === 2
        ? `LV.${rpgLoop.level} · ${rpgLoop.xp}/${rpgLoop.nextXp} XP · x${rpgLoop.juice.comboMultiplier.toFixed(2)}`
        : activeSliceIdx === 3
          ? `SCAR-H ${fpsLoop.mag}/${fpsLoop.magMax} · x${fpsLoop.juice.comboMultiplier.toFixed(2)}`
          : `COYOTE ${Math.round(sideLoop.juice.coyoteRemaining * 1000)}ms · STOMP x${Math.max(1, sideLoop.stompStreak)}`,
    } : null;

    renderer.render(dt, {
      sliceId: activeSliceIdx,
      checksum: blood.checksum(),
      focusIdx: activeLoop ? -1 : blood.focusIdx(),
      units: viewUnits,
      projectiles: viewProjs,
      lasers: viewLasers,
      extraBlocks: activeLoop ? activeLoop.extraBlocks : null,
      firstPersonCam: activeSliceIdx === 3 ? fpsLoop.firstPersonCam : null,
      loopHud,
      orderPings,
      airstrikeMarker,
      guide: activeSliceIdx === 1 ? levelOverlay.update(units[0], nearestFoe(units[0]), TANK_RADIUS) : null,
      particleSnap,
      box: activeSliceIdx === 0 ? boxDrag : null,
    }, rawDtMs);

    aimGate.hidden = !(fpsWaiting() && fpsScreenOpen());
    if (mouseLook.playing && !fpsScreenOpen()) mouseLook.stop();
    if (wasPlaying !== studioReplay.playing) {
      wasPlaying = studioReplay.playing;
      studioUI.render();
    }
    studioUI.updateTelemetry(now);
    updateHudDom();
    studioInput.endFrame();
    requestAnimationFrame(frame);
  }

  const nearestFoe = (hero) => {
    let best = null, bestD = Infinity;
    if (!hero || !hero.alive) return null;
    for (const u of units) {
      const d = u.alive && u.team !== hero.team ? Math.hypot(u.x - hero.x, u.z - hero.z) : Infinity;
      if (d < bestD) { bestD = d; best = u; }
    }
    return best;
  };
  // Coming back to the tab isn't a slow frame
  document.addEventListener('visibilitychange', () => renderer.health.skip());
  renderer.health.reset();
  requestAnimationFrame(frame);
  bootLoader.finish('ARTERY WORKBENCH LOCKED · 60 FPS');
}

boot().catch((err) => {
  console.error('Artery boot failed:', err);
  const msg = document.getElementById('loader-msg');
  if (msg) msg.textContent = `Boot error: ${err.message}`;
});
