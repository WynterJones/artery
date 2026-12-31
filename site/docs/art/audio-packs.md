# Pack sounds, voices and music

Make one small file per job, in both formats browsers need.

Every packer writes WebM, plus MP3 for browsers that need it. They all use `ffmpeg`.

## Sound effects

```sh
artery-sfx-pack --manifest sfx.json --cache raw_sfx --out site/assets/audio --js-out site/src/sfx-sprites.js
```

```json
{ "id": "door_slam", "category": "ui", "prompt": "heavy steel door slam", "gen_duration": 1, "max_duration": 0.8, "gain_db": 0 }
```

Cues are made with `ELEVENLABS_API_KEY` or `REPLICATE_API_TOKEN` and kept in the cache folder. Put your own MP3 there, named after the cue, and it gets used instead.

## Story voices

```sh
artery-vo-pack --manifest vo.json --cache raw_vo --out site/assets/audio/vo --js-out site/src/story-cues.js
```

You get one recording per scene and the exact time of each line, for matching shots and subtitles. For in-game conversations use the [dialogue packer](https://artery.wynter.ai/docs/audio/dialogue-scenes/).

## Music

```sh
artery-music-pack --out site/assets/audio
```

This writes Artery's own three stems, 15.36 seconds each at 125 beats a minute. To use your music, name your files the same way and skip this.
