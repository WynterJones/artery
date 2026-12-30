// Artery Game Engine — Reusable Character Profiles, Progression & Versioned Auto-Save (`artery-systems.js`)
// Provides three zero-dependency, deterministic core game systems shared across Artery Studio and Artery games:
//   1. `ArterySaveManager`:
//      - Schema-versioned (`v1`), FNV-1a 32-bit checksummed `localStorage` persistence with automatic corruption
//        recovery, 320 ms coalesced auto-save debouncing, and synchronous `pagehide` / `visibilitychange` flush.
//      - Emits live auto-save pulse events (`onSavePulse`) for diegetic console HUD telemetry (`AUTOSAVED ▸`).
//   2. `ArteryCharacterRegistry`:
//      - Unified roster & dossier database for Commanders and 3D Combat Units (portraits, 3D rig bindings,
//        diegetic radio/demon Voice DSP profiles + 1-click Voice Audition cues, normalized combat stat bars,
//        cold-open tactical bios, and live persistent combat service records / veterancy tiers).
//   3. `ArteryProgressionSystem`:
//      - Commander XP & 6-tier Military Rank ladder, persistent War Stars (`★`) currency, 4 multi-tier Armory
//        Tech Upgrades with deterministic gameplay modifiers, and 8 unlockable Campaign Commendation Medals.

const FNV_OFFSET_32 = 0x811c9dc5;
const FNV_PRIME_32 = 0x01000193;

export function fnv1aHex(str) {
  let h = FNV_OFFSET_32 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, FNV_PRIME_32) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

export const ARTERY_DEFAULT_PROFILES = [
  // ---- 4 Voiced Tactical Commanders ----
  {
    id: 'vance',
    kind: 'commander',
    code: 'C1',
    name: 'GEN. MARCUS VANCE',
    callsign: 'BRASS ACTUAL',
    faction: 'army',
    factionLabel: 'Task Force Light',
    freq: '97.4 MHz',
    dspProfile: 'field_radio',
    dspLabel: 'VHF Field Radio',
    portraitSpeakerId: 'vance',
    rigKey: 'marine',
    unitKind: null,
    stats: { armor: 82, firepower: 88, mobility: 64, command: 98 },
    bio: 'Thirty-year armored division commander running Interstate 04 from a sandbagged bunker after Congress swapped his targeting mainframe for a 1997 Reno slot rig.',
    specialty: 'Orbital HE Airstrikes & Strategic Slush-Fund Supply Drops',
  },
  {
    id: 'kowalski',
    kind: 'commander',
    code: 'C2',
    name: 'SGT. "LUCKY" KOWALSKI',
    callsign: 'BULLDOG LEAD',
    faction: 'army',
    factionLabel: '4th Armored Recon',
    freq: 'CH-04 TAC',
    dspProfile: 'tank_intercom',
    dspLabel: 'M41 CVC Intercom',
    portraitSpeakerId: 'kowalski',
    rigKey: 'tank',
    unitKind: 1,
    stats: { armor: 86, firepower: 91, mobility: 84, command: 78 },
    bio: 'Lead M41 Bulldog tank commander who wired a pawn-shop Vegas slot hopper into his 90mm fire-control radio and hasn\'t lost a bridgehead yet.',
    specialty: '90mm Depleted-Uranium Sabot Volleys & Turbine Nitro Flanks',
  },
  {
    id: 'malakor',
    kind: 'commander',
    code: 'C3',
    name: 'OVERLORD MALAKOR',
    callsign: 'RIFT TYRANT',
    faction: 'demon',
    factionLabel: 'Iron Hell-Legion',
    freq: 'RIFT 66.6',
    dspProfile: 'abyssal_demon',
    dspLabel: 'Abyssal Sub-Growl',
    portraitSpeakerId: 'malakor',
    rigKey: 'archDemon',
    unitKind: 5,
    stats: { armor: 96, firepower: 98, mobility: 72, command: 92 },
    bio: 'Twelve-foot winged siege warlord who tore Interstate 04 open from below and takes personal offense every time three Gold Bulldogs line up on the payline.',
    specialty: 'Hellbrute Vanguard Breaches & Triple-Skull Highway Summons',
  },
  {
    id: 'vexia',
    kind: 'commander',
    code: 'C4',
    name: 'HIGH WARLOCK VEXIA',
    callsign: 'VOID WEAVER',
    faction: 'occult',
    factionLabel: 'Abyssal Coven',
    freq: 'VOID 13.0',
    dspProfile: 'occult_echo',
    dspLabel: 'Coven Whisper Echo',
    portraitSpeakerId: 'vexia',
    rigKey: 'demonWarlock',
    unitKind: 4,
    stats: { armor: 62, firepower: 94, mobility: 86, command: 90 },
    bio: 'Architect of the Abyssal Citadel\'s blood-lightning pylons, broadcasting eerie stereo-chorus hexes straight across Task Force Light\'s tactical band.',
    specialty: 'Arcane Plasma Barrages & Gore-Stalker Flank Ambushes',
  },

  // ---- 6 Skinned 3D Battlefield Units ----
  {
    id: 'unit_tank',
    kind: 'unit',
    code: 'U1',
    name: 'M41 BULLDOG LIGHT TANK',
    callsign: 'ARMOR PLATOON',
    faction: 'army',
    factionLabel: 'US Armored Corps',
    freq: '90MM SABOT',
    dspProfile: 'tank_intercom',
    dspLabel: 'CVC Intercom',
    portraitSpeakerId: 'kowalski',
    rigKey: 'tank',
    unitKind: 1,
    stats: { armor: 90, firepower: 92, mobility: 80, command: 70 },
    bio: 'Chobham-skirted turbine light tank mounting a 360-degree welded turret, CITV FLIR optics, and a high-velocity 90mm rifled cannon.',
    specialty: 'Frontline Armor Anchor & Anti-Boss Siege Breaker',
  },
  {
    id: 'unit_marine',
    kind: 'unit',
    code: 'U2',
    name: 'ARMORED COMBAT MARINE',
    callsign: 'RIFLE SQUAD',
    faction: 'army',
    factionLabel: 'Task Force Infantry',
    freq: '5.56MM / M203',
    dspProfile: 'field_radio',
    dspLabel: 'Squad Tactical Net',
    portraitSpeakerId: 'vance',
    rigKey: 'marine',
    unitKind: 0,
    stats: { armor: 58, firepower: 68, mobility: 76, command: 62 },
    bio: 'PASGT-armored rifleman carrying a holographic-sighted SCAR-H / M203 carbine for rapid suppressive volleys along the overpass barriers.',
    specialty: 'Sustained Rifle Suppression & Fast Payline Reinforcements',
  },
  {
    id: 'unit_hellbrute',
    kind: 'unit',
    code: 'U3',
    name: 'MOLTEN-AXE HELLBRUTE',
    callsign: 'SHOCK BRUISER',
    faction: 'demon',
    factionLabel: 'Iron Hell-Legion',
    freq: 'MELEE CLEAVE',
    dspProfile: 'abyssal_demon',
    dspLabel: 'Rift Growl',
    portraitSpeakerId: 'malakor',
    rigKey: 'hellbrute',
    unitKind: 2,
    stats: { armor: 84, firepower: 82, mobility: 66, command: 50 },
    bio: 'Eight-foot magma-veined minotaur shock trooper swinging a two-meter forged obsidian great-axe through concrete jersey barriers.',
    specialty: 'Heavy Frontline Armor Cleave',
  },
  {
    id: 'unit_stalker',
    kind: 'unit',
    code: 'U4',
    name: 'GORE-STALKER HELLHOUND',
    callsign: 'PACK RUNNER',
    faction: 'demon',
    factionLabel: 'Rift Pack',
    freq: 'FAST FLANK',
    dspProfile: 'abyssal_demon',
    dspLabel: 'Predator Snarl',
    portraitSpeakerId: 'vexia',
    rigKey: 'goreStalker',
    unitKind: 3,
    stats: { armor: 46, firepower: 70, mobility: 96, command: 40 },
    bio: 'Bone-skulled quadruped predator unleashed on double-skull slot rolls, closing bridge gaps in a rotary bounding gallop.',
    specialty: 'High-Speed Pack Rush & Marine Flank Pounce',
  },
  {
    id: 'unit_warlock',
    kind: 'unit',
    code: 'U5',
    name: 'ABYSSAL DEMON WARLOCK',
    callsign: 'RIFT CASTER',
    faction: 'occult',
    factionLabel: 'Abyssal Coven',
    freq: 'VOID BOLT',
    dspProfile: 'occult_echo',
    dspLabel: 'Coven Hex',
    portraitSpeakerId: 'vexia',
    rigKey: 'demonWarlock',
    unitKind: 4,
    stats: { armor: 52, firepower: 88, mobility: 72, command: 76 },
    bio: 'Levitating horned cultist hurling long-range arcane plasma bolts across blown canyon spans from behind Hellbrute shields.',
    specialty: 'Long-Range Siege Plasma & Gorge Rim Suppression',
  },
  {
    id: 'unit_archdemon',
    kind: 'unit',
    code: 'U6',
    name: 'WINGED ARCH-DEMON BOSS',
    callsign: 'HELL JUGGERNAUT',
    faction: 'demon',
    factionLabel: 'Citadel Overlord',
    freq: 'BOSS BREACH',
    dspProfile: 'abyssal_demon',
    dspLabel: 'Overlord Roar',
    portraitSpeakerId: 'malakor',
    rigKey: 'archDemon',
    unitKind: 5,
    stats: { armor: 98, firepower: 97, mobility: 70, command: 95 },
    bio: 'Four-horned winged dreadnought with a molten furnace chestplate, summoned whenever three cursed skulls lock onto the Vegas payline.',
    specialty: 'Catastrophic AoE Ground Slam & Bastion Siege',
  },
];

export const ARTERY_RANKS = [
  { level: 1, code: 'CPL',  title: 'Corporal',             minXp: 0,    starsBonus: 0 },
  { level: 2, code: 'SGT',  title: 'Sergeant',             minXp: 150,  starsBonus: 1 },
  { level: 3, code: 'CPT',  title: 'Captain',              minXp: 400,  starsBonus: 1 },
  { level: 4, code: 'MAJ',  title: 'Major',                minXp: 800,  starsBonus: 2 },
  { level: 5, code: 'COL',  title: 'Colonel',              minXp: 1400, starsBonus: 2 },
  { level: 6, code: '★★★★', title: '4-Star Vegas General', minXp: 2200, starsBonus: 3 },
];

export const ARTERY_ARMORY_UPGRADES = [
  {
    id: 'sabot_90mm',
    code: 'T1',
    name: '90mm DU Sabot Shells',
    maxTier: 3,
    costs: [1, 2, 3],
    perTierLabel: ['+15% Ordnance Bonus', '+30% Ordnance + Extra Marine', '+45% Ordnance + Bonus Strike'],
    desc: 'Upgrades Bulldog & Marine ammunition with depleted-uranium cores, boosting payline ordnance strikes and bonus reinforcement drops.',
  },
  {
    id: 'slush_hopper',
    code: 'T2',
    name: 'Pentagon Slush Hopper',
    maxTier: 3,
    costs: [1, 2, 3],
    perTierLabel: ['+$40 Stage Credits', '+$80 Stage Credits', '+$120 Stage Credits'],
    desc: 'Pre-loads every campaign stage and retry with extra brass quarters from General Vance\'s emergency contingency fund.',
  },
  {
    id: 'reactive_hull',
    code: 'T3',
    name: 'Barracks ERA Bastion',
    maxTier: 3,
    costs: [1, 2, 3],
    perTierLabel: ['+12% Bastion Repair', '+24% Bastion Repair', '+36% Bastion Repair'],
    desc: 'Bolts explosive-reactive armor plates onto the US Barracks sally-port, absorbing incoming demon siege damage and repairing between waves.',
  },
  {
    id: 'reno_magnetics',
    code: 'T4',
    name: 'Reno Drum Magnetics',
    maxTier: 3,
    costs: [1, 2, 3],
    perTierLabel: ['HOLD Cost $7 (-$3)', 'HOLD Cost $4 (-$6)', 'FREE HOLD ($0) + Fever'],
    desc: 'Installs shaved Reno casino electromagnets under the three reels, slashing HOLD clamp costs so you can lock 3-of-a-kind Jackpots at will.',
  },
];

export const ARTERY_MEDALS = [
  { id: 'first_blood',     code: 'M1', name: 'First Blood on I-04',   stars: 1, desc: 'Eliminate your first Hell-Rift invader on the Interstate 04 overpass.' },
  { id: 'triple_jackpot',  code: 'M2', name: 'Lucky Brigadier 777',   stars: 1, desc: 'Hit a 3-of-a-kind Army Jackpot on the 1997 Vegas war-slot drums.' },
  { id: 'cursed_survivor', code: 'M3', name: 'Cursed Chute Survivor', stars: 1, desc: 'Trigger a 3× Skull Demon Boss breach and stay in the fight.' },
  { id: 'stage1_clear',    code: 'M4', name: 'Overpass Liberator',    stars: 2, desc: 'Shatter the Stage 01 Demon Outpost on Interstate 04.' },
  { id: 'gorge_welder',    code: 'M5', name: 'Combat Bridge Welder',  stars: 2, desc: 'Weld 100% of the blown steel Bailey truss span under fire on Stage 02.' },
  { id: 'hellgate_sealer', code: 'M6', name: 'Hell-Gate Sealer',      stars: 3, desc: 'Destroy the Stage 03 Abyssal Citadel and seal the Interstate 04 rift.' },
  { id: 'veteran_victor',  code: 'M7', name: 'Veteran Siege Victor',  stars: 2, desc: 'Win a campaign stage on Veteran or Nightmare aggression.' },
  { id: 'armory_master',   code: 'M8', name: 'Four-Star Quartermaster', stars: 2, desc: 'Unlock 6 total Armory Tech Tiers across Task Force Light.' },
];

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

function deepMergeDefaults(defaults, loaded) {
  if (!loaded || typeof loaded !== 'object') return structuredClone(defaults);
  const out = Array.isArray(defaults) ? [...loaded] : { ...defaults };
  if (!Array.isArray(defaults)) {
    for (const [k, defVal] of Object.entries(defaults)) {
      const lVal = loaded[k];
      if (lVal === undefined || lVal === null) {
        out[k] = structuredClone(defVal);
      } else if (typeof defVal === 'object' && !Array.isArray(defVal) && typeof lVal === 'object' && !Array.isArray(lVal)) {
        out[k] = deepMergeDefaults(defVal, lVal);
      } else {
        out[k] = lVal;
      }
    }
  }
  return out;
}

export class ArterySaveManager {
  constructor({ gameId = 'artery-game', debounceMs = 320, onSavePulse = null } = {}) {
    this.gameId = gameId;
    this.storageKey = `artery_save_v1_${gameId}`;
    this.debounceMs = debounceMs;
    this.onSavePulse = onSavePulse;
    this._timer = null;
    this._dirty = false;
    this.lastSavedAt = 0;
    this.lastReason = 'boot';
    this.saveCount = 0;
    this.checksumOk = true;
    this.state = this.load();

    if (typeof window !== 'undefined') {
      const flushBound = () => this.flush('lifecycle');
      window.addEventListener('pagehide', flushBound);
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) this.flush('visibility');
      });
    }
  }

  load() {
    const defaults = createDefaultSavePayload(this.gameId);
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(this.storageKey) : null;
      if (!raw) return defaults;
      const env = JSON.parse(raw);
      if (!env || typeof env !== 'object' || !env.payload) return defaults;
      const bodyStr = JSON.stringify(env.payload);
      const expected = fnv1aHex(bodyStr);
      this.checksumOk = !env.checksum || env.checksum === expected;
      const merged = deepMergeDefaults(defaults, env.payload);
      this.lastSavedAt = merged.updatedAt || Date.now();
      return merged;
    } catch (_) {
      this.checksumOk = false;
      return defaults;
    }
  }

  markDirty(reason = 'autosave') {
    this._dirty = true;
    this.lastReason = reason;
    if (this._timer) clearTimeout(this._timer);
    this._timer = setTimeout(() => {
      this._timer = null;
      this.flush(reason);
    }, this.debounceMs);
  }

  flush(reason = 'autosave') {
    if (this._timer) {
      clearTimeout(this._timer);
      this._timer = null;
    }
    if (!this._dirty && reason === 'lifecycle') return false;
    this._dirty = false;
    this.state.updatedAt = Date.now();
    this.lastSavedAt = this.state.updatedAt;
    this.lastReason = reason;
    this.saveCount++;

    try {
      const payloadStr = JSON.stringify(this.state);
      const envelope = JSON.stringify({
        v: 1,
        checksum: fnv1aHex(payloadStr),
        payload: this.state,
      });
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(this.storageKey, envelope);
      }
      if (this.onSavePulse) {
        this.onSavePulse({
          reason,
          savedAt: this.lastSavedAt,
          saveCount: this.saveCount,
          bytes: envelope.length,
        });
      }
      return true;
    } catch (_) {
      return false;
    }
  }

  getSettings() {
    if (!this.state.settings || typeof this.state.settings !== 'object') {
      this.state.settings = {};
    }
    return this.state.settings;
  }

  updateSettings(patch = {}, reason = 'settings') {
    const s = this.getSettings();
    Object.assign(s, patch);
    this.markDirty(reason);
    return s;
  }

  exportJson() {
    const payloadStr = JSON.stringify(this.state);
    return JSON.stringify({
      v: 1,
      checksum: fnv1aHex(payloadStr),
      payload: this.state,
    }, null, 2);
  }

  importJson(jsonText) {
    const parsed = JSON.parse(jsonText);
    const payload = parsed?.payload || parsed;
    if (!payload || typeof payload !== 'object') throw new Error('Invalid Artery save JSON');
    this.state = deepMergeDefaults(createDefaultSavePayload(this.gameId), payload);
    this._dirty = true;
    this.flush('import');
    return this.state;
  }

  resetAll() {
    this.state = createDefaultSavePayload(this.gameId);
    this._dirty = true;
    this.flush('reset');
    return this.state;
  }
}

export class ArteryCharacterRegistry {
  constructor(profiles = ARTERY_DEFAULT_PROFILES, saveManager = null) {
    this.profiles = profiles;
    this.byId = new Map(profiles.map((p) => [p.id, p]));
    this.save = saveManager;
  }

  listAll() {
    return this.profiles;
  }

  listCommanders() {
    return this.profiles.filter((p) => p.kind === 'commander');
  }

  listUnits() {
    return this.profiles.filter((p) => p.kind === 'unit');
  }

  get(id) {
    return this.byId.get(id) || this.profiles[0];
  }

  getServiceRecord(profile) {
    const rec = this.save?.state?.records;
    if (!rec) return { countLabel: 'READY', countVal: 0, veterancy: 'STANDARD' };
    if (profile.unitKind !== null && profile.unitKind !== undefined) {
      const uRec = rec.byUnitKind?.[profile.unitKind] || { deployed: 0, slain: 0 };
      const isAlly = profile.faction === 'army';
      const val = isAlly ? (uRec.deployed || 0) : (uRec.slain || 0);
      const vet = val >= 40 ? 'ELITE ★★★' : (val >= 15 ? 'VETERAN ★★' : (val >= 5 ? 'SEASONED ★' : 'REGULAR'));
      return {
        countLabel: isAlly ? 'DEPLOYED' : 'NEUTRALIZED',
        countVal: val,
        veterancy: vet,
      };
    }
    const wins = this.save?.state?.campaign?.campaignsWon || 0;
    const kills = rec.totalKills || 0;
    return {
      countLabel: profile.faction === 'army' ? 'HOSTILES SLAIN' : 'CLASHES',
      countVal: profile.faction === 'army' ? kills : (rec.totalSpins || 0),
      veterancy: wins > 0 ? 'FOUR-STAR ★' : (kills >= 20 ? 'COMBAT-PROVEN' : 'ACTIVE'),
    };
  }
}

export class ArteryProgressionSystem {
  constructor({ saveManager, onUnlock = null, onRankUp = null } = {}) {
    this.save = saveManager;
    this.onUnlock = onUnlock;
    this.onRankUp = onRankUp;
  }

  get prog() {
    return this.save.state.progression;
  }

  get records() {
    return this.save.state.records;
  }

  get campaign() {
    return this.save.state.campaign;
  }

  getCurrentRank() {
    const xp = this.prog.xp || 0;
    let cur = ARTERY_RANKS[0];
    for (const r of ARTERY_RANKS) {
      if (xp >= r.minXp) cur = r;
    }
    return cur;
  }

  getNextRank() {
    const cur = this.getCurrentRank();
    return ARTERY_RANKS.find((r) => r.level === cur.level + 1) || null;
  }

  getRankProgress01() {
    const cur = this.getCurrentRank();
    const nxt = this.getNextRank();
    if (!nxt) return 1.0;
    const span = Math.max(1, nxt.minXp - cur.minXp);
    return Math.max(0, Math.min(1, ((this.prog.xp || 0) - cur.minXp) / span));
  }

  getAvailableStars() {
    return Math.max(0, (this.prog.warStarsEarned || 0) - (this.prog.warStarsSpent || 0));
  }

  getUpgradeTier(upgradeId) {
    return this.prog.upgrades?.[upgradeId] || 0;
  }

  getTotalUpgradeTiers() {
    return Object.values(this.prog.upgrades || {}).reduce((a, b) => a + (Number(b) || 0), 0);
  }

  /**
   * Computes deterministic gameplay modifiers applied directly to League of Light / Artery slices!
   */
  getGameplayModifiers() {
    const tSabot = this.getUpgradeTier('sabot_90mm');
    const tHopper = this.getUpgradeTier('slush_hopper');
    const tHull = this.getUpgradeTier('reactive_hull');
    const tMag = this.getUpgradeTier('reno_magnetics');
    return {
      ordnanceScale: 1.0 + tSabot * 0.15,
      bonusMarineOnJackpot: tSabot >= 2,
      bonusStrikeOnJackpot: tSabot >= 3,
      startingCreditsBonus: tHopper * 40,
      barracksRepairPct: tHull * 0.12,
      holdCostDiscount: tMag === 0 ? 0 : (tMag === 1 ? 3 : (tMag === 2 ? 6 : 10)),
      extraFeverSec: tMag * 1.5,
    };
  }

  buyUpgrade(upgradeId) {
    const def = ARTERY_ARMORY_UPGRADES.find((u) => u.id === upgradeId);
    if (!def) return { ok: false, reason: 'Unknown upgrade' };
    const curTier = this.getUpgradeTier(upgradeId);
    if (curTier >= def.maxTier) return { ok: false, reason: 'MAX TIER' };
    const cost = def.costs[curTier] ?? 1;
    if (this.getAvailableStars() < cost) {
      return { ok: false, reason: `NEED ★${cost}` };
    }
    this.prog.upgrades[upgradeId] = curTier + 1;
    this.prog.warStarsSpent = (this.prog.warStarsSpent || 0) + cost;

    if (this.getTotalUpgradeTiers() >= 6) {
      this._awardMedal('armory_master');
    }
    this.save.markDirty(`upgrade:${upgradeId}`);
    return { ok: true, newTier: curTier + 1, remainingStars: this.getAvailableStars() };
  }

  addXp(amount, reason = 'combat') {
    if (amount <= 0) return;
    const prevRank = this.getCurrentRank();
    this.prog.xp = (this.prog.xp || 0) + Math.round(amount);
    const nextRank = this.getCurrentRank();
    this.prog.rankLevel = nextRank.level;

    if (nextRank.level > prevRank.level) {
      let bonusStars = 0;
      for (const r of ARTERY_RANKS) {
        if (r.level > prevRank.level && r.level <= nextRank.level) {
          bonusStars += r.starsBonus || 1;
        }
      }
      this.prog.warStarsEarned = (this.prog.warStarsEarned || 0) + bonusStars;
      if (this.onRankUp) this.onRankUp(nextRank, bonusStars);
    }
    this.save.markDirty(`xp:${reason}`);
  }

  _awardMedal(medalId) {
    if (!Array.isArray(this.prog.medals)) this.prog.medals = [];
    if (this.prog.medals.includes(medalId)) return false;
    const def = ARTERY_MEDALS.find((m) => m.id === medalId);
    if (!def) return false;
    this.prog.medals.push(medalId);
    this.prog.warStarsEarned = (this.prog.warStarsEarned || 0) + (def.stars || 1);
    if (this.onUnlock) this.onUnlock(def);
    this.save.flush(`medal:${medalId}`);
    return true;
  }

  recordUnitDeployed(unitKind, count = 1) {
    const bucket = this.records.byUnitKind[unitKind] || (this.records.byUnitKind[unitKind] = { deployed: 0, slain: 0 });
    bucket.deployed = (bucket.deployed || 0) + count;
    this.save.markDirty('deploy');
  }

  recordEnemyKill(unitKind = 2, count = 1) {
    this.records.totalKills = (this.records.totalKills || 0) + count;
    const bucket = this.records.byUnitKind[unitKind] || (this.records.byUnitKind[unitKind] = { deployed: 0, slain: 0 });
    bucket.slain = (bucket.slain || 0) + count;
    if (unitKind === 5) {
      this.records.bossesSlain = (this.records.bossesSlain || 0) + count;
    }
    if (this.records.totalKills >= 1) {
      this._awardMedal('first_blood');
    }
    this.addXp(unitKind === 5 ? 65 * count : (unitKind === 2 ? 16 * count : 12 * count), 'kill');
  }

  recordSpin({ isJackpot = false, isTripleSkull = false } = {}) {
    this.records.totalSpins = (this.records.totalSpins || 0) + 1;
    if (isJackpot) {
      this.records.totalJackpots = (this.records.totalJackpots || 0) + 1;
      this._awardMedal('triple_jackpot');
      this.addXp(45, 'jackpot');
    } else if (isTripleSkull) {
      this._awardMedal('cursed_survivor');
      this.addXp(20, 'cursed_skull');
    } else {
      this.addXp(8, 'spin');
    }
  }

  recordBridgeWelded() {
    this.records.bridgesWelded = (this.records.bridgesWelded || 0) + 1;
    this._awardMedal('gorge_welder');
    this.addXp(120, 'bridge_weld');
  }

  recordStageCheckpoint({ stage, credits, difficulty, hasActiveRun = true } = {}) {
    if (typeof stage === 'number') {
      this.campaign.activeStage = stage;
      if (stage > (this.campaign.highestStageUnlocked || 1)) {
        this.campaign.highestStageUnlocked = stage;
      }
    }
    if (typeof credits === 'number') this.campaign.savedCredits = Math.max(20, Math.round(credits));
    if (typeof difficulty === 'number') this.campaign.difficulty = difficulty;
    this.campaign.hasActiveRun = Boolean(hasActiveRun);
    this.save.markDirty('checkpoint');
  }

  recordStageCleared(stage, difficulty = 1) {
    if (stage === 1) this._awardMedal('stage1_clear');
    if (stage >= 2) this.campaign.highestStageUnlocked = Math.max(this.campaign.highestStageUnlocked || 1, Math.min(3, stage + 1));
    if (difficulty >= 2) this._awardMedal('veteran_victor');
    if (stage >= 3) {
      this.campaign.campaignsWon = (this.campaign.campaignsWon || 0) + 1;
      this.campaign.hasActiveRun = false;
      this._awardMedal('hellgate_sealer');
      this.addXp(260, 'campaign_victory');
    } else {
      this.addXp(140, `stage_${stage}_clear`);
    }
    this.save.flush(`stage_${stage}_clear`);
  }
}
