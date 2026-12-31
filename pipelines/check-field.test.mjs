import assert from 'node:assert/strict'
import test from 'node:test'
import {locomotion,firearm,threats} from '../sdk/artery-fps.js'
import {Action,sampleAction,throwOrigin} from '../sdk/artery-actors.js'

test('locomotion uses a supplied terrain and lean collider at different tick rates',()=>{
  const {advance,body,eyes}=locomotion({
    floor:z=>z*.1,solid:(_,x)=>x>.15,
    move:(_,p,x,z)=>{p.x+=x;p.z+=z},paceAt:()=>.5
  })
  for(const hz of [60,120,144]){
    const p={...body(),x:0,z:0,yaw:0,pitch:0}
    for(let i=0;i<hz;i++)advance({p},1/hz,1,0,false,false,1)
    assert(Math.abs(p.vz+1.85)<.001)
    assert(eyes(p).x<=.15&&eyes(p).x>.1)
    assert.equal(eyes(p).y,p.eye+p.z*.1)
  }
})
test('a different weapon handles dry fire, cooldown and cancelled reload',()=>{
  const events=[]
  const gun=firearm({capacity:2,interval:.1,reloadTime:.63,signal:(_,cue)=>events.push(cue)})
  const g=gun.initial()
  assert(!gun.fire(g));gun.equip(g)
  assert(gun.fire(g));assert(!gun.fire(g));gun.tick(g,.2)
  assert(gun.fire(g));gun.tick(g,.1)
  assert(!gun.fire(g));assert.equal(g.reload,.63)
  gun.equip(g);gun.tick(g,1);assert.equal(g.ammo,0)
  gun.equip(g);gun.reload(g);gun.tick(g,.63);assert.equal(g.ammo,2)
  assert.deepEqual(events,['draw','fire','fire','out','stow','draw','out','in'])
  assert.throws(()=>firearm({capacity:0}))
})
test('different actor ids and states, cover cancellation, lock and recovery',()=>{
  const states={ACTIVE:12,WIND:13}
  const a={id:85,x:0,z:-2,delay:0,state:12},eye={x:0,y:1.6,z:0}
  const attacks=[]
  const {attack}=threats({
    profile:()=>({reach:5,wind:.5,rest:1,start:0,speedOfApproach:1}),
    sight:g=>g.seen,release:(_,a)=>attacks.push(a.targetX)
  })
  const run=(n,seen=true)=>{while(n--)attack({seen},a,eye,1/60,states)}
  run(10);assert.equal(a.state,13)
  run(30,false);assert.equal(a.state,12);assert.deepEqual(attacks,[])
  run(19);eye.x=1;run(21);assert.deepEqual(attacks,[0])
  run(12);assert.deepEqual(attacks,[0])
  a.state=16;run(120);assert.deepEqual(attacks,[0])
})
test('authored poses remain finite and deterministic through seek and release',()=>{
  for(const action of Object.values(Action))for(let f=0;f<=60;f++){
    const v=sampleAction(action,f/60)
    assert.equal(v.length,6);assert(v.every(Number.isFinite))
    assert.deepEqual(v,sampleAction(action,f/60))
  }
  const a=throwOrigin({x:1,z:0,aim:0},0),b=throwOrigin({x:1,z:0,aim:Math.PI},0)
  assert(Math.abs(a.x+b.x-2)<.001&&Math.abs(a.z+b.z)<.001)
})
test('with a squad, only one may wind up at a time, and a lost nerve stops the attack',()=>{
  const states={ACTIVE:1,WIND:2},eye={x:0,y:1.5,z:0},released=[]
  const squad={busy:null,rand:()=>.5,takeTurn(m,seconds){if(this.busy?.turn>0)return false;m.turn=seconds;this.busy=m;return true}}
  const foes=[-1,1].map(x=>({x,z:-3,delay:0,state:1,mind:{squad,turn:0,shaken:false,finish(){this.turn=0}}}))
  const {attack}=threats({
    profile:()=>({reach:5,wind:.5,rest:9,start:0,speedOfApproach:1}),sight:()=>true,
    move:()=>assert.fail('the squad does the walking'),mind:(_,a)=>a.mind,release:(_,a)=>released.push(a.x)
  })
  const step=()=>{for(const a of foes){a.mind.turn=Math.max(0,a.mind.turn-1/60);attack({},a,eye,1/60,states)}}
  step();assert.deepEqual(foes.map(a=>a.state),[2,1])
  for(let i=0;i<31;i++)step()
  assert.deepEqual(released,[-1])
  step();assert.equal(foes[1].state,2)
  foes[1].mind.shaken=true;step()
  assert.equal(foes[1].state,1);assert.equal(foes[1].mind.turn,0)
  assert.deepEqual(released,[-1])
})
