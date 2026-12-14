import {LION,lionBodySize} from '../model/lionParameters';
import {EXPLORATION} from '../exploration/config';
import {evaluateSkill,type SkillKind,type SkillRule} from './rules';
import {DEFAULT_RANGE,SKILL_SPECS} from './skillCatalog';

export interface Point {x:number;z:number}
export const BOSS:Point={x:LION.x,z:LION.z};
const offset=(x:number,z:number):Point=>({x:BOSS.x+x,z:BOSS.z+z});
export const SAFE=offset(1,11);
export const NODES=[
  {...offset(-2,6),id:'ai_core_power',name:'Emergency shutdown',hold:1},
] as const;


export const CHARGE_LENGTH=9;
const bounds=lionBodySize();
export const CHARGE_HALF_WIDTH=bounds.width/2+Math.abs(bounds.xOffset)+EXPLORATION.radius;
const frontReach=bounds.depth/2+bounds.zOffset+EXPLORATION.radius;
const backReach=bounds.depth/2-bounds.zOffset+EXPLORATION.radius;
const chargeTravel=CHARGE_LENGTH-frontReach;
export const SWIPE_RADIUS=5.2;
export const SWIPE_HALF_ANGLE=Math.PI*.31;
export const SUBMIT_RADIUS=2;
export const CHARGE_WARNING=2.25;
export const FREEZE_SECONDS=6;
export const SWIPE_WARNING=1.4;
export const PULSE_WARNING=1.95,PULSE_RADIUS=4.8;
export const CALM_WINDOW=3,CALM_COOLDOWN=12;
export const AWAKEN_SECONDS=2.4;
const CHARGE_TIME=.82;
const LEASH=15;
const patrolRoute=[offset(-3,2.5),offset(2.8,2),offset(2,-3.8),offset(-2.8,-2.2)];

export type Phase='safe'|'awakening'|'patrol'|'alert'|'chase'|'chargeWarn'|'charge'|'chargeRecover'|'swipeWarn'|'swipeRecover'|'pulseWarn'|'pulseRecover'|'calmed'|'stunned'|'helperRun'|'lured'|'ghosted'|'return'|'complete';
export interface CombatState {
  phase:Phase;remaining:number;repaired:number;submit:number;elapsed:number;awakened:boolean;
  lion:Point;helper:Point;helperTarget:Point;signal:Point|null;yaw:number;helperYaw:number;
  origin:Point;cooldown:Record<SkillKind,number>;target:'player'|'helper'|'signal'|null;
}
const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.z-b.z);
const face=(a:Point,b:Point)=>Math.atan2(b.x-a.x,b.z-a.z);
function turn(from:number,to:number,step:number) {
  const delta=Math.atan2(Math.sin(to-from),Math.cos(to-from));
  return Math.abs(delta)<=step?to:from+Math.sign(delta)*step;
}
function moveToward(p:Point,to:Point,speed:number,dt:number,stopDistance=0) {
  const d=distance(p,to),travel=Math.max(0,d-stopDistance);
  if(travel<=.005)return true;
  const step=Math.min(travel,speed*dt)/d;
  p.x+=(to.x-p.x)*step;p.z+=(to.z-p.z)*step;
  return travel<=speed*dt;
}
export function inSwipe(origin:Point,yaw:number,player:Point) {
  const dx=player.x-origin.x,dz=player.z-origin.z,d=Math.hypot(dx,dz);
  return d<=SWIPE_RADIUS && dx*Math.sin(yaw)+dz*Math.cos(yaw)>=d*Math.cos(SWIPE_HALF_ANGLE);
}
export function canSubmit(s:CombatState) {
  return s.repaired<NODES.length && s.phase==='stunned' && s.remaining>0;
}
export function atMaintenance(p:Point){return distance(p,SAFE)<=2.5;}
function detects(s:CombatState,p:Point){
  const d=distance(s.lion,p);
  if(atMaintenance(p)||distance(p,BOSS)>LEASH||d>10+s.repaired*1.2)return false;
  const alignment=(p.x-s.lion.x)*Math.sin(s.yaw)+(p.z-s.lion.z)*Math.cos(s.yaw);
  return d<=3.6||alignment>=d*Math.cos((65+5*s.repaired)*Math.PI/180);
}
function initial(done:number):CombatState {
  const repaired=Number.isInteger(done)?Math.max(0,Math.min(NODES.length,done)):0;
  return {phase:repaired===NODES.length?'complete':'safe',remaining:0,repaired,submit:0,elapsed:0,awakened:repaired>0,
    lion:{...BOSS},helper:offset(-3,8),helperTarget:offset(-3,8),signal:null,yaw:LION.yaw,helperYaw:Math.PI,
    origin:{...BOSS},cooldown:{stun:0,lure:0,ghost:0},target:null};
}
export function createCombat(repaired=0,adaptive=false,precision=false) {
  const state=initial(repaired);
  let patrolIndex=0,relayStop=0,turnIndex=0,closing=0,calmCooldown=0;
  // The relay route is always available on the first approach and at least
  // every other turn. Close actions have a bounded approach, not infinite pursuit.
  const order=['chargeWarn','swipeWarn','chargeWarn','pulseWarn'] as const;
  let lastPlayer:Point|null=null,vx=0,vz=0;
  function predicted(p:Point,lead:number):Point{return {x:p.x+vx*lead,z:p.z+vz*lead};}
  function freezeFromAgent(player:Point){
    if(!precision||atMaintenance(player)||distance(player,BOSS)>LEASH||['safe','complete','awakening','stunned'].includes(state.phase))return false;
    transition('stunned',6);return true;
  }
  function calm(){
    if(!adaptive||calmCooldown>0||state.target!=='player'||(state.phase!=='swipeWarn'&&state.phase!=='pulseWarn'))return false;
    calmCooldown=CALM_COOLDOWN;
    transition('calmed',CALM_WINDOW);
    return true;
  }
  /** The campaign MacBook can redirect a telegraphed run to a paired beacon.
   * A signal run ends at the relay and never counts as a hit on the player. */
  function redirect(relay:Point,final:boolean){
    if(state.phase!=='chargeWarn'||state.target!=='player')return false;
    relayStop=final?12:3;
    state.target='signal';state.signal={...relay};state.remaining=.55;
    state.yaw=face(state.origin,relay);
    return true;
  }
  function transition(phase:Phase,remaining=0,target:CombatState['target']=null){
    state.phase=phase;state.remaining=remaining;state.target=target;state.submit=0;
    if(phase!=='ghosted'&&target!=='signal')state.signal=null;
  }
  function reset(done:number) {
    Object.assign(state,initial(done));patrolIndex=turnIndex=closing=calmCooldown=0;lastPlayer=null;vx=vz=0;
  }
  function awaken(){
    if(state.phase==='safe'&&!state.awakened){state.awakened=true;transition('awakening',AWAKEN_SECONDS,'player');}
  }
  function start(){
    if(state.phase==='safe'){state.awakened=true;transition('patrol');}
  }
  function check(rule:SkillRule,player:Point,signalPoint?:Point) {
    if(atMaintenance(player))return {ok:false,message:'Leave the maintenance area before sending skills to the lawn devices.'};
    if(rule.kind==='stun'&&state.phase!=='chargeWarn')return {ok:false,message:'Press Q when L001 winds up its charge.'};
    const result=evaluateSkill(rule,{phase:state.phase,distance:distance(state.lion,player),cooldown:state.cooldown[rule.kind],
      helperReady:distance(state.helper,player)<=(rule.maxRange??DEFAULT_RANGE)&&state.target!=='helper'});
    if(result.ok&&rule.kind==='ghost'&&signalPoint&&
       (!Number.isFinite(signalPoint.x)||!Number.isFinite(signalPoint.z)||distance(signalPoint,BOSS)>LEASH||distance(signalPoint,player)>(rule.maxRange??DEFAULT_RANGE)+1e-6)){
      return {ok:false,message:'The beacon must land on the lawn within the skill range.'};
    }
    return result;
  }
  function flank(rule:SkillRule,player:Point) {
    const angle=face(state.lion,player)+(rule.side==='left'?-1:1)*Math.PI/2;
    const point={x:state.lion.x+5.5*Math.sin(angle),z:state.lion.z+5.5*Math.cos(angle)};
    // The projected flank stays on the lawn, including when the lion is near its leash.
    if(distance(point,BOSS)>LEASH)moveToward(point,BOSS,Infinity,1,LEASH);
    return point;
  }
  function cast(rule:SkillRule,player:Point,signalPoint?:Point) {
    const result=check(rule,player,signalPoint);
    if(!result.ok)return result;
    const spec=SKILL_SPECS[rule.kind];
    state.cooldown[rule.kind]=rule.kind==='stun'?FREEZE_SECONDS:spec.cooldown;
    if(rule.kind==='stun')transition('stunned',FREEZE_SECONDS);
    else if(rule.kind==='lure'){
      state.helperTarget=flank(rule,player);
      state.helperYaw=face(state.helper,state.helperTarget);
      transition('helperRun',spec.duration,'helper');
    }else{
      transition('ghosted',spec.duration,'signal');
      state.signal=signalPoint?{...signalPoint}:flank(rule,player);
    }
    return result;
  }
  function pursue(point:Point,speed:number,dt:number,stopDistance=0){
    if(distance(state.lion,point)>stopDistance+.005){
      state.yaw=turn(state.yaw,face(state.lion,point),dt*3.4);
      moveToward(state.lion,point,speed,dt,stopDistance);
    }
  }
  function step(dt:number,player:Point,holding:boolean):'hit'|'repair'|null{
    if(!Number.isFinite(dt)||dt<=0||state.phase==='safe'||state.phase==='complete')return null;
    if(precision){
      const old=lastPlayer,k=Math.min(1,dt*9);
      if(old){
        const dx=(player.x-old.x)/dt,dz=(player.z-old.z)/dt,speed=Math.hypot(dx,dz),q=speed>7?7/speed:1;
        vx+=(dx*q-vx)*k;vz+=(dz*q-vz)*k;
      }
      lastPlayer={...player};
    }
    const before=state.remaining;
    calmCooldown=Math.max(0,calmCooldown-dt);
    state.elapsed+=dt;state.remaining=Math.max(0,before-dt);
    for(const id of ['stun','lure','ghost'] as const)state.cooldown[id]=Math.max(0,state.cooldown[id]-dt);
    if(state.phase==='awakening'){
      state.yaw=turn(state.yaw,face(state.lion,player),dt*1.6);
      if(!state.remaining)transition('safe');
      return null;
    }
    if(state.target!=='helper'){
      const follow={x:player.x-1.5,z:player.z+1.3};
      if(distance(state.helper,follow)>.6){
        state.helperYaw=face(state.helper,follow);moveToward(state.helper,follow,6,dt,.4);
      }
    }
    switch(state.phase){
      case 'patrol':{
        if(detects(state,player)){transition('alert',Math.max(.45,.9-state.repaired*.16),'player');break;}
        const waypoint=patrolRoute[patrolIndex];pursue(waypoint,1.1+state.repaired*.2,dt);
        if(distance(state.lion,waypoint)<.08)patrolIndex=(patrolIndex+1)%patrolRoute.length;
        break;
      }
      case 'alert':
        if(atMaintenance(player)||distance(player,BOSS)>LEASH){transition('return');break;}
        state.yaw=turn(state.yaw,face(state.lion,player),dt*3.4);
        if(!state.remaining){closing=0;transition('chase',0,'player');}
        break;
      case 'chase':{
        if(atMaintenance(player)||distance(player,BOSS)>LEASH){transition('return');break;}
        const d=distance(state.lion,player);
        const move=adaptive?order[turnIndex%order.length]:'chargeWarn';
        const reach=move==='swipeWarn'?SWIPE_RADIUS-.65:move==='pulseWarn'?PULSE_RADIUS-.55:7;
        if(d>reach&&closing<2.5){
          if(d<=7)closing+=dt;
          pursue(precision?predicted(player,.24):player,(precision?3.75:2.8)+state.repaired*.36,dt,reach-.2);break;
        }
        if(d>7){pursue(precision?predicted(player,.24):player,precision?3.75:2.8,dt,6.8);break;}
        state.origin={...state.lion};state.yaw=face(state.lion,precision?predicted(player,.22):player);
        turnIndex++;
        if(d>reach||move==='chargeWarn')transition('chargeWarn',CHARGE_WARNING,'player');
        else transition(move,move==='swipeWarn'?SWIPE_WARNING:PULSE_WARNING,'player');
        break;
      }
      case 'chargeWarn':
        // Track only during the initial tell. The lane is locked for the final .95 s:
        // changing direction then consistently beats a commitment to your old path.
        if(precision&&state.target==='player'&&state.remaining>.95)
          state.yaw=turn(state.yaw,face(state.origin,predicted(player,.27)),dt*2.2);
        if(!state.remaining)transition('charge',CHARGE_TIME,state.target);
        break;
      case 'charge':{
        if(state.target==='signal'&&state.signal){
          const t=1-state.remaining/CHARGE_TIME;
          state.lion.x=state.origin.x+(state.signal.x-state.origin.x)*t;
          state.lion.z=state.origin.z+(state.signal.z-state.origin.z)*t;
          if(!state.remaining)transition('stunned',relayStop);
          break;
        }
        const dx=Math.sin(state.yaw),dz=Math.cos(state.yaw),travel=chargeTravel*(1-state.remaining/CHARGE_TIME);
        state.lion.x=state.origin.x+dx*travel;state.lion.z=state.origin.z+dz*travel;
        const px=player.x-state.origin.x,pz=player.z-state.origin.z,along=px*dx+pz*dz;
        const previous=chargeTravel*(1-before/CHARGE_TIME);
        const hit=!atMaintenance(player)&&along>=Math.max(0,previous-backReach)&&along<=travel+frontReach&&Math.abs(px*dz-pz*dx)<=CHARGE_HALF_WIDTH;
        if(hit||!state.remaining)transition('chargeRecover',1.75-state.repaired*.15);
        if(hit)return 'hit';
        break;
      }
      case 'swipeWarn':
        if(precision&&state.remaining>.58)state.yaw=turn(state.yaw,face(state.origin,predicted(player,.13)),dt*1.8);
        if(!state.remaining){
          transition('swipeRecover',1.5-state.repaired*.12);
          if(!atMaintenance(player)&&inSwipe(state.lion,state.yaw,player))return 'hit';
        }
        break;
      case 'pulseWarn':
        if(!state.remaining){
          transition('pulseRecover',1.65);
          if(!atMaintenance(player)&&distance(state.origin,player)<=PULSE_RADIUS)return 'hit';
        }
        break;
      case 'calmed':case 'pulseRecover':case 'swipeRecover':case 'chargeRecover':
        if(!state.remaining)transition('return');
        break;
      case 'helperRun':
        if(!state.remaining){transition('return');break;}
        if(moveToward(state.helper,state.helperTarget,7.5,dt))transition('lured',state.remaining,'helper');
        pursue(state.helper,2.8,dt,2.55);
        break;
      case 'lured':
        pursue(state.helper,2.8,dt,2.55);
        break;
      case 'ghosted':
        if(state.signal)pursue(state.signal,3.2,dt,1.85);
        break;
      case 'return':
        pursue(BOSS,3.1,dt);if(distance(state.lion,BOSS)<.06)transition('patrol');
        break;
    }
    if(['stunned','lured','ghosted'].includes(state.phase)&&!state.remaining){
      transition('return');return null;
    }
    if(!canSubmit(state))return null;
    const node=NODES[state.repaired];
    if(!holding||distance(node,player)>SUBMIT_RADIUS){state.submit=0;return null;}
    state.submit=Math.min(1,state.submit+dt/node.hold);
    if(state.submit<1-1e-6)return null;
    state.repaired++;
    transition('complete');
    return 'repair';
  }
  return {state,awaken,start,reset,step,check,cast,redirect,calm,freezeFromAgent,get calmCooldown(){return calmCooldown;}};
}
