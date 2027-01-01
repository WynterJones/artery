// A metre-scale, +Z-facing biped for Three.js. Anchor props under the hands.
// Pose samples are absolute so seeking a replay never depends on the last drawn frame.
export const Action=Object.freeze({READY:0,AIM:1,SWING:2,THROW:3,YIELD:4,BOUND:5,FALL:6,WAVER:7})
const {READY,AIM,SWING,THROW,YIELD,BOUND,FALL,WAVER}=Action
// Time, wrist relative to shoulder (XYZ), wrist pitch, chest twist, lean.
const tracks={
  [READY]:[[0,-.09,-.52,.28,-.48,0,.05]],
  [AIM]:[[0,-.09,-.52,.28,-.48,0,.05],[.36,-.06,-.11,.42,.04,-.14,.12],
    [.76,.065,.086,.627,0,-.08,.085],[1,.065,.086,.627,0,-.08,.085]],
  [SWING]:[[0,-.09,-.52,.28,-.48,0,.05],[.38,-.29,.19,.39,.8,-.32,.02],
    [.73,-.086,.56,-.14,1.32,-.43,-.15],[.86,-.08,.53,.09,1.22,-.29,-.08],
    [1,.17,-.12,.59,-.49,.48,.26]],
  [THROW]:[[0,-.09,-.52,.28,-.48,0,.05],[.46,-.38,.21,.13,.32,-.31,-.016],
    [.74,-.25,.37,-.27,.82,-.42,-.07],[.89,-.24,.36,.13,.24,-.18,.04],
    [1,-.22,.036,.46,0,.22,.12]],
  [YIELD]:[[0,-.28,.36,.08,0,0,.036]],
  [BOUND]:[[0,.174,-.46,-.22,.16,0,.16]],
  [FALL]:[[0,-.42,-.35,.09,0,0,0]],
  // Weapon hanging, free hand up between them and you, weight on the back foot.
  [WAVER]:[[0,-.17,-.5,.2,-.72,.16,-.13]]
}
const smooth=t=>t*t*(3-2*t)
const mix=(a,b,t)=>a+(b-a)*t
export function sampleAction(action,phase){
  const keys=tracks[action]
  const end=keys.findIndex(k=>k[0]>=phase)
  if(end<=0)return keys[end<0?keys.length-1:0].slice(1)
  const a=keys[end-1],b=keys[end],t=smooth((phase-a[0])/(b[0]-a[0]))
  return a.slice(1).map((v,i)=>mix(v,b[i+1],t))
}

// Sample the release socket without constructing a renderer or loading a model.
// The throw clip has a stationary lower body. Apply the chest X then Y rotation.
export function throwOrigin(actor,ground){
  const [dx,dy,dz,,turn,lean]=sampleAction(THROW,1)
  const x=dx-.24,y=dy+.405,z=dz*Math.cos(lean)+y*Math.sin(lean)
  const theta=Math.PI-actor.aim+turn
  return {x:actor.x+Math.cos(theta)*x+Math.sin(theta)*z,
    y:ground+1.01+y*Math.cos(lean)-dz*Math.sin(lean),
    z:actor.z-Math.sin(theta)*x+Math.cos(theta)*z}
}

// Each joint gets a single batched mesh. Geometry is supplied by the game's wardrobe.
export function biped(T){
  const root=new T.Group(),bones={}
  const joint=(name,parent,x=0,y=0,z=0)=>{
    const obj=new T.Group()
    obj.name=name;obj.position.set(x,y,z);parent.add(obj);bones[name]=obj
    return obj
  }
  const pelvis=joint('pelvis',root,0,.89),chest=joint('chest',pelvis,0,.12)
  const head=joint('head',chest,0,.5)
  const down=new T.Vector3(0,-1,0)
  const sides=[-1,1].map(s=>{
    const id=s<0?'R':'L'
    const thigh=joint('thigh'+id,pelvis,s*.135,0,0)
    const shin=joint('shin'+id,thigh,0,-.407)
    const arm=joint('arm'+id,chest,s*.24,.405)
    const elbow=joint('elbow'+id,arm,0,-.33)
    const hand=joint('hand'+id,elbow,0,-.314)
    return {s,thigh,shin,arm,elbow,hand}
  })
  const axis=new T.Vector3(),inverse=new T.Quaternion()
  const target=new T.Vector3(),middle=new T.Vector3(),bend=new T.Vector3(),q=new T.Quaternion()
  // Solve in chest space. Project the elbow pole into the wrist-normal plane.
  function reach({s,arm,elbow,hand},x,y,z,pitch){
    target.set(x,y,z)
    const len=Math.min(.6439,Math.max(.02,target.length()))
    target.normalize()
    const along=(len*len+.33**2-.314**2)/(2*len)
    bend.set(s*.64,-.8,-.64)
    bend.addScaledVector(target,-target.dot(bend)).normalize()
    middle.copy(target).multiplyScalar(along).addScaledVector(bend,Math.sqrt(Math.max(0,.33**2-along**2)))
    arm.quaternion.setFromUnitVectors(down,axis.copy(middle).normalize())
    q.copy(arm.quaternion).invert()
    target.multiplyScalar(len).sub(middle).normalize()
    elbow.quaternion.setFromUnitVectors(down,target).premultiply(q)
    q.premultiply(inverse.copy(elbow.quaternion).invert())
    hand.rotation.set(-pitch,0,0)
    hand.quaternion.premultiply(q)
  }
  function pose({action=READY,phase=0,recovery=0,release=0,stride=0,walking=0,breath=0,hit=0,crouch=0,run=0}={}){
    const values=sampleAction(action,phase)
    if(recovery>0){
      const ready=tracks[READY][0]
      for(let i=0;i<values.length;i++)values[i]=mix(values[i],ready[i+1],smooth(recovery))
    }
    const [x,y,z,pitch,twist,lean]=values
    if(action===THROW){const fade=smooth(recovery)||1-smooth(phase);breath*=fade;walking*=fade}
    if(action===AIM)phase*=1-smooth(recovery)
    const pulse=action===AIM?Math.sin(Math.PI*release):0
    const gait=walking*Math.sin(stride)
    // Both knees fold by the same amount, so the feet stay on the floor all the way down.
    const fold=crouch*.94,drop=.814*(1-Math.cos(fold))+.05*crouch
    pelvis.position.y=.89-.054*Math.abs(gait)*(1+.5*run)+breath*.006-drop
    pelvis.rotation.y=gait*.11
    chest.rotation.set(lean+.026*breath-.25*hit+.3*crouch+.24*run,twist-gait*.16*(1+run),hit*.18,'YXZ')
    head.rotation.set(-lean*.48+.018*breath-.26*crouch-.18*run,-twist*.78,.028*breath)
    for(const limb of sides){
      const {s,thigh,shin}=limb
      const knee=Math.max(0,-s*gait)*.68
      thigh.rotation.set(-s*gait*(.54+.3*run)-knee*.38-.1+.085*s-fold,0,s*(.105+.12*crouch))
      shin.rotation.x=.18+knee*(1+.5*run)+fold*2
      if(s<0)reach(limb,x,y+pulse*.085,z-pulse*.11,pitch+pulse*.31)
      else if(action===YIELD||action===BOUND||action===FALL)reach(limb,-x,y,z,pitch)
      else if(action===WAVER)reach(limb,.2+.02*Math.sin(breath*9),.21+.02*breath,.4,.35)
      else if(action===AIM)reach(limb,mix(.09,-.33,phase),mix(-.52,-.005,phase),mix(.28,.48,phase),0)
      else reach(limb,.09+.14*Math.abs(twist),-.52+Math.abs(twist)*.61,.26+gait*.16,0)
    }
  }
  return {root,bones,pose}
}

// Bake local geometry and pigment into one draw per joint. Model-space fibre noise
// stays attached during animation. Metal trim shares the batch via a finish attribute.
export function costume(T,bones){
  const batches=new Map()
  function part(joint,shape,color,x=0,y=0,z=0,rot=[0,0,0],metal=0){
    if(!bones[joint])throw Error('Unknown joint '+joint)
    if(!batches.has(joint))batches.set(joint,{v:[],n:[],c:[],f:[],i:[]})
    const {v,n,c,f,i}=batches.get(joint),base=v.length/3
    shape.applyMatrix4(new T.Matrix4().makeRotationFromEuler(new T.Euler(...rot)))
    shape.translate(x,y,z)
    const {position,normal}=shape.attributes,pigment=new T.Color(color)
    v.push(...position.array);n.push(...normal.array)
    for(let j=0;j<position.count;j++){
      c.push(pigment.r,pigment.g,pigment.b);f.push(metal)
    }
    if(shape.index)for(const index of shape.index.array)i.push(index+base)
    else for(let j=0;j<position.count;j++)i.push(j+base)
    shape.dispose()
  }
  function finish(){
    const mat=new T.MeshStandardMaterial({vertexColors:true,roughness:.89,side:T.DoubleSide})
    mat.onBeforeCompile=s=>{
      s.vertexShader='attribute float finish; varying float polish; varying vec3 localPoint;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\npolish=finish; localPoint=position;')
      s.fragmentShader='varying float polish; varying vec3 localPoint;\n'+s.fragmentShader
        .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor=mix(.89,.29,polish);')
        .replace('#include <metalnessmap_fragment>','#include <metalnessmap_fragment>\nmetalnessFactor=polish*.65;')
        .replace('#include <color_fragment>','#include <color_fragment>\nvec3 texel=floor(localPoint*228.); float grain=fract(sin(dot(texel,vec3(35.8,12.1,88.3)))*7153.4); float stain=sin(localPoint.x*97.+localPoint.z*78.+3.*sin(localPoint.y*37.)); diffuseColor.rgb*=.78+.44*grain+.085*stain;')
    }
    for(const [name,{v,n,c,f,i}] of batches){
      const geo=new T.BufferGeometry()
      for(const [key,values,size] of [['position',v,3],['normal',n,3],['color',c,3],['finish',f,1]])
        geo.setAttribute(key,new T.Float32BufferAttribute(values,size))
      geo.setIndex(i)
      bones[name].add(new T.Mesh(geo,mat))
    }
    batches.clear()
    return mat
  }
  return {part,finish}
}

export function stageLights(T,scene){
  const fill=new T.HemisphereLight(0xffe7cb,0xad6254,1.1)
  const key=new T.DirectionalLight(0xffcd97,2.14)
  key.position.set(-3,4,3)
  const edge=new T.DirectionalLight(0x91caff,2.32)
  edge.position.set(1.5,3,-4)
  const fire=new T.PointLight(0xff7e25,0,6),flash=new T.PointLight(0xffdea4,0,5)
  scene.add(fill,key,edge,fire,flash)
  const warmKey=new T.Color(0xffb472),warmEdge=new T.Color(0xff8442)
  return function light({warmth=0,torch=0,flicker=0,burst,ember}){
    fill.intensity=1.1+torch*.64
    key.intensity=2.14+torch*1.4+flicker
    key.color.set(0xd5e6ff).lerp(warmKey,warmth)
    edge.color.set(0x91caff).lerp(warmEdge,warmth)
    for(const [source,point] of [[flash,burst],[fire,ember]]){
      source.intensity=point?point.w*6:0
      if(point)source.position.set(point.x,point.y,point.z)
    }
  }
}
