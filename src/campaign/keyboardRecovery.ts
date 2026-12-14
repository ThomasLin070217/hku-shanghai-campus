import {Vector3,type Group} from 'three';
import {B4_LOUNGE} from '../opening/b4Layout';
import {FLIGHT_MS,SEAT_MS,returnKeycap,seatKeycap} from '../opening/keycapMotion';

// Floor order differs from the socket order. Use the same order on the
// accessible keypad, so neither input method spells out the solution.
export const LOOSE_KEYS='VOCSILED';

export function keyboardRecovery(caps:Group[],restored:string){
 const row=caps[0].parent!;
 row.updateWorldMatrix(true,false);
 const origin=row.getWorldPosition(new Vector3());
 const keys=caps.map(group=>{
  const label=String(group.userData.label);
  const index=LOOSE_KEYS.indexOf(label);
  if(index<0)throw new Error('Unmapped detachable key '+label);
  const rest=group.position.clone();
  // The presentation lounge has one curved plinth facing the entrance.
  // Centre the pedestal on its tread, with the 0.522 m stem upright.
  const tier=B4_LOUNGE.plinth;
  const floor=row.worldToLocal(new Vector3((tier.x0+tier.x1)/2+(index-3.5)*.94,tier.top+.522,tier.z0+.42+(index%2)*.52));
  const yaw=(index%2?1:-1)*(.15+index*.035);
  group.rotation.order='YXZ';
  if(restored.includes(label))seatKeycap(group,rest,SEAT_MS);
  else returnKeycap(group,floor,rest,yaw,0);
  group.updateWorldMatrix(false,true);
  return {group,label,floor,rest,yaw,elapsed:0};
 });
 // A position-only copy: guiding lights never enter cap picking or move with a flying key.
 const drops=keys.map(({label,floor})=>({label,point:row.localToWorld(floor.clone())}));
 const moving=new Set<typeof keys[number]>();
 return {
  drops,
  collect(letter:string,instant:boolean){
   const key=keys.find(k=>k.label===letter);
   if(!key)return;
   if(instant)seatKeycap(key.group,key.rest,SEAT_MS);
   else moving.add(key);
  },
  update(seconds:number){
   if(!moving.size)return;
   for(const key of moving){
    key.elapsed+=seconds*1000;
    const {group,rest,floor,yaw,elapsed}=key;
    if(elapsed<FLIGHT_MS)returnKeycap(group,floor,rest,yaw,elapsed);
    else if(seatKeycap(group,rest,elapsed-FLIGHT_MS)===1)moving.delete(key);
   }
  },
  get flying(){return moving.size>0;},
  finish(){
   moving.clear();
   for(const key of keys)seatKeycap(key.group,key.rest,SEAT_MS);
  }
 };
}
