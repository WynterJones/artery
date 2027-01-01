// Auto-save to the browser. A save only counts once the browser has accepted it.
//
// A change stays pending until a write succeeds, so a full or missing store never loses it quietly.
// The save before this one is kept in a second slot, and a damaged save falls back to it. A save this
// build can't read (from a newer version, or one whose migration failed) is left alone, not replaced.

export const SaveStatus = Object.freeze({
  SAVED: 'saved', // everything is stored
  PENDING: 'pending', // a change is waiting for its write
  FAILED: 'failed', // the browser refused the write, usually because it's full
  UNAVAILABLE: 'unavailable', // this browser or page has no storage
  LOCKED: 'locked', // the stored save can't be read by this build, so it isn't overwritten
});

export function fnv1aHex(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, '0');
}

function createDefaultSavePayload(gameId) {
  return {
    schemaVersion: 1,
    gameId,
    updatedAt: Date.now(),
    campaign: {
      activeStage: 1,
      highestStageUnlocked: 1,
      difficulty: 1,
      savedCredits: 160,
      hasActiveRun: false,
      campaignsWon: 0,
    },
    progression: {
      xp: 0,
      rankLevel: 1,
      warStarsEarned: 1, // Start new commanders with 1 War Star so they can test an Armory upgrade right away!
      warStarsSpent: 0,
      upgrades: {
        sabot_90mm: 0,
        slush_hopper: 0,
        reactive_hull: 0,
        reno_magnetics: 0,
      },
      medals: [],
    },
    records: {
      totalKills: 0,
      totalSpins: 0,
      totalJackpots: 0,
      bridgesWelded: 0,
      bossesSlain: 0,
      byUnitKind: {
        0: { deployed: 0, slain: 0 }, // Marine
        1: { deployed: 0, slain: 0 }, // M41 Tank
        2: { deployed: 0, slain: 0 }, // Hellbrute
        3: { deployed: 0, slain: 0 }, // Gore-Stalker
        4: { deployed: 0, slain: 0 }, // Demon Warlock
        5: { deployed: 0, slain: 0 }, // Winged Arch-Demon
      },
    },
    dialogue: {
      seenScenes: [],
      seenBarks: [],
      flags: [],
      voiceFxOverride: 'auto',
    },
    settings: {
      muted: false,
      ambience: true,
      shaderId: null,
      lightingId: null,
      uiSkinId: null,
      voiceFxOverride: 'auto',
      tabCloseGuard: true,
      isPremium: false,
      skipBootCards: false,
    },
  };
}

const isPlain = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

function withDefaults(defaults, loaded) {
  if (!isPlain(loaded)) return structuredClone(defaults);
  const out = { ...loaded };
  for (const [k, value] of Object.entries(defaults)) {
    if (out[k] === undefined || out[k] === null) out[k] = structuredClone(value);
    else if (isPlain(value) && isPlain(out[k])) out[k] = withDefaults(value, out[k]);
  }
  return out;
}

// Reading the property itself throws in a sandboxed frame or with storage switched off
function browserStorage() {
  try {
    return globalThis.localStorage || null;
  } catch {
    return null;
  }
}

const seal = (payload) => {
  const body = JSON.stringify(payload);
  return `{"v":1,"checksum":"${fnv1aHex(body)}","payload":${body}}`;
};

function unseal(raw) {
  try {
    const env = JSON.parse(raw);
    if (!isPlain(env?.payload)) return null;
    return { payload: env.payload, intact: !env.checksum || env.checksum === fnv1aHex(JSON.stringify(env.payload)) };
  } catch {
    return null;
  }
}

export class ArterySaveManager {
  // schemaVersion and migrations are for your own changes to the save. migrations[1] takes a
  // version 1 payload and returns version 2. storage takes anything with getItem and setItem.
  // defaults is what a new player starts with, added to the fields every save has.
  constructor({
    gameId = 'artery-game', debounceMs = 320, onSavePulse = null, onSaveError = null,
    schemaVersion = 1, migrations = {}, storage = null, defaults = {},
  } = {}) {
    this.gameId = gameId;
    this.storageKey = `artery_save_v1_${gameId}`;
    this.backupKey = `${this.storageKey}_previous`;
    this.debounceMs = debounceMs;
    this.onSavePulse = onSavePulse;
    this.onSaveError = onSaveError;
    this.schemaVersion = schemaVersion;
    this.migrations = migrations;
    this._storage = storage;
    this._starting = defaults;
    this._timer = null;
    this._ready = false;
    this._dirty = false;
    this._lastGood = null; // the text of the newest save known to be stored
    this.status = SaveStatus.SAVED;
    this.lastError = '';
    this.recovered = false; // true when this session started from the second slot
    this.lastSavedAt = 0;
    this.lastReason = 'boot';
    this.saveCount = 0;
    this.checksumOk = true;
    this.state = this.load();
    this._seen = JSON.stringify(this.state);
    this._ready = true;

    if (typeof window !== 'undefined') {
      window.addEventListener('pagehide', () => this.flush('lifecycle'));
      window.addEventListener('pageshow', () => this.retry());
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) this.flush('visibility');
        else this.retry();
      });
    }
  }

  get storage() {
    return this._storage || browserStorage();
  }

  get pending() {
    return this._dirty;
  }

  _defaults() {
    return { ...withDefaults(createDefaultSavePayload(this.gameId), structuredClone(this._starting)), schemaVersion: this.schemaVersion };
  }

  load() {
    this.checksumOk = true;
    this.recovered = false;
    this._lastGood = null;
    this._locked = false;
    let raw = null, previous = null;
    try {
      raw = this.storage?.getItem(this.storageKey) ?? null;
      previous = this.storage?.getItem(this.backupKey) ?? null;
    } catch (e) {
      this._fail(SaveStatus.UNAVAILABLE, e);
      return this._defaults();
    }
    if (!this.storage) {
      this._fail(SaveStatus.UNAVAILABLE, new Error('This browser has no storage for saves'));
      return this._defaults();
    }

    const main = raw === null ? null : unseal(raw);
    if (main?.intact) return this._open(main.payload, raw);
    if (raw !== null) this.checksumOk = false;
    const backup = previous === null ? null : unseal(previous);
    if (backup?.intact) {
      this.recovered = true;
      return this._open(backup.payload, previous);
    }
    // Both slots are gone. A save that still parses beats starting over.
    if (main) return this._open(main.payload, null);
    return this._defaults();
  }

  _open(payload, raw) {
    let next;
    try {
      next = this._migrate(payload);
    } catch (e) {
      this._locked = true;
      this._fail(SaveStatus.LOCKED, e);
      return this._defaults();
    }
    this._lastGood = raw;
    this.lastSavedAt = payload.updatedAt || Date.now();
    this.status = SaveStatus.SAVED;
    this.lastError = '';
    // The old version stays stored until the new one is written over it
    if (next !== payload) {
      this._dirty = true;
      this.status = SaveStatus.PENDING;
    }
    return withDefaults(this._defaults(), next);
  }

  _migrate(payload) {
    let version = Number.isInteger(payload.schemaVersion) ? payload.schemaVersion : 1;
    if (version > this.schemaVersion) throw new Error(`This save is version ${version}, newer than this build reads (${this.schemaVersion})`);
    if (version === this.schemaVersion) return payload;
    let next = structuredClone(payload);
    for (; version < this.schemaVersion; version++) {
      const step = this.migrations[version];
      if (typeof step !== 'function') throw new Error(`There's no migration from save version ${version}`);
      next = step(next);
      if (!isPlain(next)) throw new Error(`The migration from save version ${version} returned nothing`);
    }
    next.schemaVersion = this.schemaVersion;
    return next;
  }

  markDirty(reason = 'autosave') {
    this._dirty = true;
    if (this.status === SaveStatus.SAVED) this.status = SaveStatus.PENDING;
    this.lastReason = reason;
    if (this._timer) clearTimeout(this._timer);
    this._timer = setTimeout(() => {
      this._timer = null;
      this.flush(reason);
    }, this.debounceMs);
  }

  // Writes now. True means the browser stored it. False means nothing was written: either there was
  // nothing to save while leaving the page, or status and lastError say what went wrong.
  flush(reason = 'autosave') {
    if (this._timer) {
      clearTimeout(this._timer);
      this._timer = null;
    }
    // Leaving the page is the last chance for a change nobody marked
    if (!this._dirty && (reason === 'lifecycle' || reason === 'visibility') && JSON.stringify(this.state) === this._seen) return false;
    this._dirty = true;
    this.lastReason = reason;
    if (this._locked) return this._fail(SaveStatus.LOCKED, new Error(this.lastError));
    const { storage } = this;
    if (!storage) return this._fail(SaveStatus.UNAVAILABLE, new Error('This browser has no storage for saves'));

    const before = this.state.updatedAt;
    this.state.updatedAt = Date.now();
    let text;
    try {
      text = seal(this.state);
      this._write(storage, text);
    } catch (e) {
      this.state.updatedAt = before;
      return this._fail(SaveStatus.FAILED, e);
    }
    this._dirty = false;
    this._lastGood = text;
    this._seen = JSON.stringify(this.state);
    this.status = SaveStatus.SAVED;
    this.lastError = '';
    this.lastSavedAt = this.state.updatedAt;
    this.saveCount++;
    // Told last, so a HUD error can't turn a stored save into a failed one
    this.onSavePulse?.({ reason, savedAt: this.lastSavedAt, saveCount: this.saveCount, bytes: text.length });
    return true;
  }

  _write(storage, text) {
    let copied = false;
    if (this._lastGood !== null) {
      try {
        storage.setItem(this.backupKey, this._lastGood);
        copied = true;
      } catch {
        // No room for a second copy. The save itself matters more.
      }
    }
    try {
      storage.setItem(this.storageKey, text);
    } catch (e) {
      // The copy may have taken the last of the room. The main slot still holds the same save.
      if (!copied || typeof storage.removeItem !== 'function') throw e;
      storage.removeItem(this.backupKey);
      storage.setItem(this.storageKey, text);
    }
  }

  _fail(status, error) {
    this.status = status;
    this.lastError = error?.message || String(error);
    // A problem found while loading is in status. The game doesn't have this object yet to ask.
    if (this._ready) this.onSaveError?.({ status, reason: this.lastReason, message: this.lastError });
    return false;
  }

  // Try a waiting change again. Runs by itself when the player comes back to the page.
  retry() {
    return this._dirty ? this.flush('resume') : false;
  }

  getSettings() {
    if (!isPlain(this.state.settings)) this.state.settings = {};
    return this.state.settings;
  }

  updateSettings(patch = {}, reason = 'settings') {
    const s = this.getSettings();
    Object.assign(s, patch);
    this.markDirty(reason);
    return s;
  }

  exportJson() {
    return JSON.stringify(JSON.parse(seal(this.state)), null, 2);
  }

  // Replaces the save, including one this build couldn't read. Throws, and changes nothing, when
  // the text isn't a save it understands. Check status afterwards to know it was stored.
  importJson(jsonText) {
    const parsed = JSON.parse(jsonText);
    const payload = parsed?.payload || parsed;
    if (!isPlain(payload)) throw new Error('Invalid Artery save JSON');
    this.state = withDefaults(this._defaults(), this._migrate(payload));
    this._locked = false;
    this.flush('import');
    return this.state;
  }

  resetAll() {
    this.state = this._defaults();
    this._locked = false;
    this.flush('reset');
    return this.state;
  }
}
