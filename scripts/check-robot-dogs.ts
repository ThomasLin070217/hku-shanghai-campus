import assert from 'node:assert/strict';
import * as T from 'three';
import {createNavigation} from '../src/exploration/navigation';
import {createActorBodies} from '../src/exploration/actorBodies';
import {EXPLORATION} from '../src/exploration/config';
import {BUILDINGS,SITE} from '../src/model/campusParameters';
import {ROBOT} from '../src/opening/robot';
import {DOG,createOpeningRobotDogs} from '../src/opening/robotDogs';

const nav=createNavigation(BUILDINGS,SITE,true);
const dogs=createOpeningRobotDogs(nav);
const realBodies=nav.actorBodies.add(dogs.count,i=>'opening-robot-dog-'+i);
const start=dogs.position.clone(), spectator=new T.Vector3(start.x,start.y,start.z+30);
let patrolTravel=0;
for(let i=0;i<400;i++){
 const before=dogs.position.clone(),r=dogs.update(1/60,spectator,true,false);
 assert.equal(r.bit,false);
 dogs.syncBodies(realBodies.bodies,true);
 assert.equal(nav.blocked(dogs.position.x,dogs.position.z,dogs.position.y,DOG.radius),false);
 patrolTravel+=dogs.position.distanceTo(before);
}
assert.ok(patrolTravel>3);
assert.equal(realBodies.bodies[0].visible,true);
assert.equal(realBodies.bodies[0].radius,DOG.radius);
dogs.update(1/60,spectator,false,false);
dogs.syncBodies(realBodies.bodies,false);
assert.equal(realBodies.bodies[0].visible,false);
dogs.dispose();nav.dispose();

const wall=new T.Mesh(new T.BoxGeometry(.4,3,9));wall.position.set(-1.6,1.5,0);wall.updateMatrixWorld(true);
const world={floorAt:()=>0,blocked:()=>false,meshes:[] as T.Mesh[],actorBodies:createActorBodies()} as unknown as ReturnType<typeof createNavigation>;
const dog=createOpeningRobotDogs(world);
const dt=1/120;
function startAtOrigin(){
 dog.reset();dog.position.set(0,0,0);
}
startAtOrigin();
const player=new T.Vector3(-3,0,0);
assert.ok(DOG.chaseSpeed>ROBOT.chaseSpeed&&DOG.chaseSpeed<EXPLORATION.speed);
let d=dog.position.distanceTo(player);
for(let i=0;i<60;i++)dog.update(dt,player,true,true);
assert.ok(d-dog.position.distanceTo(player)>.8,'chases quickly without teleporting');
let frame=0;
while(dog.state()!=='windup'&&frame++<240)dog.update(dt,player,true,true);
assert.ok(frame<240,'a nearby player sees a bite windup');
for(let i=0;i<Math.floor(.29/dt);i++)assert.equal(dog.update(dt,player,true,true).bit,false);
let bit=false;
for(let i=0;i<40;i++)bit=dog.update(dt,player,true,true).bit||bit;
assert.ok(bit,'a player who stays in front can be bitten');
const bodyGap=dog.position.distanceTo(player);
assert.ok(bodyGap>=DOG.radius+EXPLORATION.radius,'dog does not walk into the player');
for(let i=0;i<120;i++)assert.equal(dog.update(dt,player,true,true).bit,false,'cooldown prevents repeated damage');

// A wall cancels a pending bite and a dodge can leave the reach before contact.
startAtOrigin();player.set(-.95,0,0);
assert.ok(dog.update(dt,player,true,true).warning);
player.set(-5,0,0);
for(let i=0;i<60;i++)assert.equal(dog.update(dt,player,true,true).bit,false);
startAtOrigin();player.set(-2.5,0,0);(world.meshes as T.Mesh[]).push(wall);
for(let i=0;i<240;i++){
 const r=dog.update(dt,player,true,true);
 assert.equal(r.bit,false);assert.equal(r.warning,false);
}
wall.geometry.dispose();(wall.material as T.Material).dispose();dog.dispose();
console.log('PASS robot dog: clear CDS-1 patrol, radius, chase speed, bite warning/hit/dodge, cooldown, cover, and hidden colliders');
