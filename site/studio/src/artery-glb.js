// Opens binary glTF files (.glb) for the rest of Artery. Games use loadModel (artery-model.js) for things and
// loadFigure (artery-figure.js) for people. Only `dressGlb` touches Three.js, so the rest runs in Node.

const COUNT = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const KIND = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const FULL = { 5120: 127, 5121: 255, 5122: 32767, 5123: 65535 };
const PLACE = { POSITION: 'position', NORMAL: 'normal', TANGENT: 'tangent', TEXCOORD_0: 'uv', COLOR_0: 'color', JOINTS_0: 'skinIndex', WEIGHTS_0: 'skinWeight' };

/** A whole-number value from a file as the fraction it stands for. Plain numbers come back as they are. */
export function fraction(array, normalized) {
  const full = { Int8Array: 127, Uint8Array: 255, Int16Array: 32767, Uint16Array: 65535 }[array.constructor.name];
  return normalized && full ? Float32Array.from(array, (x) => Math.max(-1, x / full)) : Float32Array.from(array);
}

/** Opens a file. `read(i)` gives a list of values as stored, and `numbers(i)` gives it as fractions. */
export function openGlb(buffer) {
  const view = new DataView(buffer);
  if (buffer.byteLength < 20 || view.getUint32(0, true) !== 0x46546c67) throw new Error('That is not a GLB model');
  const words = view.getUint32(12, true), gltf = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, words)));
  const start = 28 + words;
  for (const need of gltf.extensionsRequired || []) throw new Error(`This model needs ${need}, which isn't supported. Export it without that`);
  if ((gltf.images || []).some((i) => i.bufferView === undefined)) throw new Error('This model keeps its pictures in files beside it. Export it as one .glb');
  const part = (i) => {
    const v = gltf.bufferViews[i];
    return new Uint8Array(buffer, start + (v.byteOffset || 0), v.byteLength);
  };
  const read = (i) => {
    const a = gltf.accessors[i], v = gltf.bufferViews[a.bufferView];
    if (!v || a.sparse) throw new Error("This model stores values as changes to others, which isn't supported. Export it without sparse data");
    const size = COUNT[a.type], Kind = KIND[a.componentType];
    const wide = size * Kind.BYTES_PER_ELEMENT, stride = v.byteStride || wide, from = start + (v.byteOffset || 0) + (a.byteOffset || 0);
    const array = new Kind(a.count * size), to = new Uint8Array(array.buffer);
    if (stride === wide) to.set(new Uint8Array(buffer, from, to.length));
    else for (let k = 0; k < a.count; k++) to.set(new Uint8Array(buffer, from + k * stride, wide), k * wide);
    return { array, size, normalized: Boolean(a.normalized) && Boolean(FULL[a.componentType]) };
  };
  const numbers = (i) => { const { array, normalized } = read(i); return fraction(array, normalized); };
  return {
    gltf, read, numbers, nodes: gltf.nodes || [], materials: gltf.materials || [], textures: (gltf.textures || []).map((t) => t.source),
    images: (gltf.images || []).map((i) => ({ type: i.mimeType, bytes: part(i.bufferView) })),
    extras: gltf.scenes?.[gltf.scene ?? 0]?.extras || null,
  };
}

/** Everything in the file that's drawn: which node it hangs on, its values and its material. */
export function glbMeshes({ gltf, nodes, read }) {
  const meshes = [];
  nodes.forEach((n, at) => {
    if (n.mesh === undefined) return;
    for (const p of gltf.meshes[n.mesh].primitives) {
      if ((p.mode ?? 4) !== 4) throw new Error(`${n.name || 'This model'} is drawn with lines, dots or strips. Export it as plain triangles`);
      const attributes = {};
      for (const [key, i] of Object.entries(p.attributes)) if (PLACE[key]) attributes[PLACE[key]] = read(i);
      meshes.push({ name: n.name || gltf.meshes[n.mesh].name || 'body', node: at, skinned: n.skin !== undefined, attributes, index: p.indices === undefined ? null : read(p.indices).array, material: p.material ?? -1 });
    }
  });
  return meshes;
}

/** Which node each node hangs from, or -1. */
export function glbAbove(nodes) {
  const above = new Int16Array(nodes.length).fill(-1);
  nodes.forEach((n, i) => { for (const c of n.children || []) above[c] = i; });
  return above;
}

/** The moves in the file by name, as tracks a `Motion` can play. */
export function glbMoves({ gltf, numbers }) {
  const moves = new Map();
  for (const a of gltf.animations || []) {
    const tracks = [];
    let seconds = 0;
    for (const { sampler, target } of a.channels) {
      const s = a.samplers[sampler], what = { rotation: 1, translation: 0, scale: 2 }[target.path];
      if (what === undefined || target.node === undefined) continue;
      if (s.interpolation === 'CUBICSPLINE') throw new Error(`The move ${a.name} uses curves. Export it with plain, linear keys`);
      const times = numbers(s.input);
      seconds = Math.max(seconds, times[times.length - 1]);
      tracks.push({ node: target.node, what, times, values: numbers(s.output), stepped: s.interpolation === 'STEP' });
    }
    const about = a.extras || {};
    moves.set(a.name, { name: a.name, seconds, loop: about.loop ?? /loop|idle|walk|run/i.test(a.name), hits: about.hits || (about.hit > 0 ? [about.hit] : []), path: about.path || null, tracks });
  }
  return moves;
}

/** Makes the file's textures, materials and shapes for Three.js. `file` needs `images`, `textures`, `materials` and `meshes`. */
export async function dressGlb(T, file, { pixels = false } = {}) {
  const pictures = await Promise.all(file.images.map((i) => createImageBitmap(new Blob([i.bytes], { type: i.type }), { colorSpaceConversion: 'none' })));
  const texture = (info, colour) => {
    if (!info) return null;
    const t = new T.Texture(pictures[file.textures[info.index]]);
    t.flipY = false;
    t.wrapS = t.wrapT = T.RepeatWrapping;
    if (colour) t.colorSpace = T.SRGBColorSpace;
    if (pixels) t.magFilter = T.NearestFilter;
    else t.anisotropy = 4;
    t.needsUpdate = true;
    return t;
  };
  const paint = (m = {}, at = -1) => {
    const p = m.pbrMetallicRoughness || {}, c = p.baseColorFactor || [1, 1, 1, 1], rough = texture(p.metallicRoughnessTexture), on = file.meshes.filter((mesh) => mesh.material === at);
    const out = new T.MeshStandardMaterial({
      name: m.name || '', color: new T.Color(c[0], c[1], c[2]), map: texture(p.baseColorTexture, true), roughness: p.roughnessFactor ?? 1, metalness: p.metallicFactor ?? 1,
      roughnessMap: rough, metalnessMap: rough, normalMap: texture(m.normalTexture), emissiveMap: texture(m.emissiveTexture, true), vertexColors: on.length > 0 && on.every((mesh) => mesh.attributes.color),
      // A body that shows the inside of its clothes still casts shadows from the back, or it'd be speckled with its own. A cape or hair is open, and needs both sides
      side: m.doubleSided ? T.DoubleSide : T.FrontSide, shadowSide: m.doubleSided && m.name === 'body' ? T.BackSide : null,
      alphaTest: m.alphaMode === 'MASK' ? m.alphaCutoff ?? 0.5 : 0, transparent: m.alphaMode === 'BLEND', opacity: m.alphaMode === 'BLEND' ? c[3] : 1,
    });
    if (m.emissiveFactor) out.emissive.setRGB(...m.emissiveFactor);
    if (m.normalTexture?.scale !== undefined) out.normalScale.setScalar(m.normalTexture.scale);
    // Without tangents Three.js works out which way is up in the picture by itself, and for this kind of file it's the other way
    if (on.some((mesh) => !mesh.attributes.tangent)) out.normalScale.y *= -1;
    return out;
  };
  const materials = file.materials.map(paint), plain = paint();
  const shapes = file.meshes.map((m) => {
    const g = new T.BufferGeometry();
    for (const [name, a] of Object.entries(m.attributes)) g.setAttribute(name, new T.BufferAttribute(a.array, a.size, a.normalized));
    if (m.index) g.setIndex(new T.BufferAttribute(m.index, 1));
    if (!m.attributes.normal) g.computeVertexNormals();
    return g;
  });
  return {
    materials, plain, shapes,
    dispose() {
      for (const s of shapes) s.dispose();
      for (const m of [...materials, plain]) { for (const key of ['map', 'roughnessMap', 'normalMap', 'emissiveMap']) m[key]?.dispose(); m.dispose(); }
      for (const p of pictures) p.close();
    },
  };
}

/** Gets a file, or says plainly that it couldn't. */
export async function fetchGlb(url) {
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`Couldn't load ${url} (${answer.status})`);
  return answer.arrayBuffer();
}
