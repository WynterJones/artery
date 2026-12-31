// Artery Engine — WebGL2 Multi-Pass 3D Renderer (`renderer.js`)
// Supports:
//   - Monumental 360° Worlds (`environments.js`) for Slice 01 (Overpass Gorge) & Slice 02 (Iron Canyon Blitz)
//   - Dedicated 360° 3D Look-Dev Hangar Stage + Exact Bounding-Cylinder Safe-Viewport Asymmetric Frustum Auto-Framing
//   - Connected-Mesh Topological Bone Weights + 16-Bone Dual-Quaternion GPU Vertex Skinning (`artery-anim.js`)
//   - Zero-GC Steady-State Render Loop + 2048x2048 Directional PCF Shadows + 8K Soft-Particle VFX Uber-Pass

import { loadRiggedGlb, placeWeaponGroups, computeRigBounds } from './glb-rig.js?v=5d37b85ff4';
import { ArteryPipelineManager } from './pipelines.js?v=5d37b85ff4';
import {
  ARTERY_SKIN_GLSL,
  MARINE_RIFLE_REST,
  HELLBRUTE_AXE_REST,
  evalArteryCharacterDQs,
  buildTexturedSlotDrumGroups,
} from './artery-anim.js?v=5d37b85ff4';
import {
  SLICE_FIRE_LIGHTS,
  SLICE_FIRE_COLS,
  buildOverpassEnv,
  buildCanyonEnv,
  buildLookdevStage,
} from './environments.js?v=5d37b85ff4';
import { ArteryFrameHealth } from './artery-perf.js?v=5d37b85ff4';
import { ArteryFrustumCuller, ArteryInstancedCrowdRenderer } from './artery-cull.js?v=5d37b85ff4';

function m4Id(o) { o.fill(0); o[0]=o[5]=o[10]=o[15]=1; return o; }
function m4Persp(o, fov, aspect, near, far) {
  const f = 1 / Math.tan(fov * 0.5);
  o.fill(0);
  o[0]=f/aspect; o[5]=f; o[10]=(far+near)/(near-far); o[11]=-1; o[14]=2*far*near/(near-far);
  return o;
}
function m4Ortho(o, l, r, b, t, n, f) {
  o.fill(0);
  o[0]=2/(r-l); o[5]=2/(t-b); o[10]=-2/(f-n);
  o[12]=-(r+l)/(r-l); o[13]=-(t+b)/(t-b); o[14]=-(f+n)/(f-n); o[15]=1;
  return o;
}
function m4Look(o, eye, ctr, upX, upY, upZ) {
  let zx=eye[0]-ctr[0], zy=eye[1]-ctr[1], zz=eye[2]-ctr[2];
  let zl=Math.hypot(zx,zy,zz)||1; zx/=zl; zy/=zl; zz/=zl;
  let xx=upY*zz-upZ*zy, xy=upZ*zx-upX*zz, xz=upX*zy-upY*zx;
  let xl=Math.hypot(xx,xy,xz)||1; xx/=xl; xy/=xl; xz/=xl;
  const yx=zy*xz-zz*xy, yy=zz*xx-zx*xz, yz=zx*xy-zy*xx;
  o[0]=xx; o[1]=yx; o[2]=zx; o[3]=0;
  o[4]=xy; o[5]=yy; o[6]=zy; o[7]=0;
  o[8]=xz; o[9]=yz; o[10]=zz; o[11]=0;
  o[12]=-(xx*eye[0]+xy*eye[1]+xz*eye[2]);
  o[13]=-(yx*eye[0]+yy*eye[1]+yz*eye[2]);
  o[14]=-(zx*eye[0]+zy*eye[1]+zz*eye[2]);
  o[15]=1;
  return o;
}
function m4Mul(o, a, b) {
  for (let c=0; c<4; c++) {
    const b0=b[c*4], b1=b[c*4+1], b2=b[c*4+2], b3=b[c*4+3];
    o[c*4]   = a[0]*b0 + a[4]*b1 + a[8]*b2  + a[12]*b3;
    o[c*4+1] = a[1]*b0 + a[5]*b1 + a[9]*b2  + a[13]*b3;
    o[c*4+2] = a[2]*b0 + a[6]*b1 + a[10]*b2 + a[14]*b3;
    o[c*4+3] = a[3]*b0 + a[7]*b1 + a[11]*b2 + a[15]*b3;
  }
  return o;
}
function m4Trans(o, x, y, z) { m4Id(o); o[12]=x; o[13]=y; o[14]=z; return o; }
function m4RotY(o, a) { m4Id(o); const c=Math.cos(a), s=Math.sin(a); o[0]=c; o[2]=-s; o[8]=s; o[10]=c; return o; }
function m4RotZ(o, a) { m4Id(o); const c=Math.cos(a), s=Math.sin(a); o[0]=c; o[1]=s; o[4]=-s; o[5]=c; return o; }
function m4Scale(o, x, y, z) { m4Id(o); o[0]=x; o[5]=y; o[10]=z; return o; }
function m4Inv(out, m) {
  const a00=m[0],a01=m[1],a02=m[2],a03=m[3],a10=m[4],a11=m[5],a12=m[6],a13=m[7];
  const a20=m[8],a21=m[9],a22=m[10],a23=m[11],a30=m[12],a31=m[13],a32=m[14],a33=m[15];
  const b00=a00*a11-a01*a10,b01=a00*a12-a02*a10,b02=a00*a13-a03*a10,b03=a01*a12-a02*a11,b04=a01*a13-a03*a11,b05=a02*a13-a03*a12;
  const b06=a20*a31-a21*a30,b07=a20*a32-a22*a30,b08=a20*a33-a23*a30,b09=a21*a32-a22*a31,b10=a21*a33-a23*a31,b11=a22*a33-a23*a32;
  let d = b00*b11-b01*b10+b02*b09+b03*b08-b04*b07+b05*b06;
  if (!d) return null; d = 1/d;
  out[0]=(a11*b11-a12*b10+a13*b09)*d; out[1]=(a02*b10-a01*b11-a03*b09)*d; out[2]=(a31*b05-a32*b04+a33*b03)*d; out[3]=(a22*b04-a21*b05-a23*b03)*d;
  out[4]=(a12*b08-a10*b11-a13*b07)*d; out[5]=(a00*b11-a02*b08+a03*b07)*d; out[6]=(a32*b02-a30*b05-a33*b01)*d; out[7]=(a20*b05-a22*b02+a23*b01)*d;
  out[8]=(a10*b10-a11*b08+a13*b06)*d; out[9]=(a01*b08-a00*b10-a03*b06)*d; out[10]=(a30*b04-a31*b02+a33*b00)*d; out[11]=(a21*b02-a20*b04-a23*b00)*d;
  out[12]=(a11*b07-a10*b09-a12*b06)*d; out[13]=(a00*b09-a01*b07+a02*b06)*d; out[14]=(a31*b01-a30*b03-a32*b00)*d; out[15]=(a20*b03-a21*b01+a22*b00)*d;
  return out;
}

function projectInto(out, vp, x, y, z, w, h) {
  const cx=vp[0]*x+vp[4]*y+vp[8]*z+vp[12], cy=vp[1]*x+vp[5]*y+vp[9]*z+vp[13], cw=vp[3]*x+vp[7]*y+vp[11]*z+vp[15];
  if (cw <= 0.1) return null;
  out.x = (cx/cw*0.5+0.5)*w;
  out.y = (1-(cy/cw*0.5+0.5))*h;
  return out;
}

function makeUnitBoxGroup(mat, baseCol) {
  const faces = [
    { n: [ 0, 1, 0], v: [[-0.5,0.5,-0.5],[-0.5,0.5,0.5],[0.5,0.5,0.5],[0.5,0.5,-0.5]] },
    { n: [ 0,-1, 0], v: [[-0.5,-0.5,0.5],[-0.5,-0.5,-0.5],[0.5,-0.5,-0.5],[0.5,-0.5,0.5]] },
    { n: [ 0, 0, 1], v: [[-0.5,-0.5,0.5],[0.5,-0.5,0.5],[0.5,0.5,0.5],[-0.5,0.5,0.5]] },
    { n: [ 0, 0,-1], v: [[0.5,-0.5,-0.5],[-0.5,-0.5,-0.5],[-0.5,0.5,-0.5],[0.5,0.5,-0.5]] },
    { n: [ 1, 0, 0], v: [[0.5,-0.5,0.5],[0.5,-0.5,-0.5],[0.5,0.5,-0.5],[0.5,0.5,0.5]] },
    { n: [-1, 0, 0], v: [[-0.5,-0.5,-0.5],[-0.5,-0.5,0.5],[-0.5,0.5,0.5],[-0.5,0.5,-0.5]] },
  ];
  const positions = new Float32Array(36 * 3);
  const normals = new Float32Array(36 * 3);
  const uvs = new Float32Array(36 * 2);
  const triIdx = [0, 1, 2, 0, 2, 3];
  const quadUv = [[0, 0], [1, 0], [1, 1], [0, 1]];
  let p = 0, u = 0;
  for (const f of faces) {
    for (const ti of triIdx) {
      positions[p] = f.v[ti][0]; positions[p+1] = f.v[ti][1]; positions[p+2] = f.v[ti][2];
      normals[p] = f.n[0]; normals[p+1] = f.n[1]; normals[p+2] = f.n[2];
      uvs[u] = quadUv[ti][0]; uvs[u+1] = quadUv[ti][1];
      p += 3; u += 2;
    }
  }
  return { bone: 'root', mat, baseCol, positions, normals, uvs, vertexCount: 36, castShadow: true };
}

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

const SHAD_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNorm;
uniform mat4 uLightVP;
uniform mat4 uModel;
${ARTERY_SKIN_GLSL}
void main() {
  vec3 sp, sn;
  skinVertex(aPos, aNorm, sp, sn);
  gl_Position = uLightVP * uModel * vec4(sp, 1.0);
}
`;
const SHAD_FS = `#version 300 es
precision highp float;
void main() {}
`;

// Shared seamless ray-space Look-Dev Studio Backdrop (used identically by SKY_FS & MAIN_FS floor horizon dissolve!)
const STUDIO_BACKDROP_GLSL = `
float studioIgn(vec2 px) {
  return fract(52.9829189 * fract(dot(px, vec2(0.06711056, 0.00583715))));
}

vec3 evalStudioBackdrop(vec3 dir, vec3 sunDir, float stageLight) {
  float el = clamp(dir.y, -1.0, 1.0);
  vec3 zenith  = vec3(0.024, 0.032, 0.048);
  vec3 horizon = vec3(0.064, 0.082, 0.114);
  vec3 nadir   = vec3(0.032, 0.042, 0.062);
  vec3 col = (el >= 0.0)
    ? mix(horizon, zenith, pow(el, 0.72))
    : mix(horizon, nadir, pow(-el, 0.85));
  vec3 keyDir = normalize(vec3(sunDir.x, 0.30, sunDir.z));
  vec3 rimDir = normalize(vec3(-sunDir.x, 0.18, -sunDir.z));
  col += vec3(0.036, 0.048, 0.068) * pow(max(dot(dir, keyDir), 0.0), 3.4) * clamp(stageLight, 0.35, 1.8);
  col += vec3(0.018, 0.024, 0.034) * pow(max(dot(dir, rimDir), 0.0), 4.5);
  return col;
}
`;

const MAIN_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNorm;
layout(location=2) in vec2 aUv;
layout(location=3) in vec3 aBary;
layout(location=4) in vec3 aSmoothNorm;

uniform mat4 uVP;
uniform mat4 uLightVP;
uniform mat4 uModel;
uniform float uVertexSnap;
${ARTERY_SKIN_GLSL}

out vec3 vLocalPos;
out vec3 vWorldPos;
out vec3 vNorm;
out vec3 vSmoothNorm;
out vec2 vUv;
out vec4 vShadowCoord;
out vec3 vBary;
flat out int vIsRigged;

void main() {
  vec3 sp, sn;
  skinVertex(aPos, aNorm, sp, sn);
  vec3 spDummy, ssn;
  skinVertex(aPos, aSmoothNorm, spDummy, ssn);
  vLocalPos = sp;
  vec4 wp = uModel * vec4(sp, 1.0);
  vWorldPos = wp.xyz;
  mat3 m3 = mat3(uModel);
  vNorm = normalize(m3 * sn);
  vSmoothNorm = normalize(m3 * ssn);
  vIsRigged = uRigType;
  vUv = aUv;
  vBary = aBary;
  vShadowCoord = uLightVP * wp;
  vec4 clip = uVP * wp;
  if (uVertexSnap > 1.0 && clip.w > 0.001) {
    vec2 grid = vec2(uVertexSnap * 1.6, uVertexSnap);
    clip.xy = floor((clip.xy / clip.w) * grid + 0.5) / grid * clip.w;
  }
  gl_Position = clip;
}
`;

const MAIN_FS = `#version 300 es
precision highp float;
in vec3 vLocalPos;
in vec3 vWorldPos;
in vec3 vNorm;
in vec3 vSmoothNorm;
in vec2 vUv;
in vec4 vShadowCoord;
in vec3 vBary;
flat in int vIsRigged;

uniform sampler2D uAlbedo;
uniform sampler2D uNormalMap;
uniform sampler2D uShadowMap;
uniform sampler2D uOrmMap;
uniform float uUseTex;
uniform float uNormalStrength;
uniform vec3 uBaseCol;
uniform float uMetallic;
uniform float uRoughness;
uniform float uEmissive;
uniform float uDemonGlow;
uniform vec3 uCamPos;
uniform vec3 uCamTarget;
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform vec3 uFogCol;
uniform vec3 uSkyHor;
uniform float uFogDensity;
uniform float uFarFogEnable;
uniform float uCutaway;
uniform float uFireInt;
uniform float uTime;
uniform float uFlash;
uniform vec3 uBrazierPos[8];
uniform vec3 uBrazierCol[8];
uniform float uBrazierFlicker;
uniform vec4 uDynLightPos;
uniform vec3 uDynLightCol;
uniform float uToonBands;
uniform float uRimBoost;
uniform int uMeshDebug;   // 0=TexturedLit, 1=WireframeOverlay, 2=WorldNormals, 3=ClaySculpt
uniform int uStudioStage; // 0=Model/World, 1=Infinite Metric Grid Floor, 2=Machined Rotating Plinth, 3=Void Shadow Catcher
uniform float uStageLight;

out vec4 fragColor;
${STUDIO_BACKDROP_GLSL}

float bayerCut4(vec2 px) {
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

vec3 perturbNormal(vec3 N, vec3 p, vec2 uv, vec3 mapN) {
  vec3 dp1 = dFdx(p); vec3 dp2 = dFdy(p);
  vec2 duv1 = dFdx(uv); vec2 duv2 = dFdy(uv);
  vec3 dp2perp = cross(dp2, N); vec3 dp1perp = cross(N, dp1);
  vec3 T = dp2perp * duv1.x + dp1perp * duv2.x;
  vec3 B = dp2perp * duv1.y + dp1perp * duv2.y;
  float maxLen2 = max(dot(T, T), dot(B, B));
  if (maxLen2 < 1e-8) return N;
  float invmax = inversesqrt(maxLen2);
  mat3 TBN = mat3(T * invmax, B * invmax, N);
  return normalize(TBN * normalize(vec3(mapN.xy * uNormalStrength, max(mapN.z, 0.15))));
}

float calcShadow(vec4 sc, float ndl) {
  vec3 proj = sc.xyz / sc.w * 0.5 + 0.5;
  if (proj.x < 0.0 || proj.x > 1.0 || proj.y < 0.0 || proj.y > 1.0 || proj.z > 1.0) return 1.0;
  float bias = max(0.0012 * (1.0 - ndl), 0.00045);
  float sh = 0.0;
  vec2 texel = vec2(1.0 / 2048.0);
  for (int x = -1; x <= 1; x++)
    for (int y = -1; y <= 1; y++)
      sh += (proj.z - bias <= texture(uShadowMap, proj.xy + vec2(x, y) * texel).r) ? 1.0 : 0.0;
  return sh / 9.0;
}

float celRamp(float x, float bands) {
  float scaled = clamp(x, 0.0, 0.999) * bands;
  float idx = floor(scaled);
  float frac = scaled - idx;
  float aa = clamp(fwidth(scaled) * 1.35, 0.045, 0.28);
  return (idx + smoothstep(0.5 - aa, 0.5 + aa, frac)) / bands;
}

void main() {
  // Dedicated UE5 / Marmoset Look-Dev Showcase Stage (zero random pillars, zero polygon bands, seamless horizon dissolve!)
  if (uStudioStage > 0) {
    vec3 L = normalize(uSunDir);
    vec3 V = normalize(uCamPos - vWorldPos);
    vec3 N = normalize(vNorm);
    float dither = (studioIgn(gl_FragCoord.xy) - 0.5) * (1.5 / 255.0);

    if (uStudioStage == 1 || uStudioStage == 3) {
      float r = length(vWorldPos.xz);
      vec3 bgCol = evalStudioBackdrop(normalize(vWorldPos - uCamPos), L, uStageLight);
      float shadow = calcShadow(vShadowCoord, max(L.y, 0.25));

      if (uStudioStage == 3) {
        // Pure Studio Void + Real PCF Ground Shadow & Contact AO under feet
        float contactAO = exp(-r * r * 0.55) * 0.34;
        float shDark = (1.0 - shadow) * 0.54 * (1.0 - smoothstep(1.8, 7.5, r));
        fragColor = vec4(max(bgCol * (1.0 - clamp(contactAO + shDark, 0.0, 0.72)) + dither, 0.0), 1.0);
        return;
      }

      // uStudioStage == 1: Infinite Anti-Aliased Metric Calibration Grid + Overhead Spotlight Pool
      float spot = exp(-r * r * 0.024) * clamp(uStageLight, 0.35, 1.8);
      vec3 floorCol = mix(vec3(0.048, 0.062, 0.088), vec3(0.106, 0.134, 0.178), clamp(spot, 0.0, 1.35));
      float plinthAO = smoothstep(2.60, 2.98, r);
      floorCol *= mix(0.46, 1.0, plinthAO) * mix(0.42, 1.0, shadow);

      vec2 uvMinor = vWorldPos.xz / 0.5;
      vec2 g0 = abs(fract(uvMinor - 0.5) - 0.5) / max(fwidth(uvMinor), vec2(1e-4));
      float lMinor = 1.0 - clamp(min(g0.x, g0.y), 0.0, 1.0);

      vec2 uvMajor = vWorldPos.xz / 2.0;
      vec2 g1 = abs(fract(uvMajor - 0.5) - 0.5) / max(fwidth(uvMajor), vec2(1e-4));
      float lMajor = 1.0 - clamp(min(g1.x, g1.y), 0.0, 1.0);

      float ring4 = 1.0 - clamp(abs(r - 4.0) / max(fwidth(r) * 1.25, 1e-4), 0.0, 1.0);
      float gMask = smoothstep(2.62, 2.76, r) * (1.0 - smoothstep(4.5, 15.0, r));
      floorCol = mix(floorCol, vec3(0.135, 0.176, 0.236), lMinor * 0.34 * gMask);
      floorCol = mix(floorCol, vec3(0.215, 0.285, 0.375), max(lMajor * 0.56, ring4 * 0.42) * gMask);

      float bgFade = smoothstep(5.5, 20.5, r);
      fragColor = vec4(max(mix(floorCol, bgCol, bgFade) + dither, 0.0), 1.0);
      return;
    }

    // uStudioStage == 2: Smooth 64-Segment Machined Brushed-Graphite Rotating Turntable Pedestal
    float lr = length(vLocalPos.xz);
    float ndl = max(dot(N, L), 0.0);
    float shadow = calcShadow(vShadowCoord, max(ndl, 0.25));
    vec3 H = normalize(L + V);
    float lightK = clamp(uStageLight, 0.35, 1.8);

    if (N.y > 0.94 && lr < 2.405) {
      float ang = atan(vLocalPos.z, vLocalPos.x);
      vec3 deck = mix(vec3(0.114, 0.140, 0.182), vec3(0.082, 0.102, 0.136), smoothstep(0.0, 2.40, lr));
      deck *= 0.988 + 0.012 * sin(ang * 48.0);

      float fwR = max(fwidth(lr), 1e-4);
      float rA = 1.0 - clamp(abs(lr - 0.82) / (fwR * 1.25), 0.0, 1.0);
      float rB = 1.0 - clamp(abs(lr - 1.62) / (fwR * 1.25), 0.0, 1.0);
      float rC = 1.0 - clamp(abs(lr - 2.28) / (fwR * 1.30), 0.0, 1.0);

      float degCell = ang * (18.0 / 3.14159265);
      float tickDist = abs(fract(degCell - 0.5) - 0.5) / max(fwidth(degCell), 1e-4);
      float isMaj = step(0.92, cos(ang * 4.0));
      float tickIn = mix(2.17, 2.07, isMaj);
      float tickMask = (1.0 - clamp(tickDist, 0.0, 1.0))
        * smoothstep(tickIn - fwR, tickIn + fwR, lr)
        * (1.0 - smoothstep(2.27 - fwR, 2.27 + fwR, lr));

      deck = mix(deck, vec3(0.19, 0.25, 0.33), max(max(rA, rB) * 0.42, rC * 0.65));
      deck = mix(deck, mix(vec3(0.26, 0.34, 0.44), vec3(0.54, 0.78, 0.24), isMaj), tickMask * 0.78);

      float litTerm = 0.46 + 0.62 * ndl * lightK * mix(0.32, 1.0, shadow);
      float specTerm = pow(max(dot(N, H), 0.0), 26.0) * shadow * 0.38 * lightK;
      vec3 litDeck = deck * litTerm + vec3(0.18, 0.24, 0.32) * specTerm;

      // Subtle 7mm precision anodized accent hairline at outer deck bevel (zero bloom blowout!)
      float accent = 1.0 - clamp((abs(lr - 2.345) - 0.0035) / (fwR * 1.25), 0.0, 1.0);
      litDeck = mix(litDeck, vec3(0.48, 0.72, 0.22) * (0.68 + 0.32 * lightK), accent * 0.76);
      fragColor = vec4(max(litDeck + dither, 0.0), 1.0);
      return;
    }

    // Smooth chamfered dark-titanium outer bezel & skirt
    float specBezel = pow(max(dot(N, H), 0.0), 38.0) * 0.62 * lightK;
    float rimBezel  = pow(1.0 - max(dot(N, V), 0.0), 2.8) * 0.22;
    vec3 bezelCol = vec3(0.082, 0.104, 0.140) * (0.42 + 0.74 * ndl * lightK)
      + vec3(0.32, 0.40, 0.52) * specBezel
      + vec3(0.15, 0.21, 0.29) * rimBezel;
    fragColor = vec4(max(bezelCol + dither, 0.0), 1.0);
    return;
  }

  // Camera sightline dither cutaway for tall environment cliffs between camera & target
  if (uCutaway > 0.5 && vWorldPos.y > 1.48) {
    vec3 seg = uCamTarget - uCamPos;
    float segLen2 = max(dot(seg, seg), 0.001);
    float t = dot(vWorldPos - uCamPos, seg) / segLen2;
    if (t > 0.04 && t < 0.86) {
      vec3 closest = uCamPos + seg * t;
      float rSight = length((vWorldPos - closest) * vec3(0.65, 1.0, 1.0));
      float keep = smoothstep(2.2, 6.4, rSight);
      if (keep < bayerCut4(gl_FragCoord.xy)) discard;
    }
  }

  vec3 N = normalize(vNorm);
  vec3 Ns = normalize(vSmoothNorm);
  if (uMeshDebug == 2) {
    fragColor = vec4(N * 0.5 + 0.5, 1.0);
    return;
  }

  vec3 albedo = (uMeshDebug == 3) ? vec3(0.66, 0.64, 0.60) : uBaseCol;
  vec3 rawTex = vec3(1.0);
  float ormAO = 1.0;
  float effRoughness = uRoughness;
  float effMetallic = uMetallic;
  if (uUseTex > 0.5 && uMeshDebug != 3) {
    rawTex = texture(uAlbedo, vUv).rgb;
    albedo *= pow(rawTex, vec3(1.08));
    vec3 nm = texture(uNormalMap, vUv).xyz * 2.0 - 1.0;
    N = perturbNormal(N, vWorldPos, vUv, nm);
    if (vIsRigged > 0) {
      N = normalize(mix(N, Ns, 0.42));
    }
    vec3 ormS = texture(uOrmMap, vUv).rgb;
    ormAO = mix(1.0, ormS.r, 0.68);
    effRoughness = clamp(mix(uRoughness, ormS.g, 0.55), 0.12, 0.96);
    effMetallic = clamp(mix(uMetallic, ormS.b, 0.50), 0.0, 0.92);
  }

  float wetTrack = 0.0;
  if (uFarFogEnable > 0.5 && uMeshDebug != 3 && vIsRigged == 0 && uEmissive < 0.05 && vNorm.y > 0.85 && abs(vWorldPos.y) < 0.08 && abs(vWorldPos.z) < 8.35 && abs(vWorldPos.x) < 61.5) {
    float az = abs(vWorldPos.z);
    float wear = 0.65 + 0.35 * sin(vWorldPos.x * 1.7 + vWorldPos.z * 2.3);
    float centerMed = (1.0 - smoothstep(0.045, 0.075, abs(az - 0.19))) * clamp(wear, 0.35, 1.0);
    float dashMask = smoothstep(0.46, 0.42, fract((vWorldPos.x + 64.0) / 5.2));
    float laneDash = (1.0 - smoothstep(0.045, 0.075, abs(az - 3.85))) * dashMask * clamp(wear, 0.35, 1.0);
    float shoulderLine = (1.0 - smoothstep(0.055, 0.090, abs(az - 7.78))) * clamp(wear, 0.35, 1.0);
    albedo = mix(albedo, vec3(0.92, 0.70, 0.18), clamp(centerMed * 0.84 + shoulderLine * 0.76, 0.0, 0.88));
    albedo = mix(albedo, vec3(0.84, 0.86, 0.88), laneDash * 0.72);
    float rutA = smoothstep(1.35, 0.15, abs(az - 1.95));
    float rutB = smoothstep(1.35, 0.15, abs(az - 5.75));
    wetTrack = max(rutA, rutB) * 0.68;
    albedo *= mix(1.0, 0.82, wetTrack);
    effRoughness = mix(effRoughness, 0.28, wetTrack);
    effMetallic = max(effMetallic, wetTrack * 0.34);
  }

  vec3 V = normalize(uCamPos - vWorldPos);
  vec3 L = normalize(uSunDir);
  vec3 Ncel = (uToonBands > 1.5 && vIsRigged > 0) ? normalize(mix(N, Ns, 0.55)) : N;
  float ndl = max(dot(Ncel, L), 0.0);
  float shadow = calcShadow(vShadowCoord, ndl);

  float heightAO = smoothstep(-16.0, 0.5, vWorldPos.y);
  float eastBlend = (uFarFogEnable > 0.5) ? smoothstep(-24.0, 24.0, vWorldPos.x) : 0.0;
  vec3 ambTop = mix(vec3(0.30, 0.36, 0.48), vec3(0.42, 0.26, 0.24), eastBlend);
  vec3 ambBot = mix(vec3(0.16, 0.16, 0.19), vec3(0.22, 0.14, 0.13), eastBlend);
  vec3 ambSky = mix(ambBot, ambTop, Ncel.y * 0.5 + 0.5);
  vec3 color = albedo * ambSky * mix(0.64, 1.0, heightAO) * ormAO * 1.08;
  if (uFarFogEnable > 0.5) {
    float underFace = clamp(-Ncel.y * 0.75 + 0.22, 0.0, 1.0) * (1.0 - smoothstep(-14.5, 3.0, vWorldPos.y));
    color += albedo * vec3(0.48, 0.16, 0.05) * underFace * 0.78;
  }

  vec3 H = normalize(L + V);
  float specPow = mix(88.0, 11.0, effRoughness);
  float fn = pow(1.0 - max(dot(V, H), 0.0), 5.0);
  float fresnel = mix(mix(0.04, 0.55, effMetallic), 1.0, fn);
  float rawSpec = pow(max(dot(Ncel, H), 0.0), specPow) * mix(0.20, 1.32, effMetallic) * (0.55 + 0.45 * fresnel);
  float lit = ndl * (0.18 + 0.82 * shadow);
  float spec = rawSpec * (0.18 + 0.82 * shadow);
  if (uToonBands > 1.5) {
    lit = mix(0.14, 0.98, celRamp(lit, uToonBands));
    spec = smoothstep(0.34, 0.48, spec) * (0.10 + 0.52 * effMetallic);
  }
  vec3 specCol = mix(vec3(1.0, 0.94, 0.82), albedo * 1.35, 0.25 + effMetallic * 0.45);
  color += albedo * (1.0 - effMetallic * 0.42) * lit * uSunCol + specCol * spec * uSunCol * 0.68;

  if (uFireInt > 0.01) {
    for (int i = 0; i < 8; i++) {
      vec3 lp = uBrazierPos[i] - vWorldPos;
      float d = length(lp);
      if (d < 17.5) {
        vec3 pl = lp / max(d, 0.001);
        float flick = (i < 4)
          ? (1.06 + 0.03 * sin(uTime * 19.0 + float(i) * 1.7))
          : (1.18 + 0.22 * sin(uTime * 10.5 + float(i) * 2.1 + uBrazierFlicker));
        float att = pow(1.0 - d / 17.5, 1.75) * flick;
        float pndl = max(dot(N, pl), 0.0);
        float pspec = pow(max(dot(N, normalize(pl + V)), 0.0), 24.0) * (0.22 + effMetallic * 0.72 + wetTrack * 0.85);
        vec3 lCol = uBrazierCol[i];
        color += (albedo * pndl * 0.90 + lCol * pspec * 0.52) * lCol * att * uFireInt;
      }
    }
  }

  if (uDynLightPos.w > 0.1) {
    vec3 lp = uDynLightPos.xyz - vWorldPos;
    float d = length(lp);
    if (d < uDynLightPos.w) {
      float att = pow(1.0 - d / uDynLightPos.w, 1.65);
      color += albedo * uDynLightCol * max(dot(N, lp / max(d, 0.001)), 0.15) * att * 2.2;
    }
  }

  // Smooth welded-normal silhouette rim gated by key/sky hemisphere & harmonized with surface albedo
  // (eliminates stark chalk-white polygon shards on decimated cel-shaded character armor & cloth!)
  vec3 Nrim = (vIsRigged > 0) ? Ns : N;
  float hemiGate = (0.28 + 0.72 * smoothstep(-0.15, 0.55, dot(Nrim, L))) * (0.38 + 0.62 * clamp(Nrim.y * 0.5 + 0.5, 0.0, 1.0));
  float rim = pow(1.0 - max(dot(Nrim, V), 0.0), (vIsRigged > 0) ? 4.0 : 2.9) * hemiGate;
  if (uToonBands > 1.5) {
    rim = smoothstep(0.34, 0.50, rim) * 0.46;
  }
  vec3 rimTint = (uDemonGlow > 0.5) ? vec3(1.0, 0.36, 0.12) : vec3(0.78, 0.86, 0.98);
  vec3 envRim = mix(rimTint, vec3(1.0, 0.68, 0.34), max(0.0, dot(-L, V) * 0.5 + 0.5));
  vec3 finalRimCol = (vIsRigged > 0 && uDemonGlow < 0.5)
    ? mix(albedo * 1.75 + vec3(0.06), envRim, 0.36)
    : mix(albedo * 1.45, envRim, 0.68);
  color += finalRimCol * rim * (0.26 + uMetallic * 0.22) * uRimBoost;

  if (uDemonGlow > 0.5 && uMeshDebug != 3) {
    float magma = smoothstep(0.54, 0.82, rawTex.r) * smoothstep(0.18, 0.38, rawTex.r - max(rawTex.g, rawTex.b) * 1.18);
    float arcane = smoothstep(0.45, 0.78, max(rawTex.r, rawTex.b)) * smoothstep(0.12, 0.28, min(rawTex.r, rawTex.b) - rawTex.g * 1.15);
    float pulse = 0.85 + 0.30 * sin(uTime * 5.5 + vWorldPos.y * 3.0);
    color += vec3(1.0, 0.32, 0.06) * magma * pulse * 1.45;
    color += vec3(0.94, 0.18, 0.88) * arcane * pulse * 1.55;
  }

  if (uEmissive > 0.05 && uMeshDebug != 3) {
    float pulse = 1.0 + 0.08 * sin(uTime * 4.8 + vWorldPos.x * 0.7);
    vec3 emitCol = (uUseTex > 0.5) ? (pow(rawTex, vec3(1.14)) * uBaseCol * 1.14) : (uBaseCol * 1.48);
    color = mix(color, emitCol * pulse, clamp(uEmissive * 0.84, 0.0, 1.0));
  }

  color += vec3(1.0, 0.62, 0.22) * clamp(uFlash, 0.0, 1.0) * (0.20 + 0.75 * rim);

  float dist = length(uCamPos - vWorldPos);
  if (uFarFogEnable > 0.5) {
    color = mix(color, uFogCol, clamp(smoothstep(26.0, 105.0, dist) * 0.58 * uFogDensity, 0.0, 0.88));
  }

  color = color / (color + vec3(0.68)) * 1.46;
  color = pow(max(color, 0.0), vec3(0.94));

  // Post-tonemap far-horizon sky fusion so 240m basin & 215m mountains dissolve seamlessly into world sky!
  if (uFarFogEnable > 0.5) {
    float farHaze = smoothstep(92.0, 238.0, dist) * clamp(0.65 + 0.32 * uFogDensity, 0.0, 0.97);
    color = mix(color, uSkyHor, farHaze);
  }

  // Anti-aliased GPU Barycentric Wireframe Overlay (isolated strictly to the inspected model!)
  if (uMeshDebug == 1) {
    vec3 fw = fwidth(vBary);
    vec3 a3 = smoothstep(vec3(0.0), fw * 1.25, vBary);
    float wire = 1.0 - min(min(a3.x, a3.y), a3.z);
    color = mix(color * 0.72, vec3(0.64, 0.92, 0.22), wire * 0.92);
  }

  fragColor = vec4(color, 1.0);
}
`;

const SKY_VS = `#version 300 es
precision highp float;
out vec2 vUv;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.9999, 1.0);
}
`;

// World-Space 3D Ray Atmospheric Sky Dome + Seamless Look-Dev Studio Backdrop
const SKY_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform mat4 uInvVP;
uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform float uTime;
uniform vec3 uSkyTop;
uniform vec3 uSkyHor;
uniform float uStudioMode;
uniform float uStageLight;
out vec4 fragColor;
${STUDIO_BACKDROP_GLSL}

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y);
}
float fbm(vec2 p) { return noise(p)*0.55 + noise(p*2.1+1.7)*0.28 + noise(p*4.3-0.9)*0.17; }

void main() {
  vec2 ndc = vUv * 2.0 - 1.0;
  vec4 farW = uInvVP * vec4(ndc, 1.0, 1.0);
  vec3 worldPt = farW.xyz / max(abs(farW.w), 1e-5);
  vec3 dir = normalize(worldPt - uCamPos);

  if (uStudioMode > 0.5) {
    float dither = (studioIgn(gl_FragCoord.xy) - 0.5) * (1.5 / 255.0);
    fragColor = vec4(max(evalStudioBackdrop(dir, normalize(uSunDir), uStageLight) + dither, 0.0), 1.0);
    return;
  }

  float el = dir.y;
  vec3 mid = mix(uSkyHor, uSkyTop, 0.58);
  vec3 col;
  if (el < 0.0) {
    // Below geometric horizon: match uSkyHor haze so distant basin edges never reveal a void seam
    col = mix(uSkyHor, uSkyTop * 0.45, clamp(-el * 1.35, 0.0, 0.55));
  } else if (el < 0.24) {
    col = mix(uSkyHor, mid, el / 0.24);
  } else {
    col = mix(mid, uSkyTop, clamp((el - 0.24) / 0.62, 0.0, 1.0));
  }

  vec3 L = normalize(uSunDir);
  float sunCos = max(dot(dir, L), 0.0);
  col += uSkyHor * pow(sunCos, 7.0) * 0.46;
  col += mix(uSkyHor, vec3(1.0, 0.95, 0.84), 0.65) * smoothstep(0.9965, 0.9994, sunCos) * 0.85;

  if (el > -0.02) {
    vec2 cloudUv = dir.xz / max(el + 0.22, 0.14);
    float c = fbm(cloudUv * 1.15 + vec2(uTime * 0.012, -uTime * 0.006));
    float cmask = smoothstep(0.40, 0.80, c) * smoothstep(-0.01, 0.16, el) * (1.0 - smoothstep(0.48, 0.88, el));
    vec3 cloudLit = mix(uSkyTop * 0.90, uSkyHor * 1.28, pow(sunCos, 2.0) * 0.75 + 0.28);
    col = mix(col, cloudLit, cmask * 0.68);

    // Sweeping West Military Anti-Aircraft Searchlights in 3D Sky Dome
    for (int s = 0; s < 2; s++) {
      float az = (s == 0) ? (-0.72 + 0.28 * sin(uTime * 0.32)) : (-0.42 + 0.26 * sin(uTime * 0.23 + 1.6));
      vec3 beamAxis = normalize(vec3(sin(az), 0.62, -cos(az)));
      float bCos = max(dot(dir, beamAxis), 0.0);
      float cone = pow(bCos, 54.0) * smoothstep(0.02, 0.24, el);
      col += vec3(0.94, 0.90, 0.76) * cone * (0.14 + 0.20 * cmask);
    }
  }

  fragColor = vec4(col, 1.0);
}
`;

const VFX_ATLAS_FS = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 fragColor;

vec2 hash2p(vec2 p, float per) {
  vec2 m = mod(p, per);
  vec3 p3 = fract(vec3(m.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}

float vnoiseP(vec2 x, float per) {
  vec2 i = floor(x);
  vec2 f = fract(x);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash2p(i + vec2(0.0, 0.0), per).x;
  float b = hash2p(i + vec2(1.0, 0.0), per).x;
  float c = hash2p(i + vec2(0.0, 1.0), per).x;
  float d = hash2p(i + vec2(1.0, 1.0), per).x;
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float fbmP(vec2 uv) {
  float s = 0.0;
  s += vnoiseP(uv * 4.0,  4.0)  * 0.500;
  s += vnoiseP(uv * 8.0,  8.0)  * 0.250;
  s += vnoiseP(uv * 16.0, 16.0) * 0.150;
  s += vnoiseP(uv * 32.0, 32.0) * 0.100;
  return s;
}

float worleyP(vec2 uv, float cells) {
  vec2 p = uv * cells;
  vec2 ip = floor(p);
  vec2 fp = fract(p);
  float md = 4.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(float(x), float(y));
      vec2 o = hash2p(ip + g, cells);
      vec2 r = g + o - fp;
      md = min(md, dot(r, r));
    }
  }
  return 1.0 - clamp(sqrt(md), 0.0, 1.0);
}

float heightAt(vec2 uv) {
  float f = fbmP(uv);
  float w = worleyP(uv, 5.0) * 0.65 + worleyP(uv, 10.0) * 0.35;
  return f * 0.65 + w * 0.35;
}

void main() {
  float f = fbmP(vUv);
  float w = worleyP(vUv, 5.0) * 0.65 + worleyP(vUv, 10.0) * 0.35;
  float e = 1.0 / 256.0;
  float hx = heightAt(vUv + vec2(e, 0.0)) - heightAt(vUv - vec2(e, 0.0));
  float hy = heightAt(vUv + vec2(0.0, e)) - heightAt(vUv - vec2(0.0, e));
  vec2 n = clamp(vec2(-hx, -hy) * 3.8, -1.0, 1.0) * 0.5 + 0.5;
  fragColor = vec4(f, w, n.x, n.y);
}
`;

const UBER_PART_VS = `#version 300 es
precision highp float;
layout(location=0) in vec2 aC;
layout(location=1) in vec4 iPosSize;
layout(location=2) in vec4 iVelKind;
layout(location=3) in vec4 iState;

uniform mat4 uVP;
uniform vec3 uR;
uniform vec3 uU;
uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform vec3 uBrazierPos[8];
uniform vec3 uBrazierCol[8];
uniform float uFireInt;
uniform vec4 uDynLightPos;
uniform vec3 uDynLightCol;

out vec2 vLocalUv;
out float vSize;
out float vKind;
out float vHeat;
out float vAlpha;
out float vRot;
out float vSeed;
out float vLifeT;
out vec3 vPointLight;
out float vFogAmt;
out float vSunBack;

void main() {
  vec3 center = iPosSize.xyz;
  float sz = iPosSize.w;
  vec3 vel = iVelKind.xyz;
  float kind = iVelKind.w;
  float heat = iState.x;
  float rot = iState.z;
  float rawW = iState.w;

  vLocalUv = aC * 2.0;
  vSize = sz;
  vKind = kind;
  vHeat = heat;
  vAlpha = iState.y;
  vRot = rot;
  vSeed = floor(rawW) / 255.0;
  vLifeT = fract(rawW);

  vec3 worldOffset;
  if (kind > 1.5 && kind < 2.5) {
    vec2 sv = vec2(dot(vel, uR), dot(vel, uU));
    float spd = length(vel);
    float svLen = length(sv);
    vec2 dir2 = (svLen > 0.001) ? (sv / svLen) : vec2(0.0, 1.0);
    vec2 perp2 = vec2(-dir2.y, dir2.x);
    float stretch = clamp(1.1 + spd * 0.20, 1.1, 2.1);
    vec2 p2 = dir2 * (aC.x * sz * stretch * 2.0) + perp2 * (aC.y * sz * 0.72);
    worldOffset = uR * p2.x + uU * p2.y;
  } else {
    float c = cos(rot), s = sin(rot);
    vec2 rc = vec2(aC.x * c - aC.y * s, aC.x * s + aC.y * c);
    float yStretch = (kind < 0.5 || (kind > 3.5 && kind < 4.5)) ? (1.0 + clamp(heat, 0.0, 1.3) * 0.42) : ((kind > 4.5) ? 0.62 : 1.0);
    float xStretch = (kind > 4.5) ? 1.28 : ((kind < 0.5 && heat > 0.6) ? 0.78 : 1.0);
    vec3 upAxis = mix(uU, vec3(0.0, 1.0, 0.0), (kind < 0.5 && heat > 0.55) ? 0.62 : 0.0);
    worldOffset = (uR * (rc.x * xStretch) + normalize(upAxis) * (rc.y * yStretch)) * (sz * 1.22);
  }

  vec3 wp = center + worldOffset;
  vec3 toCam = uCamPos - wp;
  float camDist = length(toCam);
  vec3 viewFwd = toCam / max(camDist, 0.001);
  vec3 L = normalize(uSunDir);
  float sb = max(0.0, dot(-L, viewFwd));
  vSunBack = sb * sb;
  vFogAmt = smoothstep(30.0, 110.0, camDist) * 0.55;

  vec3 ptCol = vec3(0.0);
  if (kind < 1.5 || kind > 4.5) {
    if (uFireInt > 0.01) {
      for (int i = 0; i < 8; i++) {
        vec3 lp = uBrazierPos[i] - wp;
        float d = length(lp);
        if (d < 14.5) {
          float t = 1.0 - d / 14.5;
          ptCol += uBrazierCol[i] * (t * t * uFireInt * 0.48);
        }
      }
    }
    if (uDynLightPos.w > 0.1) {
      vec3 lp = uDynLightPos.xyz - wp;
      float d = length(lp);
      if (d < uDynLightPos.w) {
        float t = 1.0 - d / uDynLightPos.w;
        ptCol += uDynLightCol * (t * t * 0.76);
      }
    }
  }
  vPointLight = ptCol;
  gl_Position = uVP * vec4(wp, 1.0);
}
`;

const UBER_PART_FS = `#version 300 es
precision highp float;

in vec2 vLocalUv;
in float vSize;
in float vKind;
in float vHeat;
in float vAlpha;
in float vRot;
in float vSeed;
in float vLifeT;
in vec3 vPointLight;
in float vFogAmt;
in float vSunBack;

uniform sampler2D uVfxNoise;
uniform sampler2D uSceneDepth;
uniform vec2 uSceneRes;
uniform vec2 uNearFar;
uniform float uTime;
uniform vec3 uR;
uniform vec3 uU;
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform vec3 uFogCol;

out vec4 fragColor;

float linearizeDepth(float zNdc) {
  float z = zNdc * 2.0 - 1.0;
  float n = uNearFar.x, f = uNearFar.y;
  return (2.0 * n * f) / max(0.0001, f + n - z * (f - n));
}

vec3 blackbodyFire(float heat) {
  vec3 deepRed   = vec3(0.75, 0.06, 0.01);
  vec3 crimson   = vec3(1.55, 0.24, 0.03);
  vec3 roarAmber = vec3(2.45, 1.05, 0.18);
  vec3 whiteCore = vec3(3.35, 2.85, 1.95);
  if (heat < 0.45) return mix(vec3(0.0), deepRed, clamp(heat / 0.45, 0.0, 1.0));
  if (heat < 0.85) return mix(deepRed, crimson, (heat - 0.45) / 0.40);
  if (heat < 1.25) return mix(crimson, roarAmber, (heat - 0.85) / 0.40);
  return mix(roarAmber, whiteCore, clamp((heat - 1.25) / 0.55, 0.0, 1.0));
}

vec3 plasmaFire(float heat, float seed) {
  vec3 edgeCol = (seed > 0.5) ? vec3(1.45, 0.14, 0.32) : vec3(1.65, 0.32, 0.06);
  vec3 midCol  = vec3(2.20, 0.65, 1.45);
  vec3 hotCore = vec3(2.90, 2.75, 3.35);
  if (heat < 0.75) return mix(vec3(0.0), edgeCol, clamp(heat / 0.75, 0.0, 1.0));
  if (heat < 1.25) return mix(edgeCol, midCol, (heat - 0.75) / 0.50);
  return mix(midCol, hotCore, clamp((heat - 1.25) / 0.50, 0.0, 1.0));
}

void main() {
  float r2 = dot(vLocalUv, vLocalUv);
  if (r2 > 1.0) discard;

  vec2 screenUv = gl_FragCoord.xy / max(uSceneRes, vec2(1.0));
  float sceneLin = linearizeDepth(texture(uSceneDepth, screenUv).r);
  float partLin  = linearizeDepth(gl_FragCoord.z);
  float depthGap = sceneLin - partLin;
  if (depthGap <= 0.0) discard;

  if (vKind > 1.5 && vKind < 3.5) {
    float inv = 1.0 - r2;
    float core = inv * inv;
    float flicker = (vKind > 2.5) ? (0.65 + 0.35 * sin(uTime * 22.0 + vSeed * 41.0)) : 1.0;
    float softSpark = clamp(depthGap * 7.0, 0.0, 1.0);
    vec3 col = blackbodyFire(max(0.75, vHeat)) * (core * vAlpha * flicker * softSpark);
    fragColor = vec4(col, 0.0);
    return;
  }

  float softRange = clamp(vSize * 0.58, 0.20, 1.50);
  float softFade = smoothstep(0.0, softRange, depthGap);

  vec2 seedOff = vec2(vSeed, fract(vSeed * 7.31));
  float isHot = step(0.42, vHeat);
  float scrollSpd = mix(0.18, 0.78, isHot);
  vec2 uvA = vLocalUv * mix(0.42, 0.58, isHot) + seedOff + vec2(0.0, -uTime * scrollSpd);
  vec2 uvB = vLocalUv * mix(0.84, 1.18, isHot) - seedOff * 1.3 + vec2(uTime * 0.14, -uTime * scrollSpd * 1.65);

  vec4 nA = texture(uVfxNoise, uvA);
  vec4 nB = texture(uVfxNoise, uvB);
  float fbm = nA.r * 0.60 + nB.r * 0.40;
  float worley = nA.g * 0.55 + nB.g * 0.45;
  float flameCells = worley * sqrt(max(0.0, worley)) * 0.72 + fbm * 0.28;

  float r = sqrt(r2);
  float radial = 1.0 - smoothstep(0.05, 0.96, r);
  float turbField = mix(fbm * 0.75 + worley * 0.25, flameCells, clamp(vHeat * 0.75, 0.0, 1.0));
  float erodeThresh = 0.22 + vLifeT * 0.44 + r * 0.36;
  float edgeWidth = mix(0.22, 0.11, isHot);
  float shape = smoothstep(erodeThresh - edgeWidth, erodeThresh + edgeWidth, radial * 0.62 + turbField * 0.82) * radial * 1.35;
  shape = clamp(shape, 0.0, 1.0) * softFade;
  if (shape < 0.005) discard;

  vec2 detailN = (nA.ba * 2.0 - 1.0) * 0.95 + (nB.ba * 2.0 - 1.0) * 0.65;
  float cr = cos(vRot), sr = sin(vRot);
  vec2 rotDetail = vec2(detailN.x * cr - detailN.y * sr, detailN.x * sr + detailN.y * cr);
  float domeZ = sqrt(max(0.06, 1.0 - r2)) * 0.85;
  vec3 domeLocal = normalize(vec3(vLocalUv * 0.95 + rotDetail * 1.15, domeZ));
  vec3 worldN = normalize(uR * domeLocal.x + uU * domeLocal.y);

  vec3 baseSoot = (vKind > 4.5) ? vec3(0.46, 0.41, 0.36) : vec3(0.28, 0.28, 0.30);
  float foldAO = mix(0.38, 1.24, smoothstep(0.22, 0.78, fbm));
  float ndl = clamp(dot(worldN, uSunDir) * 0.5 + 0.55, 0.0, 1.0);
  float wrapDiff = mix(0.18, 1.22, ndl * ndl) * foldAO;
  float invZ = 1.0 - clamp(domeLocal.z, 0.0, 1.0);
  float edgeRim = invZ * invZ * foldAO;
  vec3 skyAmb = mix(vec3(0.14, 0.14, 0.17), uFogCol * 1.15 + vec3(0.14), worldN.y * 0.5 + 0.5);
  vec3 litSmoke = baseSoot * (skyAmb * foldAO + uSunCol * wrapDiff * 0.95)
    + uSunCol * edgeRim * (0.12 + 0.26 * vSunBack)
    + vPointLight * foldAO;
  litSmoke = mix(litSmoke, uFogCol, vFogAmt);

  float localHeat = vHeat * (0.38 + 0.92 * flameCells) * (0.58 + 0.55 * radial);
  vec3 rawFire = (vKind > 3.5 && vKind < 4.5)
    ? plasmaFire(localHeat, vSeed)
    : blackbodyFire(localHeat);
  vec3 fireEmit = (rawFire / (vec3(1.0) + rawFire * 0.62)) * 1.38;

  float smokeMask = (vKind > 3.5 && vKind < 4.5) ? 0.22 : mix(0.54, 0.92, smoothstep(1.18, 0.24, localHeat));
  float sootAlpha = clamp(vAlpha * shape * smokeMask, 0.0, 0.92);
  float fireWeight = clamp(vAlpha * shape * mix(0.58, 0.78, smoothstep(0.4, 1.4, localHeat)), 0.0, 0.95);

  vec3 premulRgb = litSmoke * sootAlpha * smoothstep(1.25, 0.25, localHeat) + fireEmit * fireWeight;
  fragColor = vec4(premulRgb, sootAlpha);
}
`;

const BEAM_VS = `#version 300 es
precision highp float;
layout(location=0) in vec2 aC;
layout(location=1) in vec4 iA;
layout(location=2) in vec4 iB;
layout(location=3) in vec4 iCol;
uniform mat4 uVP;
uniform vec3 uCamPos;
out vec2 vUv;
out vec4 vCol;
void main() {
  vec3 dir = iB.xyz - iA.xyz;
  vec3 fwd = dir / max(length(dir), 0.001);
  vec3 mid = mix(iA.xyz, iB.xyz, aC.x + 0.5);
  vec3 side = normalize(cross(fwd, normalize(uCamPos - mid)) + vec3(1e-5, 0.0, 0.0));
  vUv = aC * 2.0; vCol = vec4(iCol.rgb, iB.w);
  gl_Position = uVP * vec4(mid + side * (aC.y * iA.w * 2.0), 1.0);
}
`;
const BEAM_FS = `#version 300 es
precision highp float;
in vec2 vUv;
in vec4 vCol;
uniform float uFlat;
out vec4 fragColor;
void main() {
  if (uFlat > 0.5) { fragColor = vec4(vCol.rgb, smoothstep(1.0, 0.5, abs(vUv.y)) * 0.95); return; }
  float core = pow(max(0.0, 1.0 - abs(vUv.y)), 1.8);
  float a = core * (0.35 + 0.65 * smoothstep(-1.0, 0.4, vUv.x)) * vCol.a;
  fragColor = vec4(mix(vCol.rgb, vec3(1.0, 0.98, 0.88), core * 0.55) * a, a);
}
`;

const DISC_VS = `#version 300 es
precision highp float;
layout(location=0) in vec2 aC;
layout(location=1) in vec4 iPR;
layout(location=2) in vec4 iCol;
layout(location=3) in float iKind;
uniform mat4 uVP;
out vec2 vUv;
out vec4 vCol;
out float vKind;
void main() {
  vUv = aC * 2.0; vCol = iCol; vKind = iKind;
  gl_Position = uVP * vec4(iPR.x + aC.x * iPR.w * 2.0, iPR.y, iPR.z + aC.y * iPR.w * 2.0, 1.0);
}
`;
const DISC_FS = `#version 300 es
precision highp float;
in vec2 vUv;
in vec4 vCol;
in float vKind;
out vec4 fragColor;
void main() {
  float r = length(vUv);
  if (r > 1.0) discard;
  float a = 0.0;
  if (vKind < 0.5) {
    float cracks = smoothstep(0.05, 0.0, abs(sin(atan(vUv.y, vUv.x) * 7.0))) * smoothstep(0.95, 0.2, r);
    a = (smoothstep(1.0, 0.12, r) * 0.72 + cracks * 0.42) * vCol.a;
  } else if (vKind < 1.5) {
    a = (smoothstep(1.0, 0.88, r) * smoothstep(0.70, 0.82, r) + smoothstep(0.75, 0.0, r) * 0.16) * vCol.a;
  } else {
    float seg = smoothstep(-0.1, 0.1, cos(atan(vUv.y, vUv.x) * 4.0));
    a = smoothstep(1.0, 0.86, r) * smoothstep(0.68, 0.80, r) * (0.45 + 0.55 * seg) * vCol.a;
  }
  fragColor = vec4(vCol.rgb, a);
}
`;

export class ArteryRenderer {
  constructor(canvas, overlay) {
    this.canvas = canvas;
    this.overlay = overlay;
    this.octx = overlay.getContext('2d');
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('WebGL2 required');
    this.gl = gl;
    this.health = new ArteryFrameHealth({ gl });

    this.textures = {};
    this.normals = {};
    this.orms = {};
    this.rigs = {};
    this.rigBounds = {};
    this.ready = false;

    this.time = 0;
    this.trauma = 0;
    this.hitStop = 0;
    this.camTarget = [-1.5, 1.0, 0];
    this.camYaw = -0.06;
    this.camPitch = 0.54;
    this.camDist = 22.0;
    this.camPreset = 'rts';

    // Turntable separated model spin vs user camera orbit
    this.turntableModelYaw = 0.45;
    this.ttOrbitYaw = 0.18;
    this.ttOrbitPitch = 0.22;
    this.ttLastResetSeq = 0;
    this.ttLastModelId = null;

    // Safe-viewport centered Dialogue Speaker Camera Director
    this.dialogueMode = false;
    this.dialogueSnap = false;
    this.dialogueGoal = { x: 0, y: 1.1, z: 0, yaw: 0.40, pitch: 0.24, dist: 6.5 };
    this.savedSliceCam = { target: [-1.5, 1.0, 0], yaw: -0.06, pitch: 0.54, dist: 22.0 };
    this.visibleHalfSpanX = 13.0;

    this.dynLight = { x: 0, y: 2, z: 0, r: 0, cr: 1, cg: 0.6, cb: 0.2, life: 0, maxLife: 0.1 };

    // Preallocated zero-GC math & uniform scratch buffers
    this.idMat = new Float32Array(16);
    m4Id(this.idMat);
    this.ttModelMat = new Float32Array(16);
    this.proj = new Float32Array(16);
    this.view = new Float32Array(16);
    this.vp = new Float32Array(16);
    this.invVp = new Float32Array(16);
    this.lightProj = new Float32Array(16);
    this.lightView = new Float32Array(16);
    this.lightVP = new Float32Array(16);
    this.camPos = new Float32Array(3);
    this.effTarget = new Float32Array(3);
    this.lightEyeScratch = new Float32Array(3);
    this.lightCtrScratch = new Float32Array(3);
    this.tmpA = new Float32Array(16);
    this.tmpB = new Float32Array(16);
    this.tmpC = new Float32Array(16);
    this.tmpModel = new Float32Array(16);
    this.boneQrScratch = new Float32Array(64);
    this.boneQdScratch = new Float32Array(64);
    this.hangarSunColScratch = new Float32Array(3);
    this.projPtScratch = { x: 0, y: 0 };

    this.flatBraziers0 = new Float32Array(24);
    this.flatBraziers1 = new Float32Array(24);
    this.flatBrazierCols0 = new Float32Array(24);
    this.flatBrazierCols1 = new Float32Array(24);
    SLICE_FIRE_LIGHTS[0].forEach((b, i) => this.flatBraziers0.set(b, i * 3));
    SLICE_FIRE_LIGHTS[1].forEach((b, i) => this.flatBraziers1.set(b, i * 3));
    SLICE_FIRE_COLS[0].forEach((c, i) => this.flatBrazierCols0.set(c, i * 3));
    SLICE_FIRE_COLS[1].forEach((c, i) => this.flatBrazierCols1.set(c, i * 3));

    this.ttUnitScratch = {
      id: 1, kind: 0, alive: true, x: 0, z: 0, yaw: 0, turretYaw: 0,
      animState: 1, animT: 0, recoil: 0, flash: 0,
    };
    this.safeRect = { L: 0, R: 1280, T: 0, B: 720, dirty: true, lastAt: 0 };

    this.tracers = [];
    this.decals = [];
    this.popups = [];

    this.maxUberPart = 8192;
    this.partFloatsPerInst = 12;
    this.maxBeam = 128;
    this.beamA = new Float32Array(this.maxBeam * 4);
    this.beamB = new Float32Array(this.maxBeam * 4);
    this.beamCol = new Float32Array(this.maxBeam * 4);
    this.maxDisc = 128;
    this.discPR = new Float32Array(this.maxDisc * 4);
    this.discCol = new Float32Array(this.maxDisc * 4);
    this.discKind = new Float32Array(this.maxDisc);

    this._initGL();
    this.resize();
  }

  invalidateSafeViewport() {
    this.safeRect.dirty = true;
  }

  setDialogueMode(isOpen) {
    const next = Boolean(isOpen);
    if (next && !this.dialogueMode) {
      this.savedSliceCam.target[0] = this.camTarget[0];
      this.savedSliceCam.target[1] = this.camTarget[1];
      this.savedSliceCam.target[2] = this.camTarget[2];
      this.savedSliceCam.yaw = this.camYaw;
      this.savedSliceCam.pitch = this.camPitch;
      this.savedSliceCam.dist = this.camDist;
      this.dialogueSnap = true;
    } else if (!next && this.dialogueMode) {
      this.camTarget[0] = this.savedSliceCam.target[0];
      this.camTarget[1] = this.savedSliceCam.target[1];
      this.camTarget[2] = this.savedSliceCam.target[2];
      this.camYaw = this.savedSliceCam.yaw;
      this.camPitch = this.savedSliceCam.pitch;
      this.camDist = this.savedSliceCam.dist;
    }
    this.dialogueMode = next;
    this.safeRect.dirty = true;
  }

  focusDialogueSpeaker(cf) {
    if (!cf) return;
    if (cf.panX !== undefined) this.dialogueGoal.x = cf.panX;
    if (cf.targetY !== undefined) this.dialogueGoal.y = cf.targetY;
    if (cf.targetZ !== undefined) this.dialogueGoal.z = cf.targetZ;
    else this.dialogueGoal.z = 0;
    if (cf.yaw !== undefined) this.dialogueGoal.yaw = cf.yaw;
    if (cf.pitch !== undefined) this.dialogueGoal.pitch = cf.pitch;
    if (cf.dist !== undefined) this.dialogueGoal.dist = cf.dist;
    this.safeRect.dirty = true;
  }

  _initGL() {
    const gl = this.gl;
    this.progShad = link(gl, SHAD_VS, SHAD_FS);
    this.uShad = {
      uLightVP: gl.getUniformLocation(this.progShad, 'uLightVP'),
      uModel:   gl.getUniformLocation(this.progShad, 'uModel'),
      uRigType: gl.getUniformLocation(this.progShad, 'uRigType'),
      uBoneQr:  gl.getUniformLocation(this.progShad, 'uBoneQr[0]'),
      uBoneQd:  gl.getUniformLocation(this.progShad, 'uBoneQd[0]'),
    };

    this.progMain = link(gl, MAIN_VS, MAIN_FS);
    this.u = {};
    for (const k of [
      'uVP','uLightVP','uModel','uAlbedo','uNormalMap','uShadowMap','uOrmMap','uUseTex','uNormalStrength',
      'uBaseCol','uMetallic','uRoughness','uEmissive','uDemonGlow','uCamPos','uCamTarget','uSunDir','uSunCol',
      'uFogCol','uSkyHor','uFogDensity','uFarFogEnable','uCutaway','uFireInt','uTime','uFlash',
      'uBrazierPos','uBrazierCol','uBrazierFlicker','uDynLightPos','uDynLightCol',
      'uToonBands','uRimBoost','uVertexSnap','uMeshDebug','uStudioStage','uStageLight','uRigType',
    ]) {
      this.u[k] = gl.getUniformLocation(this.progMain, k);
    }
    this.u.uBoneQr = gl.getUniformLocation(this.progMain, 'uBoneQr[0]');
    this.u.uBoneQd = gl.getUniformLocation(this.progMain, 'uBoneQd[0]');

    this.progSky = link(gl, SKY_VS, SKY_FS);
    this.uSky = {
      uInvVP:      gl.getUniformLocation(this.progSky, 'uInvVP'),
      uCamPos:     gl.getUniformLocation(this.progSky, 'uCamPos'),
      uSunDir:     gl.getUniformLocation(this.progSky, 'uSunDir'),
      uTime:       gl.getUniformLocation(this.progSky, 'uTime'),
      uSkyTop:     gl.getUniformLocation(this.progSky, 'uSkyTop'),
      uSkyHor:     gl.getUniformLocation(this.progSky, 'uSkyHor'),
      uStudioMode: gl.getUniformLocation(this.progSky, 'uStudioMode'),
      uStageLight: gl.getUniformLocation(this.progSky, 'uStageLight'),
    };
    this.skyVao = gl.createVertexArray();

    this.progPart = link(gl, UBER_PART_VS, UBER_PART_FS);
    this.uPart = {};
    for (const k of [
      'uVP','uR','uU','uVfxNoise','uSceneDepth','uSceneRes','uNearFar','uTime',
      'uCamPos','uSunDir','uSunCol','uFogCol','uBrazierPos','uBrazierCol','uFireInt','uDynLightPos','uDynLightCol',
    ]) {
      this.uPart[k] = gl.getUniformLocation(this.progPart, k);
    }

    this.progBeam = link(gl, BEAM_VS, BEAM_FS);
    this.uBeamVP = gl.getUniformLocation(this.progBeam, 'uVP');
    this.uBeamCam = gl.getUniformLocation(this.progBeam, 'uCamPos');
    this.uBeamFlat = gl.getUniformLocation(this.progBeam, 'uFlat');

    this.progDisc = link(gl, DISC_VS, DISC_FS);
    this.uDiscVP = gl.getUniformLocation(this.progDisc, 'uVP');

    const quad = new Float32Array([-0.5,-0.5, 0.5,-0.5, -0.5,0.5, 0.5,0.5]);

    this.partVao = gl.createVertexArray();
    gl.bindVertexArray(this.partVao);
    const qb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, qb); gl.bufferData(gl.ARRAY_BUFFER, quad, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.bUberPart = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bUberPart);
    gl.bufferData(gl.ARRAY_BUFFER, this.maxUberPart * this.partFloatsPerInst * 4, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 48, 0);  gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 48, 16); gl.vertexAttribDivisor(2, 1);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 48, 32); gl.vertexAttribDivisor(3, 1);

    this.beamVao = gl.createVertexArray();
    gl.bindVertexArray(this.beamVao);
    const bq = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bq); gl.bufferData(gl.ARRAY_BUFFER, quad, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.bBeamA = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.bBeamA); gl.bufferData(gl.ARRAY_BUFFER, this.beamA.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(1, 1);
    this.bBeamB = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.bBeamB); gl.bufferData(gl.ARRAY_BUFFER, this.beamB.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(2, 1);
    this.bBeamCol = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.bBeamCol); gl.bufferData(gl.ARRAY_BUFFER, this.beamCol.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(3, 1);

    this.discVao = gl.createVertexArray();
    gl.bindVertexArray(this.discVao);
    const dq = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, dq); gl.bufferData(gl.ARRAY_BUFFER, quad, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.bDiscPR = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.bDiscPR); gl.bufferData(gl.ARRAY_BUFFER, this.discPR.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(1, 1);
    this.bDiscCol = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.bDiscCol); gl.bufferData(gl.ARRAY_BUFFER, this.discCol.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(2, 1);
    this.bDiscKind = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.bDiscKind); gl.bufferData(gl.ARRAY_BUFFER, this.discKind.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 1, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(3, 1);
    gl.bindVertexArray(null);

    this.shadSize = 2048;
    this.shadTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, this.shadTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, this.shadSize, this.shadSize, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.shadFbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadFbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.shadTex, 0);
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);

    this.whiteTex = this._make1x1(255, 255, 255);
    this.flatNorm = this._make1x1(128, 128, 255);
    this.defaultOrm = this._make1x1(255, 194, 26);
    this.culler = new ArteryFrustumCuller();
    this.crowdRenderer = new ArteryInstancedCrowdRenderer(gl, 256);
    this.vfxNoiseTex = this._bakeVfxNoiseAtlas();
    this.pipeline = new ArteryPipelineManager(gl);
  }

  _bakeVfxNoiseAtlas() {
    const gl = this.gl;
    const sz = 256;
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, sz, sz, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    const fbo = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.viewport(0, 0, sz, sz);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    const prog = link(gl, SKY_VS, VFX_ATLAS_FS);
    gl.useProgram(prog);
    gl.bindVertexArray(this.skyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.deleteFramebuffer(fbo);
    gl.deleteProgram(prog);
    return tex;
  }

  _make1x1(r, g, b) {
    const gl = this.gl;
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([r,g,b,255]));
    return t;
  }

  async _loadTex(url, clampEdge = false) {
    const gl = this.gl;
    const img = new Image();
    img.src = url;
    await img.decode();
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    const wrap = clampEdge ? gl.CLAMP_TO_EDGE : gl.REPEAT;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    return t;
  }

  _uploadGroups(groups) {
    const gl = this.gl;
    return groups.map((g) => {
      const bary = new Float32Array(g.vertexCount * 3);
      for (let i = 0; i < g.vertexCount; i += 3) {
        bary[i*3] = 1; bary[(i+1)*3 + 1] = 1; bary[(i+2)*3 + 2] = 1;
      }
      // Compute welded position-averaged smooth normals across UV seams for cohesive stylized cel & rim lighting
      const smoothNormals = new Float32Array(g.vertexCount * 3);
      const weldAcc = new Map();
      const pos = g.positions, nrm = g.normals;
      for (let i = 0; i < g.vertexCount; i++) {
        const k = `${Math.round(pos[i*3]*400)},${Math.round(pos[i*3+1]*400)},${Math.round(pos[i*3+2]*400)}`;
        let a = weldAcc.get(k);
        if (!a) { a = [0, 0, 0]; weldAcc.set(k, a); }
        a[0] += nrm[i*3]; a[1] += nrm[i*3+1]; a[2] += nrm[i*3+2];
      }
      for (let i = 0; i < g.vertexCount; i++) {
        const k = `${Math.round(pos[i*3]*400)},${Math.round(pos[i*3+1]*400)},${Math.round(pos[i*3+2]*400)}`;
        const a = weldAcc.get(k);
        const l = Math.hypot(a[0], a[1], a[2]);
        if (l > 1e-5) {
          smoothNormals[i*3] = a[0] / l;
          smoothNormals[i*3+1] = a[1] / l;
          smoothNormals[i*3+2] = a[2] / l;
        } else {
          smoothNormals[i*3] = nrm[i*3];
          smoothNormals[i*3+1] = nrm[i*3+1];
          smoothNormals[i*3+2] = nrm[i*3+2];
        }
      }

      const vao = gl.createVertexArray();
      gl.bindVertexArray(vao);
      const bp = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bp); gl.bufferData(gl.ARRAY_BUFFER, g.positions, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
      const bn = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bn); gl.bufferData(gl.ARRAY_BUFFER, g.normals, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
      const bu = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bu); gl.bufferData(gl.ARRAY_BUFFER, g.uvs, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 0, 0);
      const bb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bb); gl.bufferData(gl.ARRAY_BUFFER, bary, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 3, gl.FLOAT, false, 0, 0);
      const bsn = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bsn); gl.bufferData(gl.ARRAY_BUFFER, smoothNormals, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 3, gl.FLOAT, false, 0, 0);

      if (g.joints && g.weights) {
        const bj = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bj); gl.bufferData(gl.ARRAY_BUFFER, g.joints, gl.STATIC_DRAW);
        gl.enableVertexAttribArray(5); gl.vertexAttribPointer(5, 4, gl.UNSIGNED_SHORT, false, 0, 0);
        const bw = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bw); gl.bufferData(gl.ARRAY_BUFFER, g.weights, gl.STATIC_DRAW);
        gl.enableVertexAttribArray(6); gl.vertexAttribPointer(6, 4, gl.FLOAT, false, 0, 0);
      }

      gl.bindVertexArray(null);
      return {
        bone: g.bone,
        mat: g.mat,
        baseCol: g.baseCol,
        castShadow: g.castShadow !== false,
        props: this._matProps(g.mat, g.baseCol),
        vao,
        vertexCount: g.vertexCount,
      };
    });
  }

  async loadAll(bloodEngine, onProgress) {
    this.pipeline.uploadBloodLuts(bloodEngine.luts3d);

    const texKeys = [
      ['tex_road',          'military_road'],
      ['tex_wall',          'wall_stone'],
      ['tex_flagstone',     'bridge_floor'],
      ['tex_gold',          'gold_trim'],
      ['tex_marine',        'marine_uv'],
      ['tex_hellbrute',     'hellbrute_uv'],
      ['tex_gore_stalker',  'gore_stalker_uv'],
      ['tex_demon_warlock', 'demon_warlock_uv'],
      ['tex_arch_demon',    'arch_demon_uv'],
      ['tex_tank_uv',       'tank_uv'],
      ['tex_slot_marquee',  'slot_marquee_uv'],
      ['tex_tank',          'tank_armor'],
      ['tex_polymer',       'tank_armor'],
      ['tex_gunmetal',      'tank_armor'],
      ['tex_barrel',        'tank_armor'],
      ['tex_ember',         'armor_ember'],
    ];
    let done = 0;
    const total = texKeys.length + 9;
    await Promise.all(texKeys.map(async ([mat, file]) => {
      const [alb, nrm, orm] = await Promise.all([
        this._loadTex(`./assets/tex/${file}.jpg?v=5d37b85ff4`),
        this._loadTex(`./assets/tex/${file}_n.jpg?v=5d37b85ff4`),
        this._loadTex(`./assets/tex/${file}_orm.jpg?v=5d37b85ff4`).catch(() => this.defaultOrm),
      ]);
      this.textures[mat] = alb;
      this.normals[mat] = nrm;
      this.orms[mat] = orm || this.defaultOrm;
      done++;
      if (onProgress) onProgress(done / total, `Texture ${file}`);
    }));

    // Bind rich environment texture aliases that preserve per-group baseCol tints!
    for (const [alias, src] of [
      ['env_basalt',     'tex_wall'],
      ['env_cliff',      'tex_wall'],
      ['env_horizon',    'tex_wall'],
      ['env_concrete',   'tex_flagstone'],
      ['env_obsidian',   'tex_ember'],
      ['env_plinth_top', 'tex_flagstone'],
      ['env_hangar_rib', 'tex_gunmetal'],
    ]) {
      this.textures[alias] = this.textures[src];
      this.normals[alias] = this.normals[src];
      this.orms[alias] = this.orms[src];
    }

    this.textures.tex_slot_emblems = await this._loadTex('./assets/ui/emblems-atlas.webp?v=5d37b85ff4', true);
    this.normals.tex_slot_emblems = this.flatNorm;
    this.orms.tex_slot_emblems = this.defaultOrm;

    const [
      bridgeGrps, barracksGrps, castleGrps,
      marineGrps, rifleRaw, tankGrps,
      demonGrps, axeRaw, stalkerGrps, warlockGrps, archDemonGrps,
      slotRawGrps,
    ] = await Promise.all([
      loadRiggedGlb('./assets/models/military_bridge.glb?v=5d37b85ff4'),
      loadRiggedGlb('./assets/models/military_barracks.glb?v=5d37b85ff4'),
      loadRiggedGlb('./assets/models/demon_castle.glb?v=5d37b85ff4'),
      loadRiggedGlb('./assets/models/marine.glb?v=5d37b85ff4',        { rotateZtoX: true, skipPrefixes: ['weapon__'], rigId: 'marine' }),
      loadRiggedGlb('./assets/models/assault_rifle.glb?v=5d37b85ff4'),
      loadRiggedGlb('./assets/models/tank.glb?v=5d37b85ff4',          { rotateZtoX: true, rigId: 'tank' }),
      loadRiggedGlb('./assets/models/hellbrute.glb?v=5d37b85ff4',     { rotateZtoX: true, rigId: 'hellbrute' }),
      loadRiggedGlb('./assets/models/hell_cleaver.glb?v=5d37b85ff4'),
      loadRiggedGlb('./assets/models/gore_stalker.glb?v=5d37b85ff4',  { rotateZtoX: true, rigId: 'goreStalker' }),
      loadRiggedGlb('./assets/models/demon_warlock.glb?v=5d37b85ff4', { rotateZtoX: true, rigId: 'demonWarlock' }),
      loadRiggedGlb('./assets/models/arch_demon.glb?v=5d37b85ff4',    { rotateZtoX: true, rigId: 'archDemon' }),
      loadRiggedGlb('./assets/models/slot_machine.glb?v=5d37b85ff4'),
    ]);

    this.rigs.barracks = this._uploadGroups(barracksGrps);
    this.rigs.castle = this._uploadGroups(castleGrps);
    this.barracksMat = new Float32Array(16);
    m4Trans(this.barracksMat, -34.2, 0, 0);
    this.castleMat = new Float32Array(16);
    m4Trans(this.castleMat, 34.2, 0, 0);

    const rifleGrps = placeWeaponGroups(rifleRaw, MARINE_RIFLE_REST);
    const marineCombined = [...marineGrps, ...rifleGrps];
    this.rigs.marine = this._uploadGroups(marineCombined);
    this.rigBounds.marine = computeRigBounds(marineCombined, 1.12);

    // Mount standalone SCAR-H & Hell-Cleaver cleanly above plinth y = 0 for Hangar Turntable display!
    const rifleStandGrps = placeWeaponGroups(rifleRaw, { bone: 'root', jointId: 0, scale: 1.38, translate: [-0.32, 0.44, 0.0] });
    this.rigs.rifleOnly = this._uploadGroups(rifleStandGrps);
    this.rigBounds.rifleOnly = computeRigBounds(rifleStandGrps, 1.06);
    this.rigs.fpsCarbine = this._uploadGroups(placeWeaponGroups(rifleRaw, { bone: 'root', jointId: 0, scale: 0.92, translate: [-0.14, -0.02, 0.0] }));
    this.rigs.platformBlock = this._uploadGroups([makeUnitBoxGroup('tex_flagstone', [0.76, 0.82, 0.90])]);
    this.rigs.lootChest = this._uploadGroups([makeUnitBoxGroup('tex_gold', [0.98, 0.82, 0.30])]);

    this.rigs.tank = this._uploadGroups(tankGrps);
    this.rigBounds.tank = computeRigBounds(tankGrps, 1.06);

    const axeGrps = placeWeaponGroups(axeRaw, HELLBRUTE_AXE_REST);
    const hellbruteCombined = [...demonGrps, ...axeGrps];
    this.rigs.hellbrute = this._uploadGroups(hellbruteCombined);
    this.rigBounds.hellbrute = computeRigBounds(hellbruteCombined, 1.14);

    this.rigs.goreStalker = this._uploadGroups(stalkerGrps);
    this.rigBounds.goreStalker = computeRigBounds(stalkerGrps, 1.12);

    this.rigs.demonWarlock = this._uploadGroups(warlockGrps);
    this.rigBounds.demonWarlock = computeRigBounds(warlockGrps, 1.14);

    this.rigs.archDemon = this._uploadGroups(archDemonGrps);
    this.rigBounds.archDemon = computeRigBounds(archDemonGrps, 1.12);

    const axeStandGrps = placeWeaponGroups(axeRaw, { bone: 'root', jointId: 0, scale: 0.96, rotZRad: -0.22, translate: [-0.10, 0.88, 0.0] });
    this.rigs.axeOnly = this._uploadGroups(axeStandGrps);
    this.rigBounds.axeOnly = computeRigBounds(axeStandGrps, 1.06);

    const drumGrpsBase = buildTexturedSlotDrumGroups({ radius: 0.255, width: 0.265, subPerSym: 4 });
    const slotCombined = [...slotRawGrps];
    for (const dx of [-0.33, 0.0, 0.33]) {
      for (const dg of drumGrpsBase) {
        const pos = new Float32Array(dg.positions.length);
        for (let i = 0; i < pos.length; i += 3) {
          pos[i]     = dg.positions[i] + dx;
          pos[i + 1] = dg.positions[i + 1] + 1.46;
          pos[i + 2] = dg.positions[i + 2] + 0.19;
        }
        slotCombined.push({ ...dg, positions: pos });
      }
    }
    this.rigs.slotFull = this._uploadGroups(slotCombined);
    this.rigBounds.slotFull = computeRigBounds(slotCombined, 1.08);

    done += 6; if (onProgress) onProgress(done / total, 'Building 360° Gorge, Iron Canyon & Hangar Stage');

    // Monumental merged 360° worlds & clean zero-pillar Look-Dev Studio Stage
    this.rigs.bridge = this._uploadGroups(buildOverpassEnv(bloodEngine, bridgeGrps));
    this.rigs.canyon = this._uploadGroups(buildCanyonEnv(bloodEngine));
    const stage = buildLookdevStage();
    this.rigs.lookdevFloor = this._uploadGroups(stage.floor);
    this.rigs.lookdevPlinth = this._uploadGroups(stage.plinth);

    done += 3; if (onProgress) onProgress(1.0, 'Artery Engine Ready');
    this.ready = true;
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, this.canvas.clientWidth);
    const h = Math.max(1, this.canvas.clientHeight);
    if (this.canvas.width !== Math.floor(w*dpr) || this.canvas.height !== Math.floor(h*dpr)) {
      this.canvas.width = Math.floor(w*dpr);
      this.canvas.height = Math.floor(h*dpr);
      this.safeRect.dirty = true;
    }
    if (this.overlay.width !== Math.floor(w*dpr) || this.overlay.height !== Math.floor(h*dpr)) {
      this.overlay.width = Math.floor(w*dpr);
      this.overlay.height = Math.floor(h*dpr);
    }
    this.cssW = w; this.cssH = h; this.dpr = dpr;
  }

  _measureSafeViewportRect(nowMs) {
    if (!this.safeRect.dirty && nowMs - this.safeRect.lastAt < 250) {
      return this.safeRect;
    }
    const W = Math.max(1, this.cssW);
    const H = Math.max(1, this.cssH);
    let L = 14;
    let R = W - 14;
    let T = 14;
    let B = H - 14;

    const topBar = document.getElementById('top-bar');
    if (topBar) {
      const r = topBar.getBoundingClientRect();
      if (r.height > 0 && r.bottom < H * 0.45) T = Math.max(T, r.bottom + 12);
    }
    const fpsHud = document.getElementById('fps-hud');
    if (fpsHud) {
      const r = fpsHud.getBoundingClientRect();
      if (r.height > 0 && r.bottom < H * 0.35) T = Math.max(T, r.bottom + 10);
    }
    const cmdBar = document.getElementById('cmd-bar');
    if (cmdBar && !this.dialogueMode) {
      const r = cmdBar.getBoundingClientRect();
      if (r.height > 0 && r.top > H * 0.55) B = Math.min(B, r.top - 12);
    }
    if (this.dialogueMode) {
      const codec = document.querySelector('#artery-dialogue-layer:not([hidden]) .artery-codec-rig');
      if (codec) {
        const r = codec.getBoundingClientRect();
        if (r.height > 0 && r.top > H * 0.35) B = Math.min(B, r.top - 12);
        else B = Math.min(B, H - 182);
      } else {
        B = Math.min(B, H - 182);
      }
    }
    const drawer = document.getElementById('studio-drawer');
    if (drawer && !drawer.classList.contains('collapsed')) {
      const r = drawer.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        if (W >= 900) {
          R = Math.min(R, r.left - 14);
        } else if (r.top > H * 0.25) {
          B = Math.min(B, r.top - 10);
        }
      }
    }

    // Ensure a valid positive safe rect even on tiny viewports
    if (R - L < 110) { L = 10; R = Math.max(120, W - 10); }
    if (B - T < 110) { T = Math.min(64, H * 0.14); B = Math.max(T + 110, H - 16); }

    this.safeRect.L = L;
    this.safeRect.R = R;
    this.safeRect.T = T;
    this.safeRect.B = B;
    this.safeRect.dirty = false;
    this.safeRect.lastAt = nowMs;
    return this.safeRect;
  }

  _buildUnitBase(out, u) {
    let y = u.y || 0;
    let pitch = 0;
    if (!u.alive) {
      const fall = Math.min(1, (u.animT || 0) * 1.8);
      const e = fall * fall;
      if (u.kind === 1) { pitch = -e * 0.14; y -= 0.18 * e; }
      else { pitch = -e * 0.10; y -= 0.02 * e; }
    }
    const sc = u.kind === 1 ? 0.98 : (u.kind === 5 ? 1.06 : (u.kind === 2 ? 1.07 : 1.04));
    m4Trans(this.tmpA, u.x, y, u.z);
    m4RotY(this.tmpB, -u.yaw);
    m4Mul(this.tmpC, this.tmpA, this.tmpB);
    if (pitch !== 0) {
      m4RotZ(this.tmpA, pitch);
      m4Mul(this.tmpB, this.tmpC, this.tmpA);
      this.tmpC.set(this.tmpB);
    }
    m4Scale(this.tmpA, sc, sc, sc);
    m4Mul(out, this.tmpC, this.tmpA);
  }

  _matProps(matName, baseCol) {
    const isTex = Boolean(this.textures[matName]);
    let metallic = 0.10, roughness = 0.76, emissive = 0.0, nStr = 1.35, demonGlow = 0.0;
    let col = baseCol ? [baseCol[0], baseCol[1], baseCol[2]] : [0.75, 0.75, 0.75];
    if (matName === 'tex_marine') { metallic = 0.08; roughness = 0.78; nStr = 0.42; col = [0.88, 0.90, 0.86]; }
    else if (matName === 'tex_tank_uv') { metallic = 0.22; roughness = 0.64; nStr = 0.52; col = [0.86, 0.88, 0.82]; }
    else if (matName === 'tex_tank') { metallic = 0.30; roughness = 0.56; nStr = 1.45; col = [0.80, 0.90, 0.68]; }
    else if (matName === 'tex_polymer') { metallic = 0.14; roughness = 0.68; nStr = 1.15; }
    else if (matName === 'tex_hellbrute') { metallic = 0.28; roughness = 0.58; nStr = 0.48; demonGlow = 0.65; col = [0.86, 0.78, 0.76]; }
    else if (matName === 'tex_gore_stalker') { metallic = 0.16; roughness = 0.68; nStr = 0.46; demonGlow = 0.45; col = [0.88, 0.78, 0.76]; }
    else if (matName === 'tex_demon_warlock') { metallic = 0.22; roughness = 0.62; nStr = 0.45; demonGlow = 0.55; col = [0.86, 0.82, 0.88]; }
    else if (matName === 'tex_arch_demon') { metallic = 0.28; roughness = 0.58; nStr = 0.48; demonGlow = 0.65; col = [0.88, 0.82, 0.78]; }
    else if (matName === 'tex_slot_emblems') { metallic = 0.08; roughness = 0.36; nStr = 0.0; emissive = 0.54; col = [1.0, 0.98, 0.94]; }
    else if (matName === 'tex_slot_marquee') { metallic = 0.06; roughness = 0.32; nStr = 0.35; emissive = 0.52; col = [1.0, 0.98, 0.94]; }
    else if (matName === 'tex_road') { metallic = 0.04; roughness = 0.88; nStr = 1.45; col = [0.80, 0.82, 0.85]; }
    else if (matName === 'tex_wall') { metallic = 0.04; roughness = 0.84; nStr = 1.25; col = [0.74, 0.76, 0.78]; }
    else if (matName === 'tex_flagstone') { metallic = 0.05; roughness = 0.86; nStr = 1.25; col = [0.68, 0.68, 0.72]; }
    else if (matName === 'tex_gold') { metallic = 0.62; roughness = 0.40; nStr = 1.25; col = [0.88, 0.72, 0.32]; }
    else if (matName === 'tex_gunmetal') { metallic = 0.72; roughness = 0.38; nStr = 1.20; col = [0.24, 0.27, 0.32]; }
    else if (matName === 'tex_barrel') { metallic = 0.80; roughness = 0.30; nStr = 1.15; col = [0.46, 0.50, 0.56]; }
    else if (matName === 'tex_ember') { metallic = 0.50; roughness = 0.44; nStr = 1.45; demonGlow = 1.0; col = [0.58, 0.44, 0.40]; }
    else if (matName.startsWith('env_')) {
      // Preserve authored per-tier baseCol tint!
      if (matName === 'env_cyc') { metallic = 0.12; roughness = 0.82; nStr = 0.0; }
      else if (matName === 'env_plinth_top') { metallic = 0.26; roughness = 0.62; nStr = 0.85; }
      else if (matName === 'env_hangar_rib') { metallic = 0.55; roughness = 0.45; nStr = 0.90; }
      else if (matName === 'env_obsidian') { metallic = 0.22; roughness = 0.72; nStr = 1.35; demonGlow = 0.35; }
      else if (matName === 'env_void') { metallic = 0.0; roughness = 0.98; nStr = 0.0; }
      else { metallic = 0.06; roughness = 0.88; nStr = 1.25; }
    }
    else if (matName === 'mat_glow_ember') { emissive = 0.52; metallic = 0.16; roughness = 0.50; demonGlow = 1.0; col = [0.95, 0.30, 0.07]; }
    else if (matName === 'mat_glow_softbox') { emissive = 0.86; metallic = 0.0; roughness = 0.25; }
    else if (matName === 'mat_glow_lime') { emissive = 0.92; metallic = 0.0; roughness = 0.22; }
    else if (matName.includes('glow')) { emissive = 1.0; metallic = 0; roughness = 0.2; }
    return { isTex, metallic, roughness, emissive, nStr, demonGlow, baseCol: col };
  }

  pickGround(cssX, cssY) {
    if (!m4Inv(this.invVp, this.vp)) return null;
    const nx = (cssX / this.cssW) * 2 - 1;
    const ny = 1 - (cssY / this.cssH) * 2;
    const m = this.invVp;
    const ax = m[0]*nx + m[4]*ny - m[8] + m[12];
    const ay = m[1]*nx + m[5]*ny - m[9] + m[13];
    const az = m[2]*nx + m[6]*ny - m[10] + m[14];
    const aw = m[3]*nx + m[7]*ny - m[11] + m[15];
    const bx = m[0]*nx + m[4]*ny + m[8] + m[12];
    const by = m[1]*nx + m[5]*ny + m[9] + m[13];
    const bz = m[2]*nx + m[6]*ny + m[10] + m[14];
    const bw = m[3]*nx + m[7]*ny + m[11] + m[15];
    const p0x = ax/aw, p0y = ay/aw, p0z = az/aw;
    const p1x = bx/bw, p1y = by/bw, p1z = bz/bw;
    const dy = p1y - p0y;
    if (Math.abs(dy) < 1e-4) return null;
    const t = -p0y / dy;
    return { x: p0x + (p1x - p0x) * t, z: p0z + (p1z - p0z) * t };
  }

  screenToWorldUnit(cssX, cssY, units, teamFilter = null) {
    let best = null, bestD = 54;
    for (const u of units) {
      if (!u.alive || (teamFilter !== null && u.team !== teamFilter)) continue;
      const p = projectInto(this.projPtScratch, this.vp, u.x, u.kind === 1 ? 1.0 : 1.25, u.z, this.cssW, this.cssH);
      if (!p) continue;
      const d = Math.hypot(p.x - cssX, p.y - cssY);
      if (d < bestD) { bestD = d; best = u; }
    }
    return best;
  }

  getUnitScreenPos(u) {
    const p = projectInto(this.projPtScratch, this.vp, u.x, 1.1, u.z, this.cssW, this.cssH);
    return p ? { x: p.x, y: p.y } : null;
  }

  flashLight(x, y, z, r, col, life = 0.14) {
    this.dynLight.x = x; this.dynLight.y = y; this.dynLight.z = z; this.dynLight.r = r;
    this.dynLight.cr = col[0]; this.dynLight.cg = col[1]; this.dynLight.cb = col[2];
    this.dynLight.life = life; this.dynLight.maxLife = life;
  }

  spawnTracer(x0, y0, z0, x1, y1, z1, col = [1.0, 0.86, 0.36], width = 0.08, life = 0.08) {
    if (this.tracers.length >= this.maxBeam) this.tracers.shift();
    this.tracers.push({ x0, y0, z0, x1, y1, z1, w: width, col, life, maxLife: life });
  }

  spawnMuzzleFlash(x, y, z, dirX, dirZ, scale = 1.0) {
    this.flashLight(x + dirX * 0.3, y + 0.15, z + dirZ * 0.3, 5.5 * scale, [1.0, 0.74, 0.28], 0.09);
  }

  spawnSmoke() {}

  spawnExplosion(x, y, z, scale = 1.0) {
    this.flashLight(x, y + 1.35, z, 13.5 * scale, [1.0, 0.62, 0.20], 0.32);
  }

  spawnSparks() {}

  spawnSlashArc(x, y, z) {
    this.flashLight(x, y + 1.2, z, 5.5, [1.0, 0.38, 0.10], 0.14);
  }

  addPopup(x, y, z, text, col = '#ffe169') {
    this.popups.push({ x, y, z, text, col, life: 0.95, maxLife: 0.95 });
  }

  addDecal(x, z, r, col, kind = 0, life = 8.0) {
    this.decals.push({ x, y: 0.048, z, r, col, kind, life, maxLife: life });
    if (this.decals.length > 28) this.decals.shift();
  }

  addShake(a) { this.trauma = Math.min(1, this.trauma + a); }

  _updateCamera(dt, lightRig, sliceId, nowMs, firstPersonCam = null) {
    const W = Math.max(1, this.cssW);
    const H = Math.max(1, this.cssH);
    const aspect = W / H;

    if (this.pipeline.inspectedModelId) {
      const m = this.pipeline.models.find((x) => x.id === this.pipeline.inspectedModelId) || this.pipeline.models[0];
      const tt = this.pipeline.turntable;
      if (this.ttLastModelId !== m.id || this.ttLastResetSeq !== tt.resetSeq) {
        this.ttLastModelId = m.id;
        this.ttLastResetSeq = tt.resetSeq;
        this.turntableModelYaw = 0.48;
        this.ttOrbitYaw = 0.16;
        this.ttOrbitPitch = 0.20;
      }
      if (tt.autoSpin) {
        this.turntableModelYaw = (this.turntableModelYaw + dt * tt.spinSpeed) % (Math.PI * 2);
      }
      m4RotY(this.ttModelMat, this.turntableModelYaw);

      // Exact yaw-invariant Bounding-Cylinder + Safe-Viewport Asymmetric Frustum Fit (Astra Section B)
      const bounds = this.rigBounds[m.rigKey] || { centerY: 1.0, halfH: 1.0, radiusXZ: 0.8 };
      const safe = this._measureSafeViewportRect(nowMs);
      const vfov = 0.50;
      const fy = 1.0 / Math.tan(vfov * 0.5);
      const fx = fy / aspect;
      const centerX = (safe.L + safe.R) / W - 1.0;
      const centerY = 1.0 - (safe.T + safe.B) / H;
      const halfX = Math.max(0.12, (safe.R - safe.L) / W);
      const halfY = Math.max(0.12, (safe.B - safe.T) / H);
      const kx = halfX / fx;
      const ky = halfY / fy;

      const r = bounds.radiusXZ;
      const h = bounds.halfH;
      const pitch = this.ttOrbitPitch;
      const cp = Math.cos(pitch);
      const sp = Math.sin(pitch);

      const depthRadius = r * Math.abs(cp) + h * Math.abs(sp);
      const fitX  = r * Math.hypot(cp, 1.0 / kx) + h * Math.abs(sp);
      const fitY1 = r * Math.abs(cp - sp / ky) + h * Math.abs(sp + cp / ky);
      const fitY2 = r * Math.abs(cp + sp / ky) + h * Math.abs(sp - cp / ky);
      const near = 0.08;
      const baseFitDist = 1.12 * Math.max(fitX, fitY1, fitY2, near + depthRadius);
      const dist = Math.max(near + depthRadius + 0.15, baseFitDist * Math.max(0.60, Math.min(1.90, tt.userZoom)));
      const far = Math.max(48.0, dist + 24.0);

      this.effTarget[0] = 0;
      this.effTarget[1] = bounds.centerY;
      this.effTarget[2] = 0;

      const ox = Math.sin(this.ttOrbitYaw) * cp * dist;
      const oy = sp * dist;
      const oz = Math.cos(this.ttOrbitYaw) * cp * dist;
      this.camPos[0] = ox;
      this.camPos[1] = bounds.centerY + oy;
      this.camPos[2] = oz;

      m4Look(this.view, this.camPos, this.effTarget, 0, 1, 0);
      m4Persp(this.proj, vfov, aspect, near, far);
      this.proj[8] = -centerX;
      this.proj[9] = -centerY;
      m4Mul(this.vp, this.proj, this.view);
      m4Inv(this.invVp, this.vp);
      this.pipeline.nearPlane = near;
      this.pipeline.farPlane = far;

      // Tight 2048x2048 shadow frustum around the Hangar Turntable Plinth (±5.2m -> 5mm texel sharpness!)
      const sd = lightRig.sunDir;
      this.lightEyeScratch[0] = sd[0] * 18;
      this.lightEyeScratch[1] = bounds.centerY + sd[1] * 18;
      this.lightEyeScratch[2] = sd[2] * 18;
      this.lightCtrScratch[0] = 0; this.lightCtrScratch[1] = bounds.centerY * 0.6; this.lightCtrScratch[2] = 0;
      m4Look(this.lightView, this.lightEyeScratch, this.lightCtrScratch, 0, 1, 0);
      m4Ortho(this.lightProj, -5.2, 5.2, -5.2, 5.2, 1.0, 42.0);
      m4Mul(this.lightVP, this.lightProj, this.lightView);
      return;
    }

    // 1st-Person Helmet-Cam Shooter Slice (`ArteryFpsLoop`)
    if (firstPersonCam && !this.dialogueMode) {
      this.camPos.set(firstPersonCam.eye);
      this.effTarget.set(firstPersonCam.target);
      const near = 0.08;
      const far = 380.0;
      m4Look(this.view, this.camPos, this.effTarget, firstPersonCam.up[0], firstPersonCam.up[1], firstPersonCam.up[2]);
      m4Persp(this.proj, firstPersonCam.fovY || 0.72, aspect, near, far);
      m4Mul(this.vp, this.proj, this.view);
      m4Inv(this.invVp, this.vp);
      this.visibleHalfSpanX = 12.0;
      this.pipeline.nearPlane = near;
      this.pipeline.farPlane = far;

      const sd = lightRig.sunDir;
      const shHalfX = 36.0;
      const texelWorld = (shHalfX * 2.0) / this.shadSize;
      const snapX = Math.round(this.camPos[0] / texelWorld) * texelWorld;
      this.lightEyeScratch[0] = snapX + sd[0] * 56;
      this.lightEyeScratch[1] = sd[1] * 56;
      this.lightEyeScratch[2] = sd[2] * 56;
      this.lightCtrScratch[0] = snapX; this.lightCtrScratch[1] = 0; this.lightCtrScratch[2] = 0;
      m4Look(this.lightView, this.lightEyeScratch, this.lightCtrScratch, 0, 1, 0);
      m4Ortho(this.lightProj, -shHalfX, shHalfX, -28.0, 28.0, 4.0, 136.0);
      m4Mul(this.lightVP, this.lightProj, this.lightView);
      return;
    }

    // Live Slice 01 / Slice 02 Gameplay & Centered Dialogue Speaker Camera
    if (this.dialogueMode) {
      const k = this.dialogueSnap ? 1.0 : (1.0 - Math.exp(-Math.min(0.08, dt) * 8.5));
      this.dialogueSnap = false;
      this.camTarget[0] += (this.dialogueGoal.x - this.camTarget[0]) * k;
      this.camTarget[1] += (this.dialogueGoal.y - this.camTarget[1]) * k;
      this.camTarget[2] += (this.dialogueGoal.z - this.camTarget[2]) * k;
      this.camYaw       += (this.dialogueGoal.yaw - this.camYaw) * k;
      this.camPitch     += (this.dialogueGoal.pitch - this.camPitch) * k;
      this.camDist      += (this.dialogueGoal.dist - this.camDist) * k;
    }

    this.effTarget[0] = this.camTarget[0];
    this.effTarget[1] = this.camTarget[1];
    this.effTarget[2] = this.camTarget[2];
    const yaw = this.camYaw;
    const pitch = this.camPitch;
    const dist = this.camDist;
    const ox = Math.sin(yaw) * Math.cos(pitch) * dist;
    const oy = Math.sin(pitch) * dist;
    const oz = Math.cos(yaw) * Math.cos(pitch) * dist;
    this.camPos[0] = this.effTarget[0] + ox;
    this.camPos[1] = this.effTarget[1] + oy;
    this.camPos[2] = this.effTarget[2] + oz;
    if (this.trauma > 0 && !this.dialogueMode) {
      const s = this.trauma * this.trauma * 0.65;
      this.camPos[0] += (Math.random()-0.5)*s;
      this.camPos[1] += (Math.random()-0.5)*s*0.6;
      this.camPos[2] += (Math.random()-0.5)*s;
      this.trauma = Math.max(0, this.trauma - dt * 2.4);
    }

    const near = 0.3;
    const far = 480.0;
    const vfov = this.dialogueMode ? 0.48 : (this.camPreset === 'closeup' ? 0.52 : 0.64);
    m4Look(this.view, this.camPos, this.effTarget, 0, 1, 0);
    m4Persp(this.proj, vfov, aspect, near, far);
    if (this.dialogueMode) {
      // Shift frustum optical axis so the speaking character projects DEAD-CENTER in the unobstructed safe window!
      const safe = this._measureSafeViewportRect(nowMs);
      const centerX = (safe.L + safe.R) / W - 1.0;
      const centerY = 1.0 - (safe.T + safe.B) / H;
      this.proj[8] = -centerX;
      this.proj[9] = -centerY;
    }
    this.visibleHalfSpanX = Math.max(6.5, Math.min(28.0, dist * Math.tan(vfov * 0.5) * aspect * 0.92));
    m4Mul(this.vp, this.proj, this.view);
    m4Inv(this.invVp, this.vp);
    this.pipeline.nearPlane = near;
    this.pipeline.farPlane = far;

    const sd = lightRig.sunDir;
    const shHalfX = sliceId === 0 ? 46.0 : 34.0;
    const shHalfY = sliceId === 0 ? 34.0 : 24.0;
    const texelWorld = (shHalfX * 2.0) / this.shadSize;
    const snapX = Math.round(this.effTarget[0] / texelWorld) * texelWorld;
    this.lightEyeScratch[0] = snapX + sd[0] * 56;
    this.lightEyeScratch[1] = sd[1] * 56;
    this.lightEyeScratch[2] = sd[2] * 56;
    this.lightCtrScratch[0] = snapX; this.lightCtrScratch[1] = 0; this.lightCtrScratch[2] = 0;
    m4Look(this.lightView, this.lightEyeScratch, this.lightCtrScratch, 0, 1, 0);
    m4Ortho(this.lightProj, -shHalfX, shHalfX, -shHalfY, shHalfY, 4.0, 136.0);
    m4Mul(this.lightVP, this.lightProj, this.lightView);
  }

  _drawRigPass(rig, model, isShadow, unit = null, forceDebugZero = false) {
    if (!rig) return;
    const gl = this.gl;
    const uMap = isShadow ? this.uShad : this.u;
    gl.uniformMatrix4fv(uMap.uModel, false, model);

    // Evaluate 16-bone Dual-Quaternion palette ONCE per unit draw (not per mesh part!)
    const rigType = unit ? evalArteryCharacterDQs(unit, this.time, this.boneQrScratch, this.boneQdScratch) : 0;
    gl.uniform1i(uMap.uRigType, rigType);
    if (rigType > 0) {
      gl.uniform4fv(uMap.uBoneQr, this.boneQrScratch);
      gl.uniform4fv(uMap.uBoneQd, this.boneQdScratch);
    }

    if (!isShadow) {
      gl.uniform1i(this.u.uMeshDebug, forceDebugZero ? 0 : this.pipeline.meshDebugMode);
      gl.uniform1f(this.u.uFlash, unit ? (unit.flash || 0) : 0);
    }

    for (let i = 0; i < rig.length; i++) {
      const part = rig[i];
      if (isShadow && !part.castShadow) continue;
      if (!isShadow) {
        const props = part.props;
        gl.uniform1f(this.u.uUseTex, props.isTex ? 1.0 : 0.0);
        gl.uniform1f(this.u.uNormalStrength, props.nStr);
        gl.uniform3f(this.u.uBaseCol, props.baseCol[0], props.baseCol[1], props.baseCol[2]);
        gl.uniform1f(this.u.uMetallic, props.metallic);
        gl.uniform1f(this.u.uRoughness, props.roughness);
        gl.uniform1f(this.u.uEmissive, props.emissive);
        gl.uniform1f(this.u.uDemonGlow, props.demonGlow);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, props.isTex ? this.textures[part.mat] : this.whiteTex);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, props.isTex ? this.normals[part.mat] : this.flatNorm);
        gl.activeTexture(gl.TEXTURE3);
        gl.bindTexture(gl.TEXTURE_2D, props.isTex ? (this.orms[part.mat] || this.defaultOrm) : this.defaultOrm);
      }
      gl.bindVertexArray(part.vao);
      gl.drawArrays(gl.TRIANGLES, 0, part.vertexCount);
      this.pipeline.recordDraw(part.vertexCount / 3);
    }
  }

  _unitRig(kind) {
    if (kind === 1) return this.rigs.tank;
    if (kind === 2) return this.rigs.hellbrute;
    if (kind === 3) return this.rigs.goreStalker;
    if (kind === 4) return this.rigs.demonWarlock;
    if (kind === 5) return this.rigs.archDemon;
    return this.rigs.marine;
  }

  render(dt, viewState, rawDtMs = 16.7) {
    if (!this.ready) return;
    this.resize();
    this.time += dt;
    const vdt = this.hitStop > 0 ? dt * 0.15 : dt;
    this.hitStop = Math.max(0, this.hitStop - dt);

    const lightRig = this.pipeline.getActiveLighting();
    const sliceId = viewState.sliceId || 0;
    const envSliceId = sliceId === 1 ? 1 : 0;
    const nowMs = performance.now();
    this._updateCamera(dt, lightRig, envSliceId, nowMs, viewState.firstPersonCam || null);
    this.culler.resetStats();
    this.culler.updateFromVP(this.vp);
    if (this.dynLight.life > 0) this.dynLight.life = Math.max(0, this.dynLight.life - dt);

    const gl = this.gl;
    const pipeCfg = this.pipeline.beginScenePass(this.canvas.width, this.canvas.height);
    this.pipeline.frameStats.checksum = viewState.checksum;
    const surf = pipeCfg.surface || { toonBands: 0, vertexSnap: 0, rimBoost: 1 };
    const envRig = envSliceId === 1 ? this.rigs.canyon : this.rigs.bridge;
    const isTurntable = Boolean(this.pipeline.inspectedModelId);
    const flatB = envSliceId === 1 ? this.flatBraziers1 : this.flatBraziers0;
    const flatBC = envSliceId === 1 ? this.flatBrazierCols1 : this.flatBrazierCols0;

    // Turntable animated character state (with looping `animT` for Attack/Fire!)
    let ttRig = null, ttUnit = null;
    if (isTurntable) {
      const m = this.pipeline.models.find((x) => x.id === this.pipeline.inspectedModelId) || this.pipeline.models[0];
      ttRig = this.rigs[m.rigKey];
      const kindMap = { marine: 0, tank: 1, hellbrute: 2, goreStalker: 3, demonWarlock: 4, archDemon: 5 };
      const k = kindMap[m.rigKey];
      if (k !== undefined) {
        const st = this.pipeline.turntable.animState;
        const u = this.ttUnitScratch;
        u.kind = k;
        u.animState = st;
        u.animT = (st === 2 || st === 4 || st === 5 || st === 8) ? ((this.time * 0.85) % 1.0) : 0;
        u.turretYaw = k === 1 ? Math.sin(this.time * 0.9) * 0.68 : 0;
        u.recoil = (k === 1 && st === 2) ? Math.max(0, 1.0 - ((this.time * 1.1) % 1.0) * 3.2) : (k === 0 && st === 2 ? Math.max(0, Math.sin(this.time * 18.0)) * 0.6 : 0);
        ttUnit = u;
      }
    }

    // 1. 2048x2048 SHADOW DEPTH PASS (Hardware slope-scaled polygon offset eliminates thin-wall back-face acne!)
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadFbo);
    gl.viewport(0, 0, this.shadSize, this.shadSize);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.BACK);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(2.0, 4.0);
    gl.useProgram(this.progShad);
    gl.uniformMatrix4fv(this.uShad.uLightVP, false, this.lightVP);
    if (isTurntable) {
      this._drawRigPass(ttRig, this.ttModelMat, true, ttUnit, true);
    } else {
      this._drawRigPass(envRig, this.idMat, true, null, true);
      if (envSliceId === 0 && this.rigs.barracks && this.rigs.castle) {
        this._drawRigPass(this.rigs.barracks, this.barracksMat, true, null, true);
        this._drawRigPass(this.rigs.castle, this.castleMat, true, null, true);
      }
      if (Array.isArray(viewState.extraBlocks)) {
        for (let i = 0; i < viewState.extraBlocks.length; i++) {
          const b = viewState.extraBlocks[i];
          m4Trans(this.tmpA, b.x, b.y, b.z);
          m4Scale(this.tmpB, b.w, b.h, b.d);
          m4Mul(this.tmpModel, this.tmpA, this.tmpB);
          this._drawRigPass(b.kind === 'chest' ? this.rigs.lootChest : this.rigs.platformBlock, this.tmpModel, true, null, true);
        }
      }
      for (let i = 0; i < viewState.units.length; i++) {
        const u = viewState.units[i];
        this._buildUnitBase(this.tmpModel, u);
        this._drawRigPass(this._unitRig(u.kind), this.tmpModel, true, u, true);
      }
    }
    gl.disable(gl.POLYGON_OFFSET_FILL);

    // 2. MAIN OFFSCREEN SCENE PASS
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.pipeline.sceneFbo);
    gl.viewport(0, 0, this.pipeline.sceneW, this.pipeline.sceneH);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.cullFace(gl.BACK);

    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(this.progSky);
    gl.uniformMatrix4fv(this.uSky.uInvVP, false, this.invVp);
    gl.uniform3fv(this.uSky.uCamPos, this.camPos);
    gl.uniform3fv(this.uSky.uSunDir, lightRig.sunDir);
    gl.uniform1f(this.uSky.uTime, this.time);
    gl.uniform3fv(this.uSky.uSkyTop, lightRig.skyTop);
    gl.uniform3fv(this.uSky.uSkyHor, lightRig.skyHor);
    gl.uniform1f(this.uSky.uStudioMode, isTurntable ? 1.0 : 0.0);
    gl.uniform1f(this.uSky.uStageLight, this.pipeline.turntable.stageLight);
    gl.bindVertexArray(this.skyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    this.pipeline.recordDraw(1);

    gl.enable(gl.DEPTH_TEST);
    gl.useProgram(this.progMain);
    gl.uniformMatrix4fv(this.u.uVP, false, this.vp);
    gl.uniformMatrix4fv(this.u.uLightVP, false, this.lightVP);
    gl.uniform1i(this.u.uAlbedo, 0);
    gl.uniform1i(this.u.uNormalMap, 1);
    gl.uniform1i(this.u.uShadowMap, 2);
    gl.uniform1i(this.u.uOrmMap, 3);
    gl.uniform3fv(this.u.uCamPos, this.camPos);
    gl.uniform3fv(this.u.uCamTarget, this.effTarget);
    gl.uniform3fv(this.u.uSunDir, lightRig.sunDir);
    if (isTurntable) {
      const k = this.pipeline.turntable.stageLight;
      this.hangarSunColScratch[0] = lightRig.sunCol[0] * k;
      this.hangarSunColScratch[1] = lightRig.sunCol[1] * k;
      this.hangarSunColScratch[2] = lightRig.sunCol[2] * k;
      gl.uniform3fv(this.u.uSunCol, this.hangarSunColScratch);
    } else {
      gl.uniform3fv(this.u.uSunCol, lightRig.sunCol);
    }
    gl.uniform3fv(this.u.uFogCol, lightRig.fogCol);
    gl.uniform3fv(this.u.uSkyHor, lightRig.skyHor);
    gl.uniform1f(this.u.uFogDensity, lightRig.fogDensity ?? 1.0);
    gl.uniform1f(this.u.uFarFogEnable, isTurntable ? 0.0 : 1.0);
    gl.uniform1f(this.u.uFireInt, isTurntable ? 0.0 : lightRig.fireInt);
    gl.uniform1f(this.u.uTime, this.time);
    gl.uniform1f(this.u.uBrazierFlicker, Math.sin(this.time * 23.0));
    gl.uniform1f(this.u.uToonBands, surf.toonBands || 0.0);
    gl.uniform1f(this.u.uRimBoost, surf.rimBoost ?? 1.0);
    gl.uniform1f(this.u.uVertexSnap, surf.vertexSnap || 0.0);
    gl.uniform3fv(this.u.uBrazierPos, flatB);
    gl.uniform3fv(this.u.uBrazierCol, flatBC);

    if (this.dynLight.life > 0 && !isTurntable) {
      const k = this.dynLight.life / Math.max(0.01, this.dynLight.maxLife);
      gl.uniform4f(this.u.uDynLightPos, this.dynLight.x, this.dynLight.y, this.dynLight.z, this.dynLight.r);
      gl.uniform3f(this.u.uDynLightCol, this.dynLight.cr * k, this.dynLight.cg * k, this.dynLight.cb * k);
    } else {
      gl.uniform4f(this.u.uDynLightPos, 0, 0, 0, 0);
    }

    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.shadTex);
    gl.uniform1f(this.u.uStageLight, this.pipeline.turntable.stageLight);

    if (isTurntable) {
      gl.uniform1f(this.u.uCutaway, 0.0);
      const isVoid = this.pipeline.turntable.stageMode === 'void';
      // 1. Infinite studio floor (metric grid + spotlight pool, OR pure void shadow catcher)
      gl.uniform1i(this.u.uStudioStage, isVoid ? 3 : 1);
      this._drawRigPass(this.rigs.lookdevFloor, this.idMat, false, null, true);
      // 2. Smooth 64-segment machined turntable pedestal rotating in lockstep with `ttModelMat`!
      if (!isVoid) {
        gl.uniform1i(this.u.uStudioStage, 2);
        this._drawRigPass(this.rigs.lookdevPlinth, this.ttModelMat, false, null, true);
      }
      // 3. Inspected 3D character or weapon
      gl.uniform1i(this.u.uStudioStage, 0);
      this._drawRigPass(ttRig, this.ttModelMat, false, ttUnit, false);
    } else {
      gl.uniform1i(this.u.uStudioStage, 0);
      gl.uniform1f(this.u.uCutaway, envSliceId === 1 ? 1.0 : 0.0);
      this._drawRigPass(envRig, this.idMat, false, null, true);
      gl.uniform1f(this.u.uCutaway, 0.0);
      if (envSliceId === 0 && this.rigs.barracks && this.rigs.castle) {
        this._drawRigPass(this.rigs.barracks, this.barracksMat, false, null, true);
        this._drawRigPass(this.rigs.castle, this.castleMat, false, null, true);
      }
      if (Array.isArray(viewState.extraBlocks)) {
        for (let i = 0; i < viewState.extraBlocks.length; i++) {
          const b = viewState.extraBlocks[i];
          m4Trans(this.tmpA, b.x, b.y, b.z);
          m4Scale(this.tmpB, b.w, b.h, b.d);
          m4Mul(this.tmpModel, this.tmpA, this.tmpB);
          this._drawRigPass(b.kind === 'chest' ? this.rigs.lootChest : this.rigs.platformBlock, this.tmpModel, false, null, true);
        }
      }
      for (let i = 0; i < viewState.units.length; i++) {
        const u = viewState.units[i];
        const rad = u.kind === 1 ? 3.4 : 2.2;
        if (!this.culler.testSphere(u.x, (u.y || 0) + 1.1, u.z, rad, true)) continue;
        this._buildUnitBase(this.tmpModel, u);
        this._drawRigPass(this._unitRig(u.kind), this.tmpModel, false, u, false);
      }
      // 1st-person 3D SCAR-H / M203 helmet-cam viewmodel
      if (viewState.firstPersonCam && !this.dialogueMode && this.rigs.fpsCarbine) {
        const fc = viewState.firstPersonCam;
        let fx = fc.target[0] - fc.eye[0], fy = fc.target[1] - fc.eye[1], fz = fc.target[2] - fc.eye[2];
        const fl = Math.hypot(fx, fy, fz) || 1; fx /= fl; fy /= fl; fz /= fl;
        let rx = fy * fc.up[2] - fz * fc.up[1];
        let ry = fz * fc.up[0] - fx * fc.up[2];
        let rz = fx * fc.up[1] - fy * fc.up[0];
        const rl = Math.hypot(rx, ry, rz) || 1; rx /= rl; ry /= rl; rz /= rl;
        const ux = ry * fz - rz * fy, uy = rz * fx - rx * fz, uz = rx * fy - ry * fx;
        const bobX = Math.cos(fc.bobPhase) * 0.008;
        const bobY = Math.abs(Math.sin(fc.bobPhase)) * -0.011 - (fc.reloading ? 0.14 : 0);
        const fwdOff = 0.44 - fc.recoil * 0.065;
        const aim = fc.aim || 0; // down the sights the gun slides to the middle and out of the way
        const sideOff = (0.27 + bobX) * (1 - aim);
        const upOff = -0.25 + bobY * (1 - aim * 0.7) - aim * 0.03;
        const m = this.tmpModel;
        // Align +X barrel downrange with subtle -0.08 rad inward helmet-cam cant
        const cant = -0.08 * (1 - aim);
        const cc = Math.cos(cant), sc = Math.sin(cant);
        m[0] = fx * cc + rx * sc; m[1] = fy * cc + ry * sc; m[2] = fz * cc + rz * sc; m[3] = 0;
        m[4] = ux;                m[5] = uy;                m[6] = uz;                m[7] = 0;
        m[8] = rx * cc - fx * sc; m[9] = ry * cc - fy * sc; m[10] = rz * cc - fz * sc; m[11] = 0;
        m[12] = fc.eye[0] + fx * fwdOff + rx * sideOff + ux * upOff;
        m[13] = fc.eye[1] + fy * fwdOff + ry * sideOff + uy * upOff;
        m[14] = fc.eye[2] + fz * fwdOff + rz * sideOff + uz * upOff;
        m[15] = 1;
        this._drawRigPass(this.rigs.fpsCarbine, m, false, null, false);
      }
      if (this.pipeline.crowdBenchmarkEnabled) {
        const crowdAgents = this.crowdRenderer.ensureBenchmarkCrowd(200);
        const cr = this.crowdRenderer.renderCrowd({
          agents: crowdAgents,
          timeSec: this.time,
          vp: this.vp,
          camPos: this.camPos,
          lightRig,
          rigsByKind: {
            0: this.rigs.marine,
            2: this.rigs.hellbrute,
            3: this.rigs.goreStalker,
            4: this.rigs.demonWarlock,
          },
          textures: this.textures,
          ormTextures: this.orms,
          defaultOrmTex: this.defaultOrm,
          whiteTex: this.whiteTex,
          culler: this.culler,
        });
        this.pipeline.frameStats.draws += cr.drawCalls;
        this.pipeline.frameStats.tris += cr.triangles;
        this.pipeline.frameStats.instancedUnits = cr.visibleUnits;
      } else {
        this.pipeline.frameStats.instancedUnits = 0;
      }
      this.pipeline.frameStats.culled = this.culler.culled;
      const pCount = viewState.particleSnap ? viewState.particleSnap.count : 0;
      if (pCount > 0) {
        this.pipeline.copySceneDepthForSoftVfx();
      }
      this._renderBattleVfx(vdt, viewState, lightRig, flatB, flatBC);
    }

    // 3. Bloom + Selected Shader & Blood 3D LUT Post-Process Composite
    this.pipeline.endScenePass(this.canvas.width, this.canvas.height, this.time, rawDtMs);

    // 4. 2D Tactical Overlay
    this._renderOverlay(vdt, viewState, isTurntable);
  }

  _renderBattleVfx(vdt, viewState, lightRig, flatBraziers, flatBrazierCols) {
    const gl = this.gl;
    let dn = 0;
    const pushD = (x, y, z, r, cr, cg, cb, ca, kind) => {
      if (dn >= this.maxDisc) return;
      const o = dn * 4;
      this.discPR[o] = x; this.discPR[o+1] = y + dn * 0.0005; this.discPR[o+2] = z; this.discPR[o+3] = r;
      this.discCol[o] = cr; this.discCol[o+1] = cg; this.discCol[o+2] = cb; this.discCol[o+3] = ca;
      this.discKind[dn] = kind;
      dn++;
    };
    for (let i = this.decals.length - 1; i >= 0; i--) {
      const dc = this.decals[i];
      dc.life -= vdt;
      if (dc.life <= 0) {
        this.decals[i] = this.decals[this.decals.length - 1];
        this.decals.pop();
        continue;
      }
      pushD(dc.x, dc.y, dc.z, dc.r, dc.col[0], dc.col[1], dc.col[2], Math.min(1, dc.life / 1.5) * 0.88, dc.kind);
    }
    for (let i = 0; i < viewState.units.length; i++) {
      const u = viewState.units[i];
      if (!u.alive) continue;
      const uy = u.y || 0;
      const ringR = u.kind === 1 ? 2.55 : (u.kind === 2 ? 1.55 : 1.18);
      if (u.selected) pushD(u.x, uy + 0.06, u.z, ringR, 0.25, 1.0, 0.56, 0.94, 2);
      else if (u.team === 1 && u.id === viewState.focusIdx) pushD(u.x, uy + 0.07, u.z, ringR + 0.16 + Math.sin(this.time*11)*0.1, 1.0, 0.22, 0.14, 0.96, 2);
      if (u.animState === 5) pushD(u.x, uy + 0.08, u.z, ringR * 0.9, 1.0, 0.84, 0.25, 0.72, 1);
    }
    if (viewState.airstrikeMarker) {
      const m = viewState.airstrikeMarker;
      pushD(m.x, 0.08, m.z, m.r * (0.88 + 0.12 * Math.sin(this.time * 18)), 1.0, 0.32, 0.12, 0.92, 2);
    }
    for (let i = 0; i < viewState.orderPings.length; i++) {
      const p = viewState.orderPings[i];
      const t = 1 - p.life / p.maxLife;
      pushD(p.x, 0.07, p.z, 0.55 + t * 1.45, p.col[0], p.col[1], p.col[2], (1 - t) * 0.95, 1);
    }
    const guide = viewState.guide;
    if (guide) {
      for (let i = 0; i < guide.cells.length; i++) {
        const c = guide.cells[i];
        pushD(c.x, c.y, c.z, c.r, c.col[0], c.col[1], c.col[2], 0.95, 1);
      }
    }

    gl.enable(gl.BLEND);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    if (dn > 0) {
      gl.enable(gl.POLYGON_OFFSET_FILL);
      gl.polygonOffset(-2.0, -4.0);
      gl.useProgram(this.progDisc);
      gl.uniformMatrix4fv(this.uDiscVP, false, this.vp);
      gl.bindVertexArray(this.discVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.bDiscPR); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.discPR, 0, dn * 4);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.bDiscCol); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.discCol, 0, dn * 4);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.bDiscKind); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.discKind, 0, dn);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, dn);
      gl.disable(gl.POLYGON_OFFSET_FILL);
      this.pipeline.recordDraw(dn * 2);
    }

    // 2. ZERO-GC BLOODLANG 8K SOFT-PARTICLE UBER-PASS
    const pSnap = viewState.particleSnap;
    const pCount = pSnap ? pSnap.count : 0;
    this.pipeline.frameStats.particles = pCount;
    if (pCount > 0) {
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.useProgram(this.progPart);
      gl.uniformMatrix4fv(this.uPart.uVP, false, this.vp);
      gl.uniform3f(this.uPart.uR, this.view[0], this.view[4], this.view[8]);
      gl.uniform3f(this.uPart.uU, this.view[1], this.view[5], this.view[9]);
      gl.uniform1i(this.uPart.uVfxNoise, 0);
      gl.uniform1i(this.uPart.uSceneDepth, 1);
      gl.uniform2f(this.uPart.uSceneRes, this.pipeline.sceneW, this.pipeline.sceneH);
      gl.uniform2f(this.uPart.uNearFar, this.pipeline.nearPlane, this.pipeline.farPlane);
      gl.uniform1f(this.uPart.uTime, this.time);
      gl.uniform3fv(this.uPart.uCamPos, this.camPos);
      gl.uniform3fv(this.uPart.uSunDir, lightRig.sunDir);
      gl.uniform3fv(this.uPart.uSunCol, lightRig.sunCol);
      gl.uniform3fv(this.uPart.uFogCol, lightRig.fogCol);
      gl.uniform3fv(this.uPart.uBrazierPos, flatBraziers);
      gl.uniform3fv(this.uPart.uBrazierCol, flatBrazierCols);
      gl.uniform1f(this.uPart.uFireInt, viewState.sliceId === 0 ? lightRig.fireInt : lightRig.fireInt * 0.72);
      if (this.dynLight.life > 0) {
        const k = this.dynLight.life / Math.max(0.01, this.dynLight.maxLife);
        gl.uniform4f(this.uPart.uDynLightPos, this.dynLight.x, this.dynLight.y, this.dynLight.z, this.dynLight.r);
        gl.uniform3f(this.uPart.uDynLightCol, this.dynLight.cr * k, this.dynLight.cg * k, this.dynLight.cb * k);
      } else {
        gl.uniform4f(this.uPart.uDynLightPos, 0, 0, 0, 0);
      }

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.vfxNoiseTex);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.pipeline.sceneDepthCopyTex);

      gl.bindVertexArray(this.partVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.bUberPart);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, pSnap.buf);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, pCount);
      this.pipeline.recordDraw(pCount * 2);
    }

    // 3. Additive Tracers, 90mm Shells & Marine AN/PEQ Red Laser Sights (Zero-GC element writes + offset/len bufferSubData)
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    let bn = 0;
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const tr = this.tracers[i];
      tr.life -= vdt;
      if (tr.life <= 0) {
        this.tracers[i] = this.tracers[this.tracers.length - 1];
        this.tracers.pop();
        continue;
      }
      if (bn < this.maxBeam) {
        const o = bn * 4;
        this.beamA[o] = tr.x0; this.beamA[o+1] = tr.y0; this.beamA[o+2] = tr.z0; this.beamA[o+3] = tr.w;
        this.beamB[o] = tr.x1; this.beamB[o+1] = tr.y1; this.beamB[o+2] = tr.z1; this.beamB[o+3] = Math.max(0, tr.life / tr.maxLife);
        this.beamCol[o] = tr.col[0]; this.beamCol[o+1] = tr.col[1]; this.beamCol[o+2] = tr.col[2]; this.beamCol[o+3] = 1;
        bn++;
      }
    }
    for (let i = 0; i < viewState.projectiles.length; i++) {
      if (bn >= this.maxBeam) break;
      const pr = viewState.projectiles[i];
      const o = bn * 4;
      this.beamA[o] = pr.x - pr.vx * 0.045; this.beamA[o+1] = pr.y - pr.vy * 0.045; this.beamA[o+2] = pr.z - pr.vz * 0.045; this.beamA[o+3] = pr.kind === 1 ? 0.26 : 0.19;
      this.beamB[o] = pr.x; this.beamB[o+1] = pr.y; this.beamB[o+2] = pr.z; this.beamB[o+3] = 1.0;
      this.beamCol[o] = 1.0; this.beamCol[o+1] = pr.kind === 1 ? 0.65 : 0.78; this.beamCol[o+2] = 0.24; this.beamCol[o+3] = 1;
      bn++;
    }
    for (let i = 0; i < viewState.lasers.length; i++) {
      if (bn >= this.maxBeam) break;
      const ls = viewState.lasers[i];
      const o = bn * 4;
      this.beamA[o] = ls.x0; this.beamA[o+1] = ls.y0; this.beamA[o+2] = ls.z0; this.beamA[o+3] = 0.022;
      this.beamB[o] = ls.x1; this.beamB[o+1] = ls.y1; this.beamB[o+2] = ls.z1; this.beamB[o+3] = 0.42;
      this.beamCol[o] = 1.0; this.beamCol[o+1] = 0.14; this.beamCol[o+2] = 0.10; this.beamCol[o+3] = 1;
      bn++;
    }
    this._drawBeams(bn, 0);

    // Level guides keep their colour, so red still means blocked on a bright road
    if (guide) {
      bn = 0;
      for (let i = 0; i < guide.lines.length && bn < this.maxBeam; i++) {
        const l = guide.lines[i];
        if (!l.on) continue;
        const o = bn * 4;
        this.beamA[o] = l.x0; this.beamA[o+1] = l.y0; this.beamA[o+2] = l.z0; this.beamA[o+3] = l.w;
        this.beamB[o] = l.x1; this.beamB[o+1] = l.y1; this.beamB[o+2] = l.z1; this.beamB[o+3] = 1;
        this.beamCol[o] = l.col[0]; this.beamCol[o+1] = l.col[1]; this.beamCol[o+2] = l.col[2]; this.beamCol[o+3] = 1;
        bn++;
      }
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      this._drawBeams(bn, 1);
    }

    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  }

  _drawBeams(bn, flat) {
    const gl = this.gl;
    if (bn < 1) return;
    gl.useProgram(this.progBeam);
    gl.uniformMatrix4fv(this.uBeamVP, false, this.vp);
    gl.uniform3fv(this.uBeamCam, this.camPos);
    gl.uniform1f(this.uBeamFlat, flat);
    gl.bindVertexArray(this.beamVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bBeamA);   gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.beamA, 0, bn * 4);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bBeamB);   gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.beamB, 0, bn * 4);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.bBeamCol); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.beamCol, 0, bn * 4);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, bn);
    this.pipeline.recordDraw(bn * 2);
  }

  _renderOverlay(dt, viewState, isTurntable) {
    const ctx = this.octx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.cssW, this.cssH);
    if (isTurntable || this.dialogueMode) return;

    for (let i = 0; i < viewState.units.length; i++) {
      const u = viewState.units[i];
      if (!u.alive) continue;
      const topY = (u.y || 0) + (u.kind === 1 ? 2.45 : (u.kind === 5 ? 3.55 : (u.kind === 2 ? 2.85 : 2.25)));
      const p = projectInto(this.projPtScratch, this.vp, u.x, topY, u.z, this.cssW, this.cssH);
      if (!p) continue;
      const bw = u.kind === 1 ? 66 : (u.kind === 5 ? 74 : (u.kind === 2 ? 52 : 42));
      const bh = u.kind === 1 || u.kind === 5 ? 7 : 5.5;
      const pct = Math.max(0, Math.min(1, u.hp / Math.max(1, u.maxHp)));
      ctx.fillStyle = 'rgba(10,12,18,0.88)';
      ctx.fillRect(p.x - bw/2 - 1, p.y - bh/2 - 1, bw + 2, bh + 2);
      ctx.fillStyle = u.team === 0 ? (u.selected ? '#4ade80' : '#38bdf8') : '#ef4444';
      ctx.fillRect(p.x - bw/2, p.y - bh/2, bw * pct, bh);
      ctx.strokeStyle = u.selected ? '#bbf7d0' : 'rgba(200,210,220,0.55)';
      ctx.lineWidth = 1;
      ctx.strokeRect(p.x - bw/2 - 1, p.y - bh/2 - 1, bw + 2, bh + 2);

      if (u.animState === 5) {
        ctx.font = '700 10px "Chakra Petch", system-ui';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#fde047';
        ctx.fillText('SUPPRESSED', p.x, p.y - 10);
      }
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const pop = this.popups[i];
      pop.life -= dt;
      if (pop.life <= 0) {
        this.popups[i] = this.popups[this.popups.length - 1];
        this.popups.pop();
        continue;
      }
      const t = 1 - pop.life / pop.maxLife;
      const p = projectInto(this.projPtScratch, this.vp, pop.x, pop.y + t * 1.45, pop.z, this.cssW, this.cssH);
      if (!p) continue;
      ctx.globalAlpha = Math.max(0, 1 - t*t);
      ctx.font = `700 ${pop.text.length > 5 ? 16 : 14}px "Chakra Petch", system-ui`;
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = '#090b12';
      ctx.strokeText(pop.text, p.x, p.y);
      ctx.fillStyle = pop.col;
      ctx.fillText(pop.text, p.x, p.y);
    }
    ctx.globalAlpha = 1;

    if (viewState.box) {
      const { x0, y0, x1, y1 } = viewState.box;
      const x = Math.min(x0, x1), y = Math.min(y0, y1);
      const w = Math.abs(x1 - x0), h = Math.abs(y1 - y0);
      if (w > 4 || h > 4) {
        ctx.fillStyle = 'rgba(74, 222, 128, 0.14)';
        ctx.fillRect(x, y, w, h);
        ctx.strokeStyle = '#4ade80';
        ctx.lineWidth = 2;
        ctx.strokeRect(x, y, w, h);
      }
    }

    // 1st-Person Dynamic Spread Tactical Crosshair & Hitmarker (`ArteryFpsLoop`)
    if (viewState.firstPersonCam) {
      const fc = viewState.firstPersonCam;
      const cx = Math.round(this.cssW * 0.5);
      const cy = Math.round(this.cssH * 0.5);
      const gap = fc.spreadPx || 12;
      const arm = 9;
      ctx.lineCap = 'square';
      for (const [lw, col] of [[3.5, 'rgba(5, 8, 12, 0.92)'], [1.8, '#a3e635']]) {
        ctx.strokeStyle = col;
        ctx.lineWidth = lw;
        ctx.beginPath();
        ctx.moveTo(cx - gap - arm, cy); ctx.lineTo(cx - gap, cy);
        ctx.moveTo(cx + gap, cy);       ctx.lineTo(cx + gap + arm, cy);
        ctx.moveTo(cx, cy - gap - arm); ctx.lineTo(cx, cy - gap);
        ctx.moveTo(cx, cy + gap);       ctx.lineTo(cx, cy + gap + arm);
        ctx.stroke();
      }
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(cx - 1.5, cy - 1.5, 3, 3);
      if (fc.hitMarker > 0.02) {
        ctx.strokeStyle = fc.hitMarker > 0.75 ? '#fde047' : '#f87171';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(cx - 11, cy - 11); ctx.lineTo(cx - 4, cy - 4);
        ctx.moveTo(cx + 11, cy - 11); ctx.lineTo(cx + 4, cy - 4);
        ctx.moveTo(cx - 11, cy + 11); ctx.lineTo(cx - 4, cy + 4);
        ctx.moveTo(cx + 11, cy + 11); ctx.lineTo(cx + 4, cy + 4);
        ctx.stroke();
      }
    }

    // Diegetic Delayed-Trauma Armor Bar & Juice Telemetry Strip (`ArteryJuiceDirector`)
    if (viewState.loopHud) {
      const lh = viewState.loopHud;
      const bx = 14, by = this.cssW < 900 ? 104 : 66;
      const bw = 186, bh = 12;
      ctx.fillStyle = 'rgba(9, 13, 18, 0.88)';
      ctx.fillRect(bx - 2, by - 2, bw + 4, bh + 22);
      ctx.strokeStyle = 'rgba(163, 230, 53, 0.55)';
      ctx.lineWidth = 1.2;
      ctx.strokeRect(bx - 2, by - 2, bw + 4, bh + 22);
      // White-hot delayed trauma drain bar underneath crisp green HP bar
      ctx.fillStyle = '#fde047';
      ctx.fillRect(bx, by, bw * Math.max(0, Math.min(1, lh.delayedHpPct)), bh);
      ctx.fillStyle = lh.hpPct > 0.35 ? '#4ade80' : '#ef4444';
      ctx.fillRect(bx, by, bw * Math.max(0, Math.min(1, lh.hpPct)), bh);
      ctx.font = '700 10.5px "Chakra Petch", system-ui';
      ctx.textAlign = 'left';
      ctx.fillStyle = '#e2e8f0';
      ctx.fillText(lh.badgeText || '', bx + 3, by + bh + 11);
    }
  }
}
