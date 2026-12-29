// Artery Engine — Monumental 360° Slice Worlds & 3D Look-Dev Hangar Stage (`environments.js`)
// Built procedurally at boot via Bloodlang `extrude_poly_3d` + `earcut_2d` and merged by material
// (`mergeByMaterial`) so entire 480m-diameter worlds render in 5–7 static WebGL2 draw calls.

export const SLICE_FIRE_LIGHTS = {
  0: [
    [-33.2, 5.10, -6.75],
    [-26.0, 5.85, -6.80],
    [-21.5, 6.20,  0.00],
    [-11.0, 5.85, -6.80],
    [  0.0, 4.40, -6.20],
    [ 11.0, 5.85, -6.80],
    [ 21.5, 5.15,  0.00],
    [ 33.6, 3.85,  0.00],
  ],
  1: [
    [-42.0, 3.80,  0.00],
    [-24.0, 3.40, -4.80],
    [-12.5, 1.15, -6.40],
    [ -2.4, 2.45, -2.90],
    [  5.4, 2.25,  2.70],
    [ 11.5, 1.15,  6.20],
    [ 24.0, 3.40,  4.80],
    [ 42.0, 3.80,  0.00],
  ],
};

export const SLICE_FIRE_COLS = {
  0: [
    [1.02, 0.78, 0.38],
    [1.02, 0.80, 0.42],
    [1.00, 0.76, 0.36],
    [1.02, 0.80, 0.42],
    [0.96, 0.54, 0.24],
    [1.06, 0.36, 0.12],
    [1.08, 0.34, 0.10],
    [1.12, 0.30, 0.08],
  ],
  1: [
    [1.00, 0.76, 0.38],
    [1.00, 0.78, 0.40],
    [1.06, 0.42, 0.12],
    [1.08, 0.40, 0.11],
    [1.08, 0.38, 0.10],
    [1.06, 0.42, 0.12],
    [1.04, 0.36, 0.10],
    [1.08, 0.32, 0.10],
  ],
};

// Deterministic Mulberry32 PRNG for reproducible rock/mesa/mountain silhouettes
function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generates a positive-shoelace (CCW in X/Z) jagged polygon ring around `(cx, cz)`.
 * Note: In (X, Z) shoelace `sum(x_i * z_{i+1} - x_{i+1} * z_i)`, angle `a` increasing `0 -> 2π`
 * with `x = cx + r*cos(a), z = cz + r*sin(a)` yields positive signed area `> 0`!
 */
export function ringPoly(cx, cz, rx, rz, n, jitter = 0.16, seed = 1, rotOffset = 0) {
  const rng = makeRng(seed);
  const pts = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const a = rotOffset + (i / n) * Math.PI * 2;
    const radScale = 1.0 + (rng() * 2.0 - 1.0) * jitter;
    pts[i * 2]     = cx + Math.cos(a) * rx * radScale;
    pts[i * 2 + 1] = cz + Math.sin(a) * rz * radScale;
  }
  return pts;
}

function rectPoly(x0, z0, x1, z1) {
  return [x0, z0, x1, z0, x1, z1, x0, z1];
}

/**
 * Merges static RigGroups sharing `(mat, castShadow, baseCol)` into a single contiguous VAO group
 * to cut static environment draw calls from 90+ down to ~6!
 */
export function mergeByMaterial(groups) {
  const buckets = new Map();
  for (const g of groups) {
    if (!g || !g.vertexCount) continue;
    const cast = g.castShadow !== false;
    const bc = g.baseCol || [0.75, 0.75, 0.75, 1];
    const key = `${g.mat}|${cast ? 1 : 0}|${bc[0].toFixed(2)},${bc[1].toFixed(2)},${bc[2].toFixed(2)}`;
    let b = buckets.get(key);
    if (!b) {
      b = { mat: g.mat, baseCol: bc, castShadow: cast, items: [], totalVerts: 0 };
      buckets.set(key, b);
    }
    b.items.push(g);
    b.totalVerts += g.vertexCount;
  }

  const merged = [];
  for (const b of buckets.values()) {
    const positions = new Float32Array(b.totalVerts * 3);
    const normals   = new Float32Array(b.totalVerts * 3);
    const uvs       = new Float32Array(b.totalVerts * 2);
    let vo = 0;
    for (const g of b.items) {
      positions.set(g.positions, vo * 3);
      normals.set(g.normals, vo * 3);
      uvs.set(g.uvs, vo * 2);
      vo += g.vertexCount;
    }
    merged.push({
      bone: 'root',
      mat: b.mat,
      baseCol: b.baseCol,
      castShadow: b.castShadow,
      positions,
      normals,
      uvs,
      vertexCount: b.totalVerts,
      triangles: b.totalVerts / 3,
    });
  }
  return merged;
}

/**
 * Lathes a 2D revolution profile `[[r0, y0], [r1, y1], ...]` around the Y axis (`segments` slices).
 * `inward = true` flips normals & winding inward (for enclosed studio cyclorama walls/domes!).
 */
export function latheGroup(profile, segments, mat, baseCol, uvScale = 0.12, inward = false, castShadow = false) {
  const rings = profile.length - 1;
  const totalVerts = rings * segments * 6;
  const positions = new Float32Array(totalVerts * 3);
  const normals   = new Float32Array(totalVerts * 3);
  const uvs       = new Float32Array(totalVerts * 2);
  let vi = 0;
  let arcAcc = 0;

  for (let p = 0; p < rings; p++) {
    const [r0, y0] = profile[p];
    const [r1, y1] = profile[p + 1];
    const dr = r1 - r0, dy = y1 - y0;
    const segLen = Math.hypot(dr, dy) || 1;
    // Tangent along profile is (dr, dy); outward radial/Y normal for increasing-y wall is (dy, -dr) or (-dy, dr)
    // Check: floor (r: 0 -> 10, y: 0 -> 0) => dr > 0, dy = 0. Interior UP normal (+Y) has ny = +dr > 0!
    // Wall (r: 14 -> 14, y: 3 -> 14) => dr = 0, dy > 0. Interior INWARD normal (-R) has nr = -dy < 0!
    const sign = inward ? 1 : -1;
    const nrProfile = (-dy / segLen) * sign;
    const nyProfile = ( dr / segLen) * sign;
    const v0 = arcAcc * uvScale;
    const v1 = (arcAcc + segLen) * uvScale;
    arcAcc += segLen;

    for (let s = 0; s < segments; s++) {
      const a0 = (s / segments) * Math.PI * 2;
      const a1 = ((s + 1) / segments) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0);
      const c1 = Math.cos(a1), s1 = Math.sin(a1);

      const p00 = [r0 * c0, y0, r0 * s0], n00 = [nrProfile * c0, nyProfile, nrProfile * s0], u00 = [a0 * r1 * 0.08, v0];
      const p10 = [r0 * c1, y0, r0 * s1], n10 = [nrProfile * c1, nyProfile, nrProfile * s1], u10 = [a1 * r1 * 0.08, v0];
      const p01 = [r1 * c0, y1, r1 * s0], n01 = [nrProfile * c0, nyProfile, nrProfile * s0], u01 = [a0 * r1 * 0.08, v1];
      const p11 = [r1 * c1, y1, r1 * s1], n11 = [nrProfile * c1, nyProfile, nrProfile * s1], u11 = [a1 * r1 * 0.08, v1];

      // Check winding for inward floor (r0 < r1, y=0, normal +Y):
      // Cross(p01 - p00, p11 - p00) at a0=0, a1>0: (dr, 0, 0) x (r1*c1-r0, 0, r1*s1) = (0, -dr*r1*s1, 0) (-Y).
      // So for +Y (inward=true), order is (p00, p11, p01) and (p00, p10, p11)!
      const quad = inward
        ? [[p00,n00,u00], [p11,n11,u11], [p01,n01,u01], [p00,n00,u00], [p10,n10,u10], [p11,n11,u11]]
        : [[p00,n00,u00], [p01,n01,u01], [p11,n11,u11], [p00,n00,u00], [p11,n11,u11], [p10,n10,u10]];

      for (const [pt, nm, uv] of quad) {
        positions[vi * 3]     = pt[0];
        positions[vi * 3 + 1] = pt[1];
        positions[vi * 3 + 2] = pt[2];
        const nl = Math.hypot(nm[0], nm[1], nm[2]) || 1;
        normals[vi * 3]       = nm[0] / nl;
        normals[vi * 3 + 1]   = nm[1] / nl;
        normals[vi * 3 + 2]   = nm[2] / nl;
        uvs[vi * 2]           = uv[0];
        uvs[vi * 2 + 1]       = uv[1];
        vi++;
      }
    }
  }

  return {
    bone: 'root',
    mat,
    baseCol,
    castShadow,
    positions,
    normals,
    uvs,
    vertexCount: vi,
    triangles: vi / 3,
  };
}

function addStackedMesa(out, blood, cx, cz, rx, rz, yBase, tiers, mat, baseCol, seed, castShadow = false) {
  let curY = yBase;
  for (let t = 0; t < tiers.length; t++) {
    const [h, inset] = tiers[t];
    const poly = ringPoly(cx, cz, rx * inset, rz * inset, 9, 0.17, seed + t * 37, t * 0.28);
    out.push(blood.extrudePolygonGroup(poly, curY - 0.3, curY + h, 0.06, mat, baseCol, { castShadow }));
    curY += h * 0.86;
  }
}

function addShared360Horizon(out, blood, floorY, seedBase = 1000) {
  const rng = makeRng(seedBase);
  // 1. 255m-radius outer volcanic basin ground disc (eliminates all below-horizon sky void!)
  const basinPoly = ringPoly(0, 0, 255, 255, 28, 0.03, seedBase + 1);
  out.push(blood.extrudePolygonGroup(basinPoly, floorY - 4.0, floorY, 0.025, 'env_basalt', [0.22, 0.21, 0.23, 1], { castShadow: false }));

  // 2. 16 mid-ground stepped basalt mesas (radius 76..136m — well outside max camera orbit!)
  const mesaCount = 16;
  for (let i = 0; i < mesaCount; i++) {
    const ang = (i / mesaCount) * Math.PI * 2 + (rng() - 0.5) * 0.18;
    // Keep narrow sightline channels slightly lower along direct Z=+90 camera side, taller elsewhere
    const dist = 80 + rng() * 52;
    const cx = Math.cos(ang) * dist;
    const cz = Math.sin(ang) * dist;
    // Avoid overlapping Slice 01/02 extended east-west highway/fortress corridor (`|z| < 26, |x| < 88`)
    if (Math.abs(cz) < 28 && Math.abs(cx) < 92) continue;
    const southAtten = cz > 35 ? 0.58 : 1.0;
    const h1 = (6.5 + rng() * 8.0) * southAtten;
    const h2 = (5.5 + rng() * 7.5) * southAtten;
    const h3 = (4.0 + rng() * 6.0) * southAtten;
    const rx = 11 + rng() * 11;
    const rz = 10 + rng() * 10;
    addStackedMesa(
      out,
      blood,
      cx,
      cz,
      rx,
      rz,
      floorY - 0.2,
      [[h1, 1.0], [h2, 0.74], [h3, 0.48]],
      i % 3 === 0 ? 'env_obsidian' : 'env_cliff',
      i % 3 === 0 ? [0.28, 0.23, 0.24, 1] : [0.34, 0.32, 0.34, 1],
      seedBase + 100 + i * 19,
      false,
    );
  }

  // 3. Dual 360° Horizon Mountain Massif Rings (r = 166m and r = 216m, overlapping peaks 26..58m tall)
  for (let ring = 0; ring < 2; ring++) {
    const nPeaks = ring === 0 ? 18 : 22;
    const baseR = ring === 0 ? 166 : 214;
    const col = ring === 0 ? [0.26, 0.24, 0.27, 1] : [0.21, 0.20, 0.24, 1];
    for (let i = 0; i < nPeaks; i++) {
      const a = ((i + ring * 0.5) / nPeaks) * Math.PI * 2;
      const r = baseR + (rng() - 0.5) * 14;
      const cx = Math.cos(a) * r;
      const cz = Math.sin(a) * r;
      const peakScale = cz > 80 ? 0.68 : 1.0;
      const hBase = (16 + rng() * 16 + ring * 8) * peakScale;
      const hTop  = (11 + rng() * 14 + ring * 6) * peakScale;
      const w = 24 + rng() * 14 + ring * 8;
      addStackedMesa(
        out,
        blood,
        cx,
        cz,
        w,
        w * 0.78,
        floorY - 0.5,
        [[hBase, 1.0], [hTop, 0.58]],
        'env_horizon',
        col,
        seedBase + 500 + ring * 200 + i * 13,
        false,
      );
    }
  }
}

/**
 * Builds the Slice 01 ("Sector 04 Overpass") 360° volcanic gorge floor, lava fissure river,
 * pier rubble collars, and East/West fortress cliff approaches (merged with `bridgeGrps`).
 */
export function buildOverpassEnv(blood, bridgeGrps = []) {
  const groups = [...bridgeGrps];
  const floorY = -14.0;

  addShared360Horizon(groups, blood, floorY, 4100);

  // Molten lava river & dark cooled basalt riverbanks winding through the gorge beneath the viaduct
  const lavaPts = [
    2.2, -190,  11.5, -190,  13.2, -90,  9.8, -25,
    11.4,  30,  14.0,  95,   11.8, 190,  2.8, 190,
    4.6,   95,   2.2,  30,    1.2, -25,  3.8, -90,
  ];
  groups.push(blood.extrudePolygonGroup(lavaPts, floorY - 0.5, floorY + 0.22, 0.05, 'mat_glow_ember', [0.96, 0.32, 0.07, 1], { castShadow: false }));

  // Basalt pier footings & rubble collars around bridge piers (-12, 0, +12) and fortress piers (±34.2)
  for (const [px, rx, rz, h1, seed] of [
    [-34.2, 16.5, 16.5, 2.85, 71],
    [-12.0,  5.3,  8.4, 2.45, 72],
    [  0.0,  5.6,  8.6, 2.75, 73],
    [ 12.0,  5.3,  8.4, 2.52, 74],
    [ 34.2, 17.5, 17.5, 2.95, 75],
  ]) {
    addStackedMesa(groups, blood, px, 0, rx, rz, floorY, [[h1, 1.0], [2.2, 0.72]], 'env_cliff', [0.32, 0.30, 0.32, 1], seed, false);
  }

  // West Military Cliff Headland (-X behind Barracks at -34.2) + Armored Supply Highway Extension
  groups.push(blood.extrudePolygonGroup(rectPoly(-135, -34, -44, 34), floorY, -0.35, 0.06, 'env_cliff', [0.36, 0.36, 0.38, 1], { castShadow: true }));
  groups.push(blood.extrudePolygonGroup(rectPoly(-130, -8.5, -42, 8.5), -0.45, -0.04, 0.08, 'tex_road', [0.76, 0.78, 0.82, 1], { castShadow: false }));
  addStackedMesa(groups, blood, -84, -52, 34, 24, floorY, [[16.0, 1.0], [9.5, 0.68]], 'env_cliff', [0.35, 0.35, 0.37, 1], 91, false);
  addStackedMesa(groups, blood, -86,  52, 32, 22, floorY, [[14.5, 1.0], [7.5, 0.66]], 'env_cliff', [0.35, 0.35, 0.37, 1], 95, false);

  // East Hell-Breach Obsidian Caldera Cliff (+X behind Demon Castle at +34.2)
  groups.push(blood.extrudePolygonGroup(rectPoly(44, -36, 138, 36), floorY, -0.25, 0.06, 'env_obsidian', [0.28, 0.22, 0.23, 1], { castShadow: true }));
  addStackedMesa(groups, blood, 86, -48, 34, 25, floorY, [[19.0, 1.0], [13.0, 0.68], [8.0, 0.44]], 'env_obsidian', [0.30, 0.22, 0.23, 1], 111, false);
  addStackedMesa(groups, blood, 88,  48, 32, 24, floorY, [[17.0, 1.0], [10.0, 0.66]], 'env_obsidian', [0.30, 0.22, 0.23, 1], 117, false);

  // Ruined Parallel Sister Interstate Viaduct across the Misty North Gorge (`z = -43m`, shattered center span!)
  for (const rpx of [-28.0, -13.0, 12.0, 28.0]) {
    groups.push(blood.extrudePolygonGroup(rectPoly(rpx - 1.8, -47.4, rpx + 1.8, -38.6), floorY + 0.12, -1.70, 0.14, 'env_concrete', [0.46, 0.47, 0.50, 1], { castShadow: false }));
    groups.push(blood.extrudePolygonGroup(rectPoly(rpx - 2.2, -47.8, rpx + 2.2, -38.2), -1.70, -0.95, 0.18, 'env_hangar_rib', [0.26, 0.29, 0.34, 1], { castShadow: false }));
  }
  groups.push(blood.extrudePolygonGroup(rectPoly(-43.5, -47.6, -11.2, -38.4), -0.95, -0.05, 0.12, 'env_concrete', [0.50, 0.51, 0.54, 1], { castShadow: false }));
  groups.push(blood.extrudePolygonGroup(rectPoly( 10.2, -47.6,  43.5, -38.4), -0.95, -0.05, 0.12, 'env_concrete', [0.48, 0.46, 0.48, 1], { castShadow: false }));
  groups.push(blood.extrudePolygonGroup(rectPoly(-11.2, -41.5,  -6.8, -41.0), -0.82, -0.40, 0.22, 'env_hangar_rib', [0.24, 0.27, 0.32, 1], { castShadow: false }));
  groups.push(blood.extrudePolygonGroup(rectPoly(  6.2, -45.0,  10.2, -44.5), -0.82, -0.40, 0.22, 'env_hangar_rib', [0.24, 0.27, 0.32, 1], { castShadow: false }));

  return mergeByMaterial(groups);
}

/**
 * Builds Slice 02 ("Iron Canyon Blitz") — 130m armored canyon highway, 4-tier North basalt cliffs,
 * sightline-friendly 3-tier South canyon rim, fortified West/East mountain tunnel portals,
 * sculpted 3-tier volcanic fire vents & steel oil drums matching Blood's exact emitter coordinates,
 * and a full 360° volcanic mesa + mountain horizon!
 */
export function buildCanyonEnv(blood) {
  const groups = [];
  addShared360Horizon(groups, blood, -0.14, 8200);

  // 1. 124m Armored Canyon Highway Deck (x = -62..+62, z = -7.5..+7.5, y = 0.0) + Concrete Curbs
  groups.push(blood.extrudePolygonGroup(rectPoly(-62, -7.5, 62, 7.5), -0.60, 0.0, 0.09, 'tex_road', [0.80, 0.82, 0.85, 1], { castShadow: false }));
  groups.push(blood.extrudePolygonGroup(rectPoly(-56, -8.15, 56, -7.32), -0.2, 0.34, 0.22, 'env_concrete', [0.56, 0.57, 0.59, 1], { castShadow: true }));
  groups.push(blood.extrudePolygonGroup(rectPoly(-56,  7.32, 56,  8.15), -0.2, 0.34, 0.22, 'env_concrete', [0.56, 0.57, 0.59, 1], { castShadow: true }));

  // 2. 4-Tier Stepped North Volcanic Basalt Cliff Massif (z < -7.4, stepping 5.2m -> 9.8m -> 15.8m -> 23.5m)
  const northT1 = [
    -64, -13.5,  -42, -12.2,  -22, -11.4,  -9, -11.8,  -2.2, -8.4,
      5, -11.2,   13,  -8.3,   24, -11.6,  42, -12.4,   64, -13.5,
     64,  -7.4,  -64,  -7.4,
  ];
  const northT2 = [
    -66, -20.5,  -36, -18.5,  -14, -16.8,   4, -18.2,   22, -16.5,  46, -19.2,  66, -20.5,
     66, -10.8,  -66, -10.8,
  ];
  const northT3 = [
    -70, -30.0,  -34, -27.5,   -6, -25.0,  18, -28.2,   48, -26.8,  70, -30.0,
     70, -16.8,  -70, -16.8,
  ];
  const northT4 = [
    -74, -44.0,  -28, -41.0,    8, -38.5,  38, -42.0,   74, -44.0,
     74, -25.5,  -74, -25.5,
  ];
  groups.push(blood.extrudePolygonGroup(northT1, -0.4,  5.2, 0.14, 'env_cliff',    [0.42, 0.39, 0.41, 1], { castShadow: true }));
  groups.push(blood.extrudePolygonGroup(northT2,  4.8,  9.8, 0.11, 'env_cliff',    [0.37, 0.34, 0.36, 1], { castShadow: true }));
  groups.push(blood.extrudePolygonGroup(northT3,  9.4, 15.8, 0.08, 'env_obsidian', [0.31, 0.27, 0.29, 1], { castShadow: false }));
  groups.push(blood.extrudePolygonGroup(northT4, 15.2, 23.5, 0.06, 'env_obsidian', [0.27, 0.23, 0.26, 1], { castShadow: false }));

  // 3. 3-Tier Low South Canyon Rim (z > +7.4, heights 1.40m -> 2.65m -> 4.10m so chase camera has crystal sightlines)
  const southT1 = [
    -64,  7.4,   64,  7.4,   64, 11.2,   38, 10.2,   14,  8.5,
      3, 10.6,   -6,  8.3,  -16, 10.8,  -38,  9.8,  -64, 11.2,
  ];
  const southT2 = [
    -66, 10.4,   66, 10.4,   66, 16.2,   26, 14.8,   -8, 15.6,  -38, 14.4,  -66, 16.2,
  ];
  const southT3 = [
    -68, 15.2,   68, 15.2,   68, 23.0,   18, 21.0,  -24, 22.4,  -68, 23.0,
  ];
  groups.push(blood.extrudePolygonGroup(southT1, -0.4, 1.40, 0.15, 'env_cliff', [0.42, 0.39, 0.41, 1], { castShadow: true }));
  groups.push(blood.extrudePolygonGroup(southT2,  1.2, 2.65, 0.12, 'env_cliff', [0.36, 0.33, 0.35, 1], { castShadow: false }));
  groups.push(blood.extrudePolygonGroup(southT3,  2.4, 4.10, 0.09, 'env_basalt',[0.30, 0.28, 0.30, 1], { castShadow: false }));

  // 4. Fortified West (-X) & East (+X) Armored Mountain Tunnel Portals (x = ±24 .. ±54, stepped non-coplanar faces!)
  for (const sgn of [-1, 1]) {
    const xIn = sgn * 25.8, xOut = sgn * 54.0;
    const xLo = Math.min(xIn, xOut), xHi = Math.max(xIn, xOut);
    // North & South reinforced tunnel portal buttresses
    groups.push(blood.extrudePolygonGroup(rectPoly(xLo, -15.5, xHi, -7.25), -0.3, 10.75, 0.14, 'env_concrete', [0.44, 0.45, 0.48, 1], { castShadow: true }));
    groups.push(blood.extrudePolygonGroup(rectPoly(xLo,  7.25, xHi, 15.5),  -0.3, 10.75, 0.14, 'env_concrete', [0.44, 0.45, 0.48, 1], { castShadow: true }));
    // Overhanging armored tunnel lintel + mountain rock cap (proud 0.6m brow + bottomCap: true!)
    const lLo = Math.min(sgn * 25.2, sgn * 54.3), lHi = Math.max(sgn * 25.2, sgn * 54.3);
    groups.push(blood.extrudePolygonGroup(rectPoly(lLo, -15.2, lHi, 15.2), 6.2, 11.2, 0.12, 'env_concrete', [0.40, 0.42, 0.45, 1], { bottomCap: true, castShadow: true }));
    groups.push(blood.extrudePolygonGroup(rectPoly(lLo - 1.5, -18.0, lHi + 1.5, 18.0), 11.0, 16.5, 0.08, 'env_obsidian', [0.30, 0.27, 0.29, 1], { castShadow: false }));
    // Stepped portal arch pillars (`y = 0..5.80`) & proud brass hazard header (`y = 5.82..6.80`) at tunnel mouth
    const cLo = Math.min(sgn * 24.0, sgn * 25.76), cHi = Math.max(sgn * 24.0, sgn * 25.76);
    groups.push(blood.extrudePolygonGroup(rectPoly(cLo, -8.75, cHi, -7.05), 0.0, 5.80, 0.2, 'tex_gunmetal', [0.24, 0.27, 0.31, 1], { castShadow: true }));
    groups.push(blood.extrudePolygonGroup(rectPoly(cLo,  7.05, cHi,  8.75), 0.0, 5.80, 0.2, 'tex_gunmetal', [0.24, 0.27, 0.31, 1], { castShadow: true }));
    const hLo = Math.min(sgn * 23.85, sgn * 25.72), hHi = Math.max(sgn * 23.85, sgn * 25.72);
    groups.push(blood.extrudePolygonGroup(rectPoly(hLo, -8.95, hHi,  8.95), 5.82, 6.80, 0.2, 'tex_gold',     [0.86, 0.68, 0.24, 1], { bottomCap: true, castShadow: true }));
    // Deep pitch-dark tunnel shadow bulkhead at `x = ±49m` so tunnel reads infinitely deep
    const bLo = Math.min(sgn * 48.0, sgn * 53.5), bHi = Math.max(sgn * 48.0, sgn * 53.5);
    groups.push(blood.extrudePolygonGroup(rectPoly(bLo, -7.20, bHi, 7.20), -0.1, 6.15, 0.1, 'env_void', [0.03, 0.03, 0.04, 1], { castShadow: false }));
  }

  // 5. Sculpted 3-Tier Volcanic Hell-Fumaroles at Blood's exact emitter coords: (-2.4, 2.35, -2.9) & (5.4, 2.15, 2.7)
  //    Replaces the raw brown cube with jagged tapered obsidian vents + glowing molten magma throats!
  for (const [vx, vz, topY, seed] of [
    [-2.4, -2.9, 2.32, 301],
    [ 5.4,  2.7, 2.12, 409],
  ]) {
    const p1 = ringPoly(vx, vz, 1.55, 1.42, 10, 0.16, seed, 0.1);
    const p2 = ringPoly(vx, vz, 1.12, 1.04, 10, 0.14, seed + 11, 0.35);
    const p3 = ringPoly(vx, vz, 0.78, 0.74, 10, 0.10, seed + 23, 0.6);
    const magma = ringPoly(vx, vz, 0.54, 0.52, 10, 0.06, seed + 31, 0.2);
    groups.push(blood.extrudePolygonGroup(p1, -0.1, topY * 0.44, 0.28, 'env_obsidian', [0.30, 0.23, 0.22, 1], { castShadow: true }));
    groups.push(blood.extrudePolygonGroup(p2, topY * 0.38, topY * 0.78, 0.30, 'tex_ember', [0.48, 0.35, 0.32, 1], { castShadow: true }));
    groups.push(blood.extrudePolygonGroup(p3, topY * 0.72, topY, 0.32, 'tex_ember', [0.54, 0.38, 0.34, 1], { castShadow: true }));
    groups.push(blood.extrudePolygonGroup(magma, topY - 0.08, topY + 0.05, 0.40, 'mat_glow_ember', [0.98, 0.34, 0.08, 1], { castShadow: false }));
  }

  // 6. Scorched 55-Gallon Steel Oil Drums & Tactical Concrete Cover at Blood's barrel-fire emitters: (-12.5, -6.4) & (11.5, 6.2)
  for (const [dx, dz, seed] of [
    [-12.5, -6.4, 501],
    [ 11.5,  6.2, 607],
  ]) {
    const drum = ringPoly(dx, dz, 0.44, 0.44, 12, 0.0, seed);
    const rim  = ringPoly(dx, dz, 0.47, 0.47, 12, 0.0, seed + 1);
    const coal = ringPoly(dx, dz, 0.37, 0.37, 10, 0.04, seed + 2);
    groups.push(blood.extrudePolygonGroup(drum, 0.0, 1.06, 0.45, 'tex_gunmetal', [0.22, 0.24, 0.27, 1], { castShadow: true }));
    groups.push(blood.extrudePolygonGroup(rim,  0.50, 0.56, 0.45, 'tex_barrel',   [0.42, 0.46, 0.50, 1], { castShadow: false }));
    groups.push(blood.extrudePolygonGroup(coal, 1.02, 1.10, 0.50, 'mat_glow_ember',[0.98, 0.36, 0.08, 1], { castShadow: false }));
    // Flanking concrete barricade slab beside drum
    const sgn = dz < 0 ? 1 : -1;
    groups.push(blood.extrudePolygonGroup(rectPoly(dx - 2.4, dz - 0.35 * sgn, dx - 0.7, dz + 0.42 * sgn), 0.0, 0.92, 0.32, 'env_concrete', [0.54, 0.55, 0.58, 1], { castShadow: true }));
  }

  // 7. 3D Elevated Tactical Gunnery Causeway Ramp matching `nav_add_ramp(-9.5, -6.2, -0.8, 2.5, 3.3, 6.6, 0.72)`!
  groups.push(buildCausewayRampGroup(-9.5, -6.2, -0.8, 2.5, 3.3, 6.6, -0.12, 0.72, 'env_concrete', [0.50, 0.52, 0.56, 1]));

  return mergeByMaterial(groups);
}

function buildCausewayRampGroup(x0, x1, x2, x3, z0, z1, yBot, yTop, mat, baseCol) {
  const pos = [];
  const nrm = [];
  const uvs = [];
  const addQuad = (a, b, c, d, uvS = 0.22) => {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const nl = Math.hypot(nx, ny, nz) || 1;
    nx /= nl; ny /= nl; nz /= nl;
    for (const p of [a, b, c, a, c, d]) {
      pos.push(p[0], p[1], p[2]);
      nrm.push(nx, ny, nz);
      if (Math.abs(ny) > 0.65) uvs.push(p[0] * uvS, p[2] * uvS);
      else uvs.push((p[0] + p[2]) * uvS, p[1] * uvS);
    }
  };
  // Top deck + west/east driveable slopes (+Y outward CCW)
  addQuad([x0, 0.0, z1], [x1, yTop, z1], [x1, yTop, z0], [x0, 0.0, z0]);
  addQuad([x1, yTop, z1], [x2, yTop, z1], [x2, yTop, z0], [x1, yTop, z0]);
  addQuad([x2, yTop, z1], [x3, 0.0, z1], [x3, 0.0, z0], [x2, yTop, z0]);
  // South (+Z) and North (-Z) retaining walls (submerged yBot = -0.12 -> zero coplanar floor overlap!)
  const prof = [[x0, 0.0], [x1, yTop], [x2, yTop], [x3, 0.0]];
  for (let i = 0; i < prof.length - 1; i++) {
    const [xa, ya] = prof[i], [xb, yb] = prof[i + 1];
    addQuad([xa, yBot, z1], [xb, yBot, z1], [xb, yb, z1], [xa, ya, z1]);
    addQuad([xb, yBot, z0], [xa, yBot, z0], [xa, ya, z0], [xb, yb, z0]);
  }
  return {
    bone: 'root',
    mat,
    baseCol,
    castShadow: true,
    positions: new Float32Array(pos),
    normals: new Float32Array(nrm),
    uvs: new Float32Array(uvs),
    vertexCount: pos.length / 3,
    triangles: pos.length / 9,
  };
}

/**
 * Builds the clean UE5 / Marmoset-style **Look-Dev Studio Floor & Smooth 64-Segment Machined Turntable Plinth**:
 *   - ZERO floating background pillars, ZERO faceted cyclorama polygon bands, ZERO medieval cobblestone textures!
 *   - `floor`: flat `r = 72m` shadow-catching studio floor disc at `y = -0.088m` (shaded with anti-aliased `fwidth()`
 *     metric grid, soft overhead studio spotlight pool, 2048x2048 PCF shadow, and exact radial dissolve into the
 *     ray-space studio dome!)
 *   - `plinth`: sleek 64-segment smooth-normal machined dark-graphite turntable disc (`r = 2.40m` top deck at exact
 *     `y = 0.000m`, chamfered brushed-titanium bezel down to `y = -0.088m`) rotating in lockstep with the inspected model!
 */
export function buildLookdevStage() {
  // 1. Flat 48-segment infinite studio floor disc (`y = -0.088m`, `r = 72m`, +Y normal, CCW outward winding)
  const floorSegs = 48;
  const floorR = 72.0;
  const floorY = -0.088;
  const fPos = new Float32Array(floorSegs * 3 * 3);
  const fNrm = new Float32Array(floorSegs * 3 * 3);
  const fUvs = new Float32Array(floorSegs * 3 * 2);
  let fv = 0;
  for (let s = 0; s < floorSegs; s++) {
    const a0 = (s / floorSegs) * Math.PI * 2;
    const a1 = ((s + 1) / floorSegs) * Math.PI * 2;
    // Outward +Y CCW order: center -> a1 -> a0 (`(p1 - p0) x (p2 - p0) = (0, +r^2*sin(da), 0)`)
    const tri = [
      [0, floorY, 0],
      [Math.cos(a1) * floorR, floorY, Math.sin(a1) * floorR],
      [Math.cos(a0) * floorR, floorY, Math.sin(a0) * floorR],
    ];
    for (const p of tri) {
      fPos[fv * 3]     = p[0];
      fPos[fv * 3 + 1] = p[1];
      fPos[fv * 3 + 2] = p[2];
      fNrm[fv * 3]     = 0;
      fNrm[fv * 3 + 1] = 1;
      fNrm[fv * 3 + 2] = 0;
      fUvs[fv * 2]     = p[0] * 0.5;
      fUvs[fv * 2 + 1] = p[2] * 0.5;
      fv++;
    }
  }
  const floor = [{
    bone: 'root',
    mat: 'studio_floor',
    baseCol: [0.08, 0.10, 0.14, 1],
    castShadow: false,
    positions: fPos,
    normals: fNrm,
    uvs: fUvs,
    vertexCount: fv,
    triangles: fv / 3,
  }];

  // 2. Smooth-Normal 64-Segment Machined Turntable Plinth (`y = 0.000m` flat deck -> chamfered titanium bezel -> `y = -0.088m`)
  //    Each ring entry is `[radius, y, nr, ny]` so radial normals interpolate smoothly around all 64 segments!
  const segs = 64;
  const rings = [
    // Flat anodized top deck (`y = 0.000m`, pure +Y normal)
    [[0.00,  0.000, 0.00, 1.00], [2.40,  0.000, 0.00, 1.00]],
    // Upper precision chamfer (`r = 2.40 -> 2.49`, `y = 0.000 -> -0.026`, smooth bevel normal)
    [[2.40,  0.000, 0.28, 0.96], [2.49, -0.026, 0.58, 0.81]],
    // Machined step shoulder (`r = 2.49 -> 2.57`, `y = -0.026 -> -0.032`)
    [[2.49, -0.026, 0.22, 0.97], [2.57, -0.032, 0.35, 0.94]],
    // Brushed dark-titanium outer skirt (`r = 2.57 -> 2.63`, `y = -0.032 -> -0.088`)
    [[2.57, -0.032, 0.84, 0.54], [2.63, -0.088, 0.94, 0.34]],
  ];

  const totalVerts = rings.length * segs * 6;
  const pPos = new Float32Array(totalVerts * 3);
  const pNrm = new Float32Array(totalVerts * 3);
  const pUvs = new Float32Array(totalVerts * 2);
  let pv = 0;

  for (const [[r0, y0, nr0, ny0], [r1, y1, nr1, ny1]] of rings) {
    for (let s = 0; s < segs; s++) {
      const a0 = (s / segs) * Math.PI * 2;
      const a1 = ((s + 1) / segs) * Math.PI * 2;
      const c0 = Math.cos(a0), s0 = Math.sin(a0);
      const c1 = Math.cos(a1), s1 = Math.sin(a1);

      const v00 = [r0 * c0, y0, r0 * s0, nr0 * c0, ny0, nr0 * s0];
      const v10 = [r0 * c1, y0, r0 * s1, nr0 * c1, ny0, nr0 * s1];
      const v01 = [r1 * c0, y1, r1 * s0, nr1 * c0, ny1, nr1 * s0];
      const v11 = [r1 * c1, y1, r1 * s1, nr1 * c1, ny1, nr1 * s1];

      // Outward (+Y / +R) CCW winding: (v00, v11, v01) and (v00, v10, v11)
      for (const v of [v00, v11, v01, v00, v10, v11]) {
        pPos[pv * 3]     = v[0];
        pPos[pv * 3 + 1] = v[1];
        pPos[pv * 3 + 2] = v[2];
        const nl = Math.hypot(v[3], v[4], v[5]) || 1;
        pNrm[pv * 3]     = v[3] / nl;
        pNrm[pv * 3 + 1] = v[4] / nl;
        pNrm[pv * 3 + 2] = v[5] / nl;
        pUvs[pv * 2]     = v[0] * 0.25 + 0.5;
        pUvs[pv * 2 + 1] = v[2] * 0.25 + 0.5;
        pv++;
      }
    }
  }

  const plinth = [{
    bone: 'root',
    mat: 'studio_plinth',
    baseCol: [0.11, 0.14, 0.18, 1],
    castShadow: false,
    positions: pPos,
    normals: pNrm,
    uvs: pUvs,
    vertexCount: pv,
    triangles: pv / 3,
  }];

  return { floor, plinth };
}
