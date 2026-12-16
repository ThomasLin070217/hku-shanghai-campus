import {Vector3,type Group} from 'three';
import {B4_LOUNGE} from '../opening/b4Layout';
import {FLIGHT_MS,SEAT_MS,returnKeycap,seatKeycap} from '../opening/keycapMotion';

// Floor order differs from the socket order. Use the same order on the
// accessible keypad, so neither input method spells out the solution.
export const LOOSE_KEYS='VOCSILED';

type KeyState='loose'|'held'|'socket';
interface Flight{from:Vector3;to:Vector3;yaw:number;elapsed:number;}
interface Key {
 group:Group;label:string;own:number;rest:Vector3;floor:Vector3;yaw:number;
 state:KeyState;socket:number|null;flight:Flight|null;
}

/**
 * The eight detachable keycaps and their eight wall sockets. A letter may sit in
 * any empty socket: this module only records where it is, the chapter decides
 * whether that socket is the right one. `collect` is the correct-placement path
 * shared by physical insertion, the debug keypad and the AI's semantic shortcut;
 * `insertWrong` and `remove` are the physical mistake and its correction.
 */
export function keyboardRecovery(caps:Group[],restored:string){
 const row=caps[0].parent!;
 row.updateWorldMatrix(true,false);
 const keys:Key[]=caps.map((group,own)=>{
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
  const seated=restored.includes(label);
  if(seated)seatKeycap(group,rest,SEAT_MS);
  else returnKeycap(group,floor,rest,yaw,0);
  group.updateWorldMatrix(false,true);
  return {group,label,own,rest,floor,yaw,state:seated?'socket':'loose',socket:seated?own:null,flight:null};
 });
 const byLabel=new Map(keys.map(key=>[key.label,key]));
 const moving=new Set<Key>();
 let held:Key|null=null;
 // A position-only copy: guiding lights never enter cap picking or move with a flying key.
 const drops=keys.map(({label,floor})=>({label,point:row.localToWorld(floor.clone())}));
 /** The socket expected labels are the phrase caps in row order (validated by the chapter). */
 const sockets=keys.map(key=>({label:key.label,point:row.localToWorld(key.rest.clone())}));
 const hasSocket=(socket:number)=>keys.some(key=>key.state==='socket'&&key.socket===socket);
 function place(key:Key,to:Vector3){
  key.flight=null;moving.delete(key);
  if(key.state==='loose')returnKeycap(key.group,key.floor,key.rest,key.yaw,0);
  else seatKeycap(key.group,to,SEAT_MS);
  key.group.updateWorldMatrix(false,true);
 }
 function seat(key:Key,to:Vector3,yaw:number,instant:boolean){
  if(instant){place(key,to);return;}
  key.flight={from:key.group.position.clone(),to:to.clone(),yaw,elapsed:0};moving.add(key);
 }
 function collect(letter:string,instant=false){
  const key=byLabel.get(letter);if(!key)return;
  if(key.state==='socket'&&key.socket===key.own)return;
  // A wrong letter may be occupying this letter's own socket. The semantic/debug
  // path puts the right letter in and sends the squatter back to the plinth.
  const squatter=keys.find(other=>other!==key&&other.state==='socket'&&other.socket===key.own);
  if(squatter){squatter.state='loose';squatter.socket=null;seat(squatter,squatter.floor,squatter.yaw,instant);}
  if(held===key)held=null;
  const fromFloor=key.state==='loose';
  key.state='socket';key.socket=key.own;
  seat(key,key.rest,fromFloor?key.yaw:0,instant);
 }
 function pick(letter:string){
  if(held||moving.size)return false;
  const key=byLabel.get(letter);if(!key||key.state!=='loose')return false;
  key.state='held';key.socket=null;held=key;return true;
 }
 function insertWrong(letter:string,socket:number,instant=false){
  if(!held||held.label!==letter||held.state!=='held'||moving.size)return false;
  if(socket<0||socket>=keys.length||hasSocket(socket))return false;
  const key=held;held=null;key.state='socket';key.socket=socket;
  seat(key,keys[socket].rest,0,instant);return true;
 }
 /** Take a letter out of its socket. It flies back to its own loose place and becomes loose again. */
 function remove(letter:string,instant=false){
  if(held||moving.size)return false;
  const key=byLabel.get(letter);if(!key||key.state!=='socket')return false;
  key.state='loose';key.socket=null;seat(key,key.floor,key.yaw,instant);return true;
 }
 function wrongLabels(){
  return keys.filter(key=>key.state==='socket'&&key.socket!==null&&key.label!==keys[key.socket].label).map(key=>key.label);
 }
 function wrongSockets(){
  return keys.filter(key=>key.state==='socket'&&key.socket!==null&&key.label!==keys[key.socket].label).map(key=>key.socket!);
 }
 return {
  row,drops,sockets,
  collect,pick,insertWrong,remove,
  loose(letter:string){return byLabel.get(letter)?.state==='loose';},
  stateOf(letter:string){return byLabel.get(letter)?.state??null;},
  socketOf(letter:string){const key=byLabel.get(letter);return key?.state==='socket'?key.socket:null;},
  socketLabel(socket:number){const key=keys.find(key=>key.state==='socket'&&key.socket===socket);return key?.label??null;},
  wrongLabels,wrongSockets,
  emptySockets(){return keys.map((_,index)=>index).filter(index=>!hasSocket(index));},
  get heldLabel(){return held?.label??null;},
  get heldGroup(){return held?.group??null;},
  get flying(){return moving.size>0;},
  update(seconds:number){
   if(!moving.size)return;
   for(const key of moving){
    const flight=key.flight;if(!flight){moving.delete(key);continue;}
    flight.elapsed+=seconds*1000;
    // Reverse the arc for a return so the pedestal ends upright on the plinth.
    if(key.state==='loose'){
     if(flight.elapsed>=FLIGHT_MS)place(key,key.floor);
     else returnKeycap(key.group,flight.to,flight.from,flight.yaw,FLIGHT_MS-flight.elapsed);
    }
    else if(flight.elapsed<FLIGHT_MS)returnKeycap(key.group,flight.from,flight.to,flight.yaw,flight.elapsed);
    else if(seatKeycap(key.group,flight.to,flight.elapsed-FLIGHT_MS)===1){key.flight=null;moving.delete(key);}
   }
  },
  finish(){
   moving.clear();held=null;
   for(const key of keys){
    key.state='socket';key.socket=key.own;key.flight=null;
    key.group.position.copy(key.rest);key.group.rotation.set(0,0,0);key.group.scale.setScalar(1);key.group.updateWorldMatrix(false,true);
   }
  },
 };
}
