import * as T from 'three';
import {EXPLORATION as C} from '../exploration/config';
import {cylinderBlocksStep,type ActorBody} from '../exploration/actorBodies';
import type {Navigation} from '../exploration/navigation';
import {cds1Z} from '../model/scaleCalibration';
import {openingRobotLineClear} from './robot';

export const DOG={radius:.43,height:.97,patrolSpeed:1.05,chaseSpeed:1.95,range:8.4,biteReach:1.26,biteRise:.62,windup:.38,cooldown:1.65} as const;
const TAU=2*Math.PI;
const ROUTE=[[48.2,cds1Z(13.5)],[45,cds1Z(13.5)],[42,cds1Z(15)],[47,cds1Z(17)]] as const;
export type RobotDogMode='standby'|'patrol'|'chase'|'windup'|'recover';
export interface RobotDogUpdate {bit:boolean;id?:string;warning:boolean}

export function createOpeningRobotDogs(world:Navigation){
 const root=new T.Group();root.name='Opening_robot_dogs';root.userData.dynamicGameplay=true;
 const shape=new T.BoxGeometry(1,1,1);
 const alloy=new T.MeshStandardMaterial({color:0xcbd6dc,metalness:.32,roughness:.51});
 const joints=new T.MeshStandardMaterial({color:0x303842,metalness:.10,roughness:.71});
 const led=new T.MeshStandardMaterial({color:0x31846a,emissive:0x26dcab,emissiveIntensity:.6});
 const id='opening-robot-dog-0',model=new T.Group();model.name=id;root.add(model);
 const body=new T.Group();model.add(body);
 function box(parent:T.Object3D,m:T.Material,x:number,y:number,z:number,w:number,h:number,d:number,name:string){
  const mesh=new T.Mesh(shape,m);mesh.name=name;mesh.position.set(x,y,z);mesh.scale.set(w,h,d);parent.add(mesh);
  return mesh;
 }
 box(body,alloy,0,.70,.035,.46,.29,.77,'Armored chassis');
 box(body,joints,0,.57,.035,.39,.12,.84,'Undercarriage');
 const head=new T.Group();head.position.set(0,.73,-.39);body.add(head);
 box(head,alloy,0,.035,-.085,.32,.23,.34,'Sensor head');
 box(head,led,0,.035,-.262,.24,.068,.018,'Optical strip');
 const jaw=new T.Group();jaw.position.set(0,-.071,-.045);head.add(jaw);
 box(jaw,joints,0,-.018,-.11,.27,.058,.29,'Pivot jaw');
 box(body,joints,0,.865,.22,.37,.08,.27,'Back electronics');
 const legs:{hip:T.Group;knee:T.Group;side:number}[]=[];
 for(const z of [-.265,.32])for(const side of [-1,1]){
  const hip=new T.Group();hip.position.set(side*.21,.598,z);body.add(hip);
  const knee=new T.Group();knee.position.y=-.265;hip.add(knee);
  box(hip,alloy,0,-.135,0,.109,.29,.111,'Upper leg');
  box(knee,joints,0,-.137,0,.084,.29,.09,'Lower leg');
  box(knee,joints,0,-.29,-.015,.109,.063,.125,'Foot pad');
  legs.push({hip,knee,side:side*(z<0?1:-1)});
 }
 const p=model.position,eye=new T.Vector3(),chest=new T.Vector3();
 let yaw=0,phase=0,mode:RobotDogMode='standby',timer=0,routeIndex=1,lastDir=0;
 function place(){
  const [x,z]=ROUTE[0];p.set(x,world.floorAt(x,z,.3)??0,z);yaw=Math.PI/2;
  model.rotation.y=yaw;routeIndex=1;phase=0;timer=0;mode='standby';lastDir=0;
 }
 place();
 function line(player:T.Vector3){
  eye.set(p.x,p.y+.73,p.z);chest.set(player.x,player.y+.72,player.z);
  return openingRobotLineClear(world,eye,chest);
 }
 function aim(dx:number,dz:number,dt:number){
  if(Math.hypot(dx,dz)<.005)return;
  const wanted=Math.atan2(-dx,-dz),d=Math.atan2(Math.sin(wanted-yaw),Math.cos(wanted-yaw));
  yaw+=Math.sign(d)*Math.min(Math.abs(d),dt*12);
 }
 function move(dx:number,dz:number,speed:number,dt:number,player:T.Vector3){
  const gap=Math.hypot(dx,dz),step=Math.min(dt*speed,gap);
  if(step<1e-6)return 0;
  const heading=Math.atan2(dx,dz);
  for(const turn of [0,lastDir||.55,-(lastDir||.55),1.05,-1.05]){
   const a=heading+turn,x=p.x+Math.sin(a)*step,z=p.z+Math.cos(a)*step;
   const y=world.floorAt(x,z,p.y+.26);
   if(y===null||Math.abs(y-p.y)>.26||world.blocked(x,z,y,DOG.radius))continue;
   if(world.actorBodies?.hit(p,x,y,z,DOG.radius,DOG.height,id)||cylinderBlocksStep(p,x,y,z,DOG.radius,DOG.height,player,C.radius,C.height))continue;
   aim(x-p.x,z-p.z,dt);p.set(x,y,z);lastDir=turn===0?0:Math.sign(turn)*.55;return step;
  }
  return 0;
 }
 function update(dt:number,player:T.Vector3,visible:boolean,hostile:boolean,canBite=true):RobotDogUpdate{
  root.visible=visible;
  if(!visible||dt<=0)return {bit:false,warning:false};
  dt=Math.min(.05,dt);timer=Math.max(0,timer-dt);
  const dx=player.x-p.x,dz=player.z-p.z,gap=Math.hypot(dx,dz),rise=player.y-p.y;
  const sees=hostile&&gap<=DOG.range&&Math.abs(rise)<=DOG.biteRise&&line(player);
  let bit=false,travel=0;
  if(!hostile&&(mode==='windup'||mode==='recover')){mode='patrol';timer=0;}
  if(mode==='windup'){
   aim(dx,dz,dt*.48);
   if(timer===0){
    const front=gap>.001?(-Math.sin(yaw)*dx-Math.cos(yaw)*dz)/gap:1;
    bit=sees&&canBite&&gap<=DOG.biteReach&&front>.63;
    mode='recover';timer=DOG.cooldown;
   }
  }else if(mode!=='recover'||timer===0){
   if(sees){
    aim(dx,dz,dt);
    if(gap<=1.05&&canBite){mode='windup';timer=DOG.windup;}
    else{mode='chase';if(gap>.82)travel=move(dx,dz,DOG.chaseSpeed,dt,player);}
   }else{
    mode='patrol';
    const [x,z]=ROUTE[routeIndex],rx=x-p.x,rz=z-p.z;
    if(Math.hypot(rx,rz)<.20)routeIndex=(routeIndex+1)%ROUTE.length;
    else travel=move(rx,rz,DOG.patrolSpeed,dt,player);
   }
  }
  const blend=Math.min(1,travel/(dt*.82));
  phase=(phase+travel*(TAU/.87))%TAU;
  for(const {hip,knee,side} of legs){
   const stride=phase+(side<0?Math.PI:0);
   hip.rotation.x=Math.cos(stride)*.49*blend;
   knee.rotation.x=-Math.max(0,Math.sin(stride))*.48*blend;
  }
  const loading=mode==='windup'?1-timer/DOG.windup:0;
  const recoil=mode==='recover'?Math.max(0,1-(DOG.cooldown-timer)/.23):0;
  body.position.y=-.09*loading+.012*Math.sin(2*phase)*blend;
  // Cock the head back with an open jaw, then snap shut into a short
  // visual-only lunge. The fixed collision body never follows the head.
  head.position.z=-.39+.035*loading-.10*recoil;
  head.rotation.x=.18*loading-.28*recoil;
  jaw.rotation.x=-.52*loading;
  model.rotation.y=yaw;
  led.emissive.setHex(mode==='windup'?0xffa42b:hostile?0xff4040:0x26dcab);
  led.color.copy(led.emissive).multiplyScalar(.38);
  led.emissiveIntensity=mode==='windup'?1.7:.6;
  return {bit,id:bit?id:undefined,warning:mode==='windup'};
 }
 function syncBodies(bodies:ActorBody[],visible:boolean){
  const b=bodies[0];if(!b)return;
  b.x=p.x;b.y=p.y;b.z=p.z;b.radius=DOG.radius;b.height=DOG.height;b.visible=visible&&root.visible;
 }
 return {root,count:1,position:p,update,syncBodies,reset:place,state:()=>mode,dispose(){shape.dispose();alloy.dispose();joints.dispose();led.dispose();root.removeFromParent();}};
}
