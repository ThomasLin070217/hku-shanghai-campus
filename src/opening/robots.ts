import {cds1Z} from '../model/scaleCalibration';
import * as T from 'three';
import {createOpeningRobot,createOpeningRobotAssets,createOpeningRobotBlackboard,ROBOT,type OpeningRobot,type OpeningRobotState,type OpeningRobotGrabPhase,type OpeningRobotBlackboard} from './robot';
import {OPENING as O} from './spatialLayout';
import {ROBOT_BODY} from '../exploration/actorBodies';
import type {Navigation} from '../exploration/navigation';

/**
 * Thomas opening fleet: eight visible entrance guards, then physical deployment to B5/B6/B4 patrols.
 *
 * Each unit keeps the single-robot contract from `robot.ts` (shared
 * CharacterPhysics, visibility-gated chase, verified patrol legs). The manager only
 * aggregates their state; it never teleports or directly damages the player.
 *
 * Fleet-level work lives here:
 *  - one shared shell pool (T25): eight units draw the same merged body/head buffers;
 *  - one blackboard (T28): a real sighting becomes a stale point plus an alert level;
 *  - shadow ranking (T26): only the nearest `ROBOT.shadowUnits` keep shadows and lights;
 *  - per-unit far update tiering (T27) is handled inside `robot.ts`;
 *  - spacing (task 3C): every simulated tick hands each unit the others' live positions,
 *    and `robot.ts` bears away from one that is close ahead (never during a chase). No new
 *    physics, no teleport.
 */

export interface OpeningFleetUpdate{
 grab:{phase:OpeningRobotGrabPhase;id:string;position:T.Vector3}|null;
 caught:boolean;
 warning:number;
 state:OpeningRobotState;
 states:Record<string,OpeningRobotState>;
 chasing:boolean;
}

export interface OpeningFleet{
 root:T.Group;
 update(dt:number,player:T.Vector3,active:boolean,paused:boolean,contactEnabled?:boolean):OpeningFleetUpdate;
 acknowledgeContact():void;
 releaseGrab(id:string,pushed:boolean):boolean;
 reset():void;
 standby(visible:boolean):OpeningFleetUpdate;
 dispose():void;
 readonly units:readonly OpeningRobot[];
 readonly count:number;
 /** Shared awareness, exposed for the offline coordination checks. */
 readonly blackboard:OpeningRobotBlackboard;
}

const PRIORITY:Record<OpeningRobotState,number>={patrol:0,scanning:1,search:2,chase:3,caught:4};

export function createOpeningFleet(world:Navigation):OpeningFleet{
 const root=new T.Group();root.name='Opening_robot_fleet';
 const assets=createOpeningRobotAssets();
 const blackboard=createOpeningRobotBlackboard();
 let peaceful=true;
 const units=O.robotRoutes.map((route,index)=>{
  const post=O.robotFormation[index];
  const approach:[number,number,number][]=[post,[post[0],0,-46],[58,0,-46],[58,0,-48]];
  if(index===5)approach.push([24,0,-48],[18,0,-48],[18,0,-26]);
  if(index===7)approach.push([24,0,-48],[24,0,-26],[24,0,-6],[24,0,cds1Z(13)],[50,0,cds1Z(13)]);
  const unit=createOpeningRobot(world,{route,approach,startIndex:0,initialYaw:Math.PI,standby:()=>peaceful,solidPlayer:true,solidActors:true,grabAttack:true,id:'opening-robot-'+index,visualHz:8,rangeScale:.82,angleScale:.9,confirmScale:1.2,speedScale:.95,assets,blackboard});
  root.add(unit.root);
  return unit;
 });
 const contacts=world.actorBodies?.add(units.length,i=>'opening-robot-'+i);
 function syncContact(i:number,visible:boolean){
  if(!contacts)return;
  const b=contacts.bodies[i],p=units[i].position;
  b.x=p.x;b.y=p.y;b.z=p.z;b.radius=ROBOT_BODY.radius;b.height=ROBOT_BODY.height;b.visible=visible;
 }
 for(let i=0;i<units.length;i++)syncContact(i,true);
 let last:OpeningFleetUpdate={grab:null,caught:false,warning:0,state:'patrol',states:{},chasing:false};
 /** Each unit's view of the others: live feet positions, used for gentle spacing only. */
 const others=units.map((_,index)=>units.filter((_,j)=>j!==index).map(unit=>unit.position));

 /** Player position the shadow budget was last ranked against; standby reuses it. */
 const lastPlayer=new T.Vector3();
 {
  for(const post of O.robotFormation)lastPlayer.add(new T.Vector3(post[0],post[1],post[2]));
  lastPlayer.divideScalar(O.robotFormation.length);
 }
 const shadows=units.map(()=>true);
 let shadowClock=ROBOT.shadowInterval;
 const rankedAt=new T.Vector3(Number.POSITIVE_INFINITY,0,Number.POSITIVE_INFINITY);

 /**
  * Keep the nearest `ROBOT.shadowUnits` units shadowed and lit. The margin stops the
  * last slot from flapping while two units sit at almost the same distance.
  */
 const rankShadows=(player:T.Vector3)=>{
  const distances=units.map(unit=>Math.hypot(unit.position.x-player.x,unit.position.z-player.z));
  const order=distances.map((_,index)=>index).sort((a,b)=>distances[a]-distances[b]);
  const cutoff=distances[order[Math.min(order.length-1,ROBOT.shadowUnits-1)]];
  const keep=new Set<number>(order.slice(0,ROBOT.shadowUnits));
  for(let index=0;index<units.length;index++){
   if(keep.has(index))continue;
   if(shadows[index]&&distances[index]<=cutoff+ROBOT.shadowHysteresis)keep.add(index);
  }
  const chosen=new Set([...keep].sort((a,b)=>distances[a]-distances[b]).slice(0,ROBOT.shadowUnits));
  for(let index=0;index<units.length;index++)shadows[index]=chosen.has(index);
 };

 function update(dt:number,player:T.Vector3,active:boolean,paused:boolean,contactEnabled=true):OpeningFleetUpdate{
  root.visible=active;
  lastPlayer.copy(player);
  // Re-rank at a low fixed rate (and after a real move) so the last shadow slot cannot flap.
  shadowClock+=Math.max(0,dt);
  if(shadowClock>=ROBOT.shadowInterval||rankedAt.distanceToSquared(player)>0.25){
   shadowClock=0;rankedAt.copy(player);rankShadows(player);
  }
  if(peaceful&&active){peaceful=false;for(const [index,unit] of units.entries())unit.update(0,player,active,true,shadows[index]);}
  for(const [i,unit] of units.entries()){unit.root.visible=active;syncContact(i,active);}
  // Render reads reuse the last simulation aggregate; do not rebuild eight snapshots per frame.
  if(!active||paused||!(dt>0))return last;
  blackboard.tick(dt);
  let caught=false,warning=0,best:OpeningRobotState='patrol';
  const states:Record<string,OpeningRobotState>={};
  let grab:OpeningFleetUpdate['grab']=null;
  // Do not let a second unit stack another hold on the player while a first
  // one is already drawing back its arms or holding them.
  let grabbing=units.find(unit=>unit.grab!==null);
  for(const [index,unit] of units.entries()){
   const result=unit.update(dt,player,active,paused,shadows[index],others[index],contactEnabled&&(!grabbing||grabbing===unit));
   syncContact(index,active);
   const id=String(unit.root.userData.fleetId??unit.root.name);
   states[id]=result.state;
   if(result.grab){grabbing=unit;grab={id,phase:result.grab,position:unit.position};}
   else if(grabbing===unit)grabbing=undefined;
   caught=caught||result.caught;
   warning=Math.max(warning,result.warning);
   if(PRIORITY[result.state]>PRIORITY[best])best=result.state;
  }
  last={grab,caught,warning,state:best,states,chasing:Object.values(states).some(s=>s==='chase'||s==='caught')};
  return last;
 }
 return{
  root,
  update,
  acknowledgeContact(){
   for(const unit of units)unit.acknowledgeContact();
   for(const id in last.states)if(last.states[id]==='caught')last.states[id]='chase';
   last={...last,grab:null,caught:false,state:'chase',chasing:true};
  },
  releaseGrab(id,pushed){
   if(last.grab?.id!==id)return false;
   const unit=units.find(u=>String(u.root.userData.fleetId??u.root.name)===id);
   if(!unit?.releaseGrab(pushed))return false;
   last.states[id]='chase';
   last={...last,grab:null,caught:false,state:'chase',chasing:true};
   return true;
  },
  standby(visible:boolean){
   root.visible=visible;
   rankShadows(lastPlayer);
   if(!peaceful){peaceful=true;for(const [index,unit] of units.entries())unit.update(0,lastPlayer,visible,true,shadows[index]);}
   for(const [index,unit] of units.entries()){unit.root.visible=visible;syncContact(index,visible);}
   return last;
  },
  reset(){
   for(const [i,unit] of units.entries()){unit.reset();syncContact(i,root.visible);}
   blackboard.reset();
   last={grab:null,caught:false,warning:0,state:'patrol',states:{},chasing:false};
  },
  dispose(){
   for(const unit of units)unit.dispose();
   contacts?.remove();
   assets.dispose();
   root.removeFromParent();
  },
  units,
  blackboard,
  get count(){return units.length;},
 };
}
