import * as T from 'three';
import {createCharacter} from '../characters/character';
import {NPC_APPEARANCES} from '../characters/config';
import {ROBOT_BODY,STUDENT_BODY,cylinderBlocksStep,type ActorBody,type Feet} from '../exploration/actorBodies';
import {EXPLORATION as C} from '../exploration/config';
import {ESCORT_BAY as E,ESCORT_END,ESCORT_TRACKS,bayDoorProgress,escortPose} from './officeEscortPlan';

const W=E.width/2;
const Y=E.floor;
export function createOfficeEscort(scene:T.Scene,guardRig:()=>T.Object3D|undefined,onBeat:(beat:'opened'|'order'|'moving'|'closed')=>void){
 const root=new T.Group();root.name='Opening_5F_Security_Escort';root.userData.dynamicGameplay=true;scene.add(root);
 const steel=new T.MeshStandardMaterial({color:0x3e4b51,roughness:.55,metalness:.30});
 const trim=new T.MeshStandardMaterial({color:0x283136,roughness:.75,metalness:.14});
 const signal=new T.MeshStandardMaterial({color:0x7e272a,emissive:0xff2934,emissiveIntensity:.6,roughness:.46});
 const indicator=new T.MeshStandardMaterial({color:0xb1c7c9,emissive:0xa7e2ed,emissiveIntensity:.7,roughness:.68});
 const geometry:T.BufferGeometry[]=[];
 const block=(name:string,w:number,h:number,d:number,x:number,y:number,z:number,material:T.Material)=>{
  const geo=new T.BoxGeometry(w,h,d),m=new T.Mesh(geo,material);
  geometry.push(geo);m.name=name;m.position.set(x,y,z);m.receiveShadow=true;root.add(m);return m;
 };
 for(const side of [-1,1])block('Security bay jamb',.085,E.height,.18,E.doorX+side*(W+.025),Y+E.height/2,E.z0-.002,trim);
 block('Security bay lintel',E.width+.15,.09,.17,E.doorX,Y+E.height+.016,E.z0,trim);
 block('Security bay status display',.38,.044,.024,E.doorX,Y+E.height+.02,E.z0-.092,signal);
 block('Restricted service access floor strip',E.width,.006,.035,E.doorX,Y+.008,E.z0-.09,signal);
 block('Security bay ceiling lamp',.74,.025,.28,E.doorX,Y+2.52,E.z0+1.10,indicator);
 const leaves=[-1,1].map(side=>{
  const leaf=block('Security bay sliding leaf',W-.011,E.height-.027,.064,E.doorX+side*W/2,Y+E.height/2,E.z0+.032,steel);
  const seam=block('Security bay leaf trim',.02,1.84,.013,side*(W/2-.04),0,-.038,trim);
  leaf.add(seam);
  return leaf;
 });
 const red=new T.PointLight(0xff4e48,0,3.6,2);red.position.set(E.doorX,Y+2.24,E.z0-.22);root.add(red);
 const figures=new T.Group();root.add(figures);
 const actors:ReturnType<typeof createCharacter>[]=[];
 const guards:T.Object3D[]=[];
 const guardLegs:{hip:T.Object3D;knee?:T.Object3D}[][]=[];
 const guardArms:{arm:T.Object3D;elbow?:T.Object3D}[][]=[];
 let phase=-1,done=false,lit=false;
 const poses=Array.from({length:4},()=>({x:0,z:0,yaw:0}));
 const prospective={x:0,z:0,yaw:0};
 function purgeActors(){
  for(const a of actors)a.dispose();
  actors.length=0;guards.length=0;guardLegs.length=0;guardArms.length=0;
  figures.clear();
 }
 function stage(){
  if(actors.length||done)return;
  const cast=[
   {...NPC_APPEARANCES[1],id:'office-escort-student-0',name:'5F Student',height:1.70,gown:true,coat:0x13604a},
   {...NPC_APPEARANCES[0],id:'office-escort-student-1',name:'5F Student',height:1.76,gown:true,coat:0x842c3f},
  ];
  for(const config of cast){const actor=createCharacter(config);actors.push(actor);figures.add(actor.root);}
  const rig=guardRig();
  for(let i=0;i<2&&rig;i++){
   const model=rig.clone(true);model.name='office-escort-guard-'+i;model.traverse(o=>{
    if(o instanceof T.Mesh){o.castShadow=false;if(o.name==='opening-robot-eye'||o.name==='robot-beacon')o.material=signal;}
   });
   guards.push(model);figures.add(model);
   const legs:typeof guardLegs[number]=[],arms:typeof guardArms[number]=[];
   guardLegs[i]=legs;guardArms[i]=arms;
   for(const token of ['ll','rl']){
    const hip=model.getObjectByName('robot-leg-'+token);
    if(hip)legs.push({hip,knee:model.getObjectByName('robot-knee-'+token)});
   }
   for(const token of ['la','ra']){
    const arm=model.getObjectByName('robot-arm-'+token);
    if(arm)arms.push({arm,elbow:model.getObjectByName('robot-elbow-'+token)});
   }
  }
  place(0);
 }
 function place(dt:number){
  const t=Math.max(0,phase);
  for(let i=0;i<actors.length;i++){
   const a=actors[i],p=poses[i],before=a.root.position;
   escortPose(ESCORT_TRACKS.students[i],t,p);
   const moved=dt>0?Math.hypot(p.x-before.x,p.z-before.z):0;
   a.root.position.set(p.x,Y,p.z);a.root.rotation.y=p.yaw;
   a.animate(dt,moved,true,0,dt>0?moved/dt:0);
  }
  for(let i=0;i<guards.length;i++){
   const g=guards[i],p=poses[i+2],o=g.position;
   escortPose(ESCORT_TRACKS.guards[i],t,p);
   const abs=dt>0?Math.hypot(p.x-o.x,p.z-o.z)/dt:0;
   const stride=phase*9.0+i*1.5,swing=Math.min(1,abs)*.27;
   g.position.set(p.x,Y+.022*Math.abs(Math.sin(stride))*Math.min(1,abs),p.z);
   g.rotation.set(0,p.yaw,0);
   for(const [j,{hip,knee}] of guardLegs[i].entries()){
    const s=Math.sin(stride+j*Math.PI);
    hip.rotation.set(.088+s*swing,0,0);
    if(knee)knee.rotation.x=-.17-Math.max(0,-s)*swing;
   }
   for(const [j,{arm,elbow}] of guardArms[i].entries()){
    const s=Math.sin(stride+j*Math.PI),ordering=t>=2.0&&t<=3.4&&i===0;
    arm.rotation.x=-s*swing*(ordering?.15:.9)-(ordering&&j===0?1.08:0);
    arm.rotation.z=j===0?-.08:.08;
    if(elbow)elbow.rotation.x=ordering&&j===0?-.24:-.18;
   }
  }
 }
 function paint(open:number){
  for(let i=0;i<leaves.length;i++){
   const side=i===0?-1:1;leaves[i].position.x=E.doorX+side*(W/2+open*(W+.013));
  }
  lit=open>.015;red.intensity=lit?2.3:0;signal.emissiveIntensity=lit?2.15:.60;
 }
 function update(dt:number,show:boolean,player?:Feet){
  figures.visible=show&&!done;
  if(show&&!done)stage();
  if(phase<0||done||dt<=0)return;
  const next=Math.min(ESCORT_END,phase+dt);
  if(player&&figures.visible){
   // Allow the player to cross the path without being pushed through or
   // allowing the procession's scripted motion to pass through them. Treat
   // the group as one timeline so the gap between any two actors is retained.
   for(let i=0;i<4;i++){
    const model=i<2?actors[i]?.root:guards[i-2];
    if(!model)continue;
    const p=model.position,body=i<2?STUDENT_BODY:ROBOT_BODY;
    const track=i<2?ESCORT_TRACKS.students[i]:ESCORT_TRACKS.guards[i-2];
    escortPose(track,next,prospective);
    const {x,z}=prospective;
    if((x!==p.x||z!==p.z)&&cylinderBlocksStep(p,x,Y,z,body.radius,body.height,player,C.radius,C.height)){
     place(0);return;
    }
   }
  }
  const prev=phase;phase=next;
  place(dt);paint(bayDoorProgress(phase));
  if(prev<1.95&&phase>=1.95)onBeat('order');
  if(prev<3.62&&phase>=3.62)onBeat('moving');
  if(phase>=ESCORT_END){
   // Fully shut before removing figures. They never fade or despawn in the corridor.
   done=true;paint(0);purgeActors();onBeat('closed');
  }
 }
 function reset(seen=false){
  phase=-1;done=seen;paint(0);figures.visible=false;purgeActors();
 }
 return{
  update,reset,
  begin(){if(phase>=0||done)return false;stage();phase=0;onBeat('opened');return true;},
  syncBodies(out:ActorBody[],active:boolean){
   for(let i=0;i<out.length;i++){
    const m=i<2?actors[i]?.root:guards[i-2],b=out[i],p=m?.position,physical=i<2?STUDENT_BODY:ROBOT_BODY;
    b.visible=!!p&&figures.visible&&active&&p.z<E.z0+.15;
    if(p){b.x=p.x;b.y=Y;b.z=p.z;b.radius=physical.radius;b.height=physical.height;}
   }
  },
  snapshot(){return{phase,done,door:bayDoorProgress(phase),lit,visible:figures.visible&&actors.length>0,students:poses.slice(0,2).map(p=>({...p})),guards:poses.slice(2).map(p=>({...p}))};},
  dispose(){purgeActors();root.removeFromParent();for(const g of geometry)g.dispose();for(const m of [steel,trim,signal,indicator])m.dispose();},
 };
}
