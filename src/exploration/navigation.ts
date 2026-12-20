import {trees as lawnTrees,beds as lawnShrubs} from '../model/southLayout';
import {openingBindMeshes,openingObstacles,openingSupport,openingFloor} from '../opening/navigation';
import {LAWN_SIGN,LAWN_SIZE,OCULUS,oculusDeck} from '../model/videoFollowup';
import {SOUTH_LAWN,lawnSupport,COURTS,GOAL,goalLine,monumentTrees,axisWalkSupport,courtBeds,stairLoops,STAIR_BACK,STAIR_FRONT,STAIR_EDGE,stairHeight,driveLayout,centralWalkLayout,promenadeLayout,plantingBedLayout,contains,OPENING_STAIR_PASSAGE as SP} from '../model/groundLayout';
import {linkLayout} from '../model/nov14Details';
import {COURTYARD,courtyardHeight,courtyardGate,stairPoint} from '../model/courtyard';
import {landscapeLayout} from '../model/landscapeDetails';
import * as T from 'three';
import {CALIBRATED_LAYOUT as CL} from '../model/scaleCalibration';

import {LION,lionBodySize} from '../model/lionParameters';
import {SPORTS_DOOR,SPORTS_HALL} from '../model/sportsDoor';
import {NOV13 as N} from '../model/nov13Parameters';
import {MONUMENT_NIGHT_POLE, monumentPolePosition, VIDEO_DETAILS as V} from '../model/videoDetailsParameters';
import type {BuildingSpec,SiteParameters} from '../model/campusParameters';
import {EXPLORATION as C,LANDSCAPE as L} from './config';
export interface Obstacle {name:string;x:number;z:number;w:number;d:number;bottom:number;top:number;angle:number;radius?:number;open?:boolean}
/** Stable cylinder against oriented boxes. No render-mesh ownership; works after geometry merging. */
export function createNavigation(specs:BuildingSpec[],s:SiteParameters,opening=false){
 const obstacles:Obstacle[]=[];
 const drives=driveLayout(),walks=centralWalkLayout(s),promenades=promenadeLayout();
 const box=(name:string,x:number,z:number,w:number,d:number,top:number,bottom=0,angle=0)=>obstacles.push({name,x,z,w,d,bottom,top,angle});
 const circle=(name:string,x:number,z:number,r:number,top:number)=>obstacles.push({name,x,z,w:r*2,d:r*2,bottom:0,top,angle:0,radius:r});
 for(const b of specs){
  const a=b.rotation*Math.PI/180,co=Math.cos(a),si=Math.sin(a);
  const local=(name:string,x:number,z:number,w:number,d:number,top=b.height,bottom=0)=>box(b.id+'/'+name,b.x+co*x+si*z,b.z-si*x+co*z,w,d,top,bottom,a);
  if(b.kind==='bandTower'){
   const r=9.5,wing=(b.depth-r)/2;
   for(const k of [-1,1])local('wing',0,k*(b.depth+r)/4,b.width+.35,wing+.2);
   local('inset',0,0,b.width-6.4+.3,r);
   local('closed-doors',0,b.depth/2+.9,b.id==='B04'?8.6:9,2.9,4);
   local('canopy',0,b.depth/2+2,19.5,3.6,5.58,5.1);
  }else{local('closed-exterior',0,0,b.width+.6,b.depth+.6);if(b.kind==='frameTower')local('entrance-canopy',0,b.depth/2+1.5,12,3,4.35,4.05);}
  if(b.id==='B04'){
   for(const sign of [-1,1])local('entrance-planter',sign*L.entranceBedOffset,b.depth/2+L.entranceBedZ,L.entranceBedWidth,L.entranceBedDepth,1.0);
   local('CDS-1-sign',11.15,b.depth/2+6.13,.8,.3,2.65);
   for(const sign of [-1,1])local('security-pole',sign*9.25,b.depth/2+4.83,.15,.15,5.1);
  }
 }
 // Structural supports are solid; the space under raised walks stays accessible.
 for(const x of [CL.westWalkX]){for(let z=-52;z<=55;z+=12)if(z<27.5||z>42.5)box('walkway-column',x,z,.6,.6,s.bridgeHeight);for(const [start,end] of [[-57.5,27.5],[42.5,57.5]]){box('walkway-deck',x,(start+end)/2,4.4,end-start,s.bridgeHeight+.2,s.bridgeHeight-.2);for(const side of [-1,1])box('walkway-glass-guard',x+side*2.2,(start+end)/2,.08,end-start,s.bridgeHeight+1.27,s.bridgeHeight+.2);}}

 const od=oculusDeck(specs),r=od.holeRadius;
 for(const side of [-1,1])box('oculus-overhead-side',OCULUS.x+side*(od.width/2+r)/2,(od.north+od.south)/2,od.width/2-r,od.south-od.north,s.bridgeHeight+.2,s.bridgeHeight-.2);
 for(const [a,b] of [[od.north,OCULUS.z-r],[OCULUS.z+r,od.south]])box('oculus-overhead-end',OCULUS.x,(a+b)/2,r*2,b-a,s.bridgeHeight+.2,s.bridgeHeight-.2);
 for(const x of [OCULUS.x-5,OCULUS.x+5])for(const z of [OCULUS.z-5,OCULUS.z+5])box('oculus-column',x,z,.6,.6,s.bridgeHeight);
 for(let i=0;i<32;i++){const a=i/32*Math.PI*2,b=(i+1)/32*Math.PI*2,mid=(a+b)/2;box('oculus-glass-guard',OCULUS.x+3.12*Math.sin(mid),OCULUS.z+3.12*Math.cos(mid),2*3.12*Math.sin(Math.PI/32),.06,s.bridgeHeight+1.46,s.bridgeHeight+.38,mid);}
 for(let z=-94;z<=94;z+=13)for(const x of [-101,101])circle('tree',x,z,.23,3.8);

 for(let x=-82;x<=84;x+=14){circle('tree',x,-92.5,.23,3.8);circle('tree',x,108,.23,3.8);}
 for(const x of [-24])for(const z of [-25,-12])circle('tree',x,z,.23,3.8);
 for(const bed of plantingBedLayout())box('planting-bed',bed.x,bed.z,bed.width,bed.depth,.17);
 box('HKU-lawn-letters',LAWN_SIGN.x,LAWN_SIGN.z+LAWN_SIGN.depth/2,LAWN_SIZE.x,LAWN_SIZE.z,LAWN_SIGN.bottom+LAWN_SIZE.y,LAWN_SIGN.bottom);
 const hx=SPORTS_HALL.x,hz=s.sportsZ,hw=SPORTS_HALL.width,hd=SPORTS_HALL.depth,hh=SPORTS_HALL.wallHeight;
 // Walled, not one solid block: the fictional east door needs a real opening to walk through.
 box('sports-hall-west',hx-SPORTS_HALL.eastX,hz,.18,hd,hh);
 box('sports-hall-north',hx,hz-hd/2,hw,.18,hh);box('sports-hall-south',hx,hz+hd/2,hw,.18,hh);
 const eastOffset=(hd+SPORTS_DOOR.width)/4,eastSegment=(hd-SPORTS_DOOR.width)/2;
 for(const dz of [-eastOffset,eastOffset])box('sports-hall-east',hx+SPORTS_HALL.eastX,hz+dz,.18,eastSegment,hh);
 box('sports-hall-lintel',hx+SPORTS_HALL.eastX,hz,.18,SPORTS_DOOR.width,hh,SPORTS_DOOR.height);
 box(SPORTS_DOOR.id,hx+SPORTS_HALL.eastX,hz,.18,SPORTS_DOOR.width,SPORTS_DOOR.height);
 box('sports-hall-roof',hx,hz,hw,hd,SPORTS_HALL.ridge,hh);
 // The two basketball hoops stand inside; keep the poles solid so the player cannot walk through them.
 for(const end of [-1,1])box('basketball-hoop',hx+end*14.55,hz-2.0,.2,.2,3.75);
 for(const {x,width:w} of COURTS)for(const side of [-1,1])box('court-fence',x,s.sportsZ+side*13,w,.12,4);
 for(const side of [-1,1]){
  const x=goalLine(side);
  box('goal-net',x+side*GOAL.depth,s.sportsZ,.062,GOAL.half*2,.2+GOAL.height);
  for(const end of [-1,1])box('goal-side',x+side*GOAL.depth/2,s.sportsZ+end*GOAL.half,GOAL.depth+.1,.10,.2+GOAL.height);
 }
 for(const x of [-15.5,5.5])box('tennis-net',x,s.sportsZ,19,.1,1.3);
 const beds=courtBeds(s);
 for(const bed of beds)if(bed.tree)circle('court-tree',bed.x,bed.z,.13,4.2);
 for(const {x,y,z,half,thick,height} of stairLoops)box('seating-loop',x,z,thick,2*half+thick,y+height+thick,y);
 for(let i=0;i<L.stairCount;i+=3){
  const z=STAIR_BACK+(i+1.5)*L.stairRun;
  for(const x of [-STAIR_EDGE,STAIR_EDGE,0]){
   box('stair-handrail',x,z,.08,3*L.stairRun,stairHeight(i)+1.14,stairHeight(x===0?i+2:i));
  }
 }
 // Continuous top rim, with openings only at the two observed curved stair landings.
 const n=80;for(let i=0;i<n;i++){
  const a=i/n*Math.PI*2,b=(i+1)/n*Math.PI*2;
  const x0=s.plazaX+s.plazaRadiusX*Math.cos(a),z0=s.plazaZ+s.plazaRadiusZ*Math.sin(a);
  const x1=s.plazaX+s.plazaRadiusX*Math.cos(b),z1=s.plazaZ+s.plazaRadiusZ*Math.sin(b);
  if(!courtyardGate(s,(x0+x1)/2,(z0+z1)/2))box('plaza-guard',(x0+x1)/2,(z0+z1)/2,Math.hypot(x1-x0,z1-z0),.12,1.12,-.08,-Math.atan2(z1-z0,x1-x0));
  // Top at grade, not 5 cm proud: blocked() has no step-over, so a proud lip would seal
  // the two courtyard gates. The guard above still fences every non-gate segment.
  box('plaza-retaining-wall',(x0+x1)/2,(z0+z1)/2,Math.hypot(x1-x0,z1-z0),.35,0,-s.plazaDepth-.1,-Math.atan2(z1-z0,x1-x0));
 }
 // Conservative visible site boundary; no exploration beyond the referenced rectangle.
 for(const x of [-1,1])box('site-boundary',x*(s.width/2-.5),s.centerZ,.3,s.depth,1.1);
 for(const z of [-1,1])box('site-boundary',0,s.centerZ+z*(s.depth/2-.5),s.width,.3,1.1);
 for(const p of V.hedgeCenters){box('video-hedge',p.x,p.z,1.65,V.hedgeLength,.65);circle('video-sapling',p.x,p.z+2.3,.16,3.7);}
 for(const p of V.northernBeds)box('northern-hedge',p.x,-90.5,p.width,2.6,.76);
 const mon=V.monument;box('CDS-landscape-monument',mon.x,mon.z,mon.width,mon.depth,mon.height,0,mon.rotation);
 for(const {x,z} of monumentTrees){
  const co=Math.cos(mon.rotation),si=Math.sin(mon.rotation);
  circle('monument-tree',mon.x+x*co+z*si,mon.z-x*si+z*co,.1,3.8);
 }
 const pole=monumentPolePosition();circle('CDS-monument-lamp-pole',pole.x,pole.z,MONUMENT_NIGHT_POLE.radius,MONUMENT_NIGHT_POLE.height);
 const hs=V.hallSign;box('building-6-sign',hs.x,hs.z,hs.width,hs.depth,hs.height);
 for(const z of [-42,-19,48])circle('walk-lamp',CL.eastLampX,z,.10,4.8);
 for(const x of [-78,-40,0,40,78])circle('court-light',x,-102.5,.10,6.1);
 const lionBounds=lionBodySize();
 box(N.lion.id,N.lion.x+lionBounds.xOffset,N.lion.z+lionBounds.zOffset,N.lion.width,N.lion.depth,LION.groundY+N.lion.height,LION.groundY,LION.yaw);box('lion-support',LION.x,LION.z+.12,LION.support.width,LION.support.depth,LION.groundY+LION.support.height,LION.groundY,LION.yaw);
 for(const b of N.benches)box(b.id,b.x,b.z,.55,2.5,.70);
 const ms=N.mapSign;box(ms.id,ms.x,ms.z,ms.width,ms.depth,ms.height);
 for(const x of CL.eastKerbX)for(const [z,d]of [[-16,22],[13,14],[61,16]])box('promenade-kerb',x,z,.22,d,.14);
 // Geometry and collisions share the same curved flight parameters.
 for(let f=0;f<2;f++)for(let i=0;i<COURTYARD.steps;i++){
  const a=stairPoint(s,f,i/COURTYARD.steps),b=stairPoint(s,f,(i+1)/COURTYARD.steps);
  // The tread surface is modelled by support()/courtyardHeight; a solid box here would
  // make the flight unwalkable for the grid pathfinder (each 1 m cell straddles two treads).
  for(const side of [-1,1]){if(side===1&&i<2||side===-1&&i>=COURTYARD.steps-2)continue;const p0=stairPoint(s,f,i/COURTYARD.steps,side*(COURTYARD.width/2-.04)),p1=stairPoint(s,f,(i+1)/COURTYARD.steps,side*(COURTYARD.width/2-.04));box('curved-stair-guard',(p0.x+p1.x)/2,(p0.z+p1.z)/2,Math.hypot(p1.x-p0.x,p1.z-p0.z),.055,Math.max(a.y,b.y)+1.05,Math.min(a.y,b.y),-Math.atan2(p1.z-p0.z,p1.x-p0.x));}
 }
 const planted=landscapeLayout(specs,s);for(const bed of planted.beds)if(bed.kerb)box(bed.id,bed.x,bed.z,bed.w,bed.d,bed.y+bed.kerb,bed.y);for(const tree of planted.trees)circle(tree.id,tree.x,tree.z,.13,tree.y+tree.height*.8);
 // Existing trees already have a collision from landscapeLayout. Cover
 // new hard stems and the woody cores, leaving the low grass permeable.
 for(const [x,z,h,existing] of lawnTrees)if(!existing)circle('lawn-sapling',x,z,.105,SOUTH_LAWN.top+h*.8);
 for(const [x,z,w,d,h] of lawnShrubs)if(h>.7)box('lawn-shrub',x,z,w*1.18,d*1.18,SOUTH_LAWN.top+h,SOUTH_LAWN.top);
 // A012 corridor and support collisions retired by the 2026-11-20 user correction.
 const link=linkLayout(specs);
 for(const side of [-1,1]){box('side-passage-planter',link.x+side*(link.width/2+1.6),link.planterZ,3.4,1.2,.65);for(const z of [-20,-6])circle('north-green-link-tree',side*10.5,z,.12,4.2);}
 if(opening){openingObstacles(obstacles);box('opening-stair-passage-ceiling',SP.x,SP.z,SP.width,SP.depth,4.2,SP.clearHeight);}
 const meshByObstacle=new WeakMap<Obstacle,T.Mesh>();
 function syncObstacleMesh(o:Obstacle){
  const mesh=meshByObstacle.get(o);if(!mesh)return;
  const h=o.top-o.bottom;
  if(o.open||h<=1e-4||o.w<=1e-4||o.d<=1e-4){
   mesh.scale.set(0,0,0);mesh.position.set(0,-1e6,0);mesh.updateMatrixWorld();return;
  }
  const init=mesh.userData as {w:number;h:number;d:number};
  mesh.scale.set(o.w/init.w,h/init.h,o.d/init.d);
  mesh.position.set(o.x,(o.top+o.bottom)/2,o.z);
  mesh.rotation.y=o.angle;
  mesh.updateMatrixWorld();
 }
 const meshes=obstacles.map(o=>{
  const initW=Math.max(1e-3,o.w),initH=o.top-o.bottom>1e-4?o.top-o.bottom:1,initD=Math.max(1e-3,o.d);
  const mesh=new T.Mesh(new T.BoxGeometry(initW,initH,initD));
  mesh.name=o.name;mesh.userData={w:initW,h:initH,d:initD};
  meshByObstacle.set(o,mesh);
  syncObstacleMesh(o);
  return mesh;
 });
 if(opening)openingBindMeshes(syncObstacleMesh);
 /** The campus height BEFORE the opening's floors are added, and with no side effects. */
 function ground(x:number,z:number,y:number):number|null{
  if(Math.abs(x)>s.width/2-.75||Math.abs(z-s.centerZ)>s.depth/2-.75)return null;
  let h=0;
  if(drives.some(r=>contains(r,x,z)))h=.05;
  if(walks.some(r=>contains(r,x,z)))h=.07;
  // R011 North_court_stair_link: the 4x3 m paved slab at z -27..-24 rendered in
  // nov14Details.ts, top y=.04. The old -27<z<2 axis strip was its pre-move extent.
  if(Math.abs(x)<2&&z>=-27&&z<=-24)h=Math.max(h,.04);
  const dx=x-s.plazaX,dz=z-s.plazaZ,q=Math.hypot(dx/s.plazaRadiusX,dz/s.plazaRadiusZ);
  if(q<1){
   h=-s.plazaDepth;
   const stair=courtyardHeight(s,x,z);if(stair!==null&&stair<=y+C.maxStep+.04)h=stair;
  }
  if(Math.abs(x)<L.stairWidth/2&&z>=STAIR_BACK&&z<=STAIR_FRONT){
   const idx=Math.min(L.stairCount-1,Math.max(0,Math.floor((z-STAIR_BACK)/L.stairRun)));
   h=stairHeight(idx);
   if(Math.abs(x)>L.stairWalkWidth/2)h=stairHeight(idx-idx%3);
  }
  if(opening&&Math.abs(x)<SP.width/2&&Math.abs(z-SP.z)<SP.depth/2&&y<SP.clearHeight-.2)h=0;
  if(Math.abs(x)<15&&z>=-52.7&&z< -51.4)h=5.1;
  const lawn=lawnSupport(x,z);
  if(lawn)h=Math.max(h,lawn);
  if(q>=1&&q<3){
   h=Math.max(h,axisWalkSupport(s,x,z));
   if(beds.some(b=>contains(b,x,z)))h=Math.max(h,.09);
  }
  if(Math.abs(x)<s.sportsWidth/2&&Math.abs(z-s.sportsZ)<s.sportsDepth/2)h=.14;
  if(Math.abs(x-SPORTS_HALL.x)<SPORTS_HALL.width/2-.09&&Math.abs(z-s.sportsZ)<SPORTS_HALL.depth/2-.09)h=Math.max(h,SPORTS_HALL.floorTop);
  if(COURTS.some(c=>Math.abs(x-c.x)<c.width/2)&&Math.abs(z-s.sportsZ)<12.5)h=.19;
  if(promenades.some(r=>contains(r,x,z)))h=Math.max(h,V.pathHeight);
  const mx=Math.cos(mon.rotation)*(x-mon.x)-Math.sin(mon.rotation)*(z-mon.z),mz=Math.sin(mon.rotation)*(x-mon.x)+Math.cos(mon.rotation)*(z-mon.z);
  if(Math.abs(mx)<2.6&&Math.abs(mz-.5)<1.5)h=Math.max(h,.14);
  if(Math.abs(x-V.track.x)<V.track.width/2&&Math.abs(z-V.track.z)<V.track.depth/2)h=Math.max(h,V.track.height);
  const ns=V.northernSteps,nb=specs.find(b=>b.id===ns.building)!;
  if(Math.abs(x-nb.x)<ns.width/2){const distance=nb.z-nb.depth/2-z;if(distance>0&&distance<ns.run*ns.count)h=Math.max(h,(ns.count-Math.floor(distance/ns.run))*ns.rise);}
  // The entrance threshold is a small climb, not the auditorium's grand stair.
  const b=specs.find(b=>b.id==='B04')!,a=b.rotation*Math.PI/180;
  const bx=Math.cos(a)*(x-b.x)-Math.sin(a)*(z-b.z),bz=Math.sin(a)*(x-b.x)+Math.cos(a)*(z-b.z);
  if(Math.abs(bx)<b.width/2&&bz>b.depth/2+.1&&bz<b.depth/2+9.7)h=Math.max(h,.08);
  if(Math.abs(bx)<b.width/2+2&&bz>b.depth/2+9.75&&bz<b.depth/2+16.25)h=Math.max(h,.045);
  if(Math.abs(bx)<5.7&&bz>b.depth/2&&bz<b.depth/2+3.03)h=Math.max(h,.12);

  return h;
 }
 /** The player's ground query. In the opening it also drives the lift and the office (`openingSupport`). */
 function support(x:number,z:number,y:number):number|null{
  const h=ground(x,z,y);
  return opening?openingSupport(x,z,y,h):h;
 }
 /** The ground without the side effects: for anything that is not the player asking where the floor is. */
 function floorAt(x:number,z:number,y:number):number|null{
  const h=ground(x,z,y);
  return opening?openingFloor(x,z,y,h):h;
 }
 function overlaps(o:Obstacle,x:number,z:number,r=C.radius){
  if(o.open)return false;
  const dx=x-o.x,dz=z-o.z;if(o.radius)return dx*dx+dz*dz<(o.radius+r)**2;
  const co=Math.cos(o.angle),si=Math.sin(o.angle),lx=co*dx-si*dz,lz=si*dx+co*dz;
  return Math.max(Math.abs(lx)-o.w/2,0)**2+Math.max(Math.abs(lz)-o.d/2,0)**2<r*r;
 }
 function contacts(x:number,z:number,y:number,height=C.height){return obstacles.filter(o=>y+height>o.bottom+.003&&y<o.top-.003&&overlaps(o,x,z));}
 function blocked(x:number,z:number,y:number,r=C.radius){return obstacles.some(o=>y+C.height>o.bottom+.003&&y<o.top-.003&&overlaps(o,x,z,r));}
 function step(position:T.Vector3,dx:number,dz:number){
  // Subdivide even a low-FPS update: no tunnelling through thin glass or trunks.
  const n=Math.max(1,Math.ceil(Math.hypot(dx,dz)/.07));
  const valid=(x:number,z:number)=>{const h=support(x,z,position.y);if(h===null||h-position.y>C.maxStep+.001||position.y-h>C.maxDrop+.001||blocked(x,z,h))return false;
   // Support check around the feet stops balancing on the lip of a large drop.
   for(const [ox,oz]of [[.16,0],[-.16,0],[0,.16],[0,-.16]]){const sh=support(x+ox,z+oz,h);if(sh===null||h-sh>C.maxDrop+.02)return false;}
   position.set(x,h,z);return true;};
  for(let i=0;i<n;i++){const x=position.x+dx/n,z=position.z+dz/n;if(!valid(x,z)){valid(x,position.z);valid(position.x,z);}}
 }
 function surface(x:number,z:number,y:number):'grass'|'paving'{return (lawnSupport(x,z)===SOUTH_LAWN.top&&Math.abs(y-SOUTH_LAWN.top)<.12)||(Math.abs(y-.09)<.01&&beds.some(b=>contains(b,x,z)))?'grass':'paving';}
 // Coarse walkable rectangle for grid pathfinding; same margins as support().
 const bounds={minX:-(s.width/2-.75),maxX:s.width/2-.75,minZ:s.centerZ-(s.depth/2-.75),maxZ:s.centerZ+(s.depth/2-.75)};
 function setDoorOpen(name:string,open:boolean){for(const o of obstacles)if(o.name===name){o.open=open;syncObstacleMesh(o);}}
 function doorOpen(name:string){return obstacles.some(o=>o.name===name&&o.open===true);}
 return{surface,obstacles,meshes,support,floorAt,blocked,contacts,overlaps,step,bounds,setDoorOpen,doorOpen,dispose(){meshes.forEach(m=>{m.geometry.dispose();(m.material as T.Material).dispose();});}};
}
export type Navigation=ReturnType<typeof createNavigation>;
