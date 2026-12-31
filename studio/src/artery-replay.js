// Deterministic replays: the commands, the tick each one ran on, and the numbers that started it.
//
// AR2 recordings keep every argument exactly and have no command limit. A recording is split into
// parts, each with its own check, so a missing or damaged part is refused with a reason instead of
// playing back as a different game. AR1 links from older games still open.

const HEADER_VERSION = 2;
const PART_CHARS = 8000;
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });

const [INT, CENT, F32, F64, STR, TRUE, FALSE, NULL, JSON_VALUE] = Array(9).keys();
const REPEAT = 0;

function fnv(bytes) {
  let h = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) h = Math.imul(h ^ bytes[i], 0x01000193);
  return (h >>> 0).toString(36);
}

function toBase64Url(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 4096) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 4096));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(text) {
  const bin = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

class Writer {
  constructor() {
    this.bytes = new Uint8Array(1024);
    this.length = 0;
    this.view = new DataView(new ArrayBuffer(8));
  }
  put(chunk) {
    if (this.length + chunk.length > this.bytes.length) {
      const grown = new Uint8Array(Math.max(this.bytes.length * 2, this.length + chunk.length));
      grown.set(this.bytes);
      this.bytes = grown;
    }
    this.bytes.set(chunk, this.length);
    this.length += chunk.length;
  }
  varint(n) {
    const out = [];
    while (n > 127) { out.push((n % 128) | 128); n = Math.floor(n / 128); }
    out.push(n);
    this.put(out);
  }
  text(s) {
    const b = encoder.encode(s);
    this.varint(b.length);
    this.put(b);
  }
  value(tag, v) {
    if (tag === INT || tag === CENT) {
      const n = tag === INT ? v : Math.round(v * 100);
      this.varint(n < 0 ? -n * 2 - 1 : n * 2);
    } else if (tag === F32 || tag === F64) {
      const size = tag === F32 ? 4 : 8;
      if (tag === F32) this.view.setFloat32(0, v); else this.view.setFloat64(0, v);
      this.put(new Uint8Array(this.view.buffer, 0, size).slice());
    } else if (tag === STR) this.text(v);
    else if (tag === JSON_VALUE) this.text(JSON.stringify(v));
  }
  done() { return this.bytes.slice(0, this.length); }
}

class Reader {
  constructor(bytes) {
    this.bytes = bytes;
    this.at = 0;
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }
  take(n) {
    if (this.at + n > this.bytes.length) throw new Error('it ends early');
    this.at += n;
    return this.at - n;
  }
  varint() {
    let n = 0, scale = 1, b;
    do {
      b = this.bytes[this.take(1)];
      n += (b & 127) * scale;
      scale *= 128;
      if (n > Number.MAX_SAFE_INTEGER) throw new Error('it holds an impossible number');
    } while (b & 128);
    return n;
  }
  text() {
    const n = this.varint(), at = this.take(n);
    return decoder.decode(this.bytes.subarray(at, at + n));
  }
  value(tag) {
    switch (tag) {
      case INT: case CENT: {
        const z = this.varint(), n = z % 2 ? -(z + 1) / 2 : z / 2;
        return tag === INT ? n : n / 100;
      }
      case F32: return this.view.getFloat32(this.take(4));
      case F64: return this.view.getFloat64(this.take(8));
      case STR: return this.text();
      case TRUE: return true;
      case FALSE: return false;
      case NULL: return null;
      case JSON_VALUE: return JSON.parse(this.text());
      default: throw new Error('it holds an unknown value');
    }
  }
}

// The smallest form that reads back as exactly the same number
function tagOf(v) {
  if (typeof v === 'number') {
    if (Number.isSafeInteger(v) && Math.abs(v) < 2 ** 52 && !Object.is(v, -0)) return INT;
    if (Math.abs(v) < 1e9 && Math.round(v * 100) / 100 === v && !Object.is(v, -0) && Math.round(v * 100) !== 0) return CENT;
    return Object.is(Math.fround(v), v) ? F32 : F64;
  }
  if (typeof v === 'string') return STR;
  if (typeof v === 'boolean') return v ? TRUE : FALSE;
  if (v === null || v === undefined) return NULL;
  if (typeof v === 'object') return JSON_VALUE;
  throw new TypeError(`A replay can't store a ${typeof v}`);
}

function encode(header, events) {
  const out = new Writer();
  out.text(JSON.stringify(header));
  const known = new Map();
  let previous = null, repeats = 0;
  const flush = () => {
    if (repeats) { out.varint(REPEAT); out.varint(repeats); repeats = 0; }
  };
  for (const [dt, cmd, ...args] of events) {
    const tags = args.map(tagOf);
    const body = new Writer();
    body.varint(dt);
    args.forEach((v, i) => body.value(tags[i], v));
    const bytes = body.done();
    const shape = `${tags.join()}|${cmd}`;
    // Held input repeats itself, so a long run of the same command costs a few bytes
    if (previous?.shape === shape && previous.bytes.length === bytes.length && bytes.every((b, i) => b === previous.bytes[i])) {
      repeats++;
      continue;
    }
    flush();
    let index = known.get(shape);
    if (index) out.varint(index);
    else {
      index = known.size + 1;
      known.set(shape, index);
      out.varint(index);
      out.text(cmd);
      out.varint(tags.length);
      out.put(tags);
    }
    out.put(bytes);
    previous = { shape, bytes };
  }
  flush();
  return out.done();
}

function decode(bytes, maxEvents) {
  const r = new Reader(bytes);
  const header = JSON.parse(r.text());
  if (header?.v !== HEADER_VERSION) throw new Error(`it uses format ${header?.v}, and this game reads ${HEADER_VERSION}`);
  const whole = (n) => Number.isInteger(n) && n >= 0 && n <= 0xffffffff;
  if (!whole(header.s) || !whole(header.l) || !whole(header.t) || !whole(header.n) || !(header.h === null || whole(header.h))) throw new Error('its header is damaged');
  if (header.n > maxEvents) throw new Error(`it has ${header.n} commands, more than this game accepts`);
  const shapes = [], events = [];
  let previous = null, ticks = 0;
  while (r.at < bytes.length) {
    const index = r.varint();
    if (index === REPEAT) {
      const times = r.varint();
      if (!previous || times > header.n - events.length) throw new Error('its command count is wrong');
      for (let i = 0; i < times; i++) events.push(previous.slice());
      ticks += previous[0] * times;
      continue;
    }
    if (index === shapes.length + 1) {
      const cmd = r.text(), count = r.varint(), at = r.take(count);
      shapes.push({ cmd, tags: [...bytes.subarray(at, at + count)] });
    }
    const shape = shapes[index - 1];
    if (!shape) throw new Error('it names an unknown command');
    previous = [r.varint(), shape.cmd, ...shape.tags.map((tag) => r.value(tag))];
    ticks += previous[0];
    events.push(previous);
  }
  if (events.length !== header.n || ticks !== header.t) throw new Error('its command count is wrong');
  return { header, events };
}

function joinParts(input) {
  const parts = (Array.isArray(input) ? input : [input]).flatMap((s) => String(s).split(/[~\s]+/)).filter(Boolean);
  const found = [];
  let id, total;
  for (const part of parts) {
    const [format, run, index, count, check, data, extra] = part.split('.');
    if (format !== 'AR2' || !data || extra !== undefined || !/^\d{1,6}$/.test(index) || !/^\d{1,6}$/.test(count)) throw new Error("part of it isn't a replay");
    id ??= run;
    total ??= Number(count);
    if (run !== id || Number(count) !== total) throw new Error('its parts come from different recordings');
    if (Number(index) < 1 || Number(index) > total) throw new Error('a part has the wrong number');
    if (fnv(encoder.encode(data)) !== check) throw new Error(`part ${index} of ${total} is damaged`);
    found[Number(index) - 1] = data;
  }
  for (let i = 0; i < total; i++) if (!found[i]) throw new Error(`part ${i + 1} of ${total} is missing`);
  const bytes = fromBase64Url(found.join(''));
  if (fnv(bytes) !== id) throw new Error("its parts don't add up");
  return bytes;
}

export class ArteryReplayRecorder {
  constructor({ gameId = 'artery', map = '', build = '', hz = 60, maxEvents = 1_000_000 } = {}) {
    this.gameId = gameId;
    this.map = map;
    this.build = build;
    this.hz = hz;
    this.maxEvents = maxEvents;
    this.recording = false;
    this.playing = false;
    this.speed = 1;
    this.seed = 2026;
    this.sliceId = 0;
    this.finalTick = 0;
    this.expectedChecksum = null; // null when the recording didn't come with one
    this.lastVerifiedChecksum = 0;
    this.checksumOk = null;
    this.lateCommands = 0;
    this.lastError = '';
    this.events = []; // [[ticks since the last one, command, ...arguments], ...]
    this._problem = '';
    this._lastTick = 0;
    this._cursor = 0;
    this._cursorTick = 0;
  }

  startRecording(seed = 2026, sliceId = 0, { map = this.map, build = this.build } = {}) {
    this.playing = false;
    this.recording = true;
    this.seed = seed >>> 0;
    this.sliceId = sliceId >>> 0;
    this.map = map;
    this.build = build;
    this.expectedChecksum = null;
    this.checksumOk = null;
    this.finalTick = 0;
    this.events = [];
    this.lastError = '';
    this._problem = '';
    this._lastTick = 0;
  }

  // Record what the simulation was given, on the tick it was given. Returns false if it wasn't kept.
  recordCommand(tick, cmd, args = []) {
    if (!this.recording || this.playing || this._problem) return false;
    const t = tick >>> 0;
    if (t < this._lastTick) this._problem = 'the game restarted while it was recording';
    else if (this.events.length >= this.maxEvents) this._problem = `it passed ${this.maxEvents} commands`;
    if (this._problem) return false;
    const kept = args.map((v) => (tagOf(v) === JSON_VALUE ? JSON.parse(JSON.stringify(v)) : v ?? null));
    this.events.push([t - this._lastTick, String(cmd), ...kept]);
    this._lastTick = t;
    return true;
  }

  // Returns the token, or an empty string with the reason in lastError.
  stopRecording(finalTick = this._lastTick, finalChecksum = null) {
    if (this.recording) {
      const end = finalTick >>> 0;
      if (end > this._lastTick) {
        this.events.push([end - this._lastTick, '_end']);
        this._lastTick = end;
      } else if (end < this._lastTick) this._problem ||= 'the game restarted while it was recording';
      this.finalTick = this._lastTick;
      this.expectedChecksum = finalChecksum === null ? null : finalChecksum >>> 0;
    }
    this.recording = false;
    return this.exportToken();
  }

  // Everything so far as a token, while the recording carries on. For a bug report or a clip.
  snapshot(tick = this._lastTick, checksum = null) {
    const copy = Object.assign(new ArteryReplayRecorder(this), this, { events: this.events.slice() });
    const token = copy.stopRecording(tick, checksum);
    this.lastError = copy.lastError;
    return token;
  }

  // The recording as separate parts, for storage or messages with a size limit. Any order works
  // on the way back in. Empty when there's nothing complete to export.
  exportParts(partChars = PART_CHARS) {
    this.lastError = this.recording ? 'Stop recording first' : this._problem ? `This recording is incomplete: ${this._problem}` : this.events.length ? '' : 'Nothing is recorded yet';
    if (this.lastError) return [];
    const bytes = encode({
      v: HEADER_VERSION, g: this.gameId, s: this.seed, l: this.sliceId, t: this.finalTick,
      h: this.expectedChecksum, n: this.events.length, m: this.map, b: this.build, z: this.hz,
    }, this.events);
    const id = fnv(bytes), text = toBase64Url(bytes), size = Math.max(64, partChars);
    const total = Math.ceil(text.length / size);
    return Array.from({ length: total }, (_, i) => {
      const data = text.slice(i * size, (i + 1) * size);
      return `AR2.${id}.${i + 1}.${total}.${fnv(encoder.encode(data))}.${data}`;
    });
  }

  exportToken() {
    return this.exportParts().join('~');
  }

  // Takes a token, or the parts of one. On a refusal the current recording stays as it was and
  // lastError says what's wrong.
  importToken(token) {
    let next;
    try {
      if (!token?.length) throw new Error("it's empty");
      next = typeof token === 'string' && token.startsWith('AR1.') ? this._readV1(token) : this._readV2(token);
    } catch (e) {
      this.lastError = `Can't open this replay: ${e instanceof SyntaxError || e instanceof TypeError || e?.name === 'InvalidCharacterError' ? "it's damaged" : e.message}`;
      return false;
    }
    Object.assign(this, next, { recording: false, playing: false, checksumOk: null, lastError: '', _problem: '' });
    this._lastTick = this.finalTick;
    return true;
  }

  _readV2(token) {
    const { header: h, events } = decode(joinParts(token), this.maxEvents);
    if (h.g !== this.gameId) throw new Error(`it belongs to ${h.g}`);
    return { seed: h.s, sliceId: h.l, finalTick: h.t, expectedChecksum: h.h, map: h.m || '', build: h.b || '', hz: h.z || 60, events };
  }

  // The first format stopped at 2,048 commands without saying so, and used 0 for "no checksum".
  _readV1(token) {
    const obj = JSON.parse(decoder.decode(fromBase64Url(token.slice(4))));
    if (!Array.isArray(obj?.e) || !obj.e.every((e) => Array.isArray(e) && Number.isInteger(e[0]) && e[0] >= 0)) throw new Error("it's damaged");
    if (obj.e.filter((e) => e[1] !== '_end').length >= 2048) throw new Error('it reached the old 2,048 command limit, so the end is missing');
    return {
      seed: Number.isFinite(obj.s) ? obj.s >>> 0 : 2026, sliceId: obj.l >>> 0, expectedChecksum: (obj.h >>> 0) || null,
      finalTick: obj.e.reduce((sum, e) => sum + e[0], 0), map: '', build: '', hz: 60, events: obj.e,
    };
  }

  // A replay only repeats on the rules and map it was recorded with.
  matches({ map = this.map, build = this.build } = {}) {
    return map === this.map && build === this.build;
  }

  startPlayback(onResetSim) {
    if (!this.events.length || this._problem) return false;
    this.recording = false;
    this.playing = true;
    this.lateCommands = 0;
    this._cursor = 0;
    this._cursorTick = this.events[0][0];
    this.checksumOk = null;
    if (onResetSim) onResetSim(this.seed, this.sliceId);
    return true;
  }

  stopPlayback() {
    this.playing = false;
  }

  // Call before each simulation step with the tick about to run.
  stepPlayback(currentTick, dispatchFn, getChecksumFn) {
    if (!this.playing) return;
    while (this._cursor < this.events.length && currentTick >= this._cursorTick) {
      const [, cmd, ...args] = this.events[this._cursor];
      if (currentTick > this._cursorTick) this.lateCommands++;
      if (cmd !== '_end' && dispatchFn) dispatchFn(cmd, args);
      this._cursor++;
      if (this._cursor < this.events.length) this._cursorTick += this.events[this._cursor][0];
    }
    if (this._cursor < this.events.length) return;
    this.playing = false;
    if (!getChecksumFn) return;
    this.lastVerifiedChecksum = getChecksumFn() >>> 0;
    if (this.expectedChecksum !== null) this.checksumOk = this.lateCommands === 0 && this.lastVerifiedChecksum === this.expectedChecksum;
  }
}
