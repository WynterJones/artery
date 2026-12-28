// Artery Engine — WebGL2 Multi-Pass 3D Renderer
// Supports:
//   - Multiple Vertical Slices (Slice 01 Overpass Bridge + Slice 02 Blood-Extruded Iron Canyon)
//   - 360° 3D Model Turntable Stage + Barycentric GPU Wireframe / Normal / Clay Sculpt Inspection
//   - Dynamic Lighting Rigs + 2048x2048 PCF Directional Shadows + Continuous GPU Vertex Skinning
//   - ArteryPipelineManager (10 Shaders + Blood 16x16x16 3D .cube LUTs + Quarter-Res Halation Bloom)

import { loadRiggedGlb, placeWeaponGroups } from './glb-rig.js';
import { ArteryPipelineManager } from './pipelines.js';

const BARREL_FIRES = [
  [-7.5, 1.55, -5.8], [7.5, 1.55, -5.8], [-7.5, 1.55, 5.8], [7.5, 1.55, 5.8],
];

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
function m4Look(o, eye, ctr, up) {
  let zx=eye[0]-ctr[0], zy=eye[1]-ctr[1], zz=eye[2]-ctr[2];
  let zl=Math.hypot(zx,zy,zz)||1; zx/=zl; zy/=zl; zz/=zl;
  let xx=up[1]*zz-up[2]*zy, xy=up[2]*zx-up[0]*zz, xz=up[0]*zy-up[1]*zx;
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

function project(vp, x, y, z, w, h) {
  const cx=vp[0]*x+vp[4]*y+vp[8]*z+vp[12], cy=vp[1]*x+vp[5]*y+vp[9]*z+vp[13], cw=vp[3]*x+vp[7]*y+vp[11]*z+vp[15];
  if (cw <= 0.1) return null;
  return { x: (cx/cw*0.5+0.5)*w, y: (1-(cy/cw*0.5+0.5))*h };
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

const SKIN_GLSL = `
uniform int uRigType;      // 0=static, 1=Marine, 2=Hellbrute, 3=Tank, 4=Marine Assault Rifle, 5=Hellbrute Great-Axe
uniform int uAnimState;    // 0=idle, 1=run, 2=attack, 3=ability, 4=hit, 5=stun, 6=dead
uniform float uAnimT;
uniform float uPhase;
uniform float uTurretDelta;
uniform float uRecoil;

vec3 rotZ(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(v.x * c - v.y * s, v.x * s + v.y * c, v.z); }
vec3 rotYLocal(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(v.x * c - v.z * s, v.y, v.x * s + v.z * c); }

void evalHellbrutePose(out float swingR, out float swingL, out float yawIn, out float torsoPitch, out float torsoTwist) {
  swingR = 0.62 + sin(uPhase * 0.5) * 0.06;
  swingL = 0.28 - sin(uPhase * 0.5) * 0.06;
  yawIn = 0.42;
  torsoPitch = -0.08;
  torsoTwist = 0.0;
  if (uAnimState == 1) {
    torsoPitch = -0.20;
    swingR = 0.72 - sin(uPhase) * 0.26;
    swingL = 0.42 + sin(uPhase) * 0.46;
    torsoTwist = sin(uPhase) * 0.14;
  } else if (uAnimState == 2) {
    if (uAnimT < 0.34) {
      float e = uAnimT / 0.34;
      swingR = mix(0.62, 1.78, e); swingL = mix(0.32, 1.05, e); yawIn = mix(0.42, 0.26, e);
      torsoPitch = mix(-0.08, 0.18, e); torsoTwist = -0.42 * e;
    } else if (uAnimT < 0.54) {
      float e = (uAnimT - 0.34) / 0.20;
      swingR = mix(1.78, 0.38, e); swingL = mix(1.05, 0.32, e); yawIn = mix(0.26, 0.84, e);
      torsoPitch = mix(0.18, -0.36, e); torsoTwist = mix(-0.42, 0.52, e);
    } else {
      float e = (uAnimT - 0.54) / 0.46;
      swingR = mix(0.38, 0.62, e); swingL = mix(0.32, 0.28, e); yawIn = mix(0.84, 0.42, e);
      torsoPitch = mix(-0.36, -0.08, e); torsoTwist = mix(0.52, 0.0, e);
    }
  } else if (uAnimState == 4 || uAnimState == 5) {
    float f = (uAnimState == 4) ? (1.0 - uAnimT) : (0.6 + 0.4 * sin(uPhase * 3.0));
    torsoPitch = 0.24 * f; swingR = 0.38; swingL = 0.18;
  }
}

void skinVertex(vec3 inP, vec3 inN, out vec3 p, out vec3 n) {
  p = inP; n = inN;
  if (uRigType == 0) return;

  if (uRigType == 3) {
    float wTurret = max(smoothstep(1.03, 1.14, inP.y), smoothstep(1.66, 1.82, inP.x));
    if (uRecoil > 0.001) {
      float rock = uRecoil * 0.075;
      vec3 hp = vec3(0.0, 0.45, 0.0);
      p = hp + rotZ(p - hp, rock); n = rotZ(n, rock);
    }
    if (wTurret > 0.001) {
      float wBarrel = smoothstep(0.55, 0.85, inP.x) * smoothstep(1.06, 1.16, inP.y) * (1.0 - smoothstep(0.22, 0.36, abs(inP.z)));
      p.x -= uRecoil * 0.36 * wBarrel;
      vec3 piv = vec3(-0.35, 1.10, 0.0);
      float ang = uTurretDelta * wTurret;
      p = piv + rotYLocal(p - piv, ang); n = rotYLocal(n, ang);
    }
    return;
  }

  if (uRigType == 4) {
    float breath = sin(uPhase * 0.35) * 0.022;
    float runBob = (uAnimState == 1) ? (-0.07 + sin(uPhase * 2.0) * 0.045) : 0.0;
    p.x -= uRecoil * 0.11;
    vec3 sh = vec3(0.18, 1.18, 0.16);
    float pitch = breath + runBob + uRecoil * 0.11 + ((uAnimState == 3) ? 0.32 * sin(uAnimT * 3.14159) : 0.0);
    p = sh + rotZ(p - sh, pitch); n = rotZ(n, pitch);
    float torsoLean = ((uAnimState == 1) ? -0.12 : ((uAnimState == 4) ? 0.24 * (1.0 - uAnimT) : -0.04)) + uRecoil * 0.08;
    vec3 waist = vec3(0.0, 0.90, 0.0);
    p = waist + rotZ(p - waist, torsoLean); n = rotZ(n, torsoLean);
    return;
  }

  if (uRigType == 5) {
    float swingR, swingL, yawIn, torsoPitch, torsoTwist;
    evalHellbrutePose(swingR, swingL, yawIn, torsoPitch, torsoTwist);
    vec3 waist = vec3(0.0, 1.04, 0.0);
    vec3 q = rotYLocal(rotZ(p - waist, torsoPitch), torsoTwist);
    p = waist + q; n = rotYLocal(rotZ(n, torsoPitch), torsoTwist);
    vec3 shR = vec3(0.0, 1.66, 0.42);
    vec3 qr = rotYLocal(rotZ(p - shR, swingR), -yawIn);
    p = shR + qr; n = rotYLocal(rotZ(n, swingR), -yawIn);
    return;
  }

  if (uRigType == 1) {
    float wLeg = smoothstep(0.92, 0.76, inP.y);
    float sideL = smoothstep(-0.01, -0.06, inP.z);
    float sideR = smoothstep(0.01, 0.06, inP.z);
    float stride = (uAnimState == 1) ? sin(uPhase) * 0.58 : ((uAnimState == 2) ? -0.10 : 0.0);
    float legAng = (sideL * stride - sideR * stride) * wLeg;
    if (abs(legAng) > 0.001) {
      vec3 hip = vec3(0.0, 0.88, (inP.z < 0.0) ? -0.13 : 0.13);
      p = hip + rotZ(p - hip, legAng); n = rotZ(n, legAng);
      float wKnee = smoothstep(0.48, 0.34, inP.y) * max(0.0, legAng);
      if (wKnee > 0.001) {
        vec3 knee = vec3(0.12, 0.45, hip.z);
        p = knee + rotZ(p - knee, -wKnee * 0.75); n = rotZ(n, -wKnee * 0.75);
      }
    }
    float wUpper = smoothstep(0.84, 1.04, inP.y);
    float torsoLean = ((uAnimState == 1) ? -0.12 : ((uAnimState == 4) ? 0.24 * (1.0 - uAnimT) : -0.04)) + uRecoil * 0.08;
    if (wUpper > 0.001) {
      vec3 waist = vec3(0.0, 0.90, 0.0);
      p = waist + rotZ(p - waist, torsoLean * wUpper); n = rotZ(n, torsoLean * wUpper);
    }
    float wArmBand = smoothstep(0.52, 0.68, inP.y) * (1.0 - smoothstep(1.42, 1.62, inP.y));
    float wArmL = wArmBand * smoothstep(-0.16, -0.33, inP.z);
    float wArmR = wArmBand * smoothstep(0.16, 0.33, inP.z);
    float wForeL = wArmBand * smoothstep(-0.34, -0.56, inP.z);
    float wForeR = wArmBand * smoothstep(0.34, 0.56, inP.z);
    float aimBob = sin(uPhase * 0.35) * 0.022 + ((uAnimState == 1) ? sin(uPhase * 2.0) * 0.045 - 0.07 : 0.0);
    float throwAdd = (uAnimState == 3) ? sin(uAnimT * 3.14159) * 0.75 : 0.0;
    if (wArmL > 0.001) {
      vec3 shL = vec3(0.0, 1.36, -0.22);
      float pitchL = (0.96 + aimBob + uRecoil * 0.14) * wArmL;
      float yawL = 0.72 * wArmL;
      p = shL + rotYLocal(rotZ(p - shL, pitchL), yawL) + vec3(0.22 - uRecoil * 0.08, -0.10, 0.30) * wForeL;
      n = rotYLocal(rotZ(n, pitchL), yawL);
    }
    if (wArmR > 0.001) {
      vec3 shR = vec3(0.0, 1.36, 0.22);
      float pitchR = (0.72 + aimBob + uRecoil * 0.14 + throwAdd) * wArmR;
      float yawR = -0.58 * wArmR;
      p = shR + rotYLocal(rotZ(p - shR, pitchR), yawR) + vec3(-0.07 - uRecoil * 0.08, -0.05, -0.21) * wForeR;
      n = rotYLocal(rotZ(n, pitchR), yawR);
    }
    return;
  }

  if (uRigType == 2) {
    float wLeg = smoothstep(1.06, 0.86, inP.y);
    float sideL = smoothstep(-0.02, -0.10, inP.z);
    float sideR = smoothstep(0.02, 0.10, inP.z);
    float stride = (uAnimState == 1) ? sin(uPhase) * 0.64 : ((uAnimState == 2) ? 0.22 : 0.0);
    float legAng = (sideL * stride - sideR * stride) * wLeg;
    if (abs(legAng) > 0.001) {
      vec3 hip = vec3(0.0, 1.02, (inP.z < 0.0) ? -0.24 : 0.24);
      p = hip + rotZ(p - hip, legAng); n = rotZ(n, legAng);
      float wKnee = smoothstep(0.54, 0.36, inP.y) * max(0.0, legAng);
      if (wKnee > 0.001) {
        vec3 knee = vec3(0.16, 0.48, hip.z);
        p = knee + rotZ(p - knee, -wKnee * 0.72); n = rotZ(n, -wKnee * 0.72);
      }
    }
    float swingR, swingL, yawIn, torsoPitch, torsoTwist;
    evalHellbrutePose(swingR, swingL, yawIn, torsoPitch, torsoTwist);
    float wUpper = smoothstep(0.98, 1.24, inP.y);
    if (wUpper > 0.001) {
      vec3 waist = vec3(0.0, 1.04, 0.0);
      p = waist + rotYLocal(rotZ(p - waist, torsoPitch * wUpper), torsoTwist * wUpper);
      n = rotYLocal(rotZ(n, torsoPitch * wUpper), torsoTwist * wUpper);
    }
    float wArmBand = smoothstep(0.68, 0.96, inP.y) * (1.0 - smoothstep(1.88, 2.08, inP.y));
    float wArmL = wArmBand * smoothstep(-0.34, -0.48, inP.z);
    float wArmR = wArmBand * smoothstep(0.34, 0.48, inP.z);
    if (wArmL > 0.001) {
      vec3 shL = vec3(0.0, 1.66, -0.42);
      p = shL + rotYLocal(rotZ(p - shL, swingL * wArmL), yawIn * wArmL);
      n = rotYLocal(rotZ(n, swingL * wArmL), yawIn * wArmL);
    }
    if (wArmR > 0.001) {
      vec3 shR = vec3(0.0, 1.66, 0.42);
      p = shR + rotYLocal(rotZ(p - shR, swingR * wArmR), -yawIn * wArmR);
      n = rotYLocal(rotZ(n, swingR * wArmR), -yawIn * wArmR);
    }
  }
}
`;

const SHAD_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNorm;
uniform mat4 uLightVP;
uniform mat4 uModel;
${SKIN_GLSL}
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

const MAIN_VS = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNorm;
layout(location=2) in vec2 aUv;
layout(location=3) in vec3 aBary;

uniform mat4 uVP;
uniform mat4 uLightVP;
uniform mat4 uModel;
uniform float uVertexSnap;
${SKIN_GLSL}

out vec3 vWorldPos;
out vec3 vNorm;
out vec2 vUv;
out vec4 vShadowCoord;
out vec3 vBary;

void main() {
  vec3 sp, sn;
  skinVertex(aPos, aNorm, sp, sn);
  vec4 wp = uModel * vec4(sp, 1.0);
  vWorldPos = wp.xyz;
  vNorm = normalize(mat3(uModel) * sn);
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
in vec3 vWorldPos;
in vec3 vNorm;
in vec2 vUv;
in vec4 vShadowCoord;
in vec3 vBary;

uniform sampler2D uAlbedo;
uniform sampler2D uNormalMap;
uniform sampler2D uShadowMap;
uniform float uUseTex;
uniform float uNormalStrength;
uniform vec3 uBaseCol;
uniform float uMetallic;
uniform float uRoughness;
uniform float uEmissive;
uniform float uDemonGlow;
uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform vec3 uFogCol;
uniform float uFireInt;
uniform float uTime;
uniform float uFlash;
uniform vec3 uBrazierPos[4];
uniform float uBrazierFlicker;
uniform vec4 uDynLightPos;
uniform vec3 uDynLightCol;
uniform float uToonBands;
uniform float uRimBoost;
uniform int uMeshDebug; // 0=TexturedLit, 1=WireframeOverlay, 2=WorldNormals, 3=ClaySculpt

out vec4 fragColor;

vec3 perturbNormal(vec3 N, vec3 p, vec2 uv, vec3 mapN) {
  vec3 dp1 = dFdx(p); vec3 dp2 = dFdy(p);
  vec2 duv1 = dFdx(uv); vec2 duv2 = dFdy(uv);
  vec3 dp2perp = cross(dp2, N); vec3 dp1perp = cross(N, dp1);
  vec3 T = dp2perp * duv1.x + dp1perp * duv2.x;
  vec3 B = dp2perp * duv1.y + dp1perp * duv2.y;
  float invmax = inversesqrt(max(dot(T, T), dot(B, B)) + 1e-6);
  mat3 TBN = mat3(T * invmax, B * invmax, N);
  return normalize(TBN * normalize(vec3(mapN.xy * uNormalStrength, mapN.z)));
}

float calcShadow(vec4 sc, float ndl) {
  vec3 proj = sc.xyz / sc.w * 0.5 + 0.5;
  if (proj.x < 0.0 || proj.x > 1.0 || proj.y < 0.0 || proj.y > 1.0 || proj.z > 1.0) return 1.0;
  float bias = max(0.0028 * (1.0 - ndl), 0.0011);
  float sh = 0.0;
  vec2 texel = vec2(1.0 / 2048.0);
  for (int x = -1; x <= 1; x++)
    for (int y = -1; y <= 1; y++)
      sh += (proj.z - bias <= texture(uShadowMap, proj.xy + vec2(x, y) * texel).r) ? 1.0 : 0.0;
  return sh / 9.0;
}

void main() {
  vec3 N = normalize(vNorm);
  if (uMeshDebug == 2) {
    fragColor = vec4(N * 0.5 + 0.5, 1.0);
    return;
  }

  vec3 albedo = (uMeshDebug == 3) ? vec3(0.66, 0.64, 0.60) : uBaseCol;
  vec3 rawTex = vec3(1.0);
  if (uUseTex > 0.5 && uMeshDebug != 3) {
    rawTex = texture(uAlbedo, vUv).rgb;
    albedo *= pow(rawTex, vec3(1.06));
    vec3 nm = texture(uNormalMap, vUv).xyz * 2.0 - 1.0;
    N = perturbNormal(N, vWorldPos, vUv, nm);
  }

  vec3 V = normalize(uCamPos - vWorldPos);
  vec3 L = normalize(uSunDir);
  float ndl = max(dot(N, L), 0.0);
  float shadow = calcShadow(vShadowCoord, ndl);

  float heightAO = smoothstep(-5.5, 0.25, vWorldPos.y);
  vec3 ambSky = mix(vec3(0.18, 0.16, 0.17), vec3(0.32, 0.38, 0.50), N.y * 0.5 + 0.5);
  vec3 color = albedo * ambSky * mix(0.62, 1.0, heightAO) * 1.08;

  vec3 H = normalize(L + V);
  float specPow = mix(84.0, 11.0, uRoughness);
  float rawSpec = pow(max(dot(N, H), 0.0), specPow) * mix(0.22, 1.28, uMetallic);
  float lit = ndl * (0.18 + 0.82 * shadow);
  float spec = rawSpec * (0.18 + 0.82 * shadow);
  if (uToonBands > 1.5) {
    lit = floor(lit * uToonBands + 0.32) / uToonBands;
    spec = step(0.38, spec) * 0.85;
  }
  vec3 specCol = mix(vec3(1.0, 0.93, 0.80), albedo, uMetallic * 0.55);
  color += albedo * lit * uSunCol + specCol * spec * uSunCol * 0.68;

  if (uFireInt > 0.01) {
    for (int i = 0; i < 4; i++) {
      vec3 lp = uBrazierPos[i] - vWorldPos;
      float d = length(lp);
      if (d < 12.5) {
        vec3 pl = lp / max(d, 0.001);
        float att = pow(1.0 - d / 12.5, 1.8) * (1.28 + 0.22 * sin(uTime * 11.0 + float(i) * 2.1 + uBrazierFlicker));
        float pndl = max(dot(N, pl), 0.0);
        float pspec = pow(max(dot(N, normalize(pl + V)), 0.0), 22.0) * (0.25 + uMetallic * 0.75);
        vec3 fire = vec3(1.0, 0.45, 0.12);
        color += (albedo * pndl + fire * pspec * 0.55) * fire * att * uFireInt;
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

  float rim = pow(1.0 - max(dot(N, V), 0.0), 2.8);
  if (uToonBands > 1.5) rim = step(0.42, rim) * 0.78;
  vec3 rimTint = (uDemonGlow > 0.5) ? vec3(1.0, 0.36, 0.12) : vec3(0.78, 0.86, 0.98);
  color += mix(rimTint, vec3(1.0, 0.68, 0.34), max(0.0, dot(-L, V) * 0.5 + 0.5)) * rim * (0.30 + uMetallic * 0.20) * uRimBoost;

  if (uDemonGlow > 0.5 && uMeshDebug != 3) {
    float magma = smoothstep(0.035, 0.13, rawTex.r - max(rawTex.g, rawTex.b) * 1.15);
    color += vec3(1.0, 0.32, 0.06) * magma * (0.85 + 0.35 * sin(uTime * 5.5 + vWorldPos.y * 3.0)) * 1.85;
  }

  if (uEmissive > 0.05 && uMeshDebug != 3) {
    float pulse = 1.0 + 0.16 * sin(uTime * 5.2 + vWorldPos.x * 0.7);
    color = mix(color, uBaseCol * 1.55 * pulse, clamp(uEmissive * 0.82, 0.0, 1.0));
  }

  color += vec3(1.0, 0.62, 0.22) * clamp(uFlash, 0.0, 1.0) * (0.20 + 0.75 * rim);

  float dist = length(uCamPos - vWorldPos);
  color = mix(color, uFogCol, smoothstep(28.0, 92.0, dist) * 0.65);

  color = color / (color + vec3(0.68)) * 1.46;
  color = pow(max(color, 0.0), vec3(0.94));

  // Anti-aliased GPU Barycentric Wireframe Overlay (Models Pipeline Inspection)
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
const SKY_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform float uTime;
uniform float uAspect;
uniform vec3 uSkyTop;
uniform vec3 uSkyHor;
out vec4 fragColor;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y);
}
float fbm(vec2 p) { return noise(p)*0.55 + noise(p*2.1+1.7)*0.28 + noise(p*4.3-0.9)*0.17; }

void main() {
  float y = vUv.y;
  vec3 mid = mix(uSkyHor, uSkyTop, 0.55);
  vec3 abyss = uSkyTop * 0.65;
  vec3 col = y > 0.52
    ? mix(mid, uSkyTop, clamp((y-0.52)/0.48, 0.0, 1.0))
    : y > 0.26
      ? mix(uSkyHor, mid, clamp((y-0.26)/0.26, 0.0, 1.0))
      : mix(abyss, uSkyHor, clamp(y/0.26, 0.0, 1.0));

  vec2 sun = vec2(0.22, 0.58);
  float d = length((vUv - sun) * vec2(uAspect, 1.0));
  col += uSkyHor * exp(-d * 3.8) * 0.65;

  float c = fbm(vec2(vUv.x * 4.8 + uTime * 0.014, vUv.y * 5.2));
  float cmask = smoothstep(0.40, 0.78, c);
  float band = smoothstep(0.08, 0.45, y) * smoothstep(0.95, 0.48, y);
  col = mix(col, mix(uSkyTop * 1.1, uSkyHor * 1.15, exp(-d * 2.4)), cmask * band * 0.68);
  fragColor = vec4(col, 1.0);
}
`;

// 1-Shot GPU-Baked 256x256 Seamless Tileable 4-Channel VFX Atlas:
//   R = 4-octave periodic FBM billow cloud density
//   G = 2-octave periodic inverted Worley cellular flame tongue erosion
//   B,A = Analytical X/Y puff surface normal (0.5 + 0.5 * grad) for 3D volumetric smoke lighting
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
uniform vec3 uBrazierPos[4];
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
    float stretch = clamp(1.1 + spd * 0.24, 1.1, 6.4);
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

  // Evaluate point-lights, Mie sun-backlight, and fog per-vertex (4,800x cheaper than per-pixel!)
  vec3 toCam = uCamPos - wp;
  float camDist = length(toCam);
  vec3 viewFwd = toCam / max(camDist, 0.001);
  vec3 L = normalize(uSunDir);
  float sb = max(0.0, dot(-L, viewFwd));
  vSunBack = sb * sb;
  vFogAmt = smoothstep(30.0, 92.0, camDist) * 0.55;

  vec3 ptCol = vec3(0.0);
  if (kind < 1.5 || kind > 4.5) {
    if (uFireInt > 0.01) {
      for (int i = 0; i < 4; i++) {
        vec3 lp = uBrazierPos[i] - wp;
        float d = length(lp);
        if (d < 11.5) {
          float t = 1.0 - d / 11.5;
          ptCol += vec3(1.0, 0.44, 0.11) * (t * t * uFireInt * 0.52);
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
uniform float uTime;
uniform vec3 uR;
uniform vec3 uU;
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform vec3 uFogCol;

out vec4 fragColor;

float linearizeDepth(float zNdc) {
  float z = zNdc * 2.0 - 1.0;
  float n = 0.3, f = 180.0;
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
out vec4 fragColor;
void main() {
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

    this.textures = {};
    this.normals = {};
    this.rigs = {};
    this.ready = false;

    this.time = 0;
    this.trauma = 0;
    this.hitStop = 0;
    this.camTarget = [-1.5, 1.0, 0];
    this.camYaw = -0.06;
    this.camPitch = 0.54;
    this.camDist = 22.0;
    this.camPreset = 'rts';
    this.turntableYaw = 0.5;

    this.dynLight = { x: 0, y: 2, z: 0, r: 0, cr: 1, cg: 0.6, cb: 0.2, life: 0, maxLife: 0.1 };

    this.proj = new Float32Array(16);
    this.view = new Float32Array(16);
    this.vp = new Float32Array(16);
    this.invVp = new Float32Array(16);
    this.lightProj = new Float32Array(16);
    this.lightView = new Float32Array(16);
    this.lightVP = new Float32Array(16);
    this.camPos = new Float32Array(3);
    this.tmpA = new Float32Array(16);
    this.tmpB = new Float32Array(16);
    this.tmpC = new Float32Array(16);
    this.tmpModel = new Float32Array(16);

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

  _initGL() {
    const gl = this.gl;
    this.progShad = link(gl, SHAD_VS, SHAD_FS);
    this.uShad = {};
    for (const k of ['uLightVP','uModel','uRigType','uAnimState','uAnimT','uPhase','uTurretDelta','uRecoil']) {
      this.uShad[k] = gl.getUniformLocation(this.progShad, k);
    }

    this.progMain = link(gl, MAIN_VS, MAIN_FS);
    this.u = {};
    for (const k of [
      'uVP','uLightVP','uModel','uAlbedo','uNormalMap','uShadowMap','uUseTex','uNormalStrength',
      'uBaseCol','uMetallic','uRoughness','uEmissive','uDemonGlow','uCamPos','uSunDir','uSunCol',
      'uFogCol','uFireInt','uTime','uFlash','uBrazierPos','uBrazierFlicker','uDynLightPos','uDynLightCol',
      'uToonBands','uRimBoost','uVertexSnap','uMeshDebug',
      'uRigType','uAnimState','uAnimT','uPhase','uTurretDelta','uRecoil',
    ]) {
      this.u[k] = gl.getUniformLocation(this.progMain, k);
    }

    this.progSky = link(gl, SKY_VS, SKY_FS);
    this.uSkyTime = gl.getUniformLocation(this.progSky, 'uTime');
    this.uSkyAspect = gl.getUniformLocation(this.progSky, 'uAspect');
    this.uSkyTop = gl.getUniformLocation(this.progSky, 'uSkyTop');
    this.uSkyHor = gl.getUniformLocation(this.progSky, 'uSkyHor');
    this.skyVao = gl.createVertexArray();

    this.progPart = link(gl, UBER_PART_VS, UBER_PART_FS);
    this.uPart = {};
    for (const k of [
      'uVP','uR','uU','uVfxNoise','uSceneDepth','uSceneRes','uTime',
      'uCamPos','uSunDir','uSunCol','uFogCol','uBrazierPos','uFireInt','uDynLightPos','uDynLightCol',
    ]) {
      this.uPart[k] = gl.getUniformLocation(this.progPart, k);
    }

    this.progBeam = link(gl, BEAM_VS, BEAM_FS);
    this.uBeamVP = gl.getUniformLocation(this.progBeam, 'uVP');
    this.uBeamCam = gl.getUniformLocation(this.progBeam, 'uCamPos');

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

  async _loadTex(url) {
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
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    return t;
  }

  _uploadGroups(groups) {
    const gl = this.gl;
    return groups.map((g) => {
      const bary = new Float32Array(g.vertexCount * 3);
      for (let i = 0; i < g.vertexCount; i += 3) {
        bary[i*3] = 1; bary[(i+1)*3 + 1] = 1; bary[(i+2)*3 + 2] = 1;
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
      gl.bindVertexArray(null);
      return { bone: g.bone, mat: g.mat, baseCol: g.baseCol, vao, vertexCount: g.vertexCount };
    });
  }

  async loadAll(bloodEngine, onProgress) {
    this.pipeline.uploadBloodLuts(bloodEngine.luts3d);

    const texKeys = [
      ['tex_road',      'military_road'],
      ['tex_wall',      'military_road'],
      ['tex_marine',    'marine_uv'],
      ['tex_hellbrute', 'hellbrute_uv'],
      ['tex_tank',      'tank_armor'],
      ['tex_gunmetal',  'tank_armor'],
      ['tex_barrel',    'tank_armor'],
      ['tex_ember',     'armor_ember'],
    ];
    let done = 0;
    const total = texKeys.length + 6;
    for (const [mat, file] of texKeys) {
      const [alb, nrm] = await Promise.all([
        this._loadTex(`./assets/tex/${file}.jpg`),
        this._loadTex(`./assets/tex/${file}_n.jpg`),
      ]);
      this.textures[mat] = alb;
      this.normals[mat] = nrm;
      done++;
      if (onProgress) onProgress(done / total, `Texture ${file}`);
    }

    const bridgeGrps = await loadRiggedGlb('./assets/models/military_bridge.glb');
    this.rigs.bridge = this._uploadGroups(bridgeGrps);
    done++; if (onProgress) onProgress(done / total, 'Sector 04 Overpass');

    const [marineGrps, rifleRaw] = await Promise.all([
      loadRiggedGlb('./assets/models/marine.glb', { rotateZtoX: true, skipPrefixes: ['weapon__'] }),
      loadRiggedGlb('./assets/models/assault_rifle.glb'),
    ]);
    const rifleGrps = placeWeaponGroups(rifleRaw, { bone: 'rifle', scale: 0.94, rotYRad: -0.20, translate: [0.40, 1.18, 0.13] });
    this.rigs.marine = this._uploadGroups([...marineGrps, ...rifleGrps]);
    this.rigs.rifleOnly = this._uploadGroups(placeWeaponGroups(rifleRaw, { bone: 'root', scale: 1.45, translate: [-0.25, 0.0, 0.0] }));
    done += 2; if (onProgress) onProgress(done / total, 'Armored Marine + SCAR-H');

    const tankGrps = await loadRiggedGlb('./assets/models/tank.glb', { rotateZtoX: true });
    this.rigs.tank = this._uploadGroups(tankGrps);
    done++; if (onProgress) onProgress(done / total, 'M41 Bulldog Tank');

    const [demonGrps, axeRaw] = await Promise.all([
      loadRiggedGlb('./assets/models/hellbrute.glb', { rotateZtoX: true }),
      loadRiggedGlb('./assets/models/hell_cleaver.glb'),
    ]);
    const axeGrps = placeWeaponGroups(axeRaw, { bone: 'axe', scale: 0.96, rotZRad: -0.95, translate: [0.112, 1.046, 1.008] });
    this.rigs.hellbrute = this._uploadGroups([...demonGrps, ...axeGrps]);
    this.rigs.axeOnly = this._uploadGroups(placeWeaponGroups(axeRaw, { bone: 'root', scale: 1.05, translate: [0.0, 0.0, 0.0] }));

    // Build Slice 02 "Iron Canyon Blitz" Jagged Basalt Canyon Walls & Roadway via Blood WASM `earcut_2d` + `extrude_poly_3d`!
    const canyonFloor = bloodEngine.extrudePolygonGroup([-20,-7.5, 20,-7.5, 20,7.5, -20,7.5], -1.2, 0.0, 0.09, 'tex_road', [0.82,0.84,0.86,1]);
    const northCliff  = bloodEngine.extrudePolygonGroup([-20,-12.5, -8,-11.5, -2,-8.2, 5,-11.0, 13,-8.0, 20,-12.0, 20,-7.3, -20,-7.3], -1.0, 5.2, 0.18, 'tex_wall', [0.42,0.38,0.40,1]);
    const southCliff  = bloodEngine.extrudePolygonGroup([-20,7.3, 20,7.3, 20,10.5, 11,8.2, 3,10.2, -5,8.0, -14,10.4, -20,10.0], -1.0, 1.35, 0.18, 'tex_wall', [0.42,0.38,0.40,1]);
    const spireA      = bloodEngine.extrudePolygonGroup([-3.5,-3.6, -1.7,-3.9, -1.4,-2.2, -3.2,-2.0], 0.0, 2.5, 0.30, 'tex_ember', [0.48,0.38,0.36,1]);
    const spireB      = bloodEngine.extrudePolygonGroup([4.2,2.1, 6.2,1.9, 6.5,3.4, 4.5,3.6], 0.0, 2.3, 0.30, 'tex_ember', [0.48,0.38,0.36,1]);
    this.rigs.canyon = this._uploadGroups([canyonFloor, northCliff, southCliff, spireA, spireB]);

    // Clean Turntable Pedestal for `Models` Pipeline Inspector!
    const ped = bloodEngine.extrudePolygonGroup([-2.8,-2.8, 2.8,-2.8, 2.8,2.8, -2.8,2.8], -0.45, 0.0, 0.2, 'tex_road', [0.8,0.82,0.85,1]);
    this.rigs.pedestal = this._uploadGroups([ped]);

    done += 2; if (onProgress) onProgress(1.0, 'Artery Engine Ready');
    this.ready = true;
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(1, this.canvas.clientWidth);
    const h = Math.max(1, this.canvas.clientHeight);
    if (this.canvas.width !== Math.floor(w*dpr) || this.canvas.height !== Math.floor(h*dpr)) {
      this.canvas.width = Math.floor(w*dpr);
      this.canvas.height = Math.floor(h*dpr);
    }
    if (this.overlay.width !== Math.floor(w*dpr) || this.overlay.height !== Math.floor(h*dpr)) {
      this.overlay.width = Math.floor(w*dpr);
      this.overlay.height = Math.floor(h*dpr);
    }
    this.cssW = w; this.cssH = h; this.dpr = dpr;
  }

  _buildUnitBase(out, u) {
    let y = 0;
    let pitch = 0;
    if (u.kind !== 1 && u.animState === 1) {
      const freq = u.kind === 2 ? 8.8 : 11.5;
      y += Math.abs(Math.sin(this.time * freq + u.id * 1.9)) * 0.09;
    } else if (!u.alive) {
      const fall = Math.min(1, u.animT * 1.9);
      const e = fall * fall;
      if (u.kind === 1) { pitch = -e * 0.14; y -= 0.18 * e; }
      else { pitch = -e * 1.48; y += 0.12 * e; }
    }
    const sc = u.kind === 1 ? 0.98 : (u.kind === 2 ? 1.07 : 1.04);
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
    let metallic = 0.10, roughness = 0.76, emissive = 0.0, nStr = 1.15, demonGlow = 0.0;
    let col = baseCol;
    if (matName === 'tex_marine') { metallic = 0.16; roughness = 0.66; col = [0.88, 0.92, 0.82]; }
    else if (matName === 'tex_tank') { metallic = 0.38; roughness = 0.48; nStr = 1.35; col = [0.82, 0.94, 0.70]; }
    else if (matName === 'tex_hellbrute') { metallic = 0.62; roughness = 0.34; nStr = 1.45; demonGlow = 1.0; col = [0.76, 0.64, 0.62]; }
    else if (matName === 'tex_road') { metallic = 0.04; roughness = 0.86; nStr = 1.45; col = [0.88, 0.90, 0.92]; }
    else if (matName === 'tex_wall') { metallic = 0.04; roughness = 0.84; nStr = 1.15; col = [0.74, 0.76, 0.78]; }
    else if (matName === 'tex_gunmetal') { metallic = 0.84; roughness = 0.32; nStr = 1.25; col = [0.22, 0.25, 0.29]; }
    else if (matName === 'tex_barrel') { metallic = 0.90; roughness = 0.24; nStr = 1.15; col = [0.46, 0.50, 0.56]; }
    else if (matName === 'tex_ember') { metallic = 0.62; roughness = 0.36; nStr = 1.45; demonGlow = 1.0; col = [0.56, 0.42, 0.38]; }
    else if (matName.includes('glow')) { emissive = 1.0; metallic = 0; roughness = 0.2; }
    return { isTex, metallic, roughness, emissive, nStr, demonGlow, baseCol: col };
  }

  pickGround(cssX, cssY) {
    if (!m4Inv(this.invVp, this.vp)) return null;
    const nx = (cssX / this.cssW) * 2 - 1;
    const ny = 1 - (cssY / this.cssH) * 2;
    const unproj = (z) => {
      const m = this.invVp;
      const x = m[0]*nx + m[4]*ny + m[8]*z + m[12];
      const y = m[1]*nx + m[5]*ny + m[9]*z + m[13];
      const zz = m[2]*nx + m[6]*ny + m[10]*z + m[14];
      const w = m[3]*nx + m[7]*ny + m[11]*z + m[15];
      return [x/w, y/w, zz/w];
    };
    const a = unproj(-1), b = unproj(1);
    const dy = b[1] - a[1];
    if (Math.abs(dy) < 1e-4) return null;
    const t = -a[1] / dy;
    return { x: a[0] + (b[0]-a[0])*t, z: a[2] + (b[2]-a[2])*t };
  }

  screenToWorldUnit(cssX, cssY, units, teamFilter = null) {
    let best = null, bestD = 54;
    for (const u of units) {
      if (!u.alive || (teamFilter !== null && u.team !== teamFilter)) continue;
      const p = project(this.vp, u.x, u.kind === 1 ? 1.0 : 1.25, u.z, this.cssW, this.cssH);
      if (!p) continue;
      const d = Math.hypot(p.x - cssX, p.y - cssY);
      if (d < bestD) { bestD = d; best = u; }
    }
    return best;
  }

  getUnitScreenPos(u) {
    return project(this.vp, u.x, 1.1, u.z, this.cssW, this.cssH);
  }

  flashLight(x, y, z, r, col, life = 0.14) {
    this.dynLight = { x, y, z, r, cr: col[0], cg: col[1], cb: col[2], life, maxLife: life };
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
    this.decals.push({ x, y: 0.04, z, r, col, kind, life, maxLife: life });
    if (this.decals.length > 28) this.decals.shift();
  }

  addShake(a) { this.trauma = Math.min(1, this.trauma + a); }

  _updateCamera(dt, lightRig) {
    let target = this.camTarget;
    let yaw = this.camYaw;
    let pitch = this.camPitch;
    let dist = this.camDist;

    if (this.pipeline.inspectedModelId) {
      const m = this.pipeline.models.find((x) => x.id === this.pipeline.inspectedModelId) || this.pipeline.models[0];
      this.turntableYaw += dt * 0.55;
      target = [0, m.yOff, 0];
      yaw = this.turntableYaw;
      pitch = 0.24;
      dist = m.dist;
    }

    const ox = Math.sin(yaw) * Math.cos(pitch) * dist;
    const oy = Math.sin(pitch) * dist;
    const oz = Math.cos(yaw) * Math.cos(pitch) * dist;
    this.camPos[0] = target[0] + ox;
    this.camPos[1] = target[1] + oy;
    this.camPos[2] = target[2] + oz;
    if (this.trauma > 0 && !this.pipeline.inspectedModelId) {
      const s = this.trauma * this.trauma * 0.65;
      this.camPos[0] += (Math.random()-0.5)*s;
      this.camPos[1] += (Math.random()-0.5)*s*0.6;
      this.camPos[2] += (Math.random()-0.5)*s;
      this.trauma = Math.max(0, this.trauma - dt * 2.4);
    }
    m4Look(this.view, this.camPos, target, [0, 1, 0]);
    m4Persp(this.proj, (this.camPreset === 'closeup' || this.pipeline.inspectedModelId) ? 0.52 : 0.64, this.cssW / Math.max(1, this.cssH), 0.3, 180);
    m4Mul(this.vp, this.proj, this.view);

    const sd = lightRig.sunDir;
    m4Look(this.lightView, [sd[0]*38, sd[1]*38, sd[2]*38], [0, 0, 0], [0, 1, 0]);
    m4Ortho(this.lightProj, -23, 23, -17, 17, 6, 82);
    m4Mul(this.lightVP, this.lightProj, this.lightView);
  }

  _setSkinUniforms(uMap, unit, partBone) {
    const gl = this.gl;
    if (!unit) {
      gl.uniform1i(uMap.uRigType, 0);
      gl.uniform1i(uMap.uAnimState, 0);
      gl.uniform1f(uMap.uAnimT, 0);
      gl.uniform1f(uMap.uPhase, 0);
      gl.uniform1f(uMap.uTurretDelta, 0);
      gl.uniform1f(uMap.uRecoil, 0);
      return;
    }
    let rigType = 1;
    if (partBone === 'rifle') rigType = 4;
    else if (partBone === 'axe') rigType = 5;
    else if (unit.kind === 2) rigType = 2;
    else if (unit.kind === 1) rigType = 3;

    const freq = unit.kind === 2 ? 8.8 : 11.5;
    const phase = this.time * freq + unit.id * 1.9;
    const tDelta = unit.kind === 1 ? (unit.turretYaw - unit.yaw) : 0;

    gl.uniform1i(uMap.uRigType, rigType);
    gl.uniform1i(uMap.uAnimState, unit.animState);
    gl.uniform1f(uMap.uAnimT, unit.animT || 0);
    gl.uniform1f(uMap.uPhase, phase);
    gl.uniform1f(uMap.uTurretDelta, tDelta);
    gl.uniform1f(uMap.uRecoil, unit.recoil || 0);
  }

  _drawRigPass(rig, model, isShadow, unit = null) {
    const gl = this.gl;
    const uMap = isShadow ? this.uShad : this.u;
    gl.uniformMatrix4fv(uMap.uModel, false, model);
    for (const part of rig) {
      this._setSkinUniforms(uMap, unit, part.bone);
      if (!isShadow) {
        const props = this._matProps(part.mat, part.baseCol);
        gl.uniform1f(this.u.uUseTex, props.isTex ? 1.0 : 0.0);
        gl.uniform1f(this.u.uNormalStrength, props.nStr);
        gl.uniform3f(this.u.uBaseCol, props.baseCol[0], props.baseCol[1], props.baseCol[2]);
        gl.uniform1f(this.u.uMetallic, props.metallic);
        gl.uniform1f(this.u.uRoughness, props.roughness);
        gl.uniform1f(this.u.uEmissive, props.emissive);
        gl.uniform1f(this.u.uDemonGlow, props.demonGlow);
        gl.uniform1f(this.u.uFlash, unit ? unit.flash : 0);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, props.isTex ? this.textures[part.mat] : this.whiteTex);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, props.isTex ? this.normals[part.mat] : this.flatNorm);
      }
      gl.bindVertexArray(part.vao);
      gl.drawArrays(gl.TRIANGLES, 0, part.vertexCount);
      this.pipeline.recordDraw(part.vertexCount / 3);
    }
  }

  _unitRig(kind) {
    if (kind === 1) return this.rigs.tank;
    if (kind === 2) return this.rigs.hellbrute;
    return this.rigs.marine;
  }

  render(dt, viewState, rawDtMs = 16.7) {
    if (!this.ready) return;
    this.resize();
    this.time += dt;
    const vdt = this.hitStop > 0 ? dt * 0.15 : dt;
    this.hitStop = Math.max(0, this.hitStop - dt);

    const lightRig = this.pipeline.getActiveLighting();
    this._updateCamera(dt, lightRig);
    if (this.dynLight.life > 0) this.dynLight.life = Math.max(0, this.dynLight.life - dt);

    const gl = this.gl;
    const id = new Float32Array(16);
    m4Id(id);

    const pipeCfg = this.pipeline.beginScenePass(this.canvas.width, this.canvas.height);
    this.pipeline.frameStats.checksum = viewState.checksum;
    const surf = pipeCfg.surface || { toonBands: 0, vertexSnap: 0, rimBoost: 1 };
    const envRig = viewState.sliceId === 1 ? this.rigs.canyon : this.rigs.bridge;
    const isTurntable = Boolean(this.pipeline.inspectedModelId);

    // Turntable dummy unit state so animated rigs pose cleanly on the pedestal
    let ttRig = null, ttUnit = null;
    if (isTurntable) {
      const m = this.pipeline.models.find((x) => x.id === this.pipeline.inspectedModelId) || this.pipeline.models[0];
      ttRig = this.rigs[m.rigKey];
      if (m.rigKey === 'marine') ttUnit = { id: 1, kind: 0, alive: true, x: 0, z: 0, yaw: 0, turretYaw: 0, animState: 0, animT: 0, recoil: 0, flash: 0 };
      else if (m.rigKey === 'tank') ttUnit = { id: 1, kind: 1, alive: true, x: 0, z: 0, yaw: 0, turretYaw: Math.sin(this.time * 0.9) * 0.65, animState: 0, animT: 0, recoil: 0, flash: 0 };
      else if (m.rigKey === 'hellbrute') ttUnit = { id: 1, kind: 2, alive: true, x: 0, z: 0, yaw: 0, turretYaw: 0, animState: 0, animT: 0, recoil: 0, flash: 0 };
    }

    // 1. 2048x2048 SHADOW DEPTH PASS
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadFbo);
    gl.viewport(0, 0, this.shadSize, this.shadSize);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.FRONT);
    gl.useProgram(this.progShad);
    gl.uniformMatrix4fv(this.uShad.uLightVP, false, this.lightVP);
    if (isTurntable) {
      this._drawRigPass(this.rigs.pedestal, id, true, null);
      this._drawRigPass(ttRig, id, true, ttUnit);
    } else {
      this._drawRigPass(envRig, id, true, null);
      for (const u of viewState.units) {
        this._buildUnitBase(this.tmpModel, u);
        this._drawRigPass(this._unitRig(u.kind), this.tmpModel, true, u);
      }
    }

    // 2. MAIN OFFSCREEN SCENE PASS
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.pipeline.sceneFbo);
    gl.viewport(0, 0, this.pipeline.sceneW, this.pipeline.sceneH);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.cullFace(gl.BACK);

    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(this.progSky);
    gl.uniform1f(this.uSkyTime, this.time);
    gl.uniform1f(this.uSkyAspect, this.cssW / Math.max(1, this.cssH));
    gl.uniform3fv(this.uSkyTop, lightRig.skyTop);
    gl.uniform3fv(this.uSkyHor, lightRig.skyHor);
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
    gl.uniform3fv(this.u.uCamPos, this.camPos);
    gl.uniform3fv(this.u.uSunDir, lightRig.sunDir);
    gl.uniform3fv(this.u.uSunCol, lightRig.sunCol);
    gl.uniform3fv(this.u.uFogCol, lightRig.fogCol);
    gl.uniform1f(this.u.uFireInt, isTurntable ? 0.0 : lightRig.fireInt);
    gl.uniform1f(this.u.uTime, this.time);
    gl.uniform1f(this.u.uBrazierFlicker, Math.sin(this.time * 23.0));
    gl.uniform1f(this.u.uToonBands, surf.toonBands || 0.0);
    gl.uniform1f(this.u.uRimBoost, surf.rimBoost ?? 1.0);
    gl.uniform1f(this.u.uVertexSnap, surf.vertexSnap || 0.0);
    gl.uniform1i(this.u.uMeshDebug, this.pipeline.meshDebugMode);

    const flatB = new Float32Array(12);
    BARREL_FIRES.forEach((b, i) => flatB.set(b, i*3));
    gl.uniform3fv(this.u.uBrazierPos, flatB);

    if (this.dynLight.life > 0 && !isTurntable) {
      const k = this.dynLight.life / Math.max(0.01, this.dynLight.maxLife);
      gl.uniform4f(this.u.uDynLightPos, this.dynLight.x, this.dynLight.y, this.dynLight.z, this.dynLight.r);
      gl.uniform3f(this.u.uDynLightCol, this.dynLight.cr * k, this.dynLight.cg * k, this.dynLight.cb * k);
    } else {
      gl.uniform4f(this.u.uDynLightPos, 0, 0, 0, 0);
    }

    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.shadTex);

    if (isTurntable) {
      this._drawRigPass(this.rigs.pedestal, id, false, null);
      this._drawRigPass(ttRig, id, false, ttUnit);
    } else {
      this._drawRigPass(envRig, id, false, null);
      for (const u of viewState.units) {
        this._buildUnitBase(this.tmpModel, u);
        this._drawRigPass(this._unitRig(u.kind), this.tmpModel, false, u);
      }
      this.pipeline.copySceneDepthForSoftVfx();
      this._renderBattleVfx(vdt, viewState, lightRig, flatB);
    }

    // 3. Bloom + Selected Shader & Blood 3D LUT Post-Process Composite
    this.pipeline.endScenePass(this.canvas.width, this.canvas.height, this.time, rawDtMs);

    // 4. 2D Tactical Overlay
    this._renderOverlay(vdt, viewState, isTurntable);
  }

  _renderBattleVfx(vdt, viewState, lightRig, flatBraziers) {
    const gl = this.gl;
    let dn = 0;
    const pushD = (x, y, z, r, cr, cg, cb, ca, kind) => {
      if (dn >= this.maxDisc) return;
      this.discPR.set([x, y, z, r], dn*4);
      this.discCol.set([cr, cg, cb, ca], dn*4);
      this.discKind[dn] = kind;
      dn++;
    };
    for (let i = this.decals.length - 1; i >= 0; i--) {
      const dc = this.decals[i];
      dc.life -= vdt;
      if (dc.life <= 0) { this.decals.splice(i, 1); continue; }
      pushD(dc.x, dc.y, dc.z, dc.r, dc.col[0], dc.col[1], dc.col[2], Math.min(1, dc.life / 1.5) * 0.88, dc.kind);
    }
    for (const u of viewState.units) {
      if (!u.alive) continue;
      const ringR = u.kind === 1 ? 2.55 : (u.kind === 2 ? 1.55 : 1.18);
      if (u.selected) pushD(u.x, 0.06, u.z, ringR, 0.25, 1.0, 0.56, 0.94, 2);
      else if (u.team === 1 && u.id === viewState.focusIdx) pushD(u.x, 0.07, u.z, ringR + 0.16 + Math.sin(this.time*11)*0.1, 1.0, 0.22, 0.14, 0.96, 2);
      if (u.animState === 5) pushD(u.x, 0.08, u.z, ringR * 0.9, 1.0, 0.84, 0.25, 0.72, 1);
    }
    if (viewState.airstrikeMarker) {
      const m = viewState.airstrikeMarker;
      pushD(m.x, 0.08, m.z, m.r * (0.88 + 0.12 * Math.sin(this.time * 18)), 1.0, 0.32, 0.12, 0.92, 2);
    }
    for (const p of viewState.orderPings) {
      const t = 1 - p.life / p.maxLife;
      pushD(p.x, 0.07, p.z, 0.55 + t * 1.45, p.col[0], p.col[1], p.col[2], (1 - t) * 0.95, 1);
    }

    gl.enable(gl.BLEND);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    if (dn > 0) {
      gl.useProgram(this.progDisc);
      gl.uniformMatrix4fv(this.uDiscVP, false, this.vp);
      gl.bindVertexArray(this.discVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.bDiscPR); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.discPR.subarray(0, dn*4));
      gl.bindBuffer(gl.ARRAY_BUFFER, this.bDiscCol); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.discCol.subarray(0, dn*4));
      gl.bindBuffer(gl.ARRAY_BUFFER, this.bDiscKind); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.discKind.subarray(0, dn));
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, dn);
      this.pipeline.recordDraw(dn * 2);
    }

    // 2. ZERO-GC BLOODLANG 8K SOFT-PARTICLE UBER-PASS (Unified Premultiplied Alpha: Lit Volumetric Smoke + Blackbody Fire + Motion Sparks)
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
      gl.uniform1f(this.uPart.uTime, this.time);
      gl.uniform3fv(this.uPart.uCamPos, this.camPos);
      gl.uniform3fv(this.uPart.uSunDir, lightRig.sunDir);
      gl.uniform3fv(this.uPart.uSunCol, lightRig.sunCol);
      gl.uniform3fv(this.uPart.uFogCol, lightRig.fogCol);
      gl.uniform3fv(this.uPart.uBrazierPos, flatBraziers);
      gl.uniform1f(this.uPart.uFireInt, viewState.sliceId === 0 ? lightRig.fireInt : 0.45);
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

    // 3. Additive Tracers, 90mm Shells & Marine AN/PEQ Red Laser Sights
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    let bn = 0;
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const tr = this.tracers[i];
      tr.life -= vdt;
      if (tr.life <= 0) { this.tracers.splice(i, 1); continue; }
      if (bn < this.maxBeam) {
        this.beamA.set([tr.x0, tr.y0, tr.z0, tr.w], bn*4);
        this.beamB.set([tr.x1, tr.y1, tr.z1, Math.max(0, tr.life / tr.maxLife)], bn*4);
        this.beamCol.set([tr.col[0], tr.col[1], tr.col[2], 1], bn*4);
        bn++;
      }
    }
    for (const pr of viewState.projectiles) {
      if (bn >= this.maxBeam) break;
      this.beamA.set([pr.x - pr.vx * 0.045, pr.y - pr.vy * 0.045, pr.z - pr.vz * 0.045, pr.kind === 1 ? 0.26 : 0.19], bn*4);
      this.beamB.set([pr.x, pr.y, pr.z, 1.0], bn*4);
      this.beamCol.set([1.0, pr.kind === 1 ? 0.65 : 0.78, 0.24, 1], bn*4);
      bn++;
    }
    for (const ls of viewState.lasers) {
      if (bn >= this.maxBeam) break;
      this.beamA.set([ls.x0, ls.y0, ls.z0, 0.022], bn*4);
      this.beamB.set([ls.x1, ls.y1, ls.z1, 0.42], bn*4);
      this.beamCol.set([1.0, 0.14, 0.10, 1], bn*4);
      bn++;
    }
    if (bn > 0) {
      gl.useProgram(this.progBeam);
      gl.uniformMatrix4fv(this.uBeamVP, false, this.vp);
      gl.uniform3fv(this.uBeamCam, this.camPos);
      gl.bindVertexArray(this.beamVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.bBeamA); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.beamA.subarray(0, bn*4));
      gl.bindBuffer(gl.ARRAY_BUFFER, this.bBeamB); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.beamB.subarray(0, bn*4));
      gl.bindBuffer(gl.ARRAY_BUFFER, this.bBeamCol); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.beamCol.subarray(0, bn*4));
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, bn);
      this.pipeline.recordDraw(bn * 2);
    }

    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(null);
  }

  _renderOverlay(dt, viewState, isTurntable) {
    const ctx = this.octx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.cssW, this.cssH);
    if (isTurntable) return;

    for (const u of viewState.units) {
      if (!u.alive) continue;
      const topY = u.kind === 1 ? 2.45 : (u.kind === 2 ? 2.85 : 2.25);
      const p = project(this.vp, u.x, topY, u.z, this.cssW, this.cssH);
      if (!p) continue;
      const bw = u.kind === 1 ? 66 : (u.kind === 2 ? 52 : 42);
      const bh = u.kind === 1 ? 7 : 5.5;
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
      if (pop.life <= 0) { this.popups.splice(i, 1); continue; }
      const t = 1 - pop.life / pop.maxLife;
      const p = project(this.vp, pop.x, pop.y + t * 1.45, pop.z, this.cssW, this.cssH);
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
  }
}
