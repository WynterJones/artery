// Artery Engine — Hierarchical Skeletal Pose, 2-Bone Arm IK & Dual-Quaternion GPU Skinning (`artery-anim.js`)
// Replaces spatial AABB vertex heuristics with:
//   1. Connected-mesh topological bone weights (`layout(location=5) in vec4 aJoints; layout(location=6) in vec4 aWeights;`)
//   2. Per-instance CPU hierarchical skeleton + 2-Bone Analytical Arm IK (evaluated ONCE per unit, zero heap allocations)
//   3. Branchless 16-bone Dual-Quaternion GPU vertex skinning (`uBoneQr[16]`, `uBoneQd[16]`) — volume-preserving elbows/knees,
//      zero shin/boot polygon tearing, zero candy-wrapper forearm pinching, and 1:1 kinematically welded hand weapons!

import { ARTERY_CLIP_STATES, sampleAuthoredClip, ArteryClipMixer } from './artery-clips.js?v=b5b7ea07f8';
export { ARTERY_CLIP_STATES, ArteryClipMixer };

export const NUM_ARTERY_BONES = 16;

// Canonical Bone IDs across all Artery Rigs:
export const BONE_PELVIS  = 0;  // Root / Pelvis / Tank Hull
export const BONE_SPINE   = 1;  // Upper Torso / Chest / Tank Turret
export const BONE_HEAD    = 2;  // Head & Neck / Tank 90mm Cannon Barrel
export const BONE_THIGH_L = 3;  // Left Thigh (-Z)
export const BONE_SHIN_L  = 4;  // Left Shin & Boot (-Z)
export const BONE_THIGH_R = 5;  // Right Thigh (+Z)
export const BONE_SHIN_R  = 6;  // Right Shin & Boot (+Z)
export const BONE_ARM_L   = 7;  // Left Upper Arm (-Z)
export const BONE_FORE_L  = 8;  // Left Forearm & Hand (-Z)
export const BONE_ARM_R   = 9;  // Right Upper Arm (+Z)
export const BONE_FORE_R  = 10; // Right Forearm & Hand (+Z)
export const BONE_EXTRA_L = 11; // Arch-Demon Left Wing Inner / Warlock Robe Mid
export const BONE_EXTRA_R = 12; // Arch-Demon Right Wing Inner / Warlock Robe Hem
export const BONE_TIP_L   = 13; // Arch-Demon Left Wing Outer / Gore-Stalker Tail Base
export const BONE_TIP_R   = 14; // Arch-Demon Right Wing Outer / Gore-Stalker Tail Tip
export const BONE_WEAPON  = 15; // Attached Rifle / Molten Great-Axe

// Exact calibrated Marine SCAR-H rest grip transform (shared between `placeWeaponGroups` and 2-Bone Arm IK!)
export const MARINE_RIFLE_REST = {
  bone: 'rifle',
  jointId: BONE_WEAPON,
  scale: 0.90,
  rotYRad: -0.14,
  translate: [0.23, 1.14, 0.13],
};

// Exact calibrated Hellbrute Great-Axe rest grip transform (welded 1:1 to Right Clawed Fist `BONE_FORE_R`!)
export const HELLBRUTE_AXE_REST = {
  bone: 'axe',
  jointId: BONE_WEAPON,
  scale: 0.94,
  rotZRad: -0.88,
  translate: [0.08, 1.26, 0.92],
};

// Anatomical Bone Segments & Topological Seed Specs for `assignTopologicalSkinWeights`
export const RIG_SPECS = {
  marine: {
    sigma: 0.135,
    pivots: {
      [BONE_PELVIS]:  [ 0.00, 0.90,  0.00],
      [BONE_SPINE]:   [ 0.00, 1.08,  0.00],
      [BONE_HEAD]:    [ 0.01, 1.62,  0.00],
      [BONE_THIGH_L]: [ 0.01, 0.88, -0.15],
      [BONE_SHIN_L]:  [ 0.03, 0.49, -0.17],
      [BONE_THIGH_R]: [ 0.01, 0.88,  0.15],
      [BONE_SHIN_R]:  [ 0.03, 0.49,  0.17],
      [BONE_ARM_L]:   [ 0.00, 1.44, -0.22],
      [BONE_FORE_L]:  [ 0.04, 1.22, -0.44],
      [BONE_ARM_R]:   [ 0.00, 1.44,  0.22],
      [BONE_FORE_R]:  [ 0.04, 1.22,  0.44],
      [BONE_WEAPON]:  [ 0.23, 1.14,  0.13],
      handL:          [ 0.09, 0.99, -0.62],
      handR:          [ 0.09, 0.99,  0.62],
    },
    bones: [
      { id: BONE_PELVIS,  segA: [0.00, 0.86, 0.00],  segB: [0.00, 1.00, 0.00],  seedRadius: 0.30, filter: (x,y,z) => y >= 0.82 && y <= 1.04 && Math.abs(z) < 0.20 },
      { id: BONE_SPINE,   segA: [0.01, 1.08, 0.00],  segB: [0.01, 1.52, 0.00],  seedRadius: 0.32, filter: (x,y,z) => y >= 1.04 && y <= 1.56 && Math.abs(z) < 0.20 },
      { id: BONE_HEAD,    segA: [0.02, 1.64, 0.00],  segB: [0.04, 1.93, 0.00],  seedRadius: 0.24, filter: (x,y,z) => y >= 1.60 && Math.abs(z) < 0.22 },
      { id: BONE_THIGH_L, segA: [0.01, 0.84, -0.15], segB: [0.03, 0.52, -0.17], seedRadius: 0.11, filter: (x,y,z) => z < -0.02 && Math.abs(z) < 0.34 && y >= 0.50 && y <= 0.86 },
      { id: BONE_SHIN_L,  segA: [0.03, 0.45, -0.17], segB: [0.05, 0.04, -0.19], seedRadius: 0.13, filter: (x,y,z) => z < -0.02 && Math.abs(z) < 0.36 && y < 0.46 },
      { id: BONE_THIGH_R, segA: [0.01, 0.84,  0.15], segB: [0.03, 0.52,  0.17], seedRadius: 0.11, filter: (x,y,z) => z >  0.02 && Math.abs(z) < 0.34 && y >= 0.50 && y <= 0.86 },
      { id: BONE_SHIN_R,  segA: [0.03, 0.45,  0.17], segB: [0.05, 0.04,  0.19], seedRadius: 0.13, filter: (x,y,z) => z >  0.02 && Math.abs(z) < 0.36 && y < 0.46 },
      { id: BONE_ARM_L,   segA: [0.00, 1.43, -0.24], segB: [0.04, 1.23, -0.43], seedRadius: 0.09, filter: (x,y,z) => z < -0.22 && y > 1.18 && y < 1.54 },
      { id: BONE_FORE_L,  segA: [0.05, 1.19, -0.46], segB: [0.09, 0.96, -0.65], seedRadius: 0.10, filter: (x,y,z) => z < -0.42 && y > 0.84 && y <= 1.22 },
      { id: BONE_ARM_R,   segA: [0.00, 1.43,  0.24], segB: [0.04, 1.23,  0.43], seedRadius: 0.09, filter: (x,y,z) => z >  0.22 && y > 1.18 && y < 1.54 },
      { id: BONE_FORE_R,  segA: [0.05, 1.19,  0.46], segB: [0.09, 0.96,  0.65], seedRadius: 0.10, filter: (x,y,z) => z >  0.42 && y > 0.84 && y <= 1.22 },
    ],
  },

  hellbrute: {
    sigma: 0.175,
    pivots: {
      [BONE_PELVIS]:  [ 0.00, 1.06,  0.00],
      [BONE_SPINE]:   [-0.02, 1.28,  0.00],
      [BONE_HEAD]:    [ 0.04, 2.06,  0.00],
      [BONE_THIGH_L]: [ 0.00, 1.02, -0.28],
      [BONE_SHIN_L]:  [-0.02, 0.52, -0.32],
      [BONE_THIGH_R]: [ 0.00, 1.02,  0.28],
      [BONE_SHIN_R]:  [-0.02, 0.52,  0.32],
      [BONE_ARM_L]:   [-0.02, 1.80, -0.44],
      [BONE_FORE_L]:  [ 0.04, 1.52, -0.74],
      [BONE_ARM_R]:   [-0.02, 1.80,  0.44],
      [BONE_FORE_R]:  [ 0.04, 1.52,  0.74],
      [BONE_WEAPON]:  [ 0.04, 1.52,  0.74],
      handL:          [ 0.08, 1.26, -0.92],
      handR:          [ 0.08, 1.26,  0.92],
    },
    bones: [
      { id: BONE_PELVIS,  segA: [0.00, 1.00, 0.00],   segB: [0.00, 1.22, 0.00],   seedRadius: 0.44, filter: (x,y,z) => y >= 0.96 && y <= 1.26 && Math.abs(z) < 0.34 },
      { id: BONE_SPINE,   segA: [-0.01,1.30, 0.00],   segB: [0.00, 1.96, 0.00],   seedRadius: 0.48, filter: (x,y,z) => y >= 1.26 && y <= 2.02 && Math.abs(z) < 0.36 },
      { id: BONE_HEAD,    segA: [0.04, 2.08, 0.00],   segB: [0.12, 2.52, 0.00],   seedRadius: 0.42, filter: (x,y,z) => y >= 2.04 },
      { id: BONE_THIGH_L, segA: [0.00, 0.96, -0.28],  segB: [-0.02,0.56, -0.32],  seedRadius: 0.16, filter: (x,y,z) => z < -0.05 && Math.abs(z) < 0.56 && y >= 0.54 && y <= 0.98 },
      { id: BONE_SHIN_L,  segA: [-0.02,0.48, -0.32],  segB: [0.00, 0.06, -0.36],  seedRadius: 0.18, filter: (x,y,z) => z < -0.06 && Math.abs(z) < 0.60 && y < 0.50 },
      { id: BONE_THIGH_R, segA: [0.00, 0.96,  0.28],  segB: [-0.02,0.56,  0.32],  seedRadius: 0.16, filter: (x,y,z) => z >  0.05 && Math.abs(z) < 0.56 && y >= 0.54 && y <= 0.98 },
      { id: BONE_SHIN_R,  segA: [-0.02,0.48,  0.32],  segB: [0.00, 0.06,  0.36],  seedRadius: 0.18, filter: (x,y,z) => z >  0.06 && Math.abs(z) < 0.60 && y < 0.50 },
      { id: BONE_ARM_L,   segA: [-0.02,1.78, -0.46],  segB: [0.03, 1.54, -0.72],  seedRadius: 0.15, filter: (x,y,z) => z < -0.42 && y >= 1.50 && y <= 2.10 },
      { id: BONE_FORE_L,  segA: [0.04, 1.48, -0.76],  segB: [0.08, 1.18, -0.96],  seedRadius: 0.16, filter: (x,y,z) => z < -0.64 && y >= 1.04 && y < 1.52 },
      { id: BONE_ARM_R,   segA: [-0.02,1.78,  0.46],  segB: [0.03, 1.54,  0.72],  seedRadius: 0.15, filter: (x,y,z) => z >  0.42 && y >= 1.50 && y <= 2.10 },
      { id: BONE_FORE_R,  segA: [0.04, 1.48,  0.76],  segB: [0.08, 1.18,  0.96],  seedRadius: 0.16, filter: (x,y,z) => z >  0.64 && y >= 1.04 && y < 1.52 },
    ],
  },

  goreStalker: {
    sigma: 0.135,
    pivots: {
      [BONE_PELVIS]:  [-0.02, 0.76,  0.00],
      [BONE_SPINE]:   [ 0.14, 0.92,  0.00],
      [BONE_HEAD]:    [ 0.36, 1.34,  0.00],
      [BONE_THIGH_L]: [ 0.02, 0.72, -0.20],
      [BONE_SHIN_L]:  [ 0.14, 0.36, -0.23],
      [BONE_THIGH_R]: [ 0.02, 0.72,  0.20],
      [BONE_SHIN_R]:  [ 0.14, 0.36,  0.23],
      [BONE_ARM_L]:   [ 0.16, 1.04, -0.38],
      [BONE_FORE_L]:  [ 0.18, 0.74, -0.64],
      [BONE_ARM_R]:   [ 0.16, 1.04,  0.38],
      [BONE_FORE_R]:  [ 0.18, 0.74,  0.64],
      [BONE_TIP_L]:   [-0.24, 0.78,  0.00],
      [BONE_TIP_R]:   [-0.54, 0.94,  0.00],
    },
    bones: [
      { id: BONE_PELVIS,  segA: [-0.14,0.72, 0.00],  segB: [0.10, 0.84, 0.00],  seedRadius: 0.13, filter: (x,y,z) => x > -0.22 && x < 0.16 && y >= 0.64 && y <= 0.92 && Math.abs(z) < 0.24 },
      { id: BONE_SPINE,   segA: [0.14, 0.90, 0.00],  segB: [0.34, 1.24, 0.00],  seedRadius: 0.16, filter: (x,y,z) => x >= 0.06 && y >= 0.86 && y <= 1.32 && Math.abs(z) < 0.32 },
      { id: BONE_HEAD,    segA: [0.38, 1.34, 0.00],  segB: [0.68, 1.64, 0.00],  seedRadius: 0.18, filter: (x,y,z) => x >= 0.24 && y >= 1.30 },
      { id: BONE_THIGH_L, segA: [0.02, 0.68, -0.20], segB: [0.12, 0.40, -0.23], seedRadius: 0.10, filter: (x,y,z) => z < -0.04 && z > -0.44 && y >= 0.38 && y <= 0.72 && x > -0.22 },
      { id: BONE_SHIN_L,  segA: [0.14, 0.34, -0.23], segB: [0.19, 0.05, -0.27], seedRadius: 0.12, filter: (x,y,z) => z < -0.06 && z > -0.46 && y < 0.36 },
      { id: BONE_THIGH_R, segA: [0.02, 0.68,  0.20], segB: [0.12, 0.40,  0.23], seedRadius: 0.10, filter: (x,y,z) => z >  0.04 && z <  0.44 && y >= 0.38 && y <= 0.72 && x > -0.22 },
      { id: BONE_SHIN_R,  segA: [0.14, 0.34,  0.23], segB: [0.19, 0.05,  0.27], seedRadius: 0.12, filter: (x,y,z) => z >  0.06 && z <  0.46 && y < 0.36 },
      { id: BONE_ARM_L,   segA: [0.16, 1.02, -0.40], segB: [0.18, 0.78, -0.62], seedRadius: 0.11, filter: (x,y,z) => z < -0.38 && y >= 0.74 && y <= 1.18 },
      { id: BONE_FORE_L,  segA: [0.18, 0.72, -0.66], segB: [0.19, 0.46, -0.82], seedRadius: 0.12, filter: (x,y,z) => z < -0.58 && y < 0.76 },
      { id: BONE_ARM_R,   segA: [0.16, 1.02,  0.40], segB: [0.18, 0.78,  0.62], seedRadius: 0.11, filter: (x,y,z) => z >  0.38 && y >= 0.74 && y <= 1.18 },
      { id: BONE_FORE_R,  segA: [0.18, 0.72,  0.66], segB: [0.19, 0.46,  0.82], seedRadius: 0.12, filter: (x,y,z) => z >  0.58 && y < 0.76 },
      { id: BONE_TIP_L,   segA: [-0.26,0.78,  0.00], segB: [-0.52,0.92,  0.00], seedRadius: 0.11, filter: (x,y,z) => x < -0.24 && x >= -0.56 },
      { id: BONE_TIP_R,   segA: [-0.56,0.95,  0.00], segB: [-0.84,1.12,  0.00], seedRadius: 0.12, filter: (x,y,z) => x < -0.54 },
    ],
  },

  demonWarlock: {
    sigma: 0.165,
    pivots: {
      [BONE_PELVIS]:  [ 0.00, 1.14,  0.00],
      [BONE_SPINE]:   [ 0.04, 1.36,  0.00],
      [BONE_HEAD]:    [ 0.06, 1.96,  0.00],
      [BONE_ARM_L]:   [ 0.04, 1.62, -0.30],
      [BONE_FORE_L]:  [ 0.10, 1.36, -0.52],
      [BONE_ARM_R]:   [ 0.04, 1.62,  0.30],
      [BONE_FORE_R]:  [ 0.10, 1.36,  0.52],
      [BONE_EXTRA_L]: [-0.06, 0.86,  0.00],
      [BONE_EXTRA_R]: [-0.16, 0.44,  0.00],
    },
    bones: [
      { id: BONE_PELVIS,  segA: [0.00, 0.96, 0.00],  segB: [0.02, 1.28, 0.00],  seedRadius: 0.42, filter: (x,y,z) => y >= 0.92 && y <= 1.32 && Math.abs(z) < 0.24 },
      { id: BONE_SPINE,   segA: [0.06, 1.36, 0.00],  segB: [0.06, 1.88, 0.00],  seedRadius: 0.44, filter: (x,y,z) => y >= 1.32 && y <= 1.92 && Math.abs(z) < 0.23 },
      { id: BONE_HEAD,    segA: [0.08, 1.98, 0.00],  segB: [0.16, 2.38, 0.00],  seedRadius: 0.32, filter: (x,y,z) => y >= 1.94 },
      { id: BONE_ARM_L,   segA: [0.04, 1.60, -0.32], segB: [0.09, 1.38, -0.50], seedRadius: 0.11, filter: (x,y,z) => z < -0.28 && y >= 1.34 && y <= 1.84 },
      { id: BONE_FORE_L,  segA: [0.11, 1.34, -0.54], segB: [0.16, 1.10, -0.72], seedRadius: 0.12, filter: (x,y,z) => z < -0.50 && y >= 0.96 && y < 1.38 },
      { id: BONE_ARM_R,   segA: [0.04, 1.60,  0.32], segB: [0.09, 1.38,  0.50], seedRadius: 0.11, filter: (x,y,z) => z >  0.28 && y >= 1.34 && y <= 1.84 },
      { id: BONE_FORE_R,  segA: [0.11, 1.34,  0.54], segB: [0.16, 1.10,  0.72], seedRadius: 0.12, filter: (x,y,z) => z >  0.50 && y >= 0.96 && y < 1.38 },
      { id: BONE_EXTRA_L, segA: [-0.08,0.86,  0.00], segB: [-0.14,0.52,  0.00], seedRadius: 0.24, filter: (x,y,z) => y >= 0.46 && y < 0.90 && Math.abs(z) < 0.44 },
      { id: BONE_EXTRA_R, segA: [-0.18,0.42,  0.00], segB: [-0.22,0.06,  0.00], seedRadius: 0.26, filter: (x,y,z) => y < 0.46 && Math.abs(z) < 0.46 },
    ],
  },

  archDemon: {
    sigma: 0.22,
    pivots: {
      [BONE_PELVIS]:  [ 0.12, 1.24,  0.00],
      [BONE_SPINE]:   [ 0.12, 1.56,  0.00],
      [BONE_HEAD]:    [ 0.24, 2.72,  0.00],
      [BONE_THIGH_L]: [ 0.12, 1.20, -0.34],
      [BONE_SHIN_L]:  [ 0.12, 0.60, -0.42],
      [BONE_THIGH_R]: [ 0.12, 1.20,  0.34],
      [BONE_SHIN_R]:  [ 0.12, 0.60,  0.42],
      [BONE_ARM_L]:   [ 0.12, 2.14, -0.52],
      [BONE_FORE_L]:  [ 0.11, 1.62, -0.92],
      [BONE_ARM_R]:   [ 0.12, 2.14,  0.52],
      [BONE_FORE_R]:  [ 0.11, 1.62,  0.92],
      [BONE_EXTRA_L]: [-0.26, 2.12, -0.56],
      [BONE_EXTRA_R]: [-0.26, 2.12,  0.56],
      [BONE_TIP_L]:   [-0.64, 2.24, -1.24],
      [BONE_TIP_R]:   [-0.64, 2.24,  1.24],
    },
    bones: [
      { id: BONE_PELVIS,  segA: [0.22, 1.14, 0.00],   segB: [0.22, 1.48, 0.00],   seedRadius: 0.68, filter: (x,y,z) => y >= 1.08 && y <= 1.52 && Math.abs(z) < 0.42 && x > -0.24 },
      { id: BONE_SPINE,   segA: [0.24, 1.56, 0.00],   segB: [0.24, 2.60, 0.00],   seedRadius: 0.72, filter: (x,y,z) => y >= 1.52 && y <= 2.66 && Math.abs(z) < 0.44 && x > -0.20 },
      { id: BONE_HEAD,    segA: [0.26, 2.72, 0.00],   segB: [0.34, 3.24, 0.00],   seedRadius: 0.65, filter: (x,y,z) => y >= 2.70 && x > -0.15 },
      { id: BONE_THIGH_L, segA: [0.12, 1.14, -0.34],  segB: [0.12, 0.66, -0.40],  seedRadius: 0.18, filter: (x,y,z) => z < -0.06 && Math.abs(z) < 0.68 && y >= 0.62 && y <= 1.18 },
      { id: BONE_SHIN_L,  segA: [0.12, 0.56, -0.42],  segB: [0.13, 0.08, -0.48],  seedRadius: 0.22, filter: (x,y,z) => z < -0.10 && Math.abs(z) < 0.74 && y < 0.60 },
      { id: BONE_THIGH_R, segA: [0.12, 1.14,  0.34],  segB: [0.12, 0.66,  0.40],  seedRadius: 0.18, filter: (x,y,z) => z >  0.06 && Math.abs(z) < 0.68 && y >= 0.62 && y <= 1.18 },
      { id: BONE_SHIN_R,  segA: [0.12, 0.56,  0.42],  segB: [0.13, 0.08,  0.48],  seedRadius: 0.22, filter: (x,y,z) => z >  0.10 && Math.abs(z) < 0.74 && y < 0.60 },
      { id: BONE_ARM_L,   segA: [0.12, 2.10, -0.56],  segB: [0.11, 1.68, -0.88],  seedRadius: 0.18, filter: (x,y,z) => z < -0.52 && x > -0.18 && y >= 1.64 && y <= 2.42 },
      { id: BONE_FORE_L,  segA: [0.11, 1.58, -0.94],  segB: [0.13, 1.18, -1.06],  seedRadius: 0.18, filter: (x,y,z) => z < -0.74 && x > -0.16 && y >= 0.98 && y < 1.64 },
      { id: BONE_ARM_R,   segA: [0.12, 2.10,  0.56],  segB: [0.11, 1.68,  0.88],  seedRadius: 0.18, filter: (x,y,z) => z >  0.52 && x > -0.18 && y >= 1.64 && y <= 2.42 },
      { id: BONE_FORE_R,  segA: [0.11, 1.58,  0.94],  segB: [0.13, 1.18,  1.06],  seedRadius: 0.18, filter: (x,y,z) => z >  0.74 && x > -0.16 && y >= 0.98 && y < 1.64 },
      { id: BONE_EXTRA_L, segA: [-0.28,2.14, -0.58],  segB: [-0.62,2.28, -1.20],  seedRadius: 0.24, filter: (x,y,z) => z < -0.50 && x < -0.20 && y >= 1.56, forbid: (x,y,z) => y < 1.28 || (x > 0.04 && Math.abs(z) < 1.15) },
      { id: BONE_EXTRA_R, segA: [-0.28,2.14,  0.58],  segB: [-0.62,2.28,  1.20],  seedRadius: 0.24, filter: (x,y,z) => z >  0.50 && x < -0.20 && y >= 1.56, forbid: (x,y,z) => y < 1.28 || (x > 0.04 && Math.abs(z) < 1.15) },
      { id: BONE_TIP_L,   segA: [-0.64,2.24, -1.24],  segB: [-0.74,2.12, -1.80],  seedRadius: 0.26, filter: (x,y,z) => z < -1.16 && x < -0.35 && y >= 1.56, forbid: (x,y,z) => y < 1.28 || (x > 0.04 && Math.abs(z) < 1.15) },
      { id: BONE_TIP_R,   segA: [-0.64,2.24,  1.24],  segB: [-0.74,2.12,  1.80],  seedRadius: 0.26, filter: (x,y,z) => z >  1.16 && x < -0.35 && y >= 1.56, forbid: (x,y,z) => y < 1.28 || (x > 0.04 && Math.abs(z) < 1.15) },
    ],
  },
};

function makeStylizedBipedRigSpec(h = 1.72, widthScale = 1.0) {
  const s = h / 1.90;
  const w = s * widthScale;
  return {
    sigma: 0.14 * s,
    pivots: {
      [BONE_PELVIS]:  [0.00, 0.46 * h,  0.00],
      [BONE_SPINE]:   [0.00, 0.56 * h,  0.00],
      [BONE_HEAD]:    [0.01, 0.78 * h,  0.00],
      [BONE_THIGH_L]: [0.00, 0.44 * h, -0.15 * w],
      [BONE_SHIN_L]:  [0.01, 0.24 * h, -0.16 * w],
      [BONE_THIGH_R]: [0.00, 0.44 * h,  0.15 * w],
      [BONE_SHIN_R]:  [0.01, 0.24 * h,  0.16 * w],
      [BONE_ARM_L]:   [0.00, 0.71 * h, -0.22 * w],
      [BONE_FORE_L]:  [0.02, 0.58 * h, -0.40 * w],
      [BONE_ARM_R]:   [0.00, 0.71 * h,  0.22 * w],
      [BONE_FORE_R]:  [0.02, 0.58 * h,  0.40 * w],
    },
    bones: [
      { id: BONE_PELVIS,  segA: [0.00, 0.42 * h, 0.00],      segB: [0.00, 0.52 * h, 0.00],      seedRadius: 0.30 * w, filter: (x,y,z) => y >= 0.39 * h && y <= 0.54 * h && Math.abs(z) < 0.24 * w },
      { id: BONE_SPINE,   segA: [0.00, 0.54 * h, 0.00],      segB: [0.00, 0.75 * h, 0.00],      seedRadius: 0.32 * w, filter: (x,y,z) => y >  0.54 * h && y <= 0.77 * h && Math.abs(z) < 0.25 * w },
      { id: BONE_HEAD,    segA: [0.01, 0.78 * h, 0.00],      segB: [0.02, 0.98 * h, 0.00],      seedRadius: 0.34 * w, filter: (x,y,z) => y >  0.77 * h && Math.abs(z) < 0.38 * w },
      { id: BONE_THIGH_L, segA: [0.00, 0.42 * h, -0.15 * w], segB: [0.01, 0.25 * h, -0.16 * w], seedRadius: 0.13 * w, filter: (x,y,z) => z < -0.02 && Math.abs(z) < 0.38 * w && y >= 0.24 * h && y <= 0.44 * h },
      { id: BONE_SHIN_L,  segA: [0.01, 0.22 * h, -0.16 * w], segB: [0.02, 0.03 * h, -0.17 * w], seedRadius: 0.15 * w, filter: (x,y,z) => z < -0.02 && Math.abs(z) < 0.40 * w && y <  0.24 * h },
      { id: BONE_THIGH_R, segA: [0.00, 0.42 * h,  0.15 * w], segB: [0.01, 0.25 * h,  0.16 * w], seedRadius: 0.13 * w, filter: (x,y,z) => z >  0.02 && Math.abs(z) < 0.38 * w && y >= 0.24 * h && y <= 0.44 * h },
      { id: BONE_SHIN_R,  segA: [0.01, 0.22 * h,  0.16 * w], segB: [0.02, 0.03 * h,  0.17 * w], seedRadius: 0.15 * w, filter: (x,y,z) => z >  0.02 && Math.abs(z) < 0.40 * w && y <  0.24 * h },
      { id: BONE_ARM_L,   segA: [0.00, 0.70 * h, -0.24 * w], segB: [0.02, 0.58 * h, -0.40 * w], seedRadius: 0.12 * w, filter: (x,y,z) => z < -0.22 * w && y > 0.52 * h && y < 0.78 * h },
      { id: BONE_FORE_L,  segA: [0.02, 0.56 * h, -0.42 * w], segB: [0.04, 0.44 * h, -0.58 * w], seedRadius: 0.13 * w, filter: (x,y,z) => z < -0.36 * w && y > 0.34 * h && y <= 0.58 * h },
      { id: BONE_ARM_R,   segA: [0.00, 0.70 * h,  0.24 * w], segB: [0.02, 0.58 * h,  0.40 * w], seedRadius: 0.12 * w, filter: (x,y,z) => z >  0.22 * w && y > 0.52 * h && y < 0.78 * h },
      { id: BONE_FORE_R,  segA: [0.02, 0.56 * h,  0.42 * w], segB: [0.04, 0.44 * h,  0.58 * w], seedRadius: 0.13 * w, filter: (x,y,z) => z >  0.36 * w && y > 0.34 * h && y <= 0.58 * h },
    ],
  };
}

RIG_SPECS.foxKnight     = makeStylizedBipedRigSpec(1.72, 1.05);
RIG_SPECS.astroBot      = makeStylizedBipedRigSpec(1.65, 1.05);
RIG_SPECS.cozyWitch     = makeStylizedBipedRigSpec(1.88, 1.08);
RIG_SPECS.pandaMonk     = makeStylizedBipedRigSpec(1.78, 1.15);
RIG_SPECS.mushroomImp   = makeStylizedBipedRigSpec(1.32, 1.18);
RIG_SPECS.golemGuardian = makeStylizedBipedRigSpec(2.85, 1.28);
RIG_SPECS.slimeKing = {
  sigma: 0.18,
  pivots: {
    [BONE_PELVIS]: [0.0, 0.28, 0.0],
    [BONE_SPINE]:  [0.0, 0.62, 0.0],
    [BONE_HEAD]:   [0.0, 1.06, 0.0],
  },
  bones: [
    { id: BONE_PELVIS, segA: [0.0, 0.08, 0.0], segB: [0.0, 0.42, 0.0], seedRadius: 0.55, filter: (x,y,z) => y <= 0.46 },
    { id: BONE_SPINE,  segA: [0.0, 0.48, 0.0], segB: [0.0, 0.96, 0.0], seedRadius: 0.52, filter: (x,y,z) => y > 0.46 && y <= 1.02 },
    { id: BONE_HEAD,   segA: [0.0, 1.04, 0.0], segB: [0.0, 1.36, 0.0], seedRadius: 0.36, filter: (x,y,z) => y > 1.02 },
  ],
};

// Branchless 4-Bone Dual-Quaternion Vertex Skinning GLSL!
// Note: Static props/environments (`uRigType == 0`) bypass skinning in 1 branch so static VAOs don't need joint buffers enabled.
export const ARTERY_SKIN_GLSL = `
layout(location=5) in vec4 aJoints;
layout(location=6) in vec4 aWeights;

uniform int uRigType; // 0 = static prop/world, >0 = 16-bone Dual-Quaternion skinned rig
uniform vec4 uBoneQr[16];
uniform vec4 uBoneQd[16];

vec3 dqRotVec(vec4 q, vec3 v) {
  return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v);
}

void skinVertex(vec3 inP, vec3 inN, out vec3 p, out vec3 n) {
  if (uRigType == 0) {
    p = inP;
    n = inN;
    return;
  }

  float wSum = aWeights.x + aWeights.y + aWeights.z + aWeights.w;
  if (wSum < 0.0001) {
    p = inP;
    n = inN;
    return;
  }

  int j0 = clamp(int(aJoints.x + 0.5), 0, 15);
  int j1 = clamp(int(aJoints.y + 0.5), 0, 15);
  int j2 = clamp(int(aJoints.z + 0.5), 0, 15);
  int j3 = clamp(int(aJoints.w + 0.5), 0, 15);

  vec4 qRef = uBoneQr[j0];
  float s1 = (dot(uBoneQr[j1], qRef) < 0.0) ? -1.0 : 1.0;
  float s2 = (dot(uBoneQr[j2], qRef) < 0.0) ? -1.0 : 1.0;
  float s3 = (dot(uBoneQr[j3], qRef) < 0.0) ? -1.0 : 1.0;

  vec4 br = qRef * aWeights.x
          + uBoneQr[j1] * (aWeights.y * s1)
          + uBoneQr[j2] * (aWeights.z * s2)
          + uBoneQr[j3] * (aWeights.w * s3);
  vec4 bd = uBoneQd[j0] * aWeights.x
          + uBoneQd[j1] * (aWeights.y * s1)
          + uBoneQd[j2] * (aWeights.z * s2)
          + uBoneQd[j3] * (aWeights.w * s3);

  float norm = length(br);
  if (norm < 1e-5) {
    p = inP;
    n = inN;
    return;
  }
  float invN = 1.0 / norm;
  vec4 qr = br * invN;
  vec4 qd = bd * invN;
  // Project qd orthogonal to qr so blended dual quaternion stays strictly unit-rigid
  qd -= qr * dot(qr, qd);

  vec3 trans = 2.0 * (qr.w * qd.xyz - qd.w * qr.xyz + cross(qr.xyz, qd.xyz));
  p = dqRotVec(qr, inP) + trans;
  n = normalize(dqRotVec(qr, inN));
}
`;

// ---- Zero-GC Quaternion & Dual-Quaternion Math Scratchpad ----
const _gq = new Float32Array(NUM_ARTERY_BONES * 4);
const _gt = new Float32Array(NUM_ARTERY_BONES * 3);
const _qTmpA = new Float32Array(4);
const _qTmpB = new Float32Array(4);
const _qTmpC = new Float32Array(4);
const _vTmpA = new Float32Array(3);
const _vTmpB = new Float32Array(3);
const _vTmpC = new Float32Array(3);
const _ikShoulder = new Float32Array(3);
const _ikElbow = new Float32Array(3);
const _ikTarget = new Float32Array(3);
const _ikPole = new Float32Array(3);

function qIdent(out, o = 0) { out[o] = 0; out[o+1] = 0; out[o+2] = 0; out[o+3] = 1; }

function qFromAxisAngle(out, o, ax, ay, az, rad) {
  const half = rad * 0.5;
  const s = Math.sin(half);
  out[o]     = ax * s;
  out[o + 1] = ay * s;
  out[o + 2] = az * s;
  out[o + 3] = Math.cos(half);
}

// Match our character coordinate conventions:
//   rotZ(a): +X pitches UP toward +Y when a > 0 -> right-hand axis (0, 0, +1)
//   rotYLocal(a): (x*c - z*s, y, x*s + z*c) -> right-hand axis (0, -1, 0) (i.e. angle -a around +Y)
//   rotXLocal(a): (x, y*c - z*s, y*s + z*c) -> right-hand axis (+1, 0, 0)
function qFromZPitchYTwistXRoll(out, o, pitchZ, twistYLocal, rollX = 0) {
  qFromAxisAngle(_qTmpA, 0, 0, 0, 1, pitchZ);
  if (Math.abs(twistYLocal) > 1e-6) {
    qFromAxisAngle(_qTmpB, 0, 0, -1, 0, twistYLocal);
    qMul(_qTmpC, 0, _qTmpB, 0, _qTmpA, 0);
  } else {
    _qTmpC[0] = _qTmpA[0]; _qTmpC[1] = _qTmpA[1]; _qTmpC[2] = _qTmpA[2]; _qTmpC[3] = _qTmpA[3];
  }
  if (Math.abs(rollX) > 1e-6) {
    qFromAxisAngle(_qTmpA, 0, 1, 0, 0, rollX);
    qMul(out, o, _qTmpA, 0, _qTmpC, 0);
  } else {
    out[o] = _qTmpC[0]; out[o+1] = _qTmpC[1]; out[o+2] = _qTmpC[2]; out[o+3] = _qTmpC[3];
  }
}

function qMul(out, oo, a, ao, b, bo) {
  const ax = a[ao], ay = a[ao+1], az = a[ao+2], aw = a[ao+3];
  const bx = b[bo], by = b[bo+1], bz = b[bo+2], bw = b[bo+3];
  out[oo]     = aw*bx + ax*bw + ay*bz - az*by;
  out[oo + 1] = aw*by - ax*bz + ay*bw + az*bx;
  out[oo + 2] = aw*bz + ax*by - ay*bx + az*bw;
  out[oo + 3] = aw*bw - ax*bx - ay*by - az*bz;
}

function qRotVec(out, oo, q, qo, vx, vy, vz) {
  const qx = q[qo], qy = q[qo+1], qz = q[qo+2], qw = q[qo+3];
  const cx = qy * vz - qz * vy + qw * vx;
  const cy = qz * vx - qx * vz + qw * vy;
  const cz = qx * vy - qy * vx + qw * vz;
  out[oo]     = vx + 2.0 * (qy * cz - qz * cy);
  out[oo + 1] = vy + 2.0 * (qz * cx - qx * cz);
  out[oo + 2] = vz + 2.0 * (qx * cy - qy * cx);
}

// Shortest-arc unit quaternion rotating unit vector `u` -> unit vector `v`
function qFromUnitVecs(out, oo, ux, uy, uz, vx, vy, vz) {
  const d = ux * vx + uy * vy + uz * vz;
  if (d > 0.999995) {
    qIdent(out, oo);
    return;
  }
  if (d < -0.999995) {
    let ax = -uy, ay = ux, az = 0;
    if (Math.abs(ux) < 0.1 && Math.abs(uy) < 0.1) { ax = 0; ay = -uz; az = uy; }
    const l = Math.hypot(ax, ay, az) || 1;
    out[oo] = ax / l; out[oo+1] = ay / l; out[oo+2] = az / l; out[oo+3] = 0;
    return;
  }
  const cx = uy * vz - uz * vy;
  const cy = uz * vx - ux * vz;
  const cz = ux * vy - uy * vx;
  const w = 1.0 + d;
  const inv = 1.0 / (Math.hypot(cx, cy, cz, w) || 1);
  out[oo] = cx * inv; out[oo+1] = cy * inv; out[oo+2] = cz * inv; out[oo+3] = w * inv;
}

function resetAllBonesIdentity() {
  for (let b = 0; b < NUM_ARTERY_BONES; b++) {
    qIdent(_gq, b * 4);
    _gt[b * 3] = 0; _gt[b * 3 + 1] = 0; _gt[b * 3 + 2] = 0;
  }
}

function setRootBone(boneId, piv, qLocal, dx = 0, dy = 0, dz = 0) {
  const q4 = boneId * 4, t3 = boneId * 3;
  _gq[q4] = qLocal[0]; _gq[q4+1] = qLocal[1]; _gq[q4+2] = qLocal[2]; _gq[q4+3] = qLocal[3];
  _gt[t3]     = piv[0] + dx;
  _gt[t3 + 1] = piv[1] + dy;
  _gt[t3 + 2] = piv[2] + dz;
}

function setChildBone(boneId, parentId, piv, parentPiv, qLocal, dx = 0, dy = 0, dz = 0) {
  const pq4 = parentId * 4, pt3 = parentId * 3;
  const q4 = boneId * 4, t3 = boneId * 3;
  qMul(_gq, q4, _gq, pq4, qLocal, 0);
  const lx = (piv[0] - parentPiv[0]) + dx;
  const ly = (piv[1] - parentPiv[1]) + dy;
  const lz = (piv[2] - parentPiv[2]) + dz;
  qRotVec(_vTmpA, 0, _gq, pq4, lx, ly, lz);
  _gt[t3]     = _gt[pt3]     + _vTmpA[0];
  _gt[t3 + 1] = _gt[pt3 + 1] + _vTmpA[1];
  _gt[t3 + 2] = _gt[pt3 + 2] + _vTmpA[2];
}

/**
 * Analytical 2-Bone Arm IK (`Shoulder -> Elbow -> Hand`) writing rigid world transforms
 * directly into `armBoneId` and `foreBoneId` with ZERO forearm stretch/crush!
 */
function solveTwoBoneArmIK(armBoneId, foreBoneId, parentId, pivShoulder, pivElbow, pivHand, parentPiv, target, pole) {
  const pq4 = parentId * 4, pt3 = parentId * 3;
  // 1. Live world position of shoulder socket attached to Spine
  qRotVec(_vTmpA, 0, _gq, pq4, pivShoulder[0] - parentPiv[0], pivShoulder[1] - parentPiv[1], pivShoulder[2] - parentPiv[2]);
  const sx = _gt[pt3] + _vTmpA[0], sy = _gt[pt3+1] + _vTmpA[1], sz = _gt[pt3+2] + _vTmpA[2];
  _ikShoulder[0] = sx; _ikShoulder[1] = sy; _ikShoulder[2] = sz;

  // Rest upper & forearm vectors + exact Euclidean bone lengths
  const ruX = pivElbow[0] - pivShoulder[0], ruY = pivElbow[1] - pivShoulder[1], ruZ = pivElbow[2] - pivShoulder[2];
  const rfX = pivHand[0]  - pivElbow[0],    rfY = pivHand[1]  - pivElbow[1],    rfZ = pivHand[2]  - pivElbow[2];
  const lenA = Math.hypot(ruX, ruY, ruZ) || 0.25;
  const lenB = Math.hypot(rfX, rfY, rfZ) || 0.25;

  let dx = target[0] - sx, dy = target[1] - sy, dz = target[2] - sz;
  const rawD = Math.hypot(dx, dy, dz) || 1e-4;
  const minD = Math.abs(lenA - lenB) + 0.015;
  const maxD = (lenA + lenB) - 0.008;
  const d = Math.max(minD, Math.min(maxD, rawD));
  const ux = dx / rawD, uy = dy / rawD, uz = dz / rawD;

  // Orthogonal pole direction `v` in elbow bend plane
  let px = pole[0] - sx, py = pole[1] - sy, pz = pole[2] - sz;
  const pDotU = px * ux + py * uy + pz * uz;
  px -= ux * pDotU; py -= uy * pDotU; pz -= uz * pDotU;
  let pLen = Math.hypot(px, py, pz);
  if (pLen < 1e-4) { px = 0; py = -1; pz = 0; pLen = 1; }
  const vx = px / pLen, vy = py / pLen, vz = pz / pLen;

  // Law of cosines for exact elbow position E
  const xDist = (lenA * lenA - lenB * lenB + d * d) / (2.0 * d);
  const hDist = Math.sqrt(Math.max(0.0, lenA * lenA - xDist * xDist));
  const ex = sx + ux * xDist + vx * hDist;
  const ey = sy + uy * xDist + vy * hDist;
  const ez = sz + uz * xDist + vz * hDist;
  _ikElbow[0] = ex; _ikElbow[1] = ey; _ikElbow[2] = ez;

  // Clamped target position H at exact forearm length from E
  const hx = sx + ux * d, hy = sy + uy * d, hz = sz + uz * d;
  let fx = hx - ex, fy = hy - ey, fz = hz - ez;
  const fLen = Math.hypot(fx, fy, fz) || 1;
  fx /= fLen; fy /= fLen; fz /= fLen;

  const uDirX = (ex - sx) / lenA, uDirY = (ey - sy) / lenA, uDirZ = (ez - sz) / lenA;

  // Upper arm world rotation: parent spine rotation composed with rest-upper -> solved-upper arc
  qRotVec(_vTmpB, 0, _gq, pq4, ruX / lenA, ruY / lenA, ruZ / lenA);
  qFromUnitVecs(_qTmpA, 0, _vTmpB[0], _vTmpB[1], _vTmpB[2], uDirX, uDirY, uDirZ);
  const aq4 = armBoneId * 4, at3 = armBoneId * 3;
  qMul(_gq, aq4, _qTmpA, 0, _gq, pq4);
  _gt[at3] = sx; _gt[at3 + 1] = sy; _gt[at3 + 2] = sz;

  // Forearm world rotation: upper-arm rotation composed with rotated-rest-forearm -> solved-forearm arc
  qRotVec(_vTmpC, 0, _gq, aq4, rfX / lenB, rfY / lenB, rfZ / lenB);
  qFromUnitVecs(_qTmpB, 0, _vTmpC[0], _vTmpC[1], _vTmpC[2], fx, fy, fz);
  const fq4 = foreBoneId * 4, ft3 = foreBoneId * 3;
  qMul(_gq, fq4, _qTmpB, 0, _gq, aq4);
  _gt[ft3] = ex; _gt[ft3 + 1] = ey; _gt[ft3 + 2] = ez;
}

function packDualQuaternions(pivotsMap, outQr, outQd) {
  for (let b = 0; b < NUM_ARTERY_BONES; b++) {
    const q4 = b * 4, t3 = b * 3;
    let qx = _gq[q4], qy = _gq[q4+1], qz = _gq[q4+2], qw = _gq[q4+3];
    const qLen = Math.hypot(qx, qy, qz, qw) || 1;
    qx /= qLen; qy /= qLen; qz /= qLen; qw /= qLen;

    const piv = pivotsMap ? pivotsMap[b] : null;
    let tx = 0, ty = 0, tz = 0;
    if (piv) {
      _qTmpA[0] = qx; _qTmpA[1] = qy; _qTmpA[2] = qz; _qTmpA[3] = qw;
      qRotVec(_vTmpA, 0, _qTmpA, 0, piv[0], piv[1], piv[2]);
      tx = _gt[t3]     - _vTmpA[0];
      ty = _gt[t3 + 1] - _vTmpA[1];
      tz = _gt[t3 + 2] - _vTmpA[2];
    }

    outQr[q4]     = qx;
    outQr[q4 + 1] = qy;
    outQr[q4 + 2] = qz;
    outQr[q4 + 3] = qw;

    outQd[q4]     =  0.5 * ( tx * qw + ty * qz - tz * qy);
    outQd[q4 + 1] =  0.5 * (-tx * qz + ty * qw + tz * qx);
    outQd[q4 + 2] =  0.5 * ( tx * qy - ty * qx + tz * qw);
    outQd[q4 + 3] = -0.5 * ( tx * qx + ty * qy + tz * qz);
  }
}

function evalBipedLegsHierarchy(pivs, state, animT, phase, strideAmp, kneeBendAmp, crouchKnee, clipPose = null) {
  let hipL = 0, hipR = 0, kneeL = 0, kneeR = 0;
  const phaseR = phase + Math.PI;
  if (state === 1) {
    // Forward gait kinematics (+X = forward, hip > 0 = thigh forward, knee < 0 = shin flexed backward):
    // When cos(phase) > 0, d(hip)/dt > 0 -> leg is swinging FORWARD (-X -> +X): lift heel/knee high off ground!
    // When cos(phase) < 0, d(hip)/dt < 0 -> leg is planted in STANCE pushing ground BACKWARD (+X -> -X): stay extended on ground!
    const sL = Math.sin(phase), cL = Math.cos(phase);
    const sR = -sL, cR = -cL;
    const fwdBias = 0.08 * strideAmp;
    hipL = sL * strideAmp + fwdBias;
    hipR = sR * strideAmp + fwdBias;
    const swingBellL = Math.max(0, Math.cos(phase + 0.14));
    const swingBellR = Math.max(0, Math.cos(phaseR + 0.14));
    const stanceCushionL = Math.max(0, -cL) * 0.15;
    const stanceCushionR = Math.max(0, -cR) * 0.15;
    kneeL = -(Math.pow(swingBellL, 1.25) * (kneeBendAmp * 1.16) + stanceCushionL + 0.05);
    kneeR = -(Math.pow(swingBellR, 1.25) * (kneeBendAmp * 1.16) + stanceCushionR + 0.05);
  } else if (state === 2 && crouchKnee > 0.01) {
    hipL = crouchKnee * 0.85;
    hipR = -crouchKnee * 0.45;
    kneeL = -crouchKnee * 1.32;
    kneeR = -crouchKnee * 0.82;
  } else if (clipPose) {
    hipL = clipPose.legL[0];
    kneeL = clipPose.legL[1];
    hipR = clipPose.legR[0];
    kneeR = clipPose.legR[1];
    if (state === 4) {
      // Melee combo wide power-stance footwork
      hipL += 0.24; hipR -= 0.16;
      kneeL -= 0.36; kneeR -= 0.24;
    }
  } else if (state === 6) {
    const d = Math.min(1, Math.max(0, animT * 1.6));
    hipL = 0.45 * d; hipR = 0.28 * d;
    kneeL = -0.82 * d; kneeR = -0.60 * d;
  } else if (state === 7) {
    const cheer = Math.abs(Math.sin(phase * 0.65));
    hipL = 0.16 * cheer; hipR = 0.16 * cheer;
    kneeL = -0.32 * cheer; kneeR = -0.32 * cheer;
  }

  qFromAxisAngle(_qTmpC, 0, 0, 0, 1, hipL);
  setChildBone(BONE_THIGH_L, BONE_PELVIS, pivs[BONE_THIGH_L], pivs[BONE_PELVIS], _qTmpC);
  qFromAxisAngle(_qTmpC, 0, 0, 0, 1, kneeL);
  setChildBone(BONE_SHIN_L, BONE_THIGH_L, pivs[BONE_SHIN_L], pivs[BONE_THIGH_L], _qTmpC);

  qFromAxisAngle(_qTmpC, 0, 0, 0, 1, hipR);
  setChildBone(BONE_THIGH_R, BONE_PELVIS, pivs[BONE_THIGH_R], pivs[BONE_PELVIS], _qTmpC);
  qFromAxisAngle(_qTmpC, 0, 0, 0, 1, kneeR);
  setChildBone(BONE_SHIN_R, BONE_THIGH_R, pivs[BONE_SHIN_R], pivs[BONE_THIGH_R], _qTmpC);
}

function evalQuadrupedHindLegsHierarchy(pivs, state, animT, phase, strideAmp, kneeBendAmp, clipPose = null) {
  let hipL = 0, hipR = 0, kneeL = 0, kneeR = 0;
  if (state === 1) {
    // Rotary bounding quadruped hind-drive (0.48 rad lead-leg offset rather than pi biped walk)
    const pL = phase;
    const pR = phase + 0.48;
    hipL = Math.sin(pL) * strideAmp + 0.06 * strideAmp;
    hipR = Math.sin(pR) * strideAmp + 0.06 * strideAmp;
    const swingL = Math.max(0, Math.cos(pL + 0.12));
    const swingR = Math.max(0, Math.cos(pR + 0.12));
    kneeL = -(Math.pow(swingL, 1.2) * kneeBendAmp + Math.max(0, -Math.cos(pL)) * 0.14 + 0.06);
    kneeR = -(Math.pow(swingR, 1.2) * kneeBendAmp + Math.max(0, -Math.cos(pR)) * 0.14 + 0.06);
  } else {
    evalBipedLegsHierarchy(pivs, state, animT, phase, strideAmp, kneeBendAmp, 0.20, clipPose);
    return;
  }

  qFromAxisAngle(_qTmpC, 0, 0, 0, 1, hipL);
  setChildBone(BONE_THIGH_L, BONE_PELVIS, pivs[BONE_THIGH_L], pivs[BONE_PELVIS], _qTmpC);
  qFromAxisAngle(_qTmpC, 0, 0, 0, 1, kneeL);
  setChildBone(BONE_SHIN_L, BONE_THIGH_L, pivs[BONE_SHIN_L], pivs[BONE_THIGH_L], _qTmpC);

  qFromAxisAngle(_qTmpC, 0, 0, 0, 1, hipR);
  setChildBone(BONE_THIGH_R, BONE_PELVIS, pivs[BONE_THIGH_R], pivs[BONE_PELVIS], _qTmpC);
  qFromAxisAngle(_qTmpC, 0, 0, 0, 1, kneeR);
  setChildBone(BONE_SHIN_R, BONE_THIGH_R, pivs[BONE_SHIN_R], pivs[BONE_THIGH_R], _qTmpC);
}

const TANK_PIVOTS = {
  [BONE_PELVIS]: [ 0.00, 0.45, 0.00],
  [BONE_SPINE]:  [-0.35, 1.10, 0.00],
  [BONE_HEAD]:   [ 0.65, 1.16, 0.00],
};

function clipKeyForState(state) {
  if (state === 3) return 'tactical_strafe';
  if (state === 4) return 'melee_combo';
  if (state === 5) return 'evade_dodge';
  if (state === 8) return 'hit_stagger';
  return null;
}

const _defaultClipMixer = new ArteryClipMixer(0.13);

/**
 * Evaluates all 16 bone Dual Quaternions with 130 ms Dual-Quaternion crossfades between animation states.
 */
export function evalArteryCharacterDQs(unit, timeSec, outQr, outQd) {
  return _defaultClipMixer.evalBlended(unit, timeSec, evalArteryCharacterDQsRaw, outQr, outQd);
}

/**
 * Raw unblended 16-bone Dual Quaternion evaluator (`outQr` Float32Array(64), `outQd` Float32Array(64))
 * in < 3 microseconds with ZERO heap allocations!
 */
export function evalArteryCharacterDQsRaw(unit, timeSec, outQr, outQd) {
  resetAllBonesIdentity();
  if (!unit) {
    packDualQuaternions( null, outQr, outQd );
    return 0;
  }

  const kind = unit.kind ?? 0;
  const state = unit.alive === false ? 6 : (unit.animState ?? 0);
  const animT = unit.animT || 0;
  const recoil = unit.recoil || 0;
  const flinch = state === 6 ? 0 : Math.max(0, Math.min(1, ((unit.flash || 0) - 0.08) * 1.15));
  const phase = timeSec * arteryAnimFreqForKind(kind) + (unit.id || 0) * 1.9;
  const clipKey = clipKeyForState(state);
  const clipPose = clipKey ? sampleAuthoredClip(clipKey, timeSec + (unit.id || 0) * 0.23) : null;

  // ==========================================================================
  // KIND 6: CUTE / FANTASY UNARMED HEROIC BIPED (Fox Knight, Astro-Bot, Star Witch, Panda, Sporeling, Golem)
  // ==========================================================================
  if (kind === 6) {
    const specKey = unit.rigSpecKey && RIG_SPECS[unit.rigSpecKey] ? unit.rigSpecKey : 'foxKnight';
    const pivs = RIG_SPECS[specKey].pivots;
    const isRunning = state === 1;
    const bounce = isRunning ? (-Math.cos(phase * 2.0) * 0.048 + 0.015) : (Math.sin(phase * 0.55) * 0.018);
    const pelvisPitch = isRunning ? -0.07 : 0.0;
    const pelvisRoll = isRunning ? Math.cos(phase) * 0.045 : 0.0;

    qFromZPitchYTwistXRoll(_qTmpC, 0, pelvisPitch, 0, pelvisRoll);
    setRootBone(BONE_PELVIS, pivs[BONE_PELVIS], _qTmpC, 0, bounce, 0);
    evalBipedLegsHierarchy(pivs, state, animT, phase, 0.58, 0.84, 0.18, clipPose);

    const torsoLean = (isRunning ? -0.14 : 0.02 * Math.sin(phase * 0.55)) + flinch * 0.22;
    const torsoTwist = isRunning ? (-Math.sin(phase) * 0.15) : (Math.sin(phase * 0.45) * 0.05);
    qFromZPitchYTwistXRoll(_qTmpC, 0, torsoLean, torsoTwist, 0);
    setChildBone(BONE_SPINE, BONE_PELVIS, pivs[BONE_SPINE], pivs[BONE_PELVIS], _qTmpC);

    const headPitch = -torsoLean * 0.5 + Math.sin(phase * (isRunning ? 2.0 : 0.7)) * 0.045 + flinch * 0.18;
    const headTwist = -torsoTwist * 0.5 + (state === 0 ? Math.sin(phase * 0.35) * 0.08 : 0);
    qFromZPitchYTwistXRoll(_qTmpC, 0, headPitch, headTwist, 0);
    setChildBone(BONE_HEAD, BONE_SPINE, pivs[BONE_HEAD], pivs[BONE_SPINE], _qTmpC);

    // Joyful opposite-phase Nintendo arm swing when running, expressive wave/attack when state === 2
    let armSwingL = isRunning ? (-Math.sin(phase) * 0.56) : (0.08 + Math.sin(phase * 0.55) * 0.06);
    let armSwingR = isRunning ? ( Math.sin(phase) * 0.56) : (0.08 - Math.sin(phase * 0.55) * 0.06);
    let elbowL = isRunning ? (0.32 + Math.max(0, -Math.sin(phase)) * 0.22) : 0.18;
    let elbowR = isRunning ? (0.32 + Math.max(0,  Math.sin(phase)) * 0.22) : 0.18;
    if (state === 2) {
      armSwingR = 1.05 + Math.sin(phase * 1.4) * 0.25;
      elbowR = 0.38;
    }
    qFromZPitchYTwistXRoll(_qTmpC, 0, armSwingL, 0.10, 0);
    setChildBone(BONE_ARM_L, BONE_SPINE, pivs[BONE_ARM_L], pivs[BONE_SPINE], _qTmpC);
    qFromZPitchYTwistXRoll(_qTmpC, 0, elbowL, 0.06, 0);
    setChildBone(BONE_FORE_L, BONE_ARM_L, pivs[BONE_FORE_L], pivs[BONE_ARM_L], _qTmpC);

    qFromZPitchYTwistXRoll(_qTmpC, 0, armSwingR, -0.10, 0);
    setChildBone(BONE_ARM_R, BONE_SPINE, pivs[BONE_ARM_R], pivs[BONE_SPINE], _qTmpC);
    qFromZPitchYTwistXRoll(_qTmpC, 0, elbowR, -0.06, 0);
    setChildBone(BONE_FORE_R, BONE_ARM_R, pivs[BONE_FORE_R], pivs[BONE_ARM_R], _qTmpC);

    packDualQuaternions(pivs, outQr, outQd);
    return 9;
  }

  // ==========================================================================
  // KIND 7: BOUNCY ROYAL JELLY SLIME (Hop + Crown Jiggle)
  // ==========================================================================
  if (kind === 7) {
    const pivs = RIG_SPECS.slimeKing.pivots;
    const hopSin = Math.sin(phase * (state === 1 ? 1.15 : 0.65));
    const hopY = Math.max(0, hopSin) * (state === 1 ? 0.26 : 0.09);
    const tilt = (state === 1 ? -0.10 * Math.cos(phase * 1.15) : 0) + flinch * 0.24;
    qFromZPitchYTwistXRoll(_qTmpC, 0, tilt, 0, Math.sin(phase * 0.6) * 0.06);
    setRootBone(BONE_PELVIS, pivs[BONE_PELVIS], _qTmpC, 0, hopY, 0);

    qFromZPitchYTwistXRoll(_qTmpC, 0, tilt * 0.6, Math.sin(phase * 0.5) * 0.08, 0);
    setChildBone(BONE_SPINE, BONE_PELVIS, pivs[BONE_SPINE], pivs[BONE_PELVIS], _qTmpC, 0, hopSin * 0.04, 0);

    qFromZPitchYTwistXRoll(_qTmpC, 0, -tilt * 0.5, 0, Math.cos(phase * 1.15) * 0.09);
    setChildBone(BONE_HEAD, BONE_SPINE, pivs[BONE_HEAD], pivs[BONE_SPINE], _qTmpC, 0, Math.max(0, hopSin) * 0.05, 0);

    packDualQuaternions(pivs, outQr, outQd);
    return 10;
  }

  // ==========================================================================
  // KIND 8: TURBO ARCADE RALLY KART (Engine Suspension + Turn Banking)
  // ==========================================================================
  if (kind === 8) {
    const suspY = (state === 1 ? Math.sin(phase * 2.2) * 0.018 : Math.sin(phase) * 0.006);
    const pitch = recoil * 0.09 + (state === 1 ? 0.025 : 0);
    qFromZPitchYTwistXRoll(_qTmpC, 0, pitch, 0, 0);
    setRootBone(BONE_PELVIS, TANK_PIVOTS[BONE_PELVIS], _qTmpC, 0, suspY, 0);
    packDualQuaternions(TANK_PIVOTS, outQr, outQd);
    return 11;
  }

  // ==========================================================================
  // KIND 1 -> RIG 3: M41 BULLDOG MAIN BATTLE TANK (Hull -> 360 Turret -> 90mm Recoil)
  // ==========================================================================
  if (kind === 1) {
    const suspPitch = (state === 1) ? Math.sin(phase * 1.35) * 0.018 : 0.0;
    const rock = recoil * 0.082 + suspPitch;
    qFromAxisAngle(_qTmpC, 0, 0, 0, 1, rock);
    setRootBone(BONE_PELVIS, TANK_PIVOTS[BONE_PELVIS], _qTmpC);

    const tDelta = (unit.turretYaw || 0) - (unit.yaw || 0);
    qFromZPitchYTwistXRoll(_qTmpC, 0, 0, tDelta, 0);
    setChildBone(BONE_SPINE, BONE_PELVIS, TANK_PIVOTS[BONE_SPINE], TANK_PIVOTS[BONE_PELVIS], _qTmpC);

    qIdent(_qTmpC, 0);
    setChildBone(BONE_HEAD, BONE_SPINE, TANK_PIVOTS[BONE_HEAD], TANK_PIVOTS[BONE_SPINE], _qTmpC, -recoil * 0.38, 0, 0);
    packDualQuaternions(TANK_PIVOTS, outQr, outQd);
    return 3;
  }

  // ==========================================================================
  // KIND 0 -> RIG 1: TACTICAL MARINE INFANTRY + 2-BONE ARM IK LOCKED SCAR-H RIFLE!
  // ==========================================================================
  if (kind === 0) {
    const pivs = RIG_SPECS.marine.pivots;
    let pelvisDy = 0, pelvisPitch = 0, pelvisRoll = 0, pelvisYaw = 0;
    if (state === 1) {
      pelvisDy = -Math.cos(phase * 2.0) * 0.036 - 0.016;
      pelvisPitch = -0.05;
      pelvisRoll = Math.cos(phase) * 0.035;
    } else if (state === 2) {
      pelvisDy = -0.095;
    } else if (clipPose) {
      pelvisPitch = clipPose.pelvis[0];
      pelvisYaw = clipPose.pelvis[1];
      pelvisRoll = clipPose.pelvis[2];
      pelvisDy = clipPose.pelvis[3];
    } else if (state === 6) {
      let d = Math.min(1, Math.max(0, animT * 1.6));
      d = d * d * (3 - 2 * d);
      pelvisPitch = -1.18 * d;
      pelvisRoll = 0.22 * d;
      pelvisDy = -0.58 * d;
    } else if (state === 7) {
      pelvisDy = 0.055 * Math.abs(Math.sin(phase * 0.65));
    }

    qFromZPitchYTwistXRoll(_qTmpC, 0, pelvisPitch, pelvisYaw, pelvisRoll);
    setRootBone(BONE_PELVIS, pivs[BONE_PELVIS], _qTmpC, 0, pelvisDy, 0);
    evalBipedLegsHierarchy(pivs, state, animT, phase, 0.64, 0.90, 0.30, clipPose);

    let torsoLean = (state === 1 ? -0.19 : (state === 2 ? -0.12 : -0.04)) + recoil * 0.08 + flinch * 0.28;
    let torsoTwist = (state === 1 ? -Math.sin(phase) * 0.13 : (state === 2 ? -0.08 : -0.05)) - flinch * 0.18;
    let torsoRoll = flinch * 0.10;
    if (clipPose) {
      torsoLean = clipPose.spine[0] + flinch * 0.22;
      torsoTwist = clipPose.spine[1] - flinch * 0.16;
      torsoRoll = clipPose.spine[2];
    } else if (state === 6) {
      torsoLean = -0.18; torsoTwist = 0.14; torsoRoll = 0;
    } else if (state === 7) {
      torsoLean = 0.08 * Math.abs(Math.sin(phase * 0.65)); torsoTwist = 0; torsoRoll = 0;
    }

    qFromZPitchYTwistXRoll(_qTmpC, 0, torsoLean, torsoTwist, torsoRoll);
    setChildBone(BONE_SPINE, BONE_PELVIS, pivs[BONE_SPINE], pivs[BONE_PELVIS], _qTmpC);

    const headPitch = -torsoLean * 0.55 + Math.sin(phase * 0.5) * 0.025 + (clipPose ? clipPose.head[0] : 0) + flinch * 0.24;
    const headTwist = -torsoTwist * 0.45 + (clipPose ? clipPose.head[1] : 0);
    qFromZPitchYTwistXRoll(_qTmpC, 0, headPitch, headTwist, 0);
    setChildBone(BONE_HEAD, BONE_SPINE, pivs[BONE_HEAD], pivs[BONE_SPINE], _qTmpC);

    // Evaluate SCAR-H weapon bone (BONE_WEAPON = 15) as child of Spine, then lock BOTH hands via exact 2-Bone IK!
    const wRest = MARINE_RIFLE_REST.translate;
    if (state === 7) {
      // Victory Cheer: right arm pumps SCAR-H high overhead, left fist pumps!
      const cheer = Math.abs(Math.sin(phase * 0.65));
      qFromZPitchYTwistXRoll(_qTmpC, 0, 1.12 + 0.16 * cheer, 0.08, 0);
      setChildBone(BONE_WEAPON, BONE_SPINE, wRest, pivs[BONE_SPINE], _qTmpC, -0.06, 0.44 + 0.09 * cheer, 0.10);

      _ikTarget[0] = _gt[BONE_WEAPON * 3];
      _ikTarget[1] = _gt[BONE_WEAPON * 3 + 1];
      _ikTarget[2] = _gt[BONE_WEAPON * 3 + 2];
      _ikPole[0] = _gt[BONE_SPINE * 3] - 0.12;
      _ikPole[1] = _gt[BONE_SPINE * 3 + 1] + 0.15;
      _ikPole[2] = _gt[BONE_SPINE * 3 + 2] + 0.45;
      solveTwoBoneArmIK(BONE_ARM_R, BONE_FORE_R, BONE_SPINE, pivs[BONE_ARM_R], pivs[BONE_FORE_R], pivs.handR, pivs[BONE_SPINE], _ikTarget, _ikPole);

      _ikTarget[0] = _gt[BONE_SPINE * 3] + 0.18;
      _ikTarget[1] = _gt[BONE_SPINE * 3 + 1] + 0.52 + 0.12 * cheer;
      _ikTarget[2] = _gt[BONE_SPINE * 3 + 2] - 0.28;
      _ikPole[0] = _gt[BONE_SPINE * 3] - 0.12;
      _ikPole[1] = _gt[BONE_SPINE * 3 + 1] + 0.10;
      _ikPole[2] = _gt[BONE_SPINE * 3 + 2] - 0.48;
      solveTwoBoneArmIK(BONE_ARM_L, BONE_FORE_L, BONE_SPINE, pivs[BONE_ARM_L], pivs[BONE_FORE_L], pivs.handL, pivs[BONE_SPINE], _ikTarget, _ikPole);
    } else {
      const breath = Math.sin(phase * 0.35) * 0.022;
      const runPitch = state === 1 ? (-0.09 - Math.cos(phase * 2.0) * 0.042) : 0.0;
      const runYaw = state === 1 ? (-Math.sin(phase) * 0.055) : 0.0;
      const clipPitch = clipPose ? (clipPose.armR[0] * 0.34 + flinch * 0.14) : (flinch * 0.14);
      const clipYaw = clipPose ? (clipPose.armR[1] * 0.38) : 0.0;
      const clipDx = state === 4 && clipPose ? (-clipPose.armR[0] * 0.11) : 0.0;
      const riflePitch = breath + runPitch + recoil * 0.12 + clipPitch;
      qFromZPitchYTwistXRoll(_qTmpC, 0, riflePitch, runYaw + clipYaw, 0);
      setChildBone(BONE_WEAPON, BONE_SPINE, wRest, pivs[BONE_SPINE], _qTmpC, -recoil * 0.11 + clipDx, 0, 0);

      // Right Hand IK -> Rifle Pistol Grip (`wRest` transformed by `BONE_WEAPON`)
      const wq4 = BONE_WEAPON * 4, wt3 = BONE_WEAPON * 3;
      qRotVec(_vTmpA, 0, _gq, wq4, -0.02, -0.06, 0.01);
      _ikTarget[0] = _gt[wt3]     + _vTmpA[0];
      _ikTarget[1] = _gt[wt3 + 1] + _vTmpA[1];
      _ikTarget[2] = _gt[wt3 + 2] + _vTmpA[2];

      qRotVec(_vTmpB, 0, _gq, BONE_SPINE * 4, -0.18, -0.12, 0.44);
      _ikPole[0] = _gt[BONE_SPINE * 3]     + _vTmpB[0];
      _ikPole[1] = _gt[BONE_SPINE * 3 + 1] + _vTmpB[1];
      _ikPole[2] = _gt[BONE_SPINE * 3 + 2] + _vTmpB[2];
      solveTwoBoneArmIK(BONE_ARM_R, BONE_FORE_R, BONE_SPINE, pivs[BONE_ARM_R], pivs[BONE_FORE_R], pivs.handR, pivs[BONE_SPINE], _ikTarget, _ikPole);

      // Left Hand IK -> Rifle M203 Vertical Foregrip (`+0.31m` forward along rotated SCAR-H!)
      const cy = Math.cos(MARINE_RIFLE_REST.rotYRad), sy = Math.sin(MARINE_RIFLE_REST.rotYRad);
      const fgLocalX = 0.34 * MARINE_RIFLE_REST.scale * cy;
      const fgLocalZ = 0.34 * MARINE_RIFLE_REST.scale * sy;
      qRotVec(_vTmpA, 0, _gq, wq4, fgLocalX, -0.06, fgLocalZ);
      _ikTarget[0] = _gt[wt3]     + _vTmpA[0];
      _ikTarget[1] = _gt[wt3 + 1] + _vTmpA[1];
      _ikTarget[2] = _gt[wt3 + 2] + _vTmpA[2];

      qRotVec(_vTmpB, 0, _gq, BONE_SPINE * 4, -0.12, -0.14, -0.44);
      _ikPole[0] = _gt[BONE_SPINE * 3]     + _vTmpB[0];
      _ikPole[1] = _gt[BONE_SPINE * 3 + 1] + _vTmpB[1];
      _ikPole[2] = _gt[BONE_SPINE * 3 + 2] + _vTmpB[2];
      solveTwoBoneArmIK(BONE_ARM_L, BONE_FORE_L, BONE_SPINE, pivs[BONE_ARM_L], pivs[BONE_FORE_L], pivs.handL, pivs[BONE_SPINE], _ikTarget, _ikPole);
    }

    packDualQuaternions(pivs, outQr, outQd);
    return 1;
  }

  // ==========================================================================
  // KIND 2 -> RIG 2: ARMORED HELLBRUTE MINOTAUR + 1:1 HAND-WELDED GREAT-AXE!
  // ==========================================================================
  if (kind === 2) {
    const pivs = RIG_SPECS.hellbrute.pivots;
    let swingR = 0.56 + Math.sin(phase * 0.45) * 0.08;
    let swingL = 0.28 - Math.sin(phase * 0.45) * 0.08;
    let yawIn = 0.36;
    let torsoPitch = -0.08;
    let torsoTwist = Math.sin(phase * 0.45) * 0.05;
    let elbowBendR = 0.28, elbowBendL = 0.24;

    if (state === 1) {
      torsoPitch = -0.22;
      // Contralateral power stride: right axe-arm swings forward (+X) opposite left leg (+sin(phase))
      swingR = 0.58 + Math.sin(phase) * 0.36;
      swingL = 0.34 - Math.sin(phase) * 0.48;
      elbowBendL = 0.28 + Math.max(0, -Math.sin(phase)) * 0.24;
      torsoTwist = -Math.sin(phase) * 0.18;
    } else if (state === 2) {
      if (animT < 0.34) {
        const e = animT / 0.34;
        swingR = 0.56 + (1.76 - 0.56) * e;
        swingL = 0.30 + (1.08 - 0.30) * e;
        yawIn = 0.36 + (0.18 - 0.36) * e;
        torsoPitch = -0.08 + (0.20 - (-0.08)) * e;
        torsoTwist = -0.44 * e;
        elbowBendR = 0.28 + 0.22 * e;
      } else if (animT < 0.54) {
        const e = (animT - 0.34) / 0.20;
        swingR = 1.76 + (0.24 - 1.76) * e;
        swingL = 1.08 + (0.24 - 1.08) * e;
        yawIn = 0.18 + (0.78 - 0.18) * e;
        torsoPitch = 0.20 + (-0.38 - 0.20) * e;
        torsoTwist = -0.44 + (0.54 - (-0.44)) * e;
        elbowBendR = 0.50 - 0.35 * e;
      } else {
        const e = (animT - 0.54) / 0.46;
        swingR = 0.24 + (0.56 - 0.24) * e;
        swingL = 0.24 + (0.28 - 0.24) * e;
        yawIn = 0.78 + (0.36 - 0.78) * e;
        torsoPitch = -0.38 + (-0.08 - (-0.38)) * e;
        torsoTwist = 0.54 * (1 - e);
      }
    } else if (clipPose) {
      torsoPitch = clipPose.spine[0];
      torsoTwist = clipPose.spine[1];
      swingR = 0.56 + clipPose.armR[0] * 0.85;
      swingL = 0.30 + clipPose.armL[0] * 0.72;
      yawIn = 0.36 + clipPose.armR[1] * 0.65;
    } else if (state === 7) {
      const roar = 0.5 + 0.5 * Math.sin(phase * 0.85);
      torsoPitch = 0.16 * roar;
      swingR = 1.38 + 0.22 * roar;
      swingL = 1.18 + 0.20 * roar;
      yawIn = 0.10;
    }

    torsoPitch += flinch * 0.28;
    torsoTwist -= flinch * 0.18;

    let pelvisDy = state === 1 ? (-Math.cos(phase * 2.0) * 0.045 - 0.012) : (clipPose ? clipPose.pelvis[3] : 0);
    let pelvisPitch = state === 1 ? -0.04 : (clipPose ? clipPose.pelvis[0] : 0);
    let pelvisYaw = clipPose ? clipPose.pelvis[1] : 0;
    let pelvisRoll = state === 1 ? Math.cos(phase) * 0.048 : (clipPose ? clipPose.pelvis[2] : 0);
    if (state === 6) {
      let d = Math.min(1, Math.max(0, animT * 1.6));
      d = d * d * (3 - 2 * d);
      pelvisPitch = -1.20 * d; pelvisRoll = -0.20 * d; pelvisDy = -0.72 * d;
      torsoPitch = -0.18 * d; torsoTwist = -0.14 * d;
    }

    qFromZPitchYTwistXRoll(_qTmpC, 0, pelvisPitch, pelvisYaw, pelvisRoll);
    setRootBone(BONE_PELVIS, pivs[BONE_PELVIS], _qTmpC, 0, pelvisDy, 0);
    evalBipedLegsHierarchy(pivs, state, animT, phase, 0.62, 0.80, 0.16, clipPose);

    qFromZPitchYTwistXRoll(_qTmpC, 0, torsoPitch, torsoTwist, clipPose ? clipPose.spine[2] : 0);
    setChildBone(BONE_SPINE, BONE_PELVIS, pivs[BONE_SPINE], pivs[BONE_PELVIS], _qTmpC);

    qFromZPitchYTwistXRoll(_qTmpC, 0, -torsoPitch * 0.45 + (clipPose ? clipPose.head[0] : 0) + flinch * 0.22, -torsoTwist * 0.35 + (clipPose ? clipPose.head[1] : 0), 0);
    setChildBone(BONE_HEAD, BONE_SPINE, pivs[BONE_HEAD], pivs[BONE_SPINE], _qTmpC);

    qFromZPitchYTwistXRoll(_qTmpC, 0, swingL, yawIn, 0);
    setChildBone(BONE_ARM_L, BONE_SPINE, pivs[BONE_ARM_L], pivs[BONE_SPINE], _qTmpC);
    qFromZPitchYTwistXRoll(_qTmpC, 0, elbowBendL, yawIn * 0.25, 0);
    setChildBone(BONE_FORE_L, BONE_ARM_L, pivs[BONE_FORE_L], pivs[BONE_ARM_L], _qTmpC);

    qFromZPitchYTwistXRoll(_qTmpC, 0, swingR, -yawIn, 0);
    setChildBone(BONE_ARM_R, BONE_SPINE, pivs[BONE_ARM_R], pivs[BONE_SPINE], _qTmpC);
    qFromZPitchYTwistXRoll(_qTmpC, 0, elbowBendR, -yawIn * 0.25, 0);
    setChildBone(BONE_FORE_R, BONE_ARM_R, pivs[BONE_FORE_R], pivs[BONE_ARM_R], _qTmpC);

    // Weld Great-Axe (`BONE_WEAPON = 15`) 1:1 to `BONE_FORE_R`!
    const fq4 = BONE_FORE_R * 4, ft3 = BONE_FORE_R * 3;
    const wq4 = BONE_WEAPON * 4, wt3 = BONE_WEAPON * 3;
    _gq[wq4] = _gq[fq4]; _gq[wq4+1] = _gq[fq4+1]; _gq[wq4+2] = _gq[fq4+2]; _gq[wq4+3] = _gq[fq4+3];
    _gt[wt3] = _gt[ft3]; _gt[wt3+1] = _gt[ft3+1]; _gt[wt3+2] = _gt[ft3+2];

    packDualQuaternions(pivs, outQr, outQd);
    return 2;
  }

  // ==========================================================================
  // KIND 3 -> RIG 6: GORE-STALKER HELLHOUND (4 Articulated Limbs + Spine + 2-Bone Tail)
  // ==========================================================================
  if (kind === 3) {
    const pivs = RIG_SPECS.goreStalker.pivots;
    let spinePitch = -0.18 + Math.sin(phase * 0.5) * 0.04;
    let spineTwist = 0, bobY = 0, lungeX = 0;
    let clawL = 0.36, clawR = 0.36, clawYawIn = 0.24;
    let foreBendL = 0.24, foreBendR = 0.24;

    if (state === 1) {
      // Predatory forward bounding gallop: front paws reach ahead (phase + 2.45/2.93), lift during forward recovery, and rake backward!
      const fPhaseL = phase + 2.45;
      const fPhaseR = phase + 2.93;
      spinePitch = -0.24 - Math.sin(phase + 0.60) * 0.13;
      spineTwist = -Math.sin(phase) * 0.09;
      clawL = 0.44 + Math.sin(fPhaseL) * 0.50;
      clawR = 0.44 + Math.sin(fPhaseR) * 0.50;
      foreBendL = 0.18 - Math.max(0, Math.cos(fPhaseL + 0.15)) * 0.58;
      foreBendR = 0.18 - Math.max(0, Math.cos(fPhaseR + 0.15)) * 0.58;
      bobY = Math.sin(phase - 0.50) * 0.062 + 0.018;
      lungeX = Math.cos(phase) * 0.045;
    } else if (state === 2) {
      const arc = Math.sin(Math.max(0, Math.min(1, animT)) * Math.PI);
      bobY = arc * 0.22;
      lungeX = arc * 0.32;
      spinePitch = animT < 0.32 ? (-0.18 + (0.14 - (-0.18)) * (animT / 0.32)) : (0.14 + (-0.38 - 0.14) * Math.min(1, (animT - 0.32) / 0.45));
      const slash = animT < 0.36 ? (0.36 + (1.28 - 0.36) * (animT / 0.36)) : (1.28 + (-0.16 - 1.28) * Math.min(1, (animT - 0.36) / 0.42));
      clawL = slash; clawR = slash;
      foreBendL = 0.22 + Math.max(0, clawL) * 0.20;
      foreBendR = 0.22 + Math.max(0, clawR) * 0.20;
      clawYawIn = animT > 0.36 ? 0.54 : 0.16;
    } else if (clipPose) {
      spinePitch = -0.16 + clipPose.spine[0] * 0.85;
      spineTwist = clipPose.spine[1];
      bobY = clipPose.pelvis[3] * 0.85;
      clawL = 0.40 + clipPose.armL[0] * 0.72;
      clawR = 0.40 + clipPose.armR[0] * 0.72;
      clawYawIn = 0.24 + clipPose.armR[1] * 0.45;
    } else if (state === 7) {
      const howl = 0.5 + 0.5 * Math.sin(phase * 0.85);
      spinePitch = 0.18 * howl;
      clawL = 1.05 + 0.18 * howl;
      clawR = 1.05 + 0.18 * howl;
      foreBendL = 0.36;
      foreBendR = 0.36;
    }
    spinePitch += flinch * 0.26;
    spineTwist -= flinch * 0.15;

    let pelvisPitch = state === 1 ? (Math.sin(phase + 0.60) * 0.08 - 0.04) : (clipPose ? clipPose.pelvis[0] : 0);
    let pelvisYaw = clipPose ? clipPose.pelvis[1] : 0;
    let pelvisRoll = clipPose ? clipPose.pelvis[2] : 0;
    if (state === 6) {
      let d = Math.min(1, Math.max(0, animT * 1.6));
      d = d * d * (3 - 2 * d);
      pelvisPitch = -1.10 * d; pelvisRoll = 0.28 * d; bobY = -0.46 * d;
    }

    qFromZPitchYTwistXRoll(_qTmpC, 0, pelvisPitch, pelvisYaw, pelvisRoll);
    setRootBone(BONE_PELVIS, pivs[BONE_PELVIS], _qTmpC, lungeX, bobY, 0);
    evalQuadrupedHindLegsHierarchy(pivs, state, animT, phase, 0.58, 0.86, clipPose);

    qFromZPitchYTwistXRoll(_qTmpC, 0, spinePitch, spineTwist, 0);
    setChildBone(BONE_SPINE, BONE_PELVIS, pivs[BONE_SPINE], pivs[BONE_PELVIS], _qTmpC);

    qFromZPitchYTwistXRoll(_qTmpC, 0, -spinePitch * 0.35 + Math.sin(phase) * 0.05, -spineTwist * 0.3, 0);
    setChildBone(BONE_HEAD, BONE_SPINE, pivs[BONE_HEAD], pivs[BONE_SPINE], _qTmpC);

    qFromZPitchYTwistXRoll(_qTmpC, 0, clawL, clawYawIn, 0);
    setChildBone(BONE_ARM_L, BONE_SPINE, pivs[BONE_ARM_L], pivs[BONE_SPINE], _qTmpC);
    qFromZPitchYTwistXRoll(_qTmpC, 0, foreBendL, clawYawIn * 0.3, 0);
    setChildBone(BONE_FORE_L, BONE_ARM_L, pivs[BONE_FORE_L], pivs[BONE_ARM_L], _qTmpC);

    qFromZPitchYTwistXRoll(_qTmpC, 0, clawR, -clawYawIn, 0);
    setChildBone(BONE_ARM_R, BONE_SPINE, pivs[BONE_ARM_R], pivs[BONE_SPINE], _qTmpC);
    qFromZPitchYTwistXRoll(_qTmpC, 0, foreBendR, -clawYawIn * 0.3, 0);
    setChildBone(BONE_FORE_R, BONE_ARM_R, pivs[BONE_FORE_R], pivs[BONE_ARM_R], _qTmpC);

    const whip1 = Math.sin(phase * 1.15) * (state === 1 ? 0.28 : 0.16);
    const whip2 = Math.sin(phase * 1.15 - 0.85) * (state === 1 ? 0.34 : 0.22);
    const tailLift = state === 2 ? 0.24 : 0.08 * Math.cos(phase);
    qFromZPitchYTwistXRoll(_qTmpC, 0, tailLift, whip1, 0);
    setChildBone(BONE_TIP_L, BONE_PELVIS, pivs[BONE_TIP_L], pivs[BONE_PELVIS], _qTmpC);
    qFromZPitchYTwistXRoll(_qTmpC, 0, tailLift * 0.6, whip2, 0);
    setChildBone(BONE_TIP_R, BONE_TIP_L, pivs[BONE_TIP_R], pivs[BONE_TIP_L], _qTmpC);

    packDualQuaternions(pivs, outQr, outQd);
    return 6;
  }

  // ==========================================================================
  // KIND 4 -> RIG 7: ABYSSAL DEMON WARLOCK (Levitating Hover + 2-Tier Robe Chain + Spellcast)
  // ==========================================================================
  if (kind === 4) {
    const pivs = RIG_SPECS.demonWarlock.pivots;
    let hoverY = 0.20 + Math.sin(phase * 0.45) * 0.09;
    let torsoPitch = state === 1 ? -0.18 : (Math.sin(phase * 0.45) * 0.05 - 0.04);
    let castPitch = 0.26 + Math.sin(phase * 0.55) * 0.12;
    let castYawIn = 0.22;

    if (state === 2) {
      if (animT < 0.38) {
        const e = animT / 0.38;
        torsoPitch = -0.04 + 0.24 * e;
        castPitch = 0.26 + (1.26 - 0.26) * e;
        castYawIn = 0.22 + (-0.22 - 0.22) * e;
      } else {
        const e = Math.min(1, (animT - 0.38) / 0.42);
        torsoPitch = 0.20 + (-0.24 - 0.20) * e;
        castPitch = 1.26 + (0.84 - 1.26) * e;
        castYawIn = -0.22 + (0.56 - (-0.22)) * e;
      }
    } else if (clipPose) {
      hoverY += clipPose.pelvis[3];
      torsoPitch = clipPose.spine[0];
      castPitch = 0.42 + clipPose.armR[0] * 0.72;
      castYawIn = 0.22 + clipPose.armR[1] * 0.60;
    } else if (state === 7) {
      const ch = 0.5 + 0.5 * Math.sin(phase * 0.8);
      hoverY += 0.12 * ch;
      castPitch = 1.18 + 0.18 * ch;
      castYawIn = -0.15;
    }
    torsoPitch += flinch * 0.25;

    let pelvisPitch = clipPose ? clipPose.pelvis[0] : 0;
    let pelvisYaw = clipPose ? clipPose.pelvis[1] : 0;
    let pelvisRoll = clipPose ? clipPose.pelvis[2] : 0;
    if (state === 6) {
      let d = Math.min(1, Math.max(0, animT * 1.6));
      d = d * d * (3 - 2 * d);
      hoverY = 0.20 * (1 - d) - 0.65 * d;
      pelvisPitch = -1.18 * d; pelvisRoll = 0.20 * d;
    }

    qFromZPitchYTwistXRoll(_qTmpC, 0, pelvisPitch, pelvisYaw, pelvisRoll);
    setRootBone(BONE_PELVIS, pivs[BONE_PELVIS], _qTmpC, 0, hoverY, 0);

    qFromZPitchYTwistXRoll(_qTmpC, 0, torsoPitch, (clipPose ? clipPose.spine[1] : Math.sin(phase * 0.4) * 0.05) - flinch * 0.16, clipPose ? clipPose.spine[2] : 0);
    setChildBone(BONE_SPINE, BONE_PELVIS, pivs[BONE_SPINE], pivs[BONE_PELVIS], _qTmpC);
    qFromZPitchYTwistXRoll(_qTmpC, 0, -torsoPitch * 0.45 + (clipPose ? clipPose.head[0] : 0) + flinch * 0.22, clipPose ? clipPose.head[1] : 0, 0);
    setChildBone(BONE_HEAD, BONE_SPINE, pivs[BONE_HEAD], pivs[BONE_SPINE], _qTmpC);

    qFromZPitchYTwistXRoll(_qTmpC, 0, castPitch, castYawIn, 0);
    setChildBone(BONE_ARM_L, BONE_SPINE, pivs[BONE_ARM_L], pivs[BONE_SPINE], _qTmpC);
    qFromZPitchYTwistXRoll(_qTmpC, 0, 0.28, castYawIn * 0.35, 0);
    setChildBone(BONE_FORE_L, BONE_ARM_L, pivs[BONE_FORE_L], pivs[BONE_ARM_L], _qTmpC);

    qFromZPitchYTwistXRoll(_qTmpC, 0, castPitch, -castYawIn, 0);
    setChildBone(BONE_ARM_R, BONE_SPINE, pivs[BONE_ARM_R], pivs[BONE_SPINE], _qTmpC);
    qFromZPitchYTwistXRoll(_qTmpC, 0, 0.28, -castYawIn * 0.35, 0);
    setChildBone(BONE_FORE_R, BONE_ARM_R, pivs[BONE_FORE_R], pivs[BONE_ARM_R], _qTmpC);

    const robeTrail = state === 1 ? -0.18 : -0.05;
    const robeWave1 = Math.sin(phase * 0.85) * 0.12 + robeTrail;
    const robeWave2 = Math.sin(phase * 0.85 - 0.95) * 0.16 + robeTrail * 0.6;
    const robeSway = Math.cos(phase * 0.70) * 0.08;
    qFromZPitchYTwistXRoll(_qTmpC, 0, robeWave1, 0, robeSway);
    setChildBone(BONE_EXTRA_L, BONE_PELVIS, pivs[BONE_EXTRA_L], pivs[BONE_PELVIS], _qTmpC);
    qFromZPitchYTwistXRoll(_qTmpC, 0, robeWave2, 0, robeSway * 1.2);
    setChildBone(BONE_EXTRA_R, BONE_EXTRA_L, pivs[BONE_EXTRA_R], pivs[BONE_EXTRA_L], _qTmpC);

    packDualQuaternions(pivs, outQr, outQd);
    return 7;
  }

  // ==========================================================================
  // KIND 5 -> RIG 8: WINGED ARCH-DEMON OVERLORD (2-Segment Beating Dorsal Bat-Wings + Slam)
  // ==========================================================================
  const pivs = RIG_SPECS.archDemon.pivots;
  let torsoPitch = state === 1 ? -0.18 : -0.05;
  let torsoTwist = state === 1 ? (-Math.sin(phase) * 0.14) : (Math.sin(phase * 0.45) * 0.06);
  let armSlamL = state === 1 ? (0.34 - Math.sin(phase) * 0.32) : (0.36 + Math.sin(phase * 0.45) * 0.08);
  let armSlamR = state === 1 ? (0.34 + Math.sin(phase) * 0.32) : (0.36 - Math.sin(phase * 0.45) * 0.08);
  if (state === 2) {
    let armSlam = 0.36;
    if (animT < 0.38) {
      const e = animT / 0.38;
      torsoPitch = -0.05 + 0.26 * e;
      armSlam = 0.36 + (1.62 - 0.36) * e;
    } else if (animT < 0.62) {
      const e = (animT - 0.38) / 0.24;
      torsoPitch = 0.21 + (-0.42 - 0.21) * e;
      armSlam = 1.62 + (0.12 - 1.62) * e;
    } else {
      const e = (animT - 0.62) / 0.38;
      torsoPitch = -0.42 + (-0.05 - (-0.42)) * e;
      armSlam = 0.12 + (0.36 - 0.12) * e;
    }
    armSlamL = armSlam;
    armSlamR = armSlam;
  } else if (clipPose) {
    torsoPitch = clipPose.spine[0];
    torsoTwist = clipPose.spine[1];
    armSlamL = 0.42 + clipPose.armL[0] * 0.82;
    armSlamR = 0.42 + clipPose.armR[0] * 0.82;
  } else if (state === 7) {
    const roar = 0.5 + 0.5 * Math.sin(phase * 0.8);
    torsoPitch = 0.16 * roar;
    armSlamL = 1.32 + 0.24 * roar;
    armSlamR = armSlamL;
  }
  torsoPitch += flinch * 0.22;
  torsoTwist -= flinch * 0.14;

  let pelvisDy = state === 1 ? (-Math.cos(phase * 2.0) * 0.052 - 0.014) : (clipPose ? clipPose.pelvis[3] : 0);
  let pelvisPitch = state === 1 ? -0.04 : (clipPose ? clipPose.pelvis[0] : 0);
  let pelvisYaw = clipPose ? clipPose.pelvis[1] : 0;
  let pelvisRoll = state === 1 ? Math.cos(phase) * 0.04 : (clipPose ? clipPose.pelvis[2] : 0);
  if (state === 6) {
    let d = Math.min(1, Math.max(0, animT * 1.5));
    d = d * d * (3 - 2 * d);
    pelvisPitch = -1.16 * d; pelvisRoll = -0.18 * d; pelvisDy = -0.88 * d;
  }

  qFromZPitchYTwistXRoll(_qTmpC, 0, pelvisPitch, pelvisYaw, pelvisRoll);
  setRootBone(BONE_PELVIS, pivs[BONE_PELVIS], _qTmpC, 0, pelvisDy, 0);
  evalBipedLegsHierarchy(pivs, state, animT, phase, 0.56, 0.78, 0.14, clipPose);

  qFromZPitchYTwistXRoll(_qTmpC, 0, torsoPitch, torsoTwist, clipPose ? clipPose.spine[2] : 0);
  setChildBone(BONE_SPINE, BONE_PELVIS, pivs[BONE_SPINE], pivs[BONE_PELVIS], _qTmpC);
  qFromZPitchYTwistXRoll(_qTmpC, 0, -torsoPitch * 0.45 + (clipPose ? clipPose.head[0] : 0) + flinch * 0.20, -torsoTwist * 0.35 + (clipPose ? clipPose.head[1] : 0), 0);
  setChildBone(BONE_HEAD, BONE_SPINE, pivs[BONE_HEAD], pivs[BONE_SPINE], _qTmpC);

  qFromZPitchYTwistXRoll(_qTmpC, 0, armSlamL, 0.16, 0);
  setChildBone(BONE_ARM_L, BONE_SPINE, pivs[BONE_ARM_L], pivs[BONE_SPINE], _qTmpC);
  qFromZPitchYTwistXRoll(_qTmpC, 0, 0.26, 0.10, 0);
  setChildBone(BONE_FORE_L, BONE_ARM_L, pivs[BONE_FORE_L], pivs[BONE_ARM_L], _qTmpC);

  qFromZPitchYTwistXRoll(_qTmpC, 0, armSlamR, -0.16, 0);
  setChildBone(BONE_ARM_R, BONE_SPINE, pivs[BONE_ARM_R], pivs[BONE_SPINE], _qTmpC);
  qFromZPitchYTwistXRoll(_qTmpC, 0, 0.26, -0.10, 0);
  setChildBone(BONE_FORE_R, BONE_ARM_R, pivs[BONE_FORE_R], pivs[BONE_ARM_R], _qTmpC);

  // 2-Segment Articulated Dorsal Bat-Wings (inner flap + trailing outer membrane whip!)
  const flapRate = (state === 1 || state === 2 || state === 7) ? 0.95 : 0.58;
  const flapAmp = (state === 2 || state === 7) ? 0.46 : 0.34;
  let flapInner = Math.sin(phase * flapRate) * flapAmp;
  let flapOuter = Math.sin(phase * flapRate - 0.65) * (flapAmp * 0.72);
  if (state === 6) {
    const d = Math.min(1, animT * 1.5);
    flapInner = -0.52 * d;
    flapOuter = -0.28 * d;
  }

  qFromZPitchYTwistXRoll(_qTmpC, 0, 0, -flapInner, flapInner * 0.38);
  setChildBone(BONE_EXTRA_L, BONE_SPINE, pivs[BONE_EXTRA_L], pivs[BONE_SPINE], _qTmpC);
  qFromZPitchYTwistXRoll(_qTmpC, 0, 0, -flapOuter, flapOuter * 0.32);
  setChildBone(BONE_TIP_L, BONE_EXTRA_L, pivs[BONE_TIP_L], pivs[BONE_EXTRA_L], _qTmpC);

  qFromZPitchYTwistXRoll(_qTmpC, 0, 0, flapInner, -flapInner * 0.38);
  setChildBone(BONE_EXTRA_R, BONE_SPINE, pivs[BONE_EXTRA_R], pivs[BONE_SPINE], _qTmpC);
  qFromZPitchYTwistXRoll(_qTmpC, 0, 0, flapOuter, -flapOuter * 0.32);
  setChildBone(BONE_TIP_R, BONE_EXTRA_R, pivs[BONE_EXTRA_R], pivs[BONE_EXTRA_R], _qTmpC);

  packDualQuaternions(pivs, outQr, outQd);
  return 8;
}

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
    case 6: return 11.2; // Cute / Fantasy Heroic Biped lively run
    case 7: return 7.4;  // Royal Jelly Slime bouncy hop
    case 8: return 12.0; // Arcade Kart engine suspension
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
