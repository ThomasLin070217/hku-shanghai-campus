/** Validate the exterior edit on the same clock as the camera and actor. */
import assert from 'node:assert/strict';
import * as T from 'three';
import {BUILDINGS,SITE} from '../src/model/campusParameters';
import {createNavigation} from '../src/exploration/navigation';
import {prologuePath,exteriorPose,hostPose} from '../src/opening/prologueTimeline';
import {PROLOGUE_LINES as lines,PROLOGUE_TOTAL} from '../src/opening/prologueVoice';
const shots=prologuePath(lines),world=createNavigation(BUILDINGS,SITE,true);
assert.deepEqual(shots.map(s=>s.name),['aerial','lion','hall','crest','steps','greeting','host']);
assert.equal(shots[0].start,0);
assert.equal(shots.at(-1)!.end,PROLOGUE_TOTAL);
for(const [i,s] of shots.entries()){
 assert.ok(s.end>s.start);
 if(i)assert.equal(shots[i-1].end,s.start,'shot windows must abut');
}
for(const reduced of [false,true]){
 let last:T.Vector3|undefined,previous='',lastYaw:T.Vector3|undefined;
 for(let j=0;j<=1800;j++){
  const t=j*PROLOGUE_TOTAL/1800;
  const pose=exteriorPose(shots,t,reduced);
  const eye=new T.Vector3(...pose.position),target=new T.Vector3(...pose.look);
  assert.ok(eye.distanceTo(target)>1);
  const view=target.sub(eye).normalize();
  for(const b of BUILDINGS)assert.ok(eye.y>b.height+1||Math.abs(eye.x-b.x)>b.width/2+.6||Math.abs(eye.z-b.z)>b.depth/2+.6,'camera entered '+b.id);
  if(last&&lastYaw&&previous===pose.name){
   assert.ok(last.distanceTo(eye)<.4,'camera jump in '+pose.name);
   assert.ok(lastYaw.angleTo(view)<.035,'whip pan in '+pose.name);
   if(reduced)assert.ok(last.distanceTo(eye)===0);
  }
  const host=hostPose(t,lines[2].start);
  if(host.visible){
   const floor=world.support(host.x,host.z,host.y+.1);
   assert.ok(floor!==null&&Math.abs(floor-host.y)<.02,'host off the stair at '+host.z);
   assert.ok(!world.blocked(host.x,host.z,host.y),'host blocked at '+host.z);
   if(t>=lines[2].start){
    const face=new T.Vector3(host.x,host.y+1.49,host.z).sub(eye);
    assert.ok(face.length()>2&&face.length()<3);
    assert.ok(view.angleTo(face)<.18);
   }
  }
  previous=pose.name;last=eye;lastYaw=view;
 }
}
world.dispose();
console.log('PASS seven outside shots, 3,602 samples: camera clearance, reduced motion, host supports and framing');
