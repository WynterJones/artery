import assert from 'node:assert/strict'
import test from 'node:test'
import {lockTexels} from '../studio/src/renderer.js'

test('a spot in the world keeps its place inside a shadow pixel wherever the camera goes',()=>{
  const size=2048,where=(cx,cy)=>{
    // An orthographic sun that covers 72 by 56 metres, centred on the camera
    const vp=new Float32Array(16)
    vp[0]=2/72;vp[5]=2/56;vp[15]=1
    vp[12]=-cx*vp[0];vp[13]=-cy*vp[5]
    lockTexels(vp,size)
    return [vp[0]*3.7+vp[12],vp[5]*-2.2+vp[13]].map(v=>{const t=v*size/2;return t-Math.floor(t)})
  }
  const [x,y]=where(0,0)
  for(let i=1;i<200;i++){
    const at=where(i*.0137,i*-.0091)
    assert(Math.abs(at[0]-x)<.01&&Math.abs(at[1]-y)<.01,'moved '+i)
  }
})
