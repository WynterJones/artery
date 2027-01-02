// What a shot does to the thing it hit: a mark that stays, and bits that fly off. For Three.js games.
// Pass the game's own Three namespace, and give hit() whatever artery-space.js sweep() returned.
//
//   const marks = impactMarks(T, scene);
//   const at = space.sweep(muzzle, end);
//   if (at?.normal) marks.hit(at);
//   ...each frame: marks.step(dt);
//
// A fixed number of marks and bits, made once. The oldest mark goes when a new one needs its place.
// They're unlit by default. In a dark scene pass your own `material`, anything that takes instance colours.

// Colours of the hole, its chipped rim, and the bits that fly
export const IMPACT_LOOKS = Object.freeze({
  default: { hole: 0x17130f, rim: 0xb7aa97, bits: 0xcabda8, size: 0.09, count: 7 },
  brick: { hole: 0x24110c, rim: 0xc98668, bits: 0xb8694c, size: 0.12, count: 9 },
  concrete: { hole: 0x1b1b1d, rim: 0xc9c7c0, bits: 0xbdbab2, size: 0.12, count: 9 },
  wood: { hole: 0x170d06, rim: 0xd8a665, bits: 0xc48b4e, size: 0.08, count: 8 },
  iron: { hole: 0x0e0f12, rim: 0xffe3a6, bits: 0xffc45a, size: 0.06, count: 10, sparks: true },
  ground: { hole: 0x120f0d, rim: 0x8d8171, bits: 0x8f8373, size: 0.1, count: 7 },
});

export function impactMarks(T, scene, { marks = 40, bits = 60, looks = {}, lift = 0.014, material = null } = {}) {
  const table = { ...IMPACT_LOOKS, ...looks };
  let seed = 7;
  const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  // An uneven chip, drawn as a fan so it needs no texture
  const chip = (() => {
    const v = [0, 0, 0], idx = [], n = 9;
    for (let i = 0; i < n; i++) {
      const a = i / n * 2 * Math.PI, r = 0.36 + 0.14 * Math.sin(i * 4.7);
      v.push(Math.cos(a) * r, Math.sin(a) * r, 0);
      idx.push(0, i + 1, (i + 1) % n + 1);
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(v, 3));
    g.setAttribute('normal', new T.Float32BufferAttribute(v.map((_, i) => (i % 3 === 2 ? 1 : 0)), 3));
    g.setIndex(idx);
    return g;
  })();
  const paint = material || new T.MeshBasicMaterial({ color: 0xffffff });
  const make = (geometry, count) => {
    const m = new T.InstancedMesh(geometry, paint, count);
    m.instanceMatrix.setUsage(T.DynamicDrawUsage);
    m.frustumCulled = false;
    if (count > 0) m.setColorAt(0, new T.Color());
    m.count = 0;
    scene.add(m);
    return m;
  };
  const rims = make(chip, marks), holes = make(chip, marks), flying = make(new T.BoxGeometry(1, 1, 1), bits);
  const live = Array.from({ length: bits }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, left: 0, size: 0, floor: 0, spin: 0 }));
  const at = new T.Object3D(), spot = new T.Vector3(), out = new T.Vector3(), front = new T.Vector3(0, 0, 1), tint = new T.Color();
  let next = 0, nextBit = 0, flyingNow = false;

  // floor is where bits land. Pass level.floorAt(x, z).
  function hit({ x, y, z, normal, material = 'default' }, { floor = -Infinity } = {}) {
    if (!normal) return;
    const look = table[material] || table.default, i = next++ % marks;
    out.set(normal.x, normal.y, normal.z);
    at.quaternion.setFromUnitVectors(front, out);
    at.rotateZ(rand() * 6.28);
    const size = look.size * (0.85 + rand() * 0.4);
    for (const [mesh, scale, color, off] of [[rims, size, look.rim, lift], [holes, size * 0.55, look.hole, lift * 2]]) {
      at.position.copy(spot.set(x, y, z).addScaledVector(out, off));
      at.scale.setScalar(scale);
      at.updateMatrix();
      mesh.setMatrixAt(i, at.matrix);
      mesh.setColorAt(i, tint.set(color));
      mesh.count = Math.min(marks, next);
      mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true;
    }
    for (let k = 0; k < look.count; k++) {
      const n = nextBit++ % bits, b = live[n], speed = (look.sparks ? 3.4 : 1.7) * (0.4 + rand());
      const side = () => (rand() - 0.5) * speed * 1.5;
      Object.assign(b, {
        x: x + normal.x * 0.03, y: y + normal.y * 0.03, z: z + normal.z * 0.03,
        vx: normal.x * speed + side(), vy: normal.y * speed + side() + 0.8, vz: normal.z * speed + side(),
        left: 0.35 + rand() * 0.45, size: (look.sparks ? 0.012 : 0.022) * (0.6 + rand()), floor, spin: rand() * 9,
      });
      flying.setColorAt(n, tint.set(look.bits).multiplyScalar(0.7 + rand() * 0.5));
      at.scale.setScalar(0); // nothing to see until step() places it
      at.updateMatrix();
      flying.setMatrixAt(n, at.matrix);
    }
    flying.count = Math.min(bits, nextBit);
    flying.instanceColor.needsUpdate = flying.instanceMatrix.needsUpdate = true;
    flyingNow = true;
  }

  function step(dt) {
    if (!flyingNow) return;
    flyingNow = false;
    for (let n = 0; n < flying.count; n++) {
      const b = live[n];
      if (b.left > 0) {
        b.left -= dt;
        b.vy -= 9.8 * dt;
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.z += b.vz * dt;
        if (b.y < b.floor + b.size / 2) {
          b.y = b.floor + b.size / 2;
          b.vy *= -0.3;
          b.vx *= 0.5;
          b.vz *= 0.5;
        }
        flyingNow = true;
      }
      at.position.set(b.x, b.y, b.z);
      at.rotation.set(b.spin * b.left, b.spin * b.left * 1.7, 0);
      at.scale.setScalar(b.left > 0 ? b.size * Math.min(1, b.left * 6) : 0);
      at.updateMatrix();
      flying.setMatrixAt(n, at.matrix);
    }
    flying.instanceMatrix.needsUpdate = true;
  }

  function reset() {
    next = nextBit = 0;
    rims.count = holes.count = flying.count = 0;
    for (const b of live) b.left = 0;
    flyingNow = false;
  }

  return { hit, step, reset, meshes: [rims, holes, flying] };
}
