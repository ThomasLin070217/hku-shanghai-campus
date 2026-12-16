import assert from 'node:assert/strict';
import {CharacterPhysics} from '../src/exploration/physics';
import {createActorBodies,guestCanStep,STUDENT_BODY,ROBOT_BODY} from '../src/exploration/actorBodies';
import {EXPLORATION as C} from '../src/exploration/config';
import type {Navigation} from '../src/exploration/navigation';
import {createCrowdDirector} from '../src/opening/crowdDirector';

const actorBodies=createActorBodies();
const world={actorBodies,obstacles:[],support:()=>0,contacts:()=>[],blocked:()=>false} as unknown as Navigation;
const dt=1/120,forward={forward:1,right:0,sprint:true};
const body=new CharacterPhysics(world,true);
const pair=actorBodies.add(2,i=>['graduate','guard'][i]);
const [student,robot]=pair.bodies;
Object.assign(student,{x:0,y:0,z:0,...STUDENT_BODY,visible:true});
Object.assign(robot,{x:2,y:0,z:0,...ROBOT_BODY,visible:true});
function cross(x:number){
 body.position.set(x,0,1.8);body.velocity.set(0,0,0);body.grounded=true;
 for(let i=0;i<100;i++)body.step(dt,forward,0,false);
 return body.position.z;
}
for(const actor of pair.bodies){
 const z=cross(actor.x);
 assert.ok(z>=C.radius+actor.radius-1e-8&&z<C.radius+actor.radius+.05,actor.id+': sprint cannot tunnel');
 assert.equal(body.contacts[0]?.id,actor.id,'stable contact ID');
 // Sidestep tangentially and then pass alongside rather than sticking to a cylinder.
 for(let i=0;i<30;i++)body.step(dt,{forward:0,right:1,sprint:true},0,false);
 for(let i=0;i<100;i++)body.step(dt,forward,0,false);
 assert.ok(body.position.z<-.8,'can move around the body');
}
student.visible=false;
assert.ok(cross(0)<0,'hidden students never block');
student.visible=true;student.y=4;
assert.ok(cross(0)<0,'a student on another floor does not block');
student.y=0;
body.position.set(0,0,0);
body.step(dt,forward,0,false);
assert.ok(body.position.z<0,'can escape a scripted overlap');
assert.equal(world.blocked(0,0,0),false,'static pathfinding and wall sight tests ignore actors');
assert.equal(guestCanStep({x:0,y:0,z:.59},0,0,.55,1,{x:0,y:0,z:0}),false,'moving student yields to the player');

const director=createCrowdDirector({seats:[{x:0,z:0,yaw:0,scale:1}],routes:[[{x:0,z:4}]],startTarget:()=>0,floorAt:()=>0});
for(let i=0;i<360;i++){
 director.frame('to_b5',dt,{x:0,y:0,z:1});
 const s=director.students[0];
 assert.ok(Math.hypot(s.x,s.z-1)>=C.radius+STUDENT_BODY.radius-1e-6,'a walking student may detour, never cross the player cylinder');
}
for(let i=0;i<600;i++)director.frame('to_b5',dt,{x:3,y:0,z:1});
assert.equal(director.students[0].done,true,'the student resumes the authored route once clear');

// A patrol body ignores itself, but not students or other guards registered in the same world.
const guard=new CharacterPhysics(world,true,'guard',ROBOT_BODY.radius,ROBOT_BODY.height);
guard.position.set(0,0,2);
for(let i=0;i<120;i++)guard.step(dt,forward,0,false);
assert.ok(guard.position.z>=STUDENT_BODY.radius+ROBOT_BODY.radius-1e-6&&guard.position.z<=.63);
assert.equal(guard.contacts[0]?.id,'graduate','robot yields to non-player student');
guard.position.set(2,0,2);
for(let i=0;i<120;i++)guard.step(dt,forward,0,false);
assert.ok(guard.position.z<-.5,'own registry entry is ignored');
const otherGuard=new CharacterPhysics(world,true,'other-guard',ROBOT_BODY.radius,ROBOT_BODY.height);
otherGuard.position.set(2,0,2);
for(let i=0;i<120;i++)otherGuard.step(dt,forward,0,false);
assert.ok(otherGuard.position.z>=2*ROBOT_BODY.radius-1e-6&&otherGuard.position.z<=.61);
assert.equal(otherGuard.contacts[0]?.id,'guard','robot yields to another robot');
student.visible=false;
const player={id:'player',visible:true,x:0,y:0,z:0,radius:C.radius,height:C.height};
guard.position.set(0,0,2);
for(let i=0;i<120;i++)guard.step(dt,forward,0,false,player);
assert.ok(guard.position.z>=C.radius+ROBOT_BODY.radius&&guard.position.z<=.65,'robot stops at the shell without invalidating its capture radius');
assert.equal(guard.contacts[0]?.id,'player');
pair.remove();
assert.deepEqual(actorBodies.snapshot(),[],'removing a scene removes all its colliders');
console.log('check-actor-bodies: student and robot sprint contacts, sidestep, height/visibility, crowd yielding and cleanup passed');
