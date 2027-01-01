# Every command

What each tool does and where to read more.

Run any tool with `--help` to see all its options.

## The engine

| Command | What it does |
| --- | --- |
| `artery status` | Lists the engine's parts |
| `artery verify` | Replays two known battles and checks the result |
| `artery lut <0-4> <out.cube>` | Exports a [color grade](https://artery.wynter.ai/docs/render/shaders/) |
| `artery sfx <0-5> <out.wav>` | Exports a [synthesized sound](https://artery.wynter.ai/docs/audio/synth-sounds/) |
| `artery new <slug> [title]` | Adds settings for a new game inside the Artery repo |
| `artery init <folder> [name] [--fps or --2d]` | [Starts a new game](https://artery.wynter.ai/docs/start/new-game/). Run it from the Artery repo |

## The SDK

| Command | What it does |
| --- | --- |
| `artery-sdk init` | [Starts a new game](https://artery.wynter.ai/docs/start/new-game/). `--3d` or `--2d` for one you can play right away |
| `artery-sdk sync` | [Copies in the newest modules and title card art](https://artery.wynter.ai/docs/ship/update-sdk/) |
| `artery-sdk check` | Fails if a copy is old or edited, or if the game [draws without Artery](https://artery.wynter.ai/docs/start/engines/) |
| `artery-sdk games` | Lists the games in `games.json`, with the engine and SDK version each one is on |

## Art

| Command | What it does |
| --- | --- |
| `artery-art init` | Starts the [art catalog](https://artery.wynter.ai/docs/art/art-to-game/) |
| `artery-art brief` | Prints a prompt and spends nothing |
| `artery-art concept` | Paints a screen |
| `artery-art layers` | [Splits it](https://artery.wynter.ai/docs/art/split-layers/) |
| `artery-art cut` | [Lifts out parts](https://artery.wynter.ai/docs/art/cut-and-pack/) |
| `artery-art pack` | Writes the files your game loads |
| `artery-art compare` | Puts the painting beside your game |
| `artery-art check` | [Fails the build](https://artery.wynter.ai/docs/art/check-art/) if something's missing |

## Packers

| Command | What it does |
| --- | --- |
| `artery-tex-prep` | [Textures](https://artery.wynter.ai/docs/art/textures/) and their maps |
| `artery-figure` | A [rigged character](https://artery.wynter.ai/docs/art/make-characters/) from a picture |
| `artery-sculpt-3d` | A rough [3D shape](https://artery.wynter.ai/docs/art/textures/) from a picture |
| `artery-rig-pack` | [Animation clips](https://artery.wynter.ai/docs/art/animation-packs/) |
| `artery-level-pack` | [Levels](https://artery.wynter.ai/docs/art/levels/) |
| `artery-sfx-pack` | [Sound effects](https://artery.wynter.ai/docs/art/audio-packs/) |
| `artery-vo-pack` | [Story voices](https://artery.wynter.ai/docs/art/audio-packs/) |
| `artery-music-pack` | [Music stems](https://artery.wynter.ai/docs/art/audio-packs/) |
| `artery-dialogue-pack` | [Dialogue and portraits](https://artery.wynter.ai/docs/audio/dialogue-scenes/) |
| `artery-ui-pack` | [Emblems, and the UI audit](https://artery.wynter.ai/docs/art/ui-pack/) |
| `artery-slot-bell-synth` | The slot machine's bell |
| `artery-standalone` | [Desktop apps](https://artery.wynter.ai/docs/ship/desktop-apps/) |

## Testing

| Command | What it does |
| --- | --- |
| `artery-playtest` | [Plays every branch](https://artery.wynter.ai/docs/ship/playtest/) of a game and shortens any failure |

## Working on Artery itself

| Command | What it does |
| --- | --- |
| `just build` | Builds everything |
| `just verify` | Runs every check |
| `just levels` | Compiles the reference levels again |
| `just playtest-studio` | [Plays Studio](https://artery.wynter.ai/docs/ship/playtest/) and compares it with the last accepted build |
| `just studio` | Serves Studio on port 4888 |
| `just site` | Rebuilds this site and these docs |
