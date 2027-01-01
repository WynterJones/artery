// A game's ears: effects that come from where they happened, warnings you can hear coming, and music
// that follows the fight. It waits for the first press, because browsers won't play anything before one.
//
//   const sound = new GameSound({ save });
//   sound.start();                                        in the first press
//   sound.mine('pistol', 0.9);                            something you did, the same wherever you are
//   sound.at('door', { x, z }, { occluded: true });       something that happened somewhere, in 3D
//   sound.across('coin', x, middle, half);                something on a flat screen, left or right of its middle
//
// Your game extends this with one method that turns what happened into cues. Files come from `basePath`.
import { ArteryAudioDirector } from './artery-audio.js?v=451007a2f7';
import { ArteryMusicDirector } from './artery-music.js?v=451007a2f7';

export class GameSound {
  constructor({ save = null, basePath = './assets/audio', volume = 0.3, press = 'press' } = {}) {
    this.basePath = basePath;
    this.sfx = new ArteryAudioDirector();
    this.music = new ArteryMusicDirector({ basePath, saveManager: save, volume });
    this.pressCue = press;
    this.ready = false;
    this.playing = false;
    this.wanted = true;
  }

  /** Call this from a press. Calling it again does nothing. */
  start() {
    if (this.ready) return;
    this.ready = true;
    this.sfx.init(this.basePath);
    this.sfx.unlock();
    this.setMusic(this.wanted);
  }

  setSound(on) { this.sfx.setMuted(!on); }

  setMusic(on) {
    this.wanted = on;
    if (!this.ready || on === this.playing) return;
    this.playing = on;
    if (on) this.music.start();
    else this.music.stop();
  }

  /** A button on a menu. */
  press() { this.mine(this.pressCue, 0.5); }

  /** Where your ears are, once a tick. */
  listen({ x, z, yaw }) { this.sfx.setListener(x, z, yaw); }

  /** Something you did yourself. `category` is what counts as the same sound, so one can't crowd out another. */
  mine(cue, volume = 1, category = cue) {
    if (this.ready) this.sfx.playUi(cue, { volume, category });
  }

  /** Something that happened at `place` in a 3D game. Say `occluded` when there's a wall in the way. */
  at(cue, place, { volume = 1, category = cue, source = '', occluded = false } = {}) {
    if (this.ready && place) this.sfx.playAt(cue, place, { volume, category, source, occluded });
  }

  /** Something at `x` on a flat screen whose middle and half width are given, all in world pixels. */
  across(cue, x, middle, half, { volume = 1, category = cue } = {}) {
    if (this.ready) this.sfx.playSpatial(cue, x, middle, half, { volume, category });
  }

  /** An attack that's `seconds` away. It's always loud enough to hear. */
  warn({ id, x, z, cue, seconds, occluded = false }) {
    if (this.ready) this.sfx.warnThreat({ id, x, z, cue, seconds, occluded });
  }

  /** 0 is calm and 1 is everybody at once. */
  tension(much) {
    if (this.playing) this.music.setTension(much);
  }
}
