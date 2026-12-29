// Artery Studio — 7-Pipeline Interactive Engine Workbench UI (`studio-ui.js`)
// Restyled from Snow foundations:
//   <!-- snow:kpi-telemetry-strip -->
//   <!-- snow:structured-detail-panel -->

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
  slices:   `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>`,
};

const TAB_DEFS = [
  { id: 'shaders',  label: 'Shaders', icon: ICONS.shaders },
  { id: 'lighting', label: 'Light',   icon: ICONS.lighting },
  { id: 'fx',       label: 'FX',      icon: ICONS.fx },
  { id: 'models',   label: 'Models',  icon: ICONS.models },
  { id: 'audio',    label: 'Audio',   icon: ICONS.audio },
  { id: 'dialogue', label: 'Dialog',  icon: ICONS.dialogue },
  { id: 'slices',   label: 'Slices',  icon: ICONS.slices },
];

export function mountArteryStudioUI({
  pipeline,
  getBlood,
  getAudio,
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
  `;
  document.body.appendChild(root);

  let activeTab = 'shaders';
  let drawerOpen = window.innerWidth >= 900;
  let activeAudioId = 'sfx_cannon';
  let activeDialogueId = 'dlg_overpass';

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
    } else if (activeTab === 'slices') {
      const curSlice = getBlood() ? getBlood().sliceId : 0;
      const nextIdx = (curSlice + 1) % pipeline.slices.length;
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
      return ['CODEC & VOICE SYNTH', `${d.code} · ${d.name}`];
    }
    const curSlice = getBlood() ? getBlood().sliceId : 0;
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
        <button type="button" id="sd-exit-tt" class="${pipeline.inspectedModelId ? 'active' : ''}">${pipeline.inspectedModelId ? 'Exit Stage' : 'In Slice'}</button>
      `;
      subbarEl.querySelectorAll('[data-md]').forEach((b) => {
        b.addEventListener('click', () => {
          if (!pipeline.inspectedModelId) pipeline.inspectedModelId = pipeline.models[1].id;
          pipeline.meshDebugMode = Number(b.dataset.md);
          notifyLayout();
          render();
        });
      });
      $('#sd-exit-tt').addEventListener('click', () => {
        if (pipeline.inspectedModelId) {
          pipeline.inspectedModelId = null;
          pipeline.meshDebugMode = 0;
        } else {
          pipeline.inspectedModelId = pipeline.models[1].id;
        }
        notifyLayout();
        render();
      });
    } else if (activeTab === 'audio') {
      const aud = getAudio();
      const ambOn = aud ? aud.ambienceEnabled : true;
      subbarEl.innerHTML = `
        <div class="sd-filters">
          <button type="button" id="sd-aud-amb" class="${ambOn ? 'active' : ''}">${ambOn ? 'Ambience On' : 'Ambience Off'}</button>
          <button type="button" id="sd-aud-loop" class="${pipeline.audioOpts.loop ? 'active' : ''}">Loop</button>
        </div>
        <button type="button" id="sd-aud-play" class="active">Play</button>
      `;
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
        <span class="sd-subnote">Console Codec &amp; Combat Barks</span>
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
          render();
        });
      });
    } else if (activeTab === 'lighting') {
      const cur = pipeline.getActiveLighting();
      pipeline.lightings.forEach((l, idx) => {
        makePresetButton(l.code, l.name, l.tag, l.id === cur.id, () => {
          pipeline.setLightingIndex(idx);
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
    } else if (activeTab === 'slices') {
      const curSlice = getBlood() ? getBlood().sliceId : 0;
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
      const panFmt = (v) => (Math.abs(v) < 0.03 ? 'Center' : (v < 0 ? `${Math.round(Math.abs(v)*100)}% L` : `${Math.round(v*100)}% R`));
      detailEl.innerHTML = `
        <div class="sd-sliders">
          <label for="sl-apitch"><span>Pitch Rate</span><input id="sl-apitch" type="range" min="0.60" max="1.45" step="0.05" value="${ao.pitch}"><b>${ao.pitch.toFixed(2)}x</b></label>
          <label for="sl-avol"><span>Gain Level</span><input id="sl-avol" type="range" min="0.10" max="1.00" step="0.05" value="${ao.volume}"><b>${Math.round(ao.volume*100)}%</b></label>
          <label for="sl-apan"><span>Stereo Pan</span><input id="sl-apan" type="range" min="-0.85" max="0.85" step="0.05" value="${ao.pan}"><b>${panFmt(ao.pan)}</b></label>
        </div>
        <div class="sd-wave-box">
          <div class="sd-slider-head"><span>MASTER BUS · <b>${a.name}</b></span><span>48 kHz Opus</span></div>
          <canvas id="sd-wave-cv" width="268" height="44"></canvas>
        </div>
      `;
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
      detailEl.innerHTML = `
        <div class="sd-wave-box">
          <div class="sd-slider-head"><span>FORMANT SYNTH · <b>${d.name}</b></span><span>22.05 kHz</span></div>
          <canvas id="sd-dlg-wave" width="268" height="42"></canvas>
        </div>
      `;
      const bl = getBlood();
      const pcm = bl?.codecPcm?.[d.voiceId ?? 0] || new Float32Array(268);
      const wctx = $('#sd-dlg-wave').getContext('2d');
      wctx.fillStyle = '#090c0e';
      wctx.fillRect(0, 0, 268, 42);
      wctx.strokeStyle = d.voiceId === 2 ? '#f87171' : (d.voiceId === 3 ? '#e879f9' : '#a3e635');
      wctx.lineWidth = 1.3;
      wctx.beginPath();
      for (let x = 0; x < 268; x++) {
        const idx = Math.floor((x / 268) * pcm.length);
        const y = 21 - pcm[idx] * 18;
        if (x === 0) wctx.moveTo(x, y);
        else wctx.lineTo(x, y);
      }
      wctx.stroke();
    } else if (activeTab === 'slices') {
      const curSlice = getBlood() ? getBlood().sliceId : 0;
      const s = pipeline.slices.find((x) => x.sliceIdx === curSlice) || pipeline.slices[0];
      const spd = pipeline.simOpts.speed;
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
          <dl class="sd-kv">
            <dt>Controls</dt><dd>${s.controls}</dd>
          </dl>
        </div>
      `;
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

  let lastHud = 0;
  function updateTelemetry(nowMs) {
    if (activeTab === 'audio' && drawerOpen) {
      drawLiveAudioOscilloscope();
    }
    if (nowMs - lastHud < 160) return;
    lastHud = nowMs;
    const fpsEl = $('#fps-val');
    fpsEl.textContent = `${pipeline.fps} FPS`;
    fpsEl.style.color = pipeline.fps >= 55 ? '#4ade80' : pipeline.fps >= 35 ? '#fbbf24' : '#f87171';
    $('#fps-ms').textContent = `${pipeline.avgMs.toFixed(1)} ms`;
    const st = pipeline.frameStats;
    $('#st-pts').textContent = `${st.particles.toLocaleString()} pts`;
    $('#st-drw').textContent = `${st.draws} draws`;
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
    isDrawerOpen: () => drawerOpen,
    setTab: (t) => { activeTab = t; notifyLayout(); render(); },
    setDrawerOpen: (v) => { drawerOpen = Boolean(v); notifyLayout(); render(); },
  };
}
