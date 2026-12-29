// Artery Studio — Unified 5-Pipeline Look-Dev Framework
//   Pipeline 1: Shaders & Blood 3D .cube LUTs (10 presets + A/B Split Wipe + Live Sliders)
//   Pipeline 2: Lighting & Atmosphere Rigs (5 presets)
//   Pipeline 3: 3D Models & PS2 Bake Inspector (5 assets + 360 Turntable + Wireframe/Normals/Clay)
//   Pipeline 4: Blood WASM Procedural PCM Audio Soundboard (6 synthesized SFX + Oscilloscope)
//   Pipeline 5: Multi-Slice Game Switcher (01 Sector 04 Overpass RTS · 02 Iron Canyon Tank Blitz)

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
  { id: 'ps2_golden',      code: '01', name: 'PS2 Golden Era',          tag: 'MGS3 / SotC · 0.78x + Blood 3D LUT + GS Bloom', mode: 1, lutIdx: 0, resScale: 0.78, nearest: false, bloom: 0.92, grit: 0.65, mix: 1.0, surface: { toonBands: 0.0, vertexSnap: 0.0, rimBoost: 1.15 } },
  { id: 'clean_pbr',       code: '02', name: 'Clean WebGL2 Baseline',   tag: '1.00x Sharp + FXAA + Reference Filmic Grade',   mode: 0, lutIdx: -1, resScale: 1.00, nearest: false, bloom: 0.28, grit: 0.00, mix: 1.0, surface: { toonBands: 0.0, vertexSnap: 0.0, rimBoost: 1.00 } },
  { id: 'killzone_grit',   code: '03', name: 'Killzone Bleach-Bypass',  tag: 'Blood Silver LUT · Crushed Blacks + 35mm Grain',mode: 2, lutIdx: 1, resScale: 0.90, nearest: false, bloom: 0.65, grit: 1.00, mix: 1.0, surface: { toonBands: 0.0, vertexSnap: 0.0, rimBoost: 1.25 } },
  { id: 'cel_tactical',    code: '04', name: 'Tactical Cel-Ink',        tag: 'Borderlands / XIII · 3-Band Toon + Ink Sobel',  mode: 3, lutIdx: -1, resScale: 1.00, nearest: false, bloom: 0.35, grit: 1.05, mix: 1.0, surface: { toonBands: 3.0, vertexSnap: 0.0, rimBoost: 1.35 } },
  { id: 'ps1_dither_240p', code: '05', name: 'Retro 240p Vertex-Dither',tag: '0.40x Nearest + Vertex Snap + Bayer RGB555',    mode: 4, lutIdx: -1, resScale: 0.40, nearest: true,  bloom: 0.25, grit: 1.15, mix: 1.0, surface: { toonBands: 0.0, vertexSnap: 120.0, rimBoost: 0.90 } },
  { id: 'trinitron_crt',   code: '06', name: 'Sony PVM Trinitron CRT',  tag: '0.68x Scanlines + RGB Phosphor Aperture Grille',mode: 5, lutIdx: 0, resScale: 0.68, nearest: false, bloom: 0.85, grit: 1.00, mix: 1.0, surface: { toonBands: 0.0, vertexSnap: 0.0, rimBoost: 1.10 } },
  { id: 'grimdark_hell',   code: '07', name: 'Grimdark Hellfire',       tag: 'Blood Hellfire LUT · Cold Steel vs Molten Ember',mode: 6, lutIdx: 2, resScale: 0.95, nearest: false, bloom: 1.15, grit: 0.85, mix: 1.0, surface: { toonBands: 0.0, vertexSnap: 0.0, rimBoost: 1.45 } },
  { id: 'valkyria_sketch', code: '08', name: 'Valkyria Ink Cross-Hatch',tag: 'Warm Canvas Paper + Diagonal Shadow Hatching',  mode: 7, lutIdx: -1, resScale: 1.00, nearest: false, bloom: 0.22, grit: 1.10, mix: 1.0, surface: { toonBands: 4.0, vertexSnap: 0.0, rimBoost: 0.85 } },
  { id: 'sin_noir',        code: '09', name: 'Blood & Ember Noir',      tag: 'Blood Noir LUT · B&W + Vivid Gunfire & Magma',  mode: 8, lutIdx: 3, resScale: 0.96, nearest: false, bloom: 0.95, grit: 1.00, mix: 1.0, surface: { toonBands: 0.0, vertexSnap: 0.0, rimBoost: 1.35 } },
  { id: 'flir_nvg',        code: '10', name: 'Military NVG / Hot-FLIR', tag: 'Blood NVG LUT · Phosphor + White-Hot Demons',   mode: 9, lutIdx: 4, resScale: 0.82, nearest: false, bloom: 0.78, grit: 1.00, mix: 1.0, surface: { toonBands: 0.0, vertexSnap: 0.0, rimBoost: 1.40 } },
];

export const LIGHTING_RIGS = [
  { id: 'apocalypse_dusk', code: 'L1', name: 'Apocalypse Golden Dusk',  tag: 'Warm low sun + burning barrels + smoky war haze', sunDir: [-0.58, 0.64, 0.50], sunCol: [1.38, 1.04, 0.72], skyTop: [0.08, 0.11, 0.16], skyHor: [0.76, 0.38, 0.20], fogCol: [0.28, 0.21, 0.22], fireInt: 1.08 },
  { id: 'midnight_ops',    code: 'L2', name: 'Midnight Searchlight Ops',tag: 'Cold blue moon + bright tactical barrel & muzzle light', sunDir: [0.35, 0.78, -0.45], sunCol: [0.58, 0.74, 1.12], skyTop: [0.03, 0.05, 0.10], skyHor: [0.12, 0.18, 0.28], fogCol: [0.08, 0.11, 0.17], fireInt: 1.65 },
  { id: 'blood_eclipse',   code: 'L3', name: 'Hell-Breach Blood Eclipse',tag: 'Crimson volcanic sky + scorching demon rim light', sunDir: [-0.44, 0.66, 0.60], sunCol: [1.44, 0.86, 0.66], skyTop: [0.12, 0.04, 0.06], skyHor: [0.86, 0.20, 0.11], fogCol: [0.28, 0.11, 0.12], fireInt: 1.35 },
  { id: 'overcast_ash',    code: 'L4', name: 'Overcast Concrete Fog',   tag: 'Muted Eastern-front steel sky + soft diffused shadows', sunDir: [-0.25, 0.88, 0.35], sunCol: [1.05, 1.08, 1.10], skyTop: [0.22, 0.25, 0.28], skyHor: [0.46, 0.48, 0.50], fogCol: [0.38, 0.40, 0.42], fireInt: 0.90 },
  { id: 'studio_daylight', code: 'L5', name: 'Clean Look-Dev Daylight', tag: 'Neutral 6500K key light for checking raw UVs & silhouettes', sunDir: [-0.48, 0.76, 0.44], sunCol: [1.32, 1.30, 1.26], skyTop: [0.18, 0.28, 0.44], skyHor: [0.56, 0.64, 0.74], fogCol: [0.34, 0.38, 0.44], fireInt: 0.55 },
];

export const MODEL_CATALOG = [
  { id: 'tank',         code: 'M1', name: 'M41 Bulldog Light Tank',       tag: 'Hunyuan3D -> Baku PS2 · 360 Turret + Recoil + Elliptical Hull', tris: '3,800', size: '366 KB', source: 'Hunyuan3D-2.1 + Baku 5.3', rigKey: 'tank', dist: 6.4, yOff: 0.95 },
  { id: 'marine',       code: 'M2', name: 'Armored Marine + SCAR-H',      tag: '2-Joint Hip+Knee Stride + Crouched Burst-Fire + Victory Cheer', tris: '5,595', size: '485 KB', source: 'Hunyuan3D-2.1 + Baku Hard-Surface', rigKey: 'marine', dist: 3.9, yOff: 1.02 },
  { id: 'hellbrute',    code: 'M3', name: 'Hellbrute + Molten Great-Axe', tag: 'Obsidian Minotaur Bruiser + Two-Stage Overhead Cleave',        tris: '5,171', size: '487 KB', source: 'Hunyuan3D-2.1 + Baku Profile Slab', rigKey: 'hellbrute', dist: 4.9, yOff: 1.28 },
  { id: 'gore_stalker', code: 'M4', name: 'Gore-Stalker Hellhound',       tag: 'Horned Bone-Skull Predator · Bounding Gallop + Aerial Pounce', tris: '3,200', size: '118 KB', source: 'artery-sculpt-3d + Baku 5.3', rigKey: 'goreStalker', dist: 3.6, yOff: 0.92 },
  { id: 'demon_warlock',code: 'M5', name: 'Abyssal Demon Warlock',        tag: 'Levitating Occult Caster · Billowing Robes + Dual Spellcast',  tris: '3,500', size: '125 KB', source: 'artery-sculpt-3d + Baku 5.3', rigKey: 'demonWarlock', dist: 4.4, yOff: 1.28 },
  { id: 'arch_demon',   code: 'M6', name: 'Winged Arch-Demon Overlord',   tag: 'Colossal 4-Horned Boss · 3D Beating Dorsal Bat-Wings + Slam',  tris: '4,400', size: '160 KB', source: 'artery-sculpt-3d + Baku 5.3', rigKey: 'archDemon', dist: 6.2, yOff: 1.65 },
  { id: 'rifle_only',   code: 'M7', name: 'SCAR-H / M203 Assault Rifle',  tag: 'EOTech Optic + AN/PEQ Red Laser + M203 Tube',                  tris: '1,952', size: '261 KB', source: 'Baku Blender 5.3 Procedural', rigKey: 'rifleOnly', dist: 2.2, yOff: 0.06 },
  { id: 'axe_only',     code: 'M8', name: 'Molten Obsidian Hell-Cleaver', tag: '2.05m Jagged Demon Great-Axe + Magma Edge',                    tris: '972',   size: '243 KB', source: 'Baku Blender 5.3 Profile Extrude', rigKey: 'axeOnly', dist: 3.1, yOff: 0.35 },
];

export const AUDIO_CATALOG = [
  { id: 'sfx_rifle',     sfxIdx: 0, code: 'A1', name: '5.56mm SCAR-H Crack',       tag: '118 ms · Supersonic snap + chamber punch (Blood PCM)' },
  { id: 'sfx_cannon',    sfxIdx: 1, code: 'A2', name: '90mm Tank Cannon Boom',     tag: '500 ms · Sub-bass shockwave + propellant roar' },
  { id: 'sfx_artillery', sfxIdx: 2, code: 'A3', name: 'HE Artillery Whistle+Blast',tag: '658 ms · Incoming shell whistle -> crater detonation' },
  { id: 'sfx_cleave',    sfxIdx: 3, code: 'A4', name: 'Molten Great-Axe Cleave',   tag: '235 ms · Heavy metallic harmonic clang + whoosh' },
  { id: 'sfx_radio',     sfxIdx: 4, code: 'A5', name: 'Tactical Radio Comms',      tag: '108 ms · Two-tone squad confirmation chirp' },
  { id: 'sfx_nitro',     sfxIdx: 5, code: 'A6', name: 'Canyon Turbine Nitro',      tag: '400 ms · Rising turbine spool for Slice 02 vehicle boost' },
];

export const FX_CATALOG = [
  { id: 'fx_ordnance', presetIdx: 0, sfxIdx: 2, code: 'F1', name: 'Fuel-Air Ordnance Blast',   tag: '3600K flash + Mach dust ring + blackbody fireball -> lit soot' },
  { id: 'fx_inferno',  presetIdx: 1, sfxIdx: 1, code: 'F2', name: 'Roaring Oil-Drum Inferno',  tag: 'Worley-eroded flame tongues + curling black smoke + cinders' },
  { id: 'fx_napalm',   presetIdx: 2, sfxIdx: 2, code: 'F3', name: 'Napalm / Thermite Carpet',  tag: '5 lingering liquid-fire pools + wind-sheared war smoke' },
  { id: 'fx_smoke',    presetIdx: 3, sfxIdx: 4, code: 'F4', name: 'Volumetric Diesel Smoke',   tag: '3D normal-lit billowing smoke catching sun & barrel firelight' },
  { id: 'fx_sparks',   presetIdx: 4, sfxIdx: 3, code: 'F5', name: 'Ballistic Ricochet Sparks', tag: '280 velocity-stretched shrapnel streaks with asphalt bounce' },
  { id: 'fx_vortex',   presetIdx: 5, sfxIdx: 5, code: 'F6', name: 'Hellfire Magma Vortex',     tag: 'Divergence-free 3D curl-noise plasma spire & volcanic ash' },
  { id: 'fx_muzzle',   presetIdx: 6, sfxIdx: 1, code: 'F7', name: '90mm Muzzle & Brake Wave',  tag: 'Forward Mach flame cone + lateral brake shock smoke' },
  { id: 'fx_stress6k', presetIdx: 7, sfxIdx: 2, code: 'F8', name: '6,000-Particle Benchmark',  tag: 'Synchronized carpet bombardment stress test (zero-GC WASM)' },
];

export const SLICE_CATALOG = [
  {
    id: 'overpass_rts',
    sliceIdx: 0,
    code: 'S1',
    name: 'Sector 04 Overpass',
    genre: 'C&C Combined-Arms Lane RTS',
    tag: '1 M41 Tank + 3 Marines vs 4 Hellbrutes · Box-Select, Kite & Airstrike',
    controls: '1/2/3 Squad · Drag Box-Select · Right-Click Kite/Focus · Q Airstrike · V Close-Up',
  },
  {
    id: 'canyon_blitz',
    sliceIdx: 1,
    code: 'S2',
    name: 'Iron Canyon Blitz',
    genre: '3rd-Person PS2 Armored Tank Action',
    tag: 'Blood-Extruded Basalt Canyon · WASD Drive + Shift Nitro + 360 Mouse Turret',
    controls: 'WASD Drive Tank · Shift Turbine Nitro · Aim Mouse + Click Fire 90mm · Q Salvo',
  },
];

export const DIALOGUE_CATALOG = [
  { id: 'dlg_overpass', kind: 'scene', sceneId: 'studio_overpass_codec', sliceIdx: 0, voiceId: 0, code: 'D1', name: 'Overpass Tactical Parley', tag: 'Dual-Portrait Codec · [1]/[2] Ordnance Choice -> Live Strike/Napalm' },
  { id: 'dlg_canyon',   kind: 'scene', sceneId: 'studio_canyon_brief',   sliceIdx: 1, voiceId: 3, code: 'D2', name: 'Iron Canyon Intercept',    tag: 'Occult vs Tanker Codec · Branching Artillery / Chase Cam Choice' },
  { id: 'bark_vance',   kind: 'bark',  barkId: 'bark_vance_brass',       voiceId: 0,  code: 'V0', name: 'Gen. Vance · Command Brass', tag: '132 Hz FM Baritone Synth (Blood PCM) + PiP Radio Bark' },
  { id: 'bark_kowalski',kind: 'bark',  barkId: 'bark_kowalski_tac',      voiceId: 1,  code: 'V1', name: 'Sgt. Kowalski · Intercom',   tag: '234 Hz CVC Tanker Formant Synth + PiP Radio Bark' },
  { id: 'bark_malakor', kind: 'bark',  barkId: 'bark_malakor_rift',      voiceId: 2,  code: 'V2', name: 'Lord Malakor · Overlord',    tag: '86 Hz Sub-Bass Molten Growl Synth + PiP Radio Bark' },
  { id: 'bark_vexia',   kind: 'bark',  barkId: 'bark_vexia_coven',       voiceId: 3,  code: 'V3', name: 'Warlock Vexia · Coven',      tag: '368 Hz Occult Fifth Harmonic Synth + PiP Radio Bark' },
];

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
uniform float uTime;
uniform float uMix;
uniform float uBloomAmt;
uniform float uGritAmt;
uniform float uSplitX;
uniform float uNearest;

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
  float n = 0.3, f = 180.0;
  float lin = (2.0 * n * f) / max(0.001, f + n - z * (f - n));
  return clamp(lin / 90.0, 0.0, 1.0);
}

vec3 applyBloodLut(vec3 c) {
  if (uUseLut < 0.5) return c;
  // Scale 0..1 to texel centers of 16x16x16 3D texture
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
  float depthEdge = smoothstep(0.012, 0.038, length(vec2(gxD, gyD)));

  float lN = luma(texture(uSceneColor, uv + vec2(0.0, -t.y)).rgb);
  float lS = luma(texture(uSceneColor, uv + vec2(0.0,  t.y)).rgb);
  float lW = luma(texture(uSceneColor, uv + vec2(-t.x, 0.0)).rgb);
  float lE = luma(texture(uSceneColor, uv + vec2( t.x, 0.0)).rgb);
  float lumaEdge = smoothstep(0.16, 0.36, length(vec2(lE - lW, lS - lN)));

  float skyMask = 1.0 - smoothstep(0.88, 0.99, dN);
  return clamp(max(depthEdge, lumaEdge * 0.58) * skyMask, 0.0, 1.0);
}

void main() {
  vec2 uv = vUv;
  vec3 rawBase = sampleSceneFXAA(uv);
  vec3 bloom = texture(uBloomTex, uv).rgb;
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
    col = applyBloodLut(mix(rawBase, ghost, 0.22));
    col += bloom * vec3(1.12, 0.96, 0.74) * (0.95 * uBloomAmt);
    float d = (bayer4(gl_FragCoord.xy) - 0.5) * (0.032 * uGritAmt);
    col = floor((col + d) * 48.0 + 0.5) / 48.0;
    col *= mix(0.82, 1.03, vig);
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
    this.inspectedModelId = null; // null = live game slice, else model turntable!
    this.meshDebugMode = 0;       // 0=TexturedLit, 1=WireframeOverlay, 2=WorldNormals, 3=ClaySculpt

    this.splitEnabled = false;
    this.splitX = 0.50;

    this.votes = this._loadJson('artery_votes_v1', {});
    this.overrides = this._loadJson('artery_shader_overrides_v1', {});
    this.vfxTunables = this._loadJson('artery_vfx_tune_v1', { fire: 1.0, smoke: 1.0, wind: 1.0, ash: 1.0 });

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
    this.frameStats = { draws: 0, tris: 0, particles: 0, internalW: 0, internalH: 0, resScale: 1, checksum: 0 };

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
      'uOutRes','uSceneRes','uTime','uMix','uBloomAmt','uGritAmt','uSplitX','uNearest',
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

    // Fallback 1x1x1 3D LUT texture until Blood WASM LUTs upload
    this.dummyLut3D = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_3D, this.dummyLut3D);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, 1, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255,255,255,255]));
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
    const base = this.shaders[this.shaderIdx] || this.shaders[0];
    const ov = this.overrides[base.id] || {};
    return {
      ...base,
      resScale: ov.resScale ?? base.resScale,
      bloom: ov.bloom ?? base.bloom,
      grit: ov.grit ?? base.grit,
      mix: ov.mix ?? base.mix,
    };
  }

  getActiveLighting() {
    return this.lightings[this.lightingIdx] || this.lightings[0];
  }

  setShaderIndex(i) { this.shaderIdx = ((i % this.shaders.length) + this.shaders.length) % this.shaders.length; }
  setShaderById(id) { const i = this.shaders.findIndex((s) => s.id === id); if (i >= 0) this.shaderIdx = i; }
  setLightingById(id) { const i = this.lightings.findIndex((l) => l.id === id); if (i >= 0) this.lightingIdx = i; }

  setVote(itemId, vote) {
    if (this.votes[itemId] === vote) delete this.votes[itemId];
    else this.votes[itemId] = vote;
    this._saveJson('artery_votes_v1', this.votes);
  }

  setOverride(key, val) {
    const base = this.shaders[this.shaderIdx];
    if (!this.overrides[base.id]) this.overrides[base.id] = {};
    this.overrides[base.id][key] = val;
    this._saveJson('artery_shader_overrides_v1', this.overrides);
  }

  resetActiveOverrides() {
    const base = this.shaders[this.shaderIdx];
    delete this.overrides[base.id];
    this._saveJson('artery_shader_overrides_v1', this.overrides);
  }

  setVfxTunable(key, val) {
    this.vfxTunables[key] = val;
    this._saveJson('artery_vfx_tune_v1', this.vfxTunables);
  }

  resetVfxTunables() {
    this.vfxTunables = { fire: 1.0, smoke: 1.0, wind: 1.0, ash: 1.0 };
    this._saveJson('artery_vfx_tune_v1', this.vfxTunables);
  }

  exportEngineStack() {
    const bucket = (list) => ({
      liked: list.filter((x) => this.votes[x.id] === 'like').map((x) => x.id),
      skipped: list.filter((x) => this.votes[x.id] === 'dislike').map((x) => x.id),
    });
    return {
      engine: 'Artery v0.2.0 (Bloodlang + WebGL2 + 8K Zero-GC VFX)',
      activeShader: this.getActiveShader(),
      activeLighting: this.getActiveLighting().id,
      vfxTunables: this.vfxTunables,
      ratings: {
        shaders: bucket(this.shaders),
        lighting: bucket(this.lightings),
        fx: bucket(this.fxList),
        models: bucket(this.models),
        audio: bucket(this.audios),
        slices: bucket(this.slices),
      },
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

    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.depthMask(false);
    gl.bindVertexArray(this.quadVao);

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
    gl.uniform1f(this.uComp.uTime, time);
    gl.uniform1f(this.uComp.uMix, cfg.mix);
    gl.uniform1f(this.uComp.uBloomAmt, cfg.bloom);
    gl.uniform1f(this.uComp.uGritAmt, cfg.grit);
    gl.uniform1f(this.uComp.uSplitX, this.splitEnabled ? this.splitX : -1.0);
    gl.uniform1f(this.uComp.uNearest, cfg.nearest ? 1.0 : 0.0);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.sceneColorTex);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.sceneDepthTex);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.bloomTexA);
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
