// Artery Studio — Unified 7-Pipeline Interactive Engine Workbench (`pipelines.js`)
//   Pipeline 1: Shaders & Blood 3D .cube LUTs (10 presets + A/B Split Wipe + Live Sliders)
//   Pipeline 2: Lighting & Atmosphere Rigs (5 presets + Live Sun Azimuth/Elevation/Intensity/Fog/Fire Controls)
//   Pipeline 3: 8K Zero-GC Fire & Volumetric Smoke FX (8 presets + Auto-Repeat + Live Solver Tunables)
//   Pipeline 4: 3D Models & Hangar Turntable Stage (8 assets + Animation State Switcher + Spin + Wireframe/Normals/Clay)
//   Pipeline 5: Blood WASM Procedural PCM Audio Soundboard (6 synthesized SFX + Pitch/Volume/Loop + Oscilloscope)
//   Pipeline 6: Dual-Portrait Console Codec & Tactical Bark Director (6 branching scenes & voice synths)
//   Pipeline 7: Deterministic 60 Hz Game Slices (01 Sector 04 Overpass RTS · 02 Iron Canyon Blitz + Pause/Step/Speed)

function compile(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
  return s;
}
function link(gl, vs, fs) {
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  return p;
}

export const SHADER_PRESETS = [
  { id: 'ps2_golden',      code: '01', name: 'PS2 Golden Era',           tag: '0.78x + Blood 3D LUT + GS Halation Bloom',       mode: 1, lutIdx: 0, resScale: 0.78, nearest: false, bloom: 0.92, grit: 0.65, mix: 1.0, surface: { toonBands: 0.0, vertexSnap: 0.0, rimBoost: 1.15 } },
  { id: 'clean_pbr',       code: '02', name: 'Clean WebGL2 Baseline',    tag: '1.00x Sharp + FXAA + Reference Filmic Grade',    mode: 0, lutIdx: -1, resScale: 1.00, nearest: false, bloom: 0.28, grit: 0.00, mix: 1.0, surface: { toonBands: 0.0, vertexSnap: 0.0, rimBoost: 1.00 } },
  { id: 'killzone_grit',   code: '03', name: 'Killzone Bleach-Bypass',   tag: 'Blood Silver LUT · Crushed Blacks + 35mm Grain', mode: 2, lutIdx: 1, resScale: 0.90, nearest: false, bloom: 0.65, grit: 1.00, mix: 1.0, surface: { toonBands: 0.0, vertexSnap: 0.0, rimBoost: 1.25 } },
  { id: 'cel_tactical',    code: '04', name: 'Tactical Cel-Ink',         tag: '3-Band Quantized Toon + Depth/Luma Ink Sobel',   mode: 3, lutIdx: -1, resScale: 1.00, nearest: false, bloom: 0.35, grit: 1.05, mix: 1.0, surface: { toonBands: 3.0, vertexSnap: 0.0, rimBoost: 1.35 } },
  { id: 'ps1_dither_240p', code: '05', name: 'Retro 240p Vertex-Dither', tag: '0.40x Nearest + Vertex Snap + Bayer RGB555',     mode: 4, lutIdx: -1, resScale: 0.40, nearest: true,  bloom: 0.25, grit: 1.15, mix: 1.0, surface: { toonBands: 0.0, vertexSnap: 120.0, rimBoost: 0.90 } },
  { id: 'trinitron_crt',   code: '06', name: 'Sony PVM Trinitron CRT',   tag: '0.68x Scanlines + RGB Phosphor Aperture Grille', mode: 5, lutIdx: 0, resScale: 0.68, nearest: false, bloom: 0.85, grit: 1.00, mix: 1.0, surface: { toonBands: 0.0, vertexSnap: 0.0, rimBoost: 1.10 } },
  { id: 'grimdark_hell',   code: '07', name: 'Grimdark Hellfire',        tag: 'Blood Hellfire LUT · Cold Steel vs Molten Ember',mode: 6, lutIdx: 2, resScale: 0.95, nearest: false, bloom: 1.15, grit: 0.85, mix: 1.0, surface: { toonBands: 0.0, vertexSnap: 0.0, rimBoost: 1.45 } },
  { id: 'valkyria_sketch', code: '08', name: 'Valkyria Ink Cross-Hatch', tag: 'Warm Canvas Paper + Diagonal Shadow Hatching',   mode: 7, lutIdx: -1, resScale: 1.00, nearest: false, bloom: 0.22, grit: 1.10, mix: 1.0, surface: { toonBands: 4.0, vertexSnap: 0.0, rimBoost: 0.85 } },
  { id: 'sin_noir',        code: '09', name: 'Blood & Ember Noir',       tag: 'Blood Noir LUT · Monochrome + Vivid Magma',      mode: 8, lutIdx: 3, resScale: 0.96, nearest: false, bloom: 0.95, grit: 1.00, mix: 1.0, surface: { toonBands: 0.0, vertexSnap: 0.0, rimBoost: 1.35 } },
  { id: 'flir_nvg',        code: '10', name: 'Military NVG / Hot-FLIR',  tag: 'Blood NVG LUT · Phosphor + White-Hot Targets',   mode: 9, lutIdx: 4, resScale: 0.82, nearest: false, bloom: 0.78, grit: 1.00, mix: 1.0, surface: { toonBands: 0.0, vertexSnap: 0.0, rimBoost: 1.40 } },
];

export const LIGHTING_RIGS = [
  { id: 'apocalypse_dusk', code: 'L1', name: 'Apocalypse Golden Dusk',   tag: 'Low warm sun + burning barrels + volcanic haze', sunDir: [-0.58, 0.64, 0.50], sunCol: [1.38, 1.04, 0.72], skyTop: [0.08, 0.11, 0.16], skyHor: [0.68, 0.35, 0.19], fogCol: [0.30, 0.21, 0.20], fireInt: 1.08 },
  { id: 'midnight_ops',    code: 'L2', name: 'Midnight Searchlight Ops', tag: 'Cold moonlight + high-contrast barrel & muzzle glow', sunDir: [0.35, 0.78, -0.45], sunCol: [0.58, 0.74, 1.12], skyTop: [0.03, 0.05, 0.10], skyHor: [0.12, 0.18, 0.28], fogCol: [0.09, 0.13, 0.20], fireInt: 1.65 },
  { id: 'blood_eclipse',   code: 'L3', name: 'Hell-Breach Blood Eclipse',tag: 'Crimson volcanic sky + scorching ember rim light', sunDir: [-0.44, 0.66, 0.60], sunCol: [1.44, 0.86, 0.66], skyTop: [0.12, 0.04, 0.06], skyHor: [0.76, 0.19, 0.11], fogCol: [0.30, 0.11, 0.11], fireInt: 1.35 },
  { id: 'overcast_ash',    code: 'L4', name: 'Overcast Concrete Fog',    tag: 'Muted steel sky + diffused ash canyon atmosphere', sunDir: [-0.25, 0.88, 0.35], sunCol: [1.05, 1.08, 1.10], skyTop: [0.22, 0.25, 0.28], skyHor: [0.46, 0.48, 0.50], fogCol: [0.38, 0.40, 0.42], fireInt: 0.90 },
  { id: 'studio_daylight', code: 'L5', name: 'Clean Look-Dev Daylight',  tag: 'Neutral 6500K key light for checking raw UVs & forms', sunDir: [-0.48, 0.76, 0.44], sunCol: [1.32, 1.30, 1.26], skyTop: [0.18, 0.28, 0.44], skyHor: [0.54, 0.62, 0.72], fogCol: [0.36, 0.41, 0.48], fireInt: 0.55 },
];

export const MODEL_CATALOG = [
  { id: 'tank',          code: 'M1', name: 'M41 Bulldog Light Tank',       tag: '360° Independent Turret + 90mm Breech Recoil + Hull Rock', tris: '7,320',  size: '595 KB', source: 'Baku Blender 5.3 Hard-Surface',   rigKey: 'tank',         animModes: [[0,'Idle'],[1,'Drive'],[2,'Fire']] },
  { id: 'marine',        code: 'M2', name: 'Armored Marine + SCAR-H',      tag: 'Rodin Gen-2 Quad + 1024px UV/ORM + 2-Bone Arm IK + 9 Clips',tris: '11,024', size: '531 KB', source: 'Rodin Gen-2 Quad + Artery Bake',  rigKey: 'marine',       animModes: [[0,'Idle'],[1,'Run'],[3,'Strafe'],[2,'Attack'],[4,'Combo'],[5,'Dodge'],[8,'Stagger'],[7,'Cheer']] },
  { id: 'hellbrute',     code: 'M3', name: 'Hellbrute + Molten Great-Axe', tag: 'Rodin Gen-2 Quad + 1024px UV/ORM + 1:1 Fist Cleave + 9 Clips',tris: '9,507', size: '530 KB', source: 'Rodin Gen-2 Quad + Artery Bake', rigKey: 'hellbrute',    animModes: [[0,'Idle'],[1,'Run'],[3,'Strafe'],[2,'Attack'],[4,'Combo'],[5,'Dodge'],[8,'Stagger'],[7,'Cheer']] },
  { id: 'gore_stalker',  code: 'M4', name: 'Gore-Stalker Hellhound',       tag: 'Rodin Gen-2 Quad · 4 Articulated Limbs + Whipping Tail',   tris: '6,799',  size: '200 KB', source: 'Rodin Gen-2 Quad + Artery Bake',  rigKey: 'goreStalker',  animModes: [[0,'Idle'],[1,'Run'],[3,'Strafe'],[2,'Pounce'],[4,'Combo'],[5,'Dodge'],[8,'Stagger'],[7,'Howl']] },
  { id: 'demon_warlock', code: 'M5', name: 'Abyssal Demon Warlock',        tag: 'Rodin Gen-2 Quad · Levitating Caster + 2-Tier Robe Chain', tris: '7,590',  size: '210 KB', source: 'Rodin Gen-2 Quad + Artery Bake',  rigKey: 'demonWarlock', animModes: [[0,'Idle'],[1,'Glide'],[3,'Strafe'],[2,'Cast'],[4,'Combo'],[5,'Dodge'],[8,'Stagger'],[7,'Chant']] },
  { id: 'arch_demon',    code: 'M6', name: 'Winged Arch-Demon Overlord',   tag: 'Rodin Gen-2 Quad · Colossal Boss + 3D Beating Bat-Wings',  tris: '8,761',  size: '246 KB', source: 'Rodin Gen-2 Quad + Artery Bake',  rigKey: 'archDemon',    animModes: [[0,'Idle'],[1,'March'],[3,'Strafe'],[2,'Slam'],[4,'Combo'],[5,'Dodge'],[8,'Stagger'],[7,'Roar']] },
  { id: 'rifle_only',    code: 'M7', name: 'SCAR-H / M203 Assault Carbine',tag: 'CNC Receiver + EOTech Sight + AN/PEQ Laser + M203 Tube',   tris: '2,824',  size: '324 KB', source: 'Baku Blender 5.3 Hard-Surface',   rigKey: 'rifleOnly',    animModes: [] },
  { id: 'axe_only',      code: 'M8', name: 'Molten Obsidian Hell-Cleaver', tag: '2.05m Forged Demon Great-Axe + Brass Collar + Magma Edge', tris: '1,108',  size: '313 KB', source: 'Baku Blender 5.3 Profile Slab',   rigKey: 'axeOnly',      animModes: [] },
  { id: 'slot_machine',  code: 'M9', name: '1997 Lucky Brigadier War-Slot',tag: 'Backlit Vegas Marquee + 3 Emblem Drums + Lever + Radio',   tris: '10,276', size: '832 KB', source: 'Baku Blender 5.3 Hard-Surface',   rigKey: 'slotFull',     animModes: [] },
];

export const AUDIO_CATALOG = [
  { id: 'sfx_rifle',     cue: 'rifle',             code: 'A1',  name: '5.56mm SCAR-H Carbine Pool',  tag: '3x Round-Robin Foley · Supersonic crack + chamber snap' },
  { id: 'sfx_cannon',    cue: 'tank_cannon',       code: 'A2',  name: '90mm M41 Tank Cannon Pool',   tag: '2x Round-Robin Foley · Breech blast + propellant punch' },
  { id: 'sfx_auto50',    cue: 'autocannon_50mm',   code: 'A3',  name: '50mm Heavy Autocannon',       tag: '500 ms · Low-end mechanized thump + casing clatter' },
  { id: 'sfx_explode',   cue: 'explode_he',        code: 'A4',  name: 'HE Ordnance & Siege Blast',   tag: '2x Round-Robin Foley · Sub-bass crater shockwave' },
  { id: 'sfx_napalm',    cue: 'explode_napalm_2',  code: 'A5',  name: 'Napalm / Thermite Firestorm', tag: '1,200 ms · Liquid ignition roar + ember crackle' },
  { id: 'sfx_airstrike', cue: 'airstrike_inbound', code: 'A6',  name: 'Inbound Jet Airstrike Run',   tag: '950 ms · Low-pitched turbine pass -> target lock' },
  { id: 'sfx_cleave',    cue: 'demon_axe',         code: 'A7',  name: 'Molten Great-Axe Cleave Pool',tag: '2x Round-Robin Foley · Forged iron swing + ember bite' },
  { id: 'sfx_roar',      cue: 'hell_lord_roar',    code: 'A8',  name: 'Arch-Demon Overlord Roar',    tag: '1,650 ms · Abyssal sub-bass guttural boss roar' },
  { id: 'sfx_thunder',   cue: 'occult_thunder',     code: 'A9',  name: 'Occult Rift Lightning',       tag: '1,150 ms · Arcane crack + low thunder roll' },
  { id: 'sfx_comms',     cue: 'deploy_comms',       code: 'A10', name: 'Tactical Squad Radio Comms',  tag: '550 ms · Military field transceiver confirmation' },
  { id: 'sfx_slot_chime',cue: 'slot_jackpot_bells', code: 'A11', name: 'Vintage War-Slot Brass Chime',tag: '1,577 ms · Warm struck-brass tubular triad + damped tokens' },
];

export const FX_CATALOG = [
  { id: 'fx_ordnance', presetIdx: 0, cue: 'explode_he',        code: 'F1', name: 'Fuel-Air Ordnance Blast',   tag: '3600K flash + Mach dust ring + blackbody fireball -> lit soot' },
  { id: 'fx_inferno',  presetIdx: 1, cue: 'explode_napalm_2',  code: 'F2', name: 'Roaring Oil-Drum Inferno',  tag: 'Worley-eroded flame tongues + curling black smoke + cinders' },
  { id: 'fx_napalm',   presetIdx: 2, cue: 'explode_napalm_2',  code: 'F3', name: 'Napalm / Thermite Carpet',  tag: '5 lingering liquid-fire pools + wind-sheared war smoke' },
  { id: 'fx_smoke',    presetIdx: 3, cue: 'deploy_comms',      code: 'F4', name: 'Volumetric Diesel Smoke',   tag: '3D normal-lit billowing smoke catching sun & barrel firelight' },
  { id: 'fx_sparks',   presetIdx: 4, cue: 'demon_axe',         code: 'F5', name: 'Ballistic Ricochet Sparks', tag: '280 velocity-stretched shrapnel streaks with asphalt bounce' },
  { id: 'fx_vortex',   presetIdx: 5, cue: 'occult_thunder',    code: 'F6', name: 'Hellfire Magma Vortex',     tag: 'Divergence-free 3D curl-noise plasma spire & volcanic ash' },
  { id: 'fx_muzzle',   presetIdx: 6, cue: 'tank_cannon',       code: 'F7', name: '90mm Muzzle & Brake Wave',  tag: 'Forward Mach flame cone + lateral brake shock smoke' },
  { id: 'fx_stress6k', presetIdx: 7, cue: 'explode_he',        code: 'F8', name: '6,000-Particle Benchmark',  tag: 'Synchronized carpet bombardment stress test (zero-GC WASM)' },
];

export const SLICE_CATALOG = [
  {
    id: 'overpass_rts',
    sliceIdx: 0,
    code: 'S1',
    name: 'Sector 04 Overpass',
    genre: 'C&C Combined-Arms Lane RTS',
    tag: '72m Viaduct Gorge · 1 M41 Tank + 3 Marines vs Demon Vanguard',
    controls: '1/2/3 Squad · Drag Box-Select · Right-Click Move/Focus · Q Airstrike · V Camera',
  },
  {
    id: 'canyon_blitz',
    sliceIdx: 1,
    code: 'S2',
    name: 'Iron Canyon Blitz',
    genre: '3rd-Person PS2 Armored Tank Action',
    tag: '124m Stepped Basalt Canyon & Tunnels · WASD Drive + Nitro + 360° Turret',
    controls: 'WASD Drive Tank · Shift Turbine Nitro · Aim Mouse + Click Fire 90mm · Q Salvo',
  },
  {
    id: 'dungeon_rpg',
    sliceIdx: 2,
    code: 'S3',
    name: 'Obsidian Rift RPG',
    genre: 'Action-RPG Dungeon Crawler Loop',
    tag: '3-Hit Buffered Cleave + I-Frame Dodge Roll + Relic Chests + Level-Up Boons',
    controls: 'WASD Move · Click/Space 3-Hit Cleave · Shift I-Frame Dodge · Q Arcane Nova',
  },
  {
    id: 'tactical_fps',
    sliceIdx: 3,
    code: 'S4',
    name: 'Bridge Breach FPS',
    genre: '1st-Person Helmet-Cam Tactical Shooter',
    tag: '3D SCAR-H Viewmodel Recoil + 3.4° Bullet Magnetism + Headshot Crits + M203',
    controls: 'Click/Drag Look · WASD Strafe · Click/Space Fire · R Reload · Q M203 Grenade',
  },
  {
    id: 'side_scroller',
    sliceIdx: 4,
    code: 'S5',
    name: 'Gorge Runner 2.5D',
    genre: '2.5D Arcade Side-Scrolling Platformer',
    tag: '135 ms Coyote Time + 155 ms Jump Buffer + Apex Hang + Head-Stomp Combos',
    controls: 'A/D Run · W/Space Jump (Coyote + Variable Cut) · Click/F Shoot · Q Dash-Slam',
  },
];

export const DIALOGUE_CATALOG = [
  { id: 'dlg_overpass',  kind: 'scene', sceneId: 'studio_overpass_codec', sliceIdx: 0, voiceId: 0, code: 'D1', name: 'Overpass Tactical Parley',  tag: 'Voiced Dual-Portrait Codec + WebAudio Radio/Abyssal DSP · [1]/[2] Choice' },
  { id: 'dlg_canyon',    kind: 'scene', sceneId: 'studio_canyon_brief',   sliceIdx: 1, voiceId: 3, code: 'D2', name: 'Iron Canyon Intercept',     tag: 'Voiced Coven Echo vs CVC Intercom Codec · Artillery / Chase Cam Choice' },
  { id: 'bark_vance',    kind: 'bark',  barkId: 'bark_vance_brass',       voiceId: 0,  code: 'V0', name: 'Gen. Vance · Command Brass', tag: 'Actor VO + VHF Field Radio DSP (315–3480 Hz + Carrier Squelch)' },
  { id: 'bark_kowalski', kind: 'bark',  barkId: 'bark_kowalski_tac',      voiceId: 1,  code: 'V1', name: 'Sgt. Kowalski · Intercom',   tag: 'Actor VO + M41 CVC Turret Hull Convolver & Throat-Mic DSP' },
  { id: 'bark_malakor',  kind: 'bark',  barkId: 'bark_malakor_rift',      voiceId: 2,  code: 'V2', name: 'Lord Malakor · Overlord',    tag: 'Actor VO + 58 Hz Sub-Harmonic Growl + Dark Cavern Reverb DSP' },
  { id: 'bark_vexia',    kind: 'bark',  barkId: 'bark_vexia_coven',       voiceId: 3,  code: 'V3', name: 'Warlock Vexia · Coven',      tag: 'Actor VO + Stereo Quadrature Coven Chorus + Rift Echo DSP' },
];

function sunDirToAngles(dir) {
  const l = Math.hypot(dir[0], dir[1], dir[2]) || 1;
  const nx = dir[0] / l, ny = Math.max(-1, Math.min(1, dir[1] / l)), nz = dir[2] / l;
  return {
    azimuth: Math.round((Math.atan2(nx, nz) * 180) / Math.PI),
    elevation: Math.max(12, Math.min(84, Math.round((Math.asin(ny) * 180) / Math.PI))),
  };
}

const QUAD_VS = `#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}
`;

const BRIGHT_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
out vec4 fragColor;
void main() {
  vec3 c = texture(uTex, vUv).rgb;
  float luma = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float warm = max(0.0, c.r - c.b * 0.65);
  float k = smoothstep(0.54, 1.05, max(luma, warm * 0.92));
  fragColor = vec4(c * k * 1.25, 1.0);
}
`;

const BLUR_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uStep;
out vec4 fragColor;
void main() {
  vec3 sum = texture(uTex, vUv).rgb * 0.227027;
  vec2 o1 = uStep * 1.384615;
  vec2 o2 = uStep * 3.230769;
  sum += (texture(uTex, vUv + o1).rgb + texture(uTex, vUv - o1).rgb) * 0.316216;
  sum += (texture(uTex, vUv + o2).rgb + texture(uTex, vUv - o2).rgb) * 0.070270;
  fragColor = vec4(sum, 1.0);
}
`;

const COMPOSITE_FS = `#version 300 es
precision highp float;
precision highp sampler3D;
in vec2 vUv;

uniform sampler2D uSceneColor;
uniform sampler2D uSceneDepth;
uniform sampler2D uBloomTex;
uniform sampler3D uLut3D;

uniform int uMode;
uniform float uUseLut;
uniform vec2 uOutRes;
uniform vec2 uSceneRes;
uniform vec2 uNearFar;
uniform float uTime;
uniform float uMix;
uniform float uBloomAmt;
uniform float uGritAmt;
uniform float uSplitX;
uniform float uNearest;
uniform float uStudioMode;

out vec4 fragColor;

float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float bayer4(vec2 px) {
  ivec2 p = ivec2(mod(px, 4.0));
  int idx = p.y * 4 + p.x;
  const float m[16] = float[16](
     0.0,  8.0,  2.0, 10.0,
    12.0,  4.0, 14.0,  6.0,
     3.0, 11.0,  1.0,  9.0,
    15.0,  7.0, 13.0,  5.0
  );
  return (m[idx] + 0.5) / 16.0;
}

float linearDepth(vec2 uv) {
  float z = texture(uSceneDepth, uv).r * 2.0 - 1.0;
  float n = uNearFar.x;
  float f = uNearFar.y;
  float lin = (2.0 * n * f) / max(0.001, f + n - z * (f - n));
  return clamp(lin / 110.0, 0.0, 1.0);
}

vec3 applyBloodLut(vec3 c) {
  if (uUseLut < 0.5) return c;
  vec3 uvw = clamp(c, 0.0, 1.0) * (15.0 / 16.0) + (0.5 / 16.0);
  return texture(uLut3D, uvw).rgb;
}

vec3 sampleSceneFXAA(vec2 uv) {
  if (uNearest > 0.5) return texture(uSceneColor, uv).rgb;
  vec2 texel = 1.0 / max(uSceneRes, vec2(1.0));
  vec3 rgbM  = texture(uSceneColor, uv).rgb;
  vec3 rgbNW = texture(uSceneColor, uv + vec2(-1.0, -1.0) * texel).rgb;
  vec3 rgbNE = texture(uSceneColor, uv + vec2( 1.0, -1.0) * texel).rgb;
  vec3 rgbSW = texture(uSceneColor, uv + vec2(-1.0,  1.0) * texel).rgb;
  vec3 rgbSE = texture(uSceneColor, uv + vec2( 1.0,  1.0) * texel).rgb;

  float lM = luma(rgbM), lNW = luma(rgbNW), lNE = luma(rgbNE), lSW = luma(rgbSW), lSE = luma(rgbSE);
  float lMin = min(lM, min(min(lNW, lNE), min(lSW, lSE)));
  float lMax = max(lM, max(max(lNW, lNE), max(lSW, lSE)));
  if (lMax - lMin < 0.045) return rgbM;

  vec2 dir = vec2(-((lNW + lNE) - (lSW + lSE)), ((lNW + lSW) - (lNE + lSE)));
  float dirReduce = max((lNW + lNE + lSW + lSE) * (0.25 * 0.125), 1.0 / 128.0);
  float rcpDirMin = 1.0 / (min(abs(dir.x), abs(dir.y)) + dirReduce);
  dir = clamp(dir * rcpDirMin, vec2(-4.0), vec2(4.0)) * texel;

  vec3 rgbA = 0.5 * (
    texture(uSceneColor, uv + dir * (1.0 / 3.0 - 0.5)).rgb +
    texture(uSceneColor, uv + dir * (2.0 / 3.0 - 0.5)).rgb
  );
  vec3 rgbB = rgbA * 0.5 + 0.25 * (
    texture(uSceneColor, uv + dir * -0.5).rgb +
    texture(uSceneColor, uv + dir *  0.5).rgb
  );
  float lB = luma(rgbB);
  return (lB < lMin || lB > lMax) ? rgbA : rgbB;
}

float sobelEdge(vec2 uv) {
  vec2 t = 1.15 / max(uSceneRes, vec2(1.0));
  float dNW = linearDepth(uv + vec2(-t.x, -t.y));
  float dN  = linearDepth(uv + vec2( 0.0, -t.y));
  float dNE = linearDepth(uv + vec2( t.x, -t.y));
  float dW  = linearDepth(uv + vec2(-t.x,  0.0));
  float dE  = linearDepth(uv + vec2( t.x,  0.0));
  float dSW = linearDepth(uv + vec2(-t.x,  t.y));
  float dS  = linearDepth(uv + vec2( 0.0,  t.y));
  float dSE = linearDepth(uv + vec2( t.x,  t.y));

  float gxD = -dNW - 2.0*dW - dSW + dNE + 2.0*dE + dSE;
  float gyD = -dNW - 2.0*dN - dNE + dSW + 2.0*dS + dSE;
  float depthEdge = smoothstep(0.014, 0.042, length(vec2(gxD, gyD)));

  float lN = luma(texture(uSceneColor, uv + vec2(0.0, -t.y)).rgb);
  float lS = luma(texture(uSceneColor, uv + vec2(0.0,  t.y)).rgb);
  float lW = luma(texture(uSceneColor, uv + vec2(-t.x, 0.0)).rgb);
  float lE = luma(texture(uSceneColor, uv + vec2( t.x, 0.0)).rgb);
  float lumaEdge = smoothstep(0.16, 0.36, length(vec2(lE - lW, lS - lN)));

  float skyMask = 1.0 - smoothstep(0.84, 0.98, dN);
  return clamp(max(depthEdge, lumaEdge * 0.58) * skyMask, 0.0, 1.0);
}

void main() {
  vec2 uv = vUv;
  vec3 rawBase = sampleSceneFXAA(uv);
  vec3 bloom = (uBloomAmt > 0.005 || uSplitX > 0.0) ? texture(uBloomTex, uv).rgb : vec3(0.0);
  vec3 baseline = clamp(rawBase + bloom * 0.25, 0.0, 1.0);

  if (uSplitX > 0.0) {
    float lineDist = abs(uv.x - uSplitX) * uOutRes.x;
    if (lineDist < 1.5) {
      fragColor = vec4(0.64, 0.90, 0.21, 1.0);
      return;
    }
    if (uv.x < uSplitX) {
      fragColor = vec4(baseline, 1.0);
      return;
    }
  }

  vec3 col = rawBase;
  vec2 vigUv = uv * 2.0 - 1.0;
  float vig = clamp(1.0 - dot(vigUv, vigUv) * 0.28, 0.0, 1.0);

  if (uMode == 0) {
    col = rawBase + bloom * (0.28 * uBloomAmt);
  } else if (uMode == 1) {
    vec2 px = 1.0 / max(uSceneRes, vec2(1.0));
    vec3 ghost = 0.5 * (texture(uSceneColor, uv + vec2(px.x, 0.0)).rgb + texture(uSceneColor, uv - vec2(0.0, px.y)).rgb);
    vec3 graded = applyBloodLut(mix(rawBase, ghost, 0.22));
    if (uStudioMode > 0.5) {
      // Preserve PS2 LUT & halation on lit models while keeping the dark Look-Dev studio backdrop un-posterized & deep charcoal!
      float fgMask = smoothstep(0.07, 0.24, max(rawBase.r, max(rawBase.g, rawBase.b)));
      col = mix(rawBase, graded, fgMask);
      col += bloom * vec3(1.10, 0.96, 0.76) * (0.78 * uBloomAmt);
      col *= mix(0.88, 1.02, vig);
    } else {
      col = graded;
      col += bloom * vec3(1.12, 0.96, 0.74) * (0.95 * uBloomAmt);
      float d = (bayer4(gl_FragCoord.xy) - 0.5) * (0.032 * uGritAmt);
      col = floor((col + d) * 48.0 + 0.5) / 48.0;
      col *= mix(0.82, 1.03, vig);
    }
  } else if (uMode == 2) {
    vec2 ca = (uv - 0.5) * 0.0045 * uGritAmt;
    col.r = texture(uSceneColor, uv + ca).r;
    col.b = texture(uSceneColor, uv - ca).b;
    col = applyBloodLut(col) + bloom * vec3(1.05, 0.88, 0.72) * (0.68 * uBloomAmt);
    float grain = (hash12(gl_FragCoord.xy + fract(uTime) * 97.0) - 0.5) * 0.075 * uGritAmt;
    col = pow(max(col + grain, 0.0), vec3(1.08)) * mix(0.62, 1.04, vig);
  } else if (uMode == 3) {
    float lum = luma(col);
    col = mix(vec3(lum), col, 1.32);
    col = floor(col * 12.0 + 0.5) / 12.0 * 0.35 + col * 0.65 + bloom * (0.38 * uBloomAmt);
    float edge = sobelEdge(uv) * clamp(uGritAmt, 0.0, 2.0);
    col = mix(col, vec3(0.04, 0.03, 0.05), clamp(edge * 0.94, 0.0, 0.96));
  } else if (uMode == 4) {
    col += bloom * (0.25 * uBloomAmt);
    vec2 lowPx = floor(uv * uSceneRes);
    float b = (bayer4(lowPx) - 0.5) * (0.095 * uGritAmt);
    col = pow(floor(clamp(col + b, 0.0, 1.0) * 24.0 + 0.5) / 24.0, vec3(0.96)) * 1.05;
  } else if (uMode == 5) {
    vec2 cUv = uv * 2.0 - 1.0;
    cUv *= 1.0 + dot(cUv, cUv) * 0.025 * uGritAmt;
    vec2 sUv = cUv * 0.5 + 0.5;
    if (sUv.x < 0.0 || sUv.x > 1.0 || sUv.y < 0.0 || sUv.y > 1.0) {
      col = vec3(0.01);
    } else {
      float sub = 0.0014 * uGritAmt;
      col.r = texture(uSceneColor, sUv + vec2(sub, 0.0)).r;
      col.g = texture(uSceneColor, sUv).g;
      col.b = texture(uSceneColor, sUv - vec2(sub, 0.0)).b;
      col = applyBloodLut(col) + texture(uBloomTex, sUv).rgb * (0.88 * uBloomAmt);
      float scan = 0.84 + 0.16 * sin(gl_FragCoord.y * 3.14159);
      int triad = int(mod(gl_FragCoord.x, 3.0));
      vec3 mask = (triad == 0) ? vec3(1.14, 0.90, 0.90) : (triad == 1) ? vec3(0.90, 1.14, 0.90) : vec3(0.90, 0.90, 1.14);
      col *= mix(vec3(1.0), mask * scan, clamp(uGritAmt * 0.85, 0.0, 1.4)) * 1.10;
      col *= mix(0.35, 1.0, smoothstep(1.02, 0.92, max(abs(cUv.x), abs(cUv.y))));
    }
  } else if (uMode == 6) {
    col = applyBloodLut(col);
    col += bloom * vec3(1.18, 0.72, 0.44) * (1.10 * uBloomAmt);
    col *= mix(0.52, 1.06, vig);
  } else if (uMode == 7) {
    float lum = luma(col);
    col = mix(vec3(lum), col, 0.82) * vec3(0.98, 0.94, 0.85) * 1.08;
    float h1 = sin((gl_FragCoord.x + gl_FragCoord.y) * 0.85);
    float h2 = sin((gl_FragCoord.x - gl_FragCoord.y) * 0.85);
    float hatch = 1.0;
    if (lum < 0.42) hatch -= smoothstep(0.45, 0.85, h1) * (0.42 - lum) * 0.85 * uGritAmt;
    if (lum < 0.24) hatch -= smoothstep(0.45, 0.85, h2) * (0.24 - lum) * 1.15 * uGritAmt;
    col *= clamp(hatch, 0.35, 1.0);
    float edge = sobelEdge(uv) * clamp(uGritAmt, 0.0, 2.0);
    col = mix(col, vec3(0.14, 0.10, 0.08), clamp(edge * 0.88, 0.0, 0.94)) + bloom * (0.22 * uBloomAmt);
  } else if (uMode == 8) {
    vec3 src = clamp(col + bloom * (0.85 * uBloomAmt), 0.0, 1.0);
    col = applyBloodLut(src);
    col += (hash12(gl_FragCoord.xy + fract(uTime) * 53.0) - 0.5) * 0.06 * uGritAmt;
    col *= mix(0.55, 1.05, vig);
  } else if (uMode == 9) {
    float d = linearDepth(uv);
    float edge = sobelEdge(uv) * 0.32;
    col = applyBloodLut(clamp(col + vec3(edge * 0.2, edge, edge * 0.3) + (1.0 - d) * 0.06, 0.0, 1.0));
    col += luma(bloom) * vec3(0.28, 1.0, 0.48) * (0.85 * uBloomAmt);
    float scan = 0.90 + 0.10 * sin(gl_FragCoord.y * 2.2 + uTime * 18.0);
    float noise = (hash12(gl_FragCoord.xy + fract(uTime) * 131.0) - 0.5) * 0.11 * uGritAmt;
    col = col * scan + vec3(0.03, 0.12, 0.05) * noise;
    col *= mix(0.25, 1.08, smoothstep(1.22, 0.68, length(vigUv * vec2(1.05, 1.15))));
  }

  col = mix(baseline, clamp(col, 0.0, 1.0), clamp(uMix, 0.0, 1.5));
  fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

export class ArteryPipelineManager {
  constructor(gl) {
    this.gl = gl;
    this.shaders = SHADER_PRESETS;
    this.lightings = LIGHTING_RIGS;
    this.fxList = FX_CATALOG;
    this.models = MODEL_CATALOG;
    this.audios = AUDIO_CATALOG;
    this.dialogues = DIALOGUE_CATALOG;
    this.slices = SLICE_CATALOG;

    this.shaderIdx = 0;
    this.lightingIdx = 0;
    this.activeFxIdx = 0;
    this.inspectedModelId = null; // null = live game slice, else Hangar Look-Dev Turntable!
    this.meshDebugMode = 0;       // 0=TexturedLit, 1=WireframeOverlay, 2=WorldNormals, 3=ClaySculpt

    this.splitEnabled = false;
    this.splitX = 0.50;

    // Clean up retired voting storage key once at boot
    try { localStorage.removeItem('artery_votes_v1'); } catch {}

    this.overrides = this._loadJson('artery_shader_overrides_v1', {});
    this.lightOverrides = this._loadJson('artery_light_overrides_v1', {});
    this.vfxTunables = this._loadJson('artery_vfx_tune_v1', { fire: 1.0, smoke: 1.0, wind: 1.0, ash: 1.0 });

    // Live interactive workbench states across tabs
    this.fxAutoRepeat = false;
    this.turntable = {
      animState: 1,     // 0=Idle, 1=Run, 2=Attack, 7=Cheer
      stageMode: 'grid',// 'grid' = Machined Plinth + Infinite Metric Grid, 'void' = Pure Studio Void + Shadow Catcher
      autoSpin: true,
      spinSpeed: 0.55,
      stageLight: 1.0,
      userZoom: 1.0,
      resetSeq: 0,
    };
    this.audioOpts = {
      pitch: 1.0,
      volume: 0.76,
      pan: 0.0,
      loop: false,
    };
    this.simOpts = {
      paused: false,
      speed: 1.0,
      stepOnce: 0,
    };

    // Cached zero-GC merged shader & lighting descriptors
    this._shaderDirty = true;
    this._cachedShader = null;
    this._lightDirty = true;
    this._cachedLight = {
      id: '',
      code: '',
      name: '',
      tag: '',
      sunDir: new Float32Array(3),
      sunCol: new Float32Array(3),
      skyTop: new Float32Array(3),
      skyHor: new Float32Array(3),
      fogCol: new Float32Array(3),
      fireInt: 1.0,
      fogDensity: 1.0,
      sunAzimuth: -49,
      sunElevation: 40,
      sunIntensity: 1.0,
    };

    this.nearPlane = 0.3;
    this.farPlane = 480.0;
    this.sceneW = 0; this.sceneH = 0;
    this.bloomW = 0; this.bloomH = 0;
    this.lastFilterNearest = null;
    this.lutTextures = [];

    this.fps = 60;
    this.avgMs = 16.7;
    this.low1Fps = 60;
    this.historyMs = new Float32Array(72);
    this.histCursor = 0;
    this.histFilled = 0;
    this.crowdBenchmarkEnabled = false;
    this.frameStats = { draws: 0, tris: 0, particles: 0, culled: 0, instancedUnits: 0, internalW: 0, internalH: 0, resScale: 1, checksum: 0 };

    this._initGL();
  }

  _loadJson(k, fb) { try { const r = localStorage.getItem(k); return r ? JSON.parse(r) : fb; } catch { return fb; } }
  _saveJson(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }

  _initGL() {
    const gl = this.gl;
    this.quadVao = gl.createVertexArray();

    this.progBright = link(gl, QUAD_VS, BRIGHT_FS);
    this.uBrightTex = gl.getUniformLocation(this.progBright, 'uTex');

    this.progBlur = link(gl, QUAD_VS, BLUR_FS);
    this.uBlurTex = gl.getUniformLocation(this.progBlur, 'uTex');
    this.uBlurStep = gl.getUniformLocation(this.progBlur, 'uStep');

    this.progComp = link(gl, QUAD_VS, COMPOSITE_FS);
    this.uComp = {};
    for (const k of [
      'uSceneColor','uSceneDepth','uBloomTex','uLut3D','uMode','uUseLut',
      'uOutRes','uSceneRes','uNearFar','uTime','uMix','uBloomAmt','uGritAmt','uSplitX','uNearest','uStudioMode',
    ]) {
      this.uComp[k] = gl.getUniformLocation(this.progComp, k);
    }

    this.sceneColorTex = gl.createTexture();
    this.sceneDepthTex = gl.createTexture();
    this.sceneFbo = gl.createFramebuffer();
    this.sceneDepthCopyTex = gl.createTexture();
    this.sceneDepthCopyFbo = gl.createFramebuffer();
    this.bloomTexA = gl.createTexture();
    this.bloomFboA = gl.createFramebuffer();
    this.bloomTexB = gl.createTexture();
    this.bloomFboB = gl.createFramebuffer();

    this.dummyLut3D = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_3D, this.dummyLut3D);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, 1, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255,255,255,255]));

    this.blackTex2D = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.blackTex2D);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0,0,0,255]));
  }

  uploadBloodLuts(lutBytesList) {
    const gl = this.gl;
    this.lutTextures = lutBytesList.map((bytes) => {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_3D, t);
      gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, 16, 16, 16, 0, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE);
      return t;
    });
  }

  getActiveShader() {
    if (!this._shaderDirty && this._cachedShader) return this._cachedShader;
    const base = this.shaders[this.shaderIdx] || this.shaders[0];
    const ov = this.overrides[base.id] || {};
    this._cachedShader = {
      ...base,
      resScale: ov.resScale ?? base.resScale,
      bloom: ov.bloom ?? base.bloom,
      grit: ov.grit ?? base.grit,
      mix: ov.mix ?? base.mix,
    };
    this._shaderDirty = false;
    return this._cachedShader;
  }

  getActiveLighting() {
    if (!this._lightDirty) return this._cachedLight;
    const base = this.lightings[this.lightingIdx] || this.lightings[0];
    const defAng = sunDirToAngles(base.sunDir);
    const ov = this.lightOverrides[base.id] || {};
    const az = ov.sunAzimuth ?? defAng.azimuth;
    const el = ov.sunElevation ?? defAng.elevation;
    const sunInt = ov.sunIntensity ?? 1.0;
    const fogDens = ov.fogDensity ?? 1.0;
    const fireInt = ov.fireInt ?? base.fireInt;

    const azR = (az * Math.PI) / 180;
    const elR = (el * Math.PI) / 180;
    const ce = Math.cos(elR);
    const out = this._cachedLight;
    out.id = base.id;
    out.code = base.code;
    out.name = base.name;
    out.tag = base.tag;
    out.sunDir[0] = Math.sin(azR) * ce;
    out.sunDir[1] = Math.sin(elR);
    out.sunDir[2] = Math.cos(azR) * ce;
    out.sunCol[0] = base.sunCol[0] * sunInt;
    out.sunCol[1] = base.sunCol[1] * sunInt;
    out.sunCol[2] = base.sunCol[2] * sunInt;
    out.skyTop[0] = base.skyTop[0]; out.skyTop[1] = base.skyTop[1]; out.skyTop[2] = base.skyTop[2];
    out.skyHor[0] = base.skyHor[0]; out.skyHor[1] = base.skyHor[1]; out.skyHor[2] = base.skyHor[2];
    out.fogCol[0] = base.fogCol[0]; out.fogCol[1] = base.fogCol[1]; out.fogCol[2] = base.fogCol[2];
    out.fireInt = fireInt;
    out.fogDensity = fogDens;
    out.sunAzimuth = az;
    out.sunElevation = el;
    out.sunIntensity = sunInt;
    this._lightDirty = false;
    return out;
  }

  setShaderIndex(i) {
    this.shaderIdx = ((i % this.shaders.length) + this.shaders.length) % this.shaders.length;
    this._shaderDirty = true;
  }
  setShaderById(id) {
    const i = this.shaders.findIndex((s) => s.id === id);
    if (i >= 0) { this.shaderIdx = i; this._shaderDirty = true; }
  }
  setLightingIndex(i) {
    this.lightingIdx = ((i % this.lightings.length) + this.lightings.length) % this.lightings.length;
    this._lightDirty = true;
  }
  setLightingById(id) {
    const i = this.lightings.findIndex((l) => l.id === id);
    if (i >= 0) { this.lightingIdx = i; this._lightDirty = true; }
  }

  setOverride(key, val) {
    const base = this.shaders[this.shaderIdx];
    if (!this.overrides[base.id]) this.overrides[base.id] = {};
    this.overrides[base.id][key] = val;
    this._shaderDirty = true;
    this._saveJson('artery_shader_overrides_v1', this.overrides);
  }

  resetActiveOverrides() {
    const base = this.shaders[this.shaderIdx];
    delete this.overrides[base.id];
    this._shaderDirty = true;
    this._saveJson('artery_shader_overrides_v1', this.overrides);
  }

  setLightOverride(key, val) {
    const base = this.lightings[this.lightingIdx];
    if (!this.lightOverrides[base.id]) this.lightOverrides[base.id] = {};
    this.lightOverrides[base.id][key] = val;
    this._lightDirty = true;
    this._saveJson('artery_light_overrides_v1', this.lightOverrides);
  }

  resetActiveLightOverrides() {
    const base = this.lightings[this.lightingIdx];
    delete this.lightOverrides[base.id];
    this._lightDirty = true;
    this._saveJson('artery_light_overrides_v1', this.lightOverrides);
  }

  setVfxTunable(key, val) {
    this.vfxTunables[key] = val;
    this._saveJson('artery_vfx_tune_v1', this.vfxTunables);
  }

  resetVfxTunables() {
    this.vfxTunables = { fire: 1.0, smoke: 1.0, wind: 1.0, ash: 1.0 };
    this._saveJson('artery_vfx_tune_v1', this.vfxTunables);
  }

  requestTurntableReset() {
    this.turntable.userZoom = 1.0;
    this.turntable.resetSeq++;
  }

  exportTabPreset(tab) {
    if (tab === 'lighting') {
      const l = this.getActiveLighting();
      return {
        artery: 1,
        pipeline: 'lighting',
        preset: l.id,
        values: {
          sunAzimuth: l.sunAzimuth,
          sunElevation: l.sunElevation,
          sunIntensity: +l.sunIntensity.toFixed(2),
          fogDensity: +l.fogDensity.toFixed(2),
          fireInt: +l.fireInt.toFixed(2),
        },
      };
    }
    if (tab === 'fx') {
      const fx = this.fxList[this.activeFxIdx] || this.fxList[0];
      return {
        artery: 1,
        pipeline: 'fx',
        preset: fx.id,
        tunables: { ...this.vfxTunables },
      };
    }
    if (tab === 'models') {
      const m = this.models.find((x) => x.id === this.inspectedModelId) || this.models[0];
      return {
        artery: 1,
        pipeline: 'models',
        model: m.id,
        rigKey: m.rigKey,
        viewMode: this.meshDebugMode,
        animState: this.turntable.animState,
      };
    }
    const s = this.getActiveShader();
    return {
      artery: 1,
      pipeline: 'shaders',
      preset: s.id,
      values: {
        mix: +s.mix.toFixed(2),
        bloom: +s.bloom.toFixed(2),
        grit: +s.grit.toFixed(2),
        resScale: +s.resScale.toFixed(2),
      },
    };
  }

  exportEngineStack() {
    const l = this.getActiveLighting();
    const s = this.getActiveShader();
    return {
      engine: 'Artery v0.3.0 (Bloodlang + WebGL2 + Topological DQS + 8K Zero-GC VFX)',
      shader: { id: s.id, mix: s.mix, bloom: s.bloom, grit: s.grit, resScale: s.resScale },
      lighting: {
        id: l.id,
        sunAzimuth: l.sunAzimuth,
        sunElevation: l.sunElevation,
        sunIntensity: +l.sunIntensity.toFixed(2),
        fogDensity: +l.fogDensity.toFixed(2),
        fireInt: +l.fireInt.toFixed(2),
      },
      vfxTunables: { ...this.vfxTunables },
    };
  }

  _ensureTargets(canvasW, canvasH, cfg) {
    const gl = this.gl;
    const scale = Math.max(0.25, Math.min(1.0, cfg.resScale));
    const sw = Math.max(64, Math.floor(canvasW * scale));
    const sh = Math.max(64, Math.floor(canvasH * scale));
    const filter = cfg.nearest ? gl.NEAREST : gl.LINEAR;

    if (sw !== this.sceneW || sh !== this.sceneH) {
      this.sceneW = sw; this.sceneH = sh;
      this.lastFilterNearest = cfg.nearest;

      gl.bindTexture(gl.TEXTURE_2D, this.sceneColorTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, sw, sh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

      gl.bindTexture(gl.TEXTURE_2D, this.sceneDepthTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, sw, sh, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

      gl.bindFramebuffer(gl.FRAMEBUFFER, this.sceneFbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.sceneColorTex, 0);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.sceneDepthTex, 0);

      gl.bindTexture(gl.TEXTURE_2D, this.sceneDepthCopyTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, sw, sh, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

      gl.bindFramebuffer(gl.FRAMEBUFFER, this.sceneDepthCopyFbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.sceneDepthCopyTex, 0);
      gl.drawBuffers([gl.NONE]);
      gl.readBuffer(gl.NONE);
    } else if (this.lastFilterNearest !== cfg.nearest) {
      this.lastFilterNearest = cfg.nearest;
      gl.bindTexture(gl.TEXTURE_2D, this.sceneColorTex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    }

    const bw = Math.max(32, Math.floor(canvasW * 0.25));
    const bh = Math.max(32, Math.floor(canvasH * 0.25));
    if (bw !== this.bloomW || bh !== this.bloomH) {
      this.bloomW = bw; this.bloomH = bh;
      for (const [tex, fbo] of [[this.bloomTexA, this.bloomFboA], [this.bloomTexB, this.bloomFboB]]) {
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, bw, bh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      }
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  beginScenePass(canvasW, canvasH) {
    const cfg = this.getActiveShader();
    this._ensureTargets(canvasW, canvasH, cfg);
    this.frameStats.draws = 0;
    this.frameStats.tris = 0;
    this.frameStats.internalW = this.sceneW;
    this.frameStats.internalH = this.sceneH;
    this.frameStats.resScale = cfg.resScale;
    return cfg;
  }

  copySceneDepthForSoftVfx() {
    const gl = this.gl;
    if (this.sceneW <= 0 || this.sceneH <= 0) return;
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.sceneFbo);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.sceneDepthCopyFbo);
    gl.blitFramebuffer(0, 0, this.sceneW, this.sceneH, 0, 0, this.sceneW, this.sceneH, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.sceneFbo);
  }

  recordDraw(tris) {
    this.frameStats.draws++;
    this.frameStats.tris += tris;
  }

  endScenePass(canvasW, canvasH, time, rawDtMs) {
    const gl = this.gl;
    const cfg = this.getActiveShader();
    const runBloom = cfg.bloom > 0.005 || this.splitEnabled;

    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.depthMask(false);
    gl.bindVertexArray(this.quadVao);

    if (runBloom) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomFboA);
      gl.viewport(0, 0, this.bloomW, this.bloomH);
      gl.useProgram(this.progBright);
      gl.uniform1i(this.uBrightTex, 0);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.sceneColorTex);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      gl.useProgram(this.progBlur);
      gl.uniform1i(this.uBlurTex, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomFboB);
      gl.uniform2f(this.uBlurStep, 1.0 / this.bloomW, 0.0);
      gl.bindTexture(gl.TEXTURE_2D, this.bloomTexA);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      gl.bindFramebuffer(gl.FRAMEBUFFER, this.bloomFboA);
      gl.uniform2f(this.uBlurStep, 0.0, 1.0 / this.bloomH);
      gl.bindTexture(gl.TEXTURE_2D, this.bloomTexB);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvasW, canvasH);
    gl.useProgram(this.progComp);
    gl.uniform1i(this.uComp.uSceneColor, 0);
    gl.uniform1i(this.uComp.uSceneDepth, 1);
    gl.uniform1i(this.uComp.uBloomTex, 2);
    gl.uniform1i(this.uComp.uLut3D, 3);
    gl.uniform1i(this.uComp.uMode, cfg.mode);
    const hasLut = cfg.lutIdx >= 0 && Boolean(this.lutTextures[cfg.lutIdx]);
    gl.uniform1f(this.uComp.uUseLut, hasLut ? 1.0 : 0.0);
    gl.uniform2f(this.uComp.uOutRes, canvasW, canvasH);
    gl.uniform2f(this.uComp.uSceneRes, this.sceneW, this.sceneH);
    gl.uniform2f(this.uComp.uNearFar, this.nearPlane, this.farPlane);
    gl.uniform1f(this.uComp.uTime, time);
    gl.uniform1f(this.uComp.uMix, cfg.mix);
    gl.uniform1f(this.uComp.uBloomAmt, cfg.bloom);
    gl.uniform1f(this.uComp.uGritAmt, cfg.grit);
    gl.uniform1f(this.uComp.uSplitX, this.splitEnabled ? this.splitX : -1.0);
    gl.uniform1f(this.uComp.uNearest, cfg.nearest ? 1.0 : 0.0);
    gl.uniform1f(this.uComp.uStudioMode, this.inspectedModelId ? 1.0 : 0.0);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.sceneColorTex);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.sceneDepthTex);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, runBloom ? this.bloomTexA : this.blackTex2D);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_3D, hasLut ? this.lutTextures[cfg.lutIdx] : this.dummyLut3D);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    gl.depthMask(true);
    gl.bindVertexArray(null);
    this._recordTelemetry(rawDtMs);
  }

  _recordTelemetry(ms) {
    if (ms <= 0 || ms > 500) return;
    this.historyMs[this.histCursor] = ms;
    this.histCursor = (this.histCursor + 1) % this.historyMs.length;
    if (this.histFilled < this.historyMs.length) this.histFilled++;

    let sum = 0, worst = 0;
    for (let i = 0; i < this.histFilled; i++) {
      const v = this.historyMs[i];
      sum += v;
      if (v > worst) worst = v;
    }
    this.avgMs = sum / Math.max(1, this.histFilled);
    this.fps = Math.round(1000 / Math.max(0.1, this.avgMs));
    this.low1Fps = Math.round(1000 / Math.max(0.1, worst));
  }
}
