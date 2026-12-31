# Every WebAssembly function

All 38 engine functions, grouped by job.

`h` is the world handle. A pointer and a length go in as two numbers.

## World

| Function | What it does |
| --- | --- |
| `artery_create(seed, slice)` | Makes a world. Slice `0` is the overpass, `1` is the canyon |
| `artery_reset(h, seed, slice)` | Starts over in the same memory |
| `artery_destroy(h)` | Frees it |
| `artery_step(h)` | Runs one 60th of a second |
| `artery_tick(h)` | Steps so far |
| `artery_checksum(h)` | One number for the whole state |
| `artery_wave(h)` | Current wave |
| `artery_kills(h)` | Kills so far |

## Commands

| Function | What it does |
| --- | --- |
| `artery_select_mode(h, mode)` | `0` marines, `1` tank, `2` everyone |
| `artery_select_single(h, index)` | Selects one unit |
| `artery_select_box(h, mask)` | Selects units by bit mask |
| `artery_cmd_move(h, x, z, attack)` | Moves the selection. Pass `1` to fight on the way |
| `artery_cmd_focus(h, enemy)` | Everyone selected attacks one enemy |
| `artery_focus_idx(h)` | The enemy they're attacking |
| `artery_cmd_airstrike(h, x, z)` | Calls an airstrike |
| `artery_strike_cd_ms(h)` | Milliseconds until the next one |
| `artery_set_vehicle_input(h, throttle, steer, boost, fire, aimX, aimZ)` | Drives the tank in the canyon |

## Reading the world

| Function | What it does |
| --- | --- |
| `artery_copy_units(h, ptr, cap)` | Writes units and returns how many |
| `artery_copy_projs(h, ptr, cap)` | Writes shots |
| `artery_copy_events(h, ptr, cap)` | Writes events |
| `artery_clear_events(h)` | Empties the event list |
| `artery_unit_stride()` | Numbers per unit |
| `artery_proj_stride()` | Numbers per shot |
| `artery_evt_stride()` | Numbers per event |
| `artery_sample_height(h, x, z)` | Ground height |

## Particles

| Function | What it does |
| --- | --- |
| `artery_vfx_step(h, dt)` | Moves particles by `dt` seconds |
| `artery_vfx_pack(h, camX, camY, camZ, ptr, cap)` | Sorts back to front and writes them |
| `artery_vfx_spawn_preset(h, id, x, y, z)` | Fires a [preset](https://artery.wynter.ai/docs/core/particle-presets/) |
| `artery_vfx_set_tunables(h, fire, smoke, wind, ash)` | Scales each kind. `1` is normal |
| `artery_part_count(h)` | Particles alive |
| `artery_part_max()` | The limit, 8,192 |
| `artery_part_stride()` | Numbers per particle |

## Color, sound and shapes

| Function | What it does |
| --- | --- |
| `artery_fill_lut3d(preset, ptr, len)` | Writes a color grade, 16,384 numbers |
| `artery_sfx_len(id)` | Samples in a sound effect |
| `artery_synth_sfx(id, ptr, len)` | Writes that effect |
| `artery_codec_blip_len(voice)` | Samples in a voice blip |
| `artery_synth_codec_blip(voice, ptr, len)` | Writes that blip |
| `artery_extrude_poly(pts, n, y0, y1, uvScale, out, cap)` | [Turns an outline into a mesh](https://artery.wynter.ai/docs/core/geometry/) |

## Memory

`memory`, `blood_alloc(bytes, align)` and `blood_free(ptr, bytes, align)` come from the Blood runtime. Free with the same size and alignment you asked for.
