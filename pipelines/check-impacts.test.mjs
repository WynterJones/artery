import assert from 'node:assert/strict'
import test from 'node:test'
import {impactMarks} from '../sdk/artery-impacts.js'

// Just enough of Three.js to count what gets placed where. How it looks is checked in a browser.
const vector=()=>({x:0,y:0,z:0,set(x,y,z){this.x=x;this.y=y;this.z=z;return this},copy(v){return this.set(v.x,v.y,v.z)},addScaledVector(v,k){return this.set(this.x+v.x*k,this.y+v.y*k,this.z+v.z*k)},setScalar(k){return this.set(k,k,k)}})
class Vector3{constructor(x=0,y=0,z=0){Object.assign(this,vector());this.set(x,y,z)}}
class Color{set(v){this.v=v;return this}multiplyScalar(){return this}}
class Object3D{constructor(){this.position=vector();this.scale=vector();this.rotation=vector();this.quaternion={setFromUnitVectors(){}};this.matrix={}}rotateZ(){}updateMatrix(){this.matrix={...this.position,size:this.scale.x}}}
class InstancedMesh{constructor(g,m,n){this.max=n;this.at=[];this.instanceMatrix={setUsage(){}};this.instanceColor={}}setMatrixAt(i,m){assert(i<this.max);this.at[i]=m}setColorAt(i){assert(i<this.max)}}
class BufferGeometry{setAttribute(){}setIndex(){}}
const T={Vector3,Color,Object3D,InstancedMesh,BufferGeometry,BoxGeometry:class{},MeshBasicMaterial:class{},Float32BufferAttribute:class{}}
const wall={x:1,y:1.2,z:-3,normal:{x:0,y:0,z:1},material:'brick'}

test('marks sit just off the wall, and the oldest makes room for the newest',()=>{
  const m=impactMarks(T,{add(){}},{marks:4,bits:20}),[rims,holes]=m.meshes
  for(let i=0;i<6;i++)m.hit({...wall,x:i})
  assert.equal(rims.count,4)
  assert.deepEqual(rims.at.map(a=>a.x),[4,5,2,3])
  for(const mesh of [rims,holes])for(const a of mesh.at)assert(a.z>-2.99&&a.z<-2.95,'close enough to touch, far enough not to flicker')
  assert(holes.at[0].z>rims.at[0].z)
})

test('bits land on the floor and stop costing anything',()=>{
  const m=impactMarks(T,{add(){}},{bits:20}),bits=m.meshes[2]
  m.hit(wall,{floor:-.5})
  assert.equal(bits.at.length,9);assert(bits.at.every(b=>b.size===0),'nothing shows at the origin before the first step')
  for(let i=0;i<120;i++){m.step(1/60);for(const b of bits.at)assert(b.y>=-.5)}
  assert(bits.at.every(b=>b.size===0))
  bits.instanceMatrix.needsUpdate=false
  m.step(1/60)
  assert.equal(bits.instanceMatrix.needsUpdate,false)
  m.reset();assert.equal(bits.count,0)
})

test('a shot that hit nothing solid leaves nothing',()=>{
  const m=impactMarks(T,{add(){}})
  m.hit({x:0,y:0,z:0,normal:null})
  assert.equal(m.meshes[0].count,0)
})
