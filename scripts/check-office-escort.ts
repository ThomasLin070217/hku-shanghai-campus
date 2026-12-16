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
for(const [index,track] of [...ESCORT_TRACKS.students,...ESCORT_TRACKS.guards].entries()){
 const body=index<2?STUDENT_BODY:ROBOT_BODY;
 const pose={x:0,z:0,yaw:0};let previous=undefined;
 for(let i=0;i<=Math.ceil(ESCORT_END*60);i++){
  const t=i/60;escortPose(track,t,pose);
  if(previous)assert.ok(Math.hypot(pose.x-previous.x,pose.z-previous.z)<.05,'the escort cannot teleport any actor');
  // Include both collision radii, not just the actor centre.
  assert.ok(pose.z>d.centre+EXPLORATION.radius+body.radius+.025&&pose.z<E.z1,'the escort leaves the elevator path clear even while moving');
  if(previous&&(previous.z<E.z0)!==(pose.z<E.z0)){
   assert.ok(Math.abs(pose.x-E.doorX)<E.width/2-.24,'every crossing uses the doorway');
   assert.ok(bayDoorProgress(t)>.92,'nobody crosses the closed shutter');
  }
  previous={...pose};
 }
 assert.ok(pose.z>E.z0+.65,'dismiss characters only once behind the closed security door');
}
const base=createOpeningRuntime();
assert.deepEqual(validOpeningRuntime(base),base);
assert.deepEqual(validOpeningRuntime({...base,office_escort_seen:true}),{...base,office_escort_seen:true},'a witnessed beat survives a save reload');
world.dispose();
console.log('check-office-escort: exit-only trigger, clear corridor, continuous physical routes and save compatibility passed');
