// Baku 0.7.5 (Headless Blender 5.3) — PS2 Bridgehead Fortresses Builder
// Generates two multi-material, box-UV-mapped PS2 architectural GLBs:
//   1. military_barracks.glb — West Task Force Light Fortified Barracks, Quonset Hangar, Pillbox Autocannons & Radar Watchtower
//   2. demon_castle.glb      — East Hell-Rift Gothic Obsidian Demon Castle, Crenellated Keep, Twin Spire Towers & Portcullis Rift Gate

const texDir = params.texDir;
const outDir = params.outDir;

const MAT_DEFS = {
  tex_wall:       { col: [0.68, 0.70, 0.73, 1], rough: 0.84, metal: 0.06, img: `${texDir}/wall_stone.jpg` },
  tex_flagstone:  { col: [0.54, 0.52, 0.56, 1], rough: 0.82, metal: 0.08, img: `${texDir}/bridge_floor.jpg` },
  tex_tank:       { col: [0.76, 0.88, 0.64, 1], rough: 0.52, metal: 0.34, img: `${texDir}/tank_armor.jpg` },
  tex_gunmetal:   { col: [0.24, 0.27, 0.32, 1], rough: 0.36, metal: 0.84, img: `${texDir}/tank_armor.jpg` },
  tex_barrel:     { col: [0.46, 0.50, 0.56, 1], rough: 0.26, metal: 0.90, img: `${texDir}/tank_armor.jpg` },
  tex_gold:       { col: [0.96, 0.78, 0.34, 1], rough: 0.34, metal: 0.78, img: `${texDir}/gold_trim.jpg` },
  tex_ember:      { col: [0.48, 0.34, 0.32, 1], rough: 0.42, metal: 0.62, img: `${texDir}/armor_ember.jpg` },
  mat_hazard:     { col: [0.94, 0.72, 0.12, 1], rough: 0.48, metal: 0.20 },
  mat_glow_optic: { col: [0.22, 1.00, 0.56, 1], rough: 0.15, metal: 0.0,  emit: 2.8 },
  mat_glow_gold:  { col: [1.00, 0.82, 0.32, 1], rough: 0.18, metal: 0.0,  emit: 2.5 },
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

// Note: Blender is Z-up (X = bridge axis, Y = bridge width, Z = vertical height -> glTF exports Y-up automatically!)
// Wait: let's verify Blender's glTF exporter axis convention:
// In Blender: +X -> glTF +X, +Z (up) -> glTF +Y (up), +Y -> glTF -Z (or -Y -> +Z). Since our bases are symmetric in Y/-Y (except watchtower), Z-up in Blender exports directly to Y-up in WebGL2!

function finalizePart(o, matName, uvScale = 0.24, bevel = 0.04, smooth = false) {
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
  for (const poly of mesh.polygons) {
    const n = poly.normal;
    const ax = Math.abs(n[0]), ay = Math.abs(n[1]), az = Math.abs(n[2]);
    for (const li of poly.loop_indices) {
      const co = verts[mesh.loops[li].vertex_index].co;
      if (az >= ax && az >= ay) uv[li].uv = [co[0] * uvScale, co[1] * uvScale];
      else if (ax >= ay) uv[li].uv = [co[1] * uvScale, co[2] * uvScale];
      else uv[li].uv = [co[0] * uvScale, co[2] * uvScale];
    }
  }
  mesh.materials.clear();
  mesh.materials.append(makeMat(matName));
  return o;
}

function box(name, loc, dim, mat, bevel = 0.05, rotDeg = null, uvScale = 0.24) {
  bpy.ops.mesh.primitive_cube_add({ size: 1, location: loc });
  const o = C.active_object;
  o.name = name;
  o.scale = dim;
  if (rotDeg) o.rotation_euler = rotDeg.map((d) => (d * Math.PI) / 180);
  return finalizePart(o, mat, uvScale, bevel, false);
}

function cyl(name, loc, r, depth, verts, mat, rotDeg = null, bevel = 0.03, smooth = false) {
  bpy.ops.mesh.primitive_cylinder_add({ vertices: verts, radius: r, depth, location: loc });
  const o = C.active_object;
  o.name = name;
  if (rotDeg) o.rotation_euler = rotDeg.map((d) => (d * Math.PI) / 180);
  return finalizePart(o, mat, 0.26, bevel, smooth);
}

function cone(name, loc, r1, r2, depth, verts, mat, rotDeg = null, smooth = false) {
  bpy.ops.mesh.primitive_cone_add({ vertices: verts, radius1: r1, radius2: r2, depth, location: loc });
  const o = C.active_object;
  o.name = name;
  if (rotDeg) o.rotation_euler = rotDeg.map((d) => (d * Math.PI) / 180);
  return finalizePart(o, mat, 0.26, 0.0, smooth);
}

// ============================================================================
// 1. WEST MILITARY BARRACKS & ARMORED COMMAND COMPOUND (`military_barracks.glb`)
//    Placed at world (-17.8, 0, 0), facing +X down the highway bridge.
// ============================================================================
clearAll();

// Deep fortified foundation pier & tarmac staging apron
box('mb_pier',       [-6.4, 0.0, -7.2],  [13.6, 17.2, 14.0], 'tex_wall', 0.12, null, 0.16);
box('mb_apron',      [-6.2, 0.0, -0.35], [14.0, 18.0, 0.72], 'tex_gunmetal', 0.06, null, 0.20);
box('mb_curb_N',     [-3.0, -8.4, 0.45], [7.8,  1.1,  0.95], 'tex_wall', 0.05);
box('mb_curb_S',     [-3.0,  8.4, 0.45], [7.8,  1.1,  0.95], 'tex_wall', 0.05);

// Sally-Port Blast-Door Gatehouse Bastions (6.4m wide x 4.1m tall open vehicle deployment bay!)
for (const s of [-1, 1]) {
  box(`mb_gate_pier_${s}`, [-1.3, s * 5.0, 2.55], [3.0, 3.6, 5.1], 'tex_wall', 0.08);
  box(`mb_gate_arm_${s}`,  [-0.2, s * 4.8, 2.20], [1.1, 3.2, 4.3], 'tex_tank', 0.06);
  box(`mb_haz_${s}`,       [ 0.36, s * 3.55, 2.05],[0.16, 0.45, 3.9], 'mat_hazard', 0.02);
  // Sandbagged forward pillbox bunker + Dual 50mm Point-Defense Autocannon Turret!
  box(`mb_pill_base_${s}`, [ 0.5, s * 6.4, 1.15], [2.8, 2.9, 2.3], 'tex_wall', 0.08);
  cyl(`mb_pill_ring_${s}`, [ 0.6, s * 6.4, 2.45], 1.05, 0.45, 10, 'tex_gunmetal');
  box(`mb_turret_${s}`,    [ 0.7, s * 6.4, 2.92], [1.65, 1.45, 0.86], 'tex_tank', 0.06);
  cyl(`mb_gunA_${s}`,      [ 2.05, s * 6.4 - 0.26, 2.95], 0.11, 2.1, 8, 'tex_barrel', [0, 90, 0], 0.01);
  cyl(`mb_gunB_${s}`,      [ 2.05, s * 6.4 + 0.26, 2.95], 0.11, 2.1, 8, 'tex_barrel', [0, 90, 0], 0.01);
  box(`mb_optic_${s}`,     [ 1.54, s * 6.4, 3.16], [0.18, 0.46, 0.22], 'mat_glow_optic', 0.01);
}

// Sally-Port Overhead Armored Lintel, League Brass Crest & Lit Hangar Interior
box('mb_lintel',      [-1.1, 0.0, 4.65], [2.8, 10.6, 1.15], 'tex_tank', 0.07);
box('mb_lintel_trim', [ 0.32, 0.0, 4.65],[0.22, 6.6, 0.52], 'tex_gold', 0.03);
cyl('mb_crest_med',   [ 0.44, 0.0, 4.72], 0.72, 0.22, 8, 'tex_gold', [0, 90, 0], 0.03);
box('mb_crest_wingL', [ 0.40,-1.25,4.72],[0.16, 1.55, 0.34], 'tex_gold', 0.02, [10, 0, 0]);
box('mb_crest_wingR', [ 0.40, 1.25,4.72],[0.16, 1.55, 0.34], 'tex_gold', 0.02, [-10, 0, 0]);

// Recessed Interior Deployment Bay (dark blast wall + warm ceiling floodlight strip)
box('mb_bay_back',    [-3.6, 0.0, 2.15], [0.6, 6.6, 4.3], 'tex_gunmetal', 0.02);
box('mb_bay_glow',    [-2.1, 0.0, 3.92], [1.4, 5.4, 0.18], 'mat_glow_gold', 0.01);
box('mb_bay_stripL',  [-2.4,-2.95,1.80], [1.8, 0.14, 2.8], 'mat_glow_optic', 0.01);
box('mb_bay_stripR',  [-2.4, 2.95,1.80], [1.8, 0.14, 2.8], 'mat_glow_optic', 0.01);

// Iconic Curved Olive-Drab Quonset Troop Barracks Hangar + Structural Steel Ribs
cyl('mb_quonset_main', [-6.4, 0.0, 3.6], 4.6, 13.4, 14, 'tex_tank', [90, 0, 0], 0.04, true);
for (const ry of [-5.2, -2.6, 0.0, 2.6, 5.2]) {
  cyl(`mb_qrib_${ry}`, [-6.4, ry, 3.6], 4.78, 0.42, 14, 'tex_gunmetal', [90, 0, 0], 0.02, true);
}
box('mb_rear_bunker', [-6.6, 0.0, 2.2], [7.8, 15.6, 4.4], 'tex_wall', 0.08);

// 2nd-Story Armored Tactical Command Bridge Penthouse + Emerald Holo Slit Windows
box('mb_cmd_deck',    [-4.8, 0.0, 6.85], [5.2, 9.6, 2.7], 'tex_tank', 0.08);
box('mb_cmd_roof',    [-4.9, 0.0, 8.38], [5.8, 10.4, 0.55], 'tex_gunmetal', 0.05);
for (const wy of [-3.0, -1.0, 1.0, 3.0]) {
  box(`mb_cmd_win_${wy}`, [-2.16, wy, 7.05], [0.18, 1.42, 0.62], 'mat_glow_optic', 0.01);
}
// Rooftop Battle Parapet Merlons
for (const my of [-4.2, -2.1, 0.0, 2.1, 4.2]) {
  box(`mb_parapet_${my}`, [-2.25, my, 8.92], [0.65, 1.25, 0.72], 'tex_wall', 0.04);
}

// Control Watchtower + Angled Parabolic Radar Dish + Comms Mast
box('mb_tower_col',   [-5.8, -6.2, 8.2],  [2.5, 2.5, 6.4], 'tex_gunmetal', 0.05);
box('mb_tower_cab',   [-5.8, -6.2, 11.4], [3.2, 3.2, 1.8], 'tex_tank', 0.06);
box('mb_tower_glass', [-4.16,-6.2, 11.45],[0.16, 2.4, 0.75], 'mat_glow_optic', 0.01);
cone('mb_radar_dish', [-5.4, -6.2, 13.15], 1.45, 0.18, 0.75, 12, 'tex_barrel', [0, 58, 15], true);
cyl('mb_antenna',     [-6.2,  6.0, 10.4], 0.09, 5.2, 6, 'tex_barrel');
box('mb_beacon',      [-6.2,  6.0, 13.1], [0.28, 0.28, 0.28], 'mat_glow_optic', 0.02);

const barracksObjects = Array.from(D.objects).filter((o) => o.type === 'MESH').map((o) => o.name);
const barracksRes = await ba.export.glb({
  path: `${outDir}/military_barracks.glb`,
  objects: barracksObjects,
});

// ============================================================================
// 2. EAST GOTHIC OBSIDIAN DEMON CASTLE CITADEL (`demon_castle.glb`)
//    Placed at world (+17.8, 0, 0), facing -X down the highway bridge.
// ============================================================================
clearAll();

// Abyssal Basalt Crag & Gothic Flagstone Threshold
box('dc_pier',        [ 6.8, 0.0, -7.2],  [14.4, 18.2, 14.0], 'tex_ember', 0.14, null, 0.16);
box('dc_courtyard',   [ 6.4, 0.0, -0.35], [14.4, 18.6, 0.72], 'tex_flagstone', 0.06, null, 0.22);

// Twin Flanking Buttressed Gothic Gatehouse Piers & Pointed Cathedral Arch (6.4m wide x 5.2m tall!)
for (const s of [-1, 1]) {
  box(`dc_gate_pier_${s}`, [ 1.3, s * 4.9, 3.3], [3.2, 3.4, 6.6], 'tex_wall', 0.08);
  box(`dc_gate_rib_${s}`,  [-0.1, s * 4.5, 3.0], [0.9, 1.4, 6.0], 'tex_ember', 0.06);
  // Slanted Gothic Arch Haunches meeting at central keystone!
  box(`dc_arch_arm_${s}`,  [ 0.7, s * 2.1, 5.75],[2.6, 4.6, 1.25], 'tex_wall', 0.06, [s * -24, 0, 0]);

  // Flanking Octagonal Gothic Spire Battlement Towers (z = +-7.0m, 12.2m tall!)
  cyl(`dc_tower_${s}`,     [ 2.2, s * 7.0, 4.5], 2.35, 9.0, 8, 'tex_wall', null, 0.05);
  cyl(`dc_tower_band_${s}`,[ 2.2, s * 7.0, 8.8], 2.62, 0.85, 8, 'tex_ember', null, 0.04);
  cone(`dc_spire_${s}`,    [ 2.2, s * 7.0, 11.4], 2.75, 0.06, 4.5, 8, 'tex_gunmetal', null, false);
  // Tower Merlons (8 crenellations around parapet)
  for (let k = 0; k < 8; k++) {
    const ang = (k * Math.PI) / 4;
    const mx = 2.2 + Math.cos(ang) * 2.32;
    const my = s * 7.0 + Math.sin(ang) * 2.32;
    box(`dc_tmerl_${s}_${k}`, [mx, my, 9.55], [0.58, 0.58, 0.78], 'tex_wall', 0.03, [0, 0, (ang * 180) / Math.PI]);
  }
  // Glowing Crimson Gothic Slit Windows + Forward Magma Brazier
  box(`dc_tslit_${s}`,     [-0.12, s * 7.0, 5.6], [0.22, 0.42, 1.95], 'mat_glow_ember', 0.01);
  cyl(`dc_brazier_${s}`,   [-0.35, s * 5.2, 1.45], 0.72, 1.45, 8, 'tex_ember');
  cyl(`dc_braz_fire_${s}`, [-0.35, s * 5.2, 2.22], 0.58, 0.25, 8, 'mat_glow_ember');
}

// Gothic Arch Keystone, Iron Portcullis Fangs & Blazing Hell-Rift Portal Throat!
box('dc_keystone',    [ 0.55, 0.0, 6.65], [2.8, 1.6, 1.7], 'tex_gold', 0.05);
for (const py of [-2.4, -1.6, -0.8, 0.0, 0.8, 1.6, 2.4]) {
  cone(`dc_fang_${py}`, [0.15, py, 4.55], 0.22, 0.02, 1.65, 4, 'tex_gunmetal', [180, 0, 0]);
}
box('dc_port_bar',    [ 0.15, 0.0, 5.25], [0.32, 6.0, 0.36], 'tex_gunmetal', 0.02);

// Recessed Blazing Crimson Hell-Rift Portal Core inside the Castle Gatehouse
box('dc_rift_back',   [ 3.4,  0.0, 2.9], [0.7, 6.6, 5.8], 'tex_ember', 0.03);
box('dc_rift_portal', [ 2.65, 0.0, 2.6], [0.35, 5.1, 4.7], 'mat_glow_ember', 0.02);
box('dc_rift_frameL', [ 2.45,-2.7, 2.6], [0.65, 0.55, 4.9], 'tex_gold', 0.03);
box('dc_rift_frameR', [ 2.45, 2.7, 2.6], [0.65, 0.55, 4.9], 'tex_gold', 0.03);

// Towering Central Crenellated Demon Keep Citadel (13.4m tall!)
box('dc_keep_lower',  [ 6.6, 0.0, 4.2],  [7.4, 13.4, 8.4], 'tex_wall', 0.09);
box('dc_keep_upper',  [ 6.8, 0.0, 9.8],  [5.6, 8.6,  5.2], 'tex_ember', 0.08);
box('dc_keep_trim',   [ 3.95,0.0, 8.35], [0.4, 9.0,  0.55], 'tex_gold', 0.03);

// Curtain Wall & Upper Keep Stone Crenellations (Merlons)
for (const my of [-5.4, -3.6, -1.8, 0.0, 1.8, 3.6, 5.4]) {
  box(`dc_cmerl_${my}`, [3.15, my, 8.85], [0.85, 1.05, 1.05], 'tex_wall', 0.04);
}
for (const my of [-3.4, -1.7, 0.0, 1.7, 3.4]) {
  box(`dc_kmerl_${my}`, [4.15, my, 12.85],[0.78, 0.95, 1.05], 'tex_ember', 0.04);
}

// Keep Glowing Magma Rose/Lancet Windows & Swept Obsidian Demon Horns!
for (const wy of [-2.2, 0.0, 2.2]) {
  box(`dc_kwin_${wy}`, [3.96, wy, 10.2], [0.22, 0.58, 2.15], 'mat_glow_ember', 0.01);
}
for (const s of [-1, 1]) {
  cone(`dc_horn_base_${s}`, [4.8, s * 3.8, 12.8], 0.85, 0.42, 2.4, 7, 'tex_ember', [s * -28, -22, 0]);
  cone(`dc_horn_tip_${s}`,  [4.1, s * 4.8, 14.5], 0.44, 0.04, 2.5, 7, 'tex_gold',  [s * -44, -34, 0]);
}

const castleObjects = Array.from(D.objects).filter((o) => o.type === 'MESH').map((o) => o.name);
const castleRes = await ba.export.glb({
  path: `${outDir}/demon_castle.glb`,
  objects: castleObjects,
});

return { barracks: barracksRes, castle: castleRes };
