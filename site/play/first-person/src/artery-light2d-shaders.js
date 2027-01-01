// The shaders behind ArteryLight2D. One uniform per line, the class reads their names from here.

// --- Shadows: one row per lamp, one column per direction, holding how far light gets that way ---

export const SHADE_VERT = `#version 300 es
precision highp float;
layout(location=0) in vec4 aWall;
layout(location=1) in float aRow;
uniform float uRows;
flat out vec4 vWall;
out float vAngle;
const float TAU = 6.28318530718;
void main() {
  int corner = gl_VertexID % 6;
  float side = (corner == 1 || corner == 2 || corner == 4) ? 1. : 0.;
  float up = (corner == 2 || corner == 4 || corner == 5) ? 1. : -1.;
  float from = atan(aWall.y, aWall.x);
  float turn = atan(aWall.w, aWall.z) - from;
  if (turn > 3.14159265) turn -= TAU;
  if (turn < -3.14159265) turn += TAU;
  float pad = (turn < 0. ? -1. : 1.) * TAU / 1024.;
  vAngle = mix(from - pad, from + turn + pad, side);
  // Every wall is drawn twice, so one that crosses the seam lands on both ends of the row
  float wrap = gl_VertexID < 6 ? 0. : (from + turn * .5 > 0. ? -1. : 1.);
  float x = vAngle / TAU + .5 + wrap;
  gl_Position = vec4(x * 2. - 1., (aRow + .5 + up * .5) / uRows * 2. - 1., 0., 1.);
  vWall = aWall;
}`;

export const SHADE_FRAG = `#version 300 es
precision highp float;
flat in vec4 vWall;
in float vAngle;
void main() {
  vec2 dir = vec2(cos(vAngle), sin(vAngle));
  vec2 a = vWall.xy;
  vec2 e = vWall.zw - a;
  float den = dir.x * e.y - dir.y * e.x;
  float far = min(length(a), length(vWall.zw));
  if (abs(den) > 1e-6) far = length(a + e * clamp((a.x * dir.y - a.y * dir.x) / den, 0., 1.));
  gl_FragDepth = min(far, 1.);
}`;

// --- Lamps, added together ---

export const GLOW_VERT = `#version 300 es
precision highp float;
layout(location=0) in vec4 aLamp;
layout(location=1) in vec4 aColor;
layout(location=2) in vec4 aCone;
uniform vec2 uView;
uniform float uTilt;
uniform float uTall;
flat out vec4 vLamp;
flat out vec4 vColor;
flat out vec4 vCone;
out vec2 vAt;
void main() {
  vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.;
  vAt = aLamp.xy + corner * aLamp.z * vec2(1., uTilt);
  // Something tall can be lit by its feet and stick out of the top of the pool
  if (corner.y < 0.) vAt.y -= uTall;
  vLamp = aLamp;
  vColor = aColor;
  vCone = aCone;
  gl_Position = vec4(vAt.x / uView.x * 2. - 1., 1. - vAt.y / uView.y * 2., 0., 1.);
}`;

export const GLOW_FRAG = `#version 300 es
precision highp float;
precision highp sampler2D;
flat in vec4 vLamp;
flat in vec4 vColor;
flat in vec4 vCone;
in vec2 vAt;
uniform sampler2D uScene;
uniform sampler2D uInfo;
uniform sampler2D uRowsTex;
uniform vec2 uView;
uniform vec2 uTexel;
uniform vec2 uSoft;
uniform float uUp;
uniform float uBare;
uniform float uRows;
uniform float uGain;
uniform float uRelief;
uniform float uTilt;
uniform float uTall;
uniform float uStep;
out vec4 o;
const float TAU = 6.28318530718;
float shade(vec2 uv) { return dot(textureLod(uScene, uv, 0.).rgb, vec3(.3, .55, .15)); }
void main() {
  vec2 uv = vAt / uView;
  float down = uTexel.y;
  if (uUp < .5) { uv.y = 1. - uv.y; down = -down; }
  vec3 info = uBare > .5 ? vec3(0., 1., 0.) : textureLod(uInfo, uv, 0.).rgb;
  vec2 d = vAt - vLamp.xy;
  // On a floor seen at an angle, a standing thing is lit where its feet are, not where its head is drawn
  float high = uTall > 0. && info.b < .499 ? floor(info.b * 255. + .5) * uStep : 0.;
  d.y = (d.y + high) / uTilt;
  float far = length(d);
  float q = length(vec2(far, max(0., high - vLamp.w))) / vLamp.z;
  if (q >= 1.) discard;
  float fall = (1. - q * q) * (1. - q * q) / (1. + 3. * q * q);
  if (vCone.z > -1.5) {
    float c = dot(d / max(far, .001), vCone.xy);
    fall *= max(smoothstep(vCone.z, mix(vCone.z, 1., .4), c), smoothstep(10., 0., far) * .6);
  }
  float seen = 1.;
  if (vColor.a >= 0. && far > .5) {
    float row = (vColor.a + .5) / uRows;
    float at = atan(d.y, d.x) / TAU + .5;
    float reach = vCone.w;
    // How wide the flame looks from here, as a part of the full turn
    float wide = min(uSoft.x / far / TAU, .03);
    float near = 0.;
    float hits = 0.;
    for (int i = 0; i < 5; i++) {
      float w = textureLod(uRowsTex, vec2(at + (float(i) - 2.) * .5 * wide, row), 0.).r * reach;
      if (w < far) { near += w; hits += 1.; }
    }
    if (hits > 0.) {
      near = max(near / hits, 1.);
      // A shadow is crisp at the wall and softer the further it falls
      float blur = clamp((far - near) / near, .05, 1.) * wide;
      float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5;
      seen = 0.;
      for (int i = 0; i < 8; i++) {
        float w = textureLod(uRowsTex, vec2(at + (float(i) - 3.5 + jitter) / 4. * blur, row), 0.).r * reach;
        seen += w >= reach * .999 ? 1. : exp(-max(0., far - w - .75) / uSoft.y);
      }
      seen /= 8.;
    }
  }
  if (seen < .004) discard;
  float relief = uRelief * info.g;
  float lean = 1.;
  if (relief > .01) {
    // Bright paint is taken as raised, so an edge facing the lamp catches more of it
    vec2 slope = vec2(shade(uv + vec2(uTexel.x, 0.)) - shade(uv - vec2(uTexel.x, 0.)),
                      shade(uv + vec2(0., down)) - shade(uv - vec2(0., down)));
    vec3 face = normalize(vec3(-slope * 2.2, 1.));
    vec3 to = normalize(vec3(-d, max(vLamp.w, 1.)));
    lean = mix(1., clamp(dot(face, to) / max(to.z, .25), 0., 2.2), relief);
  }
  // We see the near side of whatever stands there, so a lamp behind it leaves that side dim
  if (high > .5) lean *= mix(1., .3, smoothstep(-.1, .8, d.y / max(far, 12.)));
  o = vec4(vColor.rgb * fall * seen * lean * uGain, 1.);
}`;

// --- The finished picture. vP runs from 0,0 at the top left to 1,1 at the bottom right ---

export const SCREEN = `#version 300 es
out vec2 vP;
void main() {
  vec2 c = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.);
  vP = vec2(c.x * .5 + .5, .5 - c.y * .5);
  gl_Position = vec4(c, 0., 1.);
}`;

const LIT = `#version 300 es
precision highp float;
in vec2 vP;
out vec4 o;
uniform sampler2D uScene;
uniform sampler2D uInfo;
uniform sampler2D uGlow;
uniform vec3 uAmbient;
uniform vec2 uSize;
uniform vec2 uTrim;
uniform float uUp;
uniform float uBare;
uniform float uGain;
uniform float uBands;
uniform float uHaze;
uniform float uSharp;
float bayer(vec2 at) {
  ivec2 c = ivec2(at) & 3;
  int v = ((c.x ^ c.y) & 1) * 8 + (c.y & 1) * 4 + (((c.x ^ c.y) >> 1) & 1) * 2 + ((c.y >> 1) & 1);
  return (float(v) + .5) / 16.;
}
// Whole pixels stay square and even at any screen size, with one blended edge between them
vec2 crisp(vec2 uv) {
  if (uSharp < 1.) return uv;
  vec2 t = uv * uSize;
  vec2 off = fract(t) - .5;
  float flat_ = .5 - .5 / uSharp;
  return (floor(t) + (off - clamp(off, -flat_, flat_)) * uSharp + .5) / uSize;
}
vec4 lit(vec2 p) {
  p = clamp(p, 0., 1.);
  vec2 g = crisp(vec2(p.x * uTrim.x, 1. - p.y * uTrim.y));
  vec2 s = uUp > .5 ? crisp(p) : g;
  vec4 c = texture(uScene, s);
  float own = uBare > .5 ? 0. : texture(uInfo, s).r;
  vec3 glow = texture(uGlow, g).rgb * uGain;
  vec3 light = uAmbient + glow;
  if (uBands > 0.) {
    float most = max(light.r, max(light.g, light.b));
    light *= floor(most * uBands + bayer(floor(s * uSize))) / uBands / max(most, .001);
  }
  return vec4(c.rgb * mix(light, max(light, vec3(1.)), own) + glow * uHaze * (1. - own), own);
}
`;

export const BRIGHT = `${LIT}
uniform float uFrom;
uniform float uAura;
void main() {
  vec4 c = lit(vP);
  o = vec4(max(c.rgb - uFrom, 0.) + c.rgb * c.a * uAura, 1.);
}`;

export const BLUR = `#version 300 es
precision highp float;
in vec2 vP;
out vec4 o;
uniform sampler2D uTex;
uniform vec2 uStep;
void main() {
  vec2 uv = vec2(vP.x, 1. - vP.y);
  o = texture(uTex, uv) * .227;
  o += (texture(uTex, uv + uStep * 1.385) + texture(uTex, uv - uStep * 1.385)) * .316;
  o += (texture(uTex, uv + uStep * 3.231) + texture(uTex, uv - uStep * 3.231)) * .0705;
}`;

export const COMPOSE = `${LIT}
uniform sampler2D uHalo;
uniform sampler2D uOver;
uniform vec2 uView;
uniform float uBloom;
uniform vec3 uFinish;
uniform vec3 uTint;
uniform vec4 uFlash;
uniform float uTime;
uniform vec4 uShock;
uniform float uShockSize;
uniform vec4 uWater;
uniform float uWaterX;
uniform vec3 uWaterTint;
uniform float uPools;
uniform vec4 uWipe;
uniform vec3 uWipeColor;
void main() {
  vec2 view = uView * uTrim;
  vec2 at = vP * view;
  if (uShock.w > 0.) {
    vec2 d = at - uShock.xy;
    float far = length(d);
    float ring = (far - uShock.z * uShockSize) / 14.;
    at -= d / max(far, .001) * exp(-ring * ring) * uShock.w * (1. - uShock.z);
  }
  vec3 c;
  float deep = at.y - uWater.x;
  bool wet = deep > 0. && deep < uWater.y;
  // In pools, only what was drawn with wet: 1 is water, so rock beside it stays rock
  if (wet && uPools > .5) wet = texture(uInfo, crisp(vec2(at.x / view.x * uTrim.x, 1. - at.y / view.y * uTrim.y))).b > .5;
  if (wet) {
    float part = deep / uWater.y;
    float wave = sin(at.y * .55 + uTime * 2.6 + (at.x + uWaterX) * .06) + sin(at.y * .23 - uTime * 1.7) * .6;
    vec3 under = lit((at + vec2(wave * uWater.z * .4, 0.)) / view).rgb;
    vec4 back = lit(vec2(at.x + wave * uWater.z * (.4 + part), uWater.x - deep * 1.15) / view);
    vec3 light = uAmbient + texture(uGlow, vec2(vP.x * uTrim.x, 1. - vP.y * uTrim.y)).rgb * uGain;
    // Light that lands on the surface carries on down for a while
    vec3 top = uAmbient + texture(uGlow, vec2(vP.x * uTrim.x, clamp(1. - (uWater.x - 4.) / view.y * uTrim.y, 1. - uTrim.y, 1.))).rgb * uGain;
    light = max(light, top * exp(-deep * .04));
    c = mix(under * .5 + uWaterTint * min(light, vec3(1.4)) * .6, back.rgb, uWater.w * (1. - part * .6));
    // A bright lip where the surface starts, and a few glints
    c += light * (1. - smoothstep(0., 1.6, deep)) * .5;
    c += light * smoothstep(1.45, 1.6, wave) * .05;
    vec2 cell = floor(vec2(at.x + uWaterX, deep));
    c += top * step(.9, sin(cell.x * .23 + sin(uTime * 1.1 + cell.y * 1.7) * 2.4)) * step(1., mod(cell.y, 3.)) * exp(-deep * .12) * .34;
  } else c = lit(at / view).rgb;
  c = mix(c, .8 + .2 * (1. - exp(-(c - .8) / .2)), step(.8, c));
  c += texture(uHalo, vec2(at.x / view.x, 1. - at.y / view.y)).rgb * uBloom * (1. - c * .6);
  c = mix(vec3(dot(c, vec3(.3, .55, .15))), c, uFinish.y);
  c = max((c - .5) * uFinish.z + .5, 0.) * uTint;
  vec2 mid = vP - .5;
  c *= 1. - uFinish.x * smoothstep(.12, .6, dot(mid, mid) * 1.3);
  vec4 over = texture(uOver, uUp > .5 ? crisp(vP) : vP);
  c = c * (1. - over.a) + over.rgb;
  c = mix(c, uFlash.rgb, uFlash.a);
  float wide = view.x / view.y;
  if (uWipe.x > 2.5) {
    vec2 cell = floor(vec2(vP.x * wide, vP.y) * 40.);
    float order = fract(bayer(cell) + fract(sin(dot(floor(cell / 4.), vec2(12.99, 78.23))) * 43758.5) * .0625);
    if (order < uWipe.y * 1.07) c = uWipeColor;
  } else if (uWipe.x > 1.5) {
    vec2 from = abs(uWipe.zw - .5) + .5;
    float open = (1. - uWipe.y) * length(from * vec2(wide, 1.));
    if (length((vP - uWipe.zw) * vec2(wide, 1.)) >= open) c = uWipeColor;
  } else if (uWipe.x > .5) c = mix(c, uWipeColor, uWipe.y);
  if (uBands <= 0.) c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - .5) / 255.;
  o = vec4(c, 1.);
}`;
