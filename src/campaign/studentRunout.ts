import * as T from 'three';
import {gaitPhase,gaitBlend,setCrowdGait} from '../gameplay/crowdGait';
import {guestCanStep,STUDENT_BODY,type ActorBody,type Feet} from '../exploration/actorBodies';
import {SITE} from '../model/campusParameters';
import {SPORTS_HALL} from '../model/sportsDoor';
import {CROWD,type createStudentCrowd} from '../gameplay/studentCrowd';

/**
 * The sports-hall run-out: when the east door opens, the 100 students walk to
 * the gate inside the hall, through the doorway, and fan out over the plaza.
 *
 * The route and every jitter come from the placement index through the same
 * seeded generator `studentCrowd` uses (no Math.random), so two runs — and the
 * check — produce identical positions. Released students are staggered from the
 * door outward: the 12 nearest leave 0.14 s apart, the rest 0.05 s apart.
 */
export interface StudentRunoutWorld{
 /** Terrain height under (x,z), or null when a step from `fromY` is not walkable. */
 support(x:number,z:number,fromY:number):number|null;
 /** Solid at feet height `y`; `exploration/navigation.blocked` supplies this in the game. */
 blocked?:(x:number,z:number,y:number)=>boolean;
}
type Crowd=ReturnType<typeof createStudentCrowd>;

export const STUDENT_RUNOUT={
 doorX:SPORTS_HALL.x+SPORTS_HALL.eastX,      // −48.5, the plane of the east door
 doorZ:SITE.sportsZ,                          // −117
 gateX:SPORTS_HALL.x+SPORTS_HALL.eastX-1.1,   // −49.6, the last metre inside the hall
 gateHalfZ:1,
 insideSpeed:2.4,
 doorSpeed:3.4,
 firstLeavers:12,
 firstGap:.14,
 restGap:.05,
 outsideMinX:-44,
 outsideMaxX:-36,
 stopMinZ:-124,
 stopMaxZ:-110,
 /** The check counts a student outside once past this x. */
 outsideX:-47,
 bob:.04,
 movingSpeed:.05,
 decelerate:1.10,
 /** Long frames are split so a student can never skip through a wall. */
 substep:1/30,
 sourceFile:'src/campaign/studentRunout.ts',
};

type Waypoint={x:number;z:number;speed:number};
interface Student{
 index:number;x:number;z:number;y:number;yaw:number;scale:number;
 releaseTime:number;released:boolean;speed:number;phase:number;blend:number;
 goal:number;stopped:boolean;route:Waypoint[];bypass:0|1|-1;settling:number;
}
export interface RunoutCounts{inside:number;outside:number;moving:number}

/** Deterministic scatter, the same generator as `src/gameplay/studentCrowd.ts`. */
function random(seed:number){let s=seed>>>0;return()=>{s=(s+0x6d2b79f5)>>>0;let t=s;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return((t^(t>>>14))>>>0)/4294967296;};}

export function createStudentRunout(crowd:Crowd,world:StudentRunoutWorld){
 const {doorX,doorZ,gateX,gateHalfZ,insideSpeed,doorSpeed,outsideMinX,outsideMaxX,stopMinZ,stopMaxZ}=STUDENT_RUNOUT;
 const clamp=(value:number,min:number,max:number)=>Math.min(max,Math.max(min,value));
 const slot=(i:number)=>({x:outsideMaxX-.42-Math.floor(i/16)*.82,z:stopMinZ+.49+(i%16)*.86});
 const students:Student[]=crowd.placements.map((placement,index)=>{
  const next=random(20261122+index*7919);
  const gateZ=clamp(placement.z,doorZ-gateHalfZ,doorZ+gateHalfZ);
  const outsideX=outsideMinX+next()*(outsideMaxX-outsideMinX)*.25;
  const outsideZ=doorZ-2+next()*4;
  const stopX=slot(index).x;
  const stopZ=slot(index).z;
  return{
   index,x:placement.x,z:placement.z,y:SPORTS_HALL.floorTop,scale:placement.scale,
   yaw:placement.yaw,releaseTime:Infinity,released:false,speed:0,phase:next(),blend:0,
   goal:0,stopped:false,bypass:0,settling:0,
   route:[
    {x:gateX,z:gateZ,speed:insideSpeed},
    {x:doorX,z:gateZ,speed:doorSpeed},
    {x:outsideX,z:outsideZ,speed:doorSpeed},
    {x:stopX,z:stopZ,speed:doorSpeed},
   ],
  };
 });
 const matrices=students.map(()=>new T.Matrix4());
 const position=new T.Vector3(),quaternion=new T.Quaternion(),scale=new T.Vector3(),up=new T.Vector3(0,1,0);
 let elapsed=0,releasedAll=false;
 let avoid:Feet|undefined;

 // One-metre intrusive cell lists: fixed storage for the whole run and local queries only.
 const columns=64,rows=40,heads=new Int16Array(columns*rows),links=new Int16Array(students.length),cells=new Int16Array(students.length);
 const ix=(x:number)=>Math.floor(x+93),iz=(z:number)=>Math.floor(z-doorZ+20);
 function insert(student:Student){
  const x=ix(student.x),z=iz(student.z);
  if(x<0||x>=columns||z<0||z>=rows){cells[student.index]=-1;return;}
  const cell=x+columns*z,i=student.index;
  links[i]=heads[cell];heads[cell]=i;cells[i]=cell;
 }
 function relocate(student:Student){
  const i=student.index,old=cells[i],x=ix(student.x),z=iz(student.z);
  if(x>=0&&x<columns&&z>=0&&z<rows&&old===x+columns*z)return;
  if(old>=0){
   if(heads[old]===i)heads[old]=links[i];
   else for(let j=heads[old];j>=0;j=links[j])if(links[j]===i){links[j]=links[i];break;}
  }
  insert(student);
 }
 function clearOfStudents(student:Student,x:number,z:number){
  const cx=ix(x),cz=iz(z);
  for(let u=Math.max(0,cx-1);u<=Math.min(columns-1,cx+1);u++)for(let v=Math.max(0,cz-1);v<=Math.min(rows-1,cz+1);v++){
   for(let i=heads[u+columns*v];i>=0;i=links[i]){
    if(i===student.index)continue;
    const other=students[i],dx=x-other.x,dz=z-other.z,range=STUDENT_BODY.radius*(student.scale+other.scale);
    if(dx*dx+dz*dz<range*range-1e-9)return false;
   }
  }
  return true;
 }
 const pass=(student:Student,x:number,z:number)=>free(x,z,student.y)&&guestCanStep(student,x,student.y,z,student.scale,avoid)&&clearOfStudents(student,x,z);
 /** True while (x,z) is not inside an obstacle at the student's feet height. */
 function free(x:number,z:number,y:number){return !world.blocked||!world.blocked(x,z,y);}
 /** Move along (ux,uz); blocked steps slide along one axis or turn tangentially
  *  (the two basketball-hoop poles sit in the hall) so nobody stops on a pole. */
 function tryStep(student:Student,ux:number,uz:number,length:number){
  const dx=ux*length,dz=uz*length;

  if(pass(student,student.x+dx,student.z+dz)){student.x+=dx;student.z+=dz;return length;}
  if(Math.abs(ux)>=Math.abs(uz)){
   if(pass(student,student.x+dx,student.z)){student.x+=dx;return Math.abs(dx);}
   if(pass(student,student.x,student.z+dz)){student.z+=dz;return Math.abs(dz);}
  }else{
   if(pass(student,student.x,student.z+dz)){student.z+=dz;return Math.abs(dz);}
   if(pass(student,student.x+dx,student.z)){student.x+=dx;return Math.abs(dx);}
  }
  for(const turn of [Math.PI/2,-Math.PI/2,Math.PI/4,-Math.PI/4]){
   const cos=Math.cos(turn),sin=Math.sin(turn),tx=ux*cos-uz*sin,tz=ux*sin+uz*cos;
   if(pass(student,student.x+tx*length,student.z+tz*length)){student.x+=tx*length;student.z+=tz*length;return length;}
  }
  return 0;
 }
 /** Inside the hall the feet stay on the raised floor; outside they follow the terrain.
  *  The door threshold slab spans x −48.63…−48.37 (top 0.31), so `floorTop` holds
  *  across it and the terrain takes over east of the slab. */
 function settle(student:Student){
  if(student.x<=doorX+.13){student.y=SPORTS_HALL.floorTop;return;}
  const ground=world.support(student.x,student.z,student.y+.6);
  if(ground!==null)student.y=ground;
 }
 function advance(student:Student,dt:number):boolean{
  if(student.stopped){const before=student.blend;student.blend=gaitBlend(before,0,dt);return before-student.blend>.0002;}
  if(!student.released){
   if(elapsed<student.releaseTime)return false;
   student.released=true;
  }
  const waypoint=student.route[student.goal];
  if(!waypoint){student.stopped=true;student.speed=0;return true;}
  let tx=waypoint.x,tz=waypoint.z;
  // A person normally stands outside the east door watching the evacuation. Fan
  // around them instead of oscillating at the cylinder or queuing for 30 s.
  const detour=avoid&&Math.abs(student.y-avoid.y)<1&&waypoint.x>avoid.x+.12&&
   student.x<avoid.x+.80&&student.x>avoid.x-1.75&&
   (student.bypass!==0||Math.abs(student.z-avoid.z)<.88);
  if(detour&&avoid){
   if(!student.bypass)student.bypass=student.z===avoid.z?(student.index%2?1:-1):student.z>avoid.z?1:-1;
   tx=avoid.x+.84;tz=avoid.z+student.bypass*1.02;
   // First build lateral separation on the near side, then walk past.
   if(student.x<avoid.x-.57&&Math.abs(student.z-avoid.z)<.82)tx=avoid.x-.73;
  }else student.bypass=0;
  const dx=tx-student.x,dz=tz-student.z,distance=Math.hypot(dx,dz);
  const last=student.goal===student.route.length-1;
  // Intermediate marks guide the flow; they are not points every student must occupy.
  const through=student.goal===0&&student.x>=gateX-.7&&Math.abs(student.z-doorZ)<1.17
   ||student.goal===1&&student.x>=doorX+.18
   ||student.goal===2&&student.x>=outsideMinX-.28;
  if(through){student.goal++;return true;}
  if(distance<1e-6){
   if(detour)return false;
   student.goal++;if(student.goal>=student.route.length){student.stopped=true;student.speed=0;}
   return true;
  }
  // Ease out over the last 1.5 m so the crowd stops in the dispersal box.
  const speed=last?Math.min(waypoint.speed,waypoint.speed*distance/STUDENT_RUNOUT.decelerate):waypoint.speed;
  if(last&&!detour&&distance<=.075&&pass(student,waypoint.x,waypoint.z)){
   student.x=waypoint.x;student.z=waypoint.z;student.goal++;student.stopped=true;student.speed=0;settle(student);return true;
  }
  const fromX=student.x,fromZ=student.z;
  const moved=tryStep(student,dx/distance,dz/distance,Math.min(speed*dt,distance));
  if(last&&!detour&&student.x>=outsideMinX&&student.x<=outsideMaxX&&student.z>=stopMinZ&&student.z<=stopMaxZ){
   // Once in the safe dispersal area, settle locally instead of pushing past
   // standing classmates for an exact pre-assigned point.
   const progress=distance-Math.hypot(tx-student.x,tz-student.z);
   student.settling=progress<dt*.12?student.settling+dt:0;
   if(student.settling>.7){student.stopped=true;student.speed=0;settle(student);return true;}
  }else student.settling=0;

  if(moved<=1e-9){const before=student.blend;student.speed=0;student.blend=gaitBlend(before,0,dt);return before-student.blend>.0002;}
  student.speed=speed;
  student.phase=gaitPhase(student.phase,moved);
  student.blend=gaitBlend(student.blend,moved/dt,dt);
  const vx=student.x-fromX,vz=student.z-fromZ;
  if(Math.hypot(vx,vz)>1e-9)student.yaw=Math.atan2(-vx,-vz);
  if(!detour&&distance-moved<=1e-4){student.goal++;if(student.goal>=student.route.length){student.stopped=true;student.speed=0;}}
  settle(student);
  return true;
 }
 /** Rewrite every instance matrix from its placement's student state. */
 function writeMatrices(){
  for(let i=0;i<students.length;i++){
   const student=students[i];
   position.set(student.x,student.y,student.z);
   quaternion.setFromAxisAngle(up,student.yaw);
   scale.setScalar(student.scale);
   matrices[i].compose(position,quaternion,scale);
  }
  for(const mesh of crowd.meshes){
   const indices=mesh.userData.studentIndices as number[]|undefined;
   if(!indices)continue;
   for(let i=0;i<indices.length;i++){
    const student=students[indices[i]];
    mesh.setMatrixAt(i,matrices[indices[i]]);
    setCrowdGait(mesh,i,student.phase,student.blend);
   }
   mesh.geometry.getAttribute('crowdGait').needsUpdate=true;
   mesh.instanceMatrix.needsUpdate=true;
   // `setMatrixAt` does not move the culling volume: without this the stale,
   // hall-sized sphere frustum-culls the crowd the moment it walks outside.
   mesh.computeBoundingSphere();
  }
 }
 /** Start the run-out once; the chapter calls this the moment the lock opens. */
 function release(){
  if(releasedAll)return false;
  releasedAll=true;elapsed=0;
  const order=students.map(student=>({student,distance:Math.hypot(student.x-doorX,student.z-doorZ)}))
   .sort((a,b)=>a.distance-b.distance||a.student.index-b.student.index);
  order.forEach(({student},rank)=>{
   // Fill the far end first so stationary students don't seal off unused slots.
   const stop=student.route[3];Object.assign(stop,slot(rank));
   const lane=Math.sign(student.z-doorZ)*.84;
   student.route[0].z=lane+doorZ;student.route[1].z=lane+doorZ;
   student.route[1].x=doorX+.32;
   student.route[2].x=outsideMinX+.02;
   student.route[2].z=clamp(stop.z,doorZ-2.65,doorZ+2.65);
   student.releaseTime=rank<STUDENT_RUNOUT.firstLeavers
    ?rank*STUDENT_RUNOUT.firstGap
    :STUDENT_RUNOUT.firstLeavers*STUDENT_RUNOUT.firstGap+(rank-STUDENT_RUNOUT.firstLeavers)*STUDENT_RUNOUT.restGap;
  });
  return true;
 }
 /** Place the whole crowd at its stop points in one call, yaw east and no bob:
  *  a save restored at `ending`/`done` finds the students already outside. */
 function finish(){
  releasedAll=true;elapsed=0;
  for(const student of students){
   const stop=student.route[student.route.length-1];
   student.x=stop.x;student.z=stop.z;
   student.released=true;student.stopped=true;student.speed=0;student.phase=0;student.blend=0;
   student.goal=student.route.length;student.yaw=CROWD.yaw;
   settle(student);
  }
  writeMatrices();
 }
 function update(dt:number,player?:Feet){
  if(!releasedAll||dt<=0)return;
  avoid=player;
  let remaining=dt,changed=false;
  while(remaining>1e-9){
   const step=Math.min(remaining,STUDENT_RUNOUT.substep);
   elapsed+=step;
   heads.fill(-1);cells.fill(-1);
   for(const student of students)insert(student);
   for(const student of students)if(advance(student,step)){relocate(student);changed=true;}
   remaining-=step;
  }
  avoid=undefined;
  if(changed)writeMatrices();
 }
 function counts():RunoutCounts{
  let inside=0,outside=0,moving=0;
  for(const student of students){
   if(student.x>STUDENT_RUNOUT.outsideX)outside++;else inside++;
   if(student.speed>STUDENT_RUNOUT.movingSpeed)moving++;
  }
  return{inside,outside,moving};
 }
 function syncBodies(bodies:ActorBody[]){
  for(let i=0;i<students.length;i++){
   const s=students[i],b=bodies[i];
   b.x=s.x;b.y=s.y;b.z=s.z;b.radius=STUDENT_BODY.radius*s.scale;
   b.height=STUDENT_BODY.height*s.scale;b.visible=crowd.root.visible;
  }
 }
 return{
  counts,update,release,finish,syncBodies,
  dispose(){students.length=0;releasedAll=false;},
 };
}
export type StudentRunout=ReturnType<typeof createStudentRunout>;
