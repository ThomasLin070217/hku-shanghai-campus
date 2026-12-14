import * as T from 'three';
import {compact} from '../model/buildCampus';
import {cds1Z} from '../model/scaleCalibration';

/** Local exhibition pieces: entirely visual, no fleet state or gameplay controls. */
export const WELCOME_PAIR={x:61.5,y:.08,z:cds1Z(4.5)};
export function createWelcomePair(){
 const shell=new T.MeshStandardMaterial({name:'Demo porcelain',color:0xe4eced,metalness:.22,roughness:.48});
 const joint=new T.MeshStandardMaterial({name:'Demo graphite',color:0x233338,metalness:.25,roughness:.62});
 const gold=new T.MeshStandardMaterial({name:'Demo amber',color:0xe09d37,metalness:.12});
 const led=new T.MeshBasicMaterial({name:'Demo mint',color:0x69ffd8});
 function tag<T1 extends T.Object3D>(o:T1,key:string){
  o.name=key;o.userData={authorKey:key,sourceFile:'src/opening/welcomePair.ts',source:'CDS-1 courtyard demo',confidence:'fictional installation',noVoxelTile:true};return o;
 }
 const group=(parent:T.Group,key:string,x:number,y:number,z:number)=>{
  const g=tag(new T.Group(),key);g.position.set(x,y,z);parent.add(g);return g;
 };
 const cube=(p:T.Group,key:string,x:number,y:number,z:number,w:number,h:number,d:number,m:T.Material)=>{
  const o=tag(new T.Mesh(new T.BoxGeometry(w,h,d),m),key);o.position.set(x,y,z);o.castShadow=o.receiveShadow=true;p.add(o);return o;
 };
 const root=tag(new T.Group(),'CDS1_welcome_pair');
 const {x,y,z}=WELCOME_PAIR;root.position.set(x,y,z);
 const dog=group(root,'CDS1_demo_dog',0,0,0);dog.rotation.y=-.7;
 cube(dog,'dog_spine',0,.48,0,.31,.19,.68,joint);
 cube(dog,'dog_saddle',0,.55,0,.35,.14,.66,gold);
 cube(dog,'dog_pack',0,.64,-.03,.235,.042,.33,shell);
 cube(dog,'dog_power',0,.666,-.03,.105,.012,.035,led);
 for(const sx of [-1,1])for(const sz of [-1,1]){
  const k='dog_leg_'+sx+'_'+sz;
  cube(dog,k+'_hip',sx*.195,.48,sz*.224,.104,.136,.14,joint);
  cube(dog,k+'_thigh',sx*.209,.36,sz*.224-.061,.085,.265,.097,gold).rotation.x=.50;
  cube(dog,k+'_knee',sx*.21,.244,sz*.224-.124,.10,.09,.09,joint);
  cube(dog,k+'_shin',sx*.21,.151,sz*.224-.065,.066,.231,.067,shell).rotation.x=-.55;
  cube(dog,k+'_pad',sx*.21,.035,sz*.224+.018,.085,.070,.127,joint);
 }
 cube(dog,'dog_neck',0,.59,.29,.18,.23,.14,joint).rotation.x=.55;
 const head=group(dog,'dog_head',0,.70,.39);
 cube(head,'dog_cowl',0,0,0,.295,.20,.265,gold);
 cube(head,'dog_visor',0,-.004,.135,.26,.14,.036,joint);
 cube(head,'dog_muzzle',0,-.085,.17,.13,.065,.098,shell);
 cube(head,'dog_nose',0,-.073,.217,.067,.044,.02,joint);
 for(const s of [-1,1]){
  cube(head,'dog_eye_'+s,.068*s,.009,.155,.034,.052,.008,led);
  cube(head,'dog_ear_'+s,.112*s,.124,-.05,.051,.105,.093,joint).rotation.z=-s*.22;
 }
 const tail=group(dog,'dog_tail',0,.53,-.31);
 cube(tail,'dog_tail_tip',0,.092,-.083,.039,.25,.039,gold).rotation.x=-.74;
 const bot=group(root,'CDS1_demo_host',1.03,0,-.36);bot.rotation.y=-.61;
 for(const s of [-1,1]){
  cube(bot,'host_shoe_'+s,.155*s,.052,.04,.15,.104,.266,joint);
  cube(bot,'host_leg_'+s,.155*s,.474,0,.102,.792,.128,joint);
  cube(bot,'host_shin_'+s,.155*s,.254,.025,.135,.28,.134,shell);
  cube(bot,'host_thigh_'+s,.155*s,.664,0,.156,.289,.169,shell);
  cube(bot,'host_shoulder_'+s,.257*s,1.269,0,.138,.166,.177,gold);
  cube(bot,'host_upper_arm_'+s,.28*s,1.101,0,.116,.244,.132,shell);
 }
 cube(bot,'host_core',0,1.126,0,.34,.58,.225,joint);
 cube(bot,'host_shell',0,1.21,0,.423,.338,.262,shell);
 cube(bot,'host_belt',0,.94,0,.36,.067,.25,gold);
 cube(bot,'host_badge',0,1.226,.136,.20,.074,.017,joint);
 cube(bot,'host_heart',0,1.23,.147,.128,.022,.011,led);
 const visor=group(bot,'host_head',0,1.53,0);
 cube(visor,'host_crown',0,.028,0,.285,.254,.255,shell);
 cube(visor,'host_visor',0,.034,.113,.269,.163,.057,joint);
 for(const s of [-1,1])cube(visor,'host_eye_'+s,s*.063,.044,.144,.031,.058,.013,led);
 for(const s of [-1,1]){
  const arm=group(bot,'host_arm_'+s,s*.28,.98,0);
  cube(arm,'host_wrist_'+s,0,-.145,0,.124,.262,.128,shell);
  cube(arm,'host_hand_'+s,0,-.311,0,.106,.126,.115,joint);
 }
 const wave=bot.getObjectByName('host_arm_1')!;
 compact(root);
 // Reuse the compacted rigs, buffers and materials. No extra light or shadow pass.
 const displays=[
  {piece:dog,x:53.5,z:7.6,yaw:.61},{piece:bot,x:50.5,z:8,yaw:.94},
  {piece:dog,x:65,z:8,yaw:-.94},{piece:bot,x:66.8,z:9,yaw:-1.24},
 ].map(({piece,x:px,z:pz,yaw},index)=>{
  const model=piece.clone(true);
  const neck=model.getObjectByName(piece===dog?'dog_head':'host_head')!;
  const motion=model.getObjectByName(piece===dog?'dog_tail':'host_arm_1')!;
  model.position.set(px-x,0,pz-z);model.rotation.y=yaw;
  model.traverse(o=>{o.castShadow=false;tag(o,'plaza_'+index+'_'+o.name);});
  root.add(model);
  return{neck,motion,px,pz,yaw,dog:piece===dog,phase:index*2.3};
 });
 let clock=0;
 return {root,update(dt:number,player?:T.Vector3){
  if(!player||dt<=0)return;
  const r=Math.hypot(player.x-x,player.z-z);
  root.visible=r<42;
  if(!root.visible)return;
  clock+=dt;
  for(const a of displays){
   const dx=player.x-a.px,dz=player.z-a.pz,nearby=Math.hypot(dx,dz)<6&&Math.abs(player.y-y)<2;
   const bearing=Math.atan2(dx,dz)-a.yaw,beat=clock+a.phase;
   const desired=nearby?T.MathUtils.clamp(Math.atan2(Math.sin(bearing),Math.cos(bearing)),-.83,.83):0;
   a.neck.rotation.y=T.MathUtils.damp(a.neck.rotation.y,desired,5,dt);
   a.neck.rotation.x=nearby?(a.dog?-.22:.02)+.069*Math.sin(beat*2):0;
   if(a.dog)a.motion.rotation.y=.66*Math.sin(beat*(nearby?12:2));
   else a.motion.rotation.z=T.MathUtils.damp(a.motion.rotation.z,nearby?2.43+.25*Math.sin(beat*4):.07,6,dt);
  }
  const near=r<6&&Math.abs(player.y-y)<2;
  const yaw=near?T.MathUtils.clamp(Math.atan2(player.x-x,player.z-z)+.7,-.9,.9):0;
  head.rotation.y=T.MathUtils.damp(head.rotation.y,yaw,6,dt);
  head.rotation.z=.10*Math.sin(clock*1.8);
  head.rotation.x=near?-.28+.07*Math.cos(clock*4):0;
  tail.rotation.y=Math.sin(clock*(near?13:3))*(near?.76:.25);
  visor.rotation.y=head.rotation.y*.8;
  wave.rotation.z=T.MathUtils.damp(wave.rotation.z,near?2.6+.28*Math.cos(clock*6):.08,7,dt);
 }};
}
