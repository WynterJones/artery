// Baku 0.7.5 (Headless Blender 5.3) — 1997 "Lucky Brigadier" Vegas × Pentagon Tactical Slot Machine (`slot_machine.glb`)
// Precision multi-material beveled PS2/Arcade hard-surface 3D prop (~4,800 tris, 0 coplanar z-fighting faces!)
//
// Coordinate & Socket Contract (`loadRiggedGlb('slot_machine.glb')`, `rotateZtoX: false`):
//   Blender Z-up -> glTF Y-up:
//     glTF +X (Left/Right) = Blender +X
//     glTF +Y (Height)     = Blender +Z (`0.00m` ground skid base .. `2.94m` beacon cap, `3.84m` whip tip)
//     glTF +Z (Front)      = Blender -Y (Front of cabinet, glass, buttons & coin tray face `-Y` in Blender!)
//
//   Animated Sub-Rig Bone Prefixes (`<bone>__<part>`):
//     - `body__*` : Static multi-material cabinet, chrome rails, backlit `tex_slot_marquee` glass, buttons,
//                   coin tray + stacked brass tokens, one-armed bandit lever, and bolted AN/PRC-97 field radio.
//     - `marq__*` : Mode-reactive glowing chase bulbs, rotary beacon dome, SPIN plunger dome & payline arrows
//                   (instanced in renderer as warm gold `slotMarqueeGold3d` vs crimson alert `slotMarqueeSkull3d`).
//     - `ant__*`  : Segmented AN/PRC-97 whip antenna authored at world socket `[-0.80, +0.06, 1.54]` in Blender
//                   (`[-0.80, 1.54, -0.06]` in glTF) so `slot_machine.glb` is complete standalone AND pivots cleanly!
//
//   3 Rotating Casino Reel Drums (`slotDrum3d`, `radius = 0.255m, width = 0.265m`):
//     Mounted by renderer at glTF `X = [-0.33, 0.00, +0.33], Y = 1.46, Z = +0.19`
//     (Blender `X = [-0.33, 0.00, +0.33], Y = -0.19, Z = 1.46`, spanning `Y in [-0.445, +0.065], Z in [1.205, 1.715]`).
//     Framed cleanly by the recessed dark reel bay (`Y >= +0.09`), outer triple-window bezel, and 2 slim curved
//     chrome inter-reel mullions at `X = +-0.165`!

const texDir = params.texDir;
const outDir = params.outDir;
const qaDir  = params.qaDir || '';

const MAT_DEFS = {
  tex_slot_marquee: { col: [1.00, 0.98, 0.94, 1], rough: 0.26, metal: 0.06, emit: 0.85 },
  tex_gold:         { col: [0.94, 0.75, 0.28, 1], rough: 0.34, metal: 0.82 },
  tex_barrel:       { col: [0.68, 0.73, 0.79, 1], rough: 0.22, metal: 0.92 },
  tex_gunmetal:     { col: [0.20, 0.23, 0.28, 1], rough: 0.46, metal: 0.78 },
  tex_tank:         { col: [0.50, 0.57, 0.40, 1], rough: 0.58, metal: 0.26 },
  tex_polymer:      { col: [0.28, 0.16, 0.14, 1], rough: 0.54, metal: 0.14 },
  mat_hazard:       { col: [0.94, 0.70, 0.12, 1], rough: 0.46, metal: 0.18 },
  mat_glow_optic:   { col: [0.20, 1.00, 0.54, 1], rough: 0.16, metal: 0.00, emit: 2.6 },
  mat_glow_laser:   { col: [1.00, 0.18, 0.14, 1], rough: 0.16, metal: 0.00, emit: 2.8 },
  glow_slot_gold:   { col: [1.00, 0.84, 0.24, 1], rough: 0.16, metal: 0.00, emit: 2.8 },
  glow_ant_tip:     { col: [1.00, 0.22, 0.16, 1], rough: 0.15, metal: 0.00, emit: 3.0 },
};

function makeMat(name) {
  let m = D.materials.get(name);
  if (m) return m;
  const def = MAT_DEFS[name];
  m = D.materials.new(name);
  m.use_nodes = true;
  const bsdf = m.node_tree.nodes.get('Principled BSDF');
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

function projectBoxUV(obj, uvScale = 0.68) {
  const mesh = obj.data;
  while (mesh.uv_layers.length) mesh.uv_layers.remove(mesh.uv_layers[0]);
  mesh.uv_layers.new({ name: 'UVMap' });
  const uv = mesh.uv_layers.get('UVMap').data;
  const verts = mesh.vertices;
  for (const poly of mesh.polygons) {
    const n = poly.normal;
    const ax = Math.abs(n[0]), ay = Math.abs(n[1]), az = Math.abs(n[2]);
    for (const li of poly.loop_indices) {
      const co = verts[mesh.loops[li].vertex_index].co;
      if (az >= ax && az >= ay) uv[li].uv = [co[0] * uvScale + 0.5, co[1] * uvScale + 0.5];
      else if (ax >= ay) uv[li].uv = [co[1] * uvScale + 0.5, co[2] * uvScale + 0.5];
      else uv[li].uv = [co[0] * uvScale + 0.5, co[2] * uvScale + 0.5];
    }
  }
}

// Planar front (-Y) UV projection onto a [u0..u1, v0..v1] rectangle of `slot_marquee_uv.jpg` (uses world co + obj.location!)
function projectFrontPlanarUV(obj, xMin, xMax, zMin, zMax, u0, u1, v0, v1) {
  const mesh = obj.data;
  while (mesh.uv_layers.length) mesh.uv_layers.remove(mesh.uv_layers[0]);
  mesh.uv_layers.new({ name: 'UVMap' });
  const uv = mesh.uv_layers.get('UVMap').data;
  const verts = mesh.vertices;
  const ox = obj.location[0], oz = obj.location[2];
  const dx = Math.max(1e-4, xMax - xMin);
  const dz = Math.max(1e-4, zMax - zMin);
  for (const poly of mesh.polygons) {
    for (const li of poly.loop_indices) {
      const co = verts[mesh.loops[li].vertex_index].co;
      const wx = co.x + ox;
      const wz = co.z + oz;
      const tx = Math.max(0, Math.min(1, (wx - xMin) / dx));
      const tz = Math.max(0, Math.min(1, (wz - zMin) / dz));
      uv[li].uv = [u0 + tx * (u1 - u0), v0 + tz * (v1 - v0)];
    }
  }
}

function finalize(obj, matName, bevel = 0.016, smooth = false, uvScale = 0.68) {
  bpy.ops.object.select_all({ action: 'DESELECT' });
  obj.select_set(true);
  C.view_layer.objects.active = obj;
  bpy.ops.object.transform_apply({ location: false, rotation: true, scale: true });
  if (bevel > 0) {
    const b = obj.modifiers.new('Bev', 'BEVEL');
    b.width = bevel;
    b.segments = 1;
    b.limit_method = 'ANGLE';
    bpy.ops.object.modifier_apply({ modifier: 'Bev' });
  }
  const tri = obj.modifiers.new('Tri', 'TRIANGULATE');
  bpy.ops.object.modifier_apply({ modifier: 'Tri' });
  for (const p of obj.data.polygons) p.use_smooth = smooth;
  projectBoxUV(obj, uvScale);
  obj.data.materials.clear();
  obj.data.materials.append(makeMat(matName));
  return obj;
}

function addBox(name, loc, dim, matName, bevel = 0.016, rotDeg = null, smooth = false, uvScale = 0.68) {
  bpy.ops.mesh.primitive_cube_add({ size: 1, location: loc });
  const o = C.active_object;
  o.name = name;
  o.scale = dim;
  if (rotDeg) o.rotation_euler = rotDeg.map((d) => (d * Math.PI) / 180);
  return finalize(o, matName, bevel, smooth, uvScale);
}

function addCyl(name, loc, r1, r2, depth, verts, matName, rotDeg = null, bevel = 0.008, smooth = true, uvScale = 0.85) {
  bpy.ops.mesh.primitive_cone_add({ vertices: verts, radius1: r1, radius2: r2, depth, location: loc });
  const o = C.active_object;
  o.name = name;
  if (rotDeg) o.rotation_euler = rotDeg.map((d) => (d * Math.PI) / 180);
  return finalize(o, matName, bevel, smooth, uvScale);
}

function addSphere(name, loc, r, segs, rings, matName, smooth = true) {
  bpy.ops.mesh.primitive_uv_sphere_add({ segments: segs, ring_count: rings, radius: r, location: loc });
  const o = C.active_object;
  o.name = name;
  return finalize(o, matName, 0.0, smooth, 1.1);
}

// Extruded X-Z front-profile prism spanning Y in [yFront, yBack] (for arched Vegas round-top marquee crowns!)
function addFrontArchPrism(name, ptsXZ, yFront, yBack, matName, bevel = 0.018, smooth = false, uvScale = 0.65) {
  const mesh = D.meshes.new(name + '_m');
  const obj = D.objects.new(name, mesh);
  C.collection.objects.link(obj);

  // Ensure CCW winding in X-Z plane so outward normals point cleanly!
  let signedArea = 0;
  for (let i = 0; i < ptsXZ.length; i++) {
    const a = ptsXZ[i], b = ptsXZ[(i + 1) % ptsXZ.length];
    signedArea += a[0] * b[1] - b[0] * a[1];
  }
  const poly = signedArea >= 0 ? ptsXZ : [...ptsXZ].reverse();
  const n = poly.length;

  const verts = [];
  for (const [x, z] of poly) verts.push([x, yFront, z]);
  for (const [x, z] of poly) verts.push([x, yBack, z]);

  const faces = [];
  // Front face (-Y normal when viewed from -Y: X right, Z up -> clockwise in X-Z gives -Y, wait: e1=(+X), e2=(+Z) -> (+X)x(+Z) = -Y! So CCW in X-Z has normal -Y!)
  const fFront = [], fBack = [];
  for (let i = 0; i < n; i++) {
    fFront.push(i);
    fBack.push(2 * n - 1 - i);
  }
  faces.push(fFront, fBack);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    faces.push([n + i, n + j, j, i]);
  }
  mesh.from_pydata(verts, [], faces);
  mesh.update();
  return finalize(obj, matName, bevel, smooth, uvScale);
}

function buildArchPoints(halfW, zBase, zShoulder, archRise, steps = 12) {
  const pts = [
    [-halfW, zBase],
    [ halfW, zBase],
    [ halfW, zShoulder],
  ];
  for (let i = 1; i < steps; i++) {
    const t = i / steps; // 0 (right +halfW) -> 1 (left -halfW)
    const ang = t * Math.PI;
    const x = Math.cos(ang) * halfW;
    const z = zShoulder + Math.sin(ang) * archRise;
    pts.push([x, z]);
  }
  pts.push([-halfW, zShoulder]);
  return pts;
}

clearAll();

// ============================================================================
// ZONE 1: MILITARY AIR-DROP SKID PALLET & SHOCK-MOUNT PLINTH (`Z = 0.00..0.19m`)
// ============================================================================
for (const sx of [-0.68, 0.0, 0.68]) {
  addBox(`body__skid_runner_${sx}`, [sx, 0.0, 0.026], [0.14, 1.24, 0.052], 'tex_gunmetal', 0.008);
}
addBox('body__pallet_deck', [0.0, 0.0, 0.114], [1.84, 1.14, 0.124], 'tex_tank', 0.022, null, false, 0.58);
addBox('body__pallet_plinth', [0.0, 0.02, 0.198], [1.34, 0.92, 0.044], 'tex_gunmetal', 0.010);

// Front & Rear Hazard Stencil Bumpers (+24mm proud of pallet Y=+-0.57) + 4 Corner Tie-Down Shackles
addBox('body__pallet_haz_F', [0.0, -0.592, 0.114], [1.46, 0.036, 0.068], 'mat_hazard', 0.006);
addBox('body__pallet_haz_B', [0.0,  0.592, 0.114], [1.46, 0.036, 0.068], 'mat_hazard', 0.006);
for (const sx of [-0.82, 0.82]) {
  for (const sy of [-0.48, 0.48]) {
    addBox(`body__shackle_pad_${sx}_${sy}`, [sx, sy, 0.196], [0.14, 0.14, 0.040], 'tex_gold', 0.008);
    addCyl(`body__shackle_pin_${sx}_${sy}`, [sx, sy, 0.236], 0.042, 0.042, 0.11, 10, 'tex_barrel', [0, 90, 0], 0.005, true);
  }
}

// ============================================================================
// ZONE 2: UPRIGHT CASINO CABINET, RECESSED REEL BAY & STEPPED CHROME/BRASS PILLARS
// ============================================================================
// Lower Base Cabinet (`Z = 0.22..1.10`, `X in [-0.55, +0.55]`, `Y in [-0.36, +0.42]`)
addBox('body__cab_lower', [0.0, 0.03, 0.66], [1.10, 0.78, 0.88], 'tex_gunmetal', 0.020, null, false, 0.62);

// Upper Reel Bay Back Housing (`Z = 1.10..1.86`, `Y in [+0.10, +0.42]` — stays cleanly behind drums `Y >= -0.445..+0.065`!)
addBox('body__cab_reel_back', [0.0, 0.26, 1.48], [1.10, 0.32, 0.76], 'tex_gunmetal', 0.018, null, false, 0.62);
// Dark Reel Bay Side Cheeks (`|X| in [0.49, 0.56]`, `Y in [-0.40, +0.10]`, `Z in [1.12, 1.84]`)
for (const s of [-1, 1]) {
  addBox(`body__cab_cheek_${s}`, [s * 0.525, -0.15, 1.48], [0.07, 0.50, 0.72], 'tex_polymer', 0.010);
}
// Reel Bay Inner Floor & Ceiling Soffit (`Z = 1.10..1.17` & `Z = 1.75..1.85`, clear of drum radius `1.205..1.715`!)
addBox('body__reel_floor',  [0.0, -0.15, 1.135], [0.97, 0.50, 0.07], 'tex_polymer', 0.008);
addBox('body__reel_soffit', [0.0, -0.15, 1.800], [0.97, 0.50, 0.10], 'tex_polymer', 0.008);

// Rear Service Vault Door, Cooling Louvers & Brass Serial Plate (`+Y` back of cabinet for 360° Turntable detail!)
addBox('body__rear_door', [0.0, 0.442, 1.04], [0.84, 0.036, 1.32], 'tex_tank', 0.012);
for (const lz of [1.34, 1.44, 1.54, 1.64]) {
  addBox(`body__rear_louver_${lz}`, [0.0, 0.472, lz], [0.64, 0.020, 0.044], 'tex_gunmetal', 0.004);
}
addBox('body__rear_plate', [0.0, 0.472, 0.78], [0.42, 0.020, 0.22], 'tex_gold', 0.005);

// Stepped Outer Hammered-Brass Side Pillars (`|X| in [0.56, 0.64]`) + Mirror-Chrome Front Flute Rails + 12 Chase Bulbs
for (const s of [-1, 1]) {
  addBox(`body__pillar_brass_${s}`, [s * 0.60, 0.00, 1.05], [0.08, 0.84, 1.66], 'tex_gold', 0.016);
  addCyl(`body__rail_chrome_${s}`,  [s * 0.585, -0.445, 1.14], 0.042, 0.042, 1.48, 12, 'tex_barrel', null, 0.006, true);
  // Decorative Cast-Brass Capital & Base Collar Rings on Front Chrome Columns
  addCyl(`body__rail_cap_bot_${s}`, [s * 0.585, -0.445, 0.42], 0.056, 0.056, 0.07, 12, 'tex_gold', null, 0.006, true);
  addCyl(`body__rail_cap_mid_${s}`, [s * 0.585, -0.445, 1.12], 0.056, 0.056, 0.07, 12, 'tex_gold', null, 0.006, true);
  addCyl(`body__rail_cap_top_${s}`, [s * 0.585, -0.445, 1.84], 0.058, 0.058, 0.08, 12, 'tex_gold', null, 0.006, true);

  // 6 Glowing Marquee Chase Bulbs up each front chrome rail (`Y = -0.498`, cleanly proud!)
  for (const bz of [1.22, 1.34, 1.46, 1.58, 1.70, 1.82]) {
    addSphere(`marq__rail_bulb_${s}_${bz}`, [s * 0.585, -0.496, bz], 0.024, 8, 5, 'glow_slot_gold', true);
  }
}

// Sculpted Right-Side (+X = +0.658) Armored Access Panel, Cooling Louvers & Speaker Grille
addBox('body__sideR_panel_low', [0.655, 0.02, 0.62], [0.030, 0.62, 0.58], 'tex_gunmetal', 0.008);
addBox('body__sideR_panel_up',  [0.655, 0.14, 1.56], [0.030, 0.38, 0.44], 'tex_tank', 0.008);
for (const sz of [0.50, 0.58, 0.66, 0.74]) {
  addBox(`body__sideR_grille_${sz}`, [0.678, 0.02, sz], [0.016, 0.44, 0.032], 'tex_barrel', 0.003);
}

// ============================================================================
// ZONE 3: TRIPLE-WINDOW REEL BEZEL, CURVED INTER-REEL MULLIONS & PAYLINE ARROWS
// ============================================================================
// Upper & Lower Sculpted Chrome/Brass Reel Window Arch Bars (`Y in [-0.485, -0.405]`)
addBox('body__bezel_top_brass',  [0.0, -0.438, 1.775], [1.06, 0.076, 0.095], 'tex_gold', 0.012);
addBox('body__bezel_top_chrome', [0.0, -0.486, 1.755], [1.02, 0.024, 0.048], 'tex_barrel', 0.005);
addBox('body__bezel_bot_brass',  [0.0, -0.438, 1.155], [1.06, 0.076, 0.085], 'tex_gold', 0.012);
addBox('body__bezel_bot_chrome', [0.0, -0.486, 1.175], [1.02, 0.024, 0.046], 'tex_barrel', 0.005);

for (const s of [-1, 1]) {
  addBox(`body__bezel_jamb_${s}`, [s * 0.502, -0.445, 1.465], [0.056, 0.074, 0.525], 'tex_barrel', 0.008);
  // Glowing Payline Pointer Triangle / Chevron pointing at `Z = 1.46m` centerline!
  addCyl(`marq__pay_arrow_${s}`, [s * 0.492, -0.494, 1.460], 0.044, 0.006, 0.078, 4, 'glow_slot_gold', [0, s * 90, 0], 0.002, false);
}

// 2 Slim Curved Chrome Inter-Reel Dividers (`X = -0.165, +0.165`, hugging the front arc of the 3 drums!)
for (const mx of [-0.165, 0.165]) {
  // 3-segment curved mullion bow following drum curvature (`r=0.255` centered at `Y=-0.19, Z=1.46`)
  addBox(`body__mullion_mid_${mx}`, [mx, -0.464, 1.460], [0.032, 0.030, 0.22], 'tex_barrel', 0.005);
  addBox(`body__mullion_top_${mx}`, [mx, -0.432, 1.625], [0.032, 0.032, 0.16], 'tex_barrel', 0.005, [22, 0, 0]);
  addBox(`body__mullion_bot_${mx}`, [mx, -0.432, 1.295], [0.032, 0.032, 0.16], 'tex_barrel', 0.005, [-22, 0, 0]);
  // Center Payline Tick Jewel on each inter-reel divider
  addBox(`marq__mullion_pip_${mx}`, [mx, -0.486, 1.460], [0.044, 0.016, 0.022], 'glow_slot_gold', 0.002);
}

// ============================================================================
// ZONE 4: ARCHED VEGAS ROUND-TOP MARQUEE CROWN + BACKLIT GLASS + ROTARY BEACON
// ============================================================================
// Outer Arched Brass Marquee Crown (`Z = 1.88..2.60`, `Y in [-0.42, +0.34]`)
addFrontArchPrism(
  'body__crown_brass',
  buildArchPoints(0.64, 1.88, 2.22, 0.38, 14),
  -0.42, 0.34,
  'tex_gold', 0.020, false, 0.58,
);

// Stepped Chrome Inner Arch Frame (`+24mm` proud at `Y in [-0.452, -0.420]`)
addFrontArchPrism(
  'body__crown_chrome_trim',
  buildArchPoints(0.585, 1.90, 2.21, 0.34, 14),
  -0.452, -0.420,
  'tex_barrel', 0.008, false, 0.72,
);

// Backlit Painted "LUCKY BRIGADIER 777" Casino Glass (`Y in [-0.472, -0.452]`, UV-mapped to top half of `slot_marquee_uv.jpg`!)
const marqueeGlass = addFrontArchPrism(
  'body__marquee_glass',
  buildArchPoints(0.535, 1.925, 2.20, 0.30, 14),
  -0.472, -0.452,
  'tex_slot_marquee', 0.004, false, 1.0,
);
projectFrontPlanarUV(marqueeGlass, -0.535, 0.535, 1.925, 2.50, 0.04, 0.96, 0.515, 0.975);

// 9 Arch Crown Chase Bulbs arcing over the top marquee crest (`Y = -0.476`)
for (let i = 0; i < 9; i++) {
  const t = (i + 0.5) / 9;
  const ang = t * Math.PI;
  const bx = Math.cos(ang) * 0.562;
  const bz = 2.21 + Math.sin(ang) * 0.322;
  addSphere(`marq__arch_bulb_${i}`, [bx, -0.474, bz], 0.022, 8, 5, 'glow_slot_gold', true);
}

// Top Rotary Casino Jackpot Beacon & Chrome Guard Cage (`Z = 2.60..2.95`, centered at `Y = -0.04`)
addCyl('body__beacon_base', [0.0, -0.04, 2.63], 0.20, 0.17, 0.08, 16, 'tex_barrel', null, 0.008, true);
addCyl('marq__beacon_core', [0.0, -0.04, 2.77], 0.135, 0.118, 0.22, 16, 'glow_slot_gold', null, 0.012, true);
addCyl('body__beacon_cap',  [0.0, -0.04, 2.91], 0.148, 0.08,  0.06, 16, 'tex_gold', null, 0.008, true);
for (let k = 0; k < 4; k++) {
  const a = (k + 0.5) * (Math.PI * 0.5);
  addCyl(`body__beacon_bar_${k}`, [Math.cos(a) * 0.162, -0.04 + Math.sin(a) * 0.162, 2.77], 0.012, 0.012, 0.24, 8, 'tex_barrel', null, 0.002, true);
}

// ============================================================================
// ZONE 5: CANTILEVERED CONTROL BOLSTER, ARCADE BUTTONS, BELLY GLASS & COIN TRAY
// ============================================================================
// Sloped Ergonomic Control Deck (`Z = 0.90..1.10`, jutting forward to `Y = -0.61`)
addBox('body__bolster_base',   [0.0, -0.47, 0.98],  [1.14, 0.24, 0.14], 'tex_gunmetal', 0.014);
addCyl('body__bolster_wrist',  [0.0, -0.595, 0.99], 0.046, 0.046, 1.16, 12, 'tex_barrel', [0, 90, 0], 0.008, true);
addBox('body__bolster_plate',  [0.0, -0.485, 1.062],[1.04, 0.19, 0.028], 'tex_gold', 0.006);

// Oversized Illuminated `SPIN` Dome Plunger (`X = +0.34, Y = -0.49, Z = 1.09`)
addCyl('body__spin_bezel', [0.34, -0.49, 1.092], 0.092, 0.084, 0.036, 16, 'tex_barrel', null, 0.005, true);
addCyl('marq__spin_dome',  [0.34, -0.49, 1.124], 0.070, 0.056, 0.036, 16, 'glow_slot_gold', null, 0.008, true);

// 3 Tactile Arcade Hold / Bet Pushbuttons (`X = -0.36, -0.19, -0.02`) + Chrome Coin Acceptor (`X = +0.15`)
const btnCols = ['mat_glow_optic', 'mat_glow_optic', 'mat_glow_laser'];
[-0.36, -0.19, -0.02].forEach((bx, bi) => {
  addBox(`body__btn_bez_${bi}`, [bx, -0.49, 1.088], [0.115, 0.092, 0.026], 'tex_gunmetal', 0.004);
  addBox(`body__btn_cap_${bi}`, [bx, -0.49, 1.110], [0.086, 0.066, 0.022], btnCols[bi], 0.004);
});
addBox('body__coin_slot_housing', [0.15, -0.49, 1.094], [0.095, 0.095, 0.034], 'tex_barrel', 0.005);
addBox('body__coin_slot_slit',    [0.15, -0.49, 1.116], [0.016, 0.056, 0.014], 'tex_polymer', 0.001);

// Backlit Belly Paytable & "777 · JACKPOT · ORD-97" Glass (`Z = 0.45..0.89`, UV-mapped to bottom half of `slot_marquee_uv.jpg`!)
addBox('body__belly_frame', [0.0, -0.388, 0.67], [1.04, 0.048, 0.44], 'tex_gold', 0.010);
const bellyGlass = addBox('body__belly_glass', [0.0, -0.422, 0.67], [0.95, 0.020, 0.37], 'tex_slot_marquee', 0.003);
projectFrontPlanarUV(bellyGlass, -0.475, 0.475, 0.485, 0.855, 0.04, 0.96, 0.035, 0.485);

// Stainless Coin Payout Hopper Tray + Coin Chute Hood + 7 Gleaming Stacked Brass Coin Piles (`Z = 0.22..0.43`)
addBox('body__tray_basin',     [0.0, -0.46, 0.275],  [1.02, 0.22, 0.10], 'tex_gunmetal', 0.012);
addBox('body__tray_front_lip', [0.0, -0.582, 0.305], [1.06, 0.038, 0.13], 'tex_barrel', 0.008);
for (const s of [-1, 1]) {
  addBox(`body__tray_side_lip_${s}`, [s * 0.518, -0.475, 0.305], [0.036, 0.22, 0.13], 'tex_barrel', 0.008);
}
addBox('body__coin_chute', [0.0, -0.415, 0.395], [0.28, 0.09, 0.08], 'tex_barrel', 0.008);

// Gleaming Brass Coin/Token Stacks inside Payout Tray (`Z = 0.325..0.385`)
const coinStacks = [
  [-0.32, -0.49, 0.052], [-0.18, -0.51, 0.072], [-0.05, -0.48, 0.086],
  [ 0.08, -0.50, 0.068], [ 0.21, -0.48, 0.058], [ 0.33, -0.51, 0.044],
  [ 0.01, -0.53, 0.048],
];
coinStacks.forEach(([cx, cy, h], ci) => {
  addCyl(`body__coins_${ci}`, [cx, cy, 0.325 + h * 0.5], 0.048, 0.048, h, 12, 'tex_gold', null, 0.004, true);
});

// ============================================================================
// ZONE 6: RIGHT-SIDE CHROMED "ONE-ARMED BANDIT" MECHANICAL PULL LEVER (`X = +0.64..+0.84`)
// ============================================================================
addCyl('body__lever_gearbox', [0.685, -0.08, 1.18], 0.135, 0.120, 0.10, 16, 'tex_gold', [0, 90, 0], 0.010, true);
addCyl('body__lever_hub',     [0.758, -0.08, 1.18], 0.078, 0.072, 0.055, 14, 'tex_barrel', [0, 90, 0], 0.006, true);
addCyl('body__lever_arm_low', [0.778, -0.17, 1.34], 0.030, 0.028, 0.38, 12, 'tex_barrel', [28, 4, 0], 0.004, true);
addCyl('body__lever_elbow',   [0.790, -0.26, 1.51], 0.040, 0.040, 0.06, 12, 'tex_gold', [0, 90, 0], 0.005, true);
addCyl('body__lever_arm_up',  [0.795, -0.32, 1.69], 0.027, 0.024, 0.36, 12, 'tex_barrel', [14, 2, 0], 0.004, true);
addCyl('body__lever_collar',  [0.800, -0.36, 1.84], 0.042, 0.032, 0.05, 12, 'tex_gold', [14, 2, 0], 0.004, true);
addSphere('body__lever_ball', [0.804, -0.38, 1.92], 0.092, 16, 12, 'mat_glow_laser', true);

// ============================================================================
// ZONE 7: BOLTED PENTAGON AN/PRC-97 FIELD RADIO, CRT DIAL & WHIP ANTENNA (`X = -0.98..-0.64`)
// ============================================================================
// Heavy Ribbed Olive Transceiver Pack (`X in [-0.96, -0.65], Y in [-0.18, +0.30], Z in [0.80, 1.54]`)
addBox('body__radio_chassis', [-0.805, 0.06, 1.17], [0.31, 0.48, 0.74], 'tex_tank', 0.016, null, false, 0.75);
// Twin Brass Ratchet Tie-Down Straps cinching the radio to the casino cabinet (`+18mm` proud!)
for (const sz of [0.97, 1.37]) {
  addBox(`body__radio_strap_${sz}`, [-0.805, 0.06, sz], [0.346, 0.516, 0.058], 'tex_gold', 0.006);
}
// Front Tactical Instrument Faceplate (`Y = -0.198`), Sunken Emerald CRT Scope & Tuning Dials
addBox('body__radio_faceplate', [-0.805, -0.194, 1.18], [0.25, 0.028, 0.62], 'tex_gunmetal', 0.006);
addBox('body__radio_crt_hood',  [-0.805, -0.220, 1.36], [0.18, 0.026, 0.14], 'tex_barrel', 0.004);
addBox('body__radio_crt_screen',[-0.805, -0.236, 1.36], [0.14, 0.012, 0.10], 'mat_glow_optic', 0.002);
for (const kx of [-0.865, -0.805, -0.745]) {
  addCyl(`body__radio_knob_${kx}`, [kx, -0.222, 1.16], 0.024, 0.022, 0.032, 10, 'tex_barrel', [90, 0, 0], 0.003, true);
}
addSphere('marq__radio_tx_led', [-0.87, -0.218, 1.46], 0.016, 8, 6, 'glow_slot_gold', true);

// Clipped H-250 Military Radio Handset on Outer Cheek (`X = -0.99`) + Braided Power Conduit into Cabinet
addBox('body__handset_cradle', [-0.980, 0.06, 1.18], [0.036, 0.12, 0.28], 'tex_gunmetal', 0.005);
addCyl('body__handset_grip',   [-1.012, 0.06, 1.18], 0.024, 0.024, 0.22, 10, 'tex_polymer', null, 0.004, true);
addBox('body__handset_ear',    [-1.018, 0.06, 1.30], [0.056, 0.068, 0.064], 'tex_polymer', 0.008);
addBox('body__handset_mic',    [-1.018, 0.06, 1.06], [0.056, 0.068, 0.064], 'tex_polymer', 0.008);
addCyl('body__power_conduit',  [-0.64,  0.22, 0.62], 0.032, 0.032, 0.42, 10, 'tex_barrel', [0, 32, 0], 0.004, true);

// Swaying Pentagon Whip Antenna (`ant__*`) anchored at exact socket `[-0.80, +0.06, 1.54]` (glTF `[-0.80, 1.54, -0.06]`)!
addCyl('ant__spring_base', [-0.80, 0.06, 1.61], 0.046, 0.042, 0.14, 12, 'tex_barrel', null, 0.005, true);
addCyl('ant__isolator',    [-0.80, 0.06, 1.72], 0.054, 0.038, 0.07, 12, 'tex_gold',   null, 0.005, true);
addCyl('ant__mast_low',    [-0.80, 0.06, 2.24], 0.024, 0.018, 0.98, 10, 'tex_gunmetal', null, 0.002, true);
addCyl('ant__mast_collar', [-0.80, 0.06, 2.75], 0.028, 0.026, 0.05, 10, 'tex_gold',   null, 0.003, true);
addCyl('ant__mast_high',   [-0.80, 0.06, 3.26], 0.017, 0.010, 0.98, 10, 'tex_barrel', null, 0.001, true);
addSphere('ant__beacon',   [-0.80, 0.06, 3.79], 0.052, 12, 10, 'glow_ant_tip', true);

// Optional Eevee 3/4 QA Render with external `slot_marquee_uv.jpg` attached temporarily, then stripped so GLB stays crisp & compact!
const meshObjs = Array.from(D.objects).filter((o) => o.type === 'MESH');
let totalTris = 0;
for (const o of meshObjs) totalTris += o.data.polygons.length;

if (qaDir) {
  const mMarq = D.materials.get('tex_slot_marquee');
  const tree = mMarq.node_tree;
  const bsdf = tree.nodes.get('Principled BSDF');
  const texNode = tree.nodes.new('ShaderNodeTexImage');
  texNode.image = D.images.load(`${texDir}/slot_marquee_uv.jpg`, { check_existing: true });
  tree.links.new(texNode.outputs.get('Color'), bsdf.inputs.get('Base Color'));
  tree.links.new(texNode.outputs.get('Color'), bsdf.inputs.get('Emission Color'));

  const sunData = D.lights.new('SlotQASun', 'SUN');
  sunData.energy = 4.0;
  const sunObj = D.objects.new('SlotQASun', sunData);
  C.scene.collection.objects.link(sunObj);
  sunObj.rotation_euler = [0.95, 0.22, -0.48];

  await ba.render.frame({
    path: `${qaDir}/slot_machine_forge_qa.png`,
    preset: 'eevee_fast',
    attach: 'none',
    width: 640,
    height: 640,
    view: {
      lens: 42,
      location: [2.35, -3.75, 2.05],
      target: [-0.08, -0.10, 1.48],
    },
  });

  D.objects.remove(sunObj, { do_unlink: true });
  tree.nodes.remove(texNode);
}

const outPath = `${outDir}/slot_machine.glb`;
const exp = await ba.export.glb({
  path: outPath,
  objects: meshObjs.map((o) => o.name),
});

return { outPath, tris: totalTris, objects: meshObjs.length, exp };
