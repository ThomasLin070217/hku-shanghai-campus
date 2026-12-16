import {loungeWaypoint} from '../opening/b4Layout';
import {cds1Z} from '../model/scaleCalibration';
import {borrowStool} from './keyboardSeat';
import {keyboardRecovery,LOOSE_KEYS} from './keyboardRecovery';
import {createKeyboardPanel} from './keyboardPanel';
import * as T from 'three';
import {buildObservedFeatureRoom,flipWallTiles,keyboardKeycaps} from '../model/observedFeatureRooms';
import {disposeAsset} from '../model/buildCampus';
import {markRelayRestored} from '../opening/backupRelay';
import {readKeyboardProgress,saveKeyboardProgress} from '../opening/keyboardProgress';
import {OPENING} from '../opening/spatialLayout';
import {KEYS} from '../exploration/config';
import {B4_FOCUS_FRAME,B4_TIERS,B4_LAYOUT,B4_STATIONS,B4_REACH,B4_DOOR_OBSTACLE,focusPose,requirePart,setB4FlipPanel,stationDistance,type B4StationId} from '../opening/b4Layout';
import {B4_CEILING,B4_RACK_BODY,B4_RACK_LED,findB4DoorLeaves,setB4DoorLeaves} from '../opening/b4Shell';
import {B4_PHRASE,b4StepOf,connectMacBook,createKeyboardState,pressKeyboard,pullBreaker,type B4Step,type KeyboardState} from './b4Puzzle';
import {campaignChapterOf,stageIndex,type CampaignEvent,type CampaignStage} from './state';
import type {Chapter,ChapterContext,Objective} from './types';

/** Just inside the B04 entrance door, by the Chapter 1 handoff point. */
export const B4_ENTRY:Chapter['entry']={point:[58,.02,cds1Z(-.6)],radius:1.6,event:'enter_b4'};
const EVENTS:CampaignEvent[]=['enter_b4','keyboard_solved','flip_solved','breaker_pulled','macbook_connected'];
/** `b4_flip` has no station: it is the short automatic beat while the service wall lifts. */
const STEP_STATION:Record<'keyboard'|'breaker'|'connect',B4StationId>={keyboard:'keyboard',breaker:'breaker',connect:'port'};
/** The game's interact key (F; E is the backpack). The host routes it to `interact()`. */
const USE=KEYS.interact.replace(/^Key/,'');
const GOLD=0xffb648;
const BAD=0xc4261c,BAD_GLOW=0xff2a1a;
/** How close the player must be to a loose letter on the plinth to pick it up. */
const PICK_REACH=1.75;
/** How long the service wall takes to lift before `flip_solved` fires. */
const SERVICE_BEAT=1.2;
const FOCUS_HINT={keyboard:`Recover the loose gold keys · Enter boots CPU 01 · Arrows look · ${USE} / Esc step back`};
const tag=(o:T.Object3D,key:string)=>{o.name=key;o.userData={...o.userData,authorKey:key,sourceFile:'src/campaign/b4Chapter.ts',source:'B4 campaign rooms (src/opening/b4Layout.ts)',confidence:'provisional 2030 scenery; not a surveyed interior'};return o;};
const inRoom=(x:number,z:number)=>{const r=OPENING.b4;return x>r.x0&&x<r.x1&&z>r.z0&&z<r.z1;};

type Focus='keyboard'|null;
type World={obstacles:Parameters<typeof setB4FlipPanel>[0]['obstacles'];meshes:T.Mesh[];setDoorOpen(name:string,open:boolean):void};

/**
 * Chapter 1 · B4: the Keyboard Wall square-on to the entrance (the observed presentation
 * lounge), the aux power closet with its service shutter behind it on the north wall, and
 * the supercomputer, on the campus model's B04 ground floor. The room shell and entrance door are part of the opening world
 * (`src/opening/b4Shell.ts`); this chapter opens the door and adds the puzzle props,
 * room lights and highlights. Rules come from `b4Puzzle.ts`, placement and collision
 * from `b4Layout.ts`. Restoring the missing caps boots CPU 01; the service wall then lifts by
 * itself (`b4_flip` is a 1.2 s automatic beat, not a puzzle) and the breaker and the
 * MacBook port become reachable. The player stays on their feet: F picks up a loose
 * gold letter, F at the wall seats the held letter in the nearest empty socket, a
 * wrong socket turns the whole chair red, and F takes it out again. The old framed
 * keyboard view remains only as a debug/test path (`debug.focus`).
 * Importable headless: DOM, audio and asset URLs are touched only at runtime and
 * behind guards.
 */
export function createB4Chapter():Chapter{
 let ctx:ChapterContext|null=null,group:T.Group|null=null,lights:T.Group|null=null,powered:T.Group|null=null;
 let appliedWorld:World|null=null;
 let thought=0,thoughtSeen=false,chargeAge=Infinity,charge:HTMLElement|undefined;
 const pools:{label:string;halo:T.Mesh;material:T.MeshBasicMaterial}[]=[];
 const wash:T.MeshStandardMaterial[]=[];
 let recovery:ReturnType<typeof keyboardRecovery>|undefined,bootQueued=false;
 let keyboard:KeyboardState=createKeyboardState();
 let caps:T.Group[]=[],phraseCaps:T.Group[]=[],enterCap:T.Group|null=null;
 let shutter:T.Mesh|null=null,lever:T.Mesh|null=null;
 const emergency:T.PointLight[]=[];let work:T.PointLight|null=null,rackLight:T.PointLight|null=null;
 const rackMaterials:T.MeshStandardMaterial[]=[],rackBodies:T.MeshStandardMaterial[]=[],ceilingPanels:T.MeshStandardMaterial[]=[],capGlow=new Map<T.Group,T.MeshStandardMaterial>(),capWhole=new Map<T.Group,{m:T.MeshStandardMaterial;color:number;emissive:number;intensity:number}[]>(),capBase=new Map<T.Group,number>();
 const outlines=new Map<B4StationId,T.LineSegments>();
 let leaves:T.Object3D[]=[];
 let lightLevel=0,shutterLift=0,leverPull=0,doorOpen=0,flash=0,beat=0,beatArmed=false,seenStage:CampaignStage|null=null,humWanted=false;
 /** The page's one mixer, loaded on demand so this module stays importable headless. */
 type Mixer=typeof import('../gameplay/audio').CampusAudio;
 let mixer:Mixer|null=null,mixerLoading=false;
 const HUM_LOOP='b4-supercomputer-hum';
 function liveMixer():Mixer|null{
  if(mixer||mixerLoading||typeof window==='undefined')return mixer;
  mixerLoading=true;
  void import('../gameplay/audio').then(m=>{mixer=m.CampusAudio;},()=>{/* Audio is optional. */});
  return null;
 }
 let bed='';
 let raf=0,focus:Focus=null,lookYaw=0,lookPitch=0,baseYaw=0,basePitch=0;
 let savedHint:string|null=null,pulse=0;
 let chairs=false,seat:ReturnType<typeof borrowStool>|undefined;
 function chairMode(action:'toggle'|'sit'|'return'){
  if(bootQueued||recovery?.flying)return;
  if(action==='toggle'&&!seat)chairs=!chairs;
  if(action==='sit')seat?.sit();
  if(action==='return')seat?.putBack();
  lookYaw=lookPitch=0;
  controls?.chairs(chairs,seat,keyboard.typed);
 }
 let controls:ReturnType<typeof createKeyboardPanel>|undefined;
 let selectionRing:T.Mesh|null=null;
 let framedAspect=0,framedFov=0;
 /** Flip tiles the chapter's own builder call allocated (D5: expected 0 — the closet part only). */
 let flipTilesBuilt=0;
 const focusEye=new T.Vector3(),focusTarget=new T.Vector3();
 const ray=new T.Raycaster(),ndc=new T.Vector2();

 /** Navigation and first-person socket of the explorer; absent in minimal host test doubles. */
 const world=()=>(ctx?.explorer as {world?:World}|undefined)?.world??null;
 /** The explorer owns the arms and held item; B4 only asks it to hide them (in B04, in focus). */
 const hideViewModel=(hidden:boolean)=>(ctx?.explorer as {setFirstPersonHidden?:(v:boolean)=>void}|undefined)?.setFirstPersonHidden?.(hidden);
 const body=()=>(ctx?.explorer as {game?:{body:{position:T.Vector3}}}|undefined)?.game?.body.position??null;
 const step=(stage=ctx?.stage()):B4Step|null=>stage?b4StepOf(stage):null;
 const reached=(stage:CampaignStage)=>ctx!==null&&stageIndex(ctx.stage())>=stageIndex(stage);
 const playerInRoom=()=>{const p=body();return !!p&&inRoom(p.x,p.z);};

 function build(c:ChapterContext){
  const g=new T.Group();tag(g,'B04_campaign_rooms');g.userData.dynamicGameplay=true;
  // Keyboard Wall square-on to the entrance: the observed panel and its timber backing, facing
  // +z into the room. add(), not attach(): the builder-local offsets place each part relative
  // to the layout origin.
  const kb=buildObservedFeatureRoom('keyboard'),kbRoot=new T.Group();tag(kbRoot,'B4_keyboard_wall');
  kbRoot.position.fromArray(B4_LAYOUT.keyboardOrigin);kbRoot.rotation.y=B4_LAYOUT.keyboardYaw;g.add(kbRoot);
  // The builder's keycap pedestals extend ~0.5 m behind the panel; the presentation room hid
  // them against its own back wall, but here the wall backs onto the service aisle, so the
  // player at the breaker would see a field of keycap stems. Close the back with a slab in the
  // surround's own material, in the builder's local frame (kbRoot is at the room origin).
  const surround=(requirePart(kb,'Keyboard_timber_wall') as T.Mesh).material as T.MeshStandardMaterial;
  for(const name of ['Keyboard_timber_wall','Keyboard_wall']){const o=requirePart(kb,name);o.removeFromParent();kbRoot.add(o);}
  disposeAsset(kb,kbRoot);
  kbRoot.traverse(o=>{
   if(o instanceof T.Mesh&&o.material instanceof T.MeshStandardMaterial&&o.material.name==='Ivory backlit cream keyboard backing'){
    wash.push(o.material);
   }
  });
  const backWall=new T.Mesh(new T.BoxGeometry(8.70,3.02,.06),surround);
  tag(backWall,'B4_keyboard_wall_backing');
  backWall.position.set(.48,2.23,-4.27);backWall.castShadow=backWall.receiveShadow=true;kbRoot.add(backWall);
  caps=keyboardKeycaps(kbRoot);if(caps.length!==52)throw new Error(`Keyboard Wall has ${caps.length} caps, expected 52`);
  for(const cap of caps){
   if(cap.userData.phrase)phraseCaps.push(cap);if(cap.userData.enter)enterCap=cap;
   cap.traverse(o=>{
    if(!(o instanceof T.Mesh)||!o.name.startsWith('Key_')||capGlow.has(cap))return;
    // The room builder already gives each key face its own material.
    const m=o.material as T.MeshStandardMaterial;capGlow.set(cap,m);capBase.set(cap,m.color.getHex());
   });
  }
  // The sockets are the phrase caps in left-to-right row order. The loose keys use the
  // floor order; only the socket order may decide whether a letter is in the right place.
  phraseCaps.sort((a,b)=>a.position.x-b.position.x);
  if(phraseCaps.map(cap=>String(cap.userData.label)).join('')!==B4_PHRASE)throw new Error('Keyboard Wall phrase row does not spell '+B4_PHRASE);
  // The whole letter chair must be able to turn red. Clone every non-legend part of a
  // phrase cap so one wrong socket cannot tint the other chairs through a shared material.
  for(const cap of phraseCaps){
   const parts:{m:T.MeshStandardMaterial;color:number;emissive:number;intensity:number}[]=[];
   cap.traverse(o=>{
    if(!(o instanceof T.Mesh)||o.name.startsWith('Legend_')||o.name.startsWith('Key_'))return;
    const materials=Array.isArray(o.material)?o.material:[o.material];
    const replacements=materials.map(material=>{
     if(!(material instanceof T.MeshStandardMaterial))return material;
     const m=material.clone();
     parts.push({m,color:m.color.getHex(),emissive:m.emissive.getHex(),intensity:m.emissiveIntensity});
     return m;
    });
    if(Array.isArray(o.material))o.material=replacements;
    else if(replacements[0]!==o.material)o.material=replacements[0];
   });
   if(parts.length)capWhole.set(cap,parts);
  }
  // Aux power closet against the north wall. The HKU flip wall stands in the Building 5 lobby
  // (`b6FlipWall.ts`), so B4 asks the observed-room builder for the closet part only: building
  // the full room would allocate its 561 flip tiles and corridor shell for nothing.
  const fw=buildObservedFeatureRoom('flipWall',{parts:['closet']}),fwRoot=new T.Group();tag(fwRoot,'B4_service_wall');fwRoot.userData.authorKey='B4_flip_wall_and_closet';
  // What this builder call actually allocated, before the closet is lifted out of it. A discarded
  // full build leaves no trace in the scene graph, so the count is taken here, at the call.
  flipTilesBuilt=flipWallTiles(fw).length;
  fwRoot.position.fromArray(B4_LAYOUT.closetOrigin);g.add(fwRoot);
  const closet=requirePart(fw,'Aux_power_closet');closet.removeFromParent();fwRoot.add(closet);
  disposeAsset(fw,fwRoot);
  lever=requirePart(fwRoot,'Aux_breaker_lever') as T.Mesh;lever.material=(lever.material as T.MeshStandardMaterial).clone();
  // The service shutter: our own slab over the closet mouth, solid until CPU 01 lifts it.
  const S=B4_LAYOUT.shutter,sw=S.x1-S.x0,sh=S.top-S.bottom,sd=S.z1-S.z0;
  shutter=new T.Mesh(new T.BoxGeometry(sw,sh,sd),new T.MeshStandardMaterial({name:'B4 service shutter',color:0x8d979a,roughness:.55,metalness:.45}));
  tag(shutter,'opening-b4-service-shutter');shutter.position.set((S.x0+S.x1)/2,(S.top+S.bottom)/2,(S.z0+S.z1)/2);g.add(shutter);
  for(let k=0;k<9;k++){const rib=new T.Mesh(new T.BoxGeometry(.03,sh-.16,.04),shutter.material);rib.name='B4_service_shutter_rib';rib.position.set(-sw/2+.35+k*(sw-.7)/8,0,sd/2+.01);shutter.add(rib);}
  fwRoot.traverse(o=>{if(o instanceof T.Mesh)for(const m of [o.material].flat())if(m instanceof T.MeshStandardMaterial&&m.name==='Aux power green'&&!rackMaterials.includes(m))rackMaterials.push(m);});
  c.root().traverse(o=>{if(o instanceof T.Mesh)for(const m of [o.material].flat())if(m instanceof T.MeshStandardMaterial&&m.name===B4_RACK_LED&&!rackMaterials.includes(m))rackMaterials.push(m);});
  // The rack bodies glow faint green once the supercomputer is up, so the room reads as
  // powered from the door after its lights are removed (FU3, no real lights).
  c.root().traverse(o=>{if(o instanceof T.Mesh)for(const m of [o.material].flat())if(m instanceof T.MeshStandardMaterial&&m.name===B4_RACK_BODY&&!rackBodies.includes(m)){m.emissive.setHex(0x1f8a55);m.emissiveIntensity=0;rackBodies.push(m);}});
  // Ruling 39: the ceiling panels glow faintly once the supercomputer is powered.
  c.root().traverse(o=>{if(o instanceof T.Mesh)for(const m of [o.material].flat())if(m instanceof T.MeshStandardMaterial&&m.name===B4_CEILING&&!ceilingPanels.includes(m)){m.emissive.setHex(0xbfd8cc);m.emissiveIntensity=0;ceilingPanels.push(m);}});
  // Gold outlines around each station's interactable, shown when it is in reach.
  const goldLine=new T.LineBasicMaterial({color:GOLD,transparent:true,opacity:.9,depthTest:true});
  for(const s of Object.values(B4_STATIONS)){const b=s.box,pad=.04;
   const boxGeom=new T.BoxGeometry(b.x1-b.x0+pad,b.y1-b.y0+pad,b.z1-b.z0+pad);
   const line=new T.LineSegments(new T.EdgesGeometry(boxGeom),goldLine);boxGeom.dispose();tag(line,'B4_highlight_'+s.id);
   line.position.set((b.x0+b.x1)/2,(b.y0+b.y1)/2,(b.z0+b.z1)/2);line.visible=false;g.add(line);outlines.set(s.id,line);}
  g.updateMatrixWorld(true);c.root().add(g);
  return g;
 }
 /** Room lights exist only while the B4 chapter runs; each sphere stays inside the room. */
 function addLights(){
  if(lights||!group)return;lights=new T.Group();tag(lights,'B4_room_lights');
  for(const {p,d} of B4_LAYOUT.lights.emergency){const l=new T.PointLight(0xffc375,1,d,2);l.position.fromArray(p);lights.add(l);emergency.push(l);}
  work=new T.PointLight(0xfff1dc,0,B4_LAYOUT.lights.work.d,2);work.position.fromArray(B4_LAYOUT.lights.work.p);lights.add(work);
  rackLight=new T.PointLight(0x4dff9a,0,B4_LAYOUT.lights.rack.d,2);rackLight.position.fromArray(B4_LAYOUT.lights.rack.p);lights.add(rackLight);
  group.add(lights);lights.updateMatrixWorld(true);
 }
 function removeLights(){lights?.removeFromParent();lights=null;emergency.length=0;work=null;rackLight=null;}
 /**
  * Ruling 39: once the MacBook is connected and the chapter lights are gone, the room keeps a
  * dim powered state: two low lights whose range stays inside the room (no light leaks onto
  * the plaza), plus the emissive ceiling and racks driven by lightLevel.
  */
 function syncPowered(){
  const want=!!group&&!lights&&reached('b4_connect');
  if(want&&!powered){
   powered=new T.Group();tag(powered,'B4_powered_lights');
   for(const {p,d,color,intensity} of B4_LAYOUT.lights.powered){const l=new T.PointLight(color,intensity,d,2);l.position.fromArray(p);powered.add(l);}
   group!.add(powered);powered.updateMatrixWorld(true);
  }else if(!want&&powered){powered.removeFromParent();powered=null;}
 }

 /* ---------------- stage-driven scenery ---------------- */
 function applyStage(stage:CampaignStage){
  if(stage===seenStage)return;const first=seenStage===null;seenStage=stage;
  if(reached('b4_flip')){
   if(first||!keyboard.solved)recovery?.finish();
   keyboard={typed:B4_PHRASE,solved:true};paintCaps();
  }
  const w=world();if(w)setB4FlipPanel(w,!reached('b4_breaker'));
  // `b4_flip` is the automatic beat: CPU 01 has unlocked the service wall, it lifts, and the
  // stage advances on its own. Arming here covers both the live solve and a reload mid-beat;
  // a run restored at b4_breaker never re-arms (reached('b4_flip') is true but the stage is
  // not b4_flip), so a stale beat cannot emit flip_solved twice.
  if(stage==='b4_flip'&&!beatArmed){beatArmed=true;beat=SERVICE_BEAT;}
  if(!reached('b4_flip')){beatArmed=false;beat=0;}
  // After the MacBook connects the room stays lit until the player has walked out of B04.
  if(campaignChapterOf(stage)==='b4')addLights();else if(!playerInRoom())removeLights();
  // A run restored past the connect (reload, checkpoint) starts powered, without the fade-in.
  if(first&&reached('b4_connect'))lightLevel=1;
  syncPowered();
  // The supercomputer runs from the breaker on, also after a reload.
  humWanted=reached('b4_connect');
 }
 function paintCaps(){
  const wrong=new Set(recovery?.wrongLabels()??[]),solved=keyboard.solved;
  for(const [cap,m] of capGlow){
   const base=capBase.get(cap)??m.color.getHex();
   const bad=!!cap.userData.phrase&&wrong.has(String(cap.userData.label));
   if(solved){
    // The solved wall keeps its original amber caps; only the boot wave reads them.
    m.color.setHex(base);
    m.emissive.setHex(cap.userData.enter?0x4aa3ff:cap.userData.phrase?0xffb648:0x6dffb0);m.emissiveIntensity=.9;continue;
   }
   if(bad){m.color.setHex(BAD);m.emissive.setHex(BAD_GLOW);m.emissiveIntensity=1.25;continue;}
   m.color.setHex(base);
   // A correct letter keeps the same gold colour it had on the platform. Only a wrong
   // socket turns the whole chair red; taking it out restores this state.
   if(cap.userData.phrase){m.emissive.setHex(0xffb648);m.emissiveIntensity=1.1;}
   else if(cap===enterCap&&keyboard.typed===B4_PHRASE){m.emissive.setHex(0xffb648);m.emissiveIntensity=1.1;}
   else{m.emissive.setHex(0x000000);m.emissiveIntensity=0;}
  }
  for(const [cap,parts] of capWhole){
   const bad=!solved&&wrong.has(String(cap.userData.label));
   for(const part of parts){
    part.m.color.setHex(bad?BAD:part.color);
    part.m.emissive.setHex(bad?BAD_GLOW:part.emissive);
    part.m.emissiveIntensity=bad?1.25:part.intensity;
   }
  }
 }

 /* ---------------- puzzle actions (focus view and debug share them) ---------------- */
 /** Headless tests and reduced-motion players skip the keycap flights. */
 const instant=()=>!raf||typeof window==='undefined'||window.matchMedia('(prefers-reduced-motion: reduce)').matches;
 function press(key:string){
  if(chairs||step()!=='keyboard')return 'ignored';
  controls?.dismiss();
  if(key==='Enter'&&keyboard.typed===B4_PHRASE&&recovery?.flying){
   // Honour a fast Enter without cutting off the last key's landing.
   bootQueued=true;controls?.booting();return 'queued';
  }
  const r=pressKeyboard(keyboard,key);keyboard=r.state;
  if(r.result==='ignored')return r.result;
  controls?.update(keyboard.typed,r.result==='missing');
  if(r.result==='missing')return r.result;
  const id=ctx?.deviceId();
  if(r.result==='accepted'||r.result==='ready'){
   recovery?.collect(key.toUpperCase(),instant());
   if(recovery?.flying)controls?.moving();
   if(id)saveKeyboardProgress(id,[...keyboard.typed],false);
  }
  ctx?.sound?.('macbook_type',B4_STATIONS.keyboard.point);
  paintCaps();
  if(r.result==='solved'&&ctx){
   if(id)saveKeyboardProgress(id,[...keyboard.typed],true);
   ctx.sound?.('cc0_impact_metal_hit',B4_STATIONS.breaker.point);
   leaveFocus();
   chargeAge=0;
   if(typeof document!=='undefined'){
    charge=document.createElement('div');charge.className='relay-charge';charge.setAttribute('role','status');
    charge.innerHTML='<span>CPU 01</span> MacBook · charging<i></i>';
    (document.querySelector('.stage')??document.body).append(charge);
   }
   ctx.emit('keyboard_solved');
  }
  return r.result;
 }
 /** The service wall beat's single emit: only while the stage is still b4_flip. */
 function finishServiceWall(){
  if(!ctx||step()!=='flip')return false;
  const w=world();if(w)setB4FlipPanel(w,false);
  return ctx.emit('flip_solved');
 }
 function pull(){
  const r=pullBreaker(step());if(!r.ok||!ctx){if(r.reason)ctx?.notify(r.reason);return false;}
  ctx.sound?.('power_switch',B4_STATIONS.breaker.point);
  ctx.notify('Breaker closed. Backup power is up; the racks come online.');ctx.emit(r.event!);return true;
 }
 function connect(){
  if(!ctx)return false;
  const r=connectMacBook(step(),ctx.deviceId(),markRelayRestored);
  if(!r.ok){if(r.reason)ctx.notify(r.reason);return false;}
  ctx.sound?.('power_surge',B4_STATIONS.port.point);
  ctx.notify('MacBook paired with the B4 supercomputer.');ctx.emit(r.event!);return true;
 }
 /* ---------------- keyboard wall: walk, pick up, fit ---------------- */
 type KeyAction=
  |{kind:'pick';letter:string}
  |{kind:'insert';letter:string;socket:number}
  |{kind:'remove';letter:string;socket:number}
  |{kind:'boot'}
  |{kind:'none'};
 function nearestLoose(p:T.Vector3){
  if(!recovery)return null;
  let best:{label:string;distance:number}|null=null;
  for(const drop of recovery.drops){
   if(!recovery.loose(drop.label))continue;
   const distance=Math.hypot(p.x-drop.point.x,p.z-drop.point.z);
   if(distance<=PICK_REACH&&(!best||distance<best.distance))best={label:drop.label,distance};
  }
  return best;
 }
 function nearestSocket(sockets:readonly number[],p:T.Vector3){
  if(!recovery)return -1;
  let best=-1,bestD=Infinity;
  for(const index of sockets){const socket=recovery.sockets[index];if(!socket)continue;
   const distance=Math.hypot(p.x-socket.point.x,p.z-socket.point.z);
   if(distance<bestD){bestD=distance;best=index;}}
  return best;
 }
 function keyboardAction():KeyAction{
  if(!recovery||step()!=='keyboard')return {kind:'none'};
  const p=body();if(!p)return {kind:'none'};
  const wall=stationDistance(B4_STATIONS.keyboard,p.x,p.z)<=B4_REACH;
  // Once every letter is right, the wall can boot even while the last one seats.
  if(keyboard.typed===B4_PHRASE&&wall&&!recovery.heldLabel)return {kind:'boot'};
  if(recovery.flying)return {kind:'none'};
  const held=recovery.heldLabel;
  if(held){
   if(!wall)return {kind:'none'};
   const empty=recovery.emptySockets();if(!empty.length)return {kind:'none'};
   const socket=nearestSocket(empty,p);if(socket<0)return {kind:'none'};
   return {kind:'insert',letter:held,socket};
  }
  const loose=nearestLoose(p);
  const wrong=wall?recovery.wrongSockets():[];
  const wrongSocket=wrong.length?nearestSocket(wrong,p):-1;
  const wrongDistance=wrongSocket>=0?Math.hypot(p.x-recovery.sockets[wrongSocket].point.x,p.z-recovery.sockets[wrongSocket].point.z):Infinity;
  if(wrongSocket>=0&&wrongDistance<(loose?.distance??Infinity)){
   const letter=recovery.socketLabel(wrongSocket);if(letter)return {kind:'remove',letter,socket:wrongSocket};
  }
  if(loose)return {kind:'pick',letter:loose.label};
  return {kind:'none'};
 }
 /* ---------------- first-person focus ---------------- */
 function nearest(stage=ctx?.stage()):B4StationId|null{
  const s=step(stage),p=body();if(!ctx||!p||!s||s==='done'||s==='flip')return null;
  if(s==='keyboard'&&recovery){
   if(stationDistance(B4_STATIONS.keyboard,p.x,p.z)<=B4_REACH)return 'keyboard';
   if(nearestLoose(p))return 'keyboard';
   return null;
  }
  const id=STEP_STATION[s];return stationDistance(B4_STATIONS[id],p.x,p.z)<=B4_REACH?id:null;
 }
 function aim(point:readonly number[]){
  const p=body();if(!p)return;const dx=point[0]-p.x,dz=point[2]-p.z,dy=point[1]-(p.y+1.6);
  baseYaw=Math.atan2(-dx,-dz);basePitch=-Math.atan2(dy,Math.hypot(dx,dz));lookYaw=0;lookPitch=0;
 }
 function hint(text:string|null){
  if(typeof document==='undefined')return;
  // The hotbar and held-item label would cover the bottom rows of the puzzle: hidden while focused.
  const inv=document.getElementById('inventory-hud');if(inv)inv.style.visibility=text===null?'':'hidden';const el=document.querySelector<HTMLElement>('.stage-bottom > span');if(!el)return;
  if(text!==null){savedHint??=el.textContent;el.textContent=text;}else if(savedHint!==null){el.textContent=savedHint;savedHint=null;}
 }
 function enterFocus(id:'keyboard'){
  if(!ctx||focus||step()!=='keyboard')return;
  focus=id;aim(B4_STATIONS[id].point);
  // Square-on to the panel's centre, far enough back that the whole panel fits the view.
  framedAspect=0;
  // The wall owns the frame: the HUD collapses to one line, the minimap hides
  // and the vitals become one row (see opening.css `body[data-campaign-focus]`).
  if(typeof document!=='undefined')document.body.dataset.campaignFocus=id;
  ctx.openPanel('b4-focus');hint(FOCUS_HINT[id]);
  if(typeof document!=='undefined'){
   controls=createKeyboardPanel(press,leaveFocus,chairMode);
   controls.update(keyboard.typed);
  }
  if(!thoughtSeen&&controls&&!keyboard.typed){
   thoughtSeen=true;thought=5.8;
   controls.think(()=>{thought=0;});
  }
  applyFocus();startLoop();
 }
 /** The explorer puts the camera at the body's eye every frame; the focus view overrides it
  * afterwards (host.update runs after explorer.update) and asks the explorer to hide the view model. */
 function applyFocus(){
  if(!ctx||!focus)return;const cam=ctx.explorer.camera;
  if(cam.aspect!==framedAspect||cam.fov!==framedFov){
   // Frame the nearest tread too. Leave the bottom of the view free for
   // the controls, even on a portrait display.
   const frame=B4_FOCUS_FRAME[focus];
   const area={...frame.box,x0:B4_TIERS[0].x0,y0:-.25,y1:4.55};
   const pose=focusPose(area,cam.fov,cam.aspect,.35,frame.facing);
   focusEye.fromArray(pose.eye);focusTarget.fromArray(pose.target);

   // Include the loose stools on the near side of the plinth as well as the panel.
   focusEye.z=Math.min(OPENING.b4.z1-.75,Math.max(focusEye.z,frame.box.z1+8.45));
   focusEye.y+=.6;
   framedAspect=cam.aspect;framedFov=cam.fov;
  }
  cam.position.copy(seat?.seated?seat.eye:focusEye);cam.lookAt(focusTarget);
  if(seat&&!seat.seated)cam.rotateX(-.23);
  if(thought>0&&typeof window!=='undefined'&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches){
   // A small, slow glance down and back. Do not change the framing for a pointer pick.
   cam.rotateX(-.073*Math.sin(Math.PI*(1-thought/5.8)));
  }
  cam.rotateY(lookYaw);cam.rotateX(-lookPitch);cam.updateMatrixWorld();
  hideViewModel(true);
 }
 function leaveFocus(){
  if(!ctx||!focus)return;thought=0;seat?.restore();seat=undefined;chairs=false;lookYaw=lookPitch=0;focus=null;bootQueued=false;stopLoop();hint(null);downAt=null;controls?.remove();controls=undefined;
  if(typeof document!=='undefined')delete document.body.dataset.campaignFocus;
  ctx.closePanel();ctx.resume();
 }
 /** The focus view pauses the game and the host passes dt=0 while paused, so the focus view
  * animates caps, lights and the camera from its own frame loop. */
 function startLoop(){if(raf||typeof requestAnimationFrame==='undefined')return;let last=performance.now();
  const tick=()=>{if(!focus||!ctx){raf=0;return;}const now=performance.now();animate(Math.min(.1,(now-last)/1000));last=now;if(focus)raf=requestAnimationFrame(tick);};raf=requestAnimationFrame(tick);}
 function stopLoop(){if(raf&&typeof cancelAnimationFrame!=='undefined')cancelAnimationFrame(raf);raf=0;}
 /** Pointer to world: only the world canvas, never a HUD control on top of it. */
 function ndcOf(e:MouseEvent):T.Vector2|null{
  if(typeof document==='undefined')return null;
  const top=document.elementFromPoint(e.clientX,e.clientY);if(top&&top.closest('button,a,input,select,textarea,[role="button"],#inventory-hud'))return null;
  const canvas=(e.target as Element|null)?.closest?.('canvas')??document.elementsFromPoint(e.clientX,e.clientY).find((el):el is HTMLCanvasElement=>el instanceof HTMLCanvasElement&&el.getBoundingClientRect().width>=innerWidth*.5);if(!canvas)return null;
  const r=canvas.getBoundingClientRect();return ndc.set((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1);
 }
 function capAt(v:T.Vector2){
  if(!ctx)return null;ray.setFromCamera(v,ctx.explorer.camera);let o:T.Object3D|null=ray.intersectObjects(caps,true)[0]?.object??null;
  while(o&&!(o instanceof T.Group&&o.name.startsWith('Keycap_')))o=o.parent;return caps.find(c=>c===o)??null;
 }
 const onKey=(e:KeyboardEvent)=>{
  if(!focus||e.metaKey||e.ctrlKey||e.altKey||e.isComposing)return;
  const used=()=>{e.preventDefault();e.stopImmediatePropagation();};
  if(e.code==='Escape'||e.code===KEYS.interact){used();if(!e.repeat)leaveFocus();return;}
  if(e.code==='Tab')return;
  if(e.target instanceof HTMLButtonElement&&e.target.closest('.cds-keyboard')&&(e.key==='Enter'||e.code==='Space')){
   if(e.repeat)used();
   return;
  }
  if(e.code==='ArrowLeft'||e.code==='ArrowRight'){used();lookYaw=T.MathUtils.clamp(lookYaw+(e.code==='ArrowLeft'?.12:-.12),-.9,.9);return;}
  if(e.code==='ArrowUp'||e.code==='ArrowDown'){used();lookPitch=T.MathUtils.clamp(lookPitch+(e.code==='ArrowUp'?-.08:.08),-.5,.5);return;}
  // Inside the keyboard focus every other letter is a keycap (F is not in the phrase).
  if(e.repeat){used();return;}
  if(e.key==='Enter'||e.key==='Backspace'||e.key.length===1&&e.key!==' '){
   used();
   if(e.target instanceof HTMLButtonElement&&e.target.closest('.cds-keyboard'))e.target.blur();
   // Physical typing follows the socket order. Picking up a stool (or using
   // the accessible keypad) remains unordered and shares the same progress.
   const next=[...B4_PHRASE].find(key=>!keyboard.typed.includes(key));
   if(e.key==='Enter'||e.key.toUpperCase()===next)press(e.key);
  }
  else if(e.code==='Space'){used();controls?.dismiss();}
 };
 let downAt:{x:number;y:number}|null=null;
 const onDown=(e:PointerEvent)=>{if(!focus||e.button!==0||!ndcOf(e))return;downAt={x:e.clientX,y:e.clientY};};
 const onUp=(e:PointerEvent)=>{if(!focus)return;const click=downAt&&Math.hypot(e.clientX-downAt.x,e.clientY-downAt.y)<=6;downAt=null;if(!click)return;
  const v=ndcOf(e);if(!v)return;const cap=capAt(v);if(chairs){
   if(cap&&!seat){seat=borrowStool(cap);controls?.chairs(true,seat,keyboard.typed);}
   return;
  }
  if(cap?.userData.enter)press('Enter');else if(cap?.userData.phrase)press(String(cap.userData.label));
 };

 function objective(stage:CampaignStage):Objective|null{
  const s=b4StepOf(stage);if(!s||s==='done')return null;
  if(s==='flip')return{text:'Wait for the service wall to open',target:[...B4_STATIONS.breaker.point] as Objective['target']};
  const st=B4_STATIONS[STEP_STATION[s]],target=[...st.point] as Objective['target'];
  const go=(what:string)=>nearest(stage)!==null?'Press '+USE+' at the '+what:'Walk to the '+what;
  switch(s){
   case 'keyboard':{const n=keyboard.typed.length;
    if(focus==='keyboard')return{text:n===B4_PHRASE.length?'Press Enter to boot CPU 01':`Recover the gold keys (${n}/${B4_PHRASE.length})`,target};
    const action=keyboardAction();
    if(action.kind==='pick')return{text:`Press ${USE} to pick up ${action.letter}`,target};
    if(action.kind==='insert')return{text:`Press ${USE} to insert ${action.letter} into the empty socket`,target};
    if(action.kind==='remove')return{text:`Press ${USE} to take out the wrong letter`,target};
    if(action.kind==='boot')return{text:`Press ${USE} to boot CPU 01`,target};
    if(recovery?.flying)return{text:'Let the letter seat…',target};
    if(recovery?.heldLabel)return{text:`Carry ${recovery.heldLabel} to an empty socket in the Keyboard Wall`,target};
    if(recovery?.wrongSockets().length)return{text:`Walk up to a red letter and press ${USE} to take it out`,target};
    if(n===B4_PHRASE.length)return{text:`Walk to the Keyboard Wall and press ${USE} to boot CPU 01`,target};
    return{text:`Walk to a gold letter on the platform and press ${USE} to pick it up`,target};}
   case 'breaker':return{text:go('open closet')+' to pull the red breaker lever',target};
   case 'connect':return{text:go('supercomputer port')+' to plug in the MacBook',target};
  }
 }

 function animate(dt:number){
  if(!ctx||!group)return;
  followHeld(dt);refreshActionRing();
  const k=Math.min(1,dt*6),now=typeof performance!=='undefined'?performance.now():0;pulse=.5+.5*Math.sin(now*.006);
  // The service wall lifts once CPU 01 is online; the beat emits flip_solved when it lands.
  const wantShutter=reached('b4_flip')?B4_LAYOUT.shutterLift:0;
  shutterLift+=(wantShutter-shutterLift)*Math.min(1,dt*1.6);if(shutter)shutter.position.y=(B4_LAYOUT.shutter.top+B4_LAYOUT.shutter.bottom)/2+shutterLift;
  if(beat>0){beat-=dt;if(beat<=0){beat=0;finishServiceWall();}}
  if(doorOpen<.999){doorOpen+=(1-doorOpen)*Math.min(1,dt*3);if(doorOpen>.999)doorOpen=1;setB4DoorLeaves(leaves,doorOpen);}
  const pulled=reached('b4_connect');leverPull+=((pulled?1:0)-leverPull)*k;if(lever)lever.rotation.x=-.45+.9*leverPull;
  lightLevel+=((pulled?1:0)-lightLevel)*Math.min(1,dt*2.2);
  if(thought>0){thought=Math.max(0,thought-dt);if(!thought)controls?.dismiss();}
  chargeAge+=dt;
  if(charge){
   charge.style.setProperty('--flow',String(Math.min(1,chargeAge/2.4)));
   if(chargeAge>=3.1){charge.remove();charge=undefined;}
  }
  for(const {halo,material,label} of pools){
   halo.visible=step()==='keyboard'&&!!recovery?.loose(label);
   if(halo.visible)material.opacity=.27+.16*pulse;
  }
  const online=reached('b4_flip');
  for(const m of wash)m.emissiveIntensity=online?.3:.014;
  for(const [i,l] of emergency.entries()){
   const t=chargeAge-i*.27;
   const ignite=online?Math.min(1,Math.max(0,t*3)):0;
   const surge=t>0&&t<1.1?Math.sin(t*Math.PI/1.1):0;
   l.intensity=(.63+ignite*(13+surge*38))*(1-lightLevel);
  }
  if(work)work.intensity=.32+(online?10*Math.min(1,chargeAge):0)+48*lightLevel;
  if(rackLight)rackLight.intensity=24*lightLevel;
  if(keyboard.solved&&chargeAge<2.6){
   let i=0;
   for(const m of capGlow.values()){
    const wave=chargeAge*1.44-(i++/52);
    m.emissiveIntensity=.9+(wave>0&&wave<.7?2.1*Math.sin(Math.PI*wave/.7):0);
   }
  }
  for(const m of rackMaterials)m.emissiveIntensity=.12+1.85*lightLevel;
  for(const m of rackBodies)m.emissiveIntensity=.9*lightLevel;
  for(const m of ceilingPanels)m.emissiveIntensity=.14*lightLevel;
  if(seat&&!seat.ready){
   if(seat.update(dt))seat=undefined;
   if(!seat||seat.ready)controls?.chairs(true,seat,keyboard.typed);
  }
  if(recovery?.flying){
   recovery.update(dt);
   if(!recovery.flying)controls?.settled();
  }
  if(bootQueued&&!recovery?.flying){bootQueued=false;press('Enter');}
  if(focus){const g=ctx.explorer.game;const dyaw=Math.atan2(Math.sin(baseYaw-g.yaw),Math.cos(baseYaw-g.yaw));g.yaw+=dyaw*k;g.pitch+=(basePitch-g.pitch)*k;applyFocus();}
  updatePresence();
 }
 /** A picked-up letter stays in front of the view. The cap keeps its parent (the
  * wall row), so its local position is computed from the camera every frame. */
 function followHeld(dt:number){
  if(!recovery||!ctx||focus)return;
  const g=recovery.heldGroup;if(!g)return;
  const cam=ctx.explorer.camera,position=new T.Vector3(),rotation=new T.Quaternion();
  cam.getWorldPosition(position);cam.getWorldQuaternion(rotation);
  const forward=new T.Vector3(0,0,-1).applyQuaternion(rotation);
  const right=new T.Vector3(1,0,0).applyQuaternion(rotation);
  const up=new T.Vector3(0,1,0).applyQuaternion(rotation);
  const world=position.addScaledVector(forward,.62).addScaledVector(right,.30).addScaledVector(up,-.24);
  const local=recovery.row.worldToLocal(world),k=Math.min(1,Math.max(0,dt*12));
  g.position.lerp(local,k);
  const parent=new T.Quaternion();recovery.row.getWorldQuaternion(parent).invert();
  g.quaternion.slerp(parent.multiply(rotation),k);
  g.updateWorldMatrix(false,true);
 }
 /** The gold (or red, for a wrong letter) ring marks which wall socket F will use. */
 function refreshActionRing(){
  if(!selectionRing)return;
  if(!recovery||focus||step()!=='keyboard'||!ctx){selectionRing.visible=false;return;}
  const action=keyboardAction();
  if(action.kind!=='insert'&&action.kind!=='remove'){selectionRing.visible=false;return;}
  const point=recovery.sockets[action.socket]?.point;if(!point){selectionRing.visible=false;return;}
  selectionRing.visible=true;
  selectionRing.position.set(point.x,point.y,point.z+.10);
  (selectionRing.material as T.MeshBasicMaterial).color.setHex(action.kind==='insert'?GOLD:BAD_GLOW);
 }
 /** Gold highlight on the in-reach station, and the held MacBook hidden inside B4 and in focus. */
 /** The room's puzzle run owns `mus_puzzle`; before the lobby it hands the bed back. */
 function score(name:string|null){
  if(bed===(name??''))return;bed=name??'';
  if(name)ctx?.music?.(name,{loop:true});else ctx?.stopMusic?.();
 }
 function updatePresence(){
  const near=focus?null:nearest();
  for(const [id,line] of outlines){line.visible=id===near;if(line.visible)(line.material as T.LineBasicMaterial).opacity=.55+.4*pulse;}
  if(lever){const m=lever.material as T.MeshStandardMaterial;if(near==='breaker'){m.emissive.setHex(GOLD);m.emissiveIntensity=.35+.45*pulse;}else{m.emissive.setHex(0);m.emissiveIntensity=0;}}
  const p=body();hideViewModel(!!(focus||(p&&inRoom(p.x,p.z))));
  // The rack's room tone follows the player's distance through the page's one mixer, so the
  // player's mute, effects volume and pause all apply; the private <audio> element it
  // replaces honoured none of them (S-31). A missing mixer (headless) is simply silent.
  if(humWanted&&p){const r=B4_LAYOUT.lights.rack.p,d=Math.hypot(p.x-r[0],p.z-r[2]);liveMixer()?.live?.loopCue(HUM_LOOP,'supercomputer_hum','sfx',.3*T.MathUtils.clamp(1-d/35,0,1));}
  else liveMixer()?.live?.stopLoopCue(HUM_LOOP);
 }
 function detach(){
  leaveFocus();liveMixer()?.live?.stopLoopCue(HUM_LOOP,.1);
  charge?.remove();charge=undefined;chargeAge=Infinity;thoughtSeen=false;thought=0;pools.length=0;wash.length=0;
  if(bed)ctx?.stopMusic?.();
  bed='';
  if(typeof window!=='undefined'){window.removeEventListener('keydown',onKey,true);window.removeEventListener('pointerdown',onDown);window.removeEventListener('pointerup',onUp);}
  const w=world();if(w){w.setDoorOpen(B4_DOOR_OBSTACLE,false);setB4FlipPanel(w,false);}
  setB4DoorLeaves(leaves,0);leaves=[];hideViewModel(false);
  removeLights();powered?.removeFromParent();powered=null;
  if(group){group.removeFromParent();disposeAsset(group,ctx?.root());}
  appliedWorld=null;
  group=null;ctx=null;recovery=undefined;selectionRing=null;bootQueued=false;caps=[];phraseCaps=[];enterCap=null;capGlow.clear();capWhole.clear();capBase.clear();rackMaterials.length=0;
  // The shell's materials are shared with the opening world: only drop the glow, never the colour,
  // so a second chapter instance detaching cannot blank a room the first one still owns.
  for(const m of [...rackBodies,...ceilingPanels])m.emissiveIntensity=0;rackBodies.length=0;ceilingPanels.length=0;lightLevel=0;outlines.clear();seenStage=null;beat=0;beatArmed=false;shutter=null;lever=null;doorOpen=0;shutterLift=0;humWanted=false;flipTilesBuilt=0;keyboard=createKeyboardState();
 }
 // Exposed only through window.__CAMPUS.campaign, which main.ts creates in DEV/review builds.
 const debug={
  complete(){for(const e of EVENTS)ctx?.emit(e);return ctx?.stage();},
  state(){return{stage:ctx?.stage(),typed:keyboard.typed,solved:keyboard.solved,focus,near:nearest(),light:+lightLevel.toFixed(2),door:+doorOpen.toFixed(2),shutter:+shutterLift.toFixed(2),hum:humWanted,held:recovery?.heldLabel??null,wrong:recovery?.wrongSockets()??[],flying:recovery?.flying??false};},
  /** Read-only view of the keyboard wall glow, for the style check. */
  caps(){return [...capGlow].map(([cap,m])=>({label:cap.userData.label as string,phrase:!!cap.userData.phrase,enter:!!cap.userData.enter,emissive:m.emissive.getHex(),intensity:m.emissiveIntensity}));},
  keyboard(){return{held:recovery?.heldLabel??null,loose:recovery?.drops.filter(drop=>recovery!.loose(drop.label)).map(drop=>({label:drop.label,point:drop.point.toArray()}))??[],sockets:recovery?.sockets.map((socket,index)=>({index,label:socket.label,point:socket.point.toArray()}))??[],empty:recovery?.emptySockets()??[],wrong:recovery?.wrongSockets()??[]};},
  tint(label:string){const cap=phraseCaps.find(cap=>cap.userData.label===label);const parts=cap?capWhole.get(cap):undefined;return{parts:parts?.length??0,emissive:(parts??[]).map(part=>part.m.emissive.getHex()),color:(parts??[]).map(part=>part.m.color.getHex())};},
  /** D5: flip tiles the chapter's own build constructed. 0 = it asked for the closet part only. */
  flipTilesBuilt(){return flipTilesBuilt;},
  /** Same paths as the focus view: type keys, pull, connect. */
  type(text:string){for(const ch of text)press(ch);return keyboard.typed;},
  enter(){return press('Enter');},
  /** Force the automatic service-wall beat's emit (the stage must still be b4_flip). */
  flipAll(){finishServiceWall();return ctx?.stage();},
  pull,connect,
  focus(id:'keyboard'){enterFocus(id);return focus;},
  leave(){leaveFocus();return focus;},
  stations(){return B4_STATIONS;},
 };

 return{
  id:'b4',entry:B4_ENTRY,approach:[[58,OPENING.handoff[2]],[58,B4_ENTRY.point[2]]],
  attach(c){
   ctx=c;group=build(c);leaves=findB4DoorLeaves(c.root());
   const device=c.deviceId();
   keyboard=createKeyboardState(device?readKeyboardProgress(device).seated:[]);
   recovery=keyboardRecovery(phraseCaps,keyboard.typed);
   for(const {label,point} of recovery.drops){
    const material=new T.MeshBasicMaterial({color:0xffbd55,transparent:true,opacity:.32,depthWrite:false,side:T.DoubleSide});
    const halo=new T.Mesh(new T.RingGeometry(.299,.339,36),material);
    halo.name='B4_stool_beacon_'+label;halo.position.set(point.x,B4_TIERS[0].top+.011,point.z);
    halo.rotation.x=-Math.PI/2;halo.visible=false;group!.add(halo);pools.push({label,halo,material});
   }
   // The ring marks the socket the held letter will enter (or the wrong one F will pull out).
   const ringMaterial=new T.MeshBasicMaterial({color:GOLD,transparent:true,opacity:.9,depthWrite:false,side:T.DoubleSide});
   selectionRing=new T.Mesh(new T.RingGeometry(.18,.21,28),ringMaterial);
   selectionRing.name='B4_keyboard_target';selectionRing.visible=false;group!.add(selectionRing);
   // The entrance doors unlock when the campaign reaches B4 (the leaves slide in animate()).
   const w=world();if(w){appliedWorld=w;w.setDoorOpen(B4_DOOR_OBSTACLE,true);}
   if(typeof window!=='undefined'){window.addEventListener('keydown',onKey,true);window.addEventListener('pointerdown',onDown);window.addEventListener('pointerup',onUp);}
   applyStage(c.stage());
   paintCaps();
  },
  update(dt){
   if(!ctx||!group)return;
   if(focus&&!ctx.explorer.game.panel)leaveFocus();
   const w=world();
   if(w&&w!==appliedWorld){
    appliedWorld=w;w.setDoorOpen(B4_DOOR_OBSTACLE,true);setB4FlipPanel(w,!reached('b4_breaker'));
    leaves=findB4DoorLeaves(ctx.root());setB4DoorLeaves(leaves,doorOpen);
   }
   applyStage(ctx.stage());
   score(campaignChapterOf(ctx.stage())==='b4'&&ctx.stage()!=='b4_enter'?'mus_puzzle':null);
   if(lights&&campaignChapterOf(ctx.stage())!=='b4'&&!playerInRoom()){removeLights();syncPowered();}
   if(!raf)animate(dt);
   applyFocus();
  },
  playOptions(){
   const station=nearest();
   const s=step();
   let stand=s&&s!=='done'&&s!=='flip'?B4_STATIONS[STEP_STATION[s]].stand:null;
   if(stand&&body())stand=loungeWaypoint(body()!,s==='keyboard'?'keyboard':'service',stand);
   const loose=[...LOOSE_KEYS].filter(k=>!keyboard.typed.includes(k));
   const interactions=station==='keyboard'?(loose.length?loose.map(k=>'key_'+k):['key_Enter'])
    :station==='breaker'?['pull_breaker']:station==='port'?['pair_mac']:[];
   return {interactions,mechanic:{station,stand,reach:B4_REACH,loose,recovered:keyboard.typed.length,held:recovery?.heldLabel??null,wrong:recovery?.wrongSockets()??[]}};
  },
  playAction(id){
   if(focus)return false;
   const station=nearest();
   if(station==='breaker'&&id==='pull_breaker')return pull();
   if(station==='port'&&id==='pair_mac')return connect();
   if(station!=='keyboard'||!/^key_([A-Z]|Enter)$/.test(id))return false;
   const key=id.slice(4);
   if(key!=='Enter'&&(!LOOSE_KEYS.includes(key)||keyboard.typed.includes(key)))return false;
   return ['accepted','ready','solved','queued'].includes(press(key));
  },
  interact(){
   if(!ctx||focus)return false;
   if(step()==='flip'){ctx.notify('The service wall is lifting.');return true;}
   if(step()==='keyboard'&&recovery){
    const action=keyboardAction();
    if(action.kind==='pick'){
     if(!recovery.pick(action.letter))return false;
     paintCaps();ctx.sound?.('ui_confirm',B4_STATIONS.keyboard.point);return true;
    }
    if(action.kind==='insert'){
     // The same keycap logic as the keypad: the letter is already in hand, only the socket is new.
     if(action.letter===B4_PHRASE[action.socket])return ['accepted','ready','solved','queued'].includes(press(action.letter));
     if(!recovery.insertWrong(action.letter,action.socket,instant()))return false;
     paintCaps();ctx.sound?.('ui_error',B4_STATIONS.keyboard.point);
     ctx.notify('Wrong socket · the whole letter chair turns red. Press '+USE+' to take it out.');return true;
    }
    if(action.kind==='remove'){
     if(!recovery.remove(action.letter,instant()))return false;
     paintCaps();ctx.sound?.('ui_cancel',B4_STATIONS.keyboard.point);
     ctx.notify('Letter taken out · colour restored.');return true;
    }
    if(action.kind==='boot')return ['solved','queued'].includes(press('Enter'));
    if(recovery.flying){ctx.notify('Let the letter seat first.');return true;}
    if(recovery.heldLabel){ctx.notify('Carry '+recovery.heldLabel+' to an empty socket in the Keyboard Wall.');return true;}
    if(recovery.wrongSockets().length){ctx.notify('Walk up to the red letter and press '+USE+' to take it out.');return true;}
    ctx.notify('Pick up a gold letter from the platform, then fit it to an empty socket.');return true;
   }
   const id=nearest();
   if(!id){const s=step();if(s&&s!=='done'&&s!=='flip'){ctx.notify('Walk up to the '+B4_STATIONS[STEP_STATION[s]].label+' and press '+USE+'.');return true;}return false;}
   return id==='breaker'?pull():connect();
  },
  objective,
  detach,
  debug,
 };
}
