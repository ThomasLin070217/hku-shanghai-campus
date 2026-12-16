import {Vector3,type PerspectiveCamera} from 'three';
import {OPENING as O} from '../opening/spatialLayout';
import type {OpeningStage} from '../opening/contracts';

type Route=readonly (readonly number[])[];
const backToDinner=[...O.routeB6].reverse();
export const openingRoutes:Partial<Record<OpeningStage,Route>>={
 to_b5:O.routeB5,to_b6:O.routeB6,return_b5:backToDinner,to_b4:O.routeB4,
};

/** Select the next corner on the nearest segment. No cursor to lose on
 * respawn. Off the route, first guide back to the path itself. */
export function nextWaypoint(route:Route,x:number,z:number){
 let best=Infinity,index=0,px=x,pz=z;
 for(let i=1;i<route.length;i++){
  const [ax,az]=route[i-1],dx=route[i][0]-ax,dz=route[i][1]-az;
  const t=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz||1)));
  const u=ax+t*dx,v=az+t*dz,d=(x-u)**2+(z-v)**2;
  if(d<=best){best=d;index=i;px=u;pz=v;}
 }
 // Do not cut the first corner when starting behind the path. In particular,
 // the power ring to east-door diagonal clips a tree just south of the lawn.
 if(index===1&&best>4&&px===route[0][0]&&pz===route[0][1])return route[0];
 if(best>36&&route.length>1)return [px,pz];
 while(index<route.length-1&&Math.hypot(route[index][0]-x,route[index][1]-z)<2)index++;
 return route[index];
}

export type Guide={left:number;top:number;edge:'left'|'right'|'';meters:number};
const point=new Vector3();
/** The HUD marker points at the objective itself, not at the next waypoint on the
 * drawn route: the route stays a planning aid, while the arrow always names the
 * destination from the start of the leg. */
export function projectGuide(target:readonly number[],position:Vector3,camera:PerspectiveCamera):Guide|undefined{
 const x=Number(target[0]),y=Number(target[1]),z=Number(target[2]);
 if(![x,y,z].every(Number.isFinite))return;
 const meters=Math.round(Math.hypot(x-position.x,z-position.z));
 if(meters<2)return;
 camera.updateMatrixWorld();
 point.set(x,y,z).applyMatrix4(camera.matrixWorldInverse);
 const behind=point.z>=0;
 if(!behind)point.applyMatrix4(camera.projectionMatrix);
 const edge=behind||Math.abs(point.x)>.88?(point.x<0?'left':'right'):'';
 const left=edge?(edge==='left'?6:94):50+point.x*50;
 // Keep the crosshair free when looking along a long, flat walkway.
 const top=edge?50:Math.max(29,Math.min(73,42-point.y*50));
 return{left,top,edge,meters};
}
