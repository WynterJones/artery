// Artery Engine — First-Class GPU Procedural Skeletal Animation & 3D Textured Casino Drum Module (`artery-anim.js`)
// Zero-bone-matrix-upload vertex skinning library supporting:
//   - Rig 1: Tactical Infantry (2-joint hip + trailing knee bend, pelvis bounce, hip/shoulder counter-twist,
//            crouched burst-fire stance + recoil, crumpled multi-joint death, victory rifle-raise cheer)
//   - Rig 2: Armored Hellbrute Minotaur (heavy 2-joint stomp, windup -> overhead molten great-axe cleave)
//   - Rig 3: Main Battle Tank (360° independent turret, 90mm cannon breech recoil, hull suspension pitch/heave)
//   - Rig 4: Infantry Assault Rifle (kinematically locked to Rig 1 crouch, lean, recoil, death & victory cheer)
//   - Rig 5: Hellbrute Great-Axe (kinematically locked to Rig 2 waist twist & overhead cleave)
//   - Rig 6: Gore-Stalker Hellhound Beast (predatory bounding gallop, spine flex, aerial pounce-bite lunge)
//   - Rig 7: Abyssal Demon Warlock (levitating occult hover, sinusoidal billowing robes, dual-arm spellcast)
//   - Rig 8: Winged Arch-Demon Overlord Boss (true 3D beating dorsal bat-wings, cloven stomp, shockwave slam)

export const ARTERY_SKIN_GLSL = `
uniform int uRigType;      // 0=static, 1=Marine, 2=Hellbrute, 3=Tank, 4=Rifle, 5=GreatAxe, 6=GoreStalker, 7=Warlock, 8=ArchDemon
uniform int uAnimState;    // 0=idle, 1=run, 2=attack, 3=ability, 4=hit, 5=stun, 6=dead, 7=victory
uniform float uAnimT;
uniform float uPhase;
uniform float uTurretDelta;
uniform float uRecoil;

vec3 rotXLocal(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(v.x, v.y * c - v.z * s, v.y * s + v.z * c); }
vec3 rotZ(vec3 v, float a)      { float c = cos(a), s = sin(a); return vec3(v.x * c - v.y * s, v.x * s + v.y * c, v.z); }
vec3 rotYLocal(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(v.x * c - v.z * s, v.y, v.x * s + v.z * c); }

// Authentic 2-joint bipedal leg solver (hip swing + trailing/recovery knee flexion on BOTH legs!)
// Strictly masked to the pelvis/leg lateral column (inLegColumn) so wide A-pose hands, claws & wings NEVER double-skin with legs!
void applyBipedLegs(
  vec3 inP, inout vec3 p, inout vec3 n,
  float hipY, float kneeY, float hipZAbs,
  float strideAmp, float kneeBendAmp, float crouchKnee
) {
  float inLegColumn = 1.0 - smoothstep(hipZAbs * 1.68, hipZAbs * 2.28, abs(inP.z));
  float wLeg = smoothstep(hipY + 0.06, hipY - 0.12, inP.y) * inLegColumn;
  if (wLeg < 0.001) return;
  float sideL = smoothstep(-0.01, -0.07, inP.z);
  float sideR = smoothstep(0.01, 0.07, inP.z);
  float phaseL = uPhase;
  float phaseR = uPhase + 3.14159265;

  float hipL = 0.0, hipR = 0.0, kneeL = 0.0, kneeR = 0.0;
  if (uAnimState == 1) {
    hipL = sin(phaseL) * strideAmp;
    hipR = sin(phaseR) * strideAmp;
    // Knee flexes sharply as leg passes backward and lifts forward through swing recovery!
    kneeL = -max(0.0, -cos(phaseL + 0.35)) * kneeBendAmp - max(0.0, hipL) * 0.35;
    kneeR = -max(0.0, -cos(phaseR + 0.35)) * kneeBendAmp - max(0.0, hipR) * 0.35;
  } else if (uAnimState == 2 && crouchKnee > 0.01) {
    // Braced staggered firing crouch!
    hipL = crouchKnee * 0.85;
    hipR = -crouchKnee * 0.45;
    kneeL = -crouchKnee * 1.35;
    kneeR = -crouchKnee * 0.85;
  } else if (uAnimState == 6) {
    // Natural bent-knee collapse (volume-preserving, zero pancake clamping!)
    float d = clamp(uAnimT * 1.6, 0.0, 1.0);
    hipL = 0.42 * d; hipR = 0.26 * d;
    kneeL = -0.78 * d; kneeR = -0.58 * d;
  } else if (uAnimState == 7) {
    float cheer = abs(sin(uPhase * 0.65));
    hipL = 0.16 * cheer; hipR = 0.16 * cheer;
    kneeL = -0.32 * cheer; kneeR = -0.32 * cheer;
  }

  float legAng = (sideL * hipL + sideR * hipR) * wLeg;
  float kneeAng = (sideL * kneeL + sideR * kneeR) * smoothstep(kneeY + 0.09, kneeY - 0.08, inP.y);
  vec3 hip = vec3(0.0, hipY, (inP.z < 0.0) ? -hipZAbs : hipZAbs);
  if (abs(legAng) > 0.001) {
    p = hip + rotZ(p - hip, legAng);
    n = rotZ(n, legAng);
  }
  if (abs(kneeAng) > 0.001) {
    vec3 knee = hip + rotZ(vec3(0.04, kneeY - hipY, 0.0), legAng);
    p = knee + rotZ(p - knee, kneeAng);
    n = rotZ(n, kneeAng);
  }
}

void evalHellbrutePose(out float swingR, out float swingL, out float yawIn, out float torsoPitch, out float torsoTwist) {
  swingR = 0.60 + sin(uPhase * 0.45) * 0.08;
  swingL = 0.28 - sin(uPhase * 0.45) * 0.08;
  yawIn = 0.42;
  torsoPitch = -0.08;
  torsoTwist = sin(uPhase * 0.45) * 0.05;
  if (uAnimState == 1) {
    torsoPitch = -0.22;
    swingR = 0.72 - sin(uPhase) * 0.34;
    swingL = 0.40 + sin(uPhase) * 0.52;
    torsoTwist = sin(uPhase) * 0.20;
  } else if (uAnimState == 2) {
    if (uAnimT < 0.34) {
      float e = uAnimT / 0.34;
      swingR = mix(0.60, 1.88, e); swingL = mix(0.32, 1.12, e); yawIn = mix(0.42, 0.22, e);
      torsoPitch = mix(-0.08, 0.22, e); torsoTwist = -0.48 * e;
    } else if (uAnimT < 0.54) {
      float e = (uAnimT - 0.34) / 0.20;
      swingR = mix(1.88, 0.32, e); swingL = mix(1.12, 0.28, e); yawIn = mix(0.22, 0.88, e);
      torsoPitch = mix(0.22, -0.42, e); torsoTwist = mix(-0.48, 0.58, e);
    } else {
      float e = (uAnimT - 0.54) / 0.46;
      swingR = mix(0.32, 0.60, e); swingL = mix(0.28, 0.28, e); yawIn = mix(0.88, 0.42, e);
      torsoPitch = mix(-0.42, -0.08, e); torsoTwist = mix(0.58, 0.0, e);
    }
  } else if (uAnimState == 4 || uAnimState == 5) {
    float f = (uAnimState == 4) ? (1.0 - uAnimT) : (0.6 + 0.4 * sin(uPhase * 3.0));
    torsoPitch = 0.26 * f; swingR = 0.36; swingL = 0.16;
  } else if (uAnimState == 7) {
    float roar = 0.5 + 0.5 * sin(uPhase * 0.85);
    torsoPitch = 0.16 * roar;
    swingR = 1.45 + 0.22 * roar;
    swingL = 1.25 + 0.20 * roar;
    yawIn = 0.12;
  }
}

void skinVertex(vec3 inP, vec3 inN, out vec3 p, out vec3 n) {
  p = inP; n = inN;
  if (uRigType == 0) return;

  // ==========================================================================
  // RIG 3: M41 BULLDOG MAIN BATTLE TANK (360 Turret + Breech Recoil + Suspension)
  // ==========================================================================
  if (uRigType == 3) {
    float wTurret = max(smoothstep(1.03, 1.14, inP.y), smoothstep(1.66, 1.82, inP.x));
    float suspPitch = (uAnimState == 1) ? sin(uPhase * 1.35) * 0.018 : 0.0;
    float rock = uRecoil * 0.082 + suspPitch;
    if (abs(rock) > 0.001) {
      vec3 hp = vec3(0.0, 0.45, 0.0);
      p = hp + rotZ(p - hp, rock); n = rotZ(n, rock);
    }
    if (wTurret > 0.001) {
      float wBarrel = smoothstep(0.55, 0.85, inP.x) * smoothstep(1.06, 1.16, inP.y) * (1.0 - smoothstep(0.22, 0.36, abs(inP.z)));
      p.x -= uRecoil * 0.38 * wBarrel;
      vec3 piv = vec3(-0.35, 1.10, 0.0);
      float ang = uTurretDelta * wTurret;
      p = piv + rotYLocal(p - piv, ang); n = rotYLocal(n, ang);
    }
    return;
  }

  // ==========================================================================
  // RIG 4: MARINE SCAR-H ASSAULT RIFLE (Kinematically Synced with Rig 1!)
  // ==========================================================================
  if (uRigType == 4) {
    if (uAnimState == 6) {
      float d = clamp(uAnimT * 1.6, 0.0, 1.0);
      d = d * d * (3.0 - 2.0 * d);
      vec3 waist = vec3(0.0, 0.90, 0.0);
      p = waist + rotZ(p - waist, -0.24 * d);
      n = rotZ(n, -0.24 * d);
      vec3 ankle = vec3(0.0, 0.14, 0.0);
      p = ankle + rotXLocal(rotZ(p - ankle, -1.30 * d), 0.22 * d);
      n = rotXLocal(rotZ(n, -1.30 * d), 0.22 * d);
      return;
    }
    float crouchDrop = (uAnimState == 2) ? -0.10 : ((uAnimState == 1) ? abs(sin(uPhase)) * 0.055 - 0.03 : 0.0);
    if (uAnimState == 7) {
      float cheer = abs(sin(uPhase * 0.65));
      vec3 sh = vec3(0.14, 1.24, 0.16);
      float raiseAng = 1.08 + 0.18 * cheer;
      p = sh + rotZ(p - sh, raiseAng);
      n = rotZ(n, raiseAng);
      p.y += 0.06 * cheer;
      return;
    }
    float breath = sin(uPhase * 0.35) * 0.022;
    float runBob = (uAnimState == 1) ? (-0.09 + sin(uPhase * 2.0) * 0.05) : 0.0;
    p.x -= uRecoil * 0.125;
    vec3 sh = vec3(0.18, 1.18, 0.16);
    float pitch = breath + runBob + uRecoil * 0.12 + ((uAnimState == 3) ? 0.32 * sin(uAnimT * 3.14159) : 0.0);
    p = sh + rotZ(p - sh, pitch); n = rotZ(n, pitch);
    float torsoLean = ((uAnimState == 1) ? -0.16 : ((uAnimState == 2) ? -0.13 : ((uAnimState == 4) ? 0.24 * (1.0 - uAnimT) : -0.04))) + uRecoil * 0.09;
    float torsoTwist = (uAnimState == 1) ? sin(uPhase) * 0.12 : ((uAnimState == 2) ? -0.10 : 0.0);
    vec3 waist = vec3(0.0, 0.90, 0.0);
    p = waist + rotYLocal(rotZ(p - waist, torsoLean), torsoTwist);
    n = rotYLocal(rotZ(n, torsoLean), torsoTwist);
    p.y += crouchDrop;
    return;
  }

  // ==========================================================================
  // RIG 5: HELLBRUTE MOLTEN GREAT-AXE (Kinematically Synced with Rig 2!)
  // ==========================================================================
  if (uRigType == 5) {
    if (uAnimState == 6) {
      float d = clamp(uAnimT * 1.6, 0.0, 1.0);
      d = d * d * (3.0 - 2.0 * d);
      vec3 waist = vec3(0.0, 1.04, 0.0);
      p = waist + rotZ(p - waist, -0.22 * d);
      n = rotZ(n, -0.22 * d);
      vec3 ankle = vec3(0.0, 0.16, 0.0);
      p = ankle + rotXLocal(rotZ(p - ankle, -1.32 * d), -0.20 * d);
      n = rotXLocal(rotZ(n, -1.32 * d), -0.20 * d);
      return;
    }
    float swingR, swingL, yawIn, torsoPitch, torsoTwist;
    evalHellbrutePose(swingR, swingL, yawIn, torsoPitch, torsoTwist);
    vec3 waist = vec3(0.0, 1.04, 0.0);
    vec3 q = rotYLocal(rotZ(p - waist, torsoPitch), torsoTwist);
    p = waist + q; n = rotYLocal(rotZ(n, torsoPitch), torsoTwist);
    vec3 shR = vec3(0.0, 1.66, 0.42);
    vec3 qr = rotYLocal(rotZ(p - shR, swingR), -yawIn);
    p = shR + qr; n = rotYLocal(rotZ(n, swingR), -yawIn);
    if (uAnimState == 1) p.y += abs(sin(uPhase)) * 0.075;
    return;
  }

  // ==========================================================================
  // RIG 1: TACTICAL MARINE INFANTRY (2-Joint Stride + Crouched Fire + Victory Cheer)
  // ==========================================================================
  if (uRigType == 1) {
    applyBipedLegs(inP, p, n, 0.88, 0.46, 0.13, 0.64, 0.86, 0.30);

    float wUpper = smoothstep(0.82, 1.04, inP.y);
    float torsoLean = ((uAnimState == 1) ? -0.16 : ((uAnimState == 2) ? -0.13 : ((uAnimState == 4) ? 0.26 * (1.0 - uAnimT) : -0.04))) + uRecoil * 0.09;
    float torsoTwist = (uAnimState == 1) ? sin(uPhase) * 0.12 : ((uAnimState == 2) ? -0.10 : 0.0);
    if (uAnimState == 6) {
      float d = clamp(uAnimT * 1.6, 0.0, 1.0);
      torsoLean = -0.24 * d;
      torsoTwist = 0.18 * d;
    } else if (uAnimState == 7) {
      torsoLean = 0.08 * abs(sin(uPhase * 0.65));
    }
    if (wUpper > 0.001) {
      vec3 waist = vec3(0.0, 0.90, 0.0);
      p = waist + rotYLocal(rotZ(p - waist, torsoLean * wUpper), torsoTwist * wUpper);
      n = rotYLocal(rotZ(n, torsoLean * wUpper), torsoTwist * wUpper);
    }

    float wArmBand = smoothstep(0.52, 0.68, inP.y) * (1.0 - smoothstep(1.44, 1.62, inP.y));
    float wArmL = wArmBand * smoothstep(-0.16, -0.33, inP.z);
    float wArmR = wArmBand * smoothstep(0.16, 0.33, inP.z);
    float wForeL = wArmBand * smoothstep(-0.34, -0.56, inP.z);
    float wForeR = wArmBand * smoothstep(0.34, 0.56, inP.z);

    if (uAnimState == 7) {
      float cheer = abs(sin(uPhase * 0.65));
      if (wArmR > 0.001) {
        vec3 shR = vec3(0.0, 1.36, 0.22);
        float pitchR = (1.58 + 0.22 * cheer) * wArmR;
        p = shR + rotZ(p - shR, pitchR);
        n = rotZ(n, pitchR);
      }
      if (wArmL > 0.001) {
        vec3 shL = vec3(0.0, 1.36, -0.22);
        float pitchL = (0.45 + 0.18 * cheer) * wArmL;
        p = shL + rotZ(p - shL, pitchL);
        n = rotZ(n, pitchL);
      }
      p.y += 0.06 * cheer;
      return;
    }

    float aimBob = sin(uPhase * 0.35) * 0.022 + ((uAnimState == 1) ? sin(uPhase * 2.0) * 0.05 - 0.09 : 0.0);
    float throwAdd = (uAnimState == 3) ? sin(uAnimT * 3.14159) * 0.75 : 0.0;
    if (wArmL > 0.001) {
      vec3 shL = vec3(0.0, 1.36, -0.22);
      float pitchL = (0.96 + aimBob + uRecoil * 0.15) * wArmL;
      float yawL = 0.72 * wArmL;
      p = shL + rotYLocal(rotZ(p - shL, pitchL), yawL) + vec3(0.22 - uRecoil * 0.09, -0.10, 0.30) * wForeL;
      n = rotYLocal(rotZ(n, pitchL), yawL);
    }
    if (wArmR > 0.001) {
      vec3 shR = vec3(0.0, 1.36, 0.22);
      float pitchR = (0.72 + aimBob + uRecoil * 0.15 + throwAdd) * wArmR;
      float yawR = -0.58 * wArmR;
      p = shR + rotYLocal(rotZ(p - shR, pitchR), yawR) + vec3(-0.07 - uRecoil * 0.09, -0.05, -0.21) * wForeR;
      n = rotYLocal(rotZ(n, pitchR), yawR);
    }

    if (uAnimState == 1) {
      p.y += abs(sin(uPhase)) * 0.055 - 0.025;
    } else if (uAnimState == 2) {
      p.y -= 0.095 * smoothstep(0.18, 0.85, inP.y);
    } else if (uAnimState == 6) {
      float d = clamp(uAnimT * 1.6, 0.0, 1.0);
      d = d * d * (3.0 - 2.0 * d);
      vec3 ankle = vec3(0.0, 0.14, 0.0);
      p = ankle + rotXLocal(rotZ(p - ankle, -1.30 * d), 0.22 * d);
      n = rotXLocal(rotZ(n, -1.30 * d), 0.22 * d);
    }
    return;
  }

  // ==========================================================================
  // RIG 2: HELLBRUTE ARMORED MINOTAUR (2-Joint Stomp + Overhead Great-Axe Cleave)
  // ==========================================================================
  if (uRigType == 2) {
    applyBipedLegs(inP, p, n, 1.02, 0.50, 0.24, 0.66, 0.82, 0.16);
    float swingR, swingL, yawIn, torsoPitch, torsoTwist;
    evalHellbrutePose(swingR, swingL, yawIn, torsoPitch, torsoTwist);
    if (uAnimState == 6) {
      float d = clamp(uAnimT * 1.6, 0.0, 1.0);
      torsoPitch = -0.22 * d;
      torsoTwist = -0.18 * d;
    }
    float wUpper = smoothstep(0.86, 1.06, inP.y);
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
    if (uAnimState == 1) p.y += abs(sin(uPhase)) * 0.075;
    else if (uAnimState == 6) {
      float d = clamp(uAnimT * 1.6, 0.0, 1.0);
      d = d * d * (3.0 - 2.0 * d);
      vec3 ankle = vec3(0.0, 0.16, 0.0);
      p = ankle + rotXLocal(rotZ(p - ankle, -1.32 * d), -0.20 * d);
      n = rotXLocal(rotZ(n, -1.32 * d), -0.20 * d);
    }
    return;
  }

  // ==========================================================================
  // RIG 6: GORE-STALKER HELLHOUND BEAST (Alternating Predator Prowl + Claw Lunge + Tail Whip)
  // ==========================================================================
  if (uRigType == 6) {
    // 1. Alternating 2-joint digitigrade hind legs (strictly inside pelvis column — NEVER touches wide claws, zero y-clamp!)
    applyBipedLegs(inP, p, n, 0.72, 0.35, 0.20, 0.64, 0.86, 0.20);

    // 2. Whipping 3D barbed dorsal demon tail (extends behind sacrum at inP.x < -0.22, y in 0.50..1.35)
    float wTail = smoothstep(-0.20, -0.46, inP.x) * smoothstep(0.38, 0.62, inP.y);
    if (wTail > 0.001) {
      vec3 tailRoot = vec3(-0.22, 0.74, 0.0);
      float tailWhip = sin(uPhase * 1.15 + inP.x * 2.4) * ((uAnimState == 1) ? 0.36 : 0.20) * wTail;
      float tailLift = ((uAnimState == 2) ? 0.28 : 0.08 * cos(uPhase)) * wTail;
      p = tailRoot + rotZ(rotYLocal(p - tailRoot, tailWhip), tailLift);
      n = rotZ(rotYLocal(n, tailWhip), tailLift);
    }

    // 3. Low hunched predator spine + alternating left/right claw slashes & bite lunge!
    float wUpper = (1.0 - wTail * 0.85) * smoothstep(0.68, 0.94, inP.y);
    float spinePitch = -0.22 + sin(uPhase * 0.5) * 0.04;
    float spineTwist = 0.0;
    float bobY = 0.0, lungeX = 0.0;
    float clawL = 0.42, clawR = 0.42, clawYawIn = 0.28;

    if (uAnimState == 1) {
      spinePitch = -0.32 + cos(uPhase * 2.0) * 0.07;
      spineTwist = sin(uPhase) * 0.16;
      clawL = 0.56 + sin(uPhase) * 0.48;
      clawR = 0.56 - sin(uPhase) * 0.48;
      bobY = abs(sin(uPhase)) * 0.055;
    } else if (uAnimState == 2) {
      float arc = sin(clamp(uAnimT, 0.0, 1.0) * 3.14159265);
      bobY = arc * 0.24;
      lungeX = arc * 0.34;
      spinePitch = (uAnimT < 0.32) ? mix(-0.22, 0.14, uAnimT / 0.32) : mix(0.14, -0.44, clamp((uAnimT - 0.32) / 0.45, 0.0, 1.0));
      float slash = (uAnimT < 0.36) ? mix(0.42, 1.38, uAnimT / 0.36) : mix(1.38, -0.18, clamp((uAnimT - 0.36) / 0.42, 0.0, 1.0));
      clawL = slash;
      clawR = slash;
      clawYawIn = (uAnimT > 0.36) ? 0.62 : 0.18;
    } else if (uAnimState == 6) {
      float d = clamp(uAnimT * 1.6, 0.0, 1.0);
      spinePitch = -0.26 * d;
    } else if (uAnimState == 7) {
      float howl = 0.5 + 0.5 * sin(uPhase * 0.85);
      spinePitch = 0.18 * howl;
      clawL = 1.15 + 0.20 * howl;
      clawR = 1.15 + 0.20 * howl;
    }

    if (wUpper > 0.001) {
      vec3 waist = vec3(0.0, 0.76, 0.0);
      p = waist + rotYLocal(rotZ(p - waist, spinePitch * wUpper), spineTwist * wUpper);
      n = rotYLocal(rotZ(n, spinePitch * wUpper), spineTwist * wUpper);
    }

    float wArmBand = smoothstep(0.32, 0.62, inP.y) * (1.0 - smoothstep(1.36, 1.54, inP.y));
    float wArmL = wArmBand * smoothstep(-0.34, -0.50, inP.z);
    float wArmR = wArmBand * smoothstep(0.34, 0.50, inP.z);
    if (wArmL > 0.001) {
      vec3 shL = vec3(0.08, 1.14, -0.36);
      p = shL + rotYLocal(rotZ(p - shL, clawL * wArmL), clawYawIn * wArmL);
      n = rotYLocal(rotZ(n, clawL * wArmL), clawYawIn * wArmL);
    }
    if (wArmR > 0.001) {
      vec3 shR = vec3(0.08, 1.14, 0.36);
      p = shR + rotYLocal(rotZ(p - shR, clawR * wArmR), -clawYawIn * wArmR);
      n = rotYLocal(rotZ(n, clawR * wArmR), -clawYawIn * wArmR);
    }

    if (uAnimState == 6) {
      float d = clamp(uAnimT * 1.6, 0.0, 1.0);
      d = d * d * (3.0 - 2.0 * d);
      vec3 ankle = vec3(0.0, 0.14, 0.0);
      p = ankle + rotXLocal(rotZ(p - ankle, -1.26 * d), 0.28 * d);
      n = rotXLocal(rotZ(n, -1.26 * d), 0.28 * d);
      return;
    }
    p.x += lungeX;
    p.y += bobY;
    return;
  }

  // ==========================================================================
  // RIG 7: ABYSSAL DEMON WARLOCK (Levitating Occult Hover + Robe Billow + Dual Spellcast)
  // ==========================================================================
  if (uRigType == 7) {
    float hoverY = 0.22 + sin(uPhase * 0.45) * 0.09;
    // Flowing tattered dark robes ripple backward in occult wind!
    float wRobe = smoothstep(1.08, 0.14, inP.y);
    if (wRobe > 0.001) {
      float billow = sin(uPhase * 0.85 - inP.y * 3.8 + inP.z * 2.4) * 0.075 * wRobe;
      float trail = (uAnimState == 1) ? -0.14 * wRobe : -0.04 * wRobe;
      p.x += billow + trail;
      p.z += cos(uPhase * 0.70 + inP.y * 3.1) * 0.045 * wRobe;
    }

    float torsoPitch = (uAnimState == 1) ? -0.18 : (sin(uPhase * 0.45) * 0.05 - 0.04);
    float castPitch = 0.26 + sin(uPhase * 0.55) * 0.12;
    float castYawIn = 0.22;
    if (uAnimState == 2) {
      if (uAnimT < 0.38) {
        float e = uAnimT / 0.38;
        torsoPitch = mix(-0.04, 0.20, e);
        castPitch = mix(0.26, 1.32, e);
        castYawIn = mix(0.22, -0.24, e);
      } else {
        float e = clamp((uAnimT - 0.38) / 0.42, 0.0, 1.0);
        torsoPitch = mix(0.20, -0.26, e);
        castPitch = mix(1.32, 0.88, e);
        castYawIn = mix(-0.24, 0.62, e);
      }
    } else if (uAnimState == 6) {
      float d = clamp(uAnimT * 1.6, 0.0, 1.0);
      torsoPitch = -0.24 * d;
      hoverY = mix(0.22, 0.0, d);
    }

    float wUpper = smoothstep(1.02, 1.32, inP.y);
    if (wUpper > 0.001) {
      vec3 waist = vec3(0.0, 1.12, 0.0);
      p = waist + rotZ(p - waist, torsoPitch * wUpper);
      n = rotZ(n, torsoPitch * wUpper);
    }

    float wArm = smoothstep(0.96, 1.24, inP.y) * (1.0 - smoothstep(1.74, 1.92, inP.y)) * smoothstep(0.24, 0.42, abs(inP.z));
    if (wArm > 0.001) {
      float sgn = (inP.z < 0.0) ? 1.0 : -1.0;
      vec3 sh = vec3(0.0, 1.56, (inP.z < 0.0) ? -0.32 : 0.32);
      p = sh + rotYLocal(rotZ(p - sh, castPitch * wArm), sgn * castYawIn * wArm);
      n = rotYLocal(rotZ(n, castPitch * wArm), sgn * castYawIn * wArm);
    }

    p.y += hoverY;
    if (uAnimState == 6) {
      float d = clamp(uAnimT * 1.6, 0.0, 1.0);
      d = d * d * (3.0 - 2.0 * d);
      vec3 ankle = vec3(0.0, 0.14, 0.0);
      p = ankle + rotXLocal(rotZ(p - ankle, -1.32 * d), 0.22 * d);
      n = rotXLocal(rotZ(n, -1.32 * d), 0.22 * d);
    }
    return;
  }

  // ==========================================================================
  // RIG 8: WINGED ARCH-DEMON OVERLORD BOSS (3D Beating Dorsal Bat-Wings + Slam)
  // ==========================================================================
  if (uRigType == 8) {
    // 1. Isolate dorsal 3D bat-wings (wingspan |z| in 0.58..1.81, height y > 1.38, arched behind shoulders at x < 0.08)
    float wWing = smoothstep(0.54, 0.84, abs(inP.z)) * smoothstep(1.36, 1.72, inP.y) * smoothstep(0.14, -0.10, inP.x);
    if (wWing > 0.001) {
      float flapRate = (uAnimState == 1 || uAnimState == 2) ? 0.95 : 0.58;
      float flap = sin(uPhase * flapRate) * ((uAnimState == 2) ? 0.52 : 0.38);
      if (uAnimState == 6) flap = -0.55 * clamp(uAnimT * 1.5, 0.0, 1.0);
      float sgn = (inP.z < 0.0) ? -1.0 : 1.0;
      vec3 wingSocket = vec3(-0.22, 2.02, sgn * 0.48);
      float yawFlap = sgn * flap * wWing;
      float rollFlap = -sgn * flap * 0.42 * wWing;
      p = wingSocket + rotXLocal(rotYLocal(p - wingSocket, yawFlap), rollFlap);
      n = rotXLocal(rotYLocal(n, yawFlap), rollFlap);
    }

    // 2. Heavy cloven-hoof 2-joint boss stride
    applyBipedLegs(inP, p, n, 1.24, 0.62, 0.32, 0.54, 0.72, 0.14);

    // 3. Armored Furnace Torso & Dual Clawed Gauntlet Shockwave Smash (masked by 1 - wWing so wings keep clean socket pivot)
    float wBodyArm = (1.0 - wWing) * smoothstep(1.05, 1.38, inP.y) * (1.0 - smoothstep(2.22, 2.46, inP.y)) * smoothstep(0.42, 0.64, abs(inP.z));
    float torsoPitch = (uAnimState == 1) ? -0.16 : -0.05;
    float armSlam = 0.38 + sin(uPhase * 0.45) * 0.08;
    if (uAnimState == 2) {
      if (uAnimT < 0.38) {
        float e = uAnimT / 0.38;
        torsoPitch = mix(-0.05, 0.22, e);
        armSlam = mix(0.38, 1.72, e);
      } else if (uAnimT < 0.62) {
        float e = (uAnimT - 0.38) / 0.24;
        torsoPitch = mix(0.22, -0.44, e);
        armSlam = mix(1.72, 0.12, e);
      } else {
        float e = (uAnimT - 0.62) / 0.38;
        torsoPitch = mix(-0.44, -0.05, e);
        armSlam = mix(0.12, 0.38, e);
      }
    } else if (uAnimState == 6) {
      torsoPitch = -0.22 * clamp(uAnimT * 1.5, 0.0, 1.0);
    }

    float wUpper = smoothstep(1.18, 1.56, inP.y);
    if (wUpper > 0.001) {
      vec3 waist = vec3(0.0, 1.28, 0.0);
      p = waist + rotZ(p - waist, torsoPitch * wUpper);
      n = rotZ(n, torsoPitch * wUpper);
    }
    if (wBodyArm > 0.001) {
      vec3 sh = vec3(0.0, 2.10, (inP.z < 0.0) ? -0.54 : 0.54);
      p = sh + rotZ(p - sh, armSlam * wBodyArm);
      n = rotZ(n, armSlam * wBodyArm);
    }
    if (uAnimState == 1) p.y += abs(sin(uPhase * 0.95)) * 0.085;
    else if (uAnimState == 6) {
      float d = clamp(uAnimT * 1.5, 0.0, 1.0);
      d = d * d * (3.0 - 2.0 * d);
      vec3 ankle = vec3(0.0, 0.18, 0.0);
      p = ankle + rotXLocal(rotZ(p - ankle, -1.30 * d), -0.18 * d);
      n = rotXLocal(rotZ(n, -1.30 * d), -0.18 * d);
    }
  }
}
`;

export function arteryRigTypeForUnit(unit, partBone) {
  if (!unit) return 0;
  if (partBone === 'rifle') return 4;
  if (partBone === 'axe') return 5;
  switch (unit.kind) {
    case 1: return 3; // M41 Bulldog Tank
    case 2: return 2; // Hellbrute Minotaur
    case 3: return 6; // Gore-Stalker Hellhound
    case 4: return 7; // Abyssal Demon Warlock
    case 5: return 8; // Winged Arch-Demon Overlord Boss
    default: return 1; // SCAR-H Marine Infantry
  }
}

export function arteryAnimFreqForKind(kind) {
  switch (kind) {
    case 1: return 7.5;  // Tank suspension rhythm
    case 2: return 8.8;  // Hellbrute heavy stomp
    case 3: return 13.6; // Gore-Stalker fast bounding gallop
    case 4: return 6.4;  // Warlock occult hover & robe billow
    case 5: return 7.2;  // Winged Arch-Demon boss wingbeat & stride
    default: return 11.4; // Marine tactical sprint
  }
}

/**
 * Exact drum rotation angle (around local +X) that locks painted symbol `symId` (0..5)
 * squarely upright in the front (+Z) window of the 3D Slot Machine!
 */
export function slotDrumAngleForSymbol(symId) {
  return ((Number(symId) || 0) % 6) * (Math.PI / 3);
}

/**
 * Builds a true 24-facet 3D cylindrical casino reel drum UV-mapped to `emblems-atlas.webp`
 * (6 painted symbols x 4 smooth cylinder facets = 24 circumference facets) + war-brass side flanges!
 */
export function buildTexturedSlotDrumGroups(opts = {}) {
  const R = opts.radius ?? 0.275;
  const W = opts.width ?? 0.265;
  const subPerSym = opts.subPerSym ?? 4;
  const totalSegs = 6 * subPerSym;
  const hx = W * 0.5;

  const stripPos = new Float32Array(totalSegs * 6 * 3);
  const stripNrm = new Float32Array(totalSegs * 6 * 3);
  const stripUvs = new Float32Array(totalSegs * 6 * 2);
  let sv = 0;

  for (let s = 0; s < 6; s++) {
    const thetaCenter = s * (Math.PI / 3);
    const thetaMin = thetaCenter - Math.PI / 6;
    const uLeft = (s + 0.04) / 6.0;
    const uRight = (s + 0.96) / 6.0;

    for (let j = 0; j < subPerSym; j++) {
      const f0 = j / subPerSym;
      const f1 = (j + 1) / subPerSym;
      const a0 = thetaMin + f0 * (Math.PI / 3);
      const a1 = thetaMin + f1 * (Math.PI / 3);

      const y0 = R * Math.sin(a0), z0 = R * Math.cos(a0);
      const y1 = R * Math.sin(a1), z1 = R * Math.cos(a1);
      const ny0 = Math.sin(a0), nz0 = Math.cos(a0);
      const ny1 = Math.sin(a1), nz1 = Math.cos(a1);

      // Larger theta corresponds to higher +Y in the front (+Z) slot window -> smaller glTF/WebGL2 V (top of image = 0.04)!
      const v0 = 0.96 - f0 * 0.92;
      const v1 = 0.96 - f1 * 0.92;

      const quad = [
        { x: -hx, y: y0, z: z0, ny: ny0, nz: nz0, u: uLeft,  v: v0 },
        { x:  hx, y: y0, z: z0, ny: ny0, nz: nz0, u: uRight, v: v0 },
        { x:  hx, y: y1, z: z1, ny: ny1, nz: nz1, u: uRight, v: v1 },
        { x: -hx, y: y0, z: z0, ny: ny0, nz: nz0, u: uLeft,  v: v0 },
        { x:  hx, y: y1, z: z1, ny: ny1, nz: nz1, u: uRight, v: v1 },
        { x: -hx, y: y1, z: z1, ny: ny1, nz: nz1, u: uLeft,  v: v1 },
      ];

      for (const q of quad) {
        stripPos[sv * 3]     = q.x;
        stripPos[sv * 3 + 1] = q.y;
        stripPos[sv * 3 + 2] = q.z;
        stripNrm[sv * 3]     = 0;
        stripNrm[sv * 3 + 1] = q.ny;
        stripNrm[sv * 3 + 2] = q.nz;
        stripUvs[sv * 2]     = q.u;
        stripUvs[sv * 2 + 1] = q.v;
        sv++;
      }
    }
  }

  // Hammered war-brass end-cap discs + rim flanges on left (-X) and right (+X) sides of each reel drum
  const capSegs = 18;
  const flangeR = R * 1.045;
  const capPos = new Float32Array(capSegs * 2 * 3 * 3);
  const capNrm = new Float32Array(capSegs * 2 * 3 * 3);
  const capUvs = new Float32Array(capSegs * 2 * 3 * 2);
  let cv = 0;

  for (const side of [-1, 1]) {
    const x = side * (hx + 0.004);
    for (let i = 0; i < capSegs; i++) {
      const a0 = (i / capSegs) * Math.PI * 2;
      const a1 = ((i + 1) / capSegs) * Math.PI * 2;
      const y0 = flangeR * Math.sin(a0), z0 = flangeR * Math.cos(a0);
      const y1 = flangeR * Math.sin(a1), z1 = flangeR * Math.cos(a1);
      const pts = side > 0
        ? [[x, 0, 0], [x, y1, z1], [x, y0, z0]]
        : [[x, 0, 0], [x, y0, z0], [x, y1, z1]];
      for (const p of pts) {
        capPos[cv * 3]     = p[0];
        capPos[cv * 3 + 1] = p[1];
        capPos[cv * 3 + 2] = p[2];
        capNrm[cv * 3]     = side;
        capNrm[cv * 3 + 1] = 0;
        capNrm[cv * 3 + 2] = 0;
        capUvs[cv * 2]     = 0.5 + (p[2] / (flangeR * 2));
        capUvs[cv * 2 + 1] = 0.5 + (p[1] / (flangeR * 2));
        cv++;
      }
    }
  }

  return [
    {
      bone: null,
      mat: 'tex_slot_emblems',
      baseCol: [1.0, 1.0, 1.0],
      positions: stripPos,
      normals: stripNrm,
      uvs: stripUvs,
      vertexCount: sv,
    },
    {
      bone: null,
      mat: 'tex_gold',
      baseCol: [0.92, 0.72, 0.24],
      positions: capPos,
      normals: capNrm,
      uvs: capUvs,
      vertexCount: cv,
    },
  ];
}
