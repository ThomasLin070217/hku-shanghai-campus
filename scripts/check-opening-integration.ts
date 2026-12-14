import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as T from 'three';
import {CampusGame} from '../src/exploration/game';
import {createOpeningWorld} from '../src/opening/world';
import {createNavigation} from '../src/exploration/navigation';
import {BUILDINGS,SITE} from '../src/model/campusParameters';
import {OPENING as O,atDinnerReturn,B6_HALL,B4_LIFT as L6} from '../src/opening/spatialLayout';
import {findPath} from '../src/exploration/pathfind';
import {EXPLORATION as C} from '../src/exploration/config';
import {buildSite} from '../src/model/buildSite';
import {PLANTING_BED} from '../src/model/groundLayout';
import {sceneRegistry} from '../src/scene/registry';
import {disposeAsset} from '../src/model/buildCampus';
// Both scenes are built before any navigation or game state exists.
// `createNavigation` and `new CampusGame` perturb module state, which made
// `openingRevision` come out different on every run of this gate (Task E review
// §5.7: four runs at one commit gave four values, none of them the committed
// one). Building first makes the hash reproducible, so the evidence file only
// changes when the scene actually does.
const baseline=buildSite(),opening=buildSite(undefined,undefined,true);
const baseIndex=sceneRegistry(baseline.root),index=sceneRegistry(opening.root);
const results:object[]=[];
{
 const trim=index.entities.filter(e=>e.name==='B4_dropped_ceiling_perimeter');
 assert.equal(trim.length,4);
 assert.ok(trim.every(e=>e.bounds.min[0]>=O.b4.x0&&e.bounds.max[0]<=O.b4.x1),'ceiling trim escaped into the street');
 assert.equal(index.get('B04-P-0f5ffdf8b9a4')?.center[0],O.b4.x0+.15);
 const leaves=['north','south'].map(dir=>opening.root.getObjectByName('B4_lift_door_'+dir));
 assert.ok(leaves.every(o=>o?.parent&&typeof o.userData.closedZ==='number'),'compaction merged a sliding car door');
 assert.equal(index.entities.filter(e=>e.name==='B6_landing_shutter').length,4);
 const overlay=createOpeningWorld();
 try{
  overlay.root.updateMatrixWorld(true);
  const north=new T.Box3().setFromObject(overlay.root.getObjectByName('opening-b6-wall-north')!);
  assert.ok(Math.abs(north.max.z-B6_HALL.interior.z0)<.001&&Math.abs(north.min.y-O.b6.floor)<.001&&Math.abs(north.max.y-O.b6.floor-B6_HALL.interior.ceiling)<.001,
   'the lobby north wall must not become a floating slab through the lift');
  for(const id of ['CDS1_demo_dog','CDS1_demo_host']){
   const bounds=new T.Box3().setFromObject(overlay.root.getObjectByName(id)!);
   assert.ok(bounds.min.x>60&&bounds.min.z>6&&Math.abs(bounds.min.y-.08)<.002,'welcome pair must stand clear of the entrance');
  }
 }finally{overlay.dispose();}
 results.push({name:'CDS-1 ceiling and welcome pair, B6 north wall and sliding doors',passed:true});
}
const w=createNavigation(BUILDINGS,SITE,true),g=new CampusGame(w,BUILDINGS,SITE);
function route(name:string,start:readonly number[],points:readonly (readonly number[])[]){g.body.position.fromArray([...start]);g.body.velocity.set(0,0,0);g.paused=false;g.body.grounded=true;let total=0;
 for(const [x,z]of points){let count=0;while(Math.hypot(x-g.body.position.x,z-g.body.position.z)>.08&&count<14000){g.yaw=Math.atan2(-(x-g.body.position.x),-(z-g.body.position.z));g.human={forward:1,right:0,sprint:false};g.step(1/120);count++;}assert.ok(count<14000,`${name} blocked toward ${x},${z}, at ${g.body.position.toArray()}, contacts ${JSON.stringify(g.body.contacts)}`);total+=count;}
 results.push({name,seconds:total/120,end:g.body.position.toArray()});}
route('Bus inside to exit',O.spawn,[[O.bus.doorX,O.bus.z-O.bus.width/2-.35],[O.busExit[0],O.busExit[2]]]);
route('Building4 to Building5 then turn right',O.busExit,O.routeB5);
route('Building5 to the Building 6 lift',O.staff,O.routeB6);
const [pickupX,pickupZ]=O.routeB6.at(-1)!;
const pickup=[pickupX,O.b6.floor,pickupZ];
// The errand's ground leg ends at the lift the player turns left to, and the hall's own
// furniture is solid: the canteen tables, the counter and the lift shaft.
assert.ok(Math.hypot(pickupX-(L6.x1+.9),pickupZ-(L6.door.z0+L6.door.z1)/2)<1.6,
 `the B6 route must end at the lift doorway (${pickupX},${pickupZ})`);
for(const t of B6_HALL.tables)assert.ok(w.blocked(t.x,t.z,O.b6.floor+.003),`canteen table at ${t.x},${t.z} must be solid`);
const c=B6_HALL.counter;
assert.ok(w.blocked((c.x0+c.x1)/2,(c.z0+c.z1)/2,O.b6.floor+.003),'the canteen counter must be solid');
assert.ok(w.blocked((L6.x0+L6.x1)/2,L6.z1+ .06,O.b6.floor+.003),'the lift shaft wall must be solid');

assert.equal(atDinnerReturn({x:pickupX,y:L6.landing,z:pickupZ}),false,'5F lift does not trigger lockdown');
assert.equal(atDinnerReturn(g.body.position),false,'ground-floor lift does not trigger lockdown');
assert.equal(atDinnerReturn({x:O.returnPoint[0],y:L6.landing,z:O.returnPoint[2]}),false,'wrong floor does not trigger lockdown');
route('Building6 back to Building5',pickup,[...O.routeB6].reverse());
assert.ok(atDinnerReturn(g.body.position),'the return route reaches the dinner hall lockdown trigger');
// `routeErrand` is the same walk as `routeB6` (the MacBook errand lives in Building 6),
// so walking it again would re-prove the leg above. Point the minimap contract at it instead.
assert.equal(O.routeErrand,O.routeB6,'the errand marker route must be the B5 -> B6 walk');
route('Building5 to Building4 handoff',O.staff,O.routeB4);
// The AI navigation directive and the agent bridge use findPath over the same world.
// Every Chapter 1 leg a human can walk must also be plannable; lengths are logged so a
// regression shows up as a distance change, not only as ok flipping to false.
const pickupPoint:[number,number,number]=[pickup[0],O.b6.floor,pickup[2]];
const pathLegs:[string,[number,number,number],[number,number,number]][]=[
 ['spawn -> busExit',[...O.spawn] as [number,number,number],[...O.busExit] as [number,number,number]],
 ['busExit -> staff',[...O.busExit] as [number,number,number],[...O.staff] as [number,number,number]],
 ['staff -> B6 lift',[...O.staff] as [number,number,number],pickupPoint],
 ['B6 lift -> staff',pickupPoint,[...O.staff] as [number,number,number]],
 ['staff -> handoff',[...O.staff] as [number,number,number],[...O.handoff] as [number,number,number]],
 ['B5 door -> handoff',[O.b5.door,0,-53.8], [...O.handoff] as [number,number,number]],
 ['b5safe -> handoff',[...O.checkpoints.b5safe] as [number,number,number],[...O.handoff] as [number,number,number]],
];
for(const [name,from,to] of pathLegs){
 const r=findPath(w,from,to,{clearance:C.radius,maxStepHeight:C.maxStep,maxDrop:C.maxDrop});
 assert.ok(r.ok,`findPath ${name} must be ok: ${JSON.stringify({ok:r.ok,reason:r.reason,length:r.length,last:r.path.at(-1)})}`);
 console.log('PASS pathfind',name,r.length+'m');
 results.push({name:'findPath '+name,length:r.length,points:r.path.length,visited:r.visited,end:r.path.at(-1)});
}
// The planting bed used to seal the Building 5 door axis. Walking straight south
// must cross the strip and reach its far (Building 4) edge, not stop on it.
const bedEdge=PLANTING_BED.middleRow+PLANTING_BED.vergeDepth/2;
route('Building5 door through the planting-bed gap',O.checkpoints.b5safe,[[O.b5.door,bedEdge+1]]);
assert.ok(g.body.position.z>bedEdge,`the planting-bed gap must open the Building 5 door axis; stopped at z=${g.body.position.z}, far edge ${bedEdge}`);
let called=0;g.scenario={interact(){called++;g.openPanel('computer');return{ok:true,code:'test_modal',message:'Paused'};},computer(){called++;g.openPanel('computer');return{ok:true,code:'page_ready',message:'Paused'};},tick(){},snapshot(){return{};},spawn(){}};
g.panel=null;g.enableAI();g.acquireControl('opening-test');const epoch=g.epoch,before=g.body.position.toArray();g.act({commandId:'open-modal',controlEpoch:epoch,durationMs:100,interact:'opening-staff',move:{forward:1,right:0}},1000);g.step(1/120,1001);assert.equal(called,1);assert.deepEqual(g.body.position.toArray(),before);assert.equal(g.owner,null);assert.equal(g.paused,true);assert.equal(g.act({commandId:'old',controlEpoch:epoch,durationMs:100},1002).ok,false);results.push({name:'Shared RPC route, modal same-frame stop and epoch invalidation',passed:true});
const migrations=baseIndex.entities.filter(e=>!index.byId.has(e.id)).map(e=>({oldId:e.id,authorKey:e.authorKey,newId:e.buildingId==='B04'?'B04':e.buildingId==='B05'?'B05':e.buildingId==='B06'?'B06':null,reason:'Opening mode doorway/room cavity replaces this fully clipped source part. Survey mode retains the original.'}));
assert.ok(migrations.every(m=>m.newId),'Unexpected ID removal outside opening buildings');
for(const room of [O.b5,O.b6]){const origin=new T.Vector3(room.door,room.floor+1.3,room.z1+1.1),ray=new T.Raycaster(origin,new T.Vector3(0,0,-1),0,4);const building=opening.byId.get(room.id)!;building.updateWorldMatrix(true,true);const hits=ray.intersectObject(building,true);assert.equal(hits.length,0,`${room.id} door has hidden core/glass backing: ${hits[0]?.object.name}`);assert.equal(w.blocked(room.door,room.z1-.5,room.floor),false);}
results.push({name:'Visual doorway rays match collision openings',passed:true});
fs.mkdirSync('evidence/opening-implementation',{recursive:true});fs.writeFileSync('evidence/opening-implementation/routes.json',JSON.stringify(results,null,2));fs.writeFileSync('evidence/opening-implementation/scene-id-migration.json',JSON.stringify({scope:'opening asset mode only',baselineRevision:baseIndex.revision,openingRevision:index.revision,migrations},null,2));
disposeAsset(baseline.root);disposeAsset(opening.root);w.dispose();console.log('PASS',results.length,'opening integration checks; explicit removed-part migrations:',migrations.length);
// A fresh game stands beside the gathering, not eighty metres from it: the crowd-stage
// objective text says "join the crowd", so its marker has to be where the students are.
{
 const d=Math.hypot(O.crowdStart[0]-O.handoff[0],O.crowdStart[2]-O.handoff[2]);
 assert.ok(d<15,`the crowd gathering is ${d.toFixed(1)} m from the fresh spawn; the objective says "join the crowd"`);
 const map=fs.readFileSync('src/opening/map.ts','utf8');
 assert.match(map,/story\.stage==='crowd'\?O\.crowdStart/, 'the crowd-stage objective marker must target the gathering');
 // The minimap and the HUD read different files, and fixing only one is exactly the defect
 // the playtest found: a correct minimap beside an 86 m "m to objective" readout.
 const hud=fs.readFileSync('src/opening/experience.ts','utf8');
 assert.match(hud,/story\.stage==='crowd'\?O\.crowdStart/, 'the HUD objective distance must target the gathering too');
 console.log(`PASS crowd-stage objective marker sits ${d.toFixed(1)} m from the fresh spawn`);
}
