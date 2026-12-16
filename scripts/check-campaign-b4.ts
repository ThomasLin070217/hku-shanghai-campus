import {borrowStool} from '../src/campaign/keyboardSeat';
import assert from 'node:assert/strict';
import * as T from 'three';
import {CampusGame} from '../src/exploration/game';
import {createNavigation} from '../src/exploration/navigation';
import {BUILDINGS,SITE} from '../src/model/campusParameters';
import {OPENING as O} from '../src/opening/spatialLayout';
import {B4_PHRASE,createKeyboardState,pressKeyboard,createFlipState,flipTiles,flipSolved,pullBreaker,connectMacBook,b4StepOf,sweepTiles,autoFinishTiles} from '../src/campaign/b4Puzzle';
import {B4_LAYOUT,B4_LOUNGE,B4_OBSTACLES,B4_STATIONS,B4_DOOR_OBSTACLE,B4_FOCUS_FRAME,setB4FlipPanel,partBounds} from '../src/opening/b4Layout';
import {buildB4Shell,B4_RACK_LED} from '../src/opening/b4Shell';
import {keyboardKeycaps,buildObservedFeatureRoom,flipWallTiles} from '../src/model/observedFeatureRooms';
import {B6_FLIP_COOLDOWN,B6_FLIP_MOUNT_NAME,B6_FLIP_PLAQUE_LINE_NAME,B6_FLIP_PLAQUE_NAME,B6_FLIP_TILES_DARK_NAME,B6_FLIP_TILES_LIGHT_NAME,B6_FLIP_TRIGGER,B6_FLIP_WALL_ORIGIN,createB6FlipWall} from '../src/opening/b6FlipWall';
import {createCampaignState,reduceCampaign,type CampaignState} from '../src/campaign/state';
import type {ChapterContext,Explorer} from '../src/campaign/types';
import {createB4Chapter} from '../src/campaign/b4Chapter';
import {buildSite} from '../src/model/buildSite';
import {disposeAsset} from '../src/model/buildCampus';
import {firstPersonVisible} from '../src/exploration/viewmodel';
import {CAMPUS_SUN_POSITION} from '../src/viewer/siteViewer';
import {seatKeycap} from '../src/opening/keycapMotion';
import {keyboardRecovery} from '../src/campaign/keyboardRecovery';

// (a) Pure puzzle rules.
{
 let s=createKeyboardState();
 for(const key of 'V VOCX')s=pressKeyboard(s,key).state;
 assert.equal(s.typed,'OVC','only unique gold keys return, in socket order');
 assert.equal(pressKeyboard(s,'Enter').result,'missing');
 assert.equal(pressKeyboard(s,'Enter').state,s,'early Enter keeps seated caps');
 assert.equal(pressKeyboard(s,'Backspace').state,s,'a seated cap stays in its socket');
 s=createKeyboardState(['C','X','V','O','O']);
 assert.equal(s.typed,'OVC','partial restore filters invalid and duplicated caps');
 for(const key of 'elid')s=pressKeyboard(s,key).state;
 const ready=pressKeyboard(s,'s');assert.equal(ready.result,'ready');
 assert.equal(ready.state.typed,B4_PHRASE);
 assert.equal(ready.state.solved,false,'Enter is required');
 const done=pressKeyboard(ready.state,'Enter');assert.equal(done.result,'solved');
 assert.equal(pressKeyboard(done.state,'Enter').result,'ignored','CPU boots only once');
 // Other words never solve it.
 let other=createKeyboardState();for(const ch of 'ILOVEHKU')other=pressKeyboard(other,ch).state;assert.equal(pressKeyboard(other,'Enter').state.solved,false);
 // Lower case is the same cap.
 let lower=createKeyboardState();for(const ch of 'ilovecds')lower=pressKeyboard(lower,ch).state;assert.equal(pressKeyboard(lower,'Enter').state.solved,true);
}
{
 let f=createFlipState(561);
 f=flipTiles(f,Array.from({length:560},(_,i)=>i),true);assert.equal(flipSolved(f),false,'560 of 561 is not enough');
 f=flipTiles(f,[560],true);assert.equal(flipSolved(f),true);
 f=flipTiles(f,[3]);assert.equal(flipSolved(f),false,'a toggle turns a tile back');
 const near95=flipTiles(createFlipState(561),Array.from({length:533},(_,i)=>i),true);assert.deepEqual(autoFinishTiles(near95),Array.from({length:28},(_,i)=>533+i),'at 95% the last tiles turn over by themselves');
 assert.deepEqual(autoFinishTiles(flipTiles(createFlipState(561),Array.from({length:532},(_,i)=>i),true)),[],'below 95% nothing turns by itself');
}
{
 assert.equal(b4StepOf('b4_keyboard'),'keyboard');assert.equal(b4StepOf('b4_flip'),'flip');assert.equal(b4StepOf('b4_breaker'),'breaker');assert.equal(b4StepOf('b4_connect'),'connect');
 assert.equal(pullBreaker('flip').ok,false,'the breaker is behind the closed service wall');assert.equal(pullBreaker('breaker').event,'breaker_pulled');
 const written:string[]=[];const write=(id:string)=>{written.push(id);};
 assert.equal(connectMacBook('breaker','mac-1',write).ok,false,'breaker before connect');assert.deepEqual(written,[]);
 assert.equal(connectMacBook('connect','',write).ok,false,'no MacBook, no pairing');assert.deepEqual(written,[]);
 const c=connectMacBook('connect','mac-1',write);assert.equal(c.event,'macbook_connected');assert.deepEqual(written,['mac-1'],'the relay writer gets the device id');
}
// The socket's USB connector is only ~1 mm behind the cap face. Seating must not sink the
// cap behind it, or the connector covers the letter for the whole 450 ms beat.
{
 const cap=new T.Group(),rest=new T.Vector3(1,2,.073);
 for(const elapsed of [0,225,450]){seatKeycap(cap,rest,elapsed);assert.ok(Math.abs(cap.position.z-rest.z)<1e-9,`seat t=${elapsed}: cap z ${cap.position.z} vs rest ${rest.z}`);}
}
// A returned stool stands on its foot again, including with reduced motion.
for(const instant of [true,false]){
 const row=new T.Group();
 const caps=[...B4_PHRASE].map((label,i)=>{
  const cap=new T.Group();cap.userData.label=label;cap.position.x=i;row.add(cap);return cap;
 });
 const recovery=keyboardRecovery(caps,''),cap=caps[0];
 const floor=cap.position.clone(),upright=cap.quaternion.clone();
 assert.ok(recovery.pick('I')&&recovery.insertWrong('I',1,instant));
 recovery.update(1.2);
 assert.ok(recovery.remove('I',instant));
 recovery.update(1.2);
 assert.ok(!recovery.flying&&recovery.loose('I'));
 assert.ok(cap.position.distanceTo(floor)<1e-6&&cap.quaternion.angleTo(upright)<1e-6,
  'returning a wrong letter must restore its original upright pose');
}
console.log('PASS b4 puzzle rules');

// (d) Nav boxes come from b4Layout.
const w=createNavigation(BUILDINGS,SITE,true);
assert.ok(O.b4,'OPENING.b4 room parameters exist');
for(const r of B4_OBSTACLES){
 const o=w.obstacles.find(o=>o.name===r.name);assert.ok(o,`nav has ${r.name}`);
 assert.deepEqual([o.x-o.w/2,o.x+o.w/2,o.z-o.d/2,o.z+o.d/2,o.bottom,o.top].map(v=>+v.toFixed(4)),[r.x0,r.x1,r.z0,r.z1,r.bottom,r.top].map(v=>+v.toFixed(4)),`${r.name} nav box equals the layout rect`);
}
assert.equal(w.obstacles.filter(o=>o.name.startsWith('opening-b4-')).length,B4_OBSTACLES.length,'every opening-b4 nav box is a layout rect');
assert.ok(!w.obstacles.some(o=>o.name==='B04/wing'&&o.z-o.d/2<O.b4.z1&&o.z+o.d/2>O.b4.z0),'the B04 wing over the rooms is split open');
assert.ok(w.obstacles.some(o=>o.name===B4_DOOR_OBSTACLE),'the entrance doors stay a real obstacle until the chapter opens them');
console.log('PASS b4 nav = layout',B4_OBSTACLES.length,'boxes');

// (b) Walk from the Chapter 1 handoff through the B04 door to every station.
const g=new CampusGame(w,BUILDINGS,SITE);
w.setDoorOpen(B4_DOOR_OBSTACLE,true);
setB4FlipPanel(w,true);
function route(name:string,points:readonly (readonly number[])[]){g.paused=false;g.body.grounded=true;let total=0;
 for(const [x,z]of points){let count=0;while(Math.hypot(x-g.body.position.x,z-g.body.position.z)>.08&&count<14000){g.yaw=Math.atan2(-(x-g.body.position.x),-(z-g.body.position.z));g.human={forward:1,right:0,sprint:false};g.step(1/120);count++;}assert.ok(count<14000,`${name} blocked toward ${x},${z}, at ${g.body.position.toArray()}, contacts ${JSON.stringify(g.body.contacts)}`);total+=count;}
 g.human={forward:0,right:0,sprint:false};console.log('PASS walk',name,(total/120).toFixed(1)+'s',g.body.position.toArray().map(v=>+v.toFixed(2)).join(','));}
g.body.position.fromArray([...O.handoff]);g.body.velocity.set(0,0,0);
const chapter=createB4Chapter();
route('handoff -> B04 entry',[[O.handoff[0],O.handoff[2]],[chapter.entry.point[0],chapter.entry.point[2]]]);
assert.ok(Math.abs(g.body.position.y-O.b4.floor)<.05,`entry stands on the B04 floor, y=${g.body.position.y}`);
const order=['keyboard','breaker','port'] as const;
// The observed lounge fills the room, so the player walks *around* it: in past the door, west
// along the 0.9 m strip in front of the furniture, north up the 1.7 m aisle between the room's
// west wall and its plinth, then east in front of the Keyboard Wall. From the wall the service
// aisle behind it is reached through the same west aisle, not through the wall.
// The keyboard stand is on the floor in front of the plinth. Assert it right after the
// entry→keyboard leg: at the end of the full loop the body stands at the port, so the old
// placement silently tested the port stand instead.
{
 const s=B4_STATIONS.keyboard;route('entry -> keyboard',[[58,O.b4.z1-2.79],[s.stand[0],s.stand[2]]]);
 assert.ok(Math.abs(g.body.position.y-O.b4.floor)<.05,`the keyboard stand is on the B04 floor, y=${g.body.position.y}`);
}
let from='keyboard';
for(const id of ['breaker','port'] as const){
 const s=B4_STATIONS[id];
 const legs=id==='breaker'?[[53.6,O.b4.z1-8.3],[53.6,O.b4.z1-11.5]]:[[59.2,O.b4.z1-11.5]];
 route(from+' -> '+id,[...legs,[s.stand[0],s.stand[2]]]);from=id;
}
// The closed service shutter is solid; with it gone the closet mouth is open. Sample 0.10 m off
// the shutter's room-side face at x 60: within the 0.28 m body radius of the shutter, but well
// outside the radius of the closet rect (its mouth ends at z 7.93). The old samples at z 8.09/
// 8.19 sat inside that radius and passed even with no shutter at all.
const SH=B4_LAYOUT.shutter,probeZ=SH.z1+.10,probeY=O.b4.floor+.003;
assert.ok(w.obstacles.some(o=>o.name===SH.name),'the closed service shutter exists as a collision obstacle');
assert.ok(w.blocked(60,probeZ,probeY),'the closed service shutter blocks a body 0.10 m off its room-side face');
setB4FlipPanel(w,false);assert.ok(!w.obstacles.some(o=>o.name===SH.name),'the lifted service shutter leaves no obstacle');
assert.equal(w.blocked(60,probeZ,probeY),false,'with the shutter lifted the closet mouth is open');

// (c) Each stand point is within reach and has a clear sightline at eye height.
for(const id of order){const s=B4_STATIONS[id];const eye=new T.Vector3(s.stand[0],O.b4.floor+1.6,s.stand[2]),to=new T.Vector3(...s.point).sub(eye);
 assert.ok(to.length()<=2.2,`${id} stand is ${to.length().toFixed(2)} m from its interactable`);
 const hits=new T.Raycaster(eye,to.clone().normalize(),.03,to.length()-.15).intersectObjects(w.meshes,false);
 assert.equal(hits.length,0,`${id} sightline blocked by ${hits[0]?.object.name}`);
 console.log('PASS station',id,to.length().toFixed(2)+'m clear');
}
// The B04 doorway is open for collision once the chapter unlocks it.
assert.equal(w.blocked(O.b4.door,O.b4.z1-.3,O.b4.floor+.003),false,'B04 door passage is open');
// Ruling D4 save compatibility: no gameplay path sweeps the wall any more, but the retained
// flip-state helpers must keep resolving an old in-progress save the same way, so one full
// horizontal drag still covers at least an eighth of the 561 tiles.
assert.ok(sweepTiles({rows:17,columns:33},{row:8,column:0},{row:8,column:32}).length>=Math.ceil(561/8),'save compatibility: one full sweep still covers >= 561/8 tiles');
w.dispose();

// ---- The opening world with no campaign (Chapter 1), then the chapter attached. ----
const site=buildSite(undefined,undefined,true),w2=createNavigation(BUILDINGS,SITE,true),g2=new CampusGame(w2,BUILDINGS,SITE);
site.root.updateMatrixWorld(true);
const hitPath=(o:T.Object3D|null)=>{const names:string[]=[];for(;o;o=o.parent)names.push(o.name);return names.join('<');};
const doorRay=()=>new T.Raycaster(new T.Vector3(O.b4.door,O.b4.floor+1.3,O.handoff[2]),new T.Vector3(0,0,-1),0,O.handoff[2]-O.b4.z0).intersectObject(site.root,true)[0];
{
 const hit=doorRay();assert.ok(hit,'something closes the B04 doorway in Chapter 1');
 assert.match(hitPath(hit.object),/B04_entrance_door/,`Chapter 1: the first thing in the B04 doorway is the closed door, got ${hitPath(hit.object)} at z=${hit.point.z}`);
 assert.ok(w2.blocked(O.b4.door,O.b4.z1+.9,O.b4.floor+.06),'Chapter 1: the closed B04 door is solid');
 assert.ok(site.root.getObjectByName('B04_room_shell'),'the B04 room shell is part of the opening build');
 // The bank must survive the build, not only exist in a freshly built shell.
 assert.ok(site.root.getObjectByName('B04_gate_bank'),'the gate bank is present in the built site');
 const inside=new T.Raycaster(new T.Vector3(O.b4.door,O.b4.floor+1.3,O.b4.z1-.3),new T.Vector3(0,0,-1),0,O.b4.z1-O.b4.z0).intersectObject(site.root,true)[0];
 assert.ok(inside&&inside.point.z>=O.b4.z0-.01&&inside.point.z<=O.b4.z0+.2,`B04 is capped behind the door (back wall), got ${inside?hitPath(inside.object):'nothing'} at z=${inside?.point.z}`);
 const freshShell=buildB4Shell();
 let shellLights=0;freshShell.traverse(o=>{if(o instanceof T.Light)shellLights++;});assert.equal(shellLights,0,'the B04 shell carries no lights: the room cannot glow by itself in the daytime');
 // The CDS-1 gate bank: four pedestals and three glass wings across the main
 // entrance, seated inside the door. Each post is solid; the
 // centre lane at the door axis must stay clear so the walk in is unchanged.
 const bank=freshShell.getObjectByName('B04_gate_bank');
 assert.ok(bank,'the CDS-1 gate bank stands at the B04 entrance');
 const pedestals:string[]=[],flaps:string[]=[];
 bank!.traverse(o=>{if(o.name==='B4_gate_pedestal')pedestals.push(o.name);if(o.name==='B4_gate_flap')flaps.push(o.name);});
 assert.equal(pedestals.length,4,'the gate bank has four pedestals');
 assert.equal(flaps.length,3,'the gate bank has three glass wings');
 freshShell.updateMatrixWorld(true);
 let bankMinX=Infinity,bankMaxX=-Infinity;
 for(const mesh of bank!.children){
  const b=new T.Box3().setFromObject(mesh);
  assert.ok(b.min.x>O.b4.x0&&b.max.x<O.b4.x1&&b.min.z>O.b4.z0,`${mesh.name} stands inside the room, x ${b.min.x.toFixed(2)}..${b.max.x.toFixed(2)} z ${b.min.z.toFixed(2)}..${b.max.z.toFixed(2)}`);
  // The bank is inside the doorway: nothing pokes out into the plaza past the door plane.
  assert.ok(b.max.z<=O.b4.z1-.05,`${mesh.name} stays inside the doorway, front face at z=${b.max.z.toFixed(2)} (door plane ${O.b4.z1})`);
  bankMinX=Math.min(bankMinX,b.min.x);bankMaxX=Math.max(bankMaxX,b.max.x);
 }
 // It fills the opening: the widest parts of the bank land on both door jambs.
 assert.ok(bankMinX<=O.b4.door-1.25&&bankMaxX>=O.b4.door+1.25,`the bank spans the 2.6 m doorway, ${bankMinX.toFixed(2)}..${bankMaxX.toFixed(2)}`);
 const lane=new T.Raycaster(new T.Vector3(O.b4.door,O.b4.floor+1.3,O.b4.z1-.05),new T.Vector3(0,0,-1),0,3).intersectObject(bank!,true)[0];
 assert.ok(!lane,`the centre approach lane is clear, got ${lane?lane.object.name:'nothing'} at ${lane?.distance}`);
 assert.equal(B4_OBSTACLES.filter(r=>/gate/i.test(r.name)).length,4,'the four pedestals are solid');
 const roomLights:string[]=[];site.root.traverse(o=>{if(o instanceof T.Light){const p=o.getWorldPosition(new T.Vector3());if(p.x>O.b4.x0&&p.x<O.b4.x1&&p.z>O.b4.z0&&p.z<O.b4.z1)roomLights.push(o.name||o.type);}});
 assert.deepEqual(roomLights,[],'Chapter 1: no light inside the B04 rooms');
 console.log('PASS Chapter 1: closed, solid B04 door; capped room shell; no room lights');
}
let cs:CampaignState={...createCampaignState('mac-1'),stage:'b4_enter'};
const camera=new T.PerspectiveCamera(70,16/9,.05,500),arms=new T.Group(),socket=new T.Group(),notes:string[]=[];arms.add(socket);
// B4 publishes "hide the view model" (in B04, in focus); the explorer is the one writer of arms/socket visibility.
let viewHidden:boolean|null=null;
const explorer={game:g2,world:w2,camera,firstPerson:{socket,root:arms},enabled:true,setFirstPersonHidden(v:boolean){viewHidden=v;}} as unknown as Explorer;
{
 const rule=(o:Partial<Parameters<typeof firstPersonVisible>[0]>)=>firstPersonVisible({enabled:true,first:true,story:true,deviceOpen:false,hidden:false,...o});
 assert.equal(rule({}),false,'story mode: no arms or MacBook while walking (Ruling 36)');
 assert.equal(rule({deviceOpen:true}),true,'story mode: the MacBook shows while opened with C');
 assert.equal(rule({deviceOpen:true,hidden:true}),false,'story mode: B4 hides it in B04 and in focus');
 assert.equal(rule({story:false}),true,'survey and legacy pages keep the held item while walking');
 assert.equal(rule({story:false,hidden:true}),false);
 assert.equal(rule({first:false,story:false}),false,'third person shows no view model');
 assert.equal(rule({enabled:false,story:false}),false);
 console.log('PASS first-person view model rule: stowed in story mode, held in survey');
}
const music:string[]=[];
const ctx:ChapterContext={scene:new T.Scene(),root:()=>site.root,explorer,deviceId:()=>'mac-1',stage:()=>cs.stage,
 emit:e=>{const r=reduceCampaign(cs,e);cs=r.state;return r.changed;},notify:t=>{notes.push(t);},atmosphere:()=>undefined,
 openPanel:()=>{g2.openPanel('door');},closePanel:()=>{g2.closePanel();},resume:()=>{g2.paused=false;},card:async()=>{},
 music:(name,options)=>{music.push(options?.loop?name+':loop':name);},stopMusic:()=>{music.push('stop');}};
const b4=createB4Chapter(),dbg=b4.debug as Record<string,(...a:unknown[])=>any>;
/** The focus camera looks square-on at the station and the whole panel is inside the view. */
function framed(id:'keyboard'){
 camera.updateMatrixWorld();
 const f=B4_FOCUS_FRAME[id],acrossX=f.facing[0]!==0;
 // `facing` points from the wall into the room, so the camera looks along its negation.
 const normal=acrossX?new T.Vector3(-f.facing[0],0,0):new T.Vector3(0,0,-f.facing[1]);
 const forward=camera.getWorldDirection(new T.Vector3()),angle=forward.angleTo(normal)*180/Math.PI;
 assert.ok(angle<=10,`${id} focus camera is ${angle.toFixed(1)}° off the wall normal`);
 // The panel is a vertical rectangle; project its four corners on the panel surface.
 const surface=acrossX?(f.facing[0]<0?f.box.x0:f.box.x1):(f.facing[1]<0?f.box.z0:f.box.z1);
 const corners=acrossX?[[surface,f.box.y0,f.box.z0],[surface,f.box.y0,f.box.z1],[surface,f.box.y1,f.box.z0],[surface,f.box.y1,f.box.z1]]
  :[[f.box.x0,f.box.y0,surface],[f.box.x1,f.box.y0,surface],[f.box.x0,f.box.y1,surface],[f.box.x1,f.box.y1,surface]];
 for(const [x,y,z] of corners){const v=new T.Vector3(x,y,z).project(camera);assert.ok(Math.abs(v.x)<=1&&Math.abs(v.y)<=1&&v.z<1,`${id} corner ${x.toFixed(2)},${y.toFixed(2)},${z.toFixed(2)} projects outside the view: ${v.toArray().map(n=>n.toFixed(2))}`);}
 console.log('PASS',id,'focus framing: square-on',angle.toFixed(1)+'°, all four corners in view');
}
const step=(n=6)=>{for(let i=0;i<n;i++)b4.update(.5);};
b4.attach(ctx);step();
{
 const hit=doorRay();assert.ok(!hit||!/B04_entrance_door/.test(hitPath(hit.object)),`campaign: the door leaves slide open, got ${hit&&hitPath(hit.object)}`);
 assert.ok(hit&&hit.point.z<O.b4.z1-1,'campaign: the doorway ray reaches into the room');
 assert.equal(w2.blocked(O.b4.door,O.b4.z1+.9,O.b4.floor+.06),false,'campaign: the B04 door no longer blocks');
 console.log('PASS campaign start opens the B04 door (visual + collision)');
}
// D5: the chapter's own build must skip the 561 flip tiles. The builder test further down
// passes even if the chapter asks for the full room and throws the tiles away, so read the
// chapter's own count after it attaches (0 = it built the closet part only).
assert.equal(dbg.flipTilesBuilt(),0,'the chapter builds no flip tiles (a full build would allocate 561)');
cs={...cs,stage:'b4_keyboard'};step();
// Render vs nav: builder parts placed by the chapter equal the layout rects within 5 cm.
{
 const props=site.root.getObjectByName('B04_campaign_rooms');assert.ok(props,'chapter props are in the world');
 // The plan keeps every existing author key: the object was re-named for its new role, the key
 // is the stable one the export and the registry have always used.
 const svc=site.root.getObjectByName('B4_service_wall');assert.ok(svc,'the B4 service wall group is in the world');
 assert.equal(svc!.userData.authorKey,'B4_flip_wall_and_closet','the service wall keeps its original author key');
 const near=(a:number,b:number,what:string)=>assert.ok(Math.abs(a-b)<=.05,`${what}: built ${a.toFixed(3)} vs layout ${b.toFixed(3)}`);
 // The Keyboard Wall is built from the observed panel, square-on to the entrance: compare in
 // world space. The union (timber backing + panel) matches `keyboardBox`; the panel alone is
 // what the player sees.
 // A floor stool is a movable prop, not the wall envelope. Measure the fixed sockets.
 const wall=props!.getObjectByName('Keyboard_wall')!;
 const seats=keyboardKeycaps(wall as T.Group);
 assert.equal(seats.length,52);
 for(const cap of seats){
  const start=cap.position.clone(),rot=cap.quaternion.clone(),seat=borrowStool(cap);
  seat.update(1);assert.ok(seat.ready);
  seat.sit();assert.ok(seat.seated);
  seat.putBack();assert.ok(seat.update(1));assert.ok(!seat.seated);
  assert.ok(start.distanceTo(cap.position)<1e-6&&rot.angleTo(cap.quaternion)<1e-6,'seat returns to its original slot or step');
 }
 const loose=seats.filter(c=>c.userData.phrase);
 assert.equal(loose.length,8);
 const parents=loose.map(cap=>cap.parent!);
 for(const cap of loose)cap.removeFromParent();
 const kb=partBounds(props!,'Keyboard_timber_wall').union(partBounds(props!,'Keyboard_wall')),kbox=B4_LAYOUT.keyboardBox,kp=B4_LAYOUT.keyboardPanel;
 near(kb.min.x,kbox.x0,'keyboard x0');near(kb.max.y,kbox.y1,'keyboard top');near(kb.min.z,kbox.z0,'keyboard z0');near(kb.max.z,kbox.z1,'keyboard z1');

 const panel=partBounds(props!,'Keyboard_wall');
 near(panel.min.x,kp.x0,'panel x0');near(panel.max.y,kp.y1,'panel top');near(panel.min.z,kp.z0,'panel z0');near(panel.max.z,kp.z1,'panel z1');
 // Owner ruling 2026-11-27: the wall is the presentation room's north wall, facing the doors.
 // It must span the door axis so the player walks in and meets it square-on.
 assert.ok(kb.min.x<O.b4.door&&kb.max.x>O.b4.door,`the Keyboard Wall spans the door axis x ${O.b4.door} (built ${kb.min.x.toFixed(2)}..${kb.max.x.toFixed(2)})`);
 assert.ok(kb.max.z<B4_LOUNGE.origin[2],`the Keyboard Wall stands north of the lounge centre, facing the entrance (face z ${kb.max.z.toFixed(2)})`);
 // The service shutter: the chapter's own slab covers the closet mouth.
 const sh=partBounds(props!,'opening-b4-service-shutter'),S=B4_LAYOUT.shutter;
 near(sh.min.x,S.x0,'shutter x0');near(sh.max.x,S.x1,'shutter x1');near(sh.min.z,S.z0,'shutter z0');near(sh.max.z,S.z1,'shutter z1');near(sh.max.y,S.top,'shutter top');
 // Owner ruling 2026-11-27: the HKU flip wall left CDS-1 and hangs in Building 6's
 // ground hall (`b6FlipWall.ts`, measured by `check-flip-walls`). The B4 build must not carry
 // a second copy: two walls in two buildings is exactly the defect the ruling closed.
 assert.equal(site.root.getObjectByName('HKU_flip_wall'),undefined,'the B4 world must carry no flip wall (it moved to B6)');
 // The plinth: the observed lounge's one low curved step in front of the Keyboard Wall, built by
 // the observed room builder. Its bounds must match the collision rect the player walks against.
 const plinth=partBounds(site.root,'Keyboard_low_white_plinth'),P=B4_LOUNGE.plinth;
 near(plinth.min.x,P.x0,'lounge plinth x0');near(plinth.max.x,P.x1,'lounge plinth x1');
 near(plinth.min.z,P.z0,'lounge plinth z0');near(plinth.max.z,P.z1,'lounge plinth z1');near(plinth.max.y,P.top,'lounge plinth top');
 assert.ok(P.top-B4_LAYOUT.room.floor<.30,`the plinth stays a low step (top ${(P.top-B4_LAYOUT.room.floor).toFixed(3)} m)`);
 const cl=partBounds(props!,'Aux_power_closet'),cr=B4_OBSTACLES.filter(r=>r.name.startsWith('opening-b4-closet'));
 near(cl.min.x,Math.min(...cr.map(r=>r.x0)),'closet x0');near(cl.max.x,Math.max(...cr.map(r=>r.x1)),'closet x1');near(cl.max.z,Math.max(...cr.map(r=>r.z1)),'closet z1');near(cl.max.y,Math.max(...cr.map(r=>r.top)),'closet top');
 const lever=partBounds(props!,'Aux_breaker_lever').getCenter(new T.Vector3()),bp=B4_STATIONS.breaker.point;
 near(lever.x,bp[0],'lever x');near(lever.y,bp[1],'lever y');near(lever.z,bp[2],'lever z');
 for(const [name,id] of [['Aux_breaker_panel','breaker'],['Aux_power_rail','port']] as const){const b=partBounds(props!,name),s=B4_STATIONS[id].box;
  near(b.min.x,s.x0,name+' x0');near(b.max.x,s.x1,name+' x1');near(b.min.y,s.y0,name+' y0');near(b.max.y,s.y1,name+' y1');near(b.max.z,s.z1,name+' z1');}
 const panelFace=partBounds(props!,'Keyboard_wall').max.z,kpt=B4_STATIONS.keyboard.point;near(panelFace,kpt[2],'keyboard point z');
 loose.forEach((cap,i)=>parents[i].add(cap));
 assert.throws(()=>partBounds(new T.Group(),'Keyboard_wall'),/missing/,'a missing builder part throws');
 console.log('PASS render vs nav: builder parts match the layout rects within 5 cm');
}
// The lounge is the observed presentation room, not the retired bespoke set: its own structure,
// plinth and furniture are mounted in the shell, and the old lobby props are gone.
{
 const loungeGroup=site.root.getObjectByName('B04_keyboard_lounge');assert.ok(loungeGroup,'the observed keyboard lounge is mounted in the shell');
 for(const name of ['Lounge_structure','Curved_timber_seating_tiers','Lounge_furniture','Ceiling_cutaway'])
  assert.ok(loungeGroup!.getObjectByName(name),`the lounge carries its ${name} section`);
 // The shell must not draw a second timber surround: the chapter mounts the wall with the panel.
 assert.equal(loungeGroup!.getObjectByName('Keyboard_timber_wall'),undefined,'the shell leaves the Keyboard Wall surround to the chapter (one copy only)');
 for(const gone of ['B4_lobby_rug_border','B4_lobby_furniture','B4_lobby_sofa_base','B4_lobby_armchair_seat'])
  assert.equal(site.root.getObjectByName(gone),undefined,`the retired bespoke lobby prop ${gone} is gone`);
 // The photographed arc of seven sofa modules survives the merge as seven author traces, and
 // their union stays inside the sofa's collision rect (with the modules' own 0.36 m depth).
 const seatUnion=new T.Box3();let seatTraces=0;
 site.root.traverse(o=>{if(o instanceof T.Mesh)for(const p of (o.userData.authorParts??[]) as {name:string;bounds:number[]}[])if(p.name==='Curved_seat_module'){seatTraces++;
  seatUnion.union(new T.Box3(new T.Vector3().fromArray(p.bounds),new T.Vector3().fromArray(p.bounds,3)).applyMatrix4(o.matrixWorld));}});
 assert.equal(seatTraces,7,`the observed sofa keeps its seven seat modules (${seatTraces})`);
 const segments=B4_OBSTACLES.filter(o=>o.name.startsWith('opening-b4-lounge-sofa-'));
 assert.equal(segments.length,7);
 const occupied=new T.Box3();
 for(const r of segments)occupied.union(new T.Box3(new T.Vector3(r.x0,r.bottom,r.z0),new T.Vector3(r.x1,r.top,r.z1)));
 assert.ok(occupied.expandByScalar(.105).containsBox(seatUnion),'seven independent sofa footprints contain the modules');
 const gates=new T.Box3().setFromObject(buildB4Shell().getObjectByName('B04_gate_bank')!);
 assert.ok(gates.min.z-seatUnion.max.z>1,'a metre of uninterrupted clearance behind the sofa');
 for(let z=O.b4.z1-.2;z>B4_STATIONS.keyboard.stand[2];z-=.08)
  assert.ok(!B4_OBSTACLES.some(o=>/gate|armchair|sofa|table|plant/.test(o.name)&&o.x0<58.43&&o.x1>57.57&&o.z0<z&&o.z1>z),'clear direct entrance at '+z);
 const chair=partBounds(site.root,'Upholstered_armchair');
 assert.ok(chair.max.y>B4_LAYOUT.room.floor+.5,`the observed armchairs are real seat height (top ${chair.max.y.toFixed(2)})`);
 const rackRect=B4_OBSTACLES.find(o=>o.render==='rack')!;
 const strip=partBounds(site.root,'B4_rack_status_strip');
 assert.ok(Math.abs(strip.min.z-(rackRect.z1+.001))<.0015&&strip.max.z<=rackRect.z1+.022,
  `rack status strips sit on the room-facing south face (z ${strip.min.z.toFixed(3)}…${strip.max.z.toFixed(3)}, rack face ${rackRect.z1})`);
 assert.ok(Math.abs((strip.min.x+strip.max.x)/2-(rackRect.x0+rackRect.x1)/2)<.01,'rack status strips are centred across their cabinet');
 // The plinth is inset 1 cm on the faces the room can see (its south face and its two outer x
 // faces). A shared plane with a rack body flickers: the 12 cm band at the base of the racks.
 // The plinth's north face stays against the north wall with the racks' back faces, inside it.
 const plinth=partBounds(site.root,'B4_rack_plinth');
 for(const rack of B4_OBSTACLES.filter(o=>o.render==='rack')){
  const body=partBounds(site.root,rack.name);
  for(const [p,f,face] of [[plinth.max.z,body.max.z,'south'],[plinth.min.x,body.min.x,'west'],[plinth.max.x,body.max.x,'east']] as const)
   assert.ok(Math.abs(p-f)>=.005,`the plinth ${face} face ${p.toFixed(3)} is coplanar with ${rack.name} (${f.toFixed(3)})`);
 }
 console.log('PASS observed lounge: plinth, seven sofa modules, furniture inside its collision, room-facing rack LEDs, inset plinth');
}
// D5: B4 asks the observed-room builder for the closet part only, so the 561 flip tiles and the
// corridor shell are never allocated; the same builder still yields the wall B5 mounts.
{
 const closetOnly=buildObservedFeatureRoom('flipWall',{parts:['closet']});
 assert.ok(closetOnly.getObjectByName('Aux_power_closet'),'the closet-only build has the aux power closet');
 assert.equal(closetOnly.getObjectByName('HKU_flip_wall'),undefined,'the closet-only build has no flip wall');
 assert.equal(closetOnly.getObjectByName('Corridor_structure'),undefined,'the closet-only build has no corridor shell');
 assert.equal(flipWallTiles(closetOnly).length,0,'the closet-only build allocates no flip tiles');
 const fullRoom=buildObservedFeatureRoom('flipWall');
 assert.ok(fullRoom.getObjectByName('HKU_flip_wall'),'the full observed build still carries the flip wall (mounted in B6)');
 assert.equal(flipWallTiles(fullRoom).length,561,'the full build still has all 561 flip tiles');
 disposeAsset(closetOnly);disposeAsset(fullRoom);
 console.log('PASS flip-wall parts selector: closet only for B4, the full wall still available for B5');
}
// The B6 wall: the plaque ink stands proud of the hall-facing face, and the 561 tiles are two
// instanced meshes whose rest pose and diagonal ripple match the builder exactly.
{
 const b6=createB6FlipWall();b6.root.updateMatrixWorld(true);
 const plaque=b6.root.getObjectByName(B6_FLIP_PLAQUE_NAME) as T.Mesh;
 assert.ok(plaque,'the B6 plaque is built');
 const ink=plaque.children.filter((c):c is T.Mesh=>c instanceof T.Mesh&&c.name===B6_FLIP_PLAQUE_LINE_NAME);
 assert.equal(ink.length,3,'the plaque carries three ink lines');
 const face=plaque.position.z+.01;
 for(const line of ink){
  const b=new T.Box3().setFromObject(line);
  assert.ok(b.min.z>=face+.0005&&b.max.z<=face+.0055,`plaque ink is 0.5-5.5 mm proud of the plaque's hall-facing face (${((b.min.z-face)*1000).toFixed(1)}...${((b.max.z-face)*1000).toFixed(1)} mm)`);
 }
 // F1 (1) Draw budget: 561 tiles cost two instanced draws, not 561 meshes with their own geometry.
 const meshes:T.Mesh[]=[];b6.root.traverse(o=>{if(o instanceof T.Mesh)meshes.push(o);});
 const drawGroupsOf=(m:T.Mesh)=>Array.isArray(m.material)?Math.max(1,m.geometry.groups.length):1;
 const drawGroups=meshes.reduce((n,m)=>n+drawGroupsOf(m),0);
 const instanced=meshes.filter((m):m is T.InstancedMesh=>m instanceof T.InstancedMesh);
 const instancedCount=instanced.reduce((n,m)=>n+m.count,0);
 assert.ok(drawGroups<=60,`the B6 wall draws in <=60 draw groups (got ${drawGroups} from ${meshes.length} meshes)`);
 assert.equal(instancedCount,561,`the instanced meshes carry exactly 561 tiles (got ${instancedCount} from ${instanced.map(m=>`${m.name}:${m.count}`).join(', ')})`);
 // F1 (2) Shadow pass: only the plaque casts a shadow; 4 cm tile shadows are invisible.
 for(const m of meshes)if(m!==plaque)assert.equal(m.castShadow,false,`${m.name||m.type} stays out of the shadow pass`);
 assert.equal(plaque.castShadow,true,'the plaque still casts its shadow');
 // F1 (3) Rest fidelity: every instance's world matrix equals the builder tile's world matrix.
 const builder=buildObservedFeatureRoom('flipWall',{parts:['wall']});
 const builderWall=builder.getObjectByName('HKU_flip_wall');
 assert.ok(builderWall,'the builder still yields the wall');
 // Place the builder comparison under the module's own mount node, not a second copy of its
 // placement math (the mount now offsets z so the panel face lands on the declared plane).
 const builtMount=b6.root.getObjectByName(B6_FLIP_MOUNT_NAME);
 assert.ok(builtMount,'the B6 wall mounts its panel under the exported mount node');
 const builderMount=new T.Group();
 builderMount.position.copy(builtMount!.position);builderMount.rotation.y=builtMount!.rotation.y;
 // `createB6FlipWall` takes only the wall out of the observed room and zeroes its room offset;
 // the comparison must strip the same offset, not reproduce the mount's placement math.
 builderWall!.position.set(0,0,0);
 builderMount.add(builderWall!);builderMount.updateMatrixWorld(true);
 const builderTiles=new Map<string,T.Object3D>();
 builderMount.traverse(o=>{if(o instanceof T.Group&&/^FlipTile_r\d+c\d+$/.test(o.name))builderTiles.set(o.name,o);});
 assert.equal(builderTiles.size,561,'the builder still makes all 561 tile groups');
 const tileMatrix=new T.Matrix4(),worldMatrix=new T.Matrix4(),matched=new Set<string>();
 for(const mesh of instanced)for(let i=0;i<mesh.count;i++){
  mesh.getMatrixAt(i,tileMatrix);worldMatrix.multiplyMatrices(mesh.matrixWorld,tileMatrix);
  let match:string|null=null;
  for(const [name,tile] of builderTiles){
   if(matched.has(name))continue;
   const e=tile.matrixWorld.elements;
   if(Math.abs(e[12]!-worldMatrix.elements[12]!)<1e-6&&Math.abs(e[13]!-worldMatrix.elements[13]!)<1e-6&&Math.abs(e[14]!-worldMatrix.elements[14]!)<1e-6){match=name;break;}
  }
  assert.ok(match,`${mesh.name} instance ${i} sits where a builder tile sits`);
  matched.add(match!);
  const a=worldMatrix.elements,b=builderTiles.get(match!)!.matrixWorld.elements;
  for(let k=0;k<16;k++)assert.ok(Math.abs(a[k]!-b[k]!)<=1e-6,`${match} rest matrix element ${k} is ${a[k]} not ${b[k]}`);
  const tileFace=builderTiles.get(match!)!.children.find((c):c is T.Mesh=>c instanceof T.Mesh&&c.name==='Flip_tile_face');
  assert.ok(tileFace,`${match} has its builder face`);
  const want=[tileFace!.material].flat().map(m=>m.name),got=[mesh.material].flat().map(m=>m.name);
  assert.deepEqual(got,want,`${match}: ${mesh.name} carries the builder face's material slots`);
  const uvWant=tileFace!.geometry.getAttribute('uv').array,uvGot=mesh.geometry.getAttribute('uv').array;
  assert.ok(uvGot.length===uvWant.length&&Array.from(uvGot).every((v,k)=>Math.abs(v-uvWant[k]!)<=1e-6),`${match}: the instanced tile keeps the builder face's pixel UVs`);
 }
 assert.equal(matched.size,561,'all 561 builder tiles have an instance (none lost or duplicated)');
 disposeAsset(builderMount);disposeAsset(builder);
 // F1 (4) The public update still runs the ripple, now writing instance matrices.
 const dark=instanced.find(m=>m.name===B6_FLIP_TILES_DARK_NAME),light=instanced.find(m=>m.name===B6_FLIP_TILES_LIGHT_NAME);
 assert.ok(dark&&light,'both instanced tile meshes are mounted by name');
 const snapshot=()=>({dark:Float32Array.from(dark!.instanceMatrix.array),light:Float32Array.from(light!.instanceMatrix.array)});
 const same=(a:ReturnType<typeof snapshot>,b:ReturnType<typeof snapshot>)=>a.dark.length===b.dark.length&&a.dark.every((v,i)=>v===b.dark[i])&&a.light.every((v,i)=>v===b.light[i]);
 const far=new T.Vector3(B6_FLIP_WALL_ORIGIN[0],B6_FLIP_WALL_ORIGIN[1],B6_FLIP_WALL_ORIGIN[2]-20);
 b6.update(1/60,far);
 assert.equal(b6.debug.state().phase,'idle','from far away the wall stays idle');
 const near=new T.Vector3(B6_FLIP_WALL_ORIGIN[0],B6_FLIP_WALL_ORIGIN[1],B6_FLIP_WALL_ORIGIN[2]+B6_FLIP_TRIGGER-1);
 const rest=snapshot();
 b6.update(0,near);
 assert.equal(b6.debug.state().phase,'open','the trigger opens the ripple even on a frozen frame');
 assert.ok(same(rest,snapshot()),'a dt=0 call never writes an instance matrix');
 for(let i=0;i<180;i++)b6.update(1/60,near);
 const midRipple=snapshot();
 b6.update(0,near);
 assert.ok(same(midRipple,snapshot()),'a dt=0 call mid-ripple never writes an instance matrix');
 const held=b6.debug.state();
 assert.deepEqual({phase:held.phase,turned:held.turned,total:held.total},{phase:'open',turned:561,total:561},'during the hold every one of the 561 tiles has turned');
 assert.ok(!same(rest,snapshot()),'the instance matrices move while the tiles are turned');
 for(let i=0;i<300;i++)b6.update(1/60,near);
 const closed=b6.debug.state();
 assert.deepEqual({phase:closed.phase,turned:closed.turned,total:closed.total},{phase:'idle',turned:0,total:561},'after the hold and close the ripple is home and idle');
 assert.ok(same(rest,snapshot()),'the instance matrices return exactly to the rest pose');
 b6.update(1/60,far);b6.update(1/60,near);
 assert.equal(b6.debug.state().phase,'idle',`a second approach inside the ${B6_FLIP_COOLDOWN} s cooldown does not restart the ripple`);
 assert.ok(b6.debug.state().cooldown>0&&b6.debug.state().cooldown<=B6_FLIP_COOLDOWN,`the cooldown is still running (${b6.debug.state().cooldown})`);
 assert.ok(same(rest,snapshot()),'a cooled-down approach writes nothing');
 b6.dispose();
 console.log(`PASS B6 flip wall: plaque ink proud of the hall face, ${meshes.length} meshes / ${drawGroups} draw groups, ${instancedCount} instances`);
}
// Room lights stay inside the room, and only while the chapter runs.
const lights=()=>{const out:T.PointLight[]=[];site.root.traverse(o=>{if(o instanceof T.PointLight&&hitPath(o).includes('B04_campaign_rooms'))out.push(o);});return out;};
/** Ruling 39: after the MacBook connects, B4 keeps 1–2 dim lights whose range stays inside the room, plus emissive ceiling and racks. */
function poweredState(when:string){
 const group=site.root.getObjectByName('B4_powered_lights');assert.ok(group,`${when}: the powered B4 state is present`);
 const ls:T.PointLight[]=[];group!.traverse(o=>{if(o instanceof T.PointLight)ls.push(o);});
 assert.ok(ls.length>=1&&ls.length<=2,`${when}: one or two powered lights (${ls.length})`);
 for(const l of ls){const p=l.getWorldPosition(new T.Vector3());
  assert.ok(l.distance>0&&l.intensity>0&&l.intensity<=24,`${when}: a low, bounded light (I ${l.intensity}, d ${l.distance})`);
  assert.ok(p.x-l.distance>=O.b4.x0&&p.x+l.distance<=O.b4.x1&&p.z-l.distance>=O.b4.z0&&p.z+l.distance<=O.b4.z1-.1,`${when}: light at ${p.toArray().map(n=>n.toFixed(1))} d ${l.distance} reaches outside the B04 room`);}
 const glow=(name:string)=>{let out=-1;site.root.traverse(o=>{if(o instanceof T.Mesh)for(const m of [o.material].flat())if(m instanceof T.MeshStandardMaterial&&m.name===name){const e=m.emissive;out=Math.max(out,m.emissiveIntensity*(e.r+e.g+e.b)/3);}});return out;};
 assert.ok(glow('B4 room ceiling')>.03,`${when}: the ceiling panels glow (${glow('B4 room ceiling').toFixed(3)})`);
 assert.ok(glow('B4 rack body')>.1,`${when}: the rack panels glow (${glow('B4 rack body').toFixed(3)})`);
}
{
 const ls=lights();assert.ok(ls.length>=3,'room lights while the chapter runs');
 for(const l of ls){const p=l.getWorldPosition(new T.Vector3());assert.ok(l.distance>0&&p.z+l.distance<=O.b4.z1-.1,`light at ${p.toArray()} d=${l.distance} reaches past the entrance`);assert.ok(p.x-l.distance>=28.15&&p.x+l.distance<=87.85,'light stays inside B04');}
 console.log('PASS room lights bounded inside B04:',ls.length);
}
// Reach to the nearest point of the interactable; gold highlight; held item hidden in B4.
{
 g2.body.position.set(...B4_STATIONS.keyboard.stand);step(1);
 assert.equal(dbg.state().near,'keyboard','the Keyboard Wall is in reach from its stand');
 const outline=(id:string)=>site.root.getObjectByName('B4_highlight_'+id)!;
 assert.ok(outline('keyboard')?.visible,'the in-range Keyboard Wall is outlined');assert.equal(outline('breaker').visible,false);
 assert.equal(viewHidden,true,'B4 asks the explorer to hide the view model inside B04');assert.equal(socket.visible,true,'B4 never writes the socket itself (one owner)');
 const text=b4.objective('b4_keyboard')!.text;assert.match(text,/Press F/);assert.doesNotMatch(text,/\bE\b/);
 g2.body.position.set(...O.handoff);step(1);assert.equal(viewHidden,false,'outside B04 B4 releases its hide flag');assert.equal(socket.visible,true);
 g2.body.position.set(...B4_STATIONS.keyboard.stand);step(1);
 // Physical keyboard mechanic: walk, press F to pick up, press F to fit a socket. A wrong
 // socket turns the whole letter chair red, leaves the phrase progress unchanged, and its
 // removal returns the chair to the plinth with its colour restored. No modal focus opens.
 {
  const kb=()=>dbg.keyboard();
  const start=kb();
  assert.equal(start.held,null);assert.deepEqual(start.wrong,[]);
  const drop=start.loose.find((row:{label:string})=>row.label==='V');assert.ok(drop,'V lies loose on the plinth');
  const wrongSocket=start.sockets.find((socket:{label:string})=>socket.label!=='V');
  g2.body.position.set(drop.point[0],O.b4.floor,drop.point[2]);step(1);
  assert.equal(dbg.state().focus,null,'walking to a loose letter does not enter the old focus view');
  assert.equal(b4.interact(),true);assert.equal(kb().held,'V','F picks up the loose letter');
  g2.body.position.set(wrongSocket.point[0],O.b4.floor,-6.2);step(1);
  assert.equal(b4.interact(),true);assert.equal(kb().held,null);
  assert.ok((kb().wrong as number[]).includes(wrongSocket.index),'the letter is in the wrong socket');
  assert.equal(dbg.state().typed,'','a wrong letter does not count as progress');
  assert.equal(dbg.state().focus,null,'fitting a letter does not enter a modal');
  const top=dbg.caps().find((cap:{label:string})=>cap.label==='V');
  assert.ok(((top.emissive>>16)&255)>((top.emissive>>8)&255),'the wrong cap glows red');
  const vCap=keyboardKeycaps(site.root.getObjectByName('Keyboard_wall')!).find(cap=>cap.userData.label==='V'&&cap.userData.phrase)!;
  let redParts=0;vCap.traverse(o=>{if(o instanceof T.Mesh&&!o.name.startsWith('Legend_'))for(const m of [o.material].flat())if(m instanceof T.MeshStandardMaterial&&m.emissive.getHex()===0xff2a1a)redParts++;});
  assert.ok(redParts>=3,`the whole letter chair turns red (${redParts} red parts), not only its top`);
  g2.body.position.set(wrongSocket.point[0],O.b4.floor,-6.2);step(1);
  assert.equal(b4.interact(),true);assert.equal(kb().held,null);assert.deepEqual(kb().wrong,[]);
  assert.ok((kb().loose as {label:string}[]).some(row=>row.label==='V'),'taking it out puts the letter back on the plinth');
  assert.notEqual(dbg.caps().find((cap:{label:string})=>cap.label==='V').emissive,0xff2a1a,'the red colour is restored');
  assert.ok((dbg.tint('V').emissive as number[]).every(e=>e!==0xff2a1a),'the whole chair restores, not only its top');
  const again=(kb().loose as {label:string;point:number[]}[]).find(row=>row.label==='V')!;
  g2.body.position.set(again.point[0],O.b4.floor,again.point[2]);step(1);
  assert.equal(b4.interact(),true);assert.equal(kb().held,'V');
  const vSocket=start.sockets.find((socket:{label:string})=>socket.label==='V')!;
  g2.body.position.set(vSocket.point[0],O.b4.floor,-6.2);step(1);
  assert.equal(b4.interact(),true);assert.equal(dbg.state().typed,'V','a correct socket counts the letter');
  assert.equal(kb().held,null);assert.deepEqual(kb().wrong,[]);
  assert.equal(dbg.caps().find((cap:{label:string})=>cap.label==='V').emissive,0xffb648,'a correct letter keeps its gold colour');
 }
 dbg.focus('keyboard');assert.equal(viewHidden,true,'entering focus hides the view model at once');step(1);assert.equal(viewHidden,true,'focus view keeps the view model hidden');assert.equal(arms.visible,true,'B4 never writes the arms itself (one owner)');
 framed('keyboard');
 const keys=keyboardKeycaps(site.root.getObjectByName('Keyboard_wall')!).filter(c=>c.userData.phrase);
 for(const key of keys){
  const v=key.getWorldPosition(new T.Vector3()).project(camera);
  assert.ok(Math.abs(v.x)<1&&v.y>-.7&&v.y<1,'loose keys are in frame above the controls');
 }
 dbg.type('vxxC');dbg.enter();assert.equal(cs.stage,'b4_keyboard');assert.equal(dbg.state().typed,'VC');
 dbg.leave();dbg.focus('keyboard');assert.equal(dbg.state().typed,'VC');
 dbg.type('sIDoLe');dbg.enter();step(1);assert.equal(cs.stage,'b4_flip');
 for(const key of keys)assert.ok(key.position.distanceTo(new T.Vector3(...key.userData.rest))<.015,'key returned to its own socket');
 // Spelling the phrase lights every cap: the solved wall reads clearly at a glance.
 assert.ok((dbg.caps() as {intensity:number}[]).every(c=>c.intensity>0),'every cap glows once CPU 01 is online');
 // b4_flip is the automatic beat: the service wall lifts by itself and no station is in reach.
 assert.equal(dbg.state().near,null,'no station is in reach while the service wall lifts');
 assert.match(b4.objective('b4_flip')!.text,/Wait for the service wall to open/);
 g2.body.position.set(...B4_STATIONS.breaker.stand);step(1);
 assert.equal(b4.interact(),true,'F while the wall lifts only says so');assert.match(notes[notes.length-1]??'',/service wall is lifting/);
 assert.equal(cs.stage,'b4_flip','the beat cannot be skipped by pressing F');
 assert.ok(w2.obstacles.some(o=>o.name===SH.name),'the service shutter is solid during the beat');
 assert.ok(dbg.state().shutter>0,'the service wall is visibly lifting');
 for(let i=0;i<3;i++)b4.update(.5);
 assert.equal(cs.stage,'b4_breaker','the beat ends by itself in about 1.2 s');
 assert.ok(!w2.obstacles.some(o=>o.name===SH.name),'the lifted service shutter leaves no obstacle');
 // A restored run at b4_breaker never re-arms the beat (check-campaign-reload reloads at b4_breaker, so this matters).
 {
  const restored=createB4Chapter(),keep=cs;cs={...cs,stage:'b4_breaker'};restored.attach(ctx);
  for(let i=0;i<6;i++)restored.update(.5);
  assert.equal(cs.stage,'b4_breaker','a restored run at b4_breaker does not emit flip_solved again');
  restored.detach();cs=keep;
 }
 step(1);
 assert.ok(outline('breaker').visible,'the breaker is outlined in range');
 const lever=site.root.getObjectByName('Aux_breaker_lever') as T.Mesh,lm=lever.material as T.MeshStandardMaterial;
 assert.equal(lm.emissive.getHex(),0xffb648,'the in-range lever glows gold');assert.ok(lm.emissiveIntensity>0);
 assert.equal(b4.interact(),true);step(1);assert.equal(cs.stage,'b4_connect');assert.equal(dbg.state().hum,true,'the hum plays from b4_connect on');
 g2.body.position.set(...B4_STATIONS.port.stand);step(1);assert.equal(b4.interact(),true);step(1);assert.equal(cs.stage,'to_lawn');
 // Ruling 26 (Task 6): the room stays fully lit while the player is still inside.
 assert.ok(lights().length>0,'room lights stay on while the player is still at the port');
 g2.body.position.set(...O.handoff);step(1);
 // Ruling 39 (FU6): once out, the chapter lights give way to a dim, contained powered state.
 assert.equal(site.root.getObjectByName('B4_room_lights'),undefined,'the chapter lights are removed once the player has left B04');
 // The puzzle run takes the bed, and the walk out hands it back. A restored chapter
 // instance asks again (its own bed), so the count is per instance, not per recorder.
 assert.ok(music.includes('mus_puzzle:loop'),'the room puzzle asks for its cue');
 assert.equal(music.at(-1),'stop','leaving B04 hands the bed back to the campaign mapping');
 poweredState('to_lawn, player outside');
 // FU3: with no lights the restored room still reads as powered: the racks keep a green emissive.
 const rackGlow=(name:string)=>{let out=-1;site.root.traverse(o=>{if(o instanceof T.Mesh)for(const m of [o.material].flat())if(m instanceof T.MeshStandardMaterial&&m.name===name){const e=m.emissive;out=Math.max(out,m.emissiveIntensity*(e.r+e.g+e.b)/3);}});return out;};
 assert.ok(rackGlow(B4_RACK_LED)>.5,`rack LEDs glow at to_lawn with the player outside (${rackGlow(B4_RACK_LED).toFixed(3)})`);
 assert.ok(rackGlow('B4 rack body')>.02,`rack bodies keep a green emissive at to_lawn with the player outside (${rackGlow('B4 rack body').toFixed(3)})`);
 console.log('PASS focus, highlight, automatic service-wall beat, lights off after B4, F at every station');
}
// Reload at b4_connect keeps the supercomputer humming.
{
 viewHidden=true;b4.detach();assert.equal(viewHidden,false,'detach releases the hide flag');assert.ok(w2.blocked(O.b4.door,O.b4.z1+.9,O.b4.floor+.06),'detach closes the door again');
 assert.match(hitPath(doorRay()?.object??null),/B04_entrance_door/,'detach slides the leaves shut');
 assert.equal(site.root.getObjectByName('B4_powered_lights'),undefined,'detach removes the powered state');
 cs={...cs,stage:'b4_connect'};const again=createB4Chapter();again.attach(ctx);again.update(.1);
 assert.equal((again.debug as Record<string,()=>{hum:boolean}>).state().hum,true,'after a reload at b4_connect the hum resumes');again.detach();
 // Ruling 39: a reload at to_lawn or later (player outside) shows the powered room at once, without the chapter lights.
 for(const stage of ['to_lawn','sports','done'] as const){
  cs={...cs,stage};g2.body.position.set(...O.handoff);const later=createB4Chapter();later.attach(ctx);later.update(.016);
  assert.equal(site.root.getObjectByName('B4_room_lights'),undefined,`reload at ${stage}: no chapter lights`);
  poweredState('reload at '+stage);later.detach();
 }
 console.log('PASS detach restores the door; hum resumes after reload');
}
disposeAsset(site.root);w2.dispose();
console.log('PASS campaign b4 checks');
