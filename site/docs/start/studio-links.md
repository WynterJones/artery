# Link to a Studio view

Open Studio on an exact game, tab, shader, model or replay.

Add these to `/studio/`. You can combine them.

| Setting | Values | What opens |
| --- | --- | --- |
| `slice` | `0` to `4` | One of the five games, in the order they're listed |
| `tab` | `shaders`, `lighting`, `fx`, `models`, `audio`, `dialogue`, `slices`, `systems` | The workbench on that tab |
| `shader` | A shader id, like `cel_tactical` | That look |
| `lighting` | A light id, like `midnight_ops` | That light setup |
| `fx` | An effect id, like `fx_napalm` | The effect, already fired |
| `model` | A model id, like `hellbrute` | The turntable |
| `wire` | `1` | A wireframe, along with `model` |
| `dialogue` | `studio_overpass_codec` or `studio_canyon_brief` | That scene, playing |
| `level` | `1` | The canyon's walls, route and sight line, along with `slice=1` |
| `crowd` | `1` | The 200-character crowd test |
| `room` | A room code | Joins that [room](https://artery.wynter.ai/docs/gameplay/rooms/) |
| `replay` | A replay token | Plays that [replay](https://artery.wynter.ai/docs/gameplay/replays/) |
| `skipBoot` | `1` | No title cards |

## Examples

- [The hellbrute as a wireframe](https://artery.wynter.ai/studio/?model=hellbrute&wire=1)
- [6,000 particles at once](https://artery.wynter.ai/studio/?fx=fx_stress6k)
- [A 200-character crowd](https://artery.wynter.ai/studio/?crowd=1)
- [The canyon with its walls showing](https://artery.wynter.ai/studio/?slice=1&level=1)

The ids are on the [shaders](https://artery.wynter.ai/docs/render/shaders/), [lighting](https://artery.wynter.ai/docs/render/lighting/), [particle presets](https://artery.wynter.ai/docs/core/particle-presets/) and [included models](https://artery.wynter.ai/docs/characters/included-models/) pages.
