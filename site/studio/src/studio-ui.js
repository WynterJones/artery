// Artery Studio — 5-Pipeline Interactive Workbench UI
// Restyled from Snow foundations:
//   <!-- snow:kpi-telemetry-strip -->
//   <!-- snow:structured-detail-panel -->

const ICONS = {
  thumbUp: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 10v12"/><path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z"/></svg>`,
  thumbDown: `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 14V2"/><path d="M9 18.12 10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88Z"/></svg>`,
  close: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>`,
  play: `<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><polygon points="6 4 20 12 6 20 6 4"/></svg>`,
  sliders: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><line x1="4" x2="4" y1="21" y2="14"/><line x1="4" x2="4" y1="10" y2="3"/><line x1="12" x2="12" y1="21" y2="12"/><line x1="12" x2="12" y1="8" y2="3"/><line x1="20" x2="20" y1="21" y2="16"/><line x1="20" x2="20" y1="12" y2="3"/><line x1="2" x2="6" y1="14" y2="14"/><line x1="10" x2="14" y1="8" y2="8"/><line x1="18" x2="22" y1="16" y2="16"/></svg>`,
};

export function mountArteryStudioUI({
  pipeline,
  getBlood,
  getAudio,
  onSelectSlice,
  onTriggerFx,
  onTriggerDialogue,
  onSyncVfxTunables,
}) {
  const root = document.createElement('div');
  root.id = 'artery-ui-root';
  root.innerHTML = `
    <!-- snow:kpi-telemetry-strip -->
    <section id="fps-hud" aria-label="Live Engine Telemetry">
      <div class="fps-top">
        <span id="fps-val">60 FPS</span>
        <span id="fps-ms">16.7 ms · 1% 58</span>
      </div>
      <canvas id="fps-spark" width="168" height="22"></canvas>
      <div id="fps-meta">0 draws · 0k tris · 0.78x</div>
    </section>

    <button id="studio-toggle-btn" type="button" aria-expanded="true" aria-controls="studio-drawer">
      ${ICONS.sliders}
      <div class="stb-text">
        <span>PIPELINE STUDIO</span>
        <small id="stb-sub">01 · PS2 Golden Era</small>
      </div>
    </button>

    <div id="split-handle" class="hidden" title="Drag left or right to compare Baseline vs Active Shader">
      <div class="split-tag left">BASELINE</div>
      <div class="split-knob">⇆</div>
      <div class="split-tag right" id="split-right-label">PS2 GOLDEN ERA</div>
    </div>

    <!-- snow:structured-detail-panel -->
    <aside id="studio-drawer" aria-label="Artery Pipeline Studio">
      <div class="sd-head">
        <div>
          <strong>ARTERY PIPELINE STUDIO</strong>
          <small id="sd-summary">0 Liked · 0 Skipped · [ / ] Cycle</small>
        </div>
        <button id="sd-close" type="button" aria-label="Collapse Studio Drawer (Tab)">${ICONS.close}</button>
      </div>

      <div class="sd-tabs" role="tablist" aria-label="Engine Pipelines">
        <button type="button" role="tab" id="tab-shaders" data-tab="shaders" aria-selected="true" class="active">Shader</button>
        <button type="button" role="tab" id="tab-lighting" data-tab="lighting" aria-selected="false">Light</button>
        <button type="button" role="tab" id="tab-fx" data-tab="fx" aria-selected="false">FX</button>
        <button type="button" role="tab" id="tab-models" data-tab="models" aria-selected="false">Model</button>
        <button type="button" role="tab" id="tab-audio" data-tab="audio" aria-selected="false">Audio</button>
        <button type="button" role="tab" id="tab-dialogue" data-tab="dialogue" aria-selected="false">Dialog</button>
        <button type="button" role="tab" id="tab-slices" data-tab="slices" aria-selected="false">Slice</button>
      </div>

      <div id="sd-tabpanel" role="tabpanel" aria-labelledby="tab-shaders">
        <div id="sd-subbar" class="sd-toolbar"></div>
        <div id="sd-list" class="sd-list"></div>
        <div id="sd-detail" class="sd-detail"></div>
      </div>

      <div class="sd-foot">
        <button type="button" id="sd-prev">◀ Prev</button>
        <button type="button" id="sd-export">Copy Liked Stack</button>
        <button type="button" id="sd-next">Next ▶</button>
      </div>
    </aside>
  `;
  document.body.appendChild(root);

  let activeTab = 'shaders';
  let filterMode = 'all';
  let drawerOpen = window.innerWidth >= 900;
  let activeAudioId = 'sfx_cannon';
  let activeDialogueId = 'dlg_overpass';

  const $ = (s) => root.querySelector(s);
  const subbarEl = $('#sd-subbar');
  const listEl = $('#sd-list');
  const detailEl = $('#sd-detail');
  const drawerEl = $('#studio-drawer');
  const splitHandle = $('#split-handle');
  const sparkCtx = $('#fps-spark').getContext('2d');

  function makeVoteButtons(itemId) {
    const vote = pipeline.votes[itemId] || null;
    return `
      <div class="sd-votes">
        <button type="button" class="v-btn v-like${vote === 'like' ? ' on' : ''}" data-vote-id="${itemId}" data-vote="like" aria-label="Like ${itemId}">${ICONS.thumbUp}</button>
        <button type="button" class="v-btn v-dis${vote === 'dislike' ? ' on' : ''}" data-vote-id="${itemId}" data-vote="dislike" aria-label="Skip ${itemId}">${ICONS.thumbDown}</button>
      </div>
    `;
  }

  function wireVoteClicks(container) {
    container.querySelectorAll('[data-vote-id]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        pipeline.setVote(btn.dataset.voteId, btn.dataset.vote);
        render();
      });
    });
  }

  function renderSubbar() {
    if (activeTab === 'shaders') {
      subbarEl.innerHTML = `
        <div class="sd-filters">
          <button type="button" data-f="all" class="${filterMode === 'all' ? 'active' : ''}">All (10)</button>
          <button type="button" data-f="like" class="${filterMode === 'like' ? 'active' : ''}">Liked</button>
          <button type="button" data-f="dislike" class="${filterMode === 'dislike' ? 'active' : ''}">Skipped</button>
        </div>
        <button type="button" id="sd-wipe-btn" class="${pipeline.splitEnabled ? 'active' : ''}">A/B Wipe (C)</button>
      `;
      subbarEl.querySelectorAll('[data-f]').forEach((b) => {
        b.addEventListener('click', () => { filterMode = b.dataset.f; render(); });
      });
      $('#sd-wipe-btn').addEventListener('click', () => {
        pipeline.splitEnabled = !pipeline.splitEnabled;
        render();
      });
    } else if (activeTab === 'fx') {
      subbarEl.innerHTML = `
        <span class="sd-subnote" id="sd-fx-count">${pipeline.frameStats.particles.toLocaleString()} / 8,192 live pts</span>
        <button type="button" id="sd-spawn-fx" class="active">Spawn FX (F)</button>
      `;
      $('#sd-spawn-fx').addEventListener('click', () => {
        const fx = pipeline.fxList[pipeline.activeFxIdx] || pipeline.fxList[0];
        if (onTriggerFx) onTriggerFx(fx, false);
      });
    } else if (activeTab === 'models') {
      const modes = [['0', 'Lit'], ['1', 'Wireframe'], ['2', 'Normals'], ['3', 'Clay']];
      subbarEl.innerHTML = `
        <div class="sd-filters">
          ${modes.map(([m, lbl]) => `<button type="button" data-md="${m}" class="${pipeline.meshDebugMode === Number(m) ? 'active' : ''}">${lbl}</button>`).join('')}
        </div>
        <button type="button" id="sd-exit-tt" class="${pipeline.inspectedModelId ? 'active' : ''}">${pipeline.inspectedModelId ? 'Live Game' : 'Live'}</button>
      `;
      subbarEl.querySelectorAll('[data-md]').forEach((b) => {
        b.addEventListener('click', () => { pipeline.meshDebugMode = Number(b.dataset.md); render(); });
      });
      $('#sd-exit-tt').addEventListener('click', () => {
        pipeline.inspectedModelId = null;
        pipeline.meshDebugMode = 0;
        render();
      });
    } else if (activeTab === 'dialogue') {
      subbarEl.innerHTML = `
        <span class="sd-subnote">Dual-Portrait Console Codec &amp; Barks</span>
        <button type="button" id="sd-play-dlg" class="active">Launch Codec</button>
      `;
      $('#sd-play-dlg').addEventListener('click', () => {
        const d = pipeline.dialogues.find((x) => x.id === activeDialogueId) || pipeline.dialogues[0];
        if (window.innerWidth < 900 && d.kind === 'scene') {
          drawerOpen = false;
          render();
        }
        if (onTriggerDialogue) onTriggerDialogue(d);
      });
    } else {
      const desc = activeTab === 'lighting'
        ? 'Real-time Sun, Sky, Fog & Fire Barrel Rigs'
        : activeTab === 'audio'
          ? 'Synthesized at boot inside artery.wasm (22,050 Hz PCM)'
          : 'Deterministic 60 Hz Blood WASM Game Slices';
      subbarEl.innerHTML = `<span class="sd-subnote">${desc}</span>`;
    }
  }

  function renderList() {
    listEl.innerHTML = '';
    if (activeTab === 'shaders') {
      const cur = pipeline.getActiveShader();
      pipeline.shaders.forEach((p, idx) => {
        const vote = pipeline.votes[p.id] || null;
        if (filterMode === 'like' && vote !== 'like') return;
        if (filterMode === 'dislike' && vote !== 'dislike') return;
        const row = document.createElement('div');
        row.className = `sd-item${p.id === cur.id ? ' active' : ''}${vote ? ` vote-${vote}` : ''}`;
        row.innerHTML = `
          <button type="button" class="sd-item-pick">
            <span class="sd-item-title"><span class="sd-code">${p.code}</span><b>${p.name}</b></span>
            <small>${p.tag}</small>
          </button>
          ${makeVoteButtons(p.id)}
        `;
        row.querySelector('.sd-item-pick').addEventListener('click', () => { pipeline.setShaderIndex(idx); render(); });
        listEl.appendChild(row);
      });
      if (!listEl.children.length) {
        listEl.innerHTML = `<div class="sd-empty">No shaders tagged here yet — tap thumbs-up or thumbs-down on any preset.</div>`;
      }
    } else if (activeTab === 'lighting') {
      const cur = pipeline.getActiveLighting();
      pipeline.lightings.forEach((l, idx) => {
        const vote = pipeline.votes[l.id] || null;
        const row = document.createElement('div');
        row.className = `sd-item${l.id === cur.id ? ' active' : ''}${vote ? ` vote-${vote}` : ''}`;
        row.innerHTML = `
          <button type="button" class="sd-item-pick">
            <span class="sd-item-title"><span class="sd-code">${l.code}</span><b>${l.name}</b></span>
            <small>${l.tag}</small>
          </button>
          ${makeVoteButtons(l.id)}
        `;
        row.querySelector('.sd-item-pick').addEventListener('click', () => { pipeline.lightingIdx = idx; render(); });
        listEl.appendChild(row);
      });
    } else if (activeTab === 'fx') {
      pipeline.fxList.forEach((fx, idx) => {
        const vote = pipeline.votes[fx.id] || null;
        const isSel = pipeline.activeFxIdx === idx;
        const row = document.createElement('div');
        row.className = `sd-item${isSel ? ' active' : ''}${vote ? ` vote-${vote}` : ''}`;
        row.innerHTML = `
          <button type="button" class="sd-item-pick">
            <span class="sd-item-title"><span class="sd-code">${fx.code}</span><b>${fx.name}</b></span>
            <small>${fx.tag}</small>
          </button>
          ${makeVoteButtons(fx.id)}
        `;
        row.querySelector('.sd-item-pick').addEventListener('click', () => {
          pipeline.activeFxIdx = idx;
          pipeline.inspectedModelId = null;
          if (onTriggerFx) onTriggerFx(fx, false);
          render();
        });
        listEl.appendChild(row);
      });
    } else if (activeTab === 'models') {
      pipeline.models.forEach((m) => {
        const vote = pipeline.votes[m.id] || null;
        const isSel = pipeline.inspectedModelId === m.id;
        const row = document.createElement('div');
        row.className = `sd-item${isSel ? ' active' : ''}${vote ? ` vote-${vote}` : ''}`;
        row.innerHTML = `
          <button type="button" class="sd-item-pick">
            <span class="sd-item-title"><span class="sd-code">${m.code}</span><b>${m.name}</b></span>
            <small>${m.tris} tris · ${m.size} · ${m.tag}</small>
          </button>
          ${makeVoteButtons(m.id)}
        `;
        row.querySelector('.sd-item-pick').addEventListener('click', () => {
          pipeline.inspectedModelId = pipeline.inspectedModelId === m.id ? null : m.id;
          render();
        });
        listEl.appendChild(row);
      });
    } else if (activeTab === 'audio') {
      pipeline.audios.forEach((a) => {
        const vote = pipeline.votes[a.id] || null;
        const row = document.createElement('div');
        row.className = `sd-item${activeAudioId === a.id ? ' active' : ''}${vote ? ` vote-${vote}` : ''}`;
        row.innerHTML = `
          <button type="button" class="sd-item-pick">
            <span class="sd-item-title"><span class="sd-code">${ICONS.play}</span><b>${a.name}</b></span>
            <small>${a.tag}</small>
          </button>
          ${makeVoteButtons(a.id)}
        `;
        row.querySelector('.sd-item-pick').addEventListener('click', () => {
          activeAudioId = a.id;
          const aud = getAudio();
          if (aud) {
            aud.unlock();
            aud.play(a.sfxIdx, 0.30, 0.0);
          }
          render();
        });
        listEl.appendChild(row);
      });
    } else if (activeTab === 'dialogue') {
      pipeline.dialogues.forEach((d) => {
        const vote = pipeline.votes[d.id] || null;
        const row = document.createElement('div');
        row.className = `sd-item${activeDialogueId === d.id ? ' active' : ''}${vote ? ` vote-${vote}` : ''}`;
        row.innerHTML = `
          <button type="button" class="sd-item-pick">
            <span class="sd-item-title"><span class="sd-code">${d.code}</span><b>${d.name}</b></span>
            <small>${d.tag}</small>
          </button>
          ${makeVoteButtons(d.id)}
        `;
        row.querySelector('.sd-item-pick').addEventListener('click', () => {
          activeDialogueId = d.id;
          pipeline.inspectedModelId = null;
          if (window.innerWidth < 900 && d.kind === 'scene') {
            drawerOpen = false;
          }
          if (onTriggerDialogue) onTriggerDialogue(d);
          render();
        });
        listEl.appendChild(row);
      });
    } else if (activeTab === 'slices') {
      const curSlice = getBlood() ? getBlood().sliceId : 0;
      pipeline.slices.forEach((s) => {
        const vote = pipeline.votes[s.id] || null;
        const isCur = curSlice === s.sliceIdx && !pipeline.inspectedModelId;
        const row = document.createElement('div');
        row.className = `sd-item${isCur ? ' active' : ''}${vote ? ` vote-${vote}` : ''}`;
        row.innerHTML = `
          <button type="button" class="sd-item-pick">
            <span class="sd-item-title"><span class="sd-code">${s.code}</span><b>${s.name}</b></span>
            <small>${s.genre} — ${s.tag}</small>
          </button>
          ${makeVoteButtons(s.id)}
        `;
        row.querySelector('.sd-item-pick').addEventListener('click', () => {
          pipeline.inspectedModelId = null;
          onSelectSlice(s.sliceIdx);
          render();
        });
        listEl.appendChild(row);
      });
    }
    wireVoteClicks(listEl);
  }

  function renderDetail() {
    if (activeTab === 'shaders') {
      const cfg = pipeline.getActiveShader();
      detailEl.innerHTML = `
        <div class="sd-sliders">
          <div class="sd-slider-head">
            <span>TWEAK: <b>${cfg.name}</b></span>
            <button type="button" id="sd-reset-ov">Reset</button>
          </div>
          <label for="sl-mix"><span>Effect Mix</span><input id="sl-mix" name="mix" type="range" min="0" max="1.4" step="0.05" value="${cfg.mix}"><b id="sv-mix">${Math.round(cfg.mix*100)}%</b></label>
          <label for="sl-bloom"><span>Bloom / Glow</span><input id="sl-bloom" name="bloom" type="range" min="0" max="2.0" step="0.05" value="${cfg.bloom}"><b id="sv-bloom">${Math.round(cfg.bloom*100)}%</b></label>
          <label for="sl-grit"><span>Outlines / Grit</span><input id="sl-grit" name="grit" type="range" min="0" max="2.0" step="0.05" value="${cfg.grit}"><b id="sv-grit">${Math.round(cfg.grit*100)}%</b></label>
          <label for="sl-res"><span>Internal Res</span><input id="sl-res" name="resScale" type="range" min="0.30" max="1.00" step="0.02" value="${cfg.resScale}"><b id="sv-res">${cfg.resScale.toFixed(2)}x</b></label>
        </div>
      `;
      $('#sd-reset-ov').addEventListener('click', () => { pipeline.resetActiveOverrides(); render(); });
      for (const [id, key, fmt] of [
        ['#sl-mix', 'mix', (v) => `${Math.round(v*100)}%`],
        ['#sl-bloom', 'bloom', (v) => `${Math.round(v*100)}%`],
        ['#sl-grit', 'grit', (v) => `${Math.round(v*100)}%`],
        ['#sl-res', 'resScale', (v) => `${v.toFixed(2)}x`],
      ]) {
        $(id).addEventListener('input', (e) => {
          const val = parseFloat(e.target.value);
          pipeline.setOverride(key, val);
          e.target.nextElementSibling.textContent = fmt(val);
        });
      }
    } else if (activeTab === 'fx') {
      const vt = pipeline.vfxTunables;
      const fx = pipeline.fxList[pipeline.activeFxIdx] || pipeline.fxList[0];
      detailEl.innerHTML = `
        <div class="sd-sliders">
          <div class="sd-slider-head">
            <span>SOLVER: <b>${fx.name}</b></span>
            <button type="button" id="sd-reset-vfx">Reset</button>
          </div>
          <label for="sl-vfire"><span>Fire &amp; Heat</span><input id="sl-vfire" name="fire" type="range" min="0" max="2.0" step="0.05" value="${vt.fire}"><b>${Math.round(vt.fire*100)}%</b></label>
          <label for="sl-vsmoke"><span>Smoke Plumes</span><input id="sl-vsmoke" name="smoke" type="range" min="0" max="2.0" step="0.05" value="${vt.smoke}"><b>${Math.round(vt.smoke*100)}%</b></label>
          <label for="sl-vwind"><span>Curl Wind</span><input id="sl-vwind" name="wind" type="range" min="0" max="2.0" step="0.05" value="${vt.wind}"><b>${Math.round(vt.wind*100)}%</b></label>
          <label for="sl-vash"><span>War Embers</span><input id="sl-vash" name="ash" type="range" min="0" max="2.0" step="0.05" value="${vt.ash}"><b>${Math.round(vt.ash*100)}%</b></label>
        </div>
      `;
      $('#sd-reset-vfx').addEventListener('click', () => {
        pipeline.resetVfxTunables();
        if (onSyncVfxTunables) onSyncVfxTunables();
        render();
      });
      for (const [id, key] of [
        ['#sl-vfire', 'fire'],
        ['#sl-vsmoke', 'smoke'],
        ['#sl-vwind', 'wind'],
        ['#sl-vash', 'ash'],
      ]) {
        $(id).addEventListener('input', (e) => {
          const val = parseFloat(e.target.value);
          pipeline.setVfxTunable(key, val);
          e.target.nextElementSibling.textContent = `${Math.round(val * 100)}%`;
          if (onSyncVfxTunables) onSyncVfxTunables();
        });
      }
    } else if (activeTab === 'models') {
      const m = pipeline.models.find((x) => x.id === pipeline.inspectedModelId) || pipeline.models[0];
      detailEl.innerHTML = `
        <dl class="sd-kv">
          <dt>Asset</dt><dd>${m.name}</dd>
          <dt>Budget</dt><dd>${m.tris} tris · ${m.size}</dd>
          <dt>Pipeline</dt><dd>${m.source}</dd>
        </dl>
      `;
    } else if (activeTab === 'audio') {
      const a = pipeline.audios.find((x) => x.id === activeAudioId) || pipeline.audios[1];
      detailEl.innerHTML = `
        <div class="sd-wave-box">
          <div class="sd-slider-head"><span>PCM WAVEFORM: <b>${a.name}</b></span><span>22.05 kHz</span></div>
          <canvas id="sd-wave-cv" width="280" height="46"></canvas>
        </div>
      `;
      const bl = getBlood();
      const pcm = bl ? bl.sfxPcm[a.sfxIdx] : new Float32Array(280);
      const wctx = $('#sd-wave-cv').getContext('2d');
      wctx.fillStyle = '#090c0e';
      wctx.fillRect(0, 0, 280, 46);
      wctx.strokeStyle = '#a3e635';
      wctx.lineWidth = 1.25;
      wctx.beginPath();
      for (let x = 0; x < 280; x++) {
        const idx = Math.floor((x / 280) * pcm.length);
        const y = 23 - pcm[idx] * 20;
        if (x === 0) wctx.moveTo(x, y);
        else wctx.lineTo(x, y);
      }
      wctx.stroke();
    } else if (activeTab === 'dialogue') {
      const d = pipeline.dialogues.find((x) => x.id === activeDialogueId) || pipeline.dialogues[0];
      detailEl.innerHTML = `
        <div class="sd-wave-box">
          <div class="sd-slider-head"><span>CODEC VOICE PCM: <b>${d.name}</b></span><span>22.05 kHz</span></div>
          <canvas id="sd-dlg-wave" width="280" height="42"></canvas>
        </div>
      `;
      const bl = getBlood();
      const pcm = bl?.codecPcm?.[d.voiceId ?? 0] || new Float32Array(280);
      const wctx = $('#sd-dlg-wave').getContext('2d');
      wctx.fillStyle = '#090c0e';
      wctx.fillRect(0, 0, 280, 42);
      wctx.strokeStyle = d.voiceId === 2 ? '#f87171' : (d.voiceId === 3 ? '#e879f9' : '#a3e635');
      wctx.lineWidth = 1.3;
      wctx.beginPath();
      for (let x = 0; x < 280; x++) {
        const idx = Math.floor((x / 280) * pcm.length);
        const y = 21 - pcm[idx] * 18;
        if (x === 0) wctx.moveTo(x, y);
        else wctx.lineTo(x, y);
      }
      wctx.stroke();
    } else if (activeTab === 'slices') {
      detailEl.innerHTML = `
        <div class="sd-cli-box">
          <span>Scaffold your next vertical slice idea:</span>
          <code>artery new mech-bridge "Mech Bridge Duel"</code>
        </div>
      `;
    } else {
      const l = pipeline.getActiveLighting();
      detailEl.innerHTML = `
        <dl class="sd-kv">
          <dt>Lighting Rig</dt><dd>${l.name}</dd>
          <dt>Fire Intensity</dt><dd>${Math.round(l.fireInt * 100)}%</dd>
        </dl>
      `;
    }
  }

  function render() {
    const cfg = pipeline.getActiveShader();
    const likes = Object.values(pipeline.votes).filter((v) => v === 'like').length;
    const skips = Object.values(pipeline.votes).filter((v) => v === 'dislike').length;

    drawerEl.classList.toggle('collapsed', !drawerOpen);
    $('#studio-toggle-btn').setAttribute('aria-expanded', drawerOpen ? 'true' : 'false');
    $('#stb-sub').textContent = `${cfg.code} · ${cfg.name}`;
    $('#sd-summary').textContent = `${likes} Liked · ${skips} Skipped · [ / ] Cycle`;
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
      activeTab = btn.dataset.tab;
      if (activeTab !== 'models' && pipeline.inspectedModelId) {
        pipeline.inspectedModelId = null;
        pipeline.meshDebugMode = 0;
      }
      render();
    });
    btn.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
      e.preventDefault();
      const next = tabButtons[(idx + (e.key === 'ArrowRight' ? 1 : tabButtons.length - 1)) % tabButtons.length];
      next.focus();
      next.click();
    });
  });

  $('#studio-toggle-btn').addEventListener('click', () => { drawerOpen = !drawerOpen; render(); });
  $('#sd-close').addEventListener('click', () => { drawerOpen = false; render(); });
  $('#sd-prev').addEventListener('click', () => { pipeline.setShaderIndex(pipeline.shaderIdx - 1); render(); });
  $('#sd-next').addEventListener('click', () => { pipeline.setShaderIndex(pipeline.shaderIdx + 1); render(); });

  $('#sd-export').addEventListener('click', async () => {
    const payload = JSON.stringify(pipeline.exportEngineStack(), null, 2);
    try { await navigator.clipboard.writeText(payload); } catch {}
    const btn = $('#sd-export');
    const old = btn.textContent;
    btn.textContent = 'Copied Stack JSON!';
    setTimeout(() => { btn.textContent = old; }, 1400);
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
    if (e.target && e.target.tagName === 'INPUT') return;
    if (e.code === 'BracketLeft') { pipeline.setShaderIndex(pipeline.shaderIdx - 1); render(); }
    else if (e.code === 'BracketRight') { pipeline.setShaderIndex(pipeline.shaderIdx + 1); render(); }
    else if (e.code === 'KeyL') { pipeline.setVote(pipeline.getActiveShader().id, 'like'); render(); }
    else if (e.code === 'KeyX') { pipeline.setVote(pipeline.getActiveShader().id, 'dislike'); render(); }
    else if (e.code === 'KeyC') { pipeline.splitEnabled = !pipeline.splitEnabled; render(); }
    else if (e.code === 'Tab') { e.preventDefault(); drawerOpen = !drawerOpen; render(); }
    else if (e.code === 'Escape' && drawerOpen && window.innerWidth < 900) { drawerOpen = false; render(); }
  });

  let lastHud = 0;
  function updateTelemetry(nowMs) {
    if (nowMs - lastHud < 160) return;
    lastHud = nowMs;
    const fpsEl = $('#fps-val');
    fpsEl.textContent = `${pipeline.fps} FPS`;
    fpsEl.style.color = pipeline.fps >= 55 ? '#4ade80' : pipeline.fps >= 35 ? '#fbbf24' : '#f87171';
    $('#fps-ms').textContent = `${pipeline.avgMs.toFixed(1)} ms · 1% ${pipeline.low1Fps}`;
    const st = pipeline.frameStats;
    $('#fps-meta').textContent = `${st.particles.toLocaleString()} pts · ${st.draws} draws · ${(st.tris / 1000).toFixed(1)}k tris`;
    const fxCountEl = $('#sd-fx-count');
    if (fxCountEl) fxCountEl.textContent = `${st.particles.toLocaleString()} / 8,192 live pts`;

    const w = 168, h = 22;
    sparkCtx.clearRect(0, 0, w, h);
    sparkCtx.fillStyle = 'rgba(255,255,255,0.08)';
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
    setTab: (t) => { activeTab = t; render(); },
    setDrawerOpen: (v) => { drawerOpen = Boolean(v); render(); },
  };
}
