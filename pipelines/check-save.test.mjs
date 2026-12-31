// A save counts once it's stored, and not before: node --test pipelines/check-save.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { ArterySaveManager, SaveStatus, fnv1aHex } from '../sdk/artery-save.js';
import { ArteryProgressionSystem } from '../sdk/artery-systems.js';
import { ArteryInput } from '../sdk/artery-input.js';

// Storage with a size, like the real one. `down` refuses writes, `room` limits the total.
class Store {
  constructor(data = {}) { this.data = new Map(Object.entries(data)); this.down = false; this.room = Infinity; this.writes = []; }
  getItem(k) { return this.data.get(k) ?? null; }
  removeItem(k) { this.data.delete(k); }
  setItem(k, v) {
    const size = [...this.data].reduce((n, [key, value]) => n + (key === k ? 0 : value.length), v.length);
    if (this.down || size > this.room) throw new Error('QuotaExceededError');
    this.writes.push(k);
    this.data.set(k, v);
  }
}
const KEY = 'artery_save_v1_t', PREVIOUS = `${KEY}_previous`;
const make = (storage, more = {}) => {
  const pulses = [], errors = [];
  const saves = new ArterySaveManager({ gameId: 't', storage, onSavePulse: (p) => pulses.push(p), onSaveError: (e) => errors.push(e), ...more });
  return { saves, pulses, errors };
};
const sealed = (payload, extra = {}) => JSON.stringify({ v: 1, checksum: fnv1aHex(JSON.stringify(payload)), payload, ...extra });

test('a refused write stays pending, says so, and the next try writes it once', () => {
  const store = new Store();
  const { saves, pulses, errors } = make(store);
  store.down = true;
  saves.updateSettings({ volume: 0.75 });
  assert.equal(saves.flush(), false);
  assert.deepEqual([saves.saveCount, saves.lastSavedAt, saves.pending, saves.status, pulses.length], [0, 0, true, SaveStatus.FAILED, 0]);
  assert.match(errors[0].message, /Quota/);
  store.down = false;
  assert.equal(saves.flush('lifecycle'), true);
  assert.equal(saves.flush('lifecycle'), false, 'nothing is left to write');
  assert.deepEqual(store.writes, [KEY]);
  assert.deepEqual([saves.saveCount, pulses.length, saves.status, saves.lastError], [1, 1, SaveStatus.SAVED, '']);
  assert.equal(make(store).saves.state.settings.volume, 0.75, 'a fresh manager loads it');
});

test('without storage nothing claims to be saved', () => {
  const had = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  try {
    for (const missing of [{ value: undefined }, { get() { throw new Error('SecurityError'); } }]) {
      Object.defineProperty(globalThis, 'localStorage', { configurable: true, ...missing });
      const { saves, pulses, errors } = make(null);
      assert.equal(saves.status, SaveStatus.UNAVAILABLE);
      saves.updateSettings({ volume: 0.25 });
      assert.equal(saves.flush(), false);
      assert.deepEqual([pulses.length, saves.saveCount, saves.pending, errors[0].status], [0, 0, true, SaveStatus.UNAVAILABLE]);
      // Storage switched back on
      Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: new Store() });
      assert.equal(saves.retry(), true);
      assert.equal(pulses.length, 1);
    }
  } finally {
    if (had) Object.defineProperty(globalThis, 'localStorage', had); else delete globalThis.localStorage;
  }
});

test('coming back to the page tries again', () => {
  const listeners = {};
  const on = (name, fn) => { (listeners[name] ||= []).push(fn); };
  const { window: w, document: d } = globalThis;
  globalThis.window = { addEventListener: on };
  globalThis.document = { hidden: false, addEventListener: on };
  try {
    const store = new Store();
    const { saves } = make(store);
    store.down = true;
    saves.updateSettings({ volume: 0.4 });
    document.hidden = true;
    listeners.visibilitychange.forEach((f) => f());
    assert.equal(saves.status, SaveStatus.FAILED);
    store.down = false;
    document.hidden = false;
    listeners.visibilitychange.forEach((f) => f());
    assert.equal(saves.status, SaveStatus.SAVED);
    assert.equal(saves.lastReason, 'resume');
    listeners.pageshow.forEach((f) => f());
    assert.equal(store.writes.length, 1);
  } finally {
    globalThis.window = w; globalThis.document = d;
    if (w === undefined) delete globalThis.window;
    if (d === undefined) delete globalThis.document;
  }
});

test('a damaged save falls back to the one before it, and stays put until something is saved', () => {
  const store = new Store();
  const first = make(store).saves;
  for (const xp of [10, 20, 30]) { first.state.progression.xp = xp; first.flush(); }
  const good = store.getItem(KEY);
  for (const bad of [good.slice(0, 80), good.replace('"xp":30', '"xp":99'), 'null', '[]', '']) {
    store.data.set(KEY, bad);
    const { saves } = make(store);
    assert.deepEqual([saves.state.progression.xp, saves.recovered, saves.checksumOk], [20, true, false], bad.slice(0, 20));
    assert.equal(store.getItem(KEY), bad);
  }
  // Saving again replaces the damaged one and keeps the good one behind it
  store.data.set(KEY, good.slice(0, 80));
  const { saves } = make(store);
  saves.state.progression.xp = 21;
  assert.equal(saves.flush(), true);
  assert.equal(JSON.parse(store.getItem(PREVIOUS)).payload.progression.xp, 20);
  assert.equal(make(store).saves.state.progression.xp, 21);
  // With no second slot, an edited save still beats an empty one
  store.data.delete(PREVIOUS);
  store.data.set(KEY, good.replace('"xp":30', '"xp":31'));
  assert.equal(make(store).saves.state.progression.xp, 31);
});

test('a nearly full store gives up the spare copy before the save', () => {
  const store = new Store();
  const { saves } = make(store);
  saves.flush();
  const size = store.getItem(KEY).length;
  store.room = size * 1.5;
  saves.state.progression.xp = 5;
  assert.equal(saves.flush(), true);
  assert.equal(make(store).saves.state.progression.xp, 5);
  store.room = size * 2 + 10;
  saves.state.dialogue.flags = ['x'.repeat(200)];
  assert.equal(saves.flush(), true, 'the copy fits but then the save would not');
  assert.equal(store.getItem(PREVIOUS), null);
  store.room = 50;
  saves.state.progression.xp = 6;
  assert.equal(saves.flush(), false);
  assert.equal(make(store).saves.state.progression.xp, 5, 'the last good save is still there');
});

test('old versions migrate in order, and the original stays until the new one is stored', () => {
  const old = { schemaVersion: 1, gameId: 't', updatedAt: 5, progression: { xp: 40 }, coins: 3 };
  const options = { schemaVersion: 3, migrations: { 1: (s) => ({ ...s, wallet: { coins: s.coins } }), 2: (s) => { delete s.coins; return s; } } };
  const store = new Store({ [KEY]: sealed(old) });
  store.down = true;
  const { saves } = make(store, options);
  assert.deepEqual([saves.state.wallet.coins, saves.state.coins, saves.state.schemaVersion, saves.state.progression.xp, saves.pending], [3, undefined, 3, 40, true]);
  assert.equal(saves.flush('lifecycle'), false);
  // The tab died before the write. The next visit does it all again from the original.
  assert.equal(store.getItem(KEY), sealed(old));
  store.down = false;
  const again = make(store, options).saves;
  assert.equal(again.state.wallet.coins, 3);
  assert.equal(again.flush('lifecycle'), true);
  assert.equal(store.getItem(PREVIOUS), sealed(old), 'and the version 1 save is kept behind it');
  assert.equal(make(store, options).saves.pending, false);
});

test('a save it cannot read is never overwritten', () => {
  const newer = sealed({ schemaVersion: 9, progression: { xp: 900 } });
  const broken = sealed({ schemaVersion: 1, progression: { xp: 900 } });
  for (const [raw, options, why] of [
    [newer, {}, /newer than this build/],
    [broken, { schemaVersion: 2, migrations: { 1() { throw new Error('halfway'); } } }, /halfway/],
    [broken, { schemaVersion: 2 }, /no migration from save version 1/],
  ]) {
    const store = new Store({ [KEY]: raw });
    const { saves, pulses } = make(store, options);
    assert.equal(saves.status, SaveStatus.LOCKED);
    assert.match(saves.lastError, why);
    saves.state.progression.xp = 1;
    assert.equal(saves.flush(), false);
    assert.equal(saves.flush('again'), false);
    assert.match(saves.lastError, why);
    assert.deepEqual([store.getItem(KEY), store.writes.length, pulses.length], [raw, 0, 0]);
    saves.resetAll();
    assert.equal(saves.status, SaveStatus.SAVED, 'starting over is the player saying yes');
  }
});

test('moving a save between devices', () => {
  const a = make(new Store()).saves;
  a.state.progression.xp = 77;
  a.updateSettings({ keymap: { reload: 'KeyT' } });
  const b = make(new Store()).saves;
  assert.throws(() => b.importJson('{"payload":[]}'), /Invalid/);
  assert.throws(() => b.importJson(JSON.stringify({ payload: { schemaVersion: 4 } })), /newer/);
  assert.equal(b.state.progression.xp, 0);
  assert.equal(b.importJson(a.exportJson()).progression.xp, 77);
  assert.equal(b.status, SaveStatus.SAVED);
  assert.equal(b.state.settings.keymap.reload, 'KeyT', "keys the defaults don't list survive");
});

test('a HUD that throws does not undo a save', () => {
  const store = new Store();
  const saves = new ArterySaveManager({ gameId: 't', storage: store, onSavePulse() { throw new Error('hud'); } });
  assert.throws(() => saves.flush(), /hud/);
  assert.deepEqual([saves.pending, saves.status, saves.saveCount], [false, SaveStatus.SAVED, 1]);
});

test('ranks and changed keys are still there in the next session', () => {
  const store = new Store();
  const { saves } = make(store);
  new ArteryProgressionSystem({ saveManager: saves }).recordEnemyKill(5, 3);
  assert.equal(new ArteryInput({ saveManager: saves }).setKeyBinding('reload', 'KeyT'), true);
  assert.equal(saves.flush(), true);
  const next = make(store).saves;
  assert.deepEqual([next.state.records.bossesSlain, next.state.progression.xp], [3, 195]);
  assert.equal(new ArteryInput({ saveManager: next }).keymap.reload, 'KeyT');
});

test('leaving the page keeps a change the game forgot to mark, and writes nothing when there is none', () => {
  const store = new Store();
  const { saves } = make(store);
  assert.equal(saves.flush('visibility'), false);
  assert.equal(store.writes.length, 0);
  saves.state.campaign.activeStage = 4;
  assert.equal(saves.flush('visibility'), true);
  assert.equal(saves.flush('visibility'), false);
  assert.equal(make(store).saves.state.campaign.activeStage, 4);
});

test('a game can say what a new player starts with, and an old save gets the new fields', () => {
  const store = new Store();
  const { saves } = make(store, { defaults: { best: 0, settings: { quiet: false } } });
  assert.equal(saves.state.best, 0);
  assert.deepEqual([saves.state.settings.quiet, saves.state.settings.muted], [false, false]);
  assert.ok(saves.state.campaign, 'and keeps the fields every save has');
  saves.state.best = 120;
  saves.markDirty('best');
  assert.equal(saves.flush(), true);
  const later = make(store, { defaults: { best: 0, runs: [] } }).saves;
  assert.deepEqual([later.state.best, later.state.runs], [120, []]);
  later.state.runs.push(1);
  assert.deepEqual(make(new Store(), { defaults: { runs: [] } }).saves.state.runs, []);
});
