# Ranks, upgrades and profiles

A ready-made progress system you can use or skip.

This part ships with the content from League of Light: six army ranks, four upgrades and eight medals. It's a good fit if your game is close to that. If it isn't, use [saves](https://artery.wynter.ai/docs/gameplay/saves/) and write your own rules.

```js
import { ArteryProgressionSystem } from './artery-systems.js';

const progress = new ArteryProgressionSystem({ saveManager: saves, onRankUp, onUnlock });
progress.addXp(40, 'mission');
progress.recordEnemyKill(2);
```

| Call | What you get |
| --- | --- |
| `getCurrentRank()`, `getNextRank()` | The rank and what comes next |
| `getAvailableStars()` | Stars left to spend |
| `buyUpgrade(id)` | `ok`, or a `reason` it didn't work |
| `getGameplayModifiers()` | The numbers to apply to your rules |

The upgrade ids are `sabot_90mm`, `slush_hopper`, `reactive_hull` and `reno_magnetics`.

## Profiles

`ArteryCharacterRegistry` is a roster with portraits, stats and service records. This one does take your own list:

```js
const roster = new ArteryCharacterRegistry(myProfiles, saves);
roster.listCommanders();
roster.get('vance');
```

[See both in Studio](https://artery.wynter.ai/studio/?tab=systems).
