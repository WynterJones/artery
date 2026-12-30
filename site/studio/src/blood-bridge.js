// Artery Engine — Zero-GC WebAssembly Host Bridge (`artery.wasm`, 55.7 KB, 0 imports)
// Connects deterministic Blood simulation, 3D .cube LUT generation,
// 22,050 Hz procedural PCM SFX synthesis, and 2D->3D Earcut mesh extrusion to WebGL2 & WebAudio.

export class ArteryBloodEngine {
  constructor(instance) {
    this.e = instance.exports;
    if (this.e.__wasm_call_ctors) this.e.__wasm_call_ctors();

    this.unitStride = this.e.artery_unit_stride(); // 16 floats
    this.projStride = this.e.artery_proj_stride(); // 8 floats
    this.evtStride  = this.e.artery_evt_stride();  // 8 floats
    this.partStride = this.e.artery_part_stride(); // 12 floats

    // Preallocate persistent zero-GC scratch buffers inside Blood WASM linear memory
    this.maxUnits = 32;
    this.maxProjs = 64;
    this.maxEvts  = 64;
    this.maxParticles = this.e.artery_part_max(); // 8192
    this.unitCapFloats = this.maxUnits * this.unitStride;
    this.projCapFloats = this.maxProjs * this.projStride;
    this.evtCapFloats  = this.maxEvts  * this.evtStride;
    this.partCapFloats = this.maxParticles * this.partStride;

    this.unitPtr = this.e.blood_alloc(this.unitCapFloats * 4, 4);
    this.projPtr = this.e.blood_alloc(this.projCapFloats * 4, 4);
    this.evtPtr  = this.e.blood_alloc(this.evtCapFloats  * 4, 4);
    this.partPtr = this.e.blood_alloc(this.partCapFloats * 4, 4);
    this.lutPtr  = this.e.blood_alloc(16 * 16 * 16 * 4 * 4, 4);

    this.sliceId = 0;
    this.seed = 2026;
    this.handle = this.e.artery_create(this.seed, this.sliceId);

    // Synthesize all 6 procedural Blood PCM SFX buffers once at boot!
    this.sfxPcm = [];
    for (let id = 0; id < 6; id++) {
      const len = this.e.artery_sfx_len(id);
      const ptr = this.e.blood_alloc(len * 4, 4);
      this.e.artery_synth_sfx(id, ptr, len);
      const copy = new Float32Array(len);
      copy.set(new Float32Array(this.e.memory.buffer, ptr, len));
      this.e.blood_free(ptr, len * 4, 4);
      this.sfxPcm.push(copy);
    }

    // Synthesize all 5 character Codec Voice Blip & Radio Squelch PCM buffers once at boot!
    this.codecPcm = [];
    if (this.e.artery_codec_blip_len && this.e.artery_synth_codec_blip) {
      for (let vid = 0; vid < 5; vid++) {
        const len = this.e.artery_codec_blip_len(vid);
        const ptr = this.e.blood_alloc(len * 4, 4);
        this.e.artery_synth_codec_blip(vid, ptr, len);
        const copy = new Float32Array(len);
        copy.set(new Float32Array(this.e.memory.buffer, ptr, len));
        this.e.blood_free(ptr, len * 4, 4);
        this.codecPcm.push(copy);
      }
    }

    // Generate all 5 Blood 16x16x16 3D Color-Grading LUTs once at boot!
    this.luts3d = [];
    for (let p = 0; p < 5; p++) {
      this.e.artery_fill_lut3d(p, this.lutPtr, 16384);
      const src = new Float32Array(this.e.memory.buffer, this.lutPtr, 16384);
      const bytes = new Uint8Array(16384);
      for (let i = 0; i < 16384; i++) {
        bytes[i] = Math.max(0, Math.min(255, Math.round(src[i] * 255)));
      }
      this.luts3d.push(bytes);
    }
  }

  static async load(url = './assets/artery.wasm?v=47b58148b4') {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Failed to fetch ${url}: ${res.status}`);
    const bytes = await res.arrayBuffer();
    const { instance } = await WebAssembly.instantiate(bytes, {});
    return new ArteryBloodEngine(instance);
  }

  reset(sliceId = this.sliceId, seed = this.seed) {
    this.sliceId = sliceId;
    this.seed = seed;
    this.e.artery_reset(this.handle, seed, sliceId);
  }

  step() {
    this.e.artery_step(this.handle);
  }

  checksum() {
    return this.e.artery_checksum(this.handle) >>> 0;
  }

  tick() { return this.e.artery_tick(this.handle) >>> 0; }
  kills() { return this.e.artery_kills(this.handle) >>> 0; }
  wave() { return this.e.artery_wave(this.handle) >>> 0; }
  strikeCdSec() { return (this.e.artery_strike_cd_ms(this.handle) >>> 0) / 1000; }
  focusIdx() { return this.e.artery_focus_idx(this.handle); }

  selectMode(mode) { this.e.artery_select_mode(this.handle, mode); }
  selectSingle(idx) { this.e.artery_select_single(this.handle, idx); }
  selectBox(mask) { this.e.artery_select_box(this.handle, mask >>> 0); }

  cmdMove(wx, wz, attackMove = false) {
    this.e.artery_cmd_move(this.handle, wx, wz, attackMove ? 1 : 0);
  }

  cmdFocus(enemyIdx) {
    this.e.artery_cmd_focus(this.handle, enemyIdx);
  }

  cmdAirstrike(wx, wz) {
    this.e.artery_cmd_airstrike(this.handle, wx, wz);
  }

  setVehicleInput(throttle, steer, boost, fire, aimX, aimZ) {
    this.e.artery_set_vehicle_input(this.handle, throttle, steer, boost ? 1 : 0, fire ? 1 : 0, aimX, aimZ);
  }

  particleCount() {
    return this.e.artery_part_count(this.handle) >>> 0;
  }

  setVfxTunables(fireMult, smokeMult, windMult, ashMult) {
    this.e.artery_vfx_set_tunables(this.handle, fireMult, smokeMult, windMult, ashMult);
  }

  spawnFxPreset(presetId, x, y, z) {
    this.e.artery_vfx_spawn_preset(this.handle, presetId >>> 0, x, y, z);
  }

  stepAndPackParticles(dt, camPos) {
    this.e.artery_vfx_step(this.handle, dt);
    const count = this.e.artery_vfx_pack(this.handle, camPos[0], camPos[1], camPos[2], this.partPtr, this.partCapFloats) >>> 0;
    return {
      count,
      buf: new Float32Array(this.e.memory.buffer, this.partPtr, count * this.partStride),
    };
  }

  readUnits() {
    const count = this.e.artery_copy_units(this.handle, this.unitPtr, this.unitCapFloats);
    return { count, buf: new Float32Array(this.e.memory.buffer, this.unitPtr, count * this.unitStride) };
  }

  readProjectiles() {
    const count = this.e.artery_copy_projs(this.handle, this.projPtr, this.projCapFloats);
    return { count, buf: new Float32Array(this.e.memory.buffer, this.projPtr, count * this.projStride) };
  }

  drainEvents() {
    const count = this.e.artery_copy_events(this.handle, this.evtPtr, this.evtCapFloats);
    const out = [];
    if (count > 0) {
      const b = new Float32Array(this.e.memory.buffer, this.evtPtr, count * this.evtStride);
      for (let i = 0; i < count; i++) {
        const o = i * 8;
        out.push({
          kind: Math.round(b[o]),
          x0: b[o + 1], y0: b[o + 2], z0: b[o + 3],
          x1: b[o + 4], y1: b[o + 5], z1: b[o + 6],
          val: b[o + 7],
        });
      }
      this.e.artery_clear_events(this.handle);
    }
    return out;
  }

  // Extrude a 2D polygon [x0,z0, x1,z1, ...] into a WebGL2-ready RigGroup via Blood `earcut_2d` + `extrude_poly_3d`!
  extrudePolygonGroup(ptsXZ, yBot, yTop, uvScale, matName = 'tex_ember', baseCol = [0.42, 0.34, 0.32, 1], opts = {}) {
    const nPts = Math.floor(ptsXZ.length / 2);
    if (nPts < 3) {
      return {
        bone: opts.bone || 'root',
        mat: matName,
        baseCol,
        positions: new Float32Array(0),
        normals: new Float32Array(0),
        uvs: new Float32Array(0),
        vertexCount: 0,
        triangles: 0,
        castShadow: opts.castShadow !== false,
      };
    }

    // Enforce positive shoelace area so JS + Blood always agree on cap/wall winding
    let area = 0;
    for (let i = 0; i < nPts; i++) {
      const j = (i + 1) % nPts;
      area += ptsXZ[i * 2] * ptsXZ[j * 2 + 1] - ptsXZ[j * 2] * ptsXZ[i * 2 + 1];
    }
    let cleanPts = ptsXZ;
    if (area < 0) {
      cleanPts = new Float32Array(nPts * 2);
      for (let i = 0; i < nPts; i++) {
        const src = (nPts - 1 - i) * 2;
        cleanPts[i * 2] = ptsXZ[src];
        cleanPts[i * 2 + 1] = ptsXZ[src + 1];
      }
    }

    const nFloats = cleanPts.length;
    const pPtr = this.e.blood_alloc(nFloats * 4, 4);
    new Float32Array(this.e.memory.buffer, pPtr, nFloats).set(cleanPts);

    const maxVerts = nPts * 12;
    const outFloats = maxVerts * 8;
    const outPtr = this.e.blood_alloc(outFloats * 4, 4);
    const vertCount = this.e.artery_extrude_poly(pPtr, nFloats, yBot, yTop, uvScale, outPtr, outFloats);

    const capVertCount = Math.max(0, (nPts - 2) * 3);
    const addBottomCap = Boolean(opts.bottomCap) && capVertCount > 0 && vertCount >= capVertCount;
    const totalVerts = vertCount + (addBottomCap ? capVertCount : 0);

    const raw = new Float32Array(this.e.memory.buffer, outPtr, vertCount * 8);
    const positions = new Float32Array(totalVerts * 3);
    const normals   = new Float32Array(totalVerts * 3);
    const uvs       = new Float32Array(totalVerts * 2);
    for (let i = 0; i < vertCount; i++) {
      const s = i * 8;
      positions[i*3]   = raw[s];     positions[i*3+1] = raw[s+1]; positions[i*3+2] = raw[s+2];
      normals[i*3]     = raw[s+3];   normals[i*3+1]   = raw[s+4]; normals[i*3+2]   = raw[s+5];
      uvs[i*2]         = raw[s+6];   uvs[i*2+1]       = raw[s+7];
    }

    // Optional -Y bottom cap for overhanging tunnel lintels & floating archways
    if (addBottomCap) {
      let dst = vertCount;
      for (let t = 0; t + 2 < capVertCount; t += 3) {
        for (const srcIdx of [t, t + 2, t + 1]) {
          const s = srcIdx * 8;
          positions[dst * 3]     = raw[s];
          positions[dst * 3 + 1] = yBot;
          positions[dst * 3 + 2] = raw[s + 2];
          normals[dst * 3]       = 0;
          normals[dst * 3 + 1]   = -1;
          normals[dst * 3 + 2]   = 0;
          uvs[dst * 2]           = raw[s + 6];
          uvs[dst * 2 + 1]       = raw[s + 7];
          dst++;
        }
      }
    }

    this.e.blood_free(pPtr, nFloats * 4, 4);
    this.e.blood_free(outPtr, outFloats * 4, 4);

    return {
      bone: opts.bone || 'root',
      mat: matName,
      baseCol,
      positions,
      normals,
      uvs,
      vertexCount: totalVerts,
      triangles: totalVerts / 3,
      castShadow: opts.castShadow !== false,
    };
  }
}

// WebAudio player backed directly by Blood WASM synthesized PCM buffers!
export class ArteryAudioBank {
  constructor(bloodEngine) {
    this.blood = bloodEngine;
    this.ac = null;
    this.buffers = [];
    this.muted = false;
    this.loopSource = null;
  }

  unlock() {
    if (!this.ac) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ac = new AC();
      for (const pcm of this.blood.sfxPcm) {
        const buf = this.ac.createBuffer(1, pcm.length, 22050);
        buf.getChannelData(0).set(pcm);
        this.buffers.push(buf);
      }
    }
    if (this.ac && this.ac.state === 'suspended') {
      this.ac.resume().catch(() => {});
    }
  }

  stopPreviewLoop() {
    if (this.loopSource) {
      try { this.loopSource.stop(); } catch {}
      try { this.loopSource.disconnect(); } catch {}
      this.loopSource = null;
    }
  }

  play(sfxId, gainVal = 0.24, rateJitter = 0.04, baseRate = 1.0, loop = false) {
    if (this.muted || !this.ac || !this.buffers[sfxId]) return;
    if (loop) this.stopPreviewLoop();
    const src = this.ac.createBufferSource();
    src.buffer = this.buffers[sfxId];
    src.loop = Boolean(loop);
    src.playbackRate.value = Math.max(0.35, Math.min(2.2, baseRate * (1.0 + (Math.random() - 0.5) * rateJitter * 2.0)));
    const g = this.ac.createGain();
    g.gain.value = gainVal;
    src.connect(g);
    g.connect(this.ac.destination);
    src.start();
    if (loop) this.loopSource = src;
  }
}
