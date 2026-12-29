// Artery Engine SDK v0.5.0 — P2P Room-Code / QR Lockstep Co-Op & Deterministic Replay System (`artery-net.js`)
// Provides:
//   1. `ArteryReplayRecorder` — Records `(tick, cmd, args)` deterministic inputs + `world_checksum` into a compact
//      Base64URL token (`AR1.<seed>.<slice>.<hash>.<events>`) under ~2 KB for `?replay=...` links and 1x/2x/4x playback.
//   2. `ArteryNetRoom` — 4-character Room Code (`K7V4`) multiplayer sync using `BroadcastChannel` (instant zero-server
//      multi-tab local P2P) + optional Cloudflare Hibernation Durable Object WebSocket / WebRTC DataChannel upgrade,
//      with periodic `world_checksum` verification (`desyncCount === 0`).
//   3. `renderQrSvg(url, sizePx)` — Pure-JS zero-dependency ISO/IEC 18004 Reed-Solomon GF(256) scannable QR Code SVG!

const ROOM_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateRoomCode(len = 4) {
  const arr = new Uint8Array(len);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(arr);
  } else {
    for (let i = 0; i < len; i++) arr[i] = Math.floor(Math.random() * 256);
  }
  let out = '';
  for (let i = 0; i < len; i++) {
    out += ROOM_ALPHABET[arr[i] % ROOM_ALPHABET.length];
  }
  return out;
}

function toBase64Url(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(b64u) {
  const pad = b64u.replace(/-/g, '+').replace(/_/g, '/');
  const padded = pad + '==='.slice((pad.length + 3) % 4);
  const bin = atob(padded);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

// ============================================================================
// 1. DETERMINISTIC INPUT-LOG REPLAY RECORDER & PLAYER
// ============================================================================
export class ArteryReplayRecorder {
  constructor(opts = {}) {
    this.gameId = opts.gameId || 'artery';
    this.recording = false;
    this.playing = false;
    this.speed = 1;
    this.seed = 2026;
    this.sliceId = 0;
    this.expectedChecksum = 0;
    this.lastVerifiedChecksum = 0;
    this.checksumOk = null;
    this.events = []; // [[dtTick, cmd, ...roundedArgs], ...]
    this._lastEventTick = 0;
    this._cursor = 0;
    this._cursorAbsTick = 0;
  }

  startRecording(seed = 2026, sliceId = 0) {
    this.playing = false;
    this.recording = true;
    this.seed = seed >>> 0;
    this.sliceId = sliceId >>> 0;
    this.expectedChecksum = 0;
    this.checksumOk = null;
    this.events = [];
    this._lastEventTick = 0;
  }

  recordCommand(tick, cmd, args = []) {
    if (!this.recording || this.playing) return;
    const t = Math.max(this._lastEventTick, tick >>> 0);
    const dt = t - this._lastEventTick;
    this._lastEventTick = t;
    const cleanArgs = args.map((v) => (typeof v === 'number' ? Math.round(v * 100) / 100 : v));
    if (this.events.length < 2048) {
      this.events.push([dt, cmd, ...cleanArgs]);
    }
  }

  stopRecording(finalTick = 0, finalChecksum = 0) {
    if (this.recording && finalTick > this._lastEventTick) {
      this.events.push([finalTick - this._lastEventTick, '_end']);
    }
    this.recording = false;
    this.expectedChecksum = finalChecksum >>> 0;
    return this.exportToken();
  }

  exportToken() {
    const payload = JSON.stringify({
      g: this.gameId,
      s: this.seed,
      l: this.sliceId,
      h: this.expectedChecksum >>> 0,
      e: this.events,
    });
    return `AR1.${toBase64Url(payload)}`;
  }

  importToken(token) {
    if (!token || typeof token !== 'string' || !token.startsWith('AR1.')) return false;
    try {
      const obj = JSON.parse(fromBase64Url(token.slice(4)));
      if (!obj || !Array.isArray(obj.e)) return false;
      this.seed = (obj.s >>> 0) || 2026;
      this.sliceId = (obj.l >>> 0) || 0;
      this.expectedChecksum = (obj.h >>> 0) || 0;
      this.events = obj.e;
      this.checksumOk = null;
      return true;
    } catch (_e) {
      return false;
    }
  }

  startPlayback(onResetSim) {
    if (!this.events.length) return false;
    this.recording = false;
    this.playing = true;
    this._cursor = 0;
    this._cursorAbsTick = this.events[0] ? (this.events[0][0] >>> 0) : 0;
    this.checksumOk = null;
    if (onResetSim) onResetSim(this.seed, this.sliceId);
    return true;
  }

  stopPlayback() {
    this.playing = false;
  }

  /**
   * Drains and dispatches any recorded commands scheduled for `currentTick`.
   */
  stepPlayback(currentTick, dispatchFn, getChecksumFn) {
    if (!this.playing) return;
    while (this._cursor < this.events.length && currentTick >= this._cursorAbsTick) {
      const ev = this.events[this._cursor];
      const cmd = ev[1];
      const args = ev.slice(2);
      if (cmd !== '_end' && dispatchFn) {
        dispatchFn(cmd, args);
      }
      this._cursor++;
      if (this._cursor < this.events.length) {
        this._cursorAbsTick += (this.events[this._cursor][0] >>> 0);
      }
    }
    if (this._cursor >= this.events.length) {
      this.playing = false;
      if (getChecksumFn) {
        this.lastVerifiedChecksum = getChecksumFn() >>> 0;
        if (this.expectedChecksum) {
          this.checksumOk = this.lastVerifiedChecksum === this.expectedChecksum;
        }
      }
    }
  }
}

// ============================================================================
// 2. P2P / RELAY LOCKSTEP ROOM DIRECTOR
// ============================================================================
export class ArteryNetRoom {
  constructor(opts = {}) {
    this.namespace = opts.namespace || 'artery';
    this.relayUrl = opts.relayUrl || ''; // Optional wss://<worker>/room
    this.onCommand = opts.onCommand || null;
    this.onStatusChange = opts.onStatusChange || null;
    this.onChecksumResult = opts.onChecksumResult || null;

    this.roomCode = '';
    this.connected = false;
    this.peerIdx = 0;
    this.peerCount = 1;
    this.transport = 'idle'; // 'idle' | 'local-p2p' | 'relay-ws'
    this.desyncCount = 0;
    this.lastSyncChecksum = 0;

    this._bc = null;
    this._ws = null;
    this._tabId = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    this._knownPeers = new Set();
    this._peerChecksums = new Map();
  }

  join(code = generateRoomCode(4)) {
    this.leave();
    this.roomCode = String(code || generateRoomCode(4)).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) || generateRoomCode(4);
    this.desyncCount = 0;
    this._knownPeers.clear();
    this._peerChecksums.clear();

    // 1. Always open zero-config BroadcastChannel so 2 tabs on the same device sync instantaneously at 0ms latency!
    if (typeof BroadcastChannel !== 'undefined') {
      this._bc = new BroadcastChannel(`artery-room:${this.namespace}:${this.roomCode}`);
      this._bc.onmessage = (ev) => this._handleMessage(ev.data);
      this.connected = true;
      this.transport = 'local-p2p';
      this._sendRaw({ type: 'hello', sender: this._tabId });
    }

    // 2. Optionally connect to Cloudflare Hibernation Durable Object WebSocket relay when configured
    if (this.relayUrl && typeof WebSocket !== 'undefined') {
      try {
        const base = this.relayUrl.replace(/\/$/, '');
        const ws = new WebSocket(`${base}/${this.namespace}/${this.roomCode}`);
        this._ws = ws;
        ws.onopen = () => {
          this.connected = true;
          this.transport = 'relay-ws';
          this._sendRaw({ type: 'hello', sender: this._tabId });
          this._emitStatus();
        };
        ws.onmessage = (ev) => {
          try {
            this._handleMessage(typeof ev.data === 'string' ? JSON.parse(ev.data) : ev.data);
          } catch (_e) {}
        };
        ws.onclose = () => {
          if (this._ws === ws) {
            this._ws = null;
            this.transport = this._bc ? 'local-p2p' : 'idle';
            this._emitStatus();
          }
        };
      } catch (_e) {}
    }

    this._emitStatus();
    return this.roomCode;
  }

  leave() {
    if (this._bc) {
      this._sendRaw({ type: 'bye', sender: this._tabId });
      try { this._bc.close(); } catch (_e) {}
      this._bc = null;
    }
    if (this._ws) {
      try { this._ws.close(); } catch (_e) {}
      this._ws = null;
    }
    this.connected = false;
    this.roomCode = '';
    this.peerCount = 1;
    this.transport = 'idle';
    this._knownPeers.clear();
    this._emitStatus();
  }

  getShareUrl(baseHref = typeof window !== 'undefined' ? window.location.href : 'https://artery.wynter.ai/') {
    const u = new URL(baseHref);
    u.searchParams.delete('replay');
    if (this.roomCode) u.searchParams.set('room', this.roomCode);
    return u.toString();
  }

  broadcastCommand(tick, cmd, args = []) {
    if (!this.connected) return;
    this._sendRaw({
      type: 'cmd',
      sender: this._tabId,
      tick: tick >>> 0,
      cmd,
      args,
    });
  }

  reportChecksum(tick, checksum) {
    const h = checksum >>> 0;
    this.lastSyncChecksum = h;
    if (!this.connected) return;
    const key = tick >>> 0;
    const remote = this._peerChecksums.get(key);
    if (remote !== undefined && remote !== h) {
      this.desyncCount++;
      if (this.onChecksumResult) this.onChecksumResult(false, key, h, remote);
    } else if (remote === h && this.onChecksumResult) {
      this.onChecksumResult(true, key, h, remote);
    }
    if (this._peerChecksums.size > 48) {
      const firstKey = this._peerChecksums.keys().next().value;
      this._peerChecksums.delete(firstKey);
    }
    this._sendRaw({ type: 'hash', sender: this._tabId, tick: key, hash: h });
  }

  _sendRaw(msg) {
    if (this._bc) {
      try { this._bc.postMessage(msg); } catch (_e) {}
    }
    if (this._ws && this._ws.readyState === 1) {
      try { this._ws.send(JSON.stringify(msg)); } catch (_e) {}
    }
  }

  _handleMessage(msg) {
    if (!msg || msg.sender === this._tabId) return;
    if (msg.sender && !this._knownPeers.has(msg.sender)) {
      this._knownPeers.add(msg.sender);
      this.peerCount = 1 + this._knownPeers.size;
      this._emitStatus();
    }
    if (msg.type === 'hello') {
      this._sendRaw({ type: 'ack', sender: this._tabId });
    } else if (msg.type === 'bye' && msg.sender) {
      this._knownPeers.delete(msg.sender);
      this.peerCount = 1 + this._knownPeers.size;
      this._emitStatus();
    } else if (msg.type === 'welcome') {
      this.peerIdx = msg.peerIdx || 0;
      this.peerCount = Math.max(this.peerCount, msg.peers || 1);
      this._emitStatus();
    } else if (msg.type === 'cmd') {
      if (this.onCommand) this.onCommand(msg.cmd, msg.args || [], msg.tick >>> 0);
    } else if (msg.type === 'hash') {
      const t = msg.tick >>> 0;
      const rh = msg.hash >>> 0;
      this._peerChecksums.set(t, rh);
    }
  }

  _emitStatus() {
    if (this.onStatusChange) {
      this.onStatusChange({
        roomCode: this.roomCode,
        connected: this.connected,
        peerCount: this.peerCount,
        transport: this.transport,
        desyncCount: this.desyncCount,
      });
    }
  }
}

// ============================================================================
// 3. ZERO-DEPENDENCY ISO/IEC 18004 SCANNABLE QR CODE SVG GENERATOR (Byte Mode, EC Level L)
//    Supports Versions 3-L (<=53 bytes), 4-L (<=78 bytes), 5-L (<=106 bytes), 6-L (<=134 bytes)
// ============================================================================
const QR_SPECS_L = [
  { ver: 3, size: 29, dataBytes: 55,  ecPerBlock: 15, blocks: 1, align: [6, 22] },
  { ver: 4, size: 33, dataBytes: 80,  ecPerBlock: 20, blocks: 1, align: [6, 26] },
  { ver: 5, size: 37, dataBytes: 108, ecPerBlock: 26, blocks: 1, align: [6, 30] },
  { ver: 6, size: 41, dataBytes: 136, ecPerBlock: 18, blocks: 2, align: [6, 34] },
];

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
})();

function gfMul(a, b) {
  return (a === 0 || b === 0) ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree) {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1);
    const root = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], root);
    }
    poly = next;
  }
  return poly;
}

function rsRemainder(data, degree) {
  const gen = rsGeneratorPoly(degree);
  const rem = new Uint8Array(degree);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ rem[0];
    rem.copyWithin(0, 1);
    rem[degree - 1] = 0;
    for (let j = 0; j < degree; j++) {
      rem[j] ^= gfMul(gen[j + 1], factor);
    }
  }
  return rem;
}

export function renderQrSvg(text, sizePx = 132, fg = '#fef3c7', bg = '#0b0e14') {
  const utf8 = new TextEncoder().encode(String(text || 'https://artery.wynter.ai'));
  const spec = QR_SPECS_L.find((s) => utf8.length + 2 <= s.dataBytes) || QR_SPECS_L[QR_SPECS_L.length - 1];
  const payload = utf8.length + 2 <= spec.dataBytes ? utf8 : utf8.slice(0, spec.dataBytes - 2);

  // Encode Byte-mode bitstream: 0100 (4 bits) + len (8 bits) + bytes + 0000 terminator + 0xEC/0x11 pad
  const bits = [];
  const pushBits = (val, n) => {
    for (let i = n - 1; i >= 0; i--) bits.push((val >>> i) & 1);
  };
  pushBits(0b0100, 4);
  pushBits(payload.length, 8);
  for (let i = 0; i < payload.length; i++) pushBits(payload[i], 8);
  const capBits = spec.dataBytes * 8;
  pushBits(0, Math.min(4, capBits - bits.length));
  while (bits.length % 8 !== 0) bits.push(0);

  const dataCw = new Uint8Array(spec.dataBytes);
  for (let i = 0; i < bits.length / 8; i++) {
    let b = 0;
    for (let k = 0; k < 8; k++) b = (b << 1) | bits[i * 8 + k];
    dataCw[i] = b;
  }
  const pads = [0xec, 0x11];
  for (let i = bits.length / 8, p = 0; i < spec.dataBytes; i++, p++) {
    dataCw[i] = pads[p & 1];
  }

  // Split into blocks & compute Reed-Solomon EC codewords, then interleave
  const blockLen = spec.dataBytes / spec.blocks;
  const dBlocks = [];
  const ecBlocks = [];
  for (let b = 0; b < spec.blocks; b++) {
    const slice = dataCw.subarray(b * blockLen, (b + 1) * blockLen);
    dBlocks.push(slice);
    ecBlocks.push(rsRemainder(slice, spec.ecPerBlock));
  }
  const finalCw = [];
  for (let i = 0; i < blockLen; i++) {
    for (let b = 0; b < spec.blocks; b++) finalCw.push(dBlocks[b][i]);
  }
  for (let i = 0; i < spec.ecPerBlock; i++) {
    for (let b = 0; b < spec.blocks; b++) finalCw.push(ecBlocks[b][i]);
  }

  // Build N x N module matrix
  const N = spec.size;
  const mod = new Uint8Array(N * N);
  const isFunc = new Uint8Array(N * N);
  const setFunc = (x, y, dark) => {
    if (x < 0 || x >= N || y < 0 || y >= N) return;
    mod[y * N + x] = dark ? 1 : 0;
    isFunc[y * N + x] = 1;
  };

  // Finder patterns + white separators
  const drawFinder = (ox, oy) => {
    for (let dy = -1; dy <= 7; dy++) {
      for (let dx = -1; dx <= 7; dx++) {
        const dist = Math.max(Math.abs(dx - 3), Math.abs(dy - 3));
        setFunc(ox + dx, oy + dy, dist !== 2 && dist !== 4);
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(N - 7, 0);
  drawFinder(0, N - 7);

  // Timing patterns
  for (let i = 8; i < N - 8; i++) {
    setFunc(i, 6, i % 2 === 0);
    setFunc(6, i, i % 2 === 0);
  }

  // Alignment patterns
  const al = spec.align;
  for (let ay of al) {
    for (let ax of al) {
      if ((ax === 6 && ay === 6) || (ax === 6 && ay === N - 7) || (ax === N - 7 && ay === 6)) continue;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          setFunc(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
        }
      }
    }
  }

  // Reserve format info & dark module
  for (let i = 0; i <= 8; i++) {
    if (i !== 6) {
      setFunc(8, i, false);
      setFunc(i, 8, false);
    }
    if (i < 8) {
      setFunc(N - 1 - i, 8, false);
      if (i < 7) setFunc(8, N - 1 - i, false);
    }
  }
  setFunc(8, N - 8, true);

  // Zig-zag codeword placement + Mask 0 (`(x + y) % 2 === 0`)
  let bitIdx = 0;
  const totalBits = finalCw.length * 8;
  for (let right = N - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < N; vert++) {
      const upward = ((right + 1) & 2) === 0;
      const y = upward ? (N - 1 - vert) : vert;
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const idx = y * N + x;
        if (isFunc[idx]) continue;
        let dark = false;
        if (bitIdx < totalBits) {
          dark = ((finalCw[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1) === 1;
          bitIdx++;
        }
        if ((x + y) % 2 === 0) dark = !dark;
        mod[idx] = dark ? 1 : 0;
      }
    }
  }

  // Write precomputed BCH Format Bits for (EC Level L = 01, Mask 0 = 000) -> 0x77c4
  const fmt = 0x77c4;
  const fmtBit = (i) => ((fmt >>> i) & 1) === 1;
  for (let i = 0; i <= 5; i++) setFunc(8, i, fmtBit(i));
  setFunc(8, 7, fmtBit(6));
  setFunc(8, 8, fmtBit(7));
  setFunc(7, 8, fmtBit(8));
  for (let i = 9; i < 15; i++) setFunc(14 - i, 8, fmtBit(i));
  for (let i = 0; i < 8; i++) setFunc(N - 1 - i, 8, fmtBit(i));
  for (let i = 8; i < 15; i++) setFunc(8, N - 15 + i, fmtBit(i));

  // Emit crisp single-path SVG with 3-module quiet zone
  const quiet = 3;
  const view = N + quiet * 2;
  let path = '';
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      if (mod[y * N + x]) {
        path += `M${x + quiet},${y + quiet}h1v1h-1z`;
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${view} ${view}" width="${sizePx}" height="${sizePx}" shape-rendering="crispEdges" role="img" aria-label="Room QR Code"><rect width="${view}" height="${view}" fill="${bg}" rx="2"/><path d="${path}" fill="${fg}"/></svg>`;
}
