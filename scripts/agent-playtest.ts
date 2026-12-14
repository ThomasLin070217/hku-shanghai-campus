import {randomUUID} from 'node:crypto';
import {setTimeout as wait} from 'node:timers/promises';
import {decide,type Mission} from './playtest-policy';
import type {CommandRecord} from '../src/agent/protocol';

const port=Number(process.env.HKU_AGENT_PORT??8788);
if(!Number.isInteger(port)||port<1||port>65535)throw Error('invalid_local_port');
const base='http://127.0.0.1:'+port;
const agentId='qa-'+randomUUID();
const print=(event:string,data:unknown)=>console.log(JSON.stringify({event,data}));
type Snapshot={
 status:string;mission?:Mission;player?:{position:number[]};owner?:string;
 lastCommand?:CommandRecord;frame:number;revision:string;render?:unknown;events?:unknown[];
};
async function request<T>(path:string,body?:unknown):Promise<T>{
 const response=await fetch(base+path,{redirect:'error',signal:AbortSignal.timeout(6000),...body?{
  method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}:{}});
 const json=await response.json();
 if(!response.ok||!json.ok)throw Error(json.error??'http_'+response.status);
 return json;
}
let epoch:number|undefined,last:Snapshot|undefined,cancelled=false;
const steps:unknown[]=[];
for(const event of ['SIGINT','SIGTERM'])process.once(event,()=>{cancelled=true;});
async function run(){
 const read=()=>request<Snapshot>('/playtest');
 last=await read();
 if(process.argv.includes('--wait')&&!process.argv.includes('--inspect')){
  const deadline=Date.now()+120000;
  let shown='';
  while(!cancelled&&Date.now()<deadline&&['needs_user','waiting_for_game'].includes(last.status)){
   if(shown!==last.status){shown=last.status;print('waiting',{status:shown,deadline});}
   await wait(750);last=await read();
  }
 }
 if(cancelled)return;
 if(last.status!=='available'||process.argv.includes('--inspect')){
  print('handoff',last);
  if(last.status!=='finished'&&!process.argv.includes('--inspect'))process.exitCode=2;
  return;
 }
 epoch=(await request<{controlEpoch:number}>('/acquireControl',{agentId})).controlEpoch;
 const start=Date.now();
 let progressAt=start,progress='',stage='',count=0,sent=0,commandId='';
 while(!cancelled){
  last=await read();
  const {mission:m,player,lastCommand:c}=last;
  if(last.status==='finished'){print('finished',{count,frame:last.frame});return;}
  if(!m||!player||last.owner!==agentId||last.status!=='controlled')throw Error('control_lost_'+last.status);
  const now=Date.now();
  const mark=JSON.stringify([m.stage,player.position.map(Math.round),m.interactions,m.mechanic?.tiles,m.mechanic?.puzzle?.prefix]);
  if(mark!==progress){progressAt=now;progress=mark;}
  if(now-start>900000||count>600)throw Error('run_limit');
  if(now-progressAt>45000)throw Error('no_progress');
  if(stage!==m.stage){stage=m.stage;print('stage',{stage,frame:last.frame,render:last.render});}
  if(c?.commandId===commandId){
   if(c.status==='blocked'||c.status==='expired'||c.operation?.ok===false)throw Error(c.operation?.code??c.reason??c.status);
   // Keep a live hold while the hand stays on the ring. Normal one-shot
   // interactions may be replaced only after the game records their result.
   if(c.status==='accepted'||c.status==='running'&&(
     !c.operation&&!m.interactions.includes('redirect')||
     m.interactions.includes('hold_ring')&&now-sent<500)){
    await wait(110);continue;
   }
  }
  const move=decide(m,player.position);
  if(move&&!cancelled){
   commandId=agentId+'-'+(++count);
   const action={...move,commandId,controlEpoch:epoch};
   steps.push({frame:last.frame,stage,position:player.position,action});
   if(steps.length>16)steps.shift();
   await request('/act',action);
   sent=Date.now();
  }
  await wait(stage==='lawn'?110:200);
 }
 print('cancelled',{count});
}
try{await run();}
catch(error){
 print('finding',{reason:String(error),steps,snapshot:last});process.exitCode=1;
}finally{
 // The epoch check prevents a stale client from stopping a newer owner.
 if(epoch!==undefined)try{await request('/releaseControl',{controlEpoch:epoch});}
 catch(error){print('release',{reason:String(error)});}
}
