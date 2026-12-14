import assert from 'node:assert/strict';
import * as T from 'three';
import {createOpeningNPCs,OPENING_CAST} from '../src/opening/npcs';
import {createNavigation} from '../src/exploration/navigation';
import {BUILDINGS,SITE} from '../src/model/campusParameters';
import {DINNER_LAYOUT,OPENING,dinnerChairPlaces,dinnerHallPoint} from '../src/opening/spatialLayout';
const npcs=createOpeningNPCs(),world=createNavigation(BUILDINGS,SITE,true);
assert.equal(npcs.root.children.length,12);assert.equal(new Set(OPENING_CAST.map(a=>a.appearance.id)).size,12);
for(const spec of OPENING_CAST){
 const [x,y,z]=spec.position;assert.ok(!world.blocked(x,z,y),`${spec.appearance.id} is inside collision`);
 const actor=npcs.root.getObjectByName(spec.appearance.id)!;
 const head=actor.getObjectByName('head') as T.Mesh;
 const texture=(head.material as T.MeshStandardMaterial).map! as T.DataTexture;
 const data=texture.image.data as Uint8Array;
 const pixel=(f:number,px:number,py:number)=>{const o=((15-py)*96+f*16+px)*4;return Array.from(data.slice(o,o+3));};
 assert.deepEqual(pixel(4,4,9),[32,42,48],'front eye pupils must exist');
 assert.notDeepEqual(pixel(4,3,9),pixel(5,3,9),'face eye white must differ from rear hair');
 assert.ok(head.geometry,'reuse the shared character rig');
}
const coordinator=npcs.root.getObjectByName('opening-staff')!;
{
 const guest=new T.Vector3(58,.02,-60);
 npcs.startStaffTalk(guest);
 for(let i=0;i<240;i++){
  npcs.update(1/60,false,false,guest);
  const {x,y,z}=coordinator.position;
  assert.ok(!world.blocked(x,z,y),'staff approach must use the open aisle');
 }
 const distance=guest.distanceTo(coordinator.position);
 assert.ok(distance>2&&distance<3,'coordinator stops within speaking distance');
 const facing=new T.Vector3(0,0,-1).applyAxisAngle(new T.Vector3(0,1,0),coordinator.rotation.y);
 assert.ok(facing.dot(guest.clone().sub(coordinator.position).normalize())>.999,'coordinator faces the new arrival');
 npcs.reset();
}
// The High Table Dinner is seated (2026-11-26). Every seated guest has both legs
// swung forward and the body lowered onto a chair from the same list the scenery
// draws; the forecourt pair has no chair nearby and stays standing.
const chairs=dinnerChairPlaces();
let seated=0;
for(const actor of npcs.root.children){
 const visual=actor.children[0]!,leg=actor.getObjectByName('leg-left')!,right=actor.getObjectByName('leg-right')!;
 if(visual.position.y>=-.001)continue;
 seated++;
 assert.ok(Math.abs(leg.rotation.x+Math.PI/2)<1e-6&&Math.abs(right.rotation.x+Math.PI/2)<1e-6,`${actor.name} sits with a leg not forward`);
 assert.ok(chairs.some(c=>Math.hypot(c.x-actor.position.x,c.z-actor.position.z)<.01),`${actor.name} sits off a chair`);
}
assert.ok(seated>=6,`only ${seated} guests are seated at the dinner`);
const player=new T.Vector3(OPENING.staff[0],OPENING.staff[1],OPENING.staff[2]+2);
for(let i=0;i<180;i++)npcs.update(1/60,false,false,player);
const forward=new T.Vector3(0,0,-1).applyAxisAngle(new T.Vector3(0,1,0),coordinator.rotation.y);
assert.ok(forward.dot(player.clone().sub(coordinator.position).normalize())>.999,'textured face must point toward player, not away');
// Incident. This used to assert that the cast vanished on the alert frame. The owner reported
// that as a defect (2026-11-24: 「那个任务做完，学生就会突然消失」), so the requirement is now the
// opposite: nobody disappears where they stand. The cast keeps rendering while the alert flips,
// walks out through the B5 door, and only then is each actor hidden.
const yaw=coordinator.rotation.y;
const startZ=coordinator.position.z;
npcs.update(1,true,true,new T.Vector3(0,0,0));
assert.equal(npcs.root.visible,true,'incident must not hide the cast on the alert frame');
assert.equal(coordinator.rotation.y,yaw,'a paused incident must not turn anyone');
// Nobody may walk through a dinner table on the way out. The first version of this walk-out
// sent every guest in a straight line to the door. `DINNER_LAYOUT.tables` are authored hall
// coordinates, so they have to be rotated into the world first — and the 1.2 x 5.4 footprint
// swaps axes in the rotation, exactly as the collision boxes in `navigation.ts` assume.
const tables=DINNER_LAYOUT.tables.map(([a,b])=>{
 const [x,z]=dinnerHallPoint(a,b);
 return{x0:x-DINNER_LAYOUT.tableLength/2-.25,x1:x+DINNER_LAYOUT.tableLength/2+.25,
  z0:z-DINNER_LAYOUT.tableWidth/2-.25,z1:z+DINNER_LAYOUT.tableWidth/2+.25};
});
const timeline:string[]=[];
const opacityOf=(actor:T.Object3D)=>{let max=0;actor.traverse(o=>{const mesh=o as T.Mesh;if(!mesh.isMesh)return;for(const m of Array.isArray(mesh.material)?mesh.material:[mesh.material])max=Math.max(max,m.opacity);});return max;};
// The owner read the old hide as people evaporating in the open (2026-11-27). Record where
// each actor disappears and how visible it still was on that frame.
const hiddenAt=new Map<string,{x:number,z:number,opacity:number}>();
const wasVisible=new Map<string,boolean>(npcs.root.children.map(c=>[c.name,c.visible]));
let previousCount=npcs.root.children.filter(c=>c.visible).length;
for(let i=0;i<60*40;i++){
 npcs.update(1/60,true,false,new T.Vector3(0,0,0));
 for(const actor of npcs.root.children){
  if(wasVisible.get(actor.name)&&!actor.visible)hiddenAt.set(actor.name,{x:actor.position.x,z:actor.position.z,opacity:opacityOf(actor)});
  wasVisible.set(actor.name,actor.visible);
 }
 const count=npcs.root.children.filter(c=>c.visible).length;
 assert.ok(previousCount-count<=1,`${previousCount-count} actors vanished in one frame at ${(i/60).toFixed(2)} s`);
 previousCount=count;
 if(i%120===0)timeline.push(`${count}@${Math.round(i/60)}s`);
 if(npcs.root.visible)for(const actor of npcs.root.children){
  if(!actor.visible)continue;
  const {x,z}=actor.position;
  for(const t of tables)assert.ok(!(x>t.x0&&x<t.x1&&z>t.z0&&z<t.z1),
   `${actor.name} walked through a dinner table at ${x.toFixed(2)},${z.toFixed(2)}`);
 }
}
assert.equal(hiddenAt.size,OPENING_CAST.length,'every actor hides exactly once');
for(const [index,spec] of OPENING_CAST.entries()){
 const actor=npcs.root.children[index],hide=hiddenAt.get(actor.name)!;
 assert.ok(hide.opacity<=.001,`${actor.name} was hidden before its fade finished (opacity ${hide.opacity.toFixed(2)})`);
 if(spec.position[2]<OPENING.b5.z1){
  // Hall guests must dissolve in the doorway, never in the forecourt.
  assert.ok(Math.abs(hide.x-OPENING.b5.door)<=OPENING.b5.doorWidth/2+.15,
   `${actor.name} vanished ${Math.abs(hide.x-OPENING.b5.door).toFixed(2)} m from the door centre`);
  assert.ok(hide.z<=OPENING.b5.z1+.95,
   `${actor.name} vanished ${(hide.z-OPENING.b5.z1).toFixed(2)} m outside the door plane (the void pop)`);
 }else{
  assert.ok(hide.z>=OPENING.b5.z1+6,`forecourt guest ${actor.name} must walk clear before fading (z ${hide.z.toFixed(2)})`);
 }
}
assert.equal(npcs.root.visible,false,'everyone must have left the hall within 40 s');
assert.ok(Math.abs(coordinator.position.z-startZ)>1,'the coordinator must walk toward the door, not stand still');
for(const [index,actor] of [...npcs.root.children].entries()){
 assert.ok(Math.abs(actor.position.z-OPENING_CAST[index].position[2])>1||Math.abs(actor.position.x-OPENING_CAST[index].position[0])>1,
  `${actor.name} stood still instead of leaving`);
}
npcs.reset();
assert.equal(npcs.root.visible,true,'reset must bring the cast back');
assert.equal(coordinator.visible,true,'reset must restore every actor, not only the group');
npcs.update(1,false,true,player);assert.equal(npcs.root.visible,true);assert.equal(coordinator.rotation.y,OPENING_CAST[0].yaw);
npcs.dispose();world.dispose();console.log('PASS 12 opening NPCs: unique IDs, clear placements, existing eye pixels, face-toward-player, pause freeze, and an incident that walks the cast out instead of deleting it');
console.log('walk-out: '+timeline.join(' '));
