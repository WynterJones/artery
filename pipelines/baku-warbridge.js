// Baku 0.7.5 (Headless Blender 5.3) — Artery Monumental 4-Lane War Bridge & Recessed-Portal Fortresses
// Builds 3 cohesive PS2 architectural GLBs with clean unstretched box/road UVs, rich warzone shoulder detail,
// overhead Interstate steel truss gantry + corrupted obsidian arch, suspension cables, and deep interior spawn bays:
//   1. military_bridge.glb   — 72m x 20.4m 4-Lane Fortified Interstate Overpass (playable -33.5..+33.5m x -7.6..+7.6m 100% open!)
//   2. military_barracks.glb — West Task Force Light Compound (placed at x=-34.2m) with 9.4m wide x 8.0m deep recessed deployment tunnel
//   3. demon_castle.glb      — East Gothic Obsidian Demon Citadel (placed at x=+34.2m) with 9.6m wide x 8.0m deep blazing Hell-Gate cavern

const texDir = params.texDir;
const outDir = params.outDir;

const MAT_DEFS = {
  tex_road:       { col: [1.00, 1.00, 1.00, 1], rough: 0.90, metal: 0.04, img: `${texDir}/military_road.jpg` },
  tex_wall:       { col: [0.68, 0.70, 0.73, 1], rough: 0.84, metal: 0.06, img: `${texDir}/wall_stone.jpg` },
  tex_flagstone:  { col: [0.54, 0.52, 0.56, 1], rough: 0.82, metal: 0.08, img: `${texDir}/bridge_floor.jpg` },
  tex_tank:       { col: [0.62, 0.72, 0.52, 1], rough: 0.54, metal: 0.30, img: `${texDir}/tank_armor.jpg` },
  tex_polymer:    { col: [0.34, 0.36, 0.30, 1], rough: 0.64, metal: 0.18, img: `${texDir}/tank_armor.jpg` },
  tex_gunmetal:   { col: [0.22, 0.25, 0.30, 1], rough: 0.38, metal: 0.82, img: `${texDir}/tank_armor.jpg` },
  tex_barrel:     { col: [0.52, 0.56, 0.62, 1], rough: 0.26, metal: 0.90, img: `${texDir}/tank_armor.jpg` },
  tex_gold:       { col: [0.96, 0.78, 0.34, 1], rough: 0.34, metal: 0.78, img: `${texDir}/gold_trim.jpg` },
  tex_ember:      { col: [0.48, 0.34, 0.32, 1], rough: 0.42, metal: 0.62, img: `${texDir}/armor_ember.jpg` },
  mat_hazard:     { col: [0.94, 0.72, 0.12, 1], rough: 0.48, metal: 0.20 },
  mat_sandbag:    { col: [0.56, 0.48, 0.35, 1], rough: 0.88, metal: 0.02 },
  mat_glow_optic: { col: [0.22, 1.00, 0.56, 1], rough: 0.15, metal: 0.0,  emit: 2.8 },
  mat_glow_gold:  { col: [1.00, 0.82, 0.34, 1], rough: 0.18, metal: 0.0,  emit: 2.8 },
  mat_glow_ember: { col: [1.00, 0.28, 0.06, 1], rough: 0.16, metal: 0.0,  emit: 3.4 },
};

function makeMat(name) {
  let m = D.materials.get(name);
  if (m) return m;
  const def = MAT_DEFS[name];
  m = D.materials.new(name);
  m.use_nodes = true;
  const tree = m.node_tree;
  const bsdf = tree.nodes.get('Principled BSDF');
  bsdf.inputs.get('Base Color').default_value = def.col;
  bsdf.inputs.get('Roughness').default_value = def.rough;
  bsdf.inputs.get('Metallic').default_value = def.metal;
  if (def.emit) {
    bsdf.inputs.get('Emission Color').default_value = def.col;
    bsdf.inputs.get('Emission Strength').default_value = def.emit;
  }
  return m;
}

function clearAll() {
  for (const o of Array.from(D.objects)) D.objects.remove(o, { do_unlink: true });
}

function finalizePart(o, matName, uvScale = 0.24, bevel = 0.04, smooth = false, roadMode = false) {
  bpy.ops.object.select_all({ action: 'DESELECT' });
  o.select_set(true);
  C.view_layer.objects.active = o;
  bpy.ops.object.transform_apply({ location: false, rotation: true, scale: true });
  if (bevel > 0) {
    const bev = o.modifiers.new('Bev', 'BEVEL');
    bev.width = bevel;
    bev.segments = 1;
    bev.limit_method = 'ANGLE';
    bpy.ops.object.modifier_apply({ modifier: 'Bev' });
  }
  const tri = o.modifiers.new('Tri', 'TRIANGULATE');
  bpy.ops.object.modifier_apply({ modifier: 'Tri' });
  const mesh = o.data;
  for (const p of mesh.polygons) p.use_smooth = smooth;
  while (mesh.uv_layers.length) mesh.uv_layers.remove(mesh.uv_layers[0]);
  mesh.uv_layers.new({ name: 'UVMap' });
  const uv = mesh.uv_layers.get('UVMap').data;
  const verts = mesh.vertices;
  const ox = o.location[0], oy = o.location[1], oz = o.location[2];
  for (const poly of mesh.polygons) {
    const n = poly.normal;
    const ax = Math.abs(n[0]), ay = Math.abs(n[1]), az = Math.abs(n[2]);
    for (const li of poly.loop_indices) {
      const co = verts[mesh.loops[li].vertex_index].co;
      const wx = co[0] + ox, wy = co[1] + oy, wz = co[2] + oz;
      if (roadMode && az >= ax && az >= ay) {
        uv[li].uv = [wy / 10.2 + 0.5, wx / 12.0];
      } else if (az >= ax && az >= ay) {
        uv[li].uv = [wx * uvScale, wy * uvScale];
      } else if (ax >= ay) {
        uv[li].uv = [wy * uvScale, wz * uvScale];
      } else {
        uv[li].uv = [wx * uvScale, wz * uvScale];
      }
    }
  }
  mesh.materials.clear();
  mesh.materials.append(makeMat(matName));
  return o;
}

function box(name, loc, dim, mat, bevel = 0.05, rotDeg = null, uvScale = 0.24, roadMode = false) {
  bpy.ops.mesh.primitive_cube_add({ size: 1, location: loc });
  const o = C.active_object;
  o.name = name;
  o.scale = dim;
  if (rotDeg) o.rotation_euler = rotDeg.map((d) => (d * Math.PI) / 180);
  return finalizePart(o, mat, uvScale, bevel, false, roadMode);
}

function cyl(name, loc, r, depth, verts, mat, rotDeg = null, bevel = 0.025, smooth = false, uvScale = 0.26) {
  bpy.ops.mesh.primitive_cylinder_add({ vertices: verts, radius: r, depth, location: loc });
  const o = C.active_object;
  o.name = name;
  if (rotDeg) o.rotation_euler = rotDeg.map((d) => (d * Math.PI) / 180);
  return finalizePart(o, mat, uvScale, bevel, smooth, false);
}

function cone(name, loc, r1, r2, depth, verts, mat, rotDeg = null, smooth = false, uvScale = 0.26) {
  bpy.ops.mesh.primitive_cone_add({ vertices: verts, radius1: r1, radius2: r2, depth, location: loc });
  const o = C.active_object;
  o.name = name;
  if (rotDeg) o.rotation_euler = rotDeg.map((d) => (d * Math.PI) / 180);
  return finalizePart(o, mat, uvScale, 0.0, smooth, false);
}

// Connects two 3D points `p0` -> `p1` in Blender Z-up space with a clean structural steel cylinder/cable!
function addSpanBeam(name, p0, p1, radius, verts, mat, smooth = true) {
  const dx = p1[0] - p0[0], dy = p1[1] - p0[1], dz = p1[2] - p0[2];
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-4) return null;
  const mx = (p0[0] + p1[0]) * 0.5, my = (p0[1] + p1[1]) * 0.5, mz = (p0[2] + p1[2]) * 0.5;
  bpy.ops.mesh.primitive_cylinder_add({ vertices: verts, radius, depth: len, location: [mx, my, mz] });
  const o = C.active_object;
  o.name = name;
  // Align local +Z to `(dx, dy, dz)`
  const horiz = Math.hypot(dx, dy);
  const pitchY = Math.atan2(horiz, dz);
  const yawZ = Math.atan2(dy, dx);
  o.rotation_euler = [0, pitchY, yawZ];
  return finalizePart(o, mat, 0.30, 0.0, smooth, false);
}

// ============================================================================
// 1. MONUMENTAL 4-LANE INTERSTATE WAR BRIDGE (`military_bridge.glb`, 72m x 20.4m)
//    Note: Stage 02 chasm discards `|x| < 6.8m`, so all towers, gantries & props
//    sit cleanly outside `|x| >= 8.2m` and outside `|y_blender| >= 8.05m`!
// ============================================================================
clearAll();

box('bridge__deck',   [0, 0, -0.60], [72.0, 20.4, 1.20], 'tex_road', 0.05, null, 0.12, true);
box('bridge__girder', [0, 0, -2.35], [71.2, 18.4, 2.30], 'tex_wall', 0.08, null, 0.20);
// Outer Cantilevered Steel Box-Girder Facia Beams & Riveted Side Walkways (`|y| = 9.95..10.35`, proud of deck!)
for (const s of [-1, 1]) {
  box(`facia_beam_${s}`, [0, s * 10.28, -0.92], [71.6, 0.26, 0.72], 'tex_gunmetal', 0.03, null, 0.28);
}

// 5 Massive Viaduct Support Columns, Steel Cross-Caps & Under-Deck Diagonal Steel Arch Struts
const pierXs = [-26, -13, 0, 13, 26];
for (const px of pierXs) {
  box(`pier_${px}`, [px, 0, -10.5], [3.8, 16.2, 14.5], 'tex_wall', 0.10, null, 0.18);
  box(`cap_${px}`,  [px, 0, -3.55], [4.6, 19.6, 1.05], 'tex_gunmetal', 0.06, null, 0.22);
  // Twin diagonal steel arch knee-braces supporting the outer deck soffit from each pier!
  if (px !== 0) {
    addSpanBeam(`arch_strut_L_${px}`, [px - 1.6, -8.4, -7.2], [px - 5.4, -8.4, -2.6], 0.28, 8, 'tex_gunmetal', false);
    addSpanBeam(`arch_strut_R_${px}`, [px + 1.6, -8.4, -7.2], [px + 5.4, -8.4, -2.6], 0.28, 8, 'tex_gunmetal', false);
  }
}

// Fortified North (+Y -> -Z background) & Sightline-Safe South (-Y -> +Z foreground) Highway Parapets
for (let x = -30; x <= 30; x += 6) {
  box(`jersN_${x}`, [x,  9.55, 0.625], [5.55, 1.10, 1.25], 'tex_wall', 0.06, null, 0.30);
  box(`hazN_${x}`,  [x,  8.93, 0.18],  [5.45, 0.12, 0.22], 'mat_hazard', 0.01, null, 0.50);
  box(`railN_${x}`, [x,  9.55, 1.42],  [5.35, 0.18, 0.16], 'tex_gunmetal', 0.02, null, 0.40);

  // Low foreground curb wall (0.65m tall) + amber reflector pips so camera never gets occluded at low hero angles!
  box(`jersS_${x}`, [x, -9.55, 0.325], [5.55, 0.95, 0.65], 'tex_wall', 0.05, null, 0.30);
  box(`hazS_${x}`,  [x, -9.00, 0.14],  [5.45, 0.10, 0.16], 'mat_hazard', 0.01, null, 0.50);
  if (Math.abs(x) >= 12) {
    box(`reflS_${x}`, [x, -8.98, 0.52], [0.34, 0.08, 0.10], x < 0 ? 'mat_glow_gold' : 'mat_glow_ember', 0.01);
  }
}

// Background (+Y -> -Z) 7.4m Steel Suspension Towers, Cobra-Head Highway Streetlamps & Catenary Steel Cables!
for (const px of [-26, -11, 11, 26]) {
  const isWest = px < 0;
  box(`tower_plinth_${px}`, [px, 10.02, 0.96], [1.65, 1.38, 2.28], 'tex_wall', 0.06);
  box(`tower_mast_${px}`,   [px, 10.05, 4.65], [1.05, 1.02, 5.20], 'tex_gunmetal', 0.04);
  box(`tower_saddle_${px}`, [px, 10.05, 7.42], [1.32, 1.24, 0.46], 'tex_gold', 0.03);
  // Cantilevered Cobra-Head Highway Floodlight Arm reaching over the North shoulder (`z = 6.15m`)
  box(`cobra_arm_${px}`,    [px,  8.52, 6.22], [0.42, 2.85, 0.28], 'tex_gunmetal', 0.03, [-6, 0, 0]);
  box(`cobra_hood_${px}`,   [px,  7.18, 6.08], [0.76, 1.02, 0.26], isWest ? 'tex_barrel' : 'tex_ember', 0.03);
  box(`cobra_lens_${px}`,   [px,  7.18, 5.91], [0.62, 0.82, 0.08], isWest ? 'mat_glow_gold' : 'mat_glow_ember', 0.01);
}

// Sweeping Catenary Suspension Steel Cables along North Tower Line (`y = +10.08m`, clear of Stage 02 `|x| < 6.8m` gap!)
const catenarySpans = [
  [[-33.2, 10.08, 5.6], [-26.0, 10.08, 7.50], 4],
  [[-26.0, 10.08, 7.50], [-11.0, 10.08, 7.50], 6],
  [[ 11.0, 10.08, 7.50], [ 26.0, 10.08, 7.50], 6],
  [[ 26.0, 10.08, 7.50], [ 33.2, 10.08, 6.10], 4],
];
catenarySpans.forEach(([a, b, segs], si) => {
  const sag = segs === 6 ? 1.45 : 0.65;
  for (let i = 0; i < segs; i++) {
    const t0 = i / segs, t1 = (i + 1) / segs;
    const s0 = 4 * t0 * (1 - t0) * sag;
    const s1 = 4 * t1 * (1 - t1) * sag;
    const p0 = [a[0] + (b[0] - a[0]) * t0, a[1], a[2] + (b[2] - a[2]) * t0 - s0];
    const p1 = [a[0] + (b[0] - a[0]) * t1, a[1], a[2] + (b[2] - a[2]) * t1 - s1];
    addSpanBeam(`cat_cable_${si}_${i}`, p0, p1, 0.095, 8, 'tex_barrel', true);
    if (i > 0 && segs === 6) {
      // Vertical suspender hanger rods dropping to parapet rail
      addSpanBeam(`cat_hang_${si}_${i}`, [p0[0], 10.08, p0[2] - 0.08], [p0[0], 10.08, 1.55], 0.045, 6, 'tex_gunmetal', true);
    }
  }
});

// ============================================================================
// WEST MILITARY INTERSTATE 04 OVERHEAD TRUSS GANTRY (`x = -21.5m`, clearance = 6.45m!)
// ============================================================================
for (const s of [-1, 1]) {
  // Stepped steel A-frame truss legs planted on outer walkways (`|y| = 10.05m`)
  box(`gantryW_foot_${s}`, [-21.5, s * 10.05, 0.63], [1.55, 1.08, 1.62], 'tex_wall', 0.05);
  box(`gantryW_legA_${s}`, [-22.05, s * 10.05, 4.15], [0.44, 0.52, 5.65], 'tex_gunmetal', 0.03, [0, 5, 0]);
  box(`gantryW_legB_${s}`, [-20.95, s * 10.05, 4.15], [0.44, 0.52, 5.65], 'tex_gunmetal', 0.03, [0, -5, 0]);
}
// Overhead Cross-Highway Box Truss Chords (`z = 6.80m` & `z = 7.65m`, spanning `y in [-10.3, +10.3]`)
box('gantryW_chord_low', [-21.5, 0.0, 6.82], [0.96, 20.8, 0.42], 'tex_gunmetal', 0.03);
box('gantryW_chord_up',  [-21.5, 0.0, 7.68], [0.96, 20.8, 0.40], 'tex_gunmetal', 0.03);
for (let gy = -8; gy <= 8; gy += 4) {
  box(`gantryW_post_${gy}`, [-21.5, gy, 7.25], [0.76, 0.28, 0.52], 'tex_barrel', 0.02);
}
// Twin Interstate Tactical Green Signboards + Gold Reflective Frame + 4 Lane Signal Beacons!
box('gantryW_sign_L',     [-20.88,  4.2, 7.30], [0.16, 6.8, 1.38], 'tex_tank', 0.03);
box('gantryW_sign_L_rim', [-20.77,  4.2, 7.30], [0.06, 6.4, 0.22], 'tex_gold', 0.01);
box('gantryW_sign_R',     [-20.88, -4.2, 7.30], [0.16, 6.8, 1.38], 'tex_tank', 0.03);
box('gantryW_sign_R_rim', [-20.77, -4.2, 7.30], [0.06, 6.4, 0.22], 'tex_gold', 0.01);
for (const ly of [-5.4, -1.8, 1.8, 5.4]) {
  box(`gantryW_sig_${ly}`,  [-20.76, ly, 6.76], [0.10, 0.46, 0.20], 'mat_glow_optic', 0.01);
  // Underslung Warm Sodium Floodlight Pods lighting the roadway below!
  box(`gantryW_hood_${ly}`, [-21.50, ly, 6.52], [0.64, 0.92, 0.18], 'tex_gunmetal', 0.02);
  box(`gantryW_lamp_${ly}`, [-21.50, ly, 6.39], [0.50, 0.76, 0.08], 'mat_glow_gold', 0.01);
}

// ============================================================================
// EAST CORRUPTED OBSIDIAN ARCHWAY & HANGING SKULL-BRAZIERS (`x = +21.5m`, clearance = 6.60m!)
// ============================================================================
for (const s of [-1, 1]) {
  box(`archE_plinth_${s}`,  [21.5, s * 10.02, 1.06], [2.10, 1.36, 2.48], 'tex_ember', 0.07);
  cone(`archE_pillar_${s}`, [21.5, s *  9.88, 4.75], 0.98, 0.62, 5.40, 7, 'tex_ember', [s * -5, 0, 0]);
  cone(`archE_horn_${s}`,   [21.5, s *  8.45, 7.55], 0.64, 0.08, 2.75, 6, 'tex_gold',  [s * -38, 0, 0]);
  box(`archE_rune_${s}`,    [20.68, s * 9.85, 4.25], [0.18, 0.34, 1.85], 'mat_glow_ember', 0.01);

  // Suspended Hanging Iron-Chain Fire Braziers over outer lanes (`|y| = 6.85m, z = 5.45m` -> 5.2m clear!)
  addSpanBeam(`archE_beam_${s}`, [21.5, s * 9.2, 6.95], [21.5, s * 6.5, 6.65], 0.24, 7, 'tex_gunmetal', false);
  cyl(`archE_chain_${s}`,  [21.5, s * 6.75, 6.10], 0.055, 1.10, 6, 'tex_gunmetal');
  cyl(`archE_cage_${s}`,   [21.5, s * 6.75, 5.38], 0.48,  0.44, 8, 'tex_ember');
  cyl(`archE_fire_${s}`,   [21.5, s * 6.75, 5.22], 0.38,  0.24, 8, 'mat_glow_ember');
}

// ============================================================================
// SHOULDER WARZONE EMPLACEMENTS (`|y_blender| >= 8.15m`, 100% clear of 4 troop lanes!)
// ============================================================================
// West Military Shoulder: Sandbagged Revetments, Steel Czech Tank Hedgehogs, Fuel Drums & Ammo Crates
for (const sx of [-28.2, -16.2]) {
  box(`sb_low_${sx}`,  [sx, 8.38, 0.32], [2.55, 0.92, 0.64], 'mat_sandbag', 0.05);
  box(`sb_top_${sx}`,  [sx, 8.44, 0.80], [2.05, 0.74, 0.38], 'mat_sandbag', 0.05);
  box(`crateA_${sx}`,  [sx + 1.85, 8.42, 0.34], [0.88, 0.76, 0.68], 'tex_tank', 0.03);
  cyl(`drumA_${sx}`,   [sx - 1.80, 8.45, 0.46], 0.30, 0.92, 10, 'tex_polymer', null, 0.02, true);
}
// Crossed Steel I-Beam Czech Anti-Tank Hedgehogs at West Checkpoint (`x = -10.2, y = +-8.35`)
for (const [hx, hy] of [[-9.6, 8.38], [-19.2, -8.46]]) {
  box(`hedge_a_${hx}`, [hx, hy, 0.56], [0.16, 1.38, 0.16], 'tex_gunmetal', 0.01, [38, 0, 22]);
  box(`hedge_b_${hx}`, [hx, hy, 0.56], [1.38, 0.16, 0.16], 'tex_gunmetal', 0.01, [18, 38, -24]);
  box(`hedge_c_${hx}`, [hx, hy, 0.58], [0.16, 0.16, 1.38], 'tex_gunmetal', 0.01, [24, -28, 12]);
}

// East Demon Breach Shoulder: Clustered Obsidian Monoliths, Magma Fissure Pedestals & Standing Braziers
for (const [ex, ey, sgn] of [[9.8, 8.46, 1], [16.8, 8.48, -1], [27.6, 8.46, 1], [17.4, -8.50, -1]]) {
  cone(`ob_main_${ex}_${ey}`, [ex, ey, 1.35], 0.68, 0.07, 2.75, 6, 'tex_ember', [sgn * -9, sgn * -12, 0]);
  cone(`ob_sub_${ex}_${ey}`,  [ex + sgn * 0.72, ey + (ey > 0 ? 0.14 : -0.14), 0.78], 0.44, 0.06, 1.60, 6, 'tex_ember', [sgn * 14, 16, 0]);
  box(`ob_vein_${ex}_${ey}`,  [ex - sgn * 0.15, ey - (ey > 0 ? 0.34 : -0.34), 0.72], [0.14, 0.14, 1.05], 'mat_glow_ember', 0.01, [sgn * -9, sgn * -12, 0]);
}

const bridgeObjects = Array.from(D.objects).filter((o) => o.type === 'MESH').map((o) => o.name);
const bridgeRes = await ba.export.glb({
  path: `${outDir}/military_bridge.glb`,
  objects: bridgeObjects,
});

// ============================================================================
// 2. WEST MILITARY BARRACKS (`military_barracks.glb`, anchored at world x = -34.2m)
//    Features a 9.4m-wide x 8.0m-deep recessed dark deployment tunnel so troops/tanks
//    physically march & roll out from inside the base + floodlight masts & SATCOM dome!
// ============================================================================
clearAll();

box('mb_pier',       [-9.25, 0.0, -8.10], [15.5, 23.6, 14.6], 'tex_wall', 0.12, null, 0.16);
box('mb_apron',      [-9.46, 0.0, -0.37], [15.28, 24.4, 0.74], 'tex_gunmetal', 0.05, null, 0.18);
box('mb_curb_N',     [-5.2, -11.4, 0.50], [9.2,  1.3,  1.04], 'tex_wall', 0.05);
box('mb_curb_S',     [-5.2,  11.4, 0.40], [9.2,  1.3,  0.84], 'tex_wall', 0.05);

for (const s of [-1, 1]) {
  box(`mb_gate_pier_${s}`, [-1.85, s * 7.12, 2.90], [3.90, 4.20, 6.04], 'tex_wall', 0.08);
  box(`mb_gate_arm_${s}`,  [-0.15, s * 6.76, 2.48], [1.24, 3.80, 5.34], 'tex_tank', 0.06);
  box(`mb_haz_${s}`,       [ 0.58, s * 5.05, 2.36], [0.18, 0.52, 4.56], 'mat_hazard', 0.02);
  box(`mb_tun_wall_${s}`,  [-4.35, s * 5.05, 2.40], [7.30, 0.70, 4.90], 'tex_gunmetal', 0.03);
  box(`mb_tun_guide_${s}`, [-4.20, s * 4.58, 0.24], [7.00, 0.18, 0.34], 'mat_glow_optic', 0.01);

  // Cantilevered Apron Sodium Floodlight Hoods mounted high on Sally-Port Bastions (`z = 5.45m`)
  box(`mb_flood_arm_${s}`, [ 0.75, s * 6.76, 5.42], [0.92, 0.46, 0.22], 'tex_gunmetal', 0.02);
  box(`mb_flood_lamp_${s}`,[ 1.02, s * 6.76, 5.26], [0.46, 0.96, 0.12], 'mat_glow_gold', 0.01);

  // Pillbox Bunker + Dual 50mm Autocannon Turret
  box(`mb_pill_base_${s}`, [ 0.05, s * 9.10, 1.24], [2.60, 3.30, 2.98], 'tex_wall', 0.08);
  cyl(`mb_pill_ring_${s}`, [ 0.15, s * 9.10, 2.86], 1.22, 0.50, 10, 'tex_gunmetal');
  box(`mb_turret_${s}`,    [ 0.25, s * 9.10, 3.38], [1.95, 1.68, 0.98], 'tex_tank', 0.06);
  cyl(`mb_gunA_${s}`,      [ 1.80, s * 9.10 - 0.30, 3.42], 0.13, 2.4, 8, 'tex_barrel', [0, 90, 0], 0.01);
  cyl(`mb_gunB_${s}`,      [ 1.80, s * 9.10 + 0.30, 3.42], 0.13, 2.4, 8, 'tex_barrel', [0, 90, 0], 0.01);
  box(`mb_optic_${s}`,     [ 1.25, s * 9.10, 3.65], [0.20, 0.54, 0.25], 'mat_glow_optic', 0.01);
}

// Overhead Sally-Port Lintel, Brass League Crest & Deep Hangar Tunnel Ceiling/Backwall
box('mb_lintel',      [-1.50, 0.0, 5.56], [3.60, 14.2, 1.32], 'tex_tank', 0.07);
box('mb_lintel_trim', [ 0.42, 0.0, 5.56], [0.24, 9.2, 0.58], 'tex_gold', 0.03);
cyl('mb_crest_med',   [ 0.65, 0.0, 5.60], 0.88, 0.24, 8, 'tex_gold', [0, 90, 0], 0.03);
box('mb_crest_wingL', [ 0.54,-1.55,5.60], [0.16, 1.95, 0.40], 'tex_gold', 0.02, [10, 0, 0]);
box('mb_crest_wingR', [ 0.54, 1.55,5.60], [0.16, 1.95, 0.40], 'tex_gold', 0.02, [-10, 0, 0]);

box('mb_tun_ceil',    [-4.35, 0.0, 5.14], [7.50, 10.6, 0.62], 'tex_gunmetal', 0.03);
box('mb_bay_back',    [-8.18, 0.0, 2.42], [0.76, 10.2, 5.48], 'tex_gunmetal', 0.02);
box('mb_bay_glow1',   [-2.60, 0.0, 4.74], [1.20, 7.6,  0.16], 'mat_glow_gold', 0.01);
box('mb_bay_glow2',   [-5.80, 0.0, 4.74], [1.20, 7.6,  0.16], 'mat_glow_gold', 0.01);

// Curved Quonset Hangar Roof, Rear Command Bunker, SATCOM Radome & Radar Control Watchtower
cyl('mb_quonset_main', [-8.4, 0.0, 4.3], 5.6, 17.8, 14, 'tex_tank', [90, 0, 0], 0.04, true);
for (const ry of [-6.8, -3.4, 0.0, 3.4, 6.8]) {
  cyl(`mb_qrib_${ry}`, [-8.4, ry, 4.3], 5.82, 0.48, 14, 'tex_gunmetal', [90, 0, 0], 0.02, true);
}
box('mb_rear_bunker', [-11.55, 0.0, 2.45], [5.90, 20.4, 5.70], 'tex_wall', 0.08);
box('mb_cmd_deck',    [-6.2, 0.0, 8.15], [6.4, 12.6, 3.2], 'tex_tank', 0.08);
box('mb_cmd_roof',    [-6.3, 0.0, 9.95], [7.0, 13.4, 0.62],'tex_gunmetal', 0.05);
for (const wy of [-4.2, -1.4, 1.4, 4.2]) {
  box(`mb_cmd_win_${wy}`, [-2.95, wy, 8.35], [0.20, 1.80, 0.72], 'mat_glow_optic', 0.01);
}
// Rooftop Anti-Aircraft Searchlight Turret & Comms Mast on South Wing (`y = +8.2`)
cyl('mb_aa_base',     [-6.6, 8.0, 10.55], 1.15, 0.65, 10, 'tex_gunmetal');
cyl('mb_aa_drum',     [-6.2, 8.0, 11.45], 0.72, 0.95, 12, 'tex_barrel', [0, 52, -18], 0.02, true);
cyl('mb_aa_lens',     [-5.82,7.86,11.75], 0.60, 0.12, 12, 'mat_glow_gold', [0, 52, -18], 0.01, true);
cyl('mb_comm_mast',   [-8.4, 4.2, 12.40], 0.12, 4.40, 8,  'tex_barrel');
box('mb_comm_beacon', [-8.4, 4.2, 14.72], [0.24, 0.24, 0.24], 'mat_glow_ember', 0.01);

box('mb_tower_col',   [-7.4, -8.2, 9.8],  [3.0, 3.0, 7.6], 'tex_gunmetal', 0.05);
box('mb_tower_cab',   [-7.4, -8.2, 13.6], [3.8, 3.8, 2.1], 'tex_tank', 0.06);
box('mb_tower_glass', [-5.45,-8.2, 13.65],[0.18, 2.9, 0.88],'mat_glow_optic', 0.01);
cone('mb_radar_dish', [-6.9, -8.2, 15.6], 1.75, 0.22, 0.90, 12, 'tex_barrel', [0, 58, 15], true);

const barracksObjects = Array.from(D.objects).filter((o) => o.type === 'MESH').map((o) => o.name);
const barracksRes = await ba.export.glb({
  path: `${outDir}/military_barracks.glb`,
  objects: barracksObjects,
});

// ============================================================================
// 3. EAST GOTHIC OBSIDIAN DEMON CASTLE (`demon_castle.glb`, anchored at world x = +34.2m)
//    Features a 9.6m-wide x 8.0m-deep Hell-Gate cavern throat, flying buttresses & rose window!
// ============================================================================
clearAll();

box('dc_pier',        [ 9.50, 0.0, -8.10], [15.2, 24.0, 14.6], 'tex_ember', 0.14, null, 0.16);
box('dc_courtyard',   [ 9.55, 0.0, -0.37], [15.46, 24.8, 0.74], 'tex_flagstone', 0.05, null, 0.20);

for (const s of [-1, 1]) {
  box(`dc_gate_pier_${s}`, [ 1.85, s * 7.05, 3.84], [3.90, 4.10, 7.92], 'tex_wall', 0.08);
  box(`dc_gate_rib_${s}`,  [-0.24, s * 6.18, 3.41], [1.16, 1.80, 7.18], 'tex_ember', 0.06);
  box(`dc_arch_arm_${s}`,  [ s < 0 ? 0.94 : 1.06, s * 2.85, 6.85], [3.04, 5.90, 1.45], 'tex_wall', 0.06, [s * -23, 0, 0]);
  box(`dc_cav_wall_${s}`,  [ 4.25, s * 5.05, 2.96], [7.40, 0.74, 6.02], 'tex_ember', 0.04);

  // Twin Towering Octagonal Gothic Spire Battlement Towers (`z = +-9.4m, 16.3m tall!`)
  cyl(`dc_tower_${s}`,     [ 2.80, s * 9.40, 5.28], 2.85, 11.04, 8, 'tex_wall', null, 0.05);
  cyl(`dc_tower_band_${s}`,[ 2.80, s * 9.40, 10.5], 3.18, 1.00,  8, 'tex_ember', null, 0.04);
  cone(`dc_spire_${s}`,    [ 2.80, s * 9.40, 13.6], 3.35, 0.08,  5.4, 8, 'tex_gunmetal', null, false);
  for (let k = 0; k < 8; k++) {
    const ang = (k * Math.PI) / 4;
    const mx = 2.8 + Math.cos(ang) * 2.82;
    const my = s * 9.4 + Math.sin(ang) * 2.82;
    box(`dc_tmerl_${s}_${k}`, [mx, my, 11.4], [0.68, 0.68, 0.92], 'tex_wall', 0.03, [0, 0, (ang * 180) / Math.PI]);
  }
  box(`dc_tslit_${s}`,     [-0.14, s * 9.40, 6.60], [0.26, 0.52, 2.35], 'mat_glow_ember', 0.01);
  cyl(`dc_brazier_${s}`,   [-0.45, s * 7.20, 1.54], 0.88, 1.88, 8, 'tex_ember');
  cyl(`dc_braz_fire_${s}`, [-0.45, s * 7.20, 2.56], 0.72, 0.28, 8, 'mat_glow_ember');

  // Gothic Flying Buttress Spires flanking the Courtyard (`|y| = 11.4m`)
  box(`dc_buttress_${s}`,  [ 6.80, s * 11.3, 4.40], [3.20, 1.45, 8.80], 'tex_ember', 0.06);
  cone(`dc_pinnacle_${s}`, [ 6.80, s * 11.3, 10.3], 1.05, 0.08, 3.10, 6, 'tex_gold', null, false);
}

// Raised Iron Portcullis Fangs + Glowing Hell-Eye Rose Medallion in Keystone
box('dc_keystone',    [ 0.75, 0.0, 7.95], [3.84, 2.20, 2.04], 'tex_gold', 0.05);
cyl('dc_rose_eye',    [-1.22, 0.0, 8.05], 0.72, 0.16, 10, 'mat_glow_ember', [0, 90, 0], 0.02);
for (const py of [-3.6, -2.4, -1.2, 0.0, 1.2, 2.4, 3.6]) {
  cone(`dc_fang_${py}`, [0.18, py, 5.55], 0.26, 0.03, 1.85, 4, 'tex_gunmetal', [180, 0, 0]);
}
box('dc_port_bar',    [ 0.18, 0.0, 6.38], [0.38, 8.8, 0.42], 'tex_gunmetal', 0.02);

// Deep Blazing Hell-Rift Portal Throat
box('dc_cav_ceil',    [ 4.25, 0.0, 6.20], [7.50, 10.6, 0.84], 'tex_ember', 0.04);
box('dc_rift_back',   [ 8.20, 0.0, 3.08], [0.80, 10.2, 6.76], 'tex_ember', 0.03);
box('dc_rift_portal', [ 7.35, 0.0, 2.92], [0.40, 8.2,  5.64], 'mat_glow_ember', 0.02);
box('dc_rift_frameL', [ 7.10,-4.30, 2.86],[0.75, 0.65, 6.12], 'tex_gold', 0.03);
box('dc_rift_frameR', [ 7.10, 4.30, 2.86],[0.75, 0.65, 6.12], 'tex_gold', 0.03);

// Colossal Central Crenellated Demon Keep Citadel
box('dc_keep_lower',  [11.65, 0.0, 4.90], [5.90, 17.6, 10.6], 'tex_wall', 0.09);
box('dc_keep_brow',   [ 6.40, 0.0, 8.42], [4.40, 17.4, 3.48], 'tex_wall', 0.08);
box('dc_keep_upper',  [ 9.00, 0.0, 12.0], [7.00, 11.2, 6.20], 'tex_ember', 0.08);
box('dc_keep_trim',   [ 5.38, 0.0, 10.1], [0.54, 11.8, 0.65], 'tex_gold', 0.03);

for (const my of [-7.2, -4.8, -2.4, 0.0, 2.4, 4.8, 7.2]) {
  box(`dc_cmerl_${my}`, [4.35, my, 10.7], [0.95, 1.25, 1.25], 'tex_wall', 0.04);
}
for (const my of [-4.4, -2.2, 0.0, 2.2, 4.4]) {
  box(`dc_kmerl_${my}`, [5.65, my, 15.5], [0.88, 1.15, 1.25], 'tex_ember', 0.04);
}
for (const wy of [-2.8, 0.0, 2.8]) {
  box(`dc_kwin_${wy}`, [5.42, wy, 12.4], [0.26, 0.72, 2.55], 'mat_glow_ember', 0.01);
}
for (const s of [-1, 1]) {
  cone(`dc_horn_base_${s}`, [6.2, s * 4.8, 15.4], 1.05, 0.52, 2.9, 7, 'tex_ember', [s * -28, -22, 0]);
  cone(`dc_horn_tip_${s}`,  [5.4, s * 6.0, 17.4], 0.54, 0.05, 3.1, 7, 'tex_gold',  [s * -44, -34, 0]);
}

const castleObjects = Array.from(D.objects).filter((o) => o.type === 'MESH').map((o) => o.name);
const castleRes = await ba.export.glb({
  path: `${outDir}/demon_castle.glb`,
  objects: castleObjects,
});

return {
  bridgeTris: bridgeObjects.length,
  bridge: bridgeRes,
  barracks: barracksRes,
  castle: castleRes,
};
