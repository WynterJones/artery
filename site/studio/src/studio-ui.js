// Artery Studio — 8-Pipeline Interactive Engine Workbench UI (`studio-ui.js`)
// Restyled from Snow foundations:
//   <!-- snow:kpi-telemetry-strip -->
//   <!-- snow:structured-detail-panel -->

import { ARTERY_ARMORY_UPGRADES, ARTERY_MEDALS, fnv1aHex } from './artery-systems.js?v=9a2c22ac11';
import { VOICE_FX_PROFILES } from './artery-dialogue.js?v=9a2c22ac11';
import { ARTERY_MUSIC_MODES } from './artery-music.js?v=9a2c22ac11';
import { renderQrSvg, generateRoomCode } from './artery-net.js?v=9a2c22ac11';
import { ArteryBootCards } from './artery-boot-cards.js?v=9a2c22ac11';
import { keyLabel } from './artery-actions.js?v=9a2c22ac11';

const escapeHtml = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const ICONS = {
  close:    `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>`,
  play:     `<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="6 4 20 12 6 20 6 4"/></svg>`,
  sliders:  `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="4" x2="4" y1="21" y2="14"/><line x1="4" x2="4" y1="10" y2="3"/><line x1="12" x2="12" y1="21" y2="12"/><line x1="12" x2="12" y1="8" y2="3"/><line x1="20" x2="20" y1="21" y2="16"/><line x1="20" x2="20" y1="12" y2="3"/><line x1="2" x2="6" y1="14" y2="14"/><line x1="10" x2="14" y1="8" y2="8"/><line x1="18" x2="22" y1="16" y2="16"/></svg>`,
  shaders:  `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 3v18"/><path d="M12 8l6.5 6.5"/><path d="M12 13l4.5 4.5"/></svg>`,
  lighting: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg>`,
  fx:       `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/></svg>`,
  models:   `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/></svg>`,
  audio:    `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 10v3"/><path d="M6 6v11"/><path d="M10 3v18"/><path d="M14 8v7"/><path d="M18 5v13"/><path d="M22 10v3"/></svg>`,
  dialogue: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/><path d="M8 9h8"/><path d="M8 13h5"/></svg>`,
  systems:  `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2 4 5v6.09c0 5.05 3.41 9.76 8 10.91 4.59-1.15 8-5.86 8-10.91V5l-8-3Z"/><path d="m9 12 2 2 4-4"/></svg>`,
  slices:   `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>`,
};

const TAB_DEFS = [
  { id: 'shaders',  label: 'Shaders', icon: ICONS.shaders },
  { id: 'lighting', label: 'Light',   icon: ICONS.lighting },
  { id: 'fx',       label: 'FX',      icon: ICONS.fx },
  { id: 'models',   label: 'Models',  icon: ICONS.models },
  { id: 'audio',    label: 'Audio',   icon: ICONS.audio },
  { id: 'dialogue', label: 'Dialog',  icon: ICONS.dialogue },
  { id: 'systems',  label: 'Systems', icon: ICONS.systems },
  { id: 'slices',   label: 'Slices',  icon: ICONS.slices },
];

const DSP_PILLS = [
  ['auto',          'Auto'],
  ['field_radio',   'VHF'],
  ['tank_intercom', 'Tank'],
  ['abyssal_demon', 'Demon'],
  ['occult_echo',   'Coven'],
  ['clean_studio',  'Clean'],
];

export function mountArteryStudioUI({
  pipeline,
  getBlood,
  getActiveSlice,
  getAudio,
  getMusic,
  getDialogue,
  getInput,
  getNet,
  getReplay,
  getSession,
  getOverlay,
  getHealth,
  systems,
  onPersistSettings,
  onSelectSlice,
  onTriggerFx,
  onTriggerDialogue,
  onSyncVfxTunables,
  onLayoutChange,
}) {
  const root = document.createElement('div');
  root.id = 'artery-ui-root';
  root.innerHTML = `
    <!-- snow:kpi-telemetry-strip -->
    <section id="fps-hud" aria-label="Live Engine Telemetry">
      <div class="fps-metrics">
        <span id="fps-val">60 FPS</span>
        <span id="fps-ms">16.7 ms</span>
      </div>
      <canvas id="fps-spark" width="88" height="20" aria-hidden="true"></canvas>
    </section>

    <button id="studio-toggle-btn" type="button" aria-expanded="true" aria-controls="studio-drawer" title="Toggle Artery Studio (\\)">
      ${ICONS.sliders}
      <span>Studio</span>
    </button>

    <div id="split-handle" class="hidden" title="Drag left or right to compare Baseline vs Active Shader">
      <div class="split-tag left">BASELINE</div>
      <div class="split-knob">⇆</div>
      <div class="split-tag right" id="split-right-label">PS2 GOLDEN ERA</div>
    </div>

    <!-- snow:structured-detail-panel -->
    <aside id="studio-drawer" aria-label="Artery Engine Studio">
      <div class="sd-head">
        <div class="sd-head-titles">
          <strong id="sd-head-title">SHADERS &amp; 3D LUTS</strong>
          <small id="sd-summary">01 · PS2 Golden Era</small>
        </div>
        <button id="sd-close" type="button" aria-label="Collapse Studio Workbench (\\)">${ICONS.close}</button>
      </div>

      <div class="sd-body">
        <div class="sd-tabs" role="tablist" aria-label="Engine Pipelines">
          ${TAB_DEFS.map((t, i) => `
            <button type="button" role="tab" id="tab-${t.id}" data-tab="${t.id}" aria-selected="${i === 0 ? 'true' : 'false'}" class="${i === 0 ? 'active' : ''}">
              ${t.icon}
              <span>${t.label}</span>
            </button>
          `).join('')}
        </div>

        <div id="sd-tabpanel" role="tabpanel" aria-labelledby="tab-shaders">
          <div id="sd-subbar" class="sd-toolbar"></div>
          <div id="sd-list" class="sd-list"></div>
          <div id="sd-detail" class="sd-detail"></div>
          <div id="sd-json-fallback" class="sd-json-box" hidden>
            <label for="sd-json-ta">Preset JSON (Cmd/Ctrl+C)</label>
            <textarea id="sd-json-ta" readonly rows="3"></textarea>
          </div>
          <div class="sd-foot">
            <button type="button" id="sd-prev">◀ Prev</button>
            <button type="button" id="sd-export">Copy Preset JSON</button>
            <button type="button" id="sd-next">Next ▶</button>
          </div>
        </div>
      </div>

      <div class="sd-stats-foot" id="fps-meta" aria-live="off">
        <span class="st-pts" id="st-pts">0 pts</span>
        <span>·</span>
        <span class="st-drw" id="st-drw">0 draws</span>
        <span>·</span>
        <span class="st-tri" id="st-tri">0.0k tris</span>
        <span>·</span>
        <span class="st-res" id="st-res">0.78x</span>
      </div>
    </aside>

    <dialog id="sd-reset-save-dlg" class="sd-confirm-dlg" closedby="any" aria-labelledby="sd-reset-save-title">
      <h1 id="sd-reset-save-title">Reset Artery Studio save?</h1>
      <p>Clears Commander XP, Armory Tech Tiers, Combat Service Records, and Auto-Save flags back to factory defaults.</p>
      <form method="dialog" class="sd-confirm-actions">
        <button type="submit" value="cancel" autofocus>Cancel</button>
        <button type="submit" value="reset" class="sd-danger-btn">Reset Save</button>
      </form>
    </dialog>
  `;
  document.body.appendChild(root);

  let activeTab = 'shaders';
  let drawerOpen = window.innerWidth >= 900;
  let activeAudioId = 'sfx_cannon';
  let activeDialogueId = 'dlg_overpass';
  let activeSystemsView = 'profiles';
  let activeProfileId = 'vance';
  let activeUpgradeId = 'sabot_90mm';
  let savePulseUntil = 0;
  // Only a stored save says SAVED. A refused one stays on screen until it goes through.
  const saveLabel = (nowMs) => {
    if (['failed', 'unavailable', 'locked'].includes(systems?.save?.status)) return { cls: 'is-failed', text: 'NOT SAVED' };
    return nowMs < savePulseUntil ? { cls: 'is-saving', text: 'SAVED ●' } : { cls: '', text: 'AUTOSAVE' };
  };
  const replayNote = (rep) => {
    if (!rep) return '';
    if (rep.lastError) return rep.lastError;
    if (rep.recording) return `Recording this battle from seed ${rep.seed}`;
    if (rep.playing) return `Playing seed ${rep.seed}. Your controls are off until it ends.`;
    if (rep.checksumOk !== null) return rep.checksumOk ? 'It ended exactly the way it was recorded' : 'It ended differently from the recording';
    return rep.events.length ? `${rep.events.filter((e) => e[1] !== '_end').length} commands over ${(rep.finalTick / rep.hz).toFixed(1)} seconds` : 'Record a battle in slice 1 or 2, then share it as text';
  };
  let rebindNote = '', rebinding = '';

  const $ = (s) => root.querySelector(s);
  const subbarEl = $('#sd-subbar');
  const listEl = $('#sd-list');
  const detailEl = $('#sd-detail');
  const drawerEl = $('#studio-drawer');
  const splitHandle = $('#split-handle');
  const jsonBoxEl = $('#sd-json-fallback');
  const jsonTaEl = $('#sd-json-ta');
  const sparkCtx = $('#fps-spark').getContext('2d');

  function notifyLayout() {
    if (onLayoutChange) onLayoutChange();
  }

  function syncRangeTrack(input) {
    const min = parseFloat(input.min || '0');
    const max = parseFloat(input.max || '100');
    const val = parseFloat(input.value || '0');
    const pct = Math.max(0, Math.min(100, ((val - min) / Math.max(1e-6, max - min)) * 100));
    input.style.setProperty('--slider-pct', `${pct.toFixed(1)}%`);
  }

  function wireSliders(container) {
    container.querySelectorAll('input[type="range"]').forEach((inp) => {
      syncRangeTrack(inp);
      inp.addEventListener('input', () => syncRangeTrack(inp));
      // Blur range sliders after drag release so WASD tank driving & studio hotkeys respond immediately
      inp.addEventListener('pointerup', () => inp.blur());
    });
  }

  function playSelectedAudio() {
    const a = pipeline.audios.find((x) => x.id === activeAudioId) || pipeline.audios[1];
    const aud = getAudio();
    if (aud) {
      const ao = pipeline.audioOpts;
      aud.playStudioPreview(a.cue, {
        volume: ao.volume,
        rate: ao.pitch,
        pan: ao.pan,
        loop: ao.loop,
      });
    }
  }

  function cycleActivePreset(delta) {
    if (activeTab === 'shaders') {
      pipeline.setShaderIndex(pipeline.shaderIdx + delta);
    } else if (activeTab === 'lighting') {
      pipeline.setLightingIndex(pipeline.lightingIdx + delta);
    } else if (activeTab === 'fx') {
      const n = pipeline.fxList.length;
      pipeline.activeFxIdx = ((pipeline.activeFxIdx + delta) % n + n) % n;
      const fx = pipeline.fxList[pipeline.activeFxIdx];
      if (onTriggerFx) onTriggerFx(fx, false);
    } else if (activeTab === 'models') {
      const list = pipeline.models;
      const cur = Math.max(0, list.findIndex((m) => m.id === pipeline.inspectedModelId));
      const next = list[((cur + delta) % list.length + list.length) % list.length];
      pipeline.inspectedModelId = next.id;
      notifyLayout();
    } else if (activeTab === 'audio') {
      const list = pipeline.audios;
      const cur = Math.max(0, list.findIndex((a) => a.id === activeAudioId));
      activeAudioId = list[((cur + delta) % list.length + list.length) % list.length].id;
      playSelectedAudio();
    } else if (activeTab === 'dialogue') {
      const list = pipeline.dialogues;
      const cur = Math.max(0, list.findIndex((d) => d.id === activeDialogueId));
      const next = list[((cur + delta) % list.length + list.length) % list.length];
      activeDialogueId = next.id;
      if (onTriggerDialogue) onTriggerDialogue(next);
    } else if (activeTab === 'systems') {
      if (activeSystemsView === 'profiles' && systems?.profiles) {
        const list = systems.profiles.listAll();
        const cur = Math.max(0, list.findIndex((p) => p.id === activeProfileId));
        activeProfileId = list[((cur + delta) % list.length + list.length) % list.length].id;
      } else if (activeSystemsView === 'armory') {
        const cur = Math.max(0, ARTERY_ARMORY_UPGRADES.findIndex((u) => u.id === activeUpgradeId));
        activeUpgradeId = ARTERY_ARMORY_UPGRADES[((cur + delta) % ARTERY_ARMORY_UPGRADES.length + ARTERY_ARMORY_UPGRADES.length) % ARTERY_ARMORY_UPGRADES.length].id;
      }
    } else if (activeTab === 'slices') {
      const curSlice = getActiveSlice ? getActiveSlice() : (getBlood() ? getBlood().sliceId : 0);
      const nextIdx = ((curSlice + delta) % pipeline.slices.length + pipeline.slices.length) % pipeline.slices.length;
      pipeline.inspectedModelId = null;
      onSelectSlice(nextIdx);
    }
    render();
  }

  function getHeaderInfo() {
    if (activeTab === 'shaders') {
      const s = pipeline.getActiveShader();
      return ['SHADERS & 3D LUTS', `${s.code} · ${s.name}`];
    }
    if (activeTab === 'lighting') {
      const l = pipeline.getActiveLighting();
      return ['LIGHT & ATMOSPHERE', `${l.code} · ${l.name}`];
    }
    if (activeTab === 'fx') {
      const f = pipeline.fxList[pipeline.activeFxIdx] || pipeline.fxList[0];
      return ['8K PARTICLE SOLVER', `${f.code} · ${f.name}`];
    }
    if (activeTab === 'models') {
      const m = pipeline.models.find((x) => x.id === pipeline.inspectedModelId);
      return ['3D LOOK-DEV STUDIO', m ? `${m.code} · ${m.name}` : 'Live Slice Viewport'];
    }
    if (activeTab === 'audio') {
      const a = pipeline.audios.find((x) => x.id === activeAudioId) || pipeline.audios[0];
      return ['STUDIO FOLEY & SPATIAL', `${a.code} · ${a.name}`];
    }
    if (activeTab === 'dialogue') {
      const d = pipeline.dialogues.find((x) => x.id === activeDialogueId) || pipeline.dialogues[0];
      return ['VOICED CODEC & DSP', `${d.code} · ${d.name}`];
    }
    if (activeTab === 'systems') {
      const rank = systems?.progression?.getCurrentRank();
      const stars = systems?.progression?.getAvailableStars() ?? 0;
      return ['PROFILES & AUTOSAVE', rank ? `${rank.code} · ${rank.title} · ★${stars}` : 'Roster · Ranks · Save'];
    }
    const curSlice = getActiveSlice ? getActiveSlice() : (getBlood() ? getBlood().sliceId : 0);
    const s = pipeline.slices.find((x) => x.sliceIdx === curSlice) || pipeline.slices[0];
    return ['GAME VERTICAL SLICES', `${s.code} · ${s.name}`];
  }

  function renderSubbar() {
    if (activeTab === 'shaders') {
      subbarEl.innerHTML = `
        <span class="sd-subnote">10 Post-Process &amp; 3D LUT Passes</span>
        <button type="button" id="sd-wipe-btn" class="${pipeline.splitEnabled ? 'active' : ''}">A/B Wipe (C)</button>
      `;
      $('#sd-wipe-btn').addEventListener('click', () => {
        pipeline.splitEnabled = !pipeline.splitEnabled;
        render();
      });
    } else if (activeTab === 'lighting') {
      subbarEl.innerHTML = `
        <span class="sd-subnote">Sun, Sky Ray, Horizon Haze &amp; Fire</span>
        <button type="button" id="sd-reset-lgt-top">Reset Rig</button>
      `;
      $('#sd-reset-lgt-top').addEventListener('click', () => {
        pipeline.resetActiveLightOverrides();
        render();
      });
    } else if (activeTab === 'fx') {
      subbarEl.innerHTML = `
        <span class="sd-subnote" id="sd-fx-count">${pipeline.frameStats.particles.toLocaleString()} / 8,192 pts</span>
        <div class="sd-filters">
          <button type="button" id="sd-auto-fx" class="${pipeline.fxAutoRepeat ? 'active' : ''}">Auto</button>
          <button type="button" id="sd-spawn-fx" class="active">Spawn (F)</button>
        </div>
      `;
      $('#sd-auto-fx').addEventListener('click', () => {
        pipeline.fxAutoRepeat = !pipeline.fxAutoRepeat;
        render();
      });
      $('#sd-spawn-fx').addEventListener('click', () => {
        const fx = pipeline.fxList[pipeline.activeFxIdx] || pipeline.fxList[0];
        if (onTriggerFx) onTriggerFx(fx, false);
      });
    } else if (activeTab === 'models') {
      const modes = [['0', 'Lit'], ['1', 'Wire'], ['2', 'Normals'], ['3', 'Clay']];
      subbarEl.innerHTML = `
        <div class="sd-filters" role="group" aria-label="Mesh Shading Mode">
          ${modes.map(([m, lbl]) => `<button type="button" data-md="${m}" class="${pipeline.meshDebugMode === Number(m) ? 'active' : ''}">${lbl}</button>`).join('')}
        </div>
        <div class="sd-filters">
          <button type="button" id="sd-crowd-btn" class="${pipeline.crowdBenchmarkEnabled ? 'active' : ''}" title="200-Unit Hardware-Instanced Skinned Crowd Benchmark">200x</button>
          <button type="button" id="sd-exit-tt" class="${pipeline.inspectedModelId ? 'active' : ''}">${pipeline.inspectedModelId ? 'Slice' : 'Stage'}</button>
        </div>
      `;
      subbarEl.querySelectorAll('[data-md]').forEach((b) => {
        b.addEventListener('click', () => {
          if (!pipeline.inspectedModelId) pipeline.inspectedModelId = pipeline.models[1].id;
          pipeline.crowdBenchmarkEnabled = false;
          pipeline.meshDebugMode = Number(b.dataset.md);
          notifyLayout();
          render();
        });
      });
      $('#sd-crowd-btn').addEventListener('click', () => {
        pipeline.crowdBenchmarkEnabled = !pipeline.crowdBenchmarkEnabled;
        if (pipeline.crowdBenchmarkEnabled) {
          pipeline.inspectedModelId = null;
          pipeline.meshDebugMode = 0;
        }
        notifyLayout();
        render();
      });
      $('#sd-exit-tt').addEventListener('click', () => {
        if (pipeline.inspectedModelId) {
          pipeline.inspectedModelId = null;
          pipeline.meshDebugMode = 0;
        } else {
          pipeline.crowdBenchmarkEnabled = false;
          pipeline.inspectedModelId = pipeline.models[1].id;
        }
        notifyLayout();
        render();
      });
    } else if (activeTab === 'audio') {
      const aud = getAudio();
      const mus = getMusic ? getMusic() : null;
      const ambOn = aud ? aud.ambienceEnabled : true;
      const musOn = mus ? mus.enabled : true;
      subbarEl.innerHTML = `
        <div class="sd-filters">
          <button type="button" id="sd-aud-mus" class="${musOn ? 'active' : ''}">${musOn ? '3-Stem On' : '3-Stem Off'}</button>
          <button type="button" id="sd-aud-amb" class="${ambOn ? 'active' : ''}">${ambOn ? 'Amb On' : 'Amb Off'}</button>
          <button type="button" id="sd-aud-loop" class="${pipeline.audioOpts.loop ? 'active' : ''}">Loop</button>
        </div>
        <button type="button" id="sd-aud-play" class="active">Play</button>
      `;
      $('#sd-aud-mus').addEventListener('click', () => {
        const curAud = getAudio();
        if (curAud) curAud.unlock();
        const m = getMusic ? getMusic() : null;
        if (m) m.toggle();
        render();
      });
      $('#sd-aud-amb').addEventListener('click', () => {
        const curAud = getAudio();
        if (curAud) {
          curAud.unlock();
          curAud.setAmbienceEnabled(!curAud.ambienceEnabled);
        }
        render();
      });
      $('#sd-aud-loop').addEventListener('click', () => {
        pipeline.audioOpts.loop = !pipeline.audioOpts.loop;
        const curAud = getAudio();
        if (!pipeline.audioOpts.loop && curAud) curAud.stopPreviewLoop();
        else if (pipeline.audioOpts.loop) playSelectedAudio();
        render();
      });
      $('#sd-aud-play').addEventListener('click', () => playSelectedAudio());
    } else if (activeTab === 'dialogue') {
      subbarEl.innerHTML = `
        <span class="sd-subnote">Actor VO + Real-Time WebAudio DSP</span>
        <button type="button" id="sd-play-dlg" class="active">Launch</button>
      `;
      $('#sd-play-dlg').addEventListener('click', () => {
        const d = pipeline.dialogues.find((x) => x.id === activeDialogueId) || pipeline.dialogues[0];
        if (window.innerWidth < 900 && d.kind === 'scene') {
          drawerOpen = false;
          notifyLayout();
          render();
        }
        if (onTriggerDialogue) onTriggerDialogue(d);
      });
    } else if (activeTab === 'systems') {
      const views = [['profiles', 'Profiles'], ['armory', 'Armory'], ['input', 'Input'], ['net', 'Net/QR'], ['save', 'Save']];
      const pill = saveLabel(performance.now());
      subbarEl.innerHTML = `
        <div class="sd-filters" role="group" aria-label="Game Systems">
          ${views.map(([v, lbl]) => `<button type="button" data-sysv="${v}" class="${activeSystemsView === v ? 'active' : ''}">${lbl}</button>`).join('')}
        </div>
        <span id="sd-save-pill" class="sd-save-pill ${pill.cls}">${pill.text}</span>
      `;
      subbarEl.querySelectorAll('[data-sysv]').forEach((b) => {
        b.addEventListener('click', () => {
          activeSystemsView = b.dataset.sysv;
          render();
        });
      });
    } else {
      const p = pipeline.simOpts.paused;
      subbarEl.innerHTML = `
        <span class="sd-subnote">60 Hz Q16.16 Deterministic Sim</span>
        <div class="sd-filters">
          <button type="button" id="sd-sim-pause" class="${p ? 'active' : ''}">${p ? 'Resume' : 'Pause'}</button>
          <button type="button" id="sd-sim-step" title="Advance 1 deterministic 60 Hz frame">+1 Tick</button>
        </div>
      `;
      $('#sd-sim-pause').addEventListener('click', () => {
        pipeline.simOpts.paused = !pipeline.simOpts.paused;
        render();
      });
      $('#sd-sim-step').addEventListener('click', () => {
        pipeline.simOpts.paused = true;
        pipeline.simOpts.stepOnce++;
        render();
      });
    }
  }

  function makePresetButton(codeHtml, name, subtitle, isActive, onClick) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `sd-item${isActive ? ' active' : ''}`;
    btn.innerHTML = `
      <span class="sd-item-title"><span class="sd-code">${codeHtml}</span><b>${name}</b></span>
      <small>${subtitle}</small>
    `;
    btn.addEventListener('click', onClick);
    listEl.appendChild(btn);
  }

  function renderList() {
    listEl.innerHTML = '';
    if (activeTab === 'shaders') {
      const cur = pipeline.getActiveShader();
      pipeline.shaders.forEach((p, idx) => {
        makePresetButton(p.code, p.name, p.tag, p.id === cur.id, () => {
          pipeline.setShaderIndex(idx);
          if (onPersistSettings) onPersistSettings('shader');
          render();
        });
      });
    } else if (activeTab === 'lighting') {
      const cur = pipeline.getActiveLighting();
      pipeline.lightings.forEach((l, idx) => {
        makePresetButton(l.code, l.name, l.tag, l.id === cur.id, () => {
          pipeline.setLightingIndex(idx);
          if (onPersistSettings) onPersistSettings('lighting');
          render();
        });
      });
    } else if (activeTab === 'fx') {
      pipeline.fxList.forEach((fx, idx) => {
        makePresetButton(fx.code, fx.name, fx.tag, pipeline.activeFxIdx === idx, () => {
          pipeline.activeFxIdx = idx;
          pipeline.inspectedModelId = null;
          if (onTriggerFx) onTriggerFx(fx, false);
          notifyLayout();
          render();
        });
      });
    } else if (activeTab === 'models') {
      pipeline.models.forEach((m) => {
        makePresetButton(
          m.code,
          m.name,
          `${m.tris} tris · ${m.size}`,
          pipeline.inspectedModelId === m.id,
          () => {
            const nextId = pipeline.inspectedModelId === m.id ? null : m.id;
            pipeline.inspectedModelId = nextId;
            if (nextId && m.animModes.length > 0) {
              const valid = m.animModes.some(([st]) => st === pipeline.turntable.animState);
              if (!valid) pipeline.turntable.animState = m.animModes[1]?.[0] ?? m.animModes[0][0];
            }
            notifyLayout();
            render();
          },
        );
      });
    } else if (activeTab === 'audio') {
      pipeline.audios.forEach((a) => {
        makePresetButton(ICONS.play, a.name, a.tag, activeAudioId === a.id, () => {
          activeAudioId = a.id;
          playSelectedAudio();
          render();
        });
      });
    } else if (activeTab === 'dialogue') {
      pipeline.dialogues.forEach((d) => {
        makePresetButton(d.code, d.name, d.tag, activeDialogueId === d.id, () => {
          activeDialogueId = d.id;
          pipeline.inspectedModelId = null;
          if (window.innerWidth < 900 && d.kind === 'scene') {
            drawerOpen = false;
          }
          notifyLayout();
          if (onTriggerDialogue) onTriggerDialogue(d);
          render();
        });
      });
    } else if (activeTab === 'systems' && systems) {
      if (activeSystemsView === 'profiles') {
        systems.profiles.listAll().forEach((p) => {
          const sr = systems.profiles.getServiceRecord(p);
          makePresetButton(
            p.code,
            p.name,
            `${p.factionLabel} · ${p.dspLabel} · ${sr.veterancy}`,
            activeProfileId === p.id,
            () => {
              activeProfileId = p.id;
              render();
            },
          );
        });
      } else if (activeSystemsView === 'armory') {
        ARTERY_ARMORY_UPGRADES.forEach((up) => {
          const tier = systems.progression.getUpgradeTier(up.id);
          const nextCost = tier < up.maxTier ? `★${up.costs[tier]}` : 'MAX';
          const tierTag = tier > 0 ? up.perTierLabel[tier - 1] : up.perTierLabel[0];
          makePresetButton(
            `${tier}/${up.maxTier}`,
            up.name,
            `${tierTag} · Next: ${nextCost}`,
            activeUpgradeId === up.id,
            () => {
              activeUpgradeId = up.id;
              render();
            },
          );
        });
      } else if (activeSystemsView === 'input') {
        const inp = getInput ? getInput() : null;
        const dev = inp ? inp.device.toUpperCase() : 'KEYBOARD';
        const gpTitle = inp && inp.gamepadConnected ? inp.gamepadName : 'Keyboard & Mouse Ready';
        makePresetButton('IN', `Active: ${dev}`, gpTitle, true, () => {});
        // The controls of whichever game is open
        const names = { confirm: 'Confirm / Fire', ability: 'Airstrike / Salvo', boost: 'Nitro / Attack-Move', camera: 'Camera Toggle', reset: 'Start Over' };
        const rows = !inp ? [] : getActiveSlice() === 3
          ? inp.actions.names.filter((n) => inp.keymap[n]).map((n) => [n, inp.actions.actions[n].label])
          : Object.entries(names);
        for (const [act, label] of rows) {
          makePresetButton(inp.getGlyph(act), label, 'Click to rebind key', rebinding === act, () => {
            rebinding = act;
            rebindNote = `Press a key for ${label}, or Esc to keep ${keyLabel(inp.keymap[act])}`;
            inp.beginRebind(act, (code, cancelled, conflict) => {
              const owner = conflict && ({ move: 'moving', browser: 'the browser' }[conflict] || names[conflict] || inp.actions.actions[conflict]?.label || conflict);
              rebinding = '';
              rebindNote = cancelled ? '' : conflict ? `${owner} already has that key. ${label} is still ${keyLabel(code)}.` : `${label} is now ${keyLabel(code)}`;
              if (conflict === 'move' || conflict === 'browser') rebindNote = `That key is for ${owner}. ${label} is still ${keyLabel(code)}.`;
              render();
            });
            render();
          });
        }
      } else if (activeSystemsView === 'net') {
        const net = getNet ? getNet() : null;
        const rep = getReplay ? getReplay() : null;
        const code = net && net.roomCode ? net.roomCode : 'OFFLINE';
        const peers = net ? net.peerCount : 1;
        makePresetButton('P2P', `Room: ${code}`, net && net.connected ? `${peers} Peer(s) · ${net.transport} · Desync ${net.desyncCount}` : 'Host or join a 4-letter lockstep room', Boolean(net && net.connected), () => {
          if (!net) return;
          if (net.connected) net.leave();
          else net.join(generateRoomCode(4));
          render();
        });
        const evCnt = rep ? rep.events.length : 0;
        const repLabel = rep && rep.recording ? 'RECORDING…' : (rep && rep.playing ? 'PLAYING REPLAY…' : `Replay Buffer (${evCnt} cmds)`);
        const chkTxt = rep && rep.checksumOk === true ? ' · HASH VERIFIED' : (rep && rep.checksumOk === false ? ' · MISMATCH' : '');
        makePresetButton('RPL', repLabel, `Deterministic Base64URL input log${chkTxt}`, Boolean(rep && (rep.recording || rep.playing)), () => {});
      } else {
        const rank = systems.progression.getCurrentRank();
        const prog = systems.progression;
        const rec = systems.save.state.records;
        makePresetButton('V1', `${rank.code} · ${rank.title}`, `${prog.prog.xp} XP · ★${prog.getAvailableStars()} War Stars · ${prog.prog.medals.length}/${ARTERY_MEDALS.length} Medals`, true, () => {});
        ARTERY_MEDALS.forEach((m) => {
          const unlocked = prog.prog.medals.includes(m.id);
          makePresetButton(
            unlocked ? '★' : m.code,
            m.name,
            `${unlocked ? 'UNLOCKED' : 'LOCKED'} (+★${m.stars}) · ${m.desc}`,
            unlocked,
            () => {},
          );
        });
        void rec;
      }
    } else if (activeTab === 'slices') {
      const curSlice = getActiveSlice ? getActiveSlice() : (getBlood() ? getBlood().sliceId : 0);
      pipeline.slices.forEach((s) => {
        const isCur = curSlice === s.sliceIdx && !pipeline.inspectedModelId;
        makePresetButton(s.code, s.name, `${s.genre} · ${s.tag}`, isCur, () => {
          pipeline.inspectedModelId = null;
          onSelectSlice(s.sliceIdx);
          notifyLayout();
          render();
        });
      });
    }
  }

  function renderDetail() {
    if (activeTab === 'shaders') {
      const cfg = pipeline.getActiveShader();
      detailEl.innerHTML = `
        <div class="sd-sliders">
          <div class="sd-slider-head">
            <span>PARAMETERS · <b>${cfg.name}</b></span>
            <button type="button" id="sd-reset-ov">Reset</button>
          </div>
          <label for="sl-mix"><span>Effect Mix</span><input id="sl-mix" name="mix" type="range" min="0" max="1.4" step="0.05" value="${cfg.mix}"><b id="sv-mix">${Math.round(cfg.mix*100)}%</b></label>
          <label for="sl-bloom"><span>Bloom Glow</span><input id="sl-bloom" name="bloom" type="range" min="0" max="2.0" step="0.05" value="${cfg.bloom}"><b id="sv-bloom">${Math.round(cfg.bloom*100)}%</b></label>
          <label for="sl-grit"><span>Ink / Grit</span><input id="sl-grit" name="grit" type="range" min="0" max="2.0" step="0.05" value="${cfg.grit}"><b id="sv-grit">${Math.round(cfg.grit*100)}%</b></label>
          <label for="sl-res"><span>Render Scale</span><input id="sl-res" name="resScale" type="range" min="0.30" max="1.00" step="0.02" value="${cfg.resScale}"><b id="sv-res">${cfg.resScale.toFixed(2)}x</b></label>
        </div>
      `;
      $('#sd-reset-ov').addEventListener('click', () => { pipeline.resetActiveOverrides(); render(); });
      for (const [id, key, fmt] of [
        ['#sl-mix',   'mix',      (v) => `${Math.round(v*100)}%`],
        ['#sl-bloom', 'bloom',    (v) => `${Math.round(v*100)}%`],
        ['#sl-grit',  'grit',     (v) => `${Math.round(v*100)}%`],
        ['#sl-res',   'resScale', (v) => `${v.toFixed(2)}x`],
      ]) {
        $(id).addEventListener('input', (e) => {
          const val = parseFloat(e.target.value);
          pipeline.setOverride(key, val);
          e.target.nextElementSibling.textContent = fmt(val);
        });
      }
      wireSliders(detailEl);
    } else if (activeTab === 'lighting') {
      const l = pipeline.getActiveLighting();
      detailEl.innerHTML = `
        <div class="sd-sliders">
          <div class="sd-slider-head">
            <span>ATMOSPHERE · <b>${l.name}</b></span>
            <button type="button" id="sd-reset-lgt">Reset</button>
          </div>
          <label for="sl-laz"><span>Sun Angle</span><input id="sl-laz" name="sunAzimuth" type="range" min="-180" max="180" step="2" value="${l.sunAzimuth}"><b>${l.sunAzimuth}°</b></label>
          <label for="sl-lel"><span>Sun Height</span><input id="sl-lel" name="sunElevation" type="range" min="12" max="84" step="1" value="${l.sunElevation}"><b>${l.sunElevation}°</b></label>
          <label for="sl-lint"><span>Key Power</span><input id="sl-lint" name="sunIntensity" type="range" min="0.25" max="2.00" step="0.05" value="${l.sunIntensity}"><b>${Math.round(l.sunIntensity*100)}%</b></label>
          <label for="sl-lfog"><span>Fog Haze</span><input id="sl-lfog" name="fogDensity" type="range" min="0.0" max="1.8" step="0.05" value="${l.fogDensity}"><b>${Math.round(l.fogDensity*100)}%</b></label>
          <label for="sl-lfire"><span>Fire Light</span><input id="sl-lfire" name="fireInt" type="range" min="0.0" max="2.4" step="0.05" value="${l.fireInt}"><b>${Math.round(l.fireInt*100)}%</b></label>
        </div>
      `;
      $('#sd-reset-lgt').addEventListener('click', () => { pipeline.resetActiveLightOverrides(); render(); });
      for (const [id, key, fmt] of [
        ['#sl-laz',   'sunAzimuth',   (v) => `${Math.round(v)}°`],
        ['#sl-lel',   'sunElevation', (v) => `${Math.round(v)}°`],
        ['#sl-lint',  'sunIntensity', (v) => `${Math.round(v*100)}%`],
        ['#sl-lfog',  'fogDensity',   (v) => `${Math.round(v*100)}%`],
        ['#sl-lfire', 'fireInt',      (v) => `${Math.round(v*100)}%`],
      ]) {
        $(id).addEventListener('input', (e) => {
          const val = parseFloat(e.target.value);
          pipeline.setLightOverride(key, val);
          e.target.nextElementSibling.textContent = fmt(val);
        });
      }
      wireSliders(detailEl);
    } else if (activeTab === 'fx') {
      const vt = pipeline.vfxTunables;
      const fx = pipeline.fxList[pipeline.activeFxIdx] || pipeline.fxList[0];
      detailEl.innerHTML = `
        <div class="sd-sliders">
          <div class="sd-slider-head">
            <span>SOLVER · <b>${fx.name}</b></span>
            <button type="button" id="sd-reset-vfx">Reset</button>
          </div>
          <label for="sl-vfire"><span>Fire &amp; Heat</span><input id="sl-vfire" name="fire" type="range" min="0" max="2.0" step="0.05" value="${vt.fire}"><b>${Math.round(vt.fire*100)}%</b></label>
          <label for="sl-vsmoke"><span>Smoke Mass</span><input id="sl-vsmoke" name="smoke" type="range" min="0" max="2.0" step="0.05" value="${vt.smoke}"><b>${Math.round(vt.smoke*100)}%</b></label>
          <label for="sl-vwind"><span>Curl Wind</span><input id="sl-vwind" name="wind" type="range" min="0" max="2.0" step="0.05" value="${vt.wind}"><b>${Math.round(vt.wind*100)}%</b></label>
          <label for="sl-vash"><span>Cinders</span><input id="sl-vash" name="ash" type="range" min="0" max="2.0" step="0.05" value="${vt.ash}"><b>${Math.round(vt.ash*100)}%</b></label>
        </div>
      `;
      $('#sd-reset-vfx').addEventListener('click', () => {
        pipeline.resetVfxTunables();
        if (onSyncVfxTunables) onSyncVfxTunables();
        render();
      });
      for (const [id, key] of [
        ['#sl-vfire',  'fire'],
        ['#sl-vsmoke', 'smoke'],
        ['#sl-vwind',  'wind'],
        ['#sl-vash',   'ash'],
      ]) {
        $(id).addEventListener('input', (e) => {
          const val = parseFloat(e.target.value);
          pipeline.setVfxTunable(key, val);
          e.target.nextElementSibling.textContent = `${Math.round(val * 100)}%`;
          if (onSyncVfxTunables) onSyncVfxTunables();
        });
      }
      wireSliders(detailEl);
    } else if (activeTab === 'models') {
      const m = pipeline.models.find((x) => x.id === pipeline.inspectedModelId) || pipeline.models[1];
      const tt = pipeline.turntable;
      const animBtns = m.animModes.length > 0 ? `
        <div class="sd-ctrl-row">
          <span class="sd-ctrl-lbl">Pose</span>
          <div class="sd-filters" role="group" aria-label="Character Animation State">
            ${m.animModes.map(([st, lbl]) => `
              <button type="button" data-anim="${st}" class="${tt.animState === st ? 'active' : ''}">${lbl}</button>
            `).join('')}
          </div>
        </div>
      ` : '';

      detailEl.innerHTML = `
        <div class="sd-model-controls">
          ${animBtns}
          <div class="sd-ctrl-row">
            <span class="sd-ctrl-lbl">Stage</span>
            <div class="sd-filters">
              <button type="button" id="sd-tt-grid" class="${tt.stageMode !== 'void' ? 'active' : ''}">Grid Stage</button>
              <button type="button" id="sd-tt-void" class="${tt.stageMode === 'void' ? 'active' : ''}">Dark Void</button>
              <button type="button" id="sd-tt-spin" class="${tt.autoSpin ? 'active' : ''}">${tt.autoSpin ? 'Spin On' : 'Spin Off'}</button>
              <button type="button" id="sd-tt-reset">Reset</button>
            </div>
          </div>
          <div class="sd-sliders">
            <label for="sl-tt-light"><span>Stage Light</span><input id="sl-tt-light" type="range" min="0.45" max="1.80" step="0.05" value="${tt.stageLight}"><b>${Math.round(tt.stageLight*100)}%</b></label>
          </div>
          <dl class="sd-kv">
            <dt>Geometry</dt><dd>${m.tris} tris · ${m.size}</dd>
            <dt>Rigging</dt><dd>${m.tag}</dd>
          </dl>
        </div>
      `;
      detailEl.querySelectorAll('[data-anim]').forEach((b) => {
        b.addEventListener('click', () => {
          if (!pipeline.inspectedModelId) pipeline.inspectedModelId = m.id;
          pipeline.turntable.animState = Number(b.dataset.anim);
          notifyLayout();
          render();
        });
      });
      $('#sd-tt-grid').addEventListener('click', () => {
        pipeline.turntable.stageMode = 'grid';
        render();
      });
      $('#sd-tt-void').addEventListener('click', () => {
        pipeline.turntable.stageMode = 'void';
        render();
      });
      $('#sd-tt-spin').addEventListener('click', () => {
        pipeline.turntable.autoSpin = !pipeline.turntable.autoSpin;
        render();
      });
      $('#sd-tt-reset').addEventListener('click', () => {
        if (!pipeline.inspectedModelId) pipeline.inspectedModelId = m.id;
        pipeline.requestTurntableReset();
        notifyLayout();
        render();
      });
      $('#sl-tt-light').addEventListener('input', (e) => {
        const val = parseFloat(e.target.value);
        pipeline.turntable.stageLight = val;
        e.target.nextElementSibling.textContent = `${Math.round(val * 100)}%`;
      });
      wireSliders(detailEl);
    } else if (activeTab === 'audio') {
      const a = pipeline.audios.find((x) => x.id === activeAudioId) || pipeline.audios[1];
      const ao = pipeline.audioOpts;
      const mus = getMusic ? getMusic() : null;
      const mMode = mus ? mus.mode : 'auto';
      const mTension = mus ? mus.tension : 0.25;
      const panFmt = (v) => (Math.abs(v) < 0.03 ? 'Center' : (v < 0 ? `${Math.round(Math.abs(v)*100)}% L` : `${Math.round(v*100)}% R`));
      detailEl.innerHTML = `
        <div class="sd-model-controls">
          <div class="sd-ctrl-row">
            <span class="sd-ctrl-lbl">Music</span>
            <div class="sd-filters" role="group" aria-label="Adaptive 3-Stem Music Mode">
              ${ARTERY_MUSIC_MODES.map((mm) => `<button type="button" data-mm="${mm.id}" class="${mMode === mm.id ? 'active' : ''}">${mm.id === 'auto' ? 'Auto' : mm.id.charAt(0).toUpperCase() + mm.id.slice(1)}</button>`).join('')}
            </div>
          </div>
          <div class="sd-sliders">
            <label for="sl-mtens"><span>War Tension</span><input id="sl-mtens" type="range" min="0" max="1" step="0.05" value="${mTension}"><b>${Math.round(mTension*100)}%</b></label>
            <label for="sl-apitch"><span>Foley Pitch</span><input id="sl-apitch" type="range" min="0.60" max="1.45" step="0.05" value="${ao.pitch}"><b>${ao.pitch.toFixed(2)}x</b></label>
            <label for="sl-avol"><span>Foley Gain</span><input id="sl-avol" type="range" min="0.10" max="1.00" step="0.05" value="${ao.volume}"><b>${Math.round(ao.volume*100)}%</b></label>
            <label for="sl-apan"><span>Stereo Pan</span><input id="sl-apan" type="range" min="-0.85" max="0.85" step="0.05" value="${ao.pan}"><b>${panFmt(ao.pan)}</b></label>
          </div>
        </div>
        <div class="sd-wave-box">
          <div class="sd-slider-head"><span>MASTER BUS · <b>${a.name}</b></span><span>48 kHz Opus</span></div>
          <canvas id="sd-wave-cv" width="268" height="44"></canvas>
        </div>
      `;
      detailEl.querySelectorAll('[data-mm]').forEach((b) => {
        b.addEventListener('click', () => {
          const curAud = getAudio();
          if (curAud) curAud.unlock();
          const m = getMusic ? getMusic() : null;
          if (m) {
            m.setEnabled(true);
            m.setMode(b.dataset.mm);
          }
          render();
        });
      });
      $('#sl-mtens').addEventListener('input', (e) => {
        const val = parseFloat(e.target.value);
        const m = getMusic ? getMusic() : null;
        if (m) { m.setMode('auto'); m.setTension(val); }
        e.target.nextElementSibling.textContent = `${Math.round(val*100)}%`;
      });
      $('#sl-apitch').addEventListener('input', (e) => {
        ao.pitch = parseFloat(e.target.value);
        e.target.nextElementSibling.textContent = `${ao.pitch.toFixed(2)}x`;
      });
      $('#sl-avol').addEventListener('input', (e) => {
        ao.volume = parseFloat(e.target.value);
        e.target.nextElementSibling.textContent = `${Math.round(ao.volume*100)}%`;
      });
      $('#sl-apan').addEventListener('input', (e) => {
        ao.pan = parseFloat(e.target.value);
        e.target.nextElementSibling.textContent = panFmt(ao.pan);
      });
      wireSliders(detailEl);
      drawLiveAudioOscilloscope();
    } else if (activeTab === 'dialogue') {
      const d = pipeline.dialogues.find((x) => x.id === activeDialogueId) || pipeline.dialogues[0];
      const dlg = getDialogue ? getDialogue() : null;
      const curOvr = dlg ? dlg.voiceFxOverride : 'auto';
      const gritVal = dlg ? dlg.voiceFx.grit : 1.0;
      const spaceVal = dlg ? dlg.voiceFx.space : 1.0;
      const activeProfId = curOvr !== 'auto' ? curOvr : (VOICE_FX_PROFILES[curOvr] ? curOvr : 'field_radio');
      void activeProfId;

      detailEl.innerHTML = `
        <div class="sd-model-controls">
          <div class="sd-ctrl-row">
            <span class="sd-ctrl-lbl">DSP</span>
            <div class="sd-filters" role="group" aria-label="Voice Audio FX Profile">
              ${DSP_PILLS.map(([id, lbl]) => `
                <button type="button" data-vfx="${id}" class="${curOvr === id ? 'active' : ''}">${lbl}</button>
              `).join('')}
            </div>
          </div>
          <div class="sd-sliders">
            <label for="sl-vgrit"><span>Radio Grit</span><input id="sl-vgrit" type="range" min="0.0" max="1.6" step="0.05" value="${gritVal}"><b>${Math.round(gritVal * 100)}%</b></label>
            <label for="sl-vspace"><span>FX Space</span><input id="sl-vspace" type="range" min="0.0" max="1.6" step="0.05" value="${spaceVal}"><b>${Math.round(spaceVal * 100)}%</b></label>
          </div>
          <div class="sd-wave-box">
            <div class="sd-slider-head"><span>VOICE FX BUS · <b>${d.name}</b></span><span>48 kHz Opus</span></div>
            <canvas id="sd-dlg-wave" width="268" height="42"></canvas>
          </div>
        </div>
      `;
      detailEl.querySelectorAll('[data-vfx]').forEach((b) => {
        b.addEventListener('click', () => {
          const curDlg = getDialogue ? getDialogue() : null;
          const aud = getAudio ? getAudio() : null;
          if (aud) aud.unlock();
          if (curDlg) {
            curDlg.setVoiceFxOverride(b.dataset.vfx);
            if (onPersistSettings) onPersistSettings('voiceFx');
            const spkMap = { 0: 'vance', 1: 'kowalski', 2: 'malakor', 3: 'vexia' };
            curDlg.auditionSpeakerVoice(spkMap[d.voiceId ?? 0] || 'vance');
          }
          render();
        });
      });
      $('#sl-vgrit').addEventListener('input', (e) => {
        const val = parseFloat(e.target.value);
        const curDlg = getDialogue ? getDialogue() : null;
        if (curDlg) curDlg.voiceFx.setGrit(val);
        e.target.nextElementSibling.textContent = `${Math.round(val * 100)}%`;
      });
      $('#sl-vspace').addEventListener('input', (e) => {
        const val = parseFloat(e.target.value);
        const curDlg = getDialogue ? getDialogue() : null;
        if (curDlg) curDlg.voiceFx.setSpace(val);
        e.target.nextElementSibling.textContent = `${Math.round(val * 100)}%`;
      });
      wireSliders(detailEl);
      drawLiveDialogueOscilloscope();
    } else if (activeTab === 'systems' && systems) {
      if (activeSystemsView === 'profiles') {
        const p = systems.profiles.get(activeProfileId);
        const sr = systems.profiles.getServiceRecord(p);
        detailEl.innerHTML = `
          <div class="sd-model-controls">
            <div class="sd-slider-head">
              <span><b>${p.callsign}</b> · ${p.freq}</span>
              <span>${sr.countLabel}: <b>${sr.countVal}</b></span>
            </div>
            <div class="sd-stat-grid">
              <div><span>ARM</span><div class="sd-bar"><i style="width:${p.stats.armor}%"></i></div><b>${p.stats.armor}</b></div>
              <div><span>FPW</span><div class="sd-bar"><i style="width:${p.stats.firepower}%"></i></div><b>${p.stats.firepower}</b></div>
              <div><span>MOB</span><div class="sd-bar"><i style="width:${p.stats.mobility}%"></i></div><b>${p.stats.mobility}</b></div>
              <div><span>CMD</span><div class="sd-bar"><i style="width:${p.stats.command}%"></i></div><b>${p.stats.command}</b></div>
            </div>
            <div class="sd-filters">
              <button type="button" id="sd-prof-voice" class="active">Voice ▸ (${p.dspLabel})</button>
              <button type="button" id="sd-prof-3d">3D Rig</button>
            </div>
          </div>
        `;
        $('#sd-prof-voice').addEventListener('click', () => {
          const aud = getAudio ? getAudio() : null;
          if (aud) aud.unlock();
          const curDlg = getDialogue ? getDialogue() : null;
          if (curDlg) curDlg.auditionSpeakerVoice(p.portraitSpeakerId, p.dspProfile);
        });
        $('#sd-prof-3d').addEventListener('click', () => {
          const match = pipeline.models.find((m) => m.rigKey === p.rigKey) || pipeline.models[1];
          pipeline.inspectedModelId = match.id;
          activeTab = 'models';
          notifyLayout();
          render();
        });
      } else if (activeSystemsView === 'armory') {
        const up = ARTERY_ARMORY_UPGRADES.find((u) => u.id === activeUpgradeId) || ARTERY_ARMORY_UPGRADES[0];
        const prog = systems.progression;
        const rank = prog.getCurrentRank();
        const nxt = prog.getNextRank();
        const pct = Math.round(prog.getRankProgress01() * 100);
        const curTier = prog.getUpgradeTier(up.id);
        const stars = prog.getAvailableStars();
        const cost = curTier < up.maxTier ? up.costs[curTier] : 0;
        const canBuy = curTier < up.maxTier && stars >= cost;
        detailEl.innerHTML = `
          <div class="sd-model-controls">
            <div class="sd-slider-head">
              <span>RANK · <b>${rank.code} ${rank.title}</b></span>
              <span><b>★${stars}</b> War Stars</span>
            </div>
            <div class="sd-rank-bar" aria-label="Rank XP Progress">
              <i style="width:${pct}%"></i>
            </div>
            <div class="sd-slider-head">
              <span>${prog.prog.xp} XP${nxt ? ` / ${nxt.minXp} XP` : ' · MAX RANK'}</span>
              <span>Medals: <b>${prog.prog.medals.length}/${ARTERY_MEDALS.length}</b></span>
            </div>
            <div class="sd-filters">
              <button type="button" id="sd-buy-up" class="${canBuy ? 'active' : ''}" ${curTier >= up.maxTier ? 'disabled' : ''}>
                ${curTier >= up.maxTier ? `${up.code} MAX TIER` : `Unlock ${up.code} (★${cost})`}
              </button>
              <button type="button" id="sd-grant-xp">+120 XP</button>
            </div>
          </div>
        `;
        $('#sd-buy-up').addEventListener('click', () => {
          const aud = getAudio ? getAudio() : null;
          if (aud) aud.unlock();
          const res = prog.buyUpgrade(up.id);
          if (res.ok && aud) aud.playUi('deploy_comms', { volume: 0.56 });
          render();
        });
        $('#sd-grant-xp').addEventListener('click', () => {
          const aud = getAudio ? getAudio() : null;
          if (aud) { aud.unlock(); aud.playUi('deploy_comms', { volume: 0.50 }); }
          prog.addXp(120, 'studio_sim');
          render();
        });
      } else if (activeSystemsView === 'input') {
        const inp = getInput ? getInput() : null;
        const rumbleOn = inp ? inp.rumbleEnabled : true;
        const tsOn = inp ? inp._touchForceShow : false;
        const shieldOn = inp && inp.tabGuard ? inp.tabGuard.enabled : true;
        const isPro = ArteryBootCards.isPremiumUnlocked(systems?.save);
        const skipBoot = ArteryBootCards.getSkipBootPreference(systems?.save);
        detailEl.innerHTML = `
          <div class="sd-model-controls">
            <div class="sd-filters">
              <button type="button" id="sd-inp-shield" class="${shieldOn ? 'active' : ''}">${shieldOn ? '⌘W Shield On' : '⌘W Shield Off'}</button>
              <button type="button" id="sd-inp-fs">Fullscreen Lock</button>
              <button type="button" id="sd-inp-rumble" class="${rumbleOn ? 'active' : ''}">${rumbleOn ? 'Rumble On' : 'Rumble Off'}</button>
              <button type="button" id="sd-inp-ts" class="${tsOn ? 'active' : ''}">${tsOn ? 'Twin-Stick On' : 'Twin-Stick HUD'}</button>
              <button type="button" id="sd-inp-rst">Default Keys</button>
            </div>
            <p class="sd-note" role="status">${escapeHtml(rebindNote || 'Pick a control above, then press its new key')}</p>
            <div class="sd-filters" style="margin-top:6px;">
              <button type="button" id="sd-boot-replay">▶ Play Intro</button>
              <button type="button" id="sd-boot-pro" class="${isPro ? 'active' : ''}">${isPro ? '★ Pro Active' : '★ Pro Locked'}</button>
              <button type="button" id="sd-boot-skip" class="${skipBoot && isPro ? 'active' : ''}">${isPro ? (skipBoot ? 'Skip Intro: On' : 'Skip Intro: Off') : 'Skip Intro (Pro)'}</button>
              <a class="sd-dl-btn" href="https://dl.wynter.ai/artery/artery-studio/Artery-Studio-macOS.zip" style="text-decoration:none;padding:5px 9px;border:1px solid rgba(232,162,58,0.5);color:#fef3c7;font:700 11px/1.2 'Chakra Petch',monospace;">⬇ macOS .app</a>
            </div>
          </div>
        `;
        $('#sd-inp-shield').addEventListener('click', () => {
          if (inp && inp.tabGuard) inp.tabGuard.setEnabled(!inp.tabGuard.enabled);
          render();
        });
        $('#sd-inp-fs').addEventListener('click', () => {
          if (inp && inp.tabGuard) inp.tabGuard.toggleFullscreenLock();
        });
        $('#sd-inp-rumble').addEventListener('click', () => {
          if (inp) inp.setRumbleEnabled(!inp.rumbleEnabled);
          render();
        });
        $('#sd-inp-ts').addEventListener('click', () => {
          if (inp) inp.setTouchTwinStickVisible(!inp._touchForceShow);
          render();
        });
        $('#sd-inp-rst').addEventListener('click', () => {
          if (inp) inp.resetKeyBindings();
          render();
        });
        $('#sd-boot-replay').addEventListener('click', () => {
          ArteryBootCards.play({ force: true, brandBasePath: './assets/brand' });
        });
        $('#sd-boot-pro').addEventListener('click', () => {
          ArteryBootCards.setPremiumUnlocked(!ArteryBootCards.isPremiumUnlocked(systems?.save), systems?.save);
          render();
        });
        $('#sd-boot-skip').addEventListener('click', () => {
          if (!ArteryBootCards.isPremiumUnlocked(systems?.save)) {
            if (inp && inp.tabGuard) inp.tabGuard._flashShieldToast('★ WYNTER.AI PRO PERK · ENABLE PRO TO SKIP THE INTRO');
            return;
          }
          ArteryBootCards.setSkipBootPreference(!ArteryBootCards.getSkipBootPreference(systems?.save), systems?.save);
          render();
        });
      } else if (activeSystemsView === 'net') {
        const net = getNet ? getNet() : null;
        const rep = getReplay ? getReplay() : null;
        const bl = getBlood();
        const isConn = Boolean(net && net.connected);
        const shareUrl = net && isConn ? net.getShareUrl() : window.location.href;
        const qrHtml = isConn ? `<div style="display:flex;align-items:center;gap:10px;margin:4px 0;">${renderQrSvg(shareUrl, 84)}<dl class="sd-kv" style="margin:0;flex:1;"><dt>Room Code</dt><dd><code>${net.roomCode}</code> (${net.peerCount}P)</dd><dt>Checksum</dt><dd><code>0x${(bl ? bl.checksum() : 0).toString(16).toUpperCase()}</code></dd></dl></div>` : '';
        detailEl.innerHTML = `
          <div class="sd-model-controls">
            ${qrHtml}
            <div class="sd-filters">
              <button type="button" id="sd-net-host" class="${isConn ? 'active' : ''}">${isConn ? `Leave ${net.roomCode}` : 'Open Co-Op Room'}</button>
              <button type="button" id="sd-rep-rec" class="${rep && rep.recording ? 'active' : ''}" ${getActiveSlice() > 1 ? 'disabled' : ''}>${rep && rep.recording ? 'Stop Rec' : 'Rec Replay'}</button>
              <button type="button" id="sd-rep-play" class="${rep && rep.playing ? 'active' : ''}" ${rep && rep.events.length && !rep.recording ? '' : 'disabled'}>Play Replay</button>
              <button type="button" id="sd-rep-copy" ${rep && rep.events.length && !rep.recording && !rep.playing ? '' : 'disabled'}>Copy Replay</button>
              <button type="button" id="sd-rep-open">Open Replay…</button>
            </div>
            <p class="sd-note" role="status">${escapeHtml(replayNote(rep))}</p>
          </div>
        `;
        $('#sd-net-host').addEventListener('click', () => {
          if (!net) return;
          if (net.connected) net.leave();
          else net.join(generateRoomCode(4));
          render();
        });
        $('#sd-rep-rec').addEventListener('click', () => {
          const session = getSession();
          if (!rep || !session) return;
          if (rep.recording) session.stopRecording();
          else session.startRecording();
          render();
        });
        $('#sd-rep-play').addEventListener('click', () => {
          const session = getSession();
          if (!rep || !session) return;
          session.play(onSelectSlice);
          render();
        });
        $('#sd-rep-copy').addEventListener('click', async (e) => {
          const btn = e.currentTarget, token = rep.exportToken();
          if (!token) { render(); return; }
          try {
            await navigator.clipboard.writeText(token);
            btn.textContent = 'Copied';
            setTimeout(() => { btn.textContent = 'Copy Replay'; }, 1300);
          } catch {
            jsonTaEl.value = token;
            jsonBoxEl.hidden = false;
          }
        });
        $('#sd-rep-open').addEventListener('click', () => {
          const form = document.createElement('form');
          form.className = 'sd-filters';
          form.innerHTML = '<input type="text" aria-label="Replay text" placeholder="Paste a replay" autocomplete="off" spellcheck="false"><button type="submit">Open</button>';
          form.addEventListener('submit', (e) => {
            e.preventDefault();
            if (rep.importToken(form.firstElementChild.value.trim())) getSession().play(onSelectSlice);
            render();
          });
          detailEl.querySelector('.sd-model-controls').append(form);
          $('#sd-rep-open').disabled = true;
          form.firstElementChild.focus();
        });
      } else {
        const sv = systems.save;
        const rawStr = JSON.stringify(sv.state);
        const hash = fnv1aHex(rawStr);
        detailEl.innerHTML = `
          <div class="sd-model-controls">
            <dl class="sd-kv">
              <dt>Schema</dt><dd>v${sv.state.schemaVersion} · FNV-1a <code>${hash}</code></dd>
              <dt>Storage</dt><dd>${rawStr.length.toLocaleString()} B · ${sv.saveCount} writes (${sv.lastReason})</dd>
              <dt>Status</dt><dd>${{ saved: 'Saved', pending: 'Waiting to save', failed: 'Not saved, trying again', unavailable: 'This browser is blocking saves', locked: 'Kept as it was' }[sv.status]}${sv.recovered ? ' · went back to the last good save' : ''}</dd>
              ${sv.lastError ? `<dt>Reason</dt><dd>${escapeHtml(sv.lastError)}</dd>` : ''}
            </dl>
            <div class="sd-filters">
              <button type="button" id="sd-copy-save" class="active">Copy Save JSON</button>
              <button type="button" id="sd-reset-save">Reset Save…</button>
            </div>
          </div>
        `;
        $('#sd-copy-save').addEventListener('click', async (e) => {
          const txt = sv.exportJson();
          const btn = e.currentTarget;
          try {
            await navigator.clipboard.writeText(txt);
            btn.textContent = 'Copied Save';
            setTimeout(() => { btn.textContent = 'Copy Save JSON'; }, 1300);
          } catch {
            jsonTaEl.value = txt;
            jsonBoxEl.hidden = false;
          }
        });
        $('#sd-reset-save').addEventListener('click', () => {
          const dlgEl = $('#sd-reset-save-dlg');
          if (dlgEl && !dlgEl.open) dlgEl.showModal();
        });
      }
    } else if (activeTab === 'slices') {
      const curSlice = getActiveSlice ? getActiveSlice() : (getBlood() ? getBlood().sliceId : 0);
      const s = pipeline.slices.find((x) => x.sliceIdx === curSlice) || pipeline.slices[0];
      const spd = pipeline.simOpts.speed;
      const overlay = getOverlay();
      detailEl.innerHTML = `
        <div class="sd-model-controls">
          <div class="sd-ctrl-row">
            <span class="sd-ctrl-lbl">Speed</span>
            <div class="sd-filters" role="group" aria-label="Simulation Speed">
              ${[[0.25, '0.25×'], [0.5, '0.5×'], [1.0, '1×']].map(([v, lbl]) => `
                <button type="button" data-spd="${v}" class="${Math.abs(spd - v) < 0.01 ? 'active' : ''}">${lbl}</button>
              `).join('')}
              <button type="button" id="sd-new-seed">New Seed</button>
            </div>
          </div>
          ${curSlice === 1 ? `
          <div class="sd-ctrl-row">
            <span class="sd-ctrl-lbl">Level</span>
            <div class="sd-filters">
              <button type="button" id="sd-level" class="${overlay.on ? 'active' : ''}" aria-pressed="${overlay.on}">Show Walls, Route and Sight</button>
            </div>
          </div>` : ''}
          <dl class="sd-kv">
            <dt>Controls</dt><dd>${s.controls}</dd>
            <dt>Frames</dt><dd class="sd-num" id="sd-health-frames"></dd>
            <dt>Stalls</dt><dd class="sd-num" id="sd-health-stalls"></dd>
            <dt>Memory</dt><dd class="sd-num" id="sd-health-memory"></dd>
          </dl>
          ${overlay.error ? `<p class="sd-note" role="status">${escapeHtml(overlay.error)}</p>` : ''}
        </div>
      `;
      showHealth();
      $('#sd-level')?.addEventListener('click', () => { overlay.on = !overlay.on; render(); });
      detailEl.querySelectorAll('[data-spd]').forEach((b) => {
        b.addEventListener('click', () => {
          pipeline.simOpts.speed = parseFloat(b.dataset.spd);
          pipeline.simOpts.paused = false;
          render();
        });
      });
      $('#sd-new-seed').addEventListener('click', () => {
        const bl = getBlood();
        onSelectSlice(curSlice, bl ? bl.seed + 1 : 2027);
        render();
      });
    }
  }

  function render() {
    const cfg = pipeline.getActiveShader();
    const [headTitle, headSub] = getHeaderInfo();

    drawerEl.classList.toggle('collapsed', !drawerOpen);
    const toggleBtn = $('#studio-toggle-btn');
    toggleBtn.setAttribute('aria-expanded', drawerOpen ? 'true' : 'false');
    toggleBtn.classList.toggle('active', drawerOpen);

    $('#sd-head-title').textContent = headTitle;
    $('#sd-summary').textContent = headSub;
    $('#split-right-label').textContent = cfg.name.toUpperCase();
    splitHandle.classList.toggle('hidden', !pipeline.splitEnabled);
    splitHandle.style.left = `${pipeline.splitX * 100}%`;

    root.querySelectorAll('.sd-tabs button').forEach((b) => {
      const isAct = b.dataset.tab === activeTab;
      b.classList.toggle('active', isAct);
      b.setAttribute('aria-selected', isAct ? 'true' : 'false');
      b.setAttribute('tabindex', isAct ? '0' : '-1');
      if (isAct && typeof b.scrollIntoView === 'function') {
        b.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
    });
    const panelEl = $('#sd-tabpanel');
    if (panelEl) panelEl.setAttribute('aria-labelledby', `tab-${activeTab}`);

    renderSubbar();
    renderList();
    renderDetail();
  }

  const tabButtons = Array.from(root.querySelectorAll('.sd-tabs button'));
  tabButtons.forEach((btn, idx) => {
    btn.addEventListener('click', () => {
      const prevTab = activeTab;
      activeTab = btn.dataset.tab;
      if (prevTab === 'audio' && activeTab !== 'audio') {
        const aud = getAudio();
        if (aud) aud.stopPreviewLoop();
      }
      if (activeTab === 'models' && !pipeline.inspectedModelId) {
        pipeline.inspectedModelId = pipeline.models[1].id; // default to Armored Marine + SCAR-H showcase!
      } else if (activeTab !== 'models' && pipeline.inspectedModelId) {
        pipeline.inspectedModelId = null;
        pipeline.meshDebugMode = 0;
      }
      jsonBoxEl.hidden = true;
      notifyLayout();
      render();
    });
    btn.addEventListener('keydown', (e) => {
      const isNext = e.key === 'ArrowDown' || e.key === 'ArrowRight';
      const isPrev = e.key === 'ArrowUp' || e.key === 'ArrowLeft';
      if (!isNext && !isPrev) return;
      e.preventDefault();
      const next = tabButtons[(idx + (isNext ? 1 : tabButtons.length - 1)) % tabButtons.length];
      next.focus();
      next.click();
    });
  });

  $('#studio-toggle-btn').addEventListener('click', () => {
    drawerOpen = !drawerOpen;
    notifyLayout();
    render();
  });
  $('#sd-close').addEventListener('click', () => {
    drawerOpen = false;
    notifyLayout();
    render();
  });
  $('#sd-prev').addEventListener('click', () => cycleActivePreset(-1));
  $('#sd-next').addEventListener('click', () => cycleActivePreset(1));

  $('#sd-export').addEventListener('click', async () => {
    const payload = JSON.stringify(pipeline.exportTabPreset(activeTab), null, 2);
    const btn = $('#sd-export');
    let copied = false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(payload);
        copied = true;
      }
    } catch {}
    if (copied) {
      jsonBoxEl.hidden = true;
      btn.textContent = 'Copied JSON';
      setTimeout(() => { btn.textContent = 'Copy Preset JSON'; }, 1400);
    } else {
      jsonTaEl.value = payload;
      jsonBoxEl.hidden = false;
      jsonTaEl.focus();
      jsonTaEl.select();
    }
  });

  let draggingSplit = false;
  splitHandle.addEventListener('pointerdown', (e) => { draggingSplit = true; e.stopPropagation(); e.preventDefault(); });
  window.addEventListener('pointermove', (e) => {
    if (!draggingSplit) return;
    pipeline.splitX = Math.max(0.08, Math.min(0.92, e.clientX / Math.max(1, window.innerWidth)));
    splitHandle.style.left = `${pipeline.splitX * 100}%`;
  });
  window.addEventListener('pointerup', () => { draggingSplit = false; });

  window.addEventListener('keydown', (e) => {
    const tag = e.target && e.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    if (e.code === 'BracketLeft') { cycleActivePreset(-1); }
    else if (e.code === 'BracketRight') { cycleActivePreset(1); }
    else if (e.code === 'KeyC') { pipeline.splitEnabled = !pipeline.splitEnabled; render(); }
    else if (e.code === 'Backslash') { e.preventDefault(); drawerOpen = !drawerOpen; notifyLayout(); render(); }
    else if (e.code === 'Escape' && drawerOpen && window.innerWidth < 900) { drawerOpen = false; notifyLayout(); render(); }
  });

  const resetSaveDlg = $('#sd-reset-save-dlg');
  if (resetSaveDlg) {
    resetSaveDlg.addEventListener('close', () => {
      const choice = resetSaveDlg.returnValue;
      resetSaveDlg.returnValue = '';
      if (choice === 'reset' && systems?.save) {
        systems.save.resetAll();
        const curDlg = getDialogue ? getDialogue() : null;
        if (curDlg) {
          curDlg.resetCampaignProgress();
          curDlg.setVoiceFxOverride('auto');
        }
        render();
      }
    });
  }

  function drawLiveDialogueOscilloscope() {
    const cv = $('#sd-dlg-wave');
    if (!cv) return;
    const d = pipeline.dialogues.find((x) => x.id === activeDialogueId) || pipeline.dialogues[0];
    const dlg = getDialogue ? getDialogue() : null;
    const wctx = cv.getContext('2d');
    wctx.fillStyle = '#090c0e';
    wctx.fillRect(0, 0, 268, 42);
    wctx.fillStyle = 'rgba(255,255,255,0.08)';
    wctx.fillRect(0, 21, 268, 1);

    const liveWave = dlg && dlg.voiceFx.isPlaying() ? dlg.voiceFx.readWaveform() : null;
    const bl = getBlood();
    const src = liveWave || bl?.codecPcm?.[d.voiceId ?? 0] || new Float32Array(268);
    const gain = liveWave ? 2.15 : 1.0;
    wctx.strokeStyle = d.voiceId === 2 ? '#f87171' : (d.voiceId === 3 ? '#e879f9' : '#a3e635');
    wctx.lineWidth = 1.35;
    wctx.beginPath();
    for (let x = 0; x < 268; x++) {
      const idx = Math.min(src.length - 1, Math.floor((x / 268) * src.length));
      const y = 21 - Math.max(-0.96, Math.min(0.96, src[idx] * gain)) * 18;
      if (x === 0) wctx.moveTo(x, y);
      else wctx.lineTo(x, y);
    }
    wctx.stroke();
  }

  function drawLiveAudioOscilloscope() {
    const cv = $('#sd-wave-cv');
    if (!cv) return;
    const wctx = cv.getContext('2d');
    const aud = getAudio();
    const wave = aud ? aud.readLiveWaveform() : null;
    wctx.fillStyle = '#090c0e';
    wctx.fillRect(0, 0, 268, 44);
    wctx.fillStyle = 'rgba(255,255,255,0.08)';
    wctx.fillRect(0, 22, 268, 1);
    if (!wave) return;
    wctx.strokeStyle = '#a3e635';
    wctx.lineWidth = 1.4;
    wctx.beginPath();
    for (let x = 0; x < 268; x++) {
      const idx = Math.min(wave.length - 1, Math.floor((x / 268) * wave.length));
      const y = 22 - Math.max(-0.95, Math.min(0.95, wave[idx] * 1.65)) * 19;
      if (x === 0) wctx.moveTo(x, y);
      else wctx.lineTo(x, y);
    }
    wctx.stroke();
  }

  function showHealth() {
    const at = $('#sd-health-frames');
    if (!at) return;
    const r = getHealth().report(), last = r.stalls[r.stalls.length - 1];
    at.textContent = `${r.p50.toFixed(1)} ms typical · ${r.p95.toFixed(1)} ms at the 95th percentile`;
    $('#sd-health-stalls').textContent = last ? `${r.stallCount}, last ${last.ms} ms${last.cause === 'other' ? '' : ` from ${last.cause}`}` : 'None since loading';
    $('#sd-health-memory').textContent = `${r.textureMB.toFixed(1)} MB of textures · ${r.shaders} shaders took ${r.shaderMs} ms`;
  }

  let lastHud = 0, lastHealth = 0;
  function updateTelemetry(nowMs) {
    if (drawerOpen && activeTab === 'slices' && nowMs - lastHealth > 1000) {
      lastHealth = nowMs;
      showHealth();
    }
    if (drawerOpen) {
      if (activeTab === 'audio') drawLiveAudioOscilloscope();
      else if (activeTab === 'dialogue') drawLiveDialogueOscilloscope();
    }
    const savePill = $('#sd-save-pill');
    if (savePill) {
      const pill = saveLabel(nowMs);
      savePill.className = `sd-save-pill ${pill.cls}`;
      savePill.textContent = pill.text;
    }
    if (nowMs - lastHud < 160) return;
    lastHud = nowMs;
    const fpsEl = $('#fps-val');
    fpsEl.textContent = `${pipeline.fps} FPS`;
    fpsEl.style.color = pipeline.fps >= 55 ? '#4ade80' : pipeline.fps >= 35 ? '#fbbf24' : '#f87171';
    $('#fps-ms').textContent = `${pipeline.avgMs.toFixed(1)} ms`;
    const st = pipeline.frameStats;
    $('#st-pts').textContent = st.instancedUnits > 0 ? `${st.instancedUnits} crowd` : `${st.particles.toLocaleString()} pts`;
    $('#st-drw').textContent = `${st.draws} draws${st.culled > 0 ? ` (${st.culled} cull)` : ''}`;
    $('#st-tri').textContent = `${(st.tris / 1000).toFixed(1)}k tris`;
    $('#st-res').textContent = `${st.resScale.toFixed(2)}x`;
    const fxCountEl = $('#sd-fx-count');
    if (fxCountEl) fxCountEl.textContent = `${st.particles.toLocaleString()} / 8,192 pts`;

    const w = 88, h = 20;
    sparkCtx.clearRect(0, 0, w, h);
    sparkCtx.fillStyle = 'rgba(255,255,255,0.10)';
    sparkCtx.fillRect(0, Math.round(h * 0.5), w, 1);
    if (pipeline.histFilled > 1) {
      sparkCtx.beginPath();
      for (let i = 0; i < pipeline.histFilled; i++) {
        const idx = (pipeline.histCursor - pipeline.histFilled + i + pipeline.historyMs.length) % pipeline.historyMs.length;
        const ms = pipeline.historyMs[idx];
        const x = (i / (pipeline.historyMs.length - 1)) * w;
        const y = h - 2 - Math.min(1, ms / 33.3) * (h - 4);
        if (i === 0) sparkCtx.moveTo(x, y);
        else sparkCtx.lineTo(x, y);
      }
      sparkCtx.strokeStyle = pipeline.fps >= 55 ? '#4ade80' : '#fbbf24';
      sparkCtx.lineWidth = 1.5;
      sparkCtx.stroke();
    }
  }

  render();
  return {
    render,
    updateTelemetry,
    pulseAutoSave: () => {
      if (systems?.save?.status === 'saved') savePulseUntil = performance.now() + 1400;
    },
    isDrawerOpen: () => drawerOpen,
    setTab: (t) => { activeTab = t; notifyLayout(); render(); },
    setDrawerOpen: (v) => { drawerOpen = Boolean(v); notifyLayout(); render(); },
  };
}
