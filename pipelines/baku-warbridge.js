// Baku 0.7.5 (Headless Blender 5.3) — Artery Monumental 4-Lane War Bridge & Recessed-Portal Fortresses
// Builds 3 cohesive PS2 architectural GLBs with clean unstretched box/road UVs and deep interior spawn bays:
//   1. military_bridge.glb   — 72m x 20.4m 4-Lane Fortified Interstate Overpass (playable -33.5..+33.5m x -7.4..+7.4m!)
//   2. military_barracks.glb — West Task Force Light Compound (placed at x=-34.2m) with 9.4m wide x 8.0m deep recessed deployment tunnel
//   3. demon_castle.glb      — East Gothic Obsidian Demon Citadel (placed at x=+34.2m) with 9.6m wide x 8.0m deep blazing Hell-Gate cavern

const texDir = params.texDir;
const outDir = params.outDir;

const MAT_DEFS = {
  tex_road:       { col: [1.00, 1.00, 1.00, 1], rough: 0.90, metal: 0.04, img: `${texDir}/military_road.jpg` },
  tex_wall:       { col: [0.68, 0.70, 0.73, 1], rough: 0.84, metal: 0.06, img: `${texDir}/wall_stone.jpg` },
  tex_flagstone:  { col: [0.54, 0.52, 0.56, 1], rough: 0.82, metal: 0.08, img: `${texDir}/bridge_floor.jpg` },
  tex_tank:       { col: [0.76, 0.88, 0.64, 1], rough: 0.52, metal: 0.34, img: `${texDir}/tank_armor.jpg` },
  tex_gunmetal:   { col: [0.22, 0.25, 0.30, 1], rough: 0.36, metal: 0.84, img: `${texDir}/tank_armor.jpg` },
  tex_barrel:     { col: [0.46, 0.50, 0.56, 1], rough: 0.26, metal: 0.90, img: `${texDir}/tank_armor.jpg` },
  tex_gold:       { col: [0.96, 0.78, 0.34, 1], rough: 0.34, metal: 0.78, img: `${texDir}/gold_trim.jpg` },
  tex_ember:      { col: [0.48, 0.34, 0.32, 1], rough: 0.42, metal: 0.62, img: `${texDir}/armor_ember.jpg` },
  mat_hazard:     { col: [0.94, 0.72, 0.12, 1], rough: 0.48, metal: 0.20 },
  mat_sandbag:    { col: [0.54, 0.47, 0.34, 1], rough: 0.88, metal: 0.02 },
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
  if (def.img) {
    const texNode = tree.nodes.new('ShaderNodeTexImage');
    texNode.image = D.images.load(def.img, { check_existing: true });
    tree.links.new(texNode.outputs.get('Color'), bsdf.inputs.get('Base Color'));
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
  for (const poly of mesh.polygons) {
    const n = poly.normal;
    const ax = Math.abs(n[0]), ay = Math.abs(n[1]), az = Math.abs(n[2]);
    for (const li of poly.loop_indices) {
      const co = verts[mesh.loops[li].vertex_index].co;
      if (roadMode && az >= ax && az >= ay) {
        // Tile 2 lanes across the 20.4m deck so lane stripes & asphalt cracks stay razor-sharp!
        uv[li].uv = [co[1] / 10.2 + 0.5, co[0] / 12.0];
      } else if (az >= ax && az >= ay) {
        uv[li].uv = [co[0] * uvScale, co[1] * uvScale];
      } else if (ax >= ay) {
        uv[li].uv = [co[1] * uvScale, co[2] * uvScale];
      } else {
        uv[li].uv = [co[0] * uvScale, co[2] * uvScale];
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

function cyl(name, loc, r, depth, verts, mat, rotDeg = null, bevel = 0.03, smooth = false) {
  bpy.ops.mesh.primitive_cylinder_add({ vertices: verts, radius: r, depth, location: loc });
  const o = C.active_object;
  o.name = name;
  if (rotDeg) o.rotation_euler = rotDeg.map((d) => (d * Math.PI) / 180);
  return finalizePart(o, mat, 0.26, bevel, smooth, false);
}

function cone(name, loc, r1, r2, depth, verts, mat, rotDeg = null, smooth = false) {
  bpy.ops.mesh.primitive_cone_add({ vertices: verts, radius1: r1, radius2: r2, depth, location: loc });
  const o = C.active_object;
  o.name = name;
  if (rotDeg) o.rotation_euler = rotDeg.map((d) => (d * Math.PI) / 180);
  return finalizePart(o, mat, 0.26, 0.0, smooth, false);
}

// ============================================================================
// 1. MONUMENTAL 4-LANE INTERSTATE WAR BRIDGE (`military_bridge.glb`, 72m x 20.4m)
// ============================================================================
clearAll();

box('bridge__deck',   [0, 0, -0.60], [72.0, 20.4, 1.20], 'tex_road', 0.05, null, 0.12, true);
box('bridge__girder', [0, 0, -2.35], [71.2, 18.4, 2.40], 'tex_wall', 0.08, null, 0.20);

// 5 Massive Viaduct Support Columns & Steel Cross-Beams below deck
for (const px of [-26, -13, 0, 13, 26]) {
  box(`pier_${px}`, [px, 0, -10.5], [3.8, 16.2, 14.5], 'tex_wall', 0.10, null, 0.18);
  box(`cap_${px}`,  [px, 0, -3.4],  [4.6, 19.6, 1.1],  'tex_gunmetal', 0.06, null, 0.22);
}

// Fortified North (+Y -> -Z background) & Low South (-Y -> +Z foreground) Highway Parapets
// Keeping playable roadway (-8.4 .. +8.4m) 100% open for 3-abreast Tank formations + flanking Infantry!
for (let x = -30; x <= 30; x += 6) {
  box(`jersN_${x}`, [x,  9.55, 0.625], [5.55, 1.10, 1.25], 'tex_wall', 0.06, null, 0.30);
  box(`hazN_${x}`,  [x,  8.93, 0.18],  [5.45, 0.12, 0.22], 'mat_hazard', 0.01, null, 0.50);
  // Low foreground curb wall (0.58m tall) so camera never gets occluded at low hero angles!
  box(`jersS_${x}`, [x, -9.55, 0.325], [5.55, 0.95, 0.65], 'tex_wall', 0.05, null, 0.30);
  box(`hazS_${x}`,  [x, -9.00, 0.14],  [5.45, 0.10, 0.16], 'mat_hazard', 0.01, null, 0.50);
}

// Background (-Z / +Y in Blender) Architectural Steel Suspension Stanchions & Floodlight Pylons (outside playable lanes!)
for (const px of [-24, -12, 12, 24]) {
  box(`pylon_base_${px}`, [px, 9.86, 2.75], [1.25, 1.24, 3.30], 'tex_gunmetal', 0.04);
  box(`pylon_arm_${px}`,  [px, 9.10, 4.46], [0.85, 2.40, 0.44], 'tex_gunmetal', 0.03);
  box(`pylon_lamp_${px}`, [px, 8.15, 4.18], [0.58, 0.65, 0.18], px < 0 ? 'mat_glow_gold' : 'mat_glow_ember', 0.01);
}

// Edge-tucked Sandbag Alcoves & Obsidian Spires strictly along outer shoulders (|y| >= 8.1m) so main 4 lanes never snag!
for (const sx of [-21, -9]) {
  box(`sb_N_${sx}`, [sx,  8.35, 0.44], [2.4, 0.95, 0.88], 'mat_sandbag', 0.05);
}
for (const ex of [10, 22]) {
  cone(`ob_spike_N_${ex}`, [ex, 8.55, 1.45], 0.72, 0.08, 2.9, 6, 'tex_ember', [-8, -12, 0]);
}

const bridgeObjects = Array.from(D.objects).filter((o) => o.type === 'MESH').map((o) => o.name);
const bridgeRes = await ba.export.glb({
  path: `${outDir}/military_bridge.glb`,
  objects: bridgeObjects,
});

// ============================================================================
// 2. WEST MILITARY BARRACKS (`military_barracks.glb`, anchored at world x = -34.2m)
//    Features a 9.4m-wide x 8.0m-deep recessed dark deployment tunnel so troops/tanks
//    physically march & roll out from inside the base instead of popping into thin air!
// ============================================================================
clearAll();

box('mb_pier',       [-9.25, 0.0, -8.10], [15.5, 23.6, 14.6], 'tex_wall', 0.12, null, 0.16);
box('mb_apron',      [-9.46, 0.0, -0.37], [15.28, 24.4, 0.74], 'tex_gunmetal', 0.05, null, 0.18);
box('mb_curb_N',     [-5.2, -11.4, 0.50], [9.2,  1.3,  1.04], 'tex_wall', 0.05);
box('mb_curb_S',     [-5.2,  11.4, 0.40], [9.2,  1.3,  0.84], 'tex_wall', 0.05);

// Wide 9.4m Armored Sally-Port Bastions & Dual 50mm CIWS Point-Defense Turrets
// Stepped bunker planes & staggered sub-floor anchors ensure ZERO coplanar z-fighting faces!
for (const s of [-1, 1]) {
  box(`mb_gate_pier_${s}`, [-1.85, s * 7.12, 2.90], [3.90, 4.20, 6.04], 'tex_wall', 0.08);
  box(`mb_gate_arm_${s}`,  [-0.15, s * 6.76, 2.48], [1.24, 3.80, 5.34], 'tex_tank', 0.06);
  box(`mb_haz_${s}`,       [ 0.58, s * 5.05, 2.36], [0.18, 0.52, 4.56], 'mat_hazard', 0.02);
  // Deep interior tunnel side walls (-8.0 .. -0.70, inner wall |y| = 4.70m)
  box(`mb_tun_wall_${s}`,  [-4.35, s * 5.05, 2.40], [7.30, 0.70, 4.90], 'tex_gunmetal', 0.03);
  box(`mb_tun_guide_${s}`, [-4.20, s * 4.58, 0.24], [7.00, 0.18, 0.34], 'mat_glow_optic', 0.01);

  // Pillbox Bunker + Dual 50mm Autocannon Turret (cleanly behind bridge parapet at x=-32.78m)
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

// Curved Quonset Hangar Roof, Rear Command Bunker (behind tunnel backwall!) & Radar Control Watchtower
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
//    Features a 9.6m-wide x 8.0m-deep Hell-Gate cavern throat so monsters stalk out
//    from inside the blazing abyssal portal instead of appearing out of thin air!
// ============================================================================
clearAll();

box('dc_pier',        [ 9.50, 0.0, -8.10], [15.2, 24.0, 14.6], 'tex_ember', 0.14, null, 0.16);
box('dc_courtyard',   [ 9.55, 0.0, -0.37], [15.46, 24.8, 0.74], 'tex_flagstone', 0.05, null, 0.20);

for (const s of [-1, 1]) {
  box(`dc_gate_pier_${s}`, [ 1.85, s * 7.05, 3.84], [3.90, 4.10, 7.92], 'tex_wall', 0.08);
  box(`dc_gate_rib_${s}`,  [-0.24, s * 6.18, 3.41], [1.16, 1.80, 7.18], 'tex_ember', 0.06);
  box(`dc_arch_arm_${s}`,  [ s < 0 ? 0.94 : 1.06, s * 2.85, 6.85], [3.04, 5.90, 1.45], 'tex_wall', 0.06, [s * -23, 0, 0]);
  // Deep Hell-Gate Cavern Side Walls (+0.55 .. +7.95m, inner wall |y| = 4.68m)
  box(`dc_cav_wall_${s}`,  [ 4.25, s * 5.05, 2.96], [7.40, 0.74, 6.02], 'tex_ember', 0.04);

  // Twin Towering Octagonal Gothic Spire Battlement Towers (z = +-9.4m, 15.2m tall!)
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
}

// Raised Iron Portcullis Fangs (clearance 4.6m so giant 4.2m Winged Arch-Demons march cleanly underneath!)
box('dc_keystone',    [ 0.75, 0.0, 7.95], [3.84, 2.20, 2.04], 'tex_gold', 0.05);
for (const py of [-3.6, -2.4, -1.2, 0.0, 1.2, 2.4, 3.6]) {
  cone(`dc_fang_${py}`, [0.18, py, 5.55], 0.26, 0.03, 1.85, 4, 'tex_gunmetal', [180, 0, 0]);
}
box('dc_port_bar',    [ 0.18, 0.0, 6.38], [0.38, 8.8, 0.42], 'tex_gunmetal', 0.02);

// Deep Blazing Hell-Rift Portal Throat at x_local = +7.35m (world x = +41.55m, completely open cavern!)
box('dc_cav_ceil',    [ 4.25, 0.0, 6.20], [7.50, 10.6, 0.84], 'tex_ember', 0.04);
box('dc_rift_back',   [ 8.20, 0.0, 3.08], [0.80, 10.2, 6.76], 'tex_ember', 0.03);
box('dc_rift_portal', [ 7.35, 0.0, 2.92], [0.40, 8.2,  5.64], 'mat_glow_ember', 0.02);
box('dc_rift_frameL', [ 7.10,-4.30, 2.86],[0.75, 0.65, 6.12], 'tex_gold', 0.03);
box('dc_rift_frameR', [ 7.10, 4.30, 2.86],[0.75, 0.65, 6.12], 'tex_gold', 0.03);

// Colossal Central Crenellated Demon Keep Citadel (16.4m tall, stepped cleanly behind Hell-Rift cavern + overhanging battlement brow!)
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

return { bridge: bridgeRes, barracks: barracksRes, castle: castleRes };
