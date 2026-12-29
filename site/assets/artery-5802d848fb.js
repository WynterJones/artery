/* Artery (https://artery.wynter.ai) — Interactive 6-pipeline stage switcher, code tabs, copy & lightbox */

const PIPELINE_STAGE = {
  vfx: {
    tag: "core/src/particles.blood",
    title: "8,192-Particle Zero-GC Fire & Lit Smoke",
    body: "Steps 3D curl-vortex turbulence, thermal buoyancy, spark ground bounce, and an O(N) 16-bin camera-depth radix sort in ~0.30 ms/frame, drawn in 1 soft-depth WebGL2 call.",
    img: "/img/proof/shot-fire-smoke.webp",
    srcset: "/img/proof/shot-fire-smoke-720.webp 720w, /img/proof/shot-fire-smoke.webp 1280w",
    alt: "Artery Studio running 2,487 live fire, volumetric smoke, and bouncing spark particles at 60 FPS with 1% low at 60",
    studioHref: "/studio/?tab=fx&fx=fx_napalm",
    studioLabel: "Try 8K Fire Lab →",
    code: `// O(1) swap-remove + 16-bin camera-depth radix pack (zero heap allocs)
pub fn vfx_pack_gpu(mut ps: ParticleSystem, cam_x: f32, cam_y: f32, cam_z: f32, mut out: [f32]) -> u32
// Single premultiplied draw: hot blackbody fire cools into 3D sunlit smoke
gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, pCount);`
  },
  core: {
    tag: "artery_core + artery.wasm (93 KB)",
    title: "Q16.16 Deterministic Multi-Slice Core",
    body: "Generational HandlePool, 4096-step parabolic trig LUT, and 60 Hz fixed-point physics produce identical frame checksums in native ARM64 CLI and zero-import WASM.",
    img: "/img/proof/shot-overpass-rts.webp",
    srcset: "/img/proof/shot-overpass-rts-720.webp 720w, /img/proof/shot-overpass-rts.webp 1280w",
    alt: "Sector 04 Overpass combined-arms RTS vertical slice running at 60 FPS inside Artery Studio",
    studioHref: "/studio/?slice=0&tab=shaders",
    studioLabel: "Play Overpass RTS →",
    code: `pub struct Handle { pub index: u32, pub gen: u32 }
// Verified native <-> wasm32 parity via 'artery verify':
// rts_hash=1251120570 · blitz_hash=589454302 · WASM imports=[]`
  },
  models: {
    tag: "Hunyuan3D-2.1 -> Baku Blender 5.3",
    title: "AI Sculpt to PS2 GLB & Wireframe Rigging",
    body: "Welds 250k-tri sculpts, decimates to 972–4,198 tris with 0 degenerate triangles, bakes normal maps, and locks hard-surface SCAR-H rifles & magma great-axes to hand pivots.",
    img: "/img/proof/shot-wireframe-rig.webp",
    srcset: "/img/proof/shot-wireframe-rig-720.webp 720w, /img/proof/shot-wireframe-rig.webp 1280w",
    alt: "360-degree 3D Model Turntable in Artery Studio showing anti-aliased GPU barycentric wireframe on the Hellbrute and Molten Great-Axe",
    studioHref: "/studio/?model=hellbrute&wire=1",
    studioLabel: "Inspect 3D Wireframes →",
    code: `node pipelines/model-ps2.mjs --image refs/hellbrute.png \\
  --name hellbrute --provider hunyuan-free --tris 4200 --height 2.55
// GPU Barycentric Wireframe + World Normals + Clay Sculpt modes built in`
  },
  shaders: {
    tag: "10 Shaders + Blood 16x16x16 3D LUTs",
    title: "PS2 Post-Process & Hardware sampler3D LUTs",
    body: "artery.wasm synthesizes five 16x16x16 .cube color-grading tables at boot for WebGL2 TEXTURE_3D, paired with draggable A/B split-wipe comparison and JSON preset export.",
    img: "/img/proof/shot-canyon-nvg.webp",
    srcset: "/img/proof/shot-canyon-nvg-720.webp 720w, /img/proof/shot-canyon-nvg.webp 1280w",
    alt: "Slice 02 Iron Canyon Blitz running Military Phosphor NVG / Hot-FLIR Blood 3D LUT shader at 60 FPS",
    studioHref: "/studio/?slice=1&shader=flir_nvg",
    studioLabel: "Play Canyon Blitz →",
    code: `artery lut 0 dist/ps2-golden.cube   # Export standard 16x16x16 .cube file
vec3 uvw = clamp(c, 0.0, 1.0) * (15.0 / 16.0) + (0.5 / 16.0);
vec3 graded = texture(uLut3D, uvw).rgb;`
  },
  spatial: {
    tag: "core/src/spatial.blood",
    title: "BVH Raycasting & Runtime 3D Canyon Extrusion",
    body: "Slice 02's jagged volcanic canyon walls aren't a static download — artery.wasm triangulates 2D polygons via Earcut and extrudes UV-mapped 3D cliff meshes at boot.",
    img: "/img/proof/shot-canyon-nvg.webp",
    srcset: "/img/proof/shot-canyon-nvg-720.webp 720w, /img/proof/shot-canyon-nvg.webp 1280w",
    alt: "Blood-extruded basalt canyon walls in Slice 02 Iron Canyon Blitz",
    studioHref: "/studio/?slice=1",
    studioLabel: "Drive M41 Tank →",
    code: `pub fn earcut_2d(pts_xz: [f32]) -> Vec<u32>
pub fn extrude_poly_3d(pts_xz: [f32], y_bot: f32, y_top: f32, uv_s: f32, mut out: [f32]) -> u32
pub fn bvh_raycast(tree: BvhTree, orig: Vec3, dir: Vec3, max_t: f32) -> RayHit`
  },
  audio: {
    tag: "core/src/lut_sfx.blood (22,050 Hz PCM)",
    title: "Zero-Download Procedural Game Audio",
    body: "Synthesizes 5.56mm rifle cracks, 90mm tank cannon booms, incoming artillery whistles, molten axe cleaves, radio chirps, and turbine nitro spools in WASM memory at boot.",
    img: "/img/proof/shot-overpass-rts.webp",
    srcset: "/img/proof/shot-overpass-rts-720.webp 720w, /img/proof/shot-overpass-rts.webp 1280w",
    alt: "Artery Studio with procedural Blood PCM soundboard and waveform oscilloscope",
    studioHref: "/studio/?tab=audio",
    studioLabel: "Open PCM Soundboard →",
    code: `artery sfx 1 dist/cannon-90mm.wav   # Export 16-bit 22.05 kHz RIFF WAV
// In browser: zero .mp3/.wav network requests, zero decoding latency
e.artery_synth_sfx(sfxId, ptr, sampleLen);`
  },
  dialogue: {
    tag: "core/src/dialogue.blood + artery-dialogue-pack",
    title: "Diegetic Dual-Portrait Codec & Branching Dialogue",
    body: "Packs painted PS2 bust portraits into 1 WebP strip, verifies acyclic dialogue graphs & console line budgets in Go, and drives chamfered dual-CRT codec choices + 22.05 kHz Blood voice blips.",
    img: "/img/proof/shot-overpass-rts.webp",
    srcset: "/img/proof/shot-overpass-rts-720.webp 720w, /img/proof/shot-overpass-rts.webp 1280w",
    alt: "Artery Studio Dual-Portrait Tactical Radio Codec and branching gameplay choice blades",
    studioHref: "/studio/?tab=dialogue&dialogue=studio_overpass_codec",
    studioLabel: "Try Branching Codec →",
    code: `artery-dialogue-pack --manifest pipelines/dialogue-manifest.json \\
  --ui-out site/assets/ui --js-out site/src/dialogue-data.js
// Bloodlang deterministic branching machine + 5 character voice-blip synths
pub fn synth_codec_blip_f32(voice_id: u32, mut out: [f32]) -> u32`
  }
};

function initCopyButtons() {
  document.querySelectorAll("[data-copy-target]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const sel = btn.getAttribute("data-copy-target");
      const target = sel ? document.querySelector(sel) : null;
      if (!target) return;
      const text = (target.textContent || "").trim();
      try {
        await navigator.clipboard.writeText(text);
        const prev = btn.textContent;
        btn.setAttribute("data-copied", "true");
        btn.textContent = "Copied";
        setTimeout(() => {
          btn.removeAttribute("data-copied");
          btn.textContent = prev;
        }, 1500);
      } catch {}
    });
  });
}

function initTabs() {
  document.querySelectorAll("[data-tabs]").forEach((deck) => {
    const tabs = Array.from(deck.querySelectorAll('[role="tab"]'));
    const panels = Array.from(deck.querySelectorAll('[role="tabpanel"]'));

    function activate(nextTab, focusIt = false) {
      const targetId = nextTab.getAttribute("aria-controls");
      tabs.forEach((t) => {
        const active = t === nextTab;
        t.setAttribute("aria-selected", active ? "true" : "false");
        t.tabIndex = active ? 0 : -1;
      });
      panels.forEach((p) => {
        p.hidden = p.id !== targetId;
      });
      if (focusIt) nextTab.focus();
    }

    tabs.forEach((tab, idx) => {
      tab.tabIndex = tab.getAttribute("aria-selected") === "true" ? 0 : -1;
      tab.addEventListener("click", () => activate(tab, false));
      tab.addEventListener("keydown", (ev) => {
        if (ev.key === "ArrowRight" || ev.key === "ArrowLeft") {
          ev.preventDefault();
          const dir = ev.key === "ArrowRight" ? 1 : -1;
          const next = tabs[(idx + dir + tabs.length) % tabs.length];
          activate(next, true);
        }
      });
    });
  });
}

function initPipelineStage() {
  const pills = Array.from(document.querySelectorAll("[data-stage-pick]"));
  if (!pills.length) return;
  const imgEl = document.getElementById("stage-img");
  const tagEl = document.getElementById("insp-tag");
  const titleEl = document.getElementById("insp-title");
  const bodyEl = document.getElementById("insp-body");
  const codeEl = document.getElementById("insp-code");
  const ctaEl = document.getElementById("stage-launch-btn");

  function select(key) {
    const d = PIPELINE_STAGE[key] || PIPELINE_STAGE.vfx;
    if (imgEl) {
      imgEl.src = d.img;
      imgEl.srcset = d.srcset;
      imgEl.alt = d.alt;
    }
    if (tagEl) tagEl.textContent = d.tag;
    if (titleEl) titleEl.textContent = d.title;
    if (bodyEl) bodyEl.textContent = d.body;
    if (codeEl) codeEl.textContent = d.code;
    if (ctaEl) {
      ctaEl.href = d.studioHref;
      ctaEl.textContent = d.studioLabel;
    }
    pills.forEach((p) => {
      const on = p.getAttribute("data-stage-pick") === key;
      p.classList.toggle("is-active", on);
      p.setAttribute("aria-pressed", on ? "true" : "false");
    });
  }

  pills.forEach((pill) => {
    pill.addEventListener("click", () => select(pill.getAttribute("data-stage-pick") || "vfx"));
  });
}

function initLightbox() {
  const dialog = document.getElementById("proof-lightbox");
  if (!dialog) return;
  const img = document.getElementById("lightbox-img");
  const cap = document.getElementById("lightbox-caption");
  const closeBtn = document.getElementById("lightbox-close");

  document.querySelectorAll("[data-lightbox-src]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const src = btn.getAttribute("data-lightbox-src") || "";
      const title = btn.getAttribute("data-lightbox-title") || "Artery Studio capture";
      const alt = btn.getAttribute("data-lightbox-alt") || title;
      if (img) {
        img.src = src;
        img.alt = alt;
      }
      if (cap) cap.textContent = title;
      dialog.showModal();
    });
  });

  closeBtn?.addEventListener("click", () => dialog.close());

  if (!("closedBy" in HTMLDialogElement.prototype)) {
    dialog.addEventListener("click", (event) => {
      if (event.target !== dialog) return;
      const r = dialog.getBoundingClientRect();
      const inside = r.top <= event.clientY && event.clientY <= r.top + r.height && r.left <= event.clientX && event.clientX <= r.left + r.width;
      if (!inside) dialog.close();
    });
  }
}

function initDocsToc() {
  const links = Array.from(document.querySelectorAll(".toc-list a[href^='#']"));
  if (!links.length) return;
  const byId = new Map();
  links.forEach((link) => {
    const id = (link.getAttribute("href") || "").slice(1);
    if (id) byId.set(id, link);
  });
  const sections = Array.from(byId.keys())
    .map((id) => document.getElementById(id))
    .filter(Boolean);
  if (!sections.length) return;

  function setActive(activeId) {
    links.forEach((link) => {
      const match = link.getAttribute("href") === `#${activeId}`;
      link.classList.toggle("is-active", match);
    });
  }

  links.forEach((link) => {
    link.addEventListener("click", () => {
      const id = (link.getAttribute("href") || "").slice(1);
      if (id) setActive(id);
    });
  });

  if (!("IntersectionObserver" in window)) return;
  const visible = new Set();
  const io = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) visible.add(entry.target.id);
        else visible.delete(entry.target.id);
      });
      const current = sections.find((sec) => visible.has(sec.id));
      if (current) setActive(current.id);
    },
    { rootMargin: "-96px 0px -62% 0px", threshold: [0, 0.2] },
  );
  sections.forEach((sec) => io.observe(sec));
}

initCopyButtons();
initTabs();
initPipelineStage();
initLightbox();
initDocsToc();
