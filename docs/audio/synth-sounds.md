---
title: Sounds with no files
summary: The core can make its own effects and voice blips.
---
These are handy for a prototype, or when a download is too much. They're mono at 22,050 Hz.

```js
const len = e.artery_sfx_len(1);
const ptr = e.blood_alloc(len * 4, 4);
e.artery_synth_sfx(1, ptr, len);

const buffer = ctx.createBuffer(1, len, 22050);
buffer.copyToChannel(new Float32Array(e.memory.buffer, ptr, len), 0);
e.blood_free(ptr, len * 4, 4);
```

| Number | Effect |
| --- | --- |
| `0` | Rifle |
| `1` | Tank cannon |
| `2` | Falling shell and explosion |
| `3` | Axe hit |
| `4` | Radio chirp |
| `5` | Engine boost |

Need a file? `artery sfx 1 cannon.wav` writes one.

## Voice blips

`artery_synth_codec_blip` makes the short tones that play as text types out.

| Number | Voice |
| --- | --- |
| `0` | Commander |
| `1` | Tank intercom |
| `2` | Demon |
| `3` | Warlock |
| `4` | Radio click |
