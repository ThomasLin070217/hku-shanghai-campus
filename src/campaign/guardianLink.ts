import {BOSS} from '../lionBoss/combat';

export const RELAYS=[
 {name:'West',x:BOSS.x-6.4,z:BOSS.z+1.5},
 {name:'East',x:BOSS.x+6.4,z:BOSS.z+1.5},
] as const;

// NESW bit masks, row-major. The only feed is the middle left port.
// Each board must carry it to the middle right port, not just to that tile.
export const N=1,E=2,S=4,W=8;
const boards=[
 [E|S,E|W,S|W,N|W,N|S,N|E,N|E,E|S,N|W],
 [E|S,S|W,N|W,W|N,N|S,E|S,N|E,N|E,N|W],
];
export const rotate=(ports:number)=>((ports<<1)&15)|(ports>>3);
export function traceCircuit(tiles:readonly number[]){
 const live=new Set<number>();
 if(tiles[3]&W)live.add(3);
 for(const i of live){
  for(const [side,back,next] of [[N,S,i-3],[E,W,i+1],[S,N,i+3],[W,E,i-1]]){
   if(side===E&&i%3===2||side===W&&i%3===0)continue;
   if((tiles[i]&side)&&(tiles[next]&back))live.add(next);
  }
 }
 return {live,connected:live.has(5)&&!!(tiles[5]&E)};
}

// A field repair belongs to this run's MacBook, just like the B4 keycaps.
// Keep the original milestone key readable by older builds. Store an unfinished
// board separately; charge timing and held input never survive a reload.
export function createGuardianLink(deviceId:string){
 const key='hku.lawn.relays.v1.'+deviceId;
 let progress=0;
 try{
  const value=Number(localStorage.getItem(key));
  if(deviceId&&Number.isInteger(value)&&value>=0&&value<=4)progress=value;
 }catch{/* The live session also works without storage. */}
 const board=(round:number)=>boards[Math.min(round,1)].map((p,i)=>{
  const turns=(round?[1,3,2,2,1,1,2,3,2]:[1,1,0,0,0,1,2,0,2])[i];
  for(let j=0;j<turns;j++)p=rotate(p);
  return p;
 });
 const draftKey='hku.lawn.board.v1.'+deviceId;
 // Nine quarter-turn counts, not arbitrary masks: even a damaged save
 // cannot change the tile shapes or bypass the circuit check.
 const turns=Array<number>(9).fill(0);
 let tiles=board(Math.floor(progress/2));
 if(deviceId&&(progress===0||progress===2))try{
  const draft=localStorage.getItem(draftKey);
  if(draft&&draft.length===10&&Number(draft[0])===progress&&/^[02][0-3]{9}$/.test(draft)){
   for(let i=0;i<9;i++){
    turns[i]=Number(draft[i+1]);
    for(let n=0;n<turns[i];n++)tiles[i]=rotate(tiles[i]);
   }
  }
 }catch{/* A missing draft leaves the round playable. */}
 function advance(){
  progress++;
  turns.fill(0);
  try{
   if(deviceId){localStorage.setItem(key,String(progress));localStorage.removeItem(draftKey);}
  }catch{/* session only */}
 }
 return {
  get count(){return Math.floor(progress/2);},
  get armed(){return progress%2===1;},
  get relay(){return RELAYS[Math.floor(progress/2)]??null;},
  get tiles():readonly number[]{return tiles;},
  turn(index:number){
   if(progress%2||progress===4||!Number.isInteger(index)||index<0||index>8)return;
   tiles[index]=rotate(tiles[index]);
   turns[index]=(turns[index]+1)%4;
   try{if(deviceId)localStorage.setItem(draftKey,progress+turns.join(''));}catch{/* session only */}
  },
  send(){
   if(progress%2||progress===4||!traceCircuit(tiles).connected)return false;
   advance();return true;
  },
  hit(){
   if(progress%2!==1)return false;
   advance();tiles=board(progress/2);return true;
  },
 };
}
export type GuardianLink=ReturnType<typeof createGuardianLink>;
