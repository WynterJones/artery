# Characters with bones, from one picture

Target: SDK 0.13.0. Follows `STARTERS_AND_2D_LIGHT.md`.

## Why

People were Artery's weakest art. `model-ps2.mjs` turns a picture into a mesh with no bones and no moves, guesses
the back, and costs money each time. Blackward's cellar fighters are built from shapes in code because of it.

Bloodlathe (MIT) goes from one picture to a painted mesh on a 65-bone skeleton with recorded moves.

## What the trial showed

The same marine picture went through both.

| | `model-ps2.mjs` | Bloodlathe |
| --- | --- | --- |
| Bones and moves | None | 65 bones, any of its recorded moves |
| Back of the figure | Dark guess | Painted |
| Triangles | 8,200 | 12,000 after slimming, from 27,000 |
| File | 207 KB and its textures | 998 KB, textures inside |
| Time | Not timed | About 10 minutes |
| Paid for by | Replicate, per run | The ChatGPT plan's image limit |

Five people were made: a marine, a guard, a knight, a robed preacher and Blackward's Butcher. All but the preacher
came out fit for a game. His loose robe took 17 minutes and came away from his body.

## What was decided

- **People in Three.js games** go through `artery-figure`, which runs Bloodlathe at a pinned commit and packs the result.
- **Studio's own renderer** keeps `model-ps2.mjs`. It bends 16 bones, and these have 65.
- **Monsters and machines** keep what they had. Only `person` was tried.
- Bloodlathe isn't copied into this repo. `artery-figure setup` fetches it into the computer's cache folder.

## Why the Butcher came out thin, and what was done

Width and depth are shares of the whole height, measured halfway up.

| | Width | Depth |
| --- | --- | --- |
| Blackward's painting | 0.38 | Not shown |
| ChatGPT's first sheet of eight views | 0.32 | 0.31 |
| The model made from it | 0.30 | 0.29 |
| The sheet with `-build fat` | 0.45 | 0.52 |

The modelling copies the sheet closely. The sheet was the problem: ChatGPT pulls a heavy person toward an ordinary
body, and "stout" in the description didn't stop it. Three things came out of that.

- `-build` puts blunt proportions ahead of everything else in the order for the sheet, and has it painted again.
- `-girth` and `-belly` reshape the carved body without a new painting. Head, hands and feet keep their size.
- `make` measures the sheet against the picture and says so when the person got slimmer.

Only `fat` has been painted for real. Build with `make`, because Bloodlathe's full-quality mode carves 2.2 times as many
points and its search for the joints then ran past nine minutes without finishing.

### What a fat body broke, and where it's put right

The fat body came out of the same steps with 19 faults. Each had a cause that only shows on a wide body in loose
clothes, and each is now handled without being asked.

| What one saw | Cause | Put right in |
| --- | --- | --- |
| A flap under the chin | The head is painted on a sheet of its own, and the old one was kept | `aside`: both are painted again |
| Head and arms turned in the wrong place | Joints found in the hood and the sleeves, and at two different heights | `joints.go` |
| Flanks tore when an arm swung, the belt went into a V when jogging | The trunk hung on the arms and legs next to it | `loosen` in `room.go` |
| Arms flung up to half a circle | The wide sleeve counted as solid forearm | `sleeves` in `room.go` |
| Hands inside the belly | The moves were recorded by somebody slim | `hold.go` |
| One could look through the sleeves | The cloth had no inside | `lineSleeves` in `pack.go` |

This happens between Bloodlathe's steps `stand` and `arms`, and only on a body where more than 1 in 100 points of the
skin hang on an arm far above them. The Butcher has 3 in 100, the three ordinary ones none to 2 in 1,000.

After it, hands are at most 2 mm deep in the body when standing, walking, running and talking, and 17 mm in the
punches. In `Melee_Hook` they're still up to 68 mm deep on the wind-up. Bloodlathe also says the skin stretches too
far in 1.3 to 1.6 % of the Butcher, which is the cloth under the arms. Neither shows at the distance of a fight.

## What gets built

- `pipelines/figure-pack`: `setup`, `make`, `slim`, `pack` and `info`. Go, standard library only.
- `sdk/artery-figure.js`: loads the file, blends moves, plays one from the waist up, counts blows and holds weapons.
- `studio/assets/models/figures`: the marine, the guard and the knight, and the pieces of each.

## Coming apart (0.14.0)

- Bloodlathe's cutter makes the pieces, from the very model the game gets. It can't read a packed file, so `-pieces` hands it the one from before packing.
- `pieces.go` drops every picture the model has already. The game paints the pieces with the model's own.
- `sdk/artery-burst.js` is ours. Bloodlathe's page shows its pieces with its own renderer, and none of that code is in here.
- Pieces only meet the level, never each other. That's what keeps three bodies at once cheap.
- Nothing in the SDK imports it, so it stays a choice for each game. The first-person starter uses it. Blackward doesn't.

## Known limits

- No hands-up, kneeling or cuffed move in the library. Blackward needs those before its fighters could change.
- Hands can come out stiff when the picture shows fists.
- In a wide swing like `Melee_Hook` a fat body's hand still brushes its belly.
- Bloodlathe parts the hands of any broad body in the two-handed pistol moves: 38 cm on a brute, 53 cm on a fat man, 17 cm on the slim guard. The gun hand still aims.
- A fat body in sleeves that hang lower than a fifth of its height would have them tied to its belly. None was made yet.
- A joint the tool gets wrong has to be placed by hand, with `joints.json` and `slim -again`.
- Bloodlathe is new, so the pin only moves after the three shipped characters have been packed again and looked at.
