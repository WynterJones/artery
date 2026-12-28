// Baku 0.7.5 (Blender 5.3) — Heroic PS2 Weapons Builder
// 1. assault_rifle.glb: Heavy SCAR-H / M4+M203 Tactical Assault Rifle (textured gunmetal + olive polymer + glowing holo optic & laser module)
// 2. hell_cleaver.glb:  Massive Jagged Molten Obsidian Demon Great-Axe / Gore-Cleaver (textured hammered demon iron + glowing magma cutting edge)

const texDir = params.texDir;
const outDir = params.outDir;

const MAT_DEFS = {
  tex_tank:       { col: [0.78, 0.88, 0.66, 1], rough: 0.55, metal: 0.35, img: `${texDir}/tank_armor.jpg` },
  tex_gunmetal:   { col: [0.26, 0.29, 0.33, 1], rough: 0.34, metal: 0.85, img: `${texDir}/tank_armor.jpg` },
  tex_barrel:     { col: [0.44, 0.48, 0.53, 1], rough: 0.26, metal: 0.92, img: `${texDir}/tank_armor.jpg` },
  tex_ember:      { col: [0.46, 0.36, 0.34, 1], rough: 0.40, metal: 0.68, img: `${texDir}/armor_ember.jpg` },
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

function projectBoxUV(obj, uvScale = 1.6) {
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

function addBox(name, loc, scale, matName, bevel = 0.012, rotDeg = null) {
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
  for (const p of o.data.polygons) p.use_smooth = false;
  projectBoxUV(o, 1.8);
  o.data.materials.clear();
  o.data.materials.append(makeMat(matName));
  return o;
}

function addCyl(name, loc, r1, r2, depth, matName, verts = 12, rotDeg = null) {
  bpy.ops.mesh.primitive_cone_add({ vertices: verts, radius1: r1, radius2: r2, depth, location: loc });
  const o = C.active_object;
  o.name = name;
  if (rotDeg) o.rotation_euler = rotDeg.map((d) => d * Math.PI / 180);
  bpy.ops.object.transform_apply({ location: false, rotation: true, scale: true });
  for (const p of o.data.polygons) p.use_smooth = true;
  projectBoxUV(o, 1.8);
  o.data.materials.clear();
  o.data.materials.append(makeMat(matName));
  return o;
}

// Build extruded 3D polygon slab along X-Z profile with Y thickness (for jagged axe blades & magma edges!)
function addProfileSlab(name, pts2d, halfThickY, matName, bevel = 0.015) {
  const mesh = D.meshes.new(name + '_m');
  const obj = D.objects.new(name, mesh);
  C.collection.objects.link(obj);

  const verts = [];
  const n = pts2d.length;
  for (const [x, z] of pts2d) verts.push([x, -halfThickY, z]);
  for (const [x, z] of pts2d) verts.push([x,  halfThickY, z]);

  const faces = [];
  // Front & back N-gon faces
  const fFront = [];
  const fBack = [];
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
  projectBoxUV(obj, 1.2);
  obj.data.materials.clear();
  obj.data.materials.append(makeMat(matName));
  return obj;
}

const out = [];

// ============================================================================
// 1. MODERN HEAVY TACTICAL ASSAULT RIFLE (SCAR-H / M4 + M203 Grenade Launcher)
// Built in Blender (+X = barrel forward, +Z = up, Y = left/right thickness).
// When exported to GLTF (without rotateZtoX), Blender (+X, +Y, +Z) -> GLTF (+X, +Z, -Y)!
// So Blender +X stays +X_unit (forward!), Blender +Z becomes +Y_unit (up!), Blender -Y becomes +Z_unit (right)!
// Origin (0,0,0) = Pistol Grip center so locking to Marine's trigger hand + foregrip is exact!
// ============================================================================
clearAll();
{
  // Olive-drab heavy tactical SCAR buttstock + rubber buttpad + cheek riser (x = -0.34 .. -0.06)
  addBox('rifle__stock',     [-0.22, 0,  0.06], [0.28, 0.068, 0.145], 'tex_tank', 0.012);
  addBox('rifle__buttpad',   [-0.36, 0,  0.05], [0.04, 0.074, 0.175], 'tex_gunmetal', 0.008);
  addBox('rifle__cheek',     [-0.20, 0,  0.13], [0.20, 0.074, 0.045], 'tex_tank', 0.010);

  // Heavy Upper & Lower Gunmetal Receiver (x = -0.08 .. +0.28)
  addBox('rifle__upper',     [ 0.10, 0,  0.10], [0.38, 0.082, 0.115], 'tex_gunmetal', 0.012);
  addBox('rifle__lower',     [ 0.08, 0,  0.02], [0.32, 0.076, 0.085], 'tex_gunmetal', 0.010);
  addBox('rifle__toprail',   [ 0.22, 0,  0.168],[0.58, 0.052, 0.026], 'tex_barrel', 0.005);

  // Pistol Grip at origin (0, 0, -0.07) & Curved 30-rd Steel STANAG Magazine at (+0.17, 0, -0.14)
  addBox('rifle__grip',      [-0.02, 0, -0.075],[0.072, 0.058, 0.165], 'tex_tank', 0.010, [0, 18, 0]);
  addBox('rifle__mag_top',   [ 0.16, 0, -0.09], [0.105, 0.056, 0.14],  'tex_gunmetal', 0.008, [0, -10, 0]);
  addBox('rifle__mag_bot',   [ 0.19, 0, -0.20], [0.102, 0.054, 0.15],  'tex_gunmetal', 0.008, [0, -22, 0]);

  // Ventilated Quad-Rail Forend + Olive Side Rail Panels (x = +0.28 .. +0.62)
  addBox('rifle__handguard', [ 0.44, 0,  0.10], [0.34, 0.086, 0.105], 'tex_gunmetal', 0.012);
  addBox('rifle__panel_lr',  [ 0.44, 0,  0.10], [0.26, 0.098, 0.058], 'tex_tank', 0.008);

  // Under-Barrel M203 40mm Grenade Launcher Tube & Vertical Foregrip (x = +0.36 .. +0.64)
  addCyl('rifle__m203',      [ 0.46, 0,  0.015], 0.038, 0.038, 0.30,  'tex_barrel', 12, [0, 90, 0]);
  addBox('rifle__foregrip',  [ 0.36, 0, -0.07], [0.062, 0.054, 0.13], 'tex_tank', 0.010, [0, -8, 0]);

  // Holographic EOTech / ACOG Tactical Optic + Glowing Green Reticle Lens!
  addBox('rifle__optic',     [ 0.09, 0,  0.225],[0.15, 0.068, 0.092], 'tex_gunmetal', 0.010);
  addBox('rifle__optic_glow',[ 0.02, 0,  0.228],[0.02, 0.048, 0.052], 'mat_glow_optic', 0.003);

  // AN/PEQ Tactical Laser Module on Right Side Rail + Glowing Red Laser Emitter!
  addBox('rifle__peq',       [ 0.48, -0.055, 0.12], [0.13, 0.045, 0.048], 'tex_tank', 0.006);
  addCyl('rifle__laser_dot', [ 0.55, -0.058, 0.12], 0.014, 0.014, 0.02,   'mat_glow_laser', 8, [0, 90, 0]);

  // Heavy Fluted Steel Barrel + Gas Block + Front Sight Tower + Chunky Muzzle Brake (x = +0.60 .. +0.96)
  addCyl('rifle__barrel',    [ 0.74, 0,  0.105], 0.026, 0.024, 0.34, 'tex_barrel', 12, [0, 90, 0]);
  addBox('rifle__fsight',    [ 0.59, 0,  0.175], [0.045, 0.036, 0.095], 'tex_gunmetal', 0.005, [0, -12, 0]);
  addBox('rifle__muzzle',    [ 0.92, 0,  0.105], [0.095, 0.056, 0.056], 'tex_gunmetal', 0.008);

  const exp = await ba.export.glb({ path: `${outDir}/assault_rifle.glb` });
  out.push({ name: 'assault_rifle', tris: exp.triangles, bytes: exp.bytes });
}

// ============================================================================
// 2. DEMONIC MOLTEN OBSIDIAN HELL-CLEAVER GREAT-AXE (2.05m total length!)
// Origin (0,0,0) = Grip point inside Hellbrute's Right Clawed Fist!
// Shaft runs along Z (becomes +Y_unit vertical/upward in GLTF!), Blade faces +X (forward!).
// ============================================================================
clearAll();
{
  // Heavy forged-iron battleaxe haft + grip rings + brutal spiked pommel
  addCyl('axe__haft',        [0, 0,  0.34], 0.044, 0.052, 1.82, 'tex_gunmetal', 10);
  addCyl('axe__grip_ring1',  [0, 0, -0.14], 0.064, 0.064, 0.06, 'tex_ember', 10);
  addCyl('axe__grip_ring2',  [0, 0,  0.16], 0.064, 0.064, 0.06, 'tex_ember', 10);
  addCyl('axe__collar',      [0, 0,  0.76], 0.085, 0.065, 0.24, 'tex_ember', 10);
  addCyl('axe__pommel_sp',   [0, 0, -0.68], 0.075, 0.008, 0.26, 'tex_ember', 8, [180, 0, 0]);
  addCyl('axe__top_spike',   [0, 0,  1.36], 0.078, 0.008, 0.34, 'tex_ember', 8);

  // Massive Jagged Obsidian Iron Cleaver Body (x = -0.05 .. +0.56, z = +0.56 .. +1.28)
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

  // Rear Counter-Hook Demon Spike (x = -0.34 .. -0.02, z = +0.78 .. +1.10)
  addProfileSlab('axe__back_spike', [
    [-0.02, 0.82],
    [-0.24, 0.76],
    [-0.38, 0.94],
    [-0.18, 1.06],
    [-0.02, 1.04],
  ], 0.030, 'tex_ember', 0.010);

  // White-Hot / Molten Orange Glowing Magma Cutting Bevel & Rune Core protruding past leading edge!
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

  // Glowing Molten Rune Furnace Core in center of axe head!
  addBox('axe__rune_core', [0.14, 0, 0.92], [0.18, 0.088, 0.22], 'mat_glow_ember', 0.012, [0, 18, 0]);
  addBox('axe__guard',     [0.06, 0, 0.66], [0.28, 0.115, 0.09], 'tex_gunmetal', 0.012);

  const exp = await ba.export.glb({ path: `${outDir}/hell_cleaver.glb` });
  out.push({ name: 'hell_cleaver', tris: exp.triangles, bytes: exp.bytes });
}

return out;
