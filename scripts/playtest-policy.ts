import {nextWaypoint} from '../src/campaign/route';
import {rotate,traceCircuit} from '../src/campaign/guardianLink';
import type {Action} from '../src/agent/protocol';

export type Move=Omit<Action,'controlEpoch'|'commandId'>;
export interface Mission{
 stage:string;target:readonly number[]|null;route?:readonly (readonly number[])[];
 waiting?:string|null;interactions:string[];
 mechanic?:{stand?:number[];tiles?:number[];phase?:string;feedsDown?:number;armed?:boolean;decode?:{progress:number;move:string|null};
  door?:number[];open?:boolean;puzzle?:{prefix:string;rows?:string[];hint:string}};
}

// Search legal rotations using only the visible board. Prioritise short solutions.
function circuit(tiles:number[]){
 const board=tiles.slice(),moves:number[]=[];
 let best:number[]|undefined;
 function visit(i:number){
  if(best&&moves.length>=best.length)return;
  if(i===9){if(traceCircuit(board).connected)best=moves.slice();return;}
  const start=moves.length;
  do{
   visit(i+1);board[i]=rotate(board[i]);moves.push(i);
  }while(board[i]!==tiles[i]);
  moves.length=start;
 }
 visit(0);
 if(!best)throw Error('unroutable_board');
 return best.length?'turn_'+best[0]:'send_link';
}

export function decide(m:Mission,position:number[]):Move|null{
 const {stage,interactions:ids,mechanic:k,target}=m;
 const [x,,z]=position;
 const distance=(p:readonly number[])=>Math.hypot(x-p[0],z-p[p.length-1]);
 const press=(interact:string):Move=>({interact,durationMs:1000});
 const look=(point:readonly number[]):Move=>({durationMs:3000,directive:{type:'lookAt',position:[...point]}});
 function walk(p:readonly number[]):Move{
  // Leave room in the 30 s directive budget even on slow renderers.
  const t=Math.min(1,32/distance(p));
  const end=[x+(p[0]-x)*t,z+(p[p.length-1]-z)*t];
  return {durationMs:30000,directive:{type:'followPath',path:[[x,z],end],sprint:true,toleranceM:k?.stand ? .06 : .22}};
 }
 if(m.waiting)return null;
 if(stage==='lawn'){
  if(k?.decode&&target){
   for(const action of ['hold_ring','freeze_guardian','calibrate','open_live_mac'])if(ids.includes(action))return press(action);
   if(k.phase==='stunned')return distance(target)>1.4?walk(target):null;
   // Use short corrective steps, not a multi-second movement directive that
   // blocks the next recovery calibration. The game still owns collisions.
   const lion=(k as {lion?:{x:number;z:number}}).lion;
   if(!lion)return null;
   const dx=lion.x-x,dz=lion.z-z,d=Math.hypot(dx,dz);
   if(k.phase==='chargeWarn'||k.phase==='swipeWarn'||k.phase==='pulseWarn'){
    const fx=dz/(d||1),fz=-dx/(d||1);
    return {durationMs:900,directive:{type:'followPath',path:[[x,z],[x+fx*3.7,z+fz*3.7]],sprint:true,toleranceM:1}};
   }
   if(!k.decode.move&&d>7.1){
    return {durationMs:1300,directive:{type:'followPath',path:[[x,z],[x+dx/d*3,z+dz/d*3]],sprint:true,toleranceM:1}};
   }
   return null;
  }
  if(!k?.tiles||!target)return null;
  if(ids.includes('redirect'))return press('redirect');
  if(ids.includes('hold_ring'))return press('hold_ring');
  if(ids.includes('send_link'))return press(circuit(k.tiles));
  if(k.phase==='charge')return null;
  const point=k.feedsDown===2&&k.phase==='stunned'?target:[target[0],target[2]+2.2];
  return distance(point)>.4?walk(point):null;
 }
 if(ids.length)return press(ids[0]);
 if(stage==='sports'){
  if(!k?.door||k.open||!target)return null;
  const puzzle=k.puzzle;
  if(!puzzle)return distance(target)>.55?walk(target):look(k.door);
  if(puzzle.rows){
   const digits=puzzle.rows.filter(r=>r.includes('*')).map(r=>{
    const missing=[...'123456789'].filter(n=>!r.includes(n));
    if(missing.length!==1)throw Error('needs_sudoku_reasoning');
    return missing[0];
   });
   return press(puzzle.prefix+digits.join(''));
  }
  if(puzzle.hint==='When HKU was founded')return press(puzzle.prefix+'1911');
  throw Error('needs_password_reasoning');
 }
 if(!target||['incident','ending','done','roll_call','b4_flip'].includes(stage))return null;
 if(k?.stand)return walk(k.stand);
 if(stage==='bus'&&m.route?.length&&Math.abs(x-m.route[0][0])>.25)return walk(m.route[0]);
 if(stage==='to_b6'&&distance(target)<1.85)return look(target);
 const route=m.route;
 if(route?.length){
  const p=nextWaypoint(route,x,z);
  if(p&&distance(p)>.35)return walk(p);
 }
 return distance(target)>.35?walk(target):null;
}
