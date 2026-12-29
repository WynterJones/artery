// Baku 0.7.5 (Headless Blender 5.3) — Heroic PS2 Hard-Surface M41 Bulldog Light Tank (`tank.glb`)
// Replaces melted/crumpled AI vehicle decimation with precision multi-material beveled armor plates,
// sloped composite glacis + ERA reactive armor bricks, armored side skirts over 6 roadwheels + sprockets + treads,
// independent 360° welded turret (`Z >= 1.15m` -> glTF `Y >= 1.15m`), and 90mm rifled cannon + muzzle brake (`-Y` -> glTF `+Z` -> Artery `+X`)!
//
// Coordinate Alignment with Artery `loadRiggedGlb('tank.glb', { rotateZtoX: true })` & `evalArteryCharacterDQs(kind === 1)`:
//   In Blender Z-up space:
//     - Front of tank faces `-Y` (exports to glTF `+Z`, which `rotateZtoX: true` rotates to Artery `+X` forward!)
//     - Rear engine deck is `+Y` (exports to glTF `-Z` -> Artery `-X`)
//     - Left/Right width is `X` (`-1.26m .. +1.26m`)
//     - Height is `Z` (`0.00m .. 1.92m` -> exports to glTF `Y`:
//         * `BONE_PELVIS` (Hull + Treads + Roadwheels + Side Skirts): `Z < 1.14m`
//         * `BONE_SPINE`  (360° Rotating Turret + Cupola + Smoke Tubes): `Z >= 1.16m`, behind mantlet
//         * `BONE_HEAD`   (Recoiling 90mm Rifled Cannon + Bore Evacuator + Muzzle Brake): `Y < -0.95m, Z >= 1.24m`)

const texDir = params.texDir;
const outDir = params.outDir;

const MAT_DEFS = {
  // Multi-material palette matched to Artery `renderer.js` `_matProps()`!
  tex_tank:       { col: [0.70, 0.76, 0.58, 1], rough: 0.56, metal: 0.28, img: `${texDir}/tank_armor.jpg` },
  tex_polymer:    { col: [0.42, 0.46, 0.36, 1], rough: 0.66, metal: 0.18, img: `${texDir}/tank_armor.jpg` },
  tex_gunmetal:   { col: [0.22, 0.24, 0.27, 1], rough: 0.44, metal: 0.76, img: `${texDir}/tank_armor.jpg` },
  tex_barrel:     { col: [0.44, 0.48, 0.53, 1], rough: 0.30, metal: 0.88, img: `${texDir}/tank_armor.jpg` },
  tex_gold:       { col: [0.86, 0.68, 0.30, 1], rough: 0.38, metal: 0.76, img: `${texDir}/gold_trim.jpg` },
  mat_hazard:     { col: [0.92, 0.70, 0.14, 1], rough: 0.48, metal: 0.20 },
  mat_glow_optic: { col: [0.24, 1.00, 0.54, 1], rough: 0.15, metal: 0.0,  emit: 2.8 },
  mat_glow_gold:  { col: [1.00, 0.86, 0.42, 1], rough: 0.16, metal: 0.0,  emit: 3.0 },
  mat_glow_laser: { col: [1.00, 0.18, 0.12, 1], rough: 0.16, metal: 0.0,  emit: 2.6 },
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

function projectBoxUV(obj, uvScale = 0.62) {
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

function finalize(obj, matName, bevel = 0.022, smooth = false, uvScale = 0.62) {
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

function addBox(name, loc, dim, matName, bevel = 0.024, rotDeg = null, smooth = false, uvScale = 0.62) {
  bpy.ops.mesh.primitive_cube_add({ size: 1, location: loc });
  const o = C.active_object;
  o.name = name;
  o.scale = dim;
  if (rotDeg) o.rotation_euler = rotDeg.map((d) => (d * Math.PI) / 180);
  return finalize(o, matName, bevel, smooth, uvScale);
}

function addCyl(name, loc, r1, r2, depth, verts, matName, rotDeg = null, bevel = 0.012, smooth = true, uvScale = 0.75) {
  bpy.ops.mesh.primitive_cone_add({ vertices: verts, radius1: r1, radius2: r2, depth, location: loc });
  const o = C.active_object;
  o.name = name;
  if (rotDeg) o.rotation_euler = rotDeg.map((d) => (d * Math.PI) / 180);
  return finalize(o, matName, bevel, smooth, uvScale);
}

// Extruded Y-Z side-profile prism spanning X in [-halfWidthX, +halfWidthX] (for sloped glacis hulls & tread loops!)
function addSideProfilePrism(name, ptsYZ, halfWidthX, centerX, matName, bevel = 0.026, smooth = false, uvScale = 0.58) {
  const mesh = D.meshes.new(name + '_m');
  const obj = D.objects.new(name, mesh);
  C.collection.objects.link(obj);

  const verts = [];
  const n = ptsYZ.length;
  for (const [y, z] of ptsYZ) verts.push([centerX - halfWidthX, y, z]);
  for (const [y, z] of ptsYZ) verts.push([centerX + halfWidthX, y, z]);

  const faces = [];
  const fLeft = [], fRight = [];
  for (let i = 0; i < n; i++) {
    fLeft.push(n - 1 - i);
    fRight.push(n + i);
  }
  faces.push(fLeft, fRight);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    faces.push([i, j, n + j, n + i]);
  }
  mesh.from_pydata(verts, [], faces);
  mesh.update();
  return finalize(obj, matName, bevel, smooth, uvScale);
}

clearAll();

// ============================================================================
// ZONE 1: LOWER HULL, CONTINUOUS TREAD ASSEMBLIES, ROADWHEELS & ERA SKIRTS (`Z < 1.14m`)
// Front faces `-Y` (`y = -2.42m`), Rear engine deck at `+Y` (`y = +2.38m`), Width `2.54m`
// ============================================================================

// Sloped Composite Lower & Upper Armored Chassis Tub
addSideProfilePrism('hull__core', [
  [-2.34, 0.56], // sharp sloped front glacis nose
  [-1.68, 0.24], // lower front belly plate
  [ 1.82, 0.24], // flat Armored floor pan
  [ 2.34, 0.52], // sloped rear exhaust overhang
  [ 2.28, 1.06], // rear engine deck top
  [ 0.85, 1.11], // raised turbine louver deck
  [-1.24, 1.09], // turret ring deck
  [-2.05, 0.90], // upper sloped glacis plate
], 0.78, 0.0, 'tex_tank', 0.032, false, 0.52);

// Sloped Front Reactive ERA Armor Bricks across Upper Glacis
for (const bx of [-0.52, -0.17, 0.17, 0.52]) {
  addBox(`hull__era_front_${bx}`, [bx, -1.94, 0.88], [0.31, 0.36, 0.13], 'tex_polymer', 0.015, [-22, 0, 0], false, 0.95);
}
// Front Tow Shackles, Dozer Lower Lip & Armored Headlight Pods
addBox('hull__lower_lip', [0, -2.28, 0.48], [1.46, 0.16, 0.16], 'tex_gunmetal', 0.016);
for (const s of [-1, 1]) {
  addBox(`hull__shackle_${s}`,   [s * 0.56, -2.37, 0.52], [0.12, 0.16, 0.14], 'tex_gunmetal', 0.012);
  addBox(`hull__headpod_${s}`,   [s * 1.02, -2.14, 1.11], [0.24, 0.22, 0.18], 'tex_gunmetal', 0.014);
  addBox(`hull__headlamp_${s}`,  [s * 1.02, -2.26, 1.11], [0.16, 0.04, 0.10], 'mat_glow_gold', 0.005);
  addBox(`hull__taillamp_${s}`,  [s * 1.02,  2.33, 0.88], [0.16, 0.04, 0.09], 'mat_glow_laser', 0.005);
}
// Driver Armored Periscope Hood
addBox('hull__driver_hood', [0.0, -1.52, 1.10], [0.46, 0.34, 0.11], 'tex_gunmetal', 0.014);
addBox('hull__driver_glass',[0.0, -1.70, 1.11], [0.34, 0.05, 0.05], 'mat_glow_optic', 0.004);

// Rear Turbine Engine Grille Louvers & Twin Armored Exhaust Mufflers + Spare Fuel Drums
addBox('hull__engine_grille', [0.0, 1.56, 1.10], [1.28, 1.04, 0.08], 'tex_gunmetal', 0.014, null, false, 1.2);
for (const gy of [1.18, 1.38, 1.58, 1.78, 1.98]) {
  addBox(`hull__louver_${gy}`, [0.0, gy, 1.14], [1.14, 0.08, 0.03], 'tex_barrel', 0.004);
}
for (const s of [-1, 1]) {
  addBox(`hull__exhaust_box_${s}`, [s * 0.50, 2.34, 0.78], [0.48, 0.22, 0.26], 'tex_gunmetal', 0.018);
  addCyl(`hull__fuel_drum_${s}`,   [s * 0.48, 2.40, 1.02], 0.15, 0.15, 0.52, 12, 'tex_polymer', [0, 90, 0], 0.012, true);
}

// Left & Right Heavy Track Sponsons, Continuous Rubber-Padded Steel Tread Loops, 6 Roadwheels + Drive Sprockets + Ballistic Side Skirts
for (const s of [-1, 1]) {
  const cx = s * 1.02;
  // Continuous Outer/Bottom/Top Track Belt Loop (`Z = 0.04m .. 0.78m`, X spans `[0.830, 1.210]`)
  addSideProfilePrism(`hull__tread_belt_${s}`, [
    [-2.24, 0.46],
    [-1.84, 0.04],
    [ 1.80, 0.04],
    [ 2.22, 0.46],
    [ 1.96, 0.78],
    [-1.98, 0.78],
  ], 0.19, cx, 'tex_gunmetal', 0.018, false, 1.35);

  // Sculpted Tread Grouser Cleats (`Z` spans `[0.00, 0.04]` below belt, `X` spans `[0.805, 1.235]`)
  for (let k = 0; k < 5; k++) {
    const fy = -1.72 + k * 0.84;
    addBox(`hull__cleat_bot_${s}_${k}`, [cx, fy, 0.02], [0.43, 0.16, 0.04], 'tex_barrel', 0.004);
  }

  // 5 Dual-Rim Armored Roadwheels riding 50mm above the steel track shoe (`Z` bottom = 0.095m vs belt 0.040m!)
  const wheelYs = [-1.46, -0.73, 0.00, 0.73, 1.46];
  wheelYs.forEach((wy, wi) => {
    addCyl(`hull__wheel_${s}_${wi}`, [s * 1.05, wy, 0.355], 0.26, 0.26, 0.40, 14, 'tex_polymer', [0, 90, 0], 0.012, true);
    addCyl(`hull__hub_${s}_${wi}`,   [s * 1.268, wy, 0.355], 0.11, 0.09, 0.055, 10, 'tex_gunmetal', [0, 90, 0], 0.006, true);
  });
  // Front Idler & Rear Toothed Sprocket (`>=55mm` inside the track belt ramps & `>=18mm` clear in X!)
  addCyl(`hull__idler_${s}`,    [s * 1.07, -1.88, 0.52], 0.19, 0.19, 0.404, 12, 'tex_barrel', [0, 90, 0], 0.010, true);
  addCyl(`hull__sprocket_${s}`, [s * 1.07,  1.86, 0.52], 0.20, 0.20, 0.404, 12, 'tex_barrel', [0, 90, 0], 0.010, true);

  // Sloped Fender Sponson + 4-Panel Chobham Ballistic Side Skirts (`Z = 0.54m .. 1.04m`, `X` spans `[1.290, 1.370]`)
  addBox(`hull__fender_${s}`, [s * 1.05, -0.02, 0.94], [0.54, 4.54, 0.16], 'tex_tank', 0.022, null, false, 0.55);
  const skirtYs = [-1.62, -0.54, 0.54, 1.62];
  skirtYs.forEach((sy, si) => {
    addBox(`hull__skirt_${s}_${si}`, [s * 1.33, sy, 0.73], [0.08, 1.02, 0.40], 'tex_tank', 0.016, [0, s * -4, 0], false, 0.72);
    // Brass League Star / Hazard stencil accent on forward skirt panel (`+22mm` proud of skirt!)
    if (si === 0) {
      addBox(`hull__marking_${s}`, [s * 1.388, sy, 0.74], [0.024, 0.36, 0.12], 'tex_gold', 0.004);
    }
  });
}

// Recessed Turret Ring Collar (`Z = 1.12m`) bridging Hull and Rotating Turret cleanly without coplanar z-fighting!
addCyl('hull__turret_ring', [0, -0.10, 1.13], 0.84, 0.84, 0.10, 18, 'tex_gunmetal', null, 0.010, true);

// ============================================================================
// ZONE 2: 360° ROTATING WELDED COMPOSITE TURRET (`Z >= 1.16m` -> `BONE_SPINE`)
// ============================================================================
addSideProfilePrism('turret__main', [
  [-1.12, 1.36], // sloped wedge cheek nose
  [-0.78, 1.17], // lower front turret base
  [ 1.22, 1.17], // bustle base
  [ 1.48, 1.34], // rear ammo bustle overhang
  [ 1.38, 1.68], // rear bustle roof
  [-0.56, 1.70], // forward turret roof
], 0.82, 0.0, 'tex_tank', 0.030, false, 0.58);

// Angled Chobham Cheek Wedges (Left & Right) + Rear Stowage Rack Bars
for (const s of [-1, 1]) {
  addBox(`turret__cheek_${s}`, [s * 0.56, -0.78, 1.38], [0.46, 0.78, 0.36], 'tex_polymer', 0.022, [8, 0, s * -16], false, 0.75);
  // 3-Tube Smoke Grenade Discharger Cluster on Turret Cheek
  addBox(`turret__smokemnt_${s}`, [s * 0.92, -0.44, 1.46], [0.14, 0.18, 0.14], 'tex_gunmetal', 0.010);
  for (let t = -1; t <= 1; t++) {
    addCyl(`turret__smoke_${s}_${t}`, [s * 0.97, -0.56, 1.48 + t * 0.06], 0.036, 0.038, 0.24, 8, 'tex_barrel', [62, 0, s * -12], 0.004, true);
  }
  // Turret Bustle Side Ammo Cans / Stowage Boxes
  addBox(`turret__bustle_box_${s}`, [s * 0.90, 0.72, 1.46], [0.18, 0.92, 0.34], 'tex_polymer', 0.016);
}

// Gunner CITV Thermal Sight Doghouse (`mat_glow_optic` emerald FLIR window!) + Brass Task Force Crest
addBox('turret__citv_body',  [-0.44, -0.46, 1.80], [0.28, 0.34, 0.22], 'tex_gunmetal', 0.014);
addBox('turret__citv_lens',  [-0.44, -0.64, 1.81], [0.18, 0.04, 0.11], 'mat_glow_optic', 0.004);
addBox('turret__tag',        [ 0.00,  1.49, 1.50], [0.54, 0.04, 0.16], 'tex_gold', 0.006);

// Commander Armored Cupola Hatch + Pintle-Mounted M2 .50-Cal Heavy Machine Gun (`Z = 1.70m .. 2.04m`)
addCyl('turret__cupola_ring', [0.38, 0.08, 1.75], 0.32, 0.30, 0.14, 14, 'tex_gunmetal', null, 0.012, true);
addCyl('turret__cupola_lid',  [0.38, 0.14, 1.84], 0.27, 0.27, 0.06, 14, 'tex_tank', [-10, 0, 0], 0.010, true);
addBox('turret__m2_mount',    [0.38, -0.18, 1.87], [0.06, 0.14, 0.15], 'tex_gunmetal', 0.006);
addBox('turret__m2_recv',     [0.38, -0.34, 1.96], [0.11, 0.38, 0.12], 'tex_gunmetal', 0.008);
addBox('turret__m2_ammo',     [0.51, -0.32, 1.92], [0.14, 0.20, 0.16], 'tex_gold', 0.008);
addCyl('turret__m2_barrel',   [0.38, -0.82, 1.96], 0.022, 0.020, 0.62, 10, 'tex_barrel', [90, 0, 0], 0.003, true);

// Armored Gun Mantlet Trunnion (`Y = -1.08m`) + Coaxial 7.62mm Barrel
addBox('turret__mantlet', [0.0, -1.08, 1.44], [0.56, 0.36, 0.36], 'tex_gunmetal', 0.024);
addCyl('turret__coax',    [0.19, -1.36, 1.45], 0.024, 0.022, 0.32, 8, 'tex_barrel', [90, 0, 0], 0.003, true);

// ============================================================================
// ZONE 3: RECOILING 90MM RIFLED CANNON, FUME EXTRACTOR & MUZZLE BRAKE (`Y < -1.20m` -> `BONE_HEAD`)
// Tip reaches `Y = -2.86m` (Artery `+2.86m` muzzle flash origin!)
// ============================================================================
addCyl('barrel__gun_sleeve', [0.0, -1.48, 1.44], 0.115, 0.102, 0.58, 14, 'tex_tank',   [90, 0, 0], 0.008, true);
addCyl('barrel__gun_tube1',  [0.0, -1.94, 1.44], 0.078, 0.074, 0.44, 14, 'tex_barrel', [90, 0, 0], 0.005, true);
// Eccentric Bore Evacuator / Fume Extractor Cylinder
addCyl('barrel__bore_evac',  [0.0, -2.18, 1.45], 0.106, 0.102, 0.34, 14, 'tex_tank',   [90, 0, 0], 0.010, true);
addCyl('barrel__gun_tube2',  [0.0, -2.54, 1.44], 0.070, 0.068, 0.46, 14, 'tex_barrel', [90, 0, 0], 0.005, true);
// Double-Baffle T-Ported Muzzle Brake (`Y = -2.83m`)
addBox('barrel__muzzle_brk', [0.0, -2.83, 1.44], [0.22, 0.18, 0.16], 'tex_gunmetal', 0.014);
addCyl('barrel__muzzle_bor', [0.0, -2.92, 1.44], 0.048, 0.048, 0.03, 12, 'tex_gunmetal', [90, 0, 0], 0.003, true);

const allObjs = Array.from(D.objects).filter((o) => o.type === 'MESH').map((o) => o.name);
const exp = await ba.export.glb({
  path: `${outDir}/tank.glb`,
  objects: allObjs,
});

// Render a crisp 3/4 QA sheet of the new Hard-Surface M41 Bulldog Tank so we verify silhouette & materials immediately!
{
  const sunData = D.lights.new('TankSun', 'SUN');
  sunData.energy = 4.2;
  const sunObj = D.objects.new('TankSun', sunData);
  C.scene.collection.objects.link(sunObj);
  sunObj.rotation_euler = [0.82, 0.24, -0.52];

  await ba.render.frame({
    path: `${outDir}/../qa_previews/tank_forge_qa.png`,
    preset: 'eevee_fast',
    attach: 'none',
    width: 640,
    height: 480,
    view: {
      lens: 42,
      location: [3.6, -4.6, 2.5],
      target: [0.0, -0.25, 0.95],
    },
  });
  D.objects.remove(sunObj, { do_unlink: true });
}

return { name: 'tank', tris: exp.triangles, bytes: exp.bytes };
