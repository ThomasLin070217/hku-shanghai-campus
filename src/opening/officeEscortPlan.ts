import {B4_LIFT as L} from './spatialLayout';
import type {LiftBox} from './lift';

const mid=(L.z0+L.z1)/2;
export const ESCORT_BAY={
 x0:6.16,x1:8.72,doorX:7.42,width:1.50,
 z0:mid+L.corridorWidth/2,z1:-53.98,
 floor:L.landing,height:2.27,wall:.12,
};
const E=ESCORT_BAY;
const edge=E.z0,lo=E.doorX-E.width/2,hi=E.doorX+E.width/2;
export function escortBayFloorAt(x:number,z:number){
 return x>=E.x0&&x<=E.x1&&z>=E.z0&&z<=E.z1?E.floor:null;
}
/** Both the hall shell and navigation consume the same opening and room bounds. */
export function escortLandingBoxes(boxes:LiftBox[]):LiftBox[]{
 const south=boxes.find(b=>b.name==='opening-lift-5f-corridor-south');
 if(!south)return boxes;
 const put=(name:string,x0:number,x1:number,z0:number,z1:number,bottom:number,top:number):LiftBox=>({name:'opening-security-bay-'+name,x0,x1,z0,z1,bottom,top});
 return boxes.flatMap(b=>b===south?[
  {...b,name:b.name+'-left',x1:lo},{...b,name:b.name+'-right',x0:hi},
  {...b,name:b.name+'-head',x0:lo,x1:hi,bottom:E.floor+E.height},
  put('floor',E.x0,E.x1,edge,E.z1,E.floor-.30,E.floor),
  put('ceiling',E.x0,E.x1,edge,E.z1,E.floor+L.clearHeight,E.floor+L.clearHeight+E.wall),
  put('wall-left',E.x0-E.wall,E.x0,edge,E.z1+E.wall,E.floor,E.floor+L.clearHeight),
  put('wall-right',E.x1,E.x1+E.wall,edge,E.z1+E.wall,E.floor,E.floor+L.clearHeight),
  put('wall-back',E.x0,E.x1,E.z1,E.z1+E.wall,E.floor,E.floor+L.clearHeight),
 ]:[b]);
}

/** Office pursuit is armed by the real pickup, not by path/visibility probes or waiting. */
export function atOfficeExit(p:{x:number;y:number;z:number},doorX:number,doorZ:number){
 return Math.abs(p.y-E.floor)<.32&&p.x>=doorX-.93&&p.x<=doorX+.18&&Math.abs(p.z-doorZ)<.57;
}

type Key=readonly [t:number,x:number,z:number,yaw?:number];
type Track=readonly Key[];
const H=-56.09;
const WEST=Math.PI/2,EAST=-Math.PI/2,IN=Math.PI;
export const ESCORT_END=8.95;
/** Two students and two guards, on a one-file departure route. Both guards
 * move to the west of the students before the procession; the east side of
 * the bay receives the students before the guards walk in behind them. */
export const ESCORT_TRACKS:Readonly<Record<'students'|'guards',readonly Track[]>>={
 students:[
  [[0,8.03,H,WEST],[2.62,8.03,H,WEST],[3.10,7.86,H,IN],[4.15,7.86,-55.10,IN],
   [4.75,8.22,-54.35,-2.75],[ESCORT_END,8.22,-54.35,-2.75]],
  [[0,8.78,H,WEST],[3.90,8.78,H,WEST],[4.95,7.80,H,IN],[5.80,7.80,-55.08,IN],
   [6.45,7.12,-54.34,2.40],[ESCORT_END,7.12,-54.34,2.40]],
 ],
 guards:[
  [[0,7.08,-55.02,0],[1.02,7.08,-55.02,0],[1.73,7.08,H,WEST],[2.38,6.26,H,EAST],
   [6.45,6.26,H,EAST],[7.24,6.97,H,IN],[8.13,6.98,-54.98,IN],[ESCORT_END,6.98,-54.98,IN]],
  [[0,7.82,-54.93,0],[2.20,7.82,-54.93,WEST],[3.25,7.02,-54.93,0],[4,7.02,H,EAST],
   [5.86,7.02,H,EAST],[6.53,7.84,H,IN],[7.36,7.84,-55.04,IN],[ESCORT_END,7.84,-55.04,IN]],
 ],
};
const clamp=(x:number)=>Math.max(0,Math.min(1,x));
const ease=(x:number)=>{const t=clamp(x);return t*t*(3-2*t);};
export function bayDoorProgress(t:number){
 return t<0?0:ease(t/.75)*(1-ease((t-7.95)/.90));
}
export function escortPose(track:Track,t:number,out:{x:number;z:number;yaw:number}){
 let i=0;while(i<track.length-2&&t>track[i+1][0])i++;
 const [t0,x0,z0,r0=0]=track[i],[t1,x1,z1,r1=r0]=track[i+1];
 const f=clamp((t-t0)/(t1-t0)),turn=ease(f),angle=Math.atan2(Math.sin(r1-r0),Math.cos(r1-r0));
 out.x=x0+(x1-x0)*f;out.z=z0+(z1-z0)*f;out.yaw=r0+angle*turn;
}
