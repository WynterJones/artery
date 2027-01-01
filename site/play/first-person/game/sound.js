// What you hear. The game says what happened and where, and this plays it from that spot: a guard on
// your left is on your left, and one behind a wall is muffled. The music follows the fight.
import { ArteryAudioDirector } from '../src/artery-audio.js';
import { ArteryMusicDirector } from '../src/artery-music.js';
import { KINDS } from './keep.js';

// Things you do yourself, heard the same wherever you are
const MINE = {
  fire: ['pistol', 0.9], out: ['mag-out', 0.6], in: ['mag-in', 0.7], step: ['step', 0.28], lamp: ['press', 0.5],
  hurt: ['hurt', 0.9], heal: ['heal', 0.8], key: ['key', 0.9], checkpoint: ['press', 0.4], won: ['won', 0.9], lost: ['lost', 0.9],
};
// Things that happen somewhere
const THERE = { shot: ['rifle', 1], swing: ['swing', 0.9], hit: ['thud', 0.9], down: ['down', 0.9], burst: ['burst', 1], land: ['land', 0.5], miss: ['chip', 0.6], door: ['door', 1], locked: ['locked', 0.8] };

export class Sound {
  constructor(save) {
    this.sfx = new ArteryAudioDirector();
    this.music = new ArteryMusicDirector({ basePath: './assets/audio', saveManager: save, volume: 0.3 });
    this.ready = false;
    this.playing = false;
    this.wanted = true;
  }

  /** Browsers only allow sound after a press, so call this from the first one. */
  start() {
    if (this.ready) return;
    this.ready = true;
    this.sfx.init('./assets/audio');
    this.sfx.unlock();
    this.setMusic(this.wanted);
  }

  setSound(on) {
    this.sfx.setMuted(!on);
  }

  setMusic(on) {
    this.wanted = on;
    if (!this.ready || on === this.playing) return;
    this.playing = on;
    if (on) this.music.start();
    else this.music.stop();
  }

  press() {
    if (this.ready) this.sfx.playUi('press', { volume: 0.5 });
  }

  /** Where your ears are. Call it once a tick. */
  listen(p) {
    this.sfx.setListener(p.x, p.z, p.yaw);
  }

  event(what, x, z, who, game) {
    if (!this.ready) return;
    if (what === 'warn') {
      // Always loud enough to hear. hud.js draws the same warning, for anyone with the sound off
      const { ranged, wind } = KINDS[who.kind].attack;
      this.sfx.warnThreat({ id: who.id, x, z, cue: ranged ? 'cock' : 'growl', seconds: wind, occluded: !game.sees(who) });
    } else if (MINE[what]) {
      const [cue, volume] = MINE[what];
      this.sfx.playUi(cue, { volume, category: what });
    } else if (THERE[what]) {
      const [cue, volume] = THERE[what], at = what === 'miss' ? who : { x, z };
      if (at) this.sfx.playAt(cue, at, { volume, category: what, source: who?.id ?? '', occluded: !!who?.kind && !game.sees(who) });
    }
  }

  /** 0 is calm and 1 is everybody at once. */
  tension(much) {
    if (this.playing) this.music.setTension(much);
  }
}
