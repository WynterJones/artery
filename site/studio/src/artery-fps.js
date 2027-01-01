// Metres, +Y up, yaw zero faces -Z. Simulation owns collision and events.
// Call advance/attack with a fixed step no larger than 1/60 second.
const bearing=(a,b)=>Math.atan2(b.x-a.x,a.z-b.z)
export function locomotion({floor,solid,move,paceAt=()=>1,footstep=()=>{},
  standing=1.55,low=.98,walk=3.7,runSpeed=6,slow=1.9,peek=.42}){
  const approach=(value,target,step)=>Math.max(value-step,Math.min(value+step,target))
  const body=()=>({vx:0,vz:0,eye:standing,lean:0,aim:0,pace:0,stride:0})
  // The camera and sight ray must agree even when a player peeks around a door.
  function eyes(p){
    return {x:p.x+peek*p.lean*Math.cos(p.yaw),z:p.z+peek*p.lean*Math.sin(p.yaw),
      y:floor(p.z)+p.eye,yaw:p.yaw,pitch:p.pitch}
  }
  function room(g,p,side){
    for(let i=1;i<=12;i++){
      const d=side*peek*i/12
      if(solid(g,p.x+d*Math.cos(p.yaw),p.z+d*Math.sin(p.yaw),.13))return (i-1)/12
    }
    return 1
  }
  // Red Ash player.blood uses 60 Hz ticks. Exponentiate the velocity response for partial steps.
  function advance(g,dt,forward=0,right=0,sprint=false,crouch=false,lean=0){
    const p=g.p,s=Math.sin(p.yaw),c=Math.cos(p.yaw)
    const aiming=g.zoom&&g.drawn&&!g.reload
    const run=sprint&&forward>.3&&!crouch&&!aiming&&!g.cooldown
    p.eye=approach(p.eye,crouch?low:standing,3.6*dt)
    p.aim=approach(p.aim,aiming?1:0,6*dt)
    const terrain=paceAt(g,p)
    const speed=(run?runSpeed:crouch?slow:walk)*(1-.35*p.aim)*terrain/Math.max(1,Math.hypot(forward,right))
    const response=1-.72**(dt*60)
    p.vx+=((forward*s+right*c)*speed-p.vx)*response
    p.vz+=((-forward*c+right*s)*speed-p.vz)*response
    const {x,z}=p
    move(g,p,p.vx*dt,p.vz*dt)
    if(p.x===x||Math.abs(p.vx)<.001)p.vx=0
    if(p.z===z||Math.abs(p.vz)<.001)p.vz=0
    const travel=Math.hypot(p.x-x,p.z-z)
    const stride=p.stride
    p.stride+=travel/(crouch?1.18:1.58)
    p.pace=approach(p.pace,dt?travel/dt:0,dt*36)
    if(Math.floor(p.stride)>Math.floor(stride))footstep(g,p)
    // Re-check the current side even on release. A turn can close the gap in one frame.
    p.lean=approach(p.lean,lean,6*dt)
    if(p.lean)p.lean=Math.sign(p.lean)*Math.min(Math.abs(p.lean),room(g,p,Math.sign(p.lean)))
  }
  return {body,eyes,advance}
}

// Store all timers on the simulation object so save, pause and replay agree.
export function firearm({capacity=15,reloadTime=1.2,interval=.24,flashTime=.13,signal=()=>{}}={}){
  if(!Number.isInteger(capacity)||capacity<1||![reloadTime,interval,flashTime].every(x=>Number.isFinite(x)&&x>0))throw RangeError('Invalid firearm profile')
  function equip(g){
    g.drawn=!g.drawn;g.zoom=false;g.reload=0
    signal(g,g.drawn?'draw':'stow')
  }
  function reload(g){
    if(!g.drawn||g.reload||g.ammo>=capacity)return false
    g.reload=reloadTime;signal(g,'out');return true
  }
  function fire(g){
    if(!g.drawn||g.cooldown>0||g.reload)return false
    if(!g.ammo){reload(g);return false}
    g.ammo--;g.cooldown=interval;g.flash=flashTime;signal(g,'fire')
    return true
  }
  function tick(g,dt){
    g.cooldown=Math.max(0,g.cooldown-dt);g.flash=Math.max(0,g.flash-dt)
    if(g.reload>0&&(g.reload=Math.max(0,g.reload-dt))===0){
      g.ammo=capacity;signal(g,'in')
    }
  }
  return {initial:()=>({ammo:capacity,drawn:false,reload:0,flash:0,cooldown:0}),equip,reload,fire,tick,reloadTime,flashTime}
}

// The caller defines the actor states, visibility, pathing and release effects.
// Running out of sight cancels the tell. Aim locks before impact to allow evasion.
// Give an actor a `mind` and its squad (artery-mind.js) does the walking and says who may attack when.
/** What somebody you're up against is doing. */
export const FoeState=Object.freeze({ASLEEP:0,ACTIVE:1,WIND:2,DOWN:3})

export function threats({profile,sight,move,seek=()=>{},warn=()=>{},release,mind=(g,a)=>a.mind??null}){
  function intercept(a,eye){
    a.aim=bearing(a,eye)
    a.targetX=eye.x;a.targetZ=eye.z
    a.targetY=eye.y-.16
  }

  function attack(g,a,eye,dt,state){
    if(a.state!==state.ACTIVE&&a.state!==state.WIND)return
    const beat=profile(a),dist=Math.hypot(a.x-eye.x,a.z-eye.z)
    const sees=sight(g,eye,a)
    const m=mind(g,a)
    a.delay-=dt
    if(m){
      if(a.state===state.ACTIVE){
        if(a.delay>0||dist>beat.reach||!sees||!m.squad.takeTurn(m,beat.wind+.2))return
        a.state=state.WIND;a.delay=beat.wind
        intercept(a,eye)
        warn(g,a,beat)
        return
      }
      // Losing their nerve stops the attack, whatever stage it's at.
      if(m.shaken||m.turn<=0){
        m.turn=0;a.state=state.ACTIVE;a.delay=Math.max(.18,beat.rest*.3)
        return
      }
    }
    if(a.state===state.ACTIVE){
      if(!sees){
        seek(g,a,eye,dt)
        return
      }
      if(dist>beat.reach*.82&&a.delay<.45){
        const v=dt*beat.speedOfApproach,dir=bearing(a,eye)
        move(g,a,Math.sin(dir)*v,-Math.cos(dir)*v)
      }
      if(a.delay>0||dist>beat.reach)return
      a.state=state.WIND;a.delay=beat.wind
      intercept(a,eye)
      warn(g,a,beat)
      return
    }
    if(!sees){
      if(m)m.turn=0
      a.state=state.ACTIVE;a.delay=.18
      return
    }
    // Track briefly, then commit. A sidestep after the tell evades the attack.
    if(a.delay>beat.wind*.62)intercept(a,eye)
    if(a.delay>0)return
    // The tell never changes length. The wait between them does, so a fight can't be learned by heart.
    a.state=state.ACTIVE;a.delay=beat.rest*(m?.9+m.squad.rand()*.35:1)
    a.release=.19;a.since=0
    m?.finish()
    release(g,a,eye,beat,dist)
  }
  return {attack, firstMove:a=>profile(a).start,
    windup:a=>Math.max(0,Math.min(1,1-a.delay/profile(a).wind))}
}
