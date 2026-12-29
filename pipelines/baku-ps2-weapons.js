// Baku 0.7.5 (Blender 5.3) — Heroic PS2 Weapons Builder (v2 Sculpted Hard-Surface Edition)
// 1. assault_rifle.glb: Sculpted SCAR-H / M203 Tactical Combat Carbine (dark oiled gunmetal + muted olive-slate polymer,
//    tapered upper/lower receiver, ribbed curved STANAG magazine, EOTech shroud arch, M203 ribbed tube, ported compensator)
// 2. hell_cleaver.glb:  Massive Jagged Molten Obsidian Demon Great-Axe (forged iron haft, riveted skull collar, magma edge)

const texDir = params.texDir;
const outDir = params.outDir;

const MAT_DEFS = {
  // Muted dark tactical olive-slate polymer (baseColorFactor preserved by WebGL2 renderer!)
  tex_polymer:    { col: [0.34, 0.37, 0.30, 1], rough: 0.68, metal: 0.14, img: `${texDir}/tank_armor.jpg` },
  tex_gunmetal:   { col: [0.22, 0.24, 0.28, 1], rough: 0.36, metal: 0.82, img: `${texDir}/tank_armor.jpg` },
  tex_barrel:     { col: [0.42, 0.46, 0.51, 1], rough: 0.28, metal: 0.90, img: `${texDir}/tank_armor.jpg` },
  tex_ember:      { col: [0.46, 0.36, 0.34, 1], rough: 0.40, metal: 0.68, img: `${texDir}/armor_ember.jpg` },
  tex_gold:       { col: [0.82, 0.64, 0.28, 1], rough: 0.38, metal: 0.78, img: `${texDir}/gold_trim.jpg` },
  mat_glow_ember: { col: [1.00, 0.38, 0.06, 1], rough: 0.20, metal: 0.0,  emit: 3.2 },
  mat_glow_optic: { col: [0.20, 1.00, 0.48, 1], rough: 0.15, metal: 0.0,  emit: 2.8 },
  mat_glow_laser: { col: [1.00, 0.16, 0.12, 1], rough: 0.15, metal: 0.0,  emit: 3.0 },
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

function projectBoxUV(obj, uvScale = 1.8) {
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
      if (az >= ax && az >= ay) uv[li].uv = [co[0] * uvScale, co[1] * uvScale];
      else if (ax >= ay) uv[li].uv = [co[1] * uvScale, co[2] * uvScale];
      else uv[li].uv = [co[0] * uvScale, co[2] * uvScale];
    }
  }
}

function addBox(name, loc, scale, matName, bevel = 0.010, rotDeg = null, smooth = false) {
  bpy.ops.mesh.primitive_cube_add({ size: 1, location: loc });
  const o = C.active_object;
  o.name = name;
  o.scale = scale;
  if (rotDeg) o.rotation_euler = rotDeg.map((d) => d * Math.PI / 180);
  bpy.ops.object.transform_apply({ location: false, rotation: true, scale: true });
  if (bevel > 0) {
    const b = o.modifiers.new('B', 'BEVEL');
    b.width = bevel; b.segments = 2;
    bpy.ops.object.modifier_apply({ modifier: 'B' });
  }
  for (const p of o.data.polygons) p.use_smooth = smooth;
  projectBoxUV(o, 2.0);
  o.data.materials.clear();
  o.data.materials.append(makeMat(matName));
  return o;
}

function addCyl(name, loc, r1, r2, depth, matName, verts = 14, rotDeg = null, smooth = true) {
  bpy.ops.mesh.primitive_cone_add({ vertices: verts, radius1: r1, radius2: r2, depth, location: loc });
  const o = C.active_object;
  o.name = name;
  if (rotDeg) o.rotation_euler = rotDeg.map((d) => d * Math.PI / 180);
  bpy.ops.object.transform_apply({ location: false, rotation: true, scale: true });
  for (const p of o.data.polygons) p.use_smooth = smooth;
  projectBoxUV(o, 2.0);
  o.data.materials.clear();
  o.data.materials.append(makeMat(matName));
  return o;
}

function addProfileSlab(name, pts2d, halfThickY, matName, bevel = 0.012, smooth = false) {
  const mesh = D.meshes.new(name + '_m');
  const obj = D.objects.new(name, mesh);
  C.collection.objects.link(obj);

  const verts = [];
  const n = pts2d.length;
  for (const [x, z] of pts2d) verts.push([x, -halfThickY, z]);
  for (const [x, z] of pts2d) verts.push([x,  halfThickY, z]);

  const faces = [];
  const fFront = [], fBack = [];
  for (let i = 0; i < n; i++) {
    fFront.push(i);
    fBack.push(2 * n - 1 - i);
  }
  faces.push(fFront, fBack);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    faces.push([i, n + i, n + j, j]);
  }
  mesh.from_pydata(verts, [], faces);
  mesh.update();

  bpy.ops.object.select_all({ action: 'DESELECT' });
  obj.select_set(true);
  C.view_layer.objects.active = obj;
  if (bevel > 0) {
    const b = obj.modifiers.new('B', 'BEVEL');
    b.width = bevel; b.segments = 2;
    bpy.ops.object.modifier_apply({ modifier: 'B' });
  }
  const tri = obj.modifiers.new('T', 'TRIANGULATE');
  bpy.ops.object.modifier_apply({ modifier: 'T' });
  for (const p of obj.data.polygons) p.use_smooth = smooth;
  projectBoxUV(obj, 1.4);
  obj.data.materials.clear();
  obj.data.materials.append(makeMat(matName));
  return obj;
}

const out = [];

// ============================================================================
// 1. SCULPTED SCAR-H / M203 TACTICAL ASSAULT CARBINE
// Origin (0,0,0) = Pistol Grip trigger-hand center (+X barrel forward, +Z up, Y lateral)
// ============================================================================
clearAll();
{
  // Sculpted folding UGG-style SCAR buttstock with tapered cheek comb, hinge block & ribbed rubber pad
  addProfileSlab('rifle__stock', [
    [-0.33, -0.02], [-0.08,  0.03], [-0.06,  0.125], [-0.20,  0.135], [-0.34,  0.125],
  ], 0.026, 'tex_polymer', 0.009, true);
  addBox('rifle__stock_hinge', [-0.075, 0, 0.078], [0.042, 0.062, 0.098], 'tex_gunmetal', 0.007);
  addBox('rifle__buttpad',     [-0.348, 0, 0.052], [0.028, 0.058, 0.156], 'tex_gunmetal', 0.008);
  addBox('rifle__cheek',       [-0.205, 0, 0.138], [0.185, 0.058, 0.032], 'tex_polymer',  0.008, null, true);

  // Tapered monolithic CNC Upper Receiver + Angled Magwell Lower Receiver + Brass Deflector + Charging Handle
  addProfileSlab('rifle__upper', [
    [-0.06, 0.055], [0.29, 0.055], [0.31, 0.148], [-0.05, 0.148],
  ], 0.032, 'tex_gunmetal', 0.009);
  addProfileSlab('rifle__lower', [
    [-0.05, -0.005], [0.06, -0.015], [0.11, -0.042], [0.23, -0.032], [0.25, 0.058], [-0.05, 0.058],
  ], 0.029, 'tex_gunmetal', 0.007);
  addBox('rifle__toprail',     [ 0.24,  0,     0.156], [0.58, 0.040, 0.018], 'tex_barrel',   0.004);
  addCyl('rifle__bolt_handle', [ 0.18, -0.048, 0.116], 0.009, 0.009, 0.042,  'tex_barrel',   10, [90, 0, 0]);
  addBox('rifle__ejection',    [ 0.13, -0.033, 0.102], [0.088, 0.008, 0.030],'tex_barrel',   0.002);

  // Ergonomic contoured pistol grip + trigger guard + trigger shoe + curved 20/30-rd magazine with floorplate
  addProfileSlab('rifle__grip', [
    [-0.048, 0.00], [0.018, 0.00], [-0.012, -0.138], [-0.074, -0.132],
  ], 0.022, 'tex_polymer', 0.008, true);
  addBox('rifle__triggerguard',[ 0.048, 0, -0.028], [0.070, 0.018, 0.010], 'tex_gunmetal', 0.003);
  addBox('rifle__trigger',     [ 0.038, 0, -0.012], [0.012, 0.010, 0.030], 'tex_barrel',   0.002, [0, 18, 0]);
  addBox('rifle__mag_top',     [ 0.165, 0, -0.088], [0.092, 0.042, 0.130], 'tex_gunmetal', 0.006, [0, -9, 0]);
  addBox('rifle__mag_bot',     [ 0.192, 0, -0.192], [0.090, 0.041, 0.135], 'tex_gunmetal', 0.006, [0, -20, 0]);
  addBox('rifle__mag_plate',   [ 0.214, 0, -0.256], [0.098, 0.047, 0.018], 'tex_polymer',  0.004, [0, -20, 0]);

  // Ventilated Free-Float Quad-Rail Forend + Polymer Rail Scales
  addBox('rifle__handguard',   [ 0.435, 0, 0.102], [0.295, 0.062, 0.088], 'tex_gunmetal', 0.009);
  addBox('rifle__panel_lr',    [ 0.425, 0, 0.102], [0.220, 0.072, 0.044], 'tex_polymer',  0.007, null, true);

  // Under-Barrel Ribbed M203 Launcher / Tactical Vertical Foregrip at x = +0.34
  addCyl('rifle__m203_tube',   [ 0.465, 0, 0.026], 0.029, 0.029, 0.275, 'tex_barrel',   14, [0, 90, 0]);
  addCyl('rifle__m203_rib',    [ 0.445, 0, 0.026], 0.033, 0.033, 0.135, 'tex_polymer',  14, [0, 90, 0]);
  addCyl('rifle__foregrip',    [ 0.340, 0,-0.056], 0.021, 0.024, 0.115, 'tex_polymer',  12, [0, -6, 0]);

  // EOTech EXPS3 Holographic Sight Hood + Base Clamp + Glowing Reticle Window + Flip-Up Front/Rear Sights
  addBox('rifle__optic_base',  [ 0.095, 0, 0.176], [0.118, 0.048, 0.024], 'tex_gunmetal', 0.005);
  addBox('rifle__optic_hood',  [ 0.095, 0, 0.214], [0.112, 0.054, 0.062], 'tex_gunmetal', 0.010);
  addBox('rifle__optic_glow',  [ 0.038, 0, 0.214], [0.012, 0.038, 0.038], 'mat_glow_optic', 0.002);
  addBox('rifle__rsight',      [-0.032, 0, 0.176], [0.028, 0.034, 0.028], 'tex_gunmetal', 0.004);
  addBox('rifle__fsight',      [ 0.565, 0, 0.178], [0.032, 0.030, 0.056], 'tex_gunmetal', 0.004, [0, -10, 0]);

  // AN/PEQ-15 Tactical Laser Aiming Module on Right Rail + Red Emitter Lens
  addBox('rifle__peq',         [ 0.465, -0.044, 0.116], [0.115, 0.036, 0.038], 'tex_polymer', 0.005);
  addCyl('rifle__laser_dot',   [ 0.526, -0.046, 0.116], 0.010, 0.010, 0.016,   'mat_glow_laser', 10, [0, 90, 0]);

  // Heavy Cold-Hammer-Forged Barrel + Gas Block + Multi-Chamber Compensator Muzzle Brake (x = 0.58 .. 0.94)
  addCyl('rifle__gasblock',    [ 0.598, 0, 0.106], 0.024, 0.024, 0.052, 'tex_gunmetal', 12, [0, 90, 0]);
  addCyl('rifle__barrel',      [ 0.735, 0, 0.104], 0.018, 0.017, 0.285, 'tex_barrel',   14, [0, 90, 0]);
  addCyl('rifle__muzzle',      [ 0.902, 0, 0.104], 0.025, 0.024, 0.082, 'tex_gunmetal', 12, [0, 90, 0]);
  addCyl('rifle__muzzle_bore', [ 0.943, 0, 0.104], 0.014, 0.014, 0.008, 'tex_barrel',   10, [0, 90, 0]);

  const exp = await ba.export.glb({ path: `${outDir}/assault_rifle.glb` });
  out.push({ name: 'assault_rifle', tris: exp.triangles, bytes: exp.bytes });
}

// ============================================================================
// 2. DEMONIC MOLTEN OBSIDIAN HELL-CLEAVER GREAT-AXE (2.05m total length!)
// Origin (0,0,0) = Primary Right-Hand Grip inside Hellbrute's Clawed Fist!
// ============================================================================
clearAll();
{
  addCyl('axe__haft',        [0, 0,  0.34], 0.042, 0.050, 1.80, 'tex_gunmetal', 12);
  addCyl('axe__grip_wrap',   [0, 0,  0.01], 0.048, 0.048, 0.34, 'tex_ember',    12);
  addCyl('axe__grip_ring1',  [0, 0, -0.16], 0.062, 0.062, 0.05, 'tex_gold',     12);
  addCyl('axe__grip_ring2',  [0, 0,  0.18], 0.062, 0.062, 0.05, 'tex_gold',     12);
  addCyl('axe__collar',      [0, 0,  0.76], 0.086, 0.064, 0.26, 'tex_ember',    12);
  addCyl('axe__collar_band', [0, 0,  0.66], 0.092, 0.088, 0.06, 'tex_gold',     12);
  addCyl('axe__pommel_sp',   [0, 0, -0.68], 0.072, 0.008, 0.24, 'tex_ember',    10, [180, 0, 0]);
  addCyl('axe__top_spike',   [0, 0,  1.36], 0.074, 0.008, 0.32, 'tex_ember',    10);

  // Massive Jagged Obsidian Iron Cleaver Body
  addProfileSlab('axe__blade_iron', [
    [-0.04, 0.68],
    [ 0.20, 0.56],
    [ 0.44, 0.48],
    [ 0.54, 0.68],
    [ 0.46, 0.86],
    [ 0.58, 1.04],
    [ 0.48, 1.24],
    [ 0.20, 1.20],
    [-0.04, 1.12],
  ], 0.036, 'tex_ember', 0.014);

  // Rear Counter-Hook Demon Spike
  addProfileSlab('axe__back_spike', [
    [-0.02, 0.82],
    [-0.24, 0.76],
    [-0.38, 0.94],
    [-0.18, 1.06],
    [-0.02, 1.04],
  ], 0.030, 'tex_ember', 0.010);

  // White-Hot / Molten Orange Glowing Magma Cutting Bevel
  addProfileSlab('axe__magma_edge', [
    [ 0.36, 0.52],
    [ 0.50, 0.45],
    [ 0.63, 0.68],
    [ 0.54, 0.87],
    [ 0.67, 1.05],
    [ 0.54, 1.28],
    [ 0.38, 1.20],
    [ 0.44, 0.92],
  ], 0.020, 'mat_glow_ember', 0.008);

  // Glowing Molten Rune Furnace Core & Forged Brass Crossguard
  addBox('axe__rune_core', [0.14, 0, 0.92], [0.18, 0.088, 0.22], 'mat_glow_ember', 0.012, [0, 18, 0]);
  addBox('axe__guard',     [0.06, 0, 0.66], [0.28, 0.112, 0.085], 'tex_gold', 0.012);

  const exp = await ba.export.glb({ path: `${outDir}/hell_cleaver.glb` });
  out.push({ name: 'hell_cleaver', tris: exp.triangles, bytes: exp.bytes });
}

return out;
