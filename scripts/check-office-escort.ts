import assert from 'node:assert/strict';
import {B4_OFFICE} from '../src/opening/b4Office';
import {ROBOT_BODY,STUDENT_BODY} from '../src/exploration/actorBodies';
import {EXPLORATION} from '../src/exploration/config';
import {createNavigation} from '../src/exploration/navigation';
import {BUILDINGS,SITE} from '../src/model/campusParameters';
import {ESCORT_BAY as E,ESCORT_END,ESCORT_TRACKS,escortPose,bayDoorProgress,atOfficeExit} from '../src/opening/officeEscortPlan';
import {createOpeningRuntime,validOpeningRuntime} from '../src/opening/runtime';

const d=B4_OFFICE.door,here={x:d.x0,y:E.floor,z:d.centre};
assert.equal(atOfficeExit(here,d.x0,d.centre),true);
for(const p of [{...here,y:5.1},{...here,z:d.centre+1},{...here,x:d.x1+1},{...here,x:d.x0-4}]){
 assert.equal(atOfficeExit(p,d.x0,d.centre),false,'only the actual 5F office threshold can trigger');
}
const world=createNavigation(BUILDINGS,SITE,true);
for(let x=4.7;x<d.x0-.3;x+=.10){
 assert.equal(world.blocked(x,d.centre,E.floor),false,'the main route through the corridor stays clear');
}
assert.equal(world.floorAt(E.doorX,E.z0+1,E.floor),E.floor,'the service bay has a real floor');
assert.equal(world.blocked(E.doorX,E.z0+.23,E.floor),true,'players cannot be trapped behind the security door');
assert.equal(bayDoorProgress(0),0);
assert.equal(bayDoorProgress(.75),1);
assert.equal(bayDoorProgress(ESCORT_END),0);
const tracks=[...ESCORT_TRACKS.students,...ESCORT_TRACKS.guards];
const bodies=[STUDENT_BODY,STUDENT_BODY,ROBOT_BODY,ROBOT_BODY];
const names=['student 1','student 2','guard 1','guard 2'];
const point=()=>({x:0,z:0,yaw:0});
const minima:number[]=[];
// The track coordinates are piecewise linear, so the exact minimum is
// either an endpoint or a relative-position projection inside each interval.
for(let i=0;i<tracks.length;i++)for(let j=i+1;j<tracks.length;j++){
 const times=[...new Set([...tracks[i],...tracks[j]].map(k=>k[0]))].sort((a,b)=>a-b);
 const p=point(),q=point(),p1=point(),q1=point();
 let min=Infinity,at=-1;
 for(let k=0;k<times.length-1;k++){
  const a=times[k],b=times[k+1];
  escortPose(tracks[i],a,p);escortPose(tracks[j],a,q);
  escortPose(tracks[i],b,p1);escortPose(tracks[j],b,q1);
  const x=p.x-q.x,z=p.z-q.z,dx=p1.x-q1.x-x,dz=p1.z-q1.z-z;
  const denom=dx*dx+dz*dz,f=denom>0?Math.max(0,Math.min(1,-(x*dx+z*dz)/denom)):0;
  const d=Math.hypot(x+dx*f,z+dz*f);
  if(d<min){min=d;at=a+(b-a)*f;}
 }
 const required=bodies[i].radius+bodies[j].radius+.02;
 assert.ok(min>=required,`${names[i]} / ${names[j]} overlap: ${min.toFixed(3)} m at ${at.toFixed(3)}s; require ${required.toFixed(3)} m`);
 minima.push(+min.toFixed(3));
}
for(const [index,track] of tracks.entries()){
 const body=bodies[index];
 const pose={x:0,z:0,yaw:0};let previous=undefined;
 for(let i=0;i<=Math.ceil(ESCORT_END*60);i++){
  const t=i/60;escortPose(track,t,pose);
  if(previous)assert.ok(Math.hypot(pose.x-previous.x,pose.z-previous.z)<.05,'the escort cannot teleport any actor');
  // Include both collision radii, not just the actor centre.
  assert.ok(pose.z>d.centre+EXPLORATION.radius+body.radius+.025&&pose.z<E.z1,'the escort leaves the elevator path clear even while moving');
  if(Math.abs(pose.z-E.z0)<body.radius+.025){
   const gap=E.width/2*bayDoorProgress(t);
   assert.ok(Math.abs(pose.x-E.doorX)+body.radius<gap,`${names[index]} clears the moving shutter with their full radius at ${t.toFixed(3)}s`);
  }
  if(pose.z>E.z0+body.radius){
   assert.ok(pose.x>E.x0+body.radius&&pose.x<E.x1-body.radius&&pose.z<E.z1-body.radius,`${names[index]} leaves clearance from every wall inside the bay`);
  }
  previous={...pose};
 }
 assert.ok(pose.z>E.z0+.65,'dismiss characters only once behind the closed security door');
}
const base=createOpeningRuntime();
assert.deepEqual(validOpeningRuntime(base),base);
assert.deepEqual(validOpeningRuntime({...base,office_escort_seen:true}),{...base,office_escort_seen:true},'a witnessed beat survives a save reload');
world.dispose();
console.log('check-office-escort: exact pairwise closest distances (m)',minima);
console.log('check-office-escort: exit-only trigger, clear corridor, continuous physical routes and save compatibility passed');
