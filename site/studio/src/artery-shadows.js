// Shadows for Three.js games, from any lamp onto any material. Pass the game's own Three namespace.
//
//   const shadows = shadowKit(T, renderer);
//   shadows.casts(house);                          // walls and furniture
//   shadows.casts(enemy.root, { moving: true });   // anything that animates
//   const torch = shadows.lamp({ name: 'torch', fov: 60 });
//   shadows.receive(material, torch, { spot: 0 }); // or a strength from 0 to 1, or use torch.glsl yourself
//   ...each frame: torch.aim(from, to); shadows.render(scene);
//
// Edges are crisp where something touches the ground and soften with distance, like the real thing.
// Give a lamp a `grid` and its shadows land in square texels that stay put on the wall, for pixel art.

const STILL = 5, MOVING = 6; // Three.js layers
const WALLS = [STILL], PEOPLE = [MOVING], BOTH = [STILL, MOVING];

export function shadowKit(T, renderer) {
  const casters = [], known = new Map(), lamps = [], lit = new WeakSet();
  const plain = { fog: false, side: T.DoubleSide, colorWrite: false };
  const solid = new T.MeshBasicMaterial(plain);
  // Copies the walls a fixed lamp already drew, so only the people are drawn again
  const copy = new T.ShaderMaterial({
    uniforms: { from: { value: null } }, depthFunc: T.AlwaysDepth, colorWrite: false,
    vertexShader: 'varying vec2 at; void main(){at=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: 'varying vec2 at; uniform sampler2D from; void main(){gl_FragDepth=texture2D(from,at).r;gl_FragColor=vec4(1.);}',
  });
  const sheet = new T.Scene(), flat = new T.Camera(), quad = new T.Mesh(new T.PlaneGeometry(2, 2), copy);
  quad.frustumCulled = false;
  sheet.add(quad);

  const target = (size) => {
    const t = new T.WebGLRenderTarget(size, size, { format: T.RedFormat, magFilter: T.NearestFilter, minFilter: T.NearestFilter, generateMipmaps: false });
    t.depthTexture = new T.DepthTexture(size, size);
    t.depthTexture.magFilter = t.depthTexture.minFilter = T.NearestFilter;
    return t;
  };

  // Everything under `object` blocks light. A cut-out texture keeps its shape.
  function casts(object, { moving = false } = {}) {
    object.traverse((o) => {
      if (!o.isMesh || Array.isArray(o.material) || o.material.blending === T.AdditiveBlending) return;
      o.layers.disable(moving ? STILL : MOVING);
      o.layers.enable(moving ? MOVING : STILL);
      if (known.has(o)) return;
      const custom = o.userData?.arteryShadowDepth || null;
      const depth = custom || (o.material.alphaTest ? new T.MeshBasicMaterial({ ...plain, map: o.material.map, alphaTest: o.material.alphaTest }) : solid);
      const c = { mesh: o, depth, own: null, owned: !custom && depth !== solid };
      known.set(o, c);
      casters.push(c);
    });
    refresh();
  }

  // Stop casting. Call it for anything you take out of the scene for good.
  function release(object) {
    object.traverse((o) => {
      const c = known.get(o);
      if (!c) return;
      o.layers.disable(STILL);
      o.layers.disable(MOVING);
      if (c.owned) c.depth.dispose();
      known.delete(o);
      casters.splice(casters.indexOf(c), 1);
    });
    refresh();
  }

  // A door opened or furniture moved. Fixed lamps draw their walls again.
  const refresh = () => { for (const l of lamps) l._stale = true; };

  // name    goes in front of the shader names, so each lamp needs its own
  // fixed   a lamp that rarely moves. It redraws its walls only after aim() changes something
  // radius  the size of the bulb in metres. Bigger is softer
  // grid    shadow texels per metre, or 0 for smooth
  function lamp({ name = 'lamp', size = 1024, fov = 70, near = 0.12, far = 16, radius = 0.05, grid = 0, fixed = false } = {}) {
    if (!/^[a-z]\w*$/i.test(name) || lamps.some((l) => l.name === name)) throw new Error(`Each lamp needs its own name, check ${name}`);
    const camera = new T.PerspectiveCamera(fov, 1, near, far), front = target(size), walls = fixed ? target(size) : null;
    const spread = 2 * Math.tan(fov * Math.PI / 360) / size; // how wide a texel is, a metre away
    const uniforms = {
      [`${name}Map`]: { value: front.depthTexture }, [`${name}Matrix`]: { value: new T.Matrix4() }, [`${name}At`]: { value: new T.Vector3() },
      [`${name}Lens`]: { value: new T.Vector4(near, far, spread, grid) }, [`${name}Bulb`]: { value: radius / (2 * Math.tan(fov * Math.PI / 360)) }, [`${name}On`]: { value: 0 },
    };
    const toward = new T.Vector3();
    const l = {
      name, camera, uniforms, front, walls, _stale: true,
      get on() { return uniforms[`${name}On`].value > 0; },
      set on(v) { uniforms[`${name}On`].value = v ? 1 : 0; },
      // Points {x, y, z}. Turns the lamp on.
      aim(from, to) {
        const p = uniforms[`${name}At`].value;
        l.on = true;
        const same = p.x === from.x && p.y === from.y && p.z === from.z && toward.x === to.x && toward.y === to.y && toward.z === to.z;
        if (fixed && !l._stale && same) return;
        p.set(from.x, from.y, from.z);
        toward.set(to.x, to.y, to.z);
        camera.position.copy(p);
        const down = Math.abs(to.y - from.y) > 4 * Math.hypot(to.x - from.x, to.z - from.z);
        camera.up.set(0, down ? 0 : 1, down ? -1 : 0);
        camera.lookAt(to.x, to.y, to.z);
        camera.updateMatrixWorld();
        uniforms[`${name}Matrix`].value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        l._stale = true;
      },
      // float NAMEShade(vec3 world), 1 in the light, 0 in the dark and 1 outside the lamp's view.
      // Inside an if, pass the surface normal as well: NAMEShade(world, normal).
      glsl: `
uniform highp sampler2D NAMEMap; uniform highp mat4 NAMEMatrix; uniform highp vec4 NAMELens;
uniform highp vec3 NAMEAt; uniform float NAMEBulb, NAMEOn;
highp float NAMEDepth(vec2 uv){return NAMELens.x*NAMELens.y/(NAMELens.y-texture2D(NAMEMap,uv).r*(NAMELens.y-NAMELens.x));}
float NAMEShade(highp vec3 world,highp vec3 n){
  if(NAMEOn<.5)return 1.;
  highp vec3 to=NAMEAt-world,p=world;
  n/=max(length(n),1e-12);
  if(dot(n,to)<0.)n=-n;
  if(NAMELens.w>0.){vec3 cell=(floor(world*NAMELens.w)+.5)/NAMELens.w;p=cell-n*dot(cell-world,n);}
  float far=length(to),slope=1.-max(0.,dot(n,to)/max(far,1e-4));
  p+=n*(.012+far*NAMELens.z*(1.+2.*slope));
  highp vec4 c=NAMEMatrix*vec4(p,1.);
  if(c.w<=NAMELens.x)return 1.;
  vec2 uv=c.xy/c.w*.5+.5,rim=min(uv,1.-uv);
  if(min(rim.x,rim.y)<.004||c.w>NAMELens.y)return 1.;
  float bias=.01+c.w*NAMELens.z*(1.+3.*slope),texel=1./float(textureSize(NAMEMap,0).x);
  // How far in front of this spot is whatever's in the way?
  float wide=max(texel*2.,NAMEBulb*2./c.w),sum=0.,found=0.;
  for(int i=0;i<5;i++){
    float a=float(i)*1.5708+.6;
    float d=NAMEDepth(uv+(i==4?vec2(0.):vec2(cos(a),sin(a))*wide));
    if(d<c.w-bias){sum+=d;found++;}
  }
  if(found<.5)return 1.;
  float soft=clamp(NAMEBulb*(found/sum-1./c.w),texel*.9,.03);
  highp vec3 seed=NAMELens.w>0.?floor(world*NAMELens.w):vec3(gl_FragCoord.xy,1.);
  float turn=6.2832*fract(52.9829*fract(dot(seed,vec3(.06711,.00584,.02913)))),light=0.;
  for(int i=0;i<8;i++){
    float a=turn+float(i)*2.39996,r=sqrt((float(i)+.5)/8.)*soft;
    light+=step(c.w-bias,NAMEDepth(uv+vec2(cos(a),sin(a))*r));
  }
  return light/8.;
}
float NAMEShade(highp vec3 world){return NAMEShade(world,cross(dFdx(world),dFdy(world)));}
`.replaceAll('NAME', name),
    };
    lamps.push(l);
    return l;
  }

  // Darken one of Three's own materials where a lamp can't reach. Works with anything that already
  // hooked onBeforeCompile. `amount` is one of:
  //   0.7            darken everything there by up to that much. Quick, and fine for a single lamp.
  //   { spot: 0 }    take away only the light of the scene's first SpotLight (or { point: 0 }, its
  //                  first PointLight), so a shadow from one lamp never dims what another one lights.
  //                  Put the light where the lamp is. Lights count in the order you added them.
  function receive(material, l, amount = 0.7) {
    const own = typeof amount === 'object', kind = own && 'spot' in amount ? 'Spot' : 'Point', index = own ? amount.spot ?? amount.point : 0;
    if (own ? !Number.isInteger(index) || index < 0 : !(amount >= 0 && amount <= 1)) throw new RangeError('receive() takes a strength from 0 to 1, { spot: n } or { point: n }');
    const prior = material.onBeforeCompile, key = material.customProgramCacheKey();
    material.customProgramCacheKey = () => `${key}-shade-${l.name}-${own ? kind + index : amount}`;
    material.onBeforeCompile = (shader, r) => {
      prior.call(material, shader, r);
      Object.assign(shader.uniforms, l.uniforms);
      if (!shader.vertexShader.includes('varying vec3 shadeAt;')) {
        shader.vertexShader = `varying vec3 shadeAt;\n${shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
vec4 shadeSpot=vec4(transformed,1.);
#ifdef USE_BATCHING
shadeSpot=batchingMatrix*shadeSpot;
#endif
#ifdef USE_INSTANCING
shadeSpot=instanceMatrix*shadeSpot;
#endif
shadeAt=(modelMatrix*shadeSpot).xyz;`)}`;
        shader.fragmentShader = `varying vec3 shadeAt;\n${shader.fragmentShader}`;
      }
      shader.fragmentShader = shader.fragmentShader.replace('void main() {', `${l.glsl}\nvoid main() {`);
      if (own) shader.fragmentShader = ownLight(shader.fragmentShader, l.name, kind, index);
      else shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `outgoingLight*=mix(${(1 - amount).toFixed(3)},1.,${l.name}Shade(shadeAt));\n#include <opaque_fragment>`);
    };
    material.needsUpdate = true;
    return material;
  }

  // Three works out each light in a loop it unrolls itself. Dim the one light right after it's read.
  function ownLight(glsl, name, kind, index) {
    const call = new RegExp(`get${kind}LightInfo\\([^;]*;`);
    let out = glsl;
    if (out.includes('#include <lights_fragment_begin>')) {
      out = out.replace('#include <lights_fragment_begin>', () => `vec3 shadeFace=cross(dFdx(shadeAt),dFdy(shadeAt));\n${T.ShaderChunk.lights_fragment_begin}`);
    }
    if (!out.includes('vec3 shadeFace=') || !call.test(out)) throw new Error(`This material doesn't work out ${kind.toLowerCase()} lights one by one, so give receive() a strength from 0 to 1`);
    return out.replace(call, (read) => `${read}
#if UNROLLED_LOOP_INDEX == ${index}
if(directLight.visible)directLight.color*=${name}Shade(shadeAt,shadeFace);
#endif`);
  }

  function draw(scene, l, into, layers) {
    renderer.setRenderTarget(into);
    l.camera.layers.disableAll();
    for (const n of layers) l.camera.layers.enable(n);
    renderer.render(scene, l.camera);
  }

  // Draw every lamp that's on. Call it before the scene itself. Returns how many maps were drawn.
  function render(scene) {
    let on = 0;
    for (const l of lamps) if (l.on) on++;
    if (!on) return 0;
    if (!lit.has(scene)) {
      // Three recounts the lights for each view. Keep the count the same, or it rebuilds materials.
      scene.traverse((o) => { if (o.isLight) { o.layers.enable(STILL); o.layers.enable(MOVING); } });
      lit.add(scene);
    }
    const before = renderer.getRenderTarget(), clears = renderer.autoClear, sky = scene.background, own = renderer.shadowMap?.enabled;
    for (const c of casters) {
      c.own = c.mesh.material;
      if (c.owned && c.depth.map !== c.own.map) c.depth.map = c.own.map;
      c.mesh.material = c.depth;
    }
    try {
      renderer.autoClear = false;
      scene.background = null; // a plain colour there would clear the walls again
      if (own) renderer.shadowMap.enabled = false; // Three's own shadows can wait for the real picture
      for (const l of lamps) {
        if (!l.on) continue;
        if (l.walls) {
          if (l._stale) {
            renderer.setRenderTarget(l.walls);
            renderer.clear();
            draw(scene, l, l.walls, WALLS);
          }
          copy.uniforms.from.value = l.walls.depthTexture;
          renderer.setRenderTarget(l.front);
          renderer.clear();
          renderer.render(sheet, flat);
          draw(scene, l, l.front, PEOPLE);
        } else {
          renderer.setRenderTarget(l.front);
          renderer.clear();
          draw(scene, l, l.front, BOTH);
        }
        l._stale = false;
      }
    } finally {
      for (const c of casters) c.mesh.material = c.own;
      renderer.autoClear = clears;
      scene.background = sky;
      if (own) renderer.shadowMap.enabled = true;
      renderer.setRenderTarget(before);
    }
    return on;
  }

  function dispose() {
    for (const l of lamps) { l.front.dispose(); l.walls?.dispose(); }
    for (const c of casters) if (c.owned) c.depth.dispose();
    solid.dispose();
    copy.dispose();
    quad.geometry.dispose();
    known.clear();
    lamps.length = casters.length = 0;
  }

  return { casts, release, lamp, receive, render, refresh, dispose };
}
