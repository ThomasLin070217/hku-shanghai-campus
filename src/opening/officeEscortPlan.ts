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
const H=-56.11, G=-56.65, Z=E.z0;
export const ESCORT_END=8.80;
/** Two civilian silhouettes and two security silhouettes, each with an explicit route.
 * Stay on the south side of the corridor; the path to the lift remains on the north side. */
export const ESCORT_TRACKS:Readonly<Record<'students'|'guards',readonly Track[]>>={
 students:[
  [[0,7.91,H,1.4],[2.08,7.91,H,1.05],[3.02,7.81,H,1.25],[4.04,7.44,H,1.57],[4.55,7.38,Z+.10,2.6],[5.45,7.17,Z+1.03,2.65],[5.75,6.72,Z+1.30,2.55],[ESCORT_END,6.72,Z+1.30,2.55]],
  [[0,8.60,H,1.45],[2.62,8.60,H,1.59],[3.44,8.42,H,1.57],[4.95,7.53,H,1.57],[5.43,7.48,Z+.12,2.6],[6.29,7.91,Z+1.18,-2.7],[ESCORT_END,7.91,Z+1.18,-2.7]],
 ],
 guards:[
  [[0,7.68,Z+1.01,0],[.62,7.68,Z+1.01,0],[1.70,7.68,G,-1.57],[2.62,8.99,G,-.28],[3.40,9.04,-56.29,1.46],[4.82,8.54,-56.29,1.57],[5.64,7.58,-56.29,2.7],[6.33,7.52,Z+.71,3.05],[7.32,7.12,Z+1.31,2.55],[ESCORT_END,7.12,Z+1.31,2.55]],
  [[0,7.04,Z+1.14,0],[1.83,7.04,Z+1.14,0],[3.02,7.05,-56.29,-.28],[4.16,7.00,-56.29,-.21],[5.50,7.01,-56.29,-.04],[6.31,7.28,-56.29,-.72],[6.96,7.37,Z+.13,-2.98],[7.65,7.42,Z+1.24,3.12],[ESCORT_END,7.42,Z+1.24,3.12]],
 ],
};
const clamp=(x:number)=>Math.max(0,Math.min(1,x));
const ease=(x:number)=>{const t=clamp(x);return t*t*(3-2*t);};
export function bayDoorProgress(t:number){
 return t<0?0:ease(t/.75)*(1-ease((t-7.72)/.90));
}
export function escortPose(track:Track,t:number,out:{x:number;z:number;yaw:number}){
 let i=0;while(i<track.length-2&&t>track[i+1][0])i++;
 const [t0,x0,z0,r0=0]=track[i],[t1,x1,z1,r1=r0]=track[i+1];
 const f=clamp((t-t0)/(t1-t0)),turn=ease(f),angle=Math.atan2(Math.sin(r1-r0),Math.cos(r1-r0));
 out.x=x0+(x1-x0)*f;out.z=z0+(z1-z0)*f;out.yaw=r0+angle*turn;
}
