// What you hear. The game says what happened and where, and this picks the sound. Things off to the
// left come from the left, and the music gets tense when the guards do.
import { ArteryAudioDirector } from '../src/artery-audio.js';
import { ArteryMusicDirector } from '../src/artery-music.js';
import { FoeMood } from '../src/artery-foes2d.js';

const CUES = {
  step: ['step', 0.3], rung: ['step', 0.25], jump: ['jump', 0.5], walljump: ['jump', 0.55], land: ['land', 0.6], dash: ['dash', 0.6],
  coin: ['coin', 0.6], ignite: ['ignite', 1], gate: ['gate', 0.9], stomp: ['thump', 0.9], bash: ['thump', 0.9], splash: ['splash', 0.9], spiked: ['hurt', 0.9],
  won: ['won', 0.9], lost: ['lost', 0.9], 'lamp-on': ['press', 0.5], 'lamp-off': ['press', 0.35], door: ['press', 0.6],
  [FoeMood.Notice]: ['notice', 0.6], [FoeMood.Windup]: ['windup', 0.9], [FoeMood.Lunge]: ['lunge', 0.9], [FoeMood.Down]: ['down', 0.9],
};

export class Sound {
  constructor(save) {
    this.sfx = new ArteryAudioDirector();
    this.music = new ArteryMusicDirector({ basePath: './assets/audio', saveManager: save, volume: 0.32 });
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

  /** `middle` and `half` are the middle of the screen and half its width, in world pixels. */
  event(what, x, middle, half, mine) {
    if (!this.ready) return;
    const [cue, volume] = what === 'hurt' ? [mine ? 'hurt' : 'thump', 0.9] : CUES[what] || [];
    if (cue) this.sfx.playSpatial(cue, x, middle, half, { volume, category: what });
  }

  tension(much) {
    if (this.playing) this.music.setTension(much);
  }
}
