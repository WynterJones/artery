// Render adapter for Three.js. Pass the game's existing Three namespace.
const angle=x=>Math.atan2(Math.sin(x),Math.cos(x))
export function pistolRig(T){
// Millimetres in the pistol's local frame, with the slide travelling on Z.
// Every seam follows the same section as the leather underneath it.
const hide=0x272a30,reinforced=0x17191e,stitch=0x90806b,canvas=0x4e493c
const rubber=0x101318,jacket=0x1c2630,welt=0x514d43
const tau=2*Math.PI
const unit=(t,power)=>Math.sign(t)*Math.pow(Math.abs(t),power)
function fabric(){
  const mat=new T.MeshStandardMaterial({roughness:.71,vertexColors:true,side:T.DoubleSide})
  mat.onBeforeCompile=s=>{
    s.vertexShader='varying vec3 cloth;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\ncloth=position;')
    s.fragmentShader='varying vec3 cloth;\n'+s.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
      vec3 cell=floor(cloth*1.5);
      float grain=fract(sin(dot(cell,vec3(17.13,71.15,39.21)))*1467.21);
      float weave=sin((cloth.z+cloth.x)*2.5)*sin((cloth.y-cloth.z)*2.);
      diffuseColor.rgb*=.91+.27*grain+.095*weave;`)
  }
  return mat
}
function tailor(){
  const pos=[],colors=[],indices=[]
  function vertex(x,y,z,m,gain){
    pos.push(x,y,z);colors.push(m.r*gain,m.g*gain,m.b*gain)
  }
  function quad(i,j,n,wrap){
    if(!i)return
    const a=pos.length/3-1
    const b=j===n-1?a-n+1:a+1
    if(j<n-1||wrap)indices.push(a-n,b-n,a,b-n,b,a)
  }
  // Non-circular sections leave a flatter back for the webbing and knuckle guards.
  function section(row,t,lift=0){
    const [x,y,z,w,h,tilt=0]=row
    const u=unit(Math.cos(t),.79),v=unit(Math.sin(t),.85)
    return [x+(w+lift)*u,y+(h+lift)*v+tilt*u,z]
  }
  function panel(color,rows,lo=0,hi=tau,lift=0){
    const m=new T.Color(color),closed=hi-lo===tau,n=closed?24:14
    for(const [i,row] of rows.entries())for(let j=0;j<n;j++){
      const t=lo+(hi-lo)*j/(closed?n:n-1)
      const p=section(row,t,lift)
      const bevel=closed?1:Math.min(1,.52+.35*Math.min(i,rows.length-1-i,j,n-1-j))
      vertex(...p,m,bevel)
      quad(i,j,n,closed)
    }
  }
  function cord(color,r,points,finger=false){
    const path=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)))
    const steps=points.length*(finger?6:2),frame=path.computeFrenetFrames(steps,false)
    const m=new T.Color(color),n=finger?14:6
    for(let i=0;i<=steps;i++){
      const t=i/steps,p=path.getPointAt(t)
      const crease=finger?Math.min(Math.abs(t-.41),Math.abs(t-.74)):1
      const cap=Math.sqrt(Math.min(1,12*t,12*(1-t)))
      const radius=r*cap*(finger?(1-.22*t)*(crease<.023?.86:1):1)
      for(let j=0;j<n;j++){
        const a=j*tau/n
        const q=p.clone().addScaledVector(frame.normals[i],Math.cos(a)*radius).addScaledVector(frame.binormals[i],Math.sin(a)*radius)
        vertex(q.x,q.y,q.z,m,crease<.023?.29:1)
        quad(i,j,n,true)
      }
    }
  }
  function piping(rows,t,lift){
    const points=rows.map(row=>section(row,t,lift))
    cord(reinforced,1.25,points)
    const path=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)))
    const count=Math.ceil(path.getLength()/5)
    for(let i=0;i<count;i++){
      const line=[.1,.4,.76].map(d=>path.getPointAt((i+d)/count).add(new T.Vector3(Math.cos(t),Math.sin(t),0)).toArray())
      cord(stitch,.52,line)
    }
  }
  function finish(group){
    const geo=new T.BufferGeometry()
    geo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
    geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
    geo.setIndex(indices);geo.computeVertexNormals()
    group.add(new T.Mesh(geo,fabric()))
  }
  return {panel,cord,piping,finish}
}

function watch(group){
  const dial=new T.Group()
  dial.position.set(-54,-62,32)
  dial.rotation.set(.63,0,-.22)
  for(const [r,y,d,color] of [[19,0,8,0x16171b],[18,4,3,0xb29259],[16,6,2,0x0c1116]]){
    const piece=new T.Mesh(new T.CylinderGeometry(r,r,d,36),new T.MeshStandardMaterial({color,roughness:.45}))
    piece.position.y=y;dial.add(piece)
  }
  const marks=new T.InstancedMesh(new T.BoxGeometry(1.1,.7,1),new T.MeshBasicMaterial({color:0xffdfa0}),14)
  for(let i=0;i<14;i++){
    const a=i<12?i*tau/12:i===12?Math.PI*.565:Math.PI*.85
    const len=i<12?(i%3?1.6:3):i===12?13:8.5
    const radius=i<12?13:len*.5
    const m=new T.Matrix4().makeRotationY(a)
    m.scale(new T.Vector3(1,1,len));m.setPosition(Math.sin(a)*radius,7.55,Math.cos(a)*radius)
    marks.setMatrixAt(i,m)
  }
  dial.add(marks);group.add(dial)
}

function gloves(gun){
  function hand(right){
    const group=new T.Group()
    group.scale.setScalar(.001);gun.add(group)
    const {panel,cord,piping,finish}=tailor()
    // The web between thumb and forefinger rides directly under the tang.
    const back=right?
      [[24,-56,-68,0,0],[22,-54,-61,12,29],[23,-51,-43,15,35,4],
       [19,-48,-23,18,40,5],[10,-46,-10,23,39,4],[6,-48,1,27,38,1],
       [8,-50,8,29,34,0],[12,-55,17,28,30,2],[17,-62,25,26,25,3]]:
      [[-27,-67,-86,0,0],[-31,-64,-77,13,19],[-33,-62,-64,16,28,-3],
       [-35,-63,-51,18,31,-3],[-35,-64,-38,19,30,-3],[-36,-66,-21,19,29,-4],
       [-36,-69,-8,21,28,-4],[-37,-72,2,22,28,-4],[-40,-76,13,24,26,-3],[-46,-81,23,26,24,-3]]
    panel(hide,back)
    if(right){
      cord(hide,10,[[28,-36,-33],[28,-25,-59],[22,-27,-80],[12,-29,-95],[0,-30,-94]],true)
      for(let i=0;i<3;i++){
        const y=-52-i*17,z=-65+i*5
        cord(reinforced,10-i*.65,[[23,y,z+21],[22,y,z],[3,y,z-8],[-15,y,z],[-21,y,z+24]],true)
      }
      // Thumb saddle, joint and distal pad. The thumb follows the frame, below the slide.
      cord(hide,14,[[8,-42,18],[-10,-33,4],[-21,-26,-13],[-24,-24,-33],[-22,-25,-58]],true)
      cord(canvas,8.6,[[-2,-31,14],[-16,-23,1],[-25,-19,-14],[-29,-19,-30],[-27,-20,-45]],true)
      cord(welt,1.1,[[-10,-30,13],[-22,-25,3],[-31,-20,-11],[-34,-18,-28],[-30,-17,-42]])
      for(let j=0;j<3;j++){
        const z=-8-j*4
        cord(rubber,1.22,[[-33,-24,z],[-32,-17,z-2],[-25,-12,z-3],[-20,-13,z-4]])
      }
      const web=back.slice(2)
      panel(canvas,web,.39,1.79,1.15)
      piping(web,1.68,1.48)
      for(let j=0;j<3;j++){
        const z=-4+j*5
        cord(reinforced,1.5,[[36,-36,z],[31,-17,z],[23,-10-j*2,z],[15,-9-j*2,z]])
      }
    }else{
      for(let i=0;i<4;i++){
        const y=-52-i*16,z=-86+i*5
        cord(hide,9.5-i*.55,[[-34,y,z+33],[-28,y,z+7],[-11,y,z],[14,y,z+3],[26,y,z+19],[27,y,z+33]],true)
        cord(rubber,5,[[-43,y,z+42],[-45,y,z+24],[-33,y,z+6]],true)
      }
      cord(hide,12,[[-40,-56,-23],[-42,-41,-42],[-35,-32,-68],[-24,-31,-92],[-20,-32,-113]],true)
      cord(canvas,7,[[-46,-48,-34],[-47,-38,-50],[-39,-29,-69],[-30,-27,-89]],true)
      cord(welt,1.05,[[-50,-54,-22],[-53,-37,-43],[-43,-24,-69],[-29,-22,-95]])
      const web=back.slice(2)
      panel(canvas,web,1.12,3.49,1.26)
      piping(web,2.69,1.75);piping(web,1.28,1.7)
      for(let j=0;j<4;j++){
        const z=-47+j*7
        cord(rubber,2.18,[[-54,-54,z],[-53,-42,z-2],[-46,-34,z-3],[-35,-32,z-4]],true)
      }
    }
    const side=right?1:-1
    function sleeve(color,rows){
      panel(color,rows.map(([z,w,h])=>[side*((right?4:33)+z*(right?.54:.65)),(right?-48:-71)-z*.51,z,w,h,side*3]))
    }
    sleeve(hide,[[-3,21,22],[12,25,28],[25,27,26],[32,27,24],[49,29,27],[65,28,25]])
    sleeve(rubber,[[16,24,25],[19,30,29],[23,31,30],[42,32,30],[47,29,28]])
    for(const z of [21,25,39,43])sleeve(welt,[[z,30,29],[z+1,32,31],[z+2,30,29]])
    sleeve(jacket,[[45,26,24],[48,36,34],[55,39,35],[63,37,33],[74,42,38],[83,38,34],[101,47,41],[116,44,40],[175,51,45],[250,57,51]])
    sleeve(0x38404a,[[51,39,36],[53,40,37],[56,39,36]])
    if(!right)watch(group)
    finish(group)
    return group
  }
  hand(true)
  return hand(false)
}

function animate({gun,mag,slide,support,flash,reloadTime=1.2,flashTime=.13,light=()=>{}}){
  let lift=0,turn=0,tilt=0,yaw=0,pitch=0
  return function pose(frame,show,dt,aspect,motion,lamp,hidden){
    const {p}=frame
    const alpha=1-Math.exp(-18*dt)
    if(hidden)lift=0
    else lift+=((show?1:0)-lift)*alpha
    const rate=1/Math.max(dt,1/144)
    const clamp=x=>Math.max(-1,Math.min(1,x))
    turn+=(clamp(angle(p.yaw-yaw)*rate*.28)-turn)*alpha
    tilt+=(clamp((p.pitch-pitch)*rate*.28)-tilt)*alpha
    yaw=p.yaw;pitch=p.pitch
    gun.visible=lift>.012
    if(!gun.visible)return false
    const u=1-frame.reload/reloadTime
    const ramp=(a,b)=>{const t=Math.max(0,Math.min(1,(u-a)/(b-a)));return t*t*(3-2*t)}
    // Release, pull clear, reseat, then regrip. The supporting palm follows
    // the magazine base until it returns home instead of vanishing offscreen.
    const reload=ramp(0,.32)-ramp(.73,1)
    const reach=ramp(0,.22)-ramp(.78,1)
    const pull=ramp(.19,.48)-ramp(.53,.785)
    const cant=ramp(.38,.5)-ramp(.54,.66)
    const aim=p.aim*p.aim*(3-2*p.aim),hip=1-aim
    const sway=motion*hip,step=p.stride*Math.PI,pace=p.pace/4
    const kick=(frame.flash/flashTime)**2
    const x=Math.min(.144,aspect*.122)
    gun.position.set(x*hip+sway*(Math.cos(step)*.009*pace-turn*.018)-reload*.066,
      -.039-.074*hip-(1-lift)*.28+kick*.009+reload*.069-sway*(Math.abs(Math.sin(step))*.009*pace+tilt*.011),
      -.349-.029*aim-reload*.04+kick*.025)
    gun.rotation.set(.042*hip+kick*.123+reload*.14,.238*hip+reload*.33,-.084*hip+reload*.42-sway*turn*.06)
    slide.position.z=kick*.037
    mag.visible=pull>.002
    mag.position.set(-.038*cant,-.145*pull,.035*pull)
    support.position.set(mag.position.x-.009*reach,mag.position.y-.061*reach,mag.position.z+.036*reach)
    support.rotation.set(-.17*reach,-.22*reach,.11*reach)
    flash.visible=frame.flash>flashTime*.6
    light(p,kick,lamp)
    return true
  }
}
return {gloves,animate}
}
