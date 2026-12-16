import * as T from 'three';
import {setText} from '../ui/dom';
import type {createExplorer} from '../exploration/controller';
import {createStaffVoice,STAFF_INTRO_TIMING} from './voice';
import {LAWN_SOUNDS,HALL_SOUNDS} from '../gameplay/storyAudio';
import {CampusAudio} from '../gameplay/audio';
import {DEFAULT_SETTINGS,type Settings} from '../gameplay/save';
import type {Outcome} from '../gameplay/survey';
import type {OpeningModal,OpeningSave,OpeningState,OpeningEvent,OpeningView,OpeningCinema} from './contracts';
import {createOpeningState,reduceOpening} from './state';
import {OPENING_SAVE_KEY,captureOpeningSave,parseOpeningSave} from './persistence';
import {campaignRespawn,applyCheckpointThreat,checkpointState,checkpointPose,checkpointCampaign,normaliseChapter1World,openingCheckpoint,routeYaw,CHECKPOINT_LABELS,type OpeningCheckpoint} from './checkpoint';
import {LAWN_APPROACH} from '../campaign/lawnChapter';
import {createOpeningRuntime,damageOpeningHearts,healOpeningHearts,syncRuntimeWithStory,OPENING_RESPAWN_GRACE_SECONDS,OPENING_MAX_HEARTS,type OpeningRuntime} from './runtime';
import {loadWorldThreat,sealWorld,resetWorldThreat,tryPurgeWorld,markLionDefeated,markPowerCut,markLocalModelCleared,cloneWorldThreat,type WorldThreat} from '../gameplay/worldThreat';
import {createThreatRefresh} from './threatRefresh';
import {OPENING as O,B4_LIFT as L,OPENING_WORLD_REVISION,atDinnerReturn,dinnerChairPlaces} from './spatialLayout';
import {createOfficeEscort} from './officeEscort';
import {atOfficeExit,ESCORT_BAY} from './officeEscortPlan';
import {B4_OFFICE,officeDebug,officeDoorOffered,openOfficeDoor,resetOffice,setOfficeArmed,setOfficeCue} from './b4Office';
import {LIFT,CABIN_KEYS,aboardLift,callLift,dockedLift,liftFloorNumber,liftRemainingSeconds,resetLift,selectedLiftFloor,selectLiftFloor,type LiftCall} from './lift';
import {setCrowdGait} from '../gameplay/crowdGait';
import {createStudentCrowd,crowdVariants} from '../gameplay/studentCrowd';
import {createCrowdDirector} from './crowdDirector';
import {createHallRouter,crowdArrivals,dinnerTables,crowdWorld} from './crowdArrivals';
import {getGraphicsQuality} from '../viewer/graphicsQuality';
import {createOpeningFleet} from './robots';
import {GRAB_ATTEMPT_SECONDS,gradeGrabRelease,grabWindow,type GrabInput} from './grabTiming';
import {KNOCKDOWN_SECONDS,TERMINAL_FALL_SECONDS} from '../exploration/knockdown';
import {createOpeningRobotDogs} from './robotDogs';
import {createOpeningNPCs,OPENING_CAST} from './npcs';
import {STUDENT_BODY,type ActorBodyGroup} from '../exploration/actorBodies';
import type {Navigation} from '../exploration/navigation';
import {createInvitation} from './letter';
import {socialSeats,approachHall} from './socialWalk';
import {createB6FlipWall} from './b6FlipWall';
import {createOpeningUI} from './ui';
import {drawOpeningMap} from './map';
import type {CampaignHost} from '../campaign/host';
import {openingRoutes,projectGuide} from '../campaign/route';
import {BEATS} from '../campaign/story';
import {fleetStandsDown} from '../campaign/state';
import {relayRestored} from './backupRelay';
import {createHeartsChannel} from './heartsChannel';
import {routeInteract} from './interactRoute';
import type {createOpeningWorld} from './world';
import type {OpeningAtmosphere} from './atmosphere';
import {STAFF_DIALOGUE} from '../../content/voice/staff-dialogue';

type ComputerPage='map'|'tasks'|'agent';

const objectives:Record<OpeningState['stage'],[string,string]>={
 crowd:['Join the students on the plaza','High Table Dinner starts in four minutes.'],
 to_b5:['Walk to the High Table Dinner · Building 5','Building 5 · Ground floor. Follow the crowd; turn right after entering.'],
 to_b6:['Collect the presentation MacBook · Building 6 · 5F principal\'s office.','Inside Building 6, turn left. Look at the wall button and press F, then select 5F inside the car.'],
 return_b5:['Return the MacBook','Bring the presentation laptop back to the coordinator in Building 5.'],
 incident:['Open the MacBook','The dining hall is empty. Press C to open the local agent.'],
 to_b4:['Reach emergency control','Go to the main entrance of Building 4. Avoid the security robots.'],
 complete:['Building 4 reached','Opening complete. Keep the MacBook for the next section.'],
};

const STAFF_LINES=STAFF_DIALOGUE.intro;
const STAFF_START_TIMEOUT=2.5;
const STAFF_FALLBACK_DONE=STAFF_INTRO_TIMING.total+0.8;
const STAFF_SKIP_DISTANCE=10;

export function createOpeningExperience(
 scene:T.Scene,
 explorer:ReturnType<typeof createExplorer>,
 notify:(message:string)=>void,
 getWorld:()=>ReturnType<typeof createOpeningWorld>|undefined,
 getAtmosphere?:()=>OpeningAtmosphere|undefined,
 /** The one-world campaign that takes over once the story reaches `complete`. */
 getCampaign?:()=>CampaignHost|undefined,
){
 const g=explorer.game,stage=document.querySelector<HTMLElement>('.stage')!;
 let story=createOpeningState(),runtime=createOpeningRuntime(),settings:Settings={...DEFAULT_SETTINGS,fov:64,music:.2},modal:OpeningModal=null,computerPage:ComputerPage='tasks';
 /** Bumped when open() shows a dialog that was not already up (a reopen after a close counts): the UI keys its dialog on it. */
 let modalSerial=0;
 let worldThreat:WorldThreat=loadWorldThreat();
 const refreshThreat=createThreatRefresh(1);
 let saveMessage='Progress saves on this device.',saveTick=0,announcePending=false,protectedSave=false,ownsSave=false,storageOkay=true,lastSave=0,stamp='',disposed=false,failed=false,scanClock=0,wasPaused=true;
 let warmedStage:string|undefined;
 let pendingCampaignPose=false;
 let incidentClock=0,disturbancePlayed=false,incidentQueued=false,heartbeatClock=0,chaseCueClock=0,respawnGrace=0,hitGrace=0,compatBeforePanel=false;
 let grabbed:{id:string;elapsed:number;start:number;end:number;input:GrabInput|null;pressedAt:number}|null=null;
 let reachingRobot:string|null=null,grabAttempt=0,terminalFall=0;
 /** True when Settings was opened from the pause card: closing it must return to the card (S-03). */
 let settingsFromPause=false;
 /** Distance walked since the last spawn; the phone buzzes after a few steps. */
 let walked=0,lastWalkX=0,lastWalkZ=0;
 /** A restored save at `complete`: the completion dialog is decided on the next frame, once the campaign host has loaded. */
 let completePending=false;
 let subtitleText='',subtitleSeconds=0,titleText='',titleSubtitle='',titleSeconds=0;
 /** True while a replayed prologue owns the screen: the intro must show the opening it
  * retells (plaza crowd, prologue score, no robots), not the state of a later stage. */
 let wasPrologueActive=false;
 let staffTalkStarted=false,staffTalkDone=false,staffTalkClock=0,staffTalkLine=0,staffVoiceStarted=false,acceptVoicePlayed=false,acceptVoiceBusy=false,repeatVoiceBusy=false,toastCuePlayed=false;
 let fleet=createOpeningFleet(explorer.world),dogs=createOpeningRobotDogs(explorer.world);scene.add(fleet.root,dogs.root);
 let dogWarning=false;
 let officeExitArmed=false;
 const escort=createOfficeEscort(scene,()=>fleet.units[0]?.root.getObjectByName('opening-security-robot-rig'),beat=>{
  const E=ESCORT_BAY,at=new T.Vector3(E.doorX,E.floor+1.4,E.z0);
  if(beat==='opened'){
   audio.story?.cue('sfx_glitch_burst',undefined,true);
   audio.story?.cue('bus_door');showSubtitle('Metal footsteps. · Security Service Bay',1.7);
  }else if(beat==='order'){
   audio.story?.cue('robot_lockon',at);showSubtitle('SECURITY — Step away from the office. With us.',2.15);
  }else if(beat==='moving'){
   showSubtitle('STUDENT — Where are you taking us?',2);
  }else{
   audio.story?.cue('bus_door');
   runtime={...runtime,office_escort_seen:true};persist(true);
   showSubtitle('The service door locks. Get back to the High Table.',2.4);
  }
 });
 let invitation:ReturnType<typeof createInvitation>|undefined;
 const npcs=createOpeningNPCs();scene.add(npcs.root);
 /* ---------------------------------------------------------------- */
 /* Plaza crowd: the existing student system, walking to Building 5.  */
 /* The opening no longer starts on the shuttle; it starts inside the  */
 /* crowd that watched the Magic Hour light show. Low quality halves  */
 /* the crowd, the geometry stays the shared instanced system.         */
 /* ---------------------------------------------------------------- */
 const crowdCount=getGraphicsQuality()==='low'?28:52;
 // The tick-free world does not touch the lift or office simulation.
 const crowdGround=crowdWorld(()=>explorer.world);
 const crowdSeats=socialSeats(crowdGround,crowdCount);
 const crowd=createStudentCrowd(crowdSeats,crowdVariants(crowdSeats.length));scene.add(crowd.root);
 /** One place per student in the B5 hall, found with the game's own collision (`crowdArrivals.ts`). */
 const crowdChairs=dinnerChairPlaces();
 const occupiedCast=npcs.root.children.map(actor=>({x:actor.position.x,z:actor.position.z,half:.45}));
 const crowdPlaces=crowdArrivals(crowdSeats.length,crowdGround,dinnerTables(explorer.world),crowdChairs.concat(occupiedCast));
 /* The way in from the lobby point is a route around the tables, not a straight line: the
  * straight line crossed a dinner table for 41 of the 52 (review D2). One grid and one search
  * for all 52 places; `createHallRouter` in `crowdArrivals.ts`. */
 const crowdHallRoute=createHallRouter(crowdGround,crowdChairs);
 const crowdRoutes=crowdSeats.map((_,index)=>{
  const path=approachHall(index),last=path[path.length-1];
  return path.concat(crowdHallRoute(last.x,last.z,crowdPlaces[index]).map(([x,z])=>({x,z})));
 });
 /* The shipped crowd state machine (`crowdDirector.ts`), the same code `check-opening-crowd-gate.ts`
 * runs. It owns the stage gate, the walking latch, the per-checkpoint restore and the bake
 * decision; this file only renders what it says. */
 const crowdDirector=createCrowdDirector({
  seats:crowdSeats,
  routes:crowdRoutes,
  startTarget:()=>0,
  floorAt:(x,z)=>crowdGround.support(x,z,4),
  sidestepAt:(x,y,z)=>!crowdGround.blocked(x,z,y+.15,.24),
  settleAt:(x,y,z)=>x>62.5&&x<80&&z<-58&&z>-78.2&&y<.4,
 });
 let actorWorld:Navigation|undefined,peopleBodies:ActorBodyGroup|undefined,plazaBodies:ActorBodyGroup|undefined,escortBodies:ActorBodyGroup|undefined,dogBodies:ActorBodyGroup|undefined;
 function syncActorBodies(visible:boolean){
  if(actorWorld!==explorer.world){
   removeActorBodies();actorWorld=explorer.world;
   const actors=actorWorld.actorBodies;
   peopleBodies=actors.add(OPENING_CAST.length,i=>'dinner-cast:'+OPENING_CAST[i].appearance.id);
   plazaBodies=actors.add(crowdSeats.length,i=>'opening-plaza-student-'+i);
   escortBodies=actors.add(4,i=>i<2?'office-escort-student-'+i:'office-escort-guard-'+(i-2));
   dogBodies=actors.add(dogs.count,i=>'opening-robot-dog-'+i);
  }
  npcs.syncBodies(peopleBodies!.bodies,visible);
  const students=crowdDirector.students,shown=visible&&crowd.root.visible;
  for(let i=0;i<students.length;i++){
   const s=students[i],b=plazaBodies!.bodies[i];
   b.x=s.x;b.y=s.y;b.z=s.z;b.radius=STUDENT_BODY.radius*s.scale;b.height=STUDENT_BODY.height*s.scale;b.visible=shown;
  }
  if(escortBodies)escort.syncBodies(escortBodies.bodies,visible);
  if(dogBodies)dogs.syncBodies(dogBodies.bodies,visible);
 }
 function removeActorBodies(){
  peopleBodies?.remove();plazaBodies?.remove();escortBodies?.remove();dogBodies?.remove();actorWorld=undefined;
 }
 const crowdMatrix=new T.Matrix4(),crowdQuat=new T.Quaternion(),crowdUp=new T.Vector3(0,1,0),crowdPos=new T.Vector3(),crowdScale=new T.Vector3();
 for(const mesh of crowd.meshes)mesh.frustumCulled=false;
 /**
  * Put the students where a run at `stage` finds them, without replaying the walk: standing on
  * the plaza at `crowd`, arrived in the hall at every later stage (`crowdRestoredAt`).
  */
 function resetCrowd(stage:string){
  crowdDirector.reset(stage);
  updateCrowd(0);
 }
 function updateCrowd(dt:number){
  const {shown,bake}=crowdDirector.frame(story.stage,dt,g.body.position,(from,x,y,z,radius,height)=>
   !explorer.world.actorBodies?.hit(from,x,y,z,radius,height,undefined,'opening-plaza-student-'));
  crowd.root.visible=shown;
  if(!bake)return;
  const students=crowdDirector.students;
  for(const mesh of crowd.meshes){
   const indices=mesh.userData.studentIndices as number[]|undefined;
   if(!indices)continue;
   for(let instance=0;instance<indices.length;instance++){
    // An arrived student is a guest now and stays on screen at their place. This used to
    // collapse them to scale 0 at y -200, which deleted the whole crowd in the room the
    // player was walking into. They are not statues either: a slow breath and a small
    // turn keep a room of 52 standing people from reading as mannequins (owner,
    // 2026-11-25: "那些学生目前看上去有点呆呆的").
    const s=students[indices[instance]!];
    if(!s){crowdPos.set(0,-200,0);crowdQuat.identity();crowdScale.setScalar(0);}
    else{
     const idle=performance.now()/1000;
     crowdPos.set(s.x,s.y,s.z);
     crowdQuat.setFromAxisAngle(crowdUp,s.yaw+(s.done?Math.sin(idle*.55+s.phase*1.9)*.045:0));
     crowdScale.setScalar(s.scale);
    }
    crowdMatrix.compose(crowdPos,crowdQuat,crowdScale);
    mesh.setMatrixAt(instance,crowdMatrix);
    setCrowdGait(mesh,instance,s?.phase??0,s?.blend??0);
   }
   mesh.instanceMatrix.needsUpdate=true;
   mesh.geometry.getAttribute('crowdGait').needsUpdate=true;
  }
 }
 updateCrowd(0);
 // The HKU flip wall in the Building 5 lobby: ambient scenery, no campaign state, no key.
 const flipWall=createB6FlipWall();scene.add(flipWall.root);const audio=new CampusAudio(settings);audio.enableStory();const voice=createStaffVoice(audio);
 // Task E's beats play through the game's own mixer; the office module never owns an AudioContext.
 setOfficeCue((name,position)=>audio.story?.cue(name,position?new T.Vector3(position[0],position[1],position[2]):undefined));
 const notifyBase=notify;notify=(message)=>{audio.story?.ui('notify');notifyBase(message);};
 let checkpointInURL=false;
 const writerToken=crypto.randomUUID(),writerKey=OPENING_SAVE_KEY+'.writer',events=new AbortController();
 let robotState='patrol',robotWarning=0;
 const atmo=()=>getAtmosphere?.();
 function showSubtitle(text:string,seconds:number){subtitleText=text;subtitleSeconds=seconds;}
 function showTitle(title:string,subtitle:string,seconds:number){if(campaign())return;titleText=title;titleSubtitle=subtitle;titleSeconds=seconds;}

 function staffLineFor(clock:number){
  return clock>=STAFF_INTRO_TIMING.starts[2]?2:clock>=STAFF_INTRO_TIMING.starts[1]?1:0;
 }
 function staffVoicePosition(){return modal==='staff'?null:npcs.staffPosition();}
 function startStaffIntro(force=false){
  if(staffTalkStarted&&!force)return;
  staffTalkStarted=true;staffTalkDone=false;staffTalkClock=0;staffTalkLine=0;staffVoiceStarted=false;
  npcs.startStaffTalk(g.body.position);
  // The first greeting used to play over an arbitrary view of a wall. A single
  // eyeline cut puts the coordinator in shot without locking the mouse.
  if(!force&&!g.armed&&!g.owner){
   const to=npcs.staffPosition().sub(g.body.position);
   g.yaw=Math.atan2(-to.x,-to.z);g.pitch=.085;
  }
  // The High Table Dinner's toast. It plays once, under the coordinator's speech,
  // on the story bus; the cue ships with the game but never with the first click,
  // so it is fetched here, the one moment it can be heard.
  if(!toastCuePlayed){
   toastCuePlayed=true;
   void audio.loadAudioNames(['mus_dinner_toast']).then(()=>audio.story?.cue('mus_dinner_toast'));
  }
  void voice.playIntro({
   eligible:()=>!failed&&(modal==='staff'||(staffTalkStarted&&!staffTalkDone)),
   position:staffVoicePosition,
   onItem:(index)=>{staffTalkLine=index;},
   onStart:()=>{staffVoiceStarted=true;staffTalkClock=0;staffTalkLine=0;},
   onError:()=>{staffVoiceStarted=true;staffTalkClock=0;staffTalkLine=0;},
   onDone:()=>{if(modal==='staff')staffTalkDone=true;else completeStaffIntro();},
  });
 }
 function playAcceptanceVoices(){
  if(acceptVoicePlayed||acceptVoiceBusy)return;
  acceptVoiceBusy=true;
  void voice.playAcceptance({
   eligible:()=>!failed&&story.stage==='to_b6'&&!g.panel,
   position:(_item,index)=>index===0?null:staffVoicePosition(),
   onItem:(index,item,duration)=>showSubtitle(`${index===0?'YOU':'COORDINATOR'} — ${item.text}`,duration+.35),
   onError:()=>{showSubtitle(`YOU — ${STAFF_DIALOGUE.playerAccept}`,1.8);window.setTimeout(()=>showSubtitle(`COORDINATOR — ${STAFF_DIALOGUE.thanks}`,3.6),1900);},
  }).then(ok=>{if(ok)acceptVoicePlayed=true;}).finally(()=>{acceptVoiceBusy=false;});
 }
 /** The alert card: the invader speaks first, then the local AI answers. */
 function playAlertVoices(){
  void voice.playAlert({
   onItem:(_index,item,duration)=>showSubtitle(`${item.id==='external-ai'?'INVADER':'LOCAL AI'} — ${item.text}`,duration+.4),
   onError:()=>{},
  });
 }
 function completeStaffIntro(){
  if(staffTalkDone)return;
  staffTalkDone=true;
  if(!transition('accept_errand'))return;
  showTitle('OBJECTIVE UPDATED','Building 6 · PRINCIPAL\'S OFFICE',1.25);
  // Let the objective banner clear before the acceptance line so its subtitle is not covered.
  window.setTimeout(()=>{if(!disposed&&story.stage==='to_b6'&&!failed&&!g.panel)playAcceptanceVoices();},1300);
  notify('MacBook: Building 6 · 5F principal\'s office.');
 }

 function applySettings(){explorer.setSensitivity(settings.sensitivity);explorer.setComfort(settings.fov,settings.bob);audio.apply(settings);}
 function pose(position:readonly number[],yaw=0){clearRobotHold();terminalFall=0;explorer.clearImpact();g.body.position.fromArray([...position]);g.body.velocity.set(0,0,0);g.body.grounded=true;g.yaw=yaw;g.pitch=0;walked=0;lastWalkX=position[0];lastWalkZ=position[2];}
 function safePose(){
  if(story.stage==='crowd'||story.stage==='to_b5')pose(O.handoff,story.stage==='crowd'?2.46:0);
  // Both errand stages live at Building 6 now: its entrance landing outside the
  // doors is the way in and the way out (owner ruling 2026-11-27).
  else if(story.stage==='to_b6')pose(O.checkpoints.b6,0);
  else if(story.stage==='return_b5')pose(O.checkpoints.b6,0);
  else if(story.stage==='complete'){
   const stage=campaign()?.stage();
   const id=stage&&campaignRespawn(stage);
   if(id)placeAtCheckpoint(id);else pose(O.handoff,0);
  }
  else pose(O.checkpoints.b5safe,0);
 }
 /** The letter's single Yes: accept the Student Ambassador role, start the walk and
  * hand control back in the same click, so pointer lock keeps its user gesture. */
 function invitationReady(){
  return story.stage==='crowd'&&!story.invitation_read&&!modal&&!document.body.classList.contains('prologue-active');
 }
 function acceptInvitation(){
  if(story.invitation_read){close();return;}
  transition('read_invitation');
  transition('exit_bus');
  showSubtitle('Welcome, Ambassador.',3.2);
  notify('Welcome, Ambassador.');
  if(modal==='invitation')close();
 }
 function validPose(s:OpeningSave){const [x,y,z]=s.position,w=explorer.world,h=w.support(x,z,y+.24);return s.worldRevision===OPENING_WORLD_REVISION&&h!==null&&Math.abs(h-y)<.3&&!w.blocked(x,z,h+.003)&&[[.18,0],[-.18,0],[0,.18],[0,-.18]].every(([dx,dz])=>{const n=w.support(x+dx,z+dz,h);return n!==null&&Math.abs(n-h)<.3;});}
 /** A save written before the errand moved to Building 6 can put the player inside
  * CDS-1 — including its former 5F office — with the MacBook now 80 m away in the middle
  * building. Such a pose carries the current world revision, so `validPose` alone would keep
  * it; the errand stages belong at Building 6's entrance landing. */
 function staleErrandPose(s:OpeningSave){const [x,,z]=s.position;return (story.stage==='to_b6'||story.stage==='return_b5')&&x>=O.b4.x0-1&&x<=O.b4.x1+1&&z>=O.b4.z0-1&&z<=O.b4.z1+1;}
 function restore(s:OpeningSave){
  explorer.pause('opening_load');story=structuredClone(s.story);
  // A shuttle-era save that already carried the invitation is the same beat as
  // "answered the phone and started walking": advance it, never wipe it.
  if(story.stage==='crowd'&&story.invitation_read)story=reduceOpening(story,'exit_bus');
  runtime=syncRuntimeWithStory(s.runtime??createOpeningRuntime(),story);settings={...s.settings};
  // The world state is authoritative: a sealed campus stays dark even when an
  // older opening save predates the flag, and a purged campus never re-seals.
  worldThreat=loadWorldThreat();
  if(worldThreat.phase==='sealed')runtime={...runtime,curtain_deployed:true};
  else if(worldThreat.phase==='purged')runtime={...runtime,curtain_deployed:false};
  g.inventory.slots.splice(0,36,...s.slots.map(i=>i?{...i}:null));g.inventory.selectedHotbar=s.selectedHotbar;g.inventory.revision++;g.view=s.view;modal=null;g.closePanel();failed=runtime.hearts<=0;hitGrace=0;respawnGrace=OPENING_RESPAWN_GRACE_SECONDS;
  // The coordinator's briefing belongs to the errand stage that triggered it. A later
  // stage only exists because the player already heard it, so a reload must not re-arm
  // the subtitle line and the "talk to the coordinator" objective (S-06) — the same
  // derivation `startAtCheckpoint` makes.
  staffTalkStarted=false;staffTalkDone=story.stage!=='crowd'&&story.stage!=='to_b5';staffTalkClock=0;staffTalkLine=0;staffVoiceStarted=false;acceptVoicePlayed=false;acceptVoiceBusy=false;repeatVoiceBusy=false;npcs.reset();fleet.reset();dogs.reset();dogWarning=false;resetCrowd(story.stage);
  // On first load the host is created *after* the opening. An invalid pose
  // needs its chapter's safe point, not the Chapter 1 fallback at B4.
  pendingCampaignPose=false;
  if(validPose(s)&&!staleErrandPose(s)&&story.stage!=='incident'&&story.stage!=='to_b4')pose(s.position,s.yaw);
  else{
   pendingCampaignPose=story.stage==='complete'&&!getCampaign?.();
   safePose();
  }
  escort.reset(runtime.office_escort_seen||story.campus_alert_triggered);officeExitArmed=false;
  const p=g.body.position;
  if(story.stage==='return_b5'&&Math.abs(p.y-B4_OFFICE.floorTop)<.34&&p.x>B4_OFFICE.door.x0){
   // Recover a save written in the office with the MacBook, not behind a locked door.
   officeExitArmed=p.x>B4_OFFICE.door.x1+.3;openOfficeDoor();
  }
  g.pitch=s.pitch;applySettings();
  if(failed)open('caught');
  else if(story.stage==='complete')completePending=true;
  incidentQueued=story.stage==='return_b5';
  if(worldThreat.phase==='sealed'){atmo()?.restoreSealed();audio.openingAmbience('dark');}
  else if(worldThreat.phase==='purged'){audio.openingAmbience('day');}
 }
 /** Writes the opening save. Only announced saves (`announceSave`: checkpoints, chapter boundaries, the Save button) raise the toast (Ruling 33). */
 function persist(force=false,announce=false):boolean{if(disposed||protectedSave||!ownsSave||!force&&performance.now()-lastSave<5000)return false;try{if(localStorage.getItem(writerKey)!==writerToken){ownsSave=false;return false;}const safe=story.stage==='incident'||story.stage==='to_b4'?([...O.encounterSafe] as [number,number,number]):undefined;localStorage.setItem(OPENING_SAVE_KEY,JSON.stringify(captureOpeningSave(g,story,settings,safe,runtime)));lastSave=performance.now();storageOkay=true;saveMessage='Saved on this device.';
  // A chapter link is a one-time start. Refresh must continue the saved run.
  if(checkpointInURL){
   const url=new URL(location.href);url.searchParams.delete('checkpoint');
   history.replaceState(history.state,'',url);checkpointInURL=false;
  }
  if(announce)saveTick++;return true;}catch{storageOkay=false;saveMessage='Storage unavailable. Progress remains in this session.';return false;}}
 /** An announced save. Before this window owns the save (no trusted input yet) it is written and announced at the first input. */
 function announceSave(){if(!persist(true,true))announcePending=true;}
 function claimSave(){if(protectedSave)return;try{if(localStorage.getItem(writerKey)!==writerToken){const latestRaw=localStorage.getItem(OPENING_SAVE_KEY);if(latestRaw){let saved:OpeningSave|null=null;try{saved=parseOpeningSave(JSON.parse(latestRaw));}catch{}if(!saved){protectedSave=true;saveMessage='Unrecognized save protected. Restart the story to back it up.';return;}if(lastSave>0||saved.savedAt>loadedAt){restore(saved);saveMessage='Latest checkpoint continued from another window.';}}localStorage.setItem(writerKey,writerToken);}ownsSave=true;}catch{ownsSave=true;storageOkay=false;}if(announcePending&&ownsSave){announcePending=false;persist(true,true);}}
 /** The one hearts store: campaign chapters damage and heal this runtime, so the vitals HUD and the save follow. */
 const hearts=createHeartsChannel(()=>runtime,next=>{runtime=next;persist(true);});
 /** The campaign host while it owns the run (story complete and a campaign started). */
 function campaign(){const c=getCampaign?.();return c?.active&&story.stage==='complete'?c:null;}
 /** Chapter 1 robots hunt until Building 4; in the campaign they hunt until the relay hands them over (`to_lawn`). */
 function fleetHunts(){if(story.stage!=='complete')return true;const c=campaign();return !!c&&!fleetStandsDown(c.stage());}
 /** Chapter 1 complete with the relay still offline: hand straight over to the campaign in this page. */
 /**
  * The completion dialog's hand-over. A campaign that is already running is
  * never restarted (that would rewind its save): the dialog just closes. Play
  * resumes only when the call comes from the player's click (`gesture`);
  * otherwise the pause card's Continue does it, because pointer lock needs a gesture.
  */
 function startCampaign(deviceId:string,options:{stage?:'b4_enter'|'to_lawn';gesture?:boolean}={}){
  const c=getCampaign?.();if(!c||!deviceId||story.stage!=='complete'||modal!=='complete')return false;
  if(!c.active){
   if(!c.start(deviceId,options.stage??'b4_enter'))return false;
   // Chapter 2 starts at the B04 door, where the player arrived facing the building:
   // turn them toward the lawn route so the objective is ahead (FU2). A camera cut at a dialog close.
   if(options.stage==='to_lawn'){const p=g.body.position;g.yaw=routeYaw([p.x,p.y,p.z],LAWN_APPROACH);g.pitch=0;}
  }
  voice.stop();modal=null;explorer.closePanel();persist(true);
  if(options.gesture){if(compatBeforePanel)explorer.enterCompat();else explorer.enter();}
  compatBeforePanel=false;
  return true;
 }
 /** Building 4 reached: with the relay offline the campaign takes over at once
  * (no panel, so pointer lock and play continue); otherwise show the completion dialog. */
 function handOff(){
  const c=getCampaign?.(),mac=g.inventory.slots.find(slot=>slot?.itemId==='macbook-air-13-silver')?.instanceId;
  if(c&&mac&&!relayRestored(mac)&&c.start(mac)){persist(true);return;}
  open('complete');
 }
 function transition(event:OpeningEvent){const next=reduceOpening(story,event);if(next===story)return false;story=next;persist(true);return true;}
 function open(next:OpeningModal){
  if(failed&&next!=='caught')return;
  // Settings is a pause-card surface: its copy promises "Closing this screen returns you
  // to the pause menu". The same dialog also opens from the authoring page's Help button
  // mid-play, and that path must keep handing play back. Remember which one this was (S-03).
  settingsFromPause=next==='settings'&&g.paused&&!g.panel&&!g.inventoryOpen;
  voice.stop();compatBeforePanel=explorer.state.compat;if(modal!==next)modalSerial++;modal=next;explorer.openPanel(next==='settings'?'settings':'computer',next==='computer');audio.setActive(false);audio.stopOpeningCues();audio.stopPreviews();if(next==='computer')audio.story?.cue('macbook_open',undefined,true);else if(next==='invitation')audio.story?.cue('mus_invitation',undefined,true);else if(next==='staff'&&story.stage==='to_b5')startStaffIntro(true);}
 function close(){if(modal==='caught')return;const was=modal;voice.stop();audio.stopPreviews();if(modal==='computer')audio.story?.cue('macbook_close',undefined,true);modal=null;explorer.closePanel();persist(true);
  // A story panel should hand control straight back to the player. The same click
  // that closed it is still a user gesture, so pointer lock can be requested here.
  // Settings opened from the pause card is the exception: it returns to that card,
  // which is what the dialog says it does (S-03).
  if(was!=='complete'&&!(was==='settings'&&settingsFromPause)){if(compatBeforePanel)explorer.enterCompat();else explorer.enter();}
  compatBeforePanel=false;settingsFromPause=false;
 }
 function outcome(ok:boolean,code:string,message:string):Outcome{return{ok,code,message};}
 type LiftControl={id:'opening-lift-call'|'opening-lift-select';position:[number,number,number];label:string;floor:LiftCall};
 const floorName=(floor:LiftCall)=>floor==='top'?'5F':'1F';
 const panelFor=(floor:LiftCall)=>floor==='top'?B4_OFFICE.call5f:B4_OFFICE.callGround;
 const floorNow=()=>`${liftFloorNumber(LIFT.y)}F`;
 function liftContext(){
  const {x,y,z}=g.body.position;
  if(aboardLift(x,z,y))return {inside:true,floor:dockedLift()};
  const floor:LiftCall|null=Math.abs(y-L.ground)<.35?'ground':Math.abs(y-L.landing)<.35?'top':null;
  if(!floor)return null;
  const panel=panelFor(floor),doorZ=(L.door.z0+L.door.z1)/2;
  const atPanel=Math.hypot(x-panel.x,z-panel.z)<2.65&&(floor==='ground'?x>panel.x:z<B4_OFFICE.call5f.faceZ);
  const atDoor=x>L.x1&&x<L.x1+2.45&&Math.abs(z-doorZ)<1.30;
  return atPanel||atDoor?{inside:false,floor}:null;
 }
 function canAimAt(position:[number,number,number],range:number,minimumDot:number){
  const origin=g.body.position.clone().add(new T.Vector3(0,1.64,0)),offset=new T.Vector3(...position).sub(origin),distance=offset.length();
  if(distance>range||distance<.01)return false;
  const facing=new T.Vector3(-Math.sin(g.yaw)*Math.cos(g.pitch),-Math.sin(g.pitch),-Math.cos(g.yaw)*Math.cos(g.pitch));
  offset.divideScalar(distance);
  if(facing.dot(offset)<minimumDot)return false;
  const ray=new T.Raycaster(origin,offset,.03,Math.max(.03,distance-.12));
  return !ray.intersectObjects(explorer.world.meshes,false).length;
 }
 function liftTarget():LiftControl|null{
  const where=liftContext();
  if(!where?.floor)return null;
  const here=where.floor;
  if(where.inside){
   if(dockedLift()!==here||LIFT.doors<.92||LIFT.phase==='doors-closing'||LIFT.call||selectedLiftFloor())return null;
   const floor=here==='ground'?'top':'ground',p=CABIN_KEYS[floor];
   const position:[number,number,number]=[p.x+.012,LIFT.y+p.y,p.z];
   return canAimAt(position,2.65,.74)?{id:'opening-lift-select',position,floor,label:`Select ${floorName(floor)}`}:null;
  }
  // A moving car or an already open doorway needs status, not another press.
  if(dockedLift()===here||LIFT.call||selectedLiftFloor())return null;
  const p=panelFor(here);
  const position:[number,number,number]=[p.x+(here==='ground'?.027:0),p.y,here==='top'?B4_OFFICE.call5f.faceZ-.027:p.z];
  return canAimAt(position,2.18,.76)?{id:'opening-lift-call',position,floor:here,label:'Press the lift call button'}:null;
 }
 function liftStatus(){
  const where=liftContext();
  if(!where)return '';
  if(LIFT.phase==='doors-closing'&&(where.inside||where.floor===dockedLift()))return 'Lift · Doors closing';
  if(LIFT.phase==='rising'||LIFT.phase==='descending'){
   const dest=selectedLiftFloor()??LIFT.call,eta=Math.ceil(liftRemainingSeconds());
   if(where.inside)return `${LIFT.phase==='rising'?'↑':'↓'} ${floorNow()}${dest?`  →  ${floorName(dest)}`:''} · ${eta} s`;
   if(LIFT.call===where.floor)return `Lift on its way · Car at ${floorNow()} · ${eta} s`;
   return `Lift in use · Car at ${floorNow()}`;
  }
  if(!where.floor)return '';
  if(where.inside){
   const selected=selectedLiftFloor();
   if(selected)return `Lift · ${floorName(selected)} selected`;
   if(LIFT.doors<.92)return `Lift · Arriving at ${floorName(where.floor)}`;
   const destination=where.floor==='ground'?'5F':'1F';
   return LIFT.phase==='arrived'?`${floorName(where.floor)} · Step out, or select ${destination} to go back`:`Look at the lit ${destination} button inside the lift`;
  }
  if(dockedLift()===where.floor)return LIFT.doors>=.92?`${floorName(where.floor)} · Walk into the lift`:`Lift · Arriving at ${floorName(where.floor)}`;
  if(LIFT.call===where.floor)return `Lift called · Car at ${floorNow()} · ${Math.ceil(liftRemainingSeconds())} s`;
  return 'Lift · Look at the wall button';
 }
 function target(){
  const lift=liftTarget();if(lift)return lift;
  // No pickup or coordinator interaction is possible after the errand.
  if(story.laptop_acquired)return null;
  const staffRoot=npcs.staffRootPosition();
  const nearStaff=story.stage==='to_b6'&&staffTalkDone&&!acceptVoiceBusy&&!story.laptop_acquired&&g.body.position.distanceTo(staffRoot)<3.2;
  const repeat=nearStaff?{id:'opening-staff-repeat',position:[staffRoot.x,staffRoot.y,staffRoot.z] as [number,number,number],label:'Ask the coordinator about the laptop'}:null;
  // Task E: the errand moved to the 5F principal's office. The door is its own interaction
  // until it is open — but only once the errand has armed it (Addendum 5 C.3): a player who
  // explores B4/B5 before the hand-off must not spend the one abduction on an empty office.
  const atFifth=g.body.position.y>B4_OFFICE.floorTop-1.5&&g.body.position.y<B4_OFFICE.floorTop+3;
  const doorItem=officeDoorOffered({stage:story.stage,atFifth,hasRepeat:repeat!==null})
   ?{id:'opening-office-door',position:[B4_OFFICE.door.x0-.35,B4_OFFICE.floorTop+1.15,B4_OFFICE.door.centre] as [number,number,number],label:"Open the principal's office"}
   :null;
  const laptopItem={id:'opening-laptop',position:[B4_OFFICE.laptop.x,B4_OFFICE.laptop.y,B4_OFFICE.laptop.z] as [number,number,number],label:'Pick up the presentation MacBook'};
  // A player who walks to B4 5F before the errand used to find nothing interactable at
  // the door: `to_b5` offered only the coordinator, wherever the player stood. The
  // notice below keeps the office unenterable — the abduction stays armed by the errand,
  // never by walking in (Addendum 5 C.3) — but says why, so the room is not a dead end.
  const earlyDoor=!story.laptop_acquired&&story.stage!=='to_b6'&&atFifth
   ?{id:'opening-office-locked',position:[B4_OFFICE.door.x0-.35,B4_OFFICE.floorTop+1.15,B4_OFFICE.door.centre] as [number,number,number],label:"The principal's office is locked"}
   :null;
  const item=story.stage==='to_b5'?earlyDoor??{id:'opening-staff',position:O.staff,label:'Speak to the coordinator'}:earlyDoor??repeat??doorItem??(story.stage==='to_b6'?laptopItem:null);
  if(!item)return null;
  const origin=g.body.position.clone().add(new T.Vector3(0,1.64,0)),point=new T.Vector3(...item.position).add(new T.Vector3(0,item.id.startsWith('opening-staff')?1.3:.1,0)),offset=point.clone().sub(origin),distance=offset.length();
  if(distance>2.7)return null;
  const facing=new T.Vector3(-Math.sin(g.yaw)*Math.cos(g.pitch),-Math.sin(g.pitch),-Math.cos(g.yaw)*Math.cos(g.pitch));
  if(distance>.02&&facing.dot(offset.clone().normalize())<.80)return null;
  const ray=new T.Raycaster(origin,offset.normalize(),.03,Math.max(.03,distance-.15));if(ray.intersectObjects(explorer.world.meshes,false).length)return null;return item;
 }
 function readAlert(showPanel:boolean){
  transition('read_alert');runtime={...runtime,agent_chat_unlocked:true};worldThreat=loadWorldThreat();if(worldThreat.phase==='clear'){worldThreat=sealWorld();runtime={...runtime,curtain_deployed:true};atmo()?.startIncident();audio.openingAmbience('dark');}if(showPanel){modal='computer';computerPage='agent';}audio.openingCue('unlock');persist(true);
 }
 function playtest(){
  const host=campaign(),goal=host?.objective(),stage=host?.stage()??story.stage;
  const laptop=B4_OFFICE.laptop;
  const point=story.stage==='crowd'?O.staff:story.stage==='to_b6'?[laptop.x,laptop.y,laptop.z]:
   story.stage==='return_b5'?O.returnPoint:story.stage==='to_b5'?O.staff:O.handoff;
  const interactions:string[]=[];
  const nearby=target();
  if(invitationReady())interactions.push('read_invitation');
  if(nearby&&nearby.id!=='opening-staff-repeat')interactions.push(nearby.id);
  if(story.stage==='incident'&&story.laptop_acquired)interactions.push('read_alert');
  return {stage,goal:objectiveFor(),target:goal?.target??point,route:goal?.route??openingRoutes[story.stage],hearts:runtime.hearts,
   waiting:(failed||terminalFall>0)?'caught':modal??(stage==='to_b5'&&staffTalkStarted&&!staffTalkDone?'dialogue':null),
   interactions,...host?.playOptions(),...(grabbed||explorer.knockedDown?{interactions:[]}:null)};
 }
 function interact(id?:string):Outcome{
  if(g.paused||g.panel||g.inventoryOpen)return outcome(false,'paused','Continue exploring first.');
  if(grabbed||explorer.knockedDown)return outcome(false,'robot_holding','Hold and release in the marked zone to break free.');
  if(g.owner&&id){
   if(failed||modal)return outcome(false,'panel_open','Resume the game first.');
   if(id==='read_invitation'&&invitationReady()){
    acceptInvitation();return outcome(true,'invitation_read','Invitation accepted.');
   }
   if(story.stage==='incident'&&story.laptop_acquired&&id==='read_alert'){
    readAlert(false);return outcome(true,'alert_read','MacBook alert acknowledged.');
   }
   const host=campaign();
   if(host){
    const ok=host.playAction(id);
    return outcome(ok,ok?'performed':'rejected',ok?id:'Check position, phase and puzzle input.');
   }
  }
  const t=target();
 if(!id&&!t){
  const status=liftStatus();if(status){notify(status);return outcome(true,'lift_status',status);}
 }
 if(!t||id&&id!==t.id)return outcome(false,'no_target','Move closer and face the interaction.');
 if('floor' in t&&(t.floor==='ground'||t.floor==='top')){
  const p=g.body.position;
  const accepted=t.id==='opening-lift-call'?callLift(t.floor):selectLiftFloor(t.floor,p.x,p.z,p.y);
  if(!accepted)return outcome(true,'lift_status',liftStatus()||'Lift · Please wait');
  audio.story?.cue('power_switch',new T.Vector3(...t.position),true);
  const label=t.id==='opening-lift-call'?`Lift called · Car at ${floorNow()}`:`Lift · ${floorName(t.floor)} selected`;
  notify(label);
  return outcome(true,t.id==='opening-lift-call'?'lift_called':'lift_floor_selected',label);
 }
  if(t.id==='opening-staff'){
   startStaffIntro();
   return outcome(true,'dialogue_started','Dinner coordinator.');
  }
  if(t.id==='opening-staff-repeat'){
   if(repeatVoiceBusy)return outcome(true,'dialogue_repeat','Dinner coordinator.');
   repeatVoiceBusy=true;
   showSubtitle(`COORDINATOR — ${STAFF_DIALOGUE.repeat}`,2.6);
   void voice.playRepeat({eligible:()=>!failed&&story.stage==='to_b6'&&!story.laptop_acquired,position:()=>npcs.staffPosition()}).finally(()=>{repeatVoiceBusy=false;});
   return outcome(true,'dialogue_repeat','Dinner coordinator.');
  }
  if(t.id==='opening-office-door'){
   if(!openOfficeDoor())return outcome(false,'door_open','The office is already open.');
   notify("The principal's office is open.");
   return outcome(true,'door_opened',"The principal's office.");
  }
  if(t.id==='opening-laptop')return collectLaptop();
  if(t.id==='opening-office-locked'){
   notify("The office is locked. The coordinator at the High Table asked to see you first.");
   return outcome(true,'door_locked',"The principal's office.");
  }
  return outcome(false,'invalid_target','No interaction available.');
 }
 function collectLaptop():Outcome{
  if(story.laptop_acquired||g.inventory.slots.some(s=>s?.itemId==='macbook-air-13-silver'))return outcome(false,'already_acquired','The laptop is already in your backpack.');
  if(story.stage!=='to_b6')return outcome(false,'wrong_stage','The presentation MacBook is not available yet.');
  const free=g.inventory.slots.findIndex(s=>s===null);if(free<0)return outcome(false,'inventory_full','Make room in your backpack first.');
  g.inventory.slots[free]={itemId:'macbook-air-13-silver',instanceId:'opening-macbook-'+crypto.randomUUID(),count:1};g.inventory.revision++;if(free<9)g.inventory.select(free);else{g.inventory.move(free,0);g.inventory.select(0);}
  transition('take_laptop');officeExitArmed=true;incidentQueued=true;incidentClock=0;disturbancePlayed=false;notify('MacBook Air collected · C to open · E for backpack');audio.play('collect');persist(true);return outcome(true,'laptop_acquired','MacBook Air collected.');
 }
 function computer(page:'map'|'tasks'|'clues'|'submit'|'agent'='tasks'):Outcome{
  if(grabbed||explorer.knockedDown)return outcome(false,'robot_holding','Break free and get up first.');
  if(failed)return outcome(false,'caught','Recover at the checkpoint first.');
  if(!story.laptop_acquired)return outcome(false,'laptop_required',"Collect the presentation MacBook from the 5F principal's office first.");
  if(!g.inventory.equipItem('macbook-air-13-silver'))return outcome(false,'laptop_missing','Required laptop is missing. Reload a valid checkpoint.');
  computerPage=page==='map'?'map':page==='agent'?'agent':'tasks';
  open('computer');
  return outcome(true,'page_ready',story.campus_alert_triggered?'Emergency assistant ready.':'Presentation device ready.');
 }
 function recoverFromCatch(heal:boolean){
  if(modal!=='caught')return;
  clearRobotHold();failed=false;hitGrace=0;respawnGrace=OPENING_RESPAWN_GRACE_SECONDS;
  if(heal||runtime.hearts<=0)runtime=healOpeningHearts(runtime);
  fleet.reset();dogs.reset();dogWarning=false;audio.stopOpeningCues();audio.story?.reset();audio.story?.cue('sfx_safe_restore',undefined,true);
  // Do not respawn into the same capture loop at Building 6 after the curtain is up.
  if(story.stage==='return_b5'&&runtime.curtain_deployed)pose(O.checkpoints.b5safe,0);else safePose();
  modal=null;explorer.closePanel();persist(true);
  notify(`Checkpoint restored · ${runtime.hearts}/${OPENING_MAX_HEARTS} hearts. Click Continue when ready.`);
 }
 function clearRobotHold(){
  if(grabbed){fleet.releaseGrab(grabbed.id,false);grabbed=null;explorer.clearImpact();}
  reachingRobot=null;
 }
 function grabAvailable(){return !!grabbed&&!g.paused&&!g.panel&&!g.inventoryOpen&&!failed&&!document.hidden;}
 function cancelGrabInput(source?:GrabInput){
  if(grabbed?.input&&(!source||grabbed.input===source)){
   grabbed.input=null;grabbed.elapsed=0;grabbed.pressedAt=0;
  }
 }
 function grabInput(action:'down'|'up'|'cancel',source:GrabInput){
  if(action==='cancel'){cancelGrabInput(source);return;}
  if(!grabAvailable()||!grabbed)return;
  if(action==='down'){
   if(!grabbed.input){
    if(g.owner||g.armed)g.takeover('human_grab_escape');
    grabbed.input=source;grabbed.pressedAt=grabbed.elapsed;
   }
   return;
  }
  if(grabbed.input!==source)return;
  const grade=gradeGrabRelease(grabbed.elapsed,grabbed.pressedAt,grabbed.start,grabbed.end);
  if(grade==='success')pushRobotAway();else failGrab(grade);
 }
 function failGrab(reason:'early'|'late'|'timeout'){
  if(!grabbed)return;
  const robot=fleet.units.find((_,i)=>'opening-robot-'+i===grabbed?.id);
  const away=robot?g.body.position.clone().sub(robot.position):new T.Vector3(0,0,0);
  away.y=0;
  if(away.lengthSq()<.0001)away.set(Math.sin(g.yaw),0,Math.cos(g.yaw));
  away.normalize();
  clearRobotHold();
  const damage=damageOpeningHearts(runtime,2);runtime=damage.runtime;
  const terminal=runtime.hearts===0;
  hitGrace=KNOCKDOWN_SECONDS+.75;
  explorer.knockDown(away.x,away.z,terminal);
  audio.story?.cue('cc0_impact_metal_hit',g.body.position,true);
  audio.openingCue('heartbeat');
  if(terminal)terminalFall=TERMINAL_FALL_SECONDS;
  persist(true);
  notify(`${reason==='early'?'Released too early':reason==='late'?'Released too late':'No release'} · Knocked down · −${damage.lost} ${damage.lost===1?'heart':'hearts'}`);
 }
 function finishLethalFall(){
  terminalFall=0;failed=true;
  explorer.pause('robot_caught');open('caught');
  persist(true);
 }
 function pushRobotAway(){
  if(!grabbed||g.paused||g.panel||g.inventoryOpen||failed||!fleet.releaseGrab(grabbed.id,true))return false;
  grabbed=null;reachingRobot=null;hitGrace=1.10;
  explorer.clearImpact();explorer.applyImpact(.14,-1,.24);
  audio.story?.cue('cc0_impact_metal_hit',g.body.position,true);
  notify('You broke free.');
  return true;
 }
 function catchPlayer(amount=2,source:'guard'|'dog'='guard'){
  if(failed||hitGrace>0)return;
  const damage=damageOpeningHearts(runtime,amount);runtime=damage.runtime;
  const label=source==='dog'?'Security dog bite':'Caught by campus security';
  if(runtime.hearts>0){
   hitGrace=1.25;
   fleet.acknowledgeContact();
   audio.openingCue('heartbeat');
   if(source==='dog')explorer.applyImpact(.20,1,.37);
   persist(true);
   notify(`${label} · −${damage.lost} ${damage.lost===1?'heart':'hearts'}`);
   return;
  }
  clearRobotHold();
  failed=true;
  runtime={...runtime,hearts:0};
  explorer.pause('robot_caught');
  open('caught');
  audio.story?.cue('robot_capture',undefined,true);
  persist(true);
  notify(`${label} · −${damage.lost} ${damage.lost===1?'heart':'hearts'}`);
 }
 /**
  * Chapter-select start: replay the story machine to the checkpoint stage, hand
  * over the MacBook the story would already have given, and place the body at the
  * stage checkpoint with the same pose()/respawn path the game uses.
  */
 function placeAtCheckpoint(id:OpeningCheckpoint){
  const at=checkpointPose(id),[x,y,z]=at.position;
  const floor=checkpointCampaign(id)?explorer.world.support(x,z,y+.6):null;
  pose(floor===null?at.position:[x,floor,z],at.yaw);
 }
 function startAtCheckpoint(id:OpeningCheckpoint){
  const next=checkpointState(id);if(!next)return;
  // An explicit replay is its own run. A prior ending must not leave the
  // perimeter purged or make early checkpoints start in a sealed campus.
  worldThreat=resetWorldThreat();
  story=next;runtime=syncRuntimeWithStory(createOpeningRuntime(),story);
  g.inventory.slots.fill(null);g.inventory.selectedHotbar=0;g.inventory.revision++;
  if(story.laptop_acquired){g.inventory.slots[0]={itemId:'macbook-air-13-silver',instanceId:'opening-macbook-'+crypto.randomUUID(),count:1};g.inventory.select(0);}
  g.view='first';modal=null;failed=false;hitGrace=0;respawnGrace=OPENING_RESPAWN_GRACE_SECONDS;
  staffTalkStarted=false;staffTalkDone=story.stage!=='to_b5';staffTalkClock=0;staffTalkLine=0;staffVoiceStarted=false;acceptVoicePlayed=false;acceptVoiceBusy=false;
  incidentQueued=false;incidentClock=0;disturbancePlayed=false;
  npcs.reset();fleet.reset();dogs.reset();dogWarning=false;resetCrowd(story.stage);resetLift();resetOffice();escort.reset(story.campus_alert_triggered);officeExitArmed=false;
  // Campaign checkpoints sit on other parts of the campus: settle them on the walkable floor there.
  const at=checkpointPose(id),[px,py,pz]=at.position,floor=checkpointCampaign(id)?explorer.world.support(px,pz,py+.6):null;pose(floor===null?at.position:[px,floor,pz],at.yaw);
  saveMessage='Checkpoint: '+CHECKPOINT_LABELS[id]+'.';
  announceSave();
  if(runtime.curtain_deployed){atmo()?.startIncident();audio.openingAmbience('dark');}
 }
 /**
  * The pause card's "Return to checkpoint": the body goes back to the pose this run
  * booted at, with the story, backpack and hearts untouched (the button's promise). The
  * opening's `safePose()` respawns by *story stage* instead, and `to_b5` maps to the B5
  * handoff 77 m past the B5 dinner checkpoint (R-01). A campaign checkpoint settles on
  * the walkable floor there, exactly as its own boot does; the fleet and the respawn
  * grace are the ones every respawn gets, so a reset during the incident does not land
  * inside a chase.
  */
 function respawnAtCheckpoint(id:OpeningCheckpoint){
  const at=checkpointPose(id),[px,py,pz]=at.position,floor=checkpointCampaign(id)?explorer.world.support(px,pz,py+.6):null;
  pose(floor===null?at.position:[px,floor,pz],at.yaw);
  fleet.reset();dogs.reset();dogWarning=false;hitGrace=0;respawnGrace=OPENING_RESPAWN_GRACE_SECONDS;
 }
 function restart(){
  try{const raw=localStorage.getItem(OPENING_SAVE_KEY);if(raw)localStorage.setItem(OPENING_SAVE_KEY+'.backup.'+Date.now(),raw);localStorage.setItem(writerKey,writerToken);protectedSave=false;ownsSave=true;}catch{notify('Could not back up the save. Restart cancelled.');return;}
  getCampaign?.()?.reset();
  audio.story?.reset();audio.stopPreviews();
  worldThreat=resetWorldThreat();story=createOpeningState();runtime=createOpeningRuntime();g.inventory.slots.fill(null);g.inventory.selectedHotbar=0;g.inventory.revision++;g.records.clear();g.last=null;failed=false;incidentClock=0;disturbancePlayed=false;incidentQueued=false;hitGrace=0;respawnGrace=0;walked=0;subtitleSeconds=0;titleSeconds=0;staffTalkStarted=false;staffTalkDone=false;staffTalkClock=0;staffTalkLine=0;staffVoiceStarted=false;acceptVoicePlayed=false;acceptVoiceBusy=false;repeatVoiceBusy=false;npcs.reset();fleet.reset();dogs.reset();dogWarning=false;resetCrowd(story.stage);resetLift();resetOffice();escort.reset(story.campus_alert_triggered);officeExitArmed=false;modal=null;explorer.closePanel();safePose();atmo()?.reset();audio.openingAmbience('day');audio.stopOpeningCues();persist(true);
 }
 function beginIncident(announce=true){
  if(runtime.curtain_deployed)return;
  worldThreat=loadWorldThreat();
  // A purged campus is terminal for this run; a stale save must not re-seal it.
  if(worldThreat.phase==='purged')return;
  worldThreat=sealWorld();
  runtime={...runtime,curtain_deployed:true};
  atmo()?.startIncident();
  audio.openingCue('curtain');
  audio.openingAmbience('dark');
  if(announce)notify('The campus perimeter seals. The sky goes dark.');
  persist(true);
 }
 function action(action:string){
  if(failed&&!'retry recover restart'.split(' ').includes(action))return;
  if(action==='read_invitation'){acceptInvitation();}
  else if(action==='accept_errand'&&story.stage==='to_b5'){if(transition('accept_errand')){close();playAcceptanceVoices();notify(`You: ${STAFF_DIALOGUE.playerAccept}`);}}
  else if(action==='read_alert'){transition('read_alert');runtime={...runtime,agent_chat_unlocked:true};worldThreat=loadWorldThreat();if(worldThreat.phase==='clear'){worldThreat=sealWorld();runtime={...runtime,curtain_deployed:true};atmo()?.startIncident();audio.openingAmbience('dark');}modal='computer';computerPage='agent';audio.openingCue('unlock');persist(true);}
  else if(action==='retry')recoverFromCatch(false);
  else if(action==='recover')recoverFromCatch(true);
  else if(action==='restart')restart();
  else if(action==='save'){claimSave();announceSave();}
  else if(action==='safe'){explorer.pause('opening_safe_checkpoint');safePose();fleet.reset();dogs.reset();dogWarning=false;failed=false;modal=null;g.closePanel();persist(true);}
  else if(action==='settings')open('settings');
  else if(action==='map'||action==='computer'){const r=computer(action==='map'?'map':'tasks');if(!r.ok)notify(r.message);}
  else if(action==='replay_voice'&&modal==='staff'&&story.stage==='to_b5')startStaffIntro(true);
  else if(action==='retry_audio')void audio.start(true);
  else if(action==='preview_ambient')void audio.preview('ambient');
  else if(action==='preview_steps')void audio.preview('steps');
  else if(action==='preview_sfx')void audio.preview('sfx');
  else if(action==='preview_music')void audio.preview('music');
 }
 const ui=createOpeningUI(stage,{action,close,setting(key,value){if(key==='muted'||key==='bob')settings[key]=Boolean(value);else settings[key]=Number(value);applySettings();persist(true);},drawMap:(canvas,large)=>drawOpeningMap(canvas,g,story,large,campaign()?.objective()),startCampaign,sound:(kind)=>audio.story?.ui(kind)},{
  grabInput,
  guardian:()=>campaign()?.guardian()??null,
  instanceId:()=>g.inventory.slots.find(slot=>slot?.itemId==='macbook-air-13-silver')?.instanceId,
  units:()=>fleet.units.map((unit,index)=>({
    id:String(unit.root.userData.fleetId),name:'Campus guard '+(index+1),
    status:story.campus_alert_triggered&&fleetHunts()?'Compromised · '+unit.state:'Standby',
  })),
 },{onAlert:playAlertVoices});

 /** One cue per story beat; the score crossfades on every stage change. */
 function openingScore(stage:string,dark:boolean,chasing:boolean){
  if(chasing)return 'mus_chase';
  if(dark)return 'mus_patrol';
  if(stage==='to_b5')return 'mus_dinner';
  if(stage==='to_b6'||stage==='return_b5')return 'mus_office';
  if(stage==='complete')return 'mus_sports';
  return 'mus_prologue';
 }
 function tick(dt:number){
  if(terminalFall>0){terminalFall-=dt;if(terminalFall<=0)finishLethalFall();return;}
  hitGrace=Math.max(0,hitGrace-dt);
  story.elapsedSeconds+=dt;
  // Task E (E-F3): the abduction is armed by the errand, never by walking in. `accept_errand`
  // is the only event that leaves `to_b5`, so every later stage means the hand-off happened; a
  // checkpoint start at `b6` lands directly on `to_b6` and is armed on its first tick.
  setOfficeArmed(story.stage!=='crowd'&&story.stage!=='to_b5');
  if(modal!=='caught'&&failed)failed=false;
  if(story.stage==='to_b5'&&!staffTalkStarted&&!staffTalkDone&&!g.panel&&!g.inventoryOpen&&!g.paused&&g.body.position.z<-58.45&&g.body.position.z>-62.6&&g.body.position.distanceTo(new T.Vector3(...O.staff))<6.5){
   startStaffIntro();
  }
  if(staffTalkStarted&&!staffTalkDone){
   staffTalkClock+=dt;
   if(!staffVoiceStarted){
    if(staffTalkClock>=STAFF_START_TIMEOUT){staffVoiceStarted=true;staffTalkClock=0;staffTalkLine=0;}
   }else{
    const line=staffLineFor(staffTalkClock);
    if(line!==staffTalkLine)staffTalkLine=line;
    if(staffTalkClock>=STAFF_FALLBACK_DONE&&modal!=='staff')completeStaffIntro();
   }
   if(g.body.position.distanceTo(npcs.staffPosition())>STAFF_SKIP_DISTANCE){
    voice.stop();
    if(modal!=='staff')completeStaffIntro();
   }
  }
  const p=g.body.position;
  const onOfficeFloor=Math.abs(p.y-B4_OFFICE.floorTop)<.40;
  const onErrand=story.stage==='to_b6'||story.stage==='return_b5';
  if(onErrand&&onOfficeFloor&&story.laptop_acquired&&officeExitArmed&&!runtime.office_escort_seen&&atOfficeExit(p,B4_OFFICE.door.x0,B4_OFFICE.door.centre)){
   if(escort.begin())officeExitArmed=false;
  }
  escort.update(dt,onErrand&&onOfficeFloor,p);
  if(story.stage==='return_b5'&&story.laptop_acquired){
   incidentClock+=dt;
   if(!runtime.curtain_deployed&&!disturbancePlayed&&incidentClock>1.1){disturbancePlayed=true;audio.openingCue('disturbance');notify('A low mechanical vibration rolls across the campus.');}
   // The timer is foreshadowing only. Walking back into the dinner hall,
   // not waiting in the office or taking the lift, seals the campus.
   if(atDinnerReturn(g.body.position)&&transition('return_b5')){
    beginIncident(false);
    notify('The dinner has been interrupted. Open the MacBook with C.');
   }
  }
  const alert=worldThreat.phase!=='purged'&&(story.campus_alert_triggered||runtime.curtain_deployed);
  const active=alert&&fleetHunts();
  if(active){
   if(respawnGrace>0)respawnGrace=Math.max(0,respawnGrace-dt);
   const result=fleet.update(dt,g.body.position,true,respawnGrace>0,hitGrace<=0);
   if(result.chasing&&!runtime.robot_chase_started)runtime={...runtime,robot_chase_started:true};
   if(result.grab?.phase==='reaching'&&reachingRobot!==result.grab.id){
    reachingRobot=result.grab.id;
    audio.story?.cue('robot_lockon',result.grab.position,true);
   }else if(!result.grab)reachingRobot=null;
   if(grabbed){
    grabbed.elapsed+=dt;
    g.human={forward:0,right:0,sprint:false};g.humanJump=false;
    if(grabbed.elapsed>=GRAB_ATTEMPT_SECONDS)failGrab('timeout');
   }else if(result.grab?.phase==='held'&&!failed&&respawnGrace<=0&&hitGrace<=0){
    grabbed={id:result.grab.id,elapsed:0,input:null,pressedAt:0,...grabWindow(grabAttempt++)};
    g.human={forward:0,right:0,sprint:false};g.humanJump=false;
    explorer.holdForGrab();
    audio.story?.cue('robot_capture',undefined,true);
   }else if(result.caught&&!result.grab&&!failed&&respawnGrace<=0)catchPlayer();
   if(runtime.hearts>0&&runtime.hearts<=4){heartbeatClock+=dt;if(heartbeatClock>1.15){heartbeatClock=0;audio.openingCue('heartbeat');}}
  }else if(grabbed||reachingRobot){clearRobotHold();}
  if(terminalFall>0)return;
  const dogsShown=(story.stage!=='complete'||!!campaign())&&!document.body.classList.contains('prologue-active');
  const bites=dogs.update(dt,g.body.position,dogsShown,active,respawnGrace<=0&&!grabbed&&hitGrace<=0&&!failed);
  if(dogBodies)dogs.syncBodies(dogBodies.bodies,dogsShown);
  if(bites.warning&&!dogWarning)audio.story?.cue('robot_scan',dogs.position);
  dogWarning=bites.warning;
  if(bites.bit){
   audio.story?.cue('cc0_impact_metal_hit',dogs.position,true);
   catchPlayer(1,'dog');
  }
  if(!failed&&!grabbed&&!explorer.knockedDown&&story.stage==='to_b4'&&g.body.position.distanceTo(new T.Vector3(...O.handoff))<2.2){
   transition('reach_b4');runtime={...runtime,agent_chat_unlocked:true};handOff();
   audio.story?.ending();
   window.dispatchEvent(new CustomEvent('campus-opening-handoff',{detail:{event:'opening.building4_reached',flags:{invitation_read:story.invitation_read,laptop_acquired:story.laptop_acquired,campus_alert_triggered:story.campus_alert_triggered},laptopInstanceId:g.inventory.slots.find(s=>s?.itemId==='macbook-air-13-silver')?.instanceId,anchor:'opening-building4-entrance'}}));
   persist(true);
  }
 }
 g.scenario={interact,computer,tick,snapshot:()=>({story:structuredClone(story),runtime:structuredClone(runtime),worldThreat:cloneWorldThreat(worldThreat),modal,playtest:playtest(),busReady:true,respawnGraceSeconds:respawnGrace,hitGraceSeconds:hitGrace,robotState,warning:robotWarning,robotGrab:grabbed?{...grabbed,phase:'held',remaining:Math.max(0,GRAB_ATTEMPT_SECONDS-grabbed.elapsed)}:reachingRobot?{id:reachingRobot,phase:'reaching'}:null,goal:objectiveFor(),handoff:story.stage==='complete'?'opening.building4_reached':null,target:target()?.id??null}),spawn:()=>{safePose();fleet.reset();dogs.reset();dogWarning=false;}};
 const params=new URLSearchParams(location.search);
 // "Start" on a chapter menu asks to start that chapter, not to resume whatever save
 // this tab holds. A fresh boot backs the old run up and writes a new Chapter 1 through
 // the same `restart()` the in-game Restart button uses (S-09). The flag is one-shot:
 // it is stripped from the URL so an ordinary reload continues the new run.
 const fresh=params.get('fresh')==='1';
 let loadedAt=0;let raw:string|null=null;
 if(fresh){
  restart();
  // Even when the backup write failed (no storage), this page is a new run, never the
  // save it replaced.
  g.inventory.slots.fill(null);g.inventory.revision++;safePose();
  try{params.delete('fresh');const query=params.toString();history.replaceState(null,'',location.pathname+(query?'?'+query:'')+location.hash);}catch{/* the URL is cosmetic */}
 }else try{raw=localStorage.getItem(OPENING_SAVE_KEY);const saved=raw?parseOpeningSave(JSON.parse(raw)):null;if(saved){restore(saved);loadedAt=saved.savedAt;saveMessage='Opening checkpoint restored.';}else{g.inventory.slots.fill(null);g.inventory.revision++;safePose();if(raw){protectedSave=true;saveMessage='Unrecognized save protected. Restart to back it up.';}}}catch{g.inventory.slots.fill(null);g.inventory.revision++;safePose();protectedSave=!!raw;storageOkay=false;saveMessage='Save unavailable. A new session is ready.';}
 const requestedCheckpoint=openingCheckpoint(params.get('checkpoint'));
 // Consume a valid chapter link on the first successful save only. Leaving
 // it in the URL made Refresh start another run with a different MacBook.
 checkpointInURL=requestedCheckpoint!==null;
 if(requestedCheckpoint)startAtCheckpoint(requestedCheckpoint);
 // A Chapter 1 checkpoint begins in Chapter 1's own daylight world: a sealed/purged
 // record from an earlier campaign must not leak in (`R-07`). This runs before the world
 // is read below, and before `applyCheckpointThreat`, so the two directions never fight.
 if(requestedCheckpoint)normaliseChapter1World(requestedCheckpoint);
 // A checkpoint that carries endgame facts re-seals the record here, before the opening
 // world reads it. `main.ts` applies the same facts when the campaign host starts, which
 // is too late for this boot frame — and on a finished profile the cached purged record
 // is final, so the checkpoint would otherwise begin with the barrier already down (S-36).
 // The campaign's own `applyCheckpointThreat` is idempotent.
 if(requestedCheckpoint)applyCheckpointThreat(requestedCheckpoint);
 applySettings();worldThreat=loadWorldThreat();if(requestedCheckpoint){if(runtime.curtain_deployed){atmo()?.startIncident();audio.openingAmbience('dark');}}else if(worldThreat.phase==='sealed'){runtime={...runtime,curtain_deployed:true};atmo()?.restoreSealed();audio.openingAmbience('dark');}else if(worldThreat.phase==='purged'){runtime={...runtime,curtain_deployed:false};audio.openingAmbience('day');}
 // F: the campaign chapter first, then Chapter 1's targets, otherwise the notice (one handler, one owner).
 const humanInteract=()=>{if(grabbed||explorer.knockedDown)return;if(invitationReady()){open('invitation');return;}routeInteract({campaign,reopenHandoff:()=>{if(story.stage!=='complete'||failed||modal||!getCampaign?.())return false;open('complete');return true;},opening:()=>g.interact(),notify});},humanComputer=()=>{if(campaign()?.toggleLiveGuardian())return;const r=g.computer('tasks');if(!r.ok)notify(r.message);};explorer.interactions.add(humanInteract);explorer.computers.add(humanComputer);
 // Only an actual fresh F transition or the dedicated hold button can own the
 // timed input. The generic interaction, synthetic mobile tap and AI API cannot.
 document.addEventListener('keydown',e=>{
  if(e.code!=='KeyF'||!grabAvailable()||!e.isTrusted)return;
  e.preventDefault();e.stopImmediatePropagation();
  if(!e.repeat&&!e.isComposing&&!e.altKey&&!e.ctrlKey&&!e.metaKey)grabInput('down','key');
 },{capture:true,signal:events.signal});
 document.addEventListener('keyup',e=>{
  if(e.code!=='KeyF'||!e.isTrusted||grabbed?.input!=='key')return;
  e.preventDefault();e.stopImmediatePropagation();
  if(!grabAvailable())cancelGrabInput('key');else grabInput('up','key');
 },{capture:true,signal:events.signal});
 window.addEventListener('blur',()=>cancelGrabInput(),{signal:events.signal});
 document.addEventListener('visibilitychange',()=>{if(document.hidden)cancelGrabInput();},{signal:events.signal});
 // A click on the crosshair's lift control also works in mouse-look mode.
 // Do not steal generic clicks, drag-to-look, or the first click used to enter.
 document.addEventListener('click',e=>{
  if(e.button!==0||e.target!==document.pointerLockElement||g.paused||g.panel||g.inventoryOpen||!liftTarget())return;
  humanInteract();
 },{signal:events.signal});
 document.addEventListener('pointerdown',e=>{if(e.isTrusted)claimSave();},{capture:true,signal:events.signal});document.addEventListener('keydown',e=>{if(e.isTrusted)claimSave();},{capture:true,signal:events.signal});
 window.addEventListener('storage',e=>{if(e.key===writerKey&&e.newValue!==writerToken&&ownsSave){ownsSave=false;explorer.pause('save_owner_changed');saveMessage='Another window owns this save. Click to continue here.';}},{signal:events.signal});
 window.addEventListener('blur',()=>voice.stop(),{signal:events.signal});
 window.addEventListener('pagehide',()=>persist(true),{signal:events.signal});document.addEventListener('visibilitychange',()=>{if(document.hidden){persist(true);voice.stop();audio.stopOpeningCues();}},{signal:events.signal});
 for(const id of ['enter-game','enter-compat','enable-ai'])document.getElementById(id)?.addEventListener('click',()=>{void audio.start().then(()=>{if(runtime.curtain_deployed)audio.openingAmbience('dark');});},{signal:events.signal});
 document.getElementById('experience-settings')?.addEventListener('click',()=>open('settings'),{signal:events.signal});document.getElementById('new-game')?.addEventListener('click',()=>open('settings'),{signal:events.signal});
 function objectiveFor(){
  if(story.stage==='crowd')return story.invitation_read?'Walk to the High Table Dinner · Building 5':objectives.crowd[0];
  if(story.stage==='return_b5'&&runtime.curtain_deployed)return 'Get back to Building 5';
  if(story.stage==='incident')return 'Open the MacBook';
  const c=campaign()?.objective();if(c)return c.text;
  if(story.stage==='complete'&&!campaign())return 'Continue to Chapter 2';
  return objectives[story.stage][0];
 }
 function detailFor(){
  if(story.stage==='crowd')return 'The light show has ended and the crowd is turning toward Building 5. Walk with the students.';
  if(story.stage==='return_b5'&&runtime.curtain_deployed)return 'The campus is sealed and robots are active. Reach Building 5, then open the MacBook with C.';
  if(story.stage==='incident')return 'The dining hall is empty. Press C to open the local agent.';
  const current=campaign()?.stage();
  if(current)return BEATS[current].detail;
  if(story.stage==='complete')return 'Press F to continue the run from Building 4.';
  return objectives[story.stage][1];
 }
 let lastLiftPhase=LIFT.phase;
 function update(dt:number){
  if(disposed)return;
  if(g.paused||g.panel||g.inventoryOpen)cancelGrabInput();
  if(pendingCampaignPose){
   pendingCampaignPose=false;
   if(!requestedCheckpoint&&campaign())safePose();
  }
  if(completePending){completePending=false;if(story.stage==='complete'&&!campaign()&&!failed&&!modal)open('complete');}
  // The chapter card is the campaign's only title: a wake or title still pending from
  // Chapter 1 ends here, so it never letterboxes the HUD or holds the player still.
  const campaignStage=campaign()?.stage()??undefined;
  const inCampaign=!!campaignStage;
  if(inCampaign)titleSeconds=0;
  if(!g.paused){if(titleSeconds>0)titleSeconds=Math.max(0,titleSeconds-dt);if(subtitleSeconds>0)subtitleSeconds=Math.max(0,subtitleSeconds-dt);}

  const active=explorer.enabled;
  /** The replayed intro owns the sky and the score while it runs (the block below restores
   * the crowd on entry and exit, and the fleet is hidden further down). */
  const prologueActive=document.body.classList.contains('prologue-active');
  // A replayed intro is the opening, not the stage the player left: put the crowd back on
  // the plaza for the cinematic and restore the stage's crowd when it ends. This lives here,
  // not in `tick`: the prologue pauses the game for its whole run, and `step()` returns
  // before the scenario tick while paused — so a tick-owned reset never fired (owner,
  // 2026-11-25: the dinner guests were still in the hall during the replay). `update()`
  // runs on paused frames too. The same flag forces the prologue score below.
  if(prologueActive!==wasPrologueActive){wasPrologueActive=prologueActive;resetCrowd(prologueActive?'crowd':story.stage);}
  // F opens the letter immediately. A few steps also open it for touch and new players.
  if(active&&!g.paused&&!g.panel&&!g.inventoryOpen){
   const px=g.body.position.x,pz=g.body.position.z,step=Math.hypot(px-lastWalkX,pz-lastWalkZ);
   if(step<1)walked+=step;
   lastWalkX=px;lastWalkZ=pz;
   if(!g.owner&&walked>=1.6&&invitationReady()){
    audio.story?.ui('notify');
    if(typeof navigator.vibrate==='function')navigator.vibrate(120);
    open('invitation');
   }
  }
  // The sky follows the live world record, not the opening's latched alert flag. The
  // ending purges the campus but cannot clear `campus_alert_triggered` (the flag is
  // written into the opening save), so the latched value kept the dark ambience bed,
  // the patrol score and the incident scenery running after the barrier came down (S-33).
  const freed=worldThreat.phase==='purged';
  const alert=!freed&&(story.campus_alert_triggered||runtime.curtain_deployed);
  const hunting=fleetHunts(),fleetShown=(story.stage!=='complete'||!!campaign())&&!prologueActive;
  fleet.root.visible=active&&fleetShown;
  dogs.update(0,g.body.position,active&&fleetShown,alert&&hunting);
  // The cast owns its own visibility now: during the incident it walks out through the B5
  // door and hides per actor as each one clears it, instead of vanishing on the alert frame.
  if(!active)npcs.root.visible=false;
  npcs.update(active?dt:0,alert||runtime.office_escort_seen===true,g.paused,g.body.position,(from,x,y,z,radius,height)=>
   !explorer.world.actorBodies?.hit(from,x,y,z,radius,height,undefined,'dinner-cast:'),
   (x,y,z)=>!explorer.world.blocked(x,z,y));
  if(peopleBodies)npcs.syncBodies(peopleBodies.bodies,active&&!prologueActive);
  updateCrowd(active?g.paused?0:dt:0);
  flipWall.update(g.paused?0:dt,g.body.position);
  // Fixed-step actor simulation happens in tick(); this read never advances it.
  const r=alert&&hunting?fleet.update(0,g.body.position,active,true):fleet.standby(active&&fleetShown);robotState=r.state;robotWarning=r.warning;
  syncActorBodies(active&&!prologueActive);
  // The shuttle stays parked. The invitation is a hand prop, not a bus pickup.
  getWorld()?.update({incident:alert,laptopAcquired:story.laptop_acquired,doorOpen:false,invitationRead:true},g.paused?0:dt,g.body.position);
  // The sky is owned by the persistent world state, not by the chapter flag.
  // A sealed runtime without a world record is repaired here, and a purged
  // world record always wins over a stale curtain flag.
  // Another module (the ending) can purge the shared record mid-run. Adopt it
  // (at most once a second: a corrupt record must not be re-read per frame),
  // otherwise the sealed curtain below would re-close the sky every frame (I3).
  worldThreat=refreshThreat(worldThreat,dt,()=>loadWorldThreat());
  if(runtime.curtain_deployed&&worldThreat.phase==='clear')worldThreat=sealWorld();
  const sealed=worldThreat.phase==='sealed';
  if(sealed&&!runtime.curtain_deployed)runtime={...runtime,curtain_deployed:true};
  else if(!sealed&&worldThreat.phase==='purged'&&runtime.curtain_deployed)runtime={...runtime,curtain_deployed:false};
  atmo()?.update(dt,{incident:sealed,curtain:sealed,paused:g.paused,timeMs:performance.now()});
  if(g.paused&&!wasPaused&&modal!=='staff')audio.stopOpeningCues();wasPaused=g.paused;
  const surface=explorer.world.surface(g.body.position.x,g.body.position.z,g.body.position.y);
  // The prologue holds the game paused while it owns the screen. Handing that pause to the
  // mixer calls story.pause(), which drops every music loop — so the cinematic ran with no
  // bed under the narration (owner, 2026-11-24: "音乐呢"). A pause by anything else still
  // silences it, and the opening cues still stop below.
  // The exemption lasts only while the prologue overlay actually owns the screen. `stop()`
  // deliberately leaves the game paused with reason `prologue` so the player presses
  // Continue, and the old reason-only test kept the story bus running under the start card
  // after Skip/end (W-02).
  const audioPaused=(g.paused&&!(g.pauseReason==='prologue'&&prologueActive))||!active;
  audio.update(explorer.student.gait,audioPaused,surface,g.body.position,explorer.camera.position,g.yaw);
  // A purged campus is the epilogue, and the opening's stage mapping no longer owns its
  // score: it would hand the story bus the patrol loop (dark) or the Chapter 1 walk cue,
  // under the finale. No cue hands the bed back to the bus's own `complete` fallback
  // (`hope`), which the credits then crossfade out; the finale stays a one-shot (S-33).
  if(campaignStage!==warmedStage&&!audioPaused){
   warmedStage=campaignStage;
   if(campaignStage==='to_lawn'||campaignStage==='lawn')void audio.loadAudioNames(LAWN_SOUNDS);
   if(campaignStage==='to_sports'||campaignStage==='sports')void audio.loadAudioNames(HALL_SOUNDS);
  }
  const liftAround=liftContext(),travelingLift=LIFT.phase==='rising'||LIFT.phase==='descending';
  const liftMotor=travelingLift&&liftAround?{aboard:liftAround.inside,position:{x:(L.x0+L.x1)*.5,y:LIFT.y+1.15,z:(L.z0+L.z1)*.5}}:undefined;
  audio.story?.update({liftMotor,stage:story.stage,dropout:story.stage==='return_b5'&&incidentQueued,dark:prologueActive?false:alert,chasing:prologueActive?false:r.chasing,music:prologueActive?'mus_prologue':freed?undefined:openingScore(story.stage,alert,r.chasing),player:g.body.position,dt,
   robots:active&&alert&&hunting?fleet.units.map((unit,index)=>({id:'opening-robot-'+index,state:unit.state,position:unit.position})):[]});
  if(LIFT.phase!==lastLiftPhase){
   if(active&&!g.paused&&liftAround){
    const at=new T.Vector3(L.x1,LIFT.y+1.30,(L.z0+L.z1)*.5);
    if(LIFT.phase==='arrived'&&(liftAround.inside||liftAround.floor===dockedLift())){
     audio.play('agent_status','sfx',at,.48,1.1);
     audio.play('bus_door','sfx',at,.25,1.12);
    }else if(LIFT.phase==='doors-closing'&&(liftAround.inside||liftAround.floor===dockedLift()))audio.play('bus_door','sfx',at,.25,.94);
   }
   lastLiftPhase=LIFT.phase;
  }
  const item=target();
 const campaignGoal=campaign()?.objective()??null;
  // The crowd stage's goal is the gathering, not the B5 staff: the students are what the
  // player can see from the spawn, and pointing the arrow and the readout at the staff put
  // an 86 m objective next to a 10 m crowd (playtest, 2026-11-24). `map.ts` reads the same
  // `O.crowdStart` anchor, so the minimap and the HUD agree.
  // The incident's objective is an inventory action (open the MacBook), so it has no
  // place to point at. The old fallthrough aimed the arrow and the minimap at the
  // coordinator, who is not on that beat at all (S-07). `map.ts` makes the same call.
  const goal:readonly number[]|null=campaignGoal?campaignGoal.target:story.stage==='crowd'?O.crowdStart:story.stage==='to_b6'?[B4_OFFICE.laptop.x,B4_OFFICE.laptop.y,B4_OFFICE.laptop.z]:story.stage==='return_b5'?O.returnPoint:story.stage==='to_b4'||story.stage==='complete'?O.handoff:story.stage==='incident'?null:O.staff;
  const reading=active&&!prologueActive&&invitationReady()&&!g.panel&&!g.inventoryOpen;
  if(reading){
   invitation??=createInvitation(explorer.camera,explorer.student.sockets.rightHand);
   invitation.show(g.view==='third'?'third':'held',g.timeMs*.001);
  }else if(invitation){invitation.dispose();invitation=undefined;}
  const prompt=active&&!g.paused?(reading?'F · Read invitation':item?((('floor' in item)&&explorer.touchPreferred())?'USE · ':'F · ')+item.label:liftStatus()||(story.laptop_acquired&&story.stage!=='complete'?'C · Open the MacBook':'')):'';
  const sound=audio.diagnostics;
  let cinema:OpeningCinema;
  if(inCampaign){
   cinema={mode:'off',title:'',subtitle:'',hint:'',opacity:0,letterbox:false};
  }else if(titleSeconds>0){
   cinema={mode:'title',title:titleText,subtitle:titleSubtitle,hint:'',opacity:0,letterbox:true};
  }else if(staffTalkStarted&&!staffTalkDone){
   cinema={mode:'subtitle',title:'',subtitle:STAFF_LINES[Math.min(STAFF_LINES.length-1,staffTalkLine)],hint:'',opacity:0,letterbox:true};
  }else if(subtitleSeconds>0){
   cinema={mode:'subtitle',title:'',subtitle:subtitleText,hint:'',opacity:0,letterbox:true};
  }else{
   cinema={mode:'off',title:'',subtitle:'',hint:'',opacity:0,letterbox:false};
  }
  const view:OpeningView={story,runtime,modal:active?modal:null,objective:objectiveFor(),detail:detailFor(),prompt,saveStatus:saveMessage,saveTick,busReady:true,computerPage,robotState,robotWarning,settings,audioStatus:sound.failed?`${sound.failedFiles.length} sounds unavailable. Retry audio to load them again.`:sound.loading.length?'Loading audio…':sound.state==='uninitialized'?'Use a preview or start the opening to enable audio.':sound.resumeError||'Audio ready.',handoffEvent:'opening.building4_reached',player:g.body.position.toArray() as [number,number,number],yaw:g.yaw,target:goal?[...goal] as [number,number,number]:null,campaign:!!campaign(),modalSerial,voiceLine:staffTalkLine,cinema};
  view.campaignStage=campaignStage;
  view.evacuated=campaignGoal?.evacuated;
  const route=campaignGoal?.route??openingRoutes[story.stage];
  if(route)view.guide=projectGuide(route,g.body.position,explorer.camera);
  ui.update(view,dt,active&&!g.paused&&!modal&&!g.inventoryOpen?(grabbed?
   {phase:'held',progress:grabbed.elapsed/GRAB_ATTEMPT_SECONDS,start:grabbed.start,end:grabbed.end,holding:!!grabbed.input}:reachingRobot?
   {phase:'reaching'}:dogWarning?{phase:'dog'}:null):null);
  const next=[story.stage,story.events.length,story.invitation_read,g.inventory.revision,g.view,runtime.curtain_deployed,runtime.robot_chase_started,runtime.agent_chat_unlocked,runtime.hearts].join(':');
  // Stamp saves (hotbar, hearts, Chapter 1 steps) and the 5 s autosave are quiet.
  if(stamp!==next){stamp=next;persist(true);}else if(!g.paused)persist();
  const enter=document.getElementById('enter-game');if(enter)setText(enter,story.elapsedSeconds>0||story.events.length?'Continue':'Start story');
  const status=document.getElementById('session-save');if(status)setText(status,saveMessage);
 }
 return{update,hearts,announceSave,respawnAtCheckpoint,relocate(){escort.reset(runtime.office_escort_seen||story.campus_alert_triggered);fleet.dispose();dogs.dispose();fleet=createOpeningFleet(explorer.world);dogs=createOpeningRobotDogs(explorer.world);dogWarning=false;scene.add(fleet.root,dogs.root);updateCrowd(0);safePose();},openComputer(page:ComputerPage='tasks'){const r=computer(page);if(!r.ok)notify(r.message);},openSettings(){open('settings');},
  // The pause card's inline settings (owner, 2026-11-25) write through the same
  // path as the settings dialog, so the card and the dialog can never disagree.
  setSetting(key:keyof Settings,value:number|boolean){if(key==='muted'||key==='bob')settings[key]=Boolean(value);else settings[key]=Number(value);applySettings();persist(true);},persist,audio,debug:{office(){return{...officeDebug(),escort:escort.snapshot()};},dog(){return {mode:dogs.state(),position:dogs.position.toArray(),warning:dogWarning};},crowd(){return{places:crowdPlaces,students:crowdDirector.students.map(s=>({x:s.x,y:s.y,z:s.z,done:s.done,scale:s.scale}))};},openInvitation(){open('invitation');},readInvitation(){if(story.stage==='crowd'&&!story.invitation_read){transition('read_invitation');transition('exit_bus');if(modal==='invitation')close();}},openStaff(){open('staff');},acceptErrand(){if(story.stage==='to_b5'){if(transition('accept_errand')){if(modal==='staff')close();playAcceptanceVoices();}}},takeLaptop(){return collectLaptop();},setBusReady(){/* the shuttle is scenery: no door state to set */},exitBus(){if(story.stage==='crowd'&&story.invitation_read)transition('exit_bus');},triggerIncident(){beginIncident();},reachB5(){if(story.stage==='return_b5'){transition('return_b5');runtime={...runtime,curtain_deployed:true};atmo()?.startIncident();audio.openingAmbience('dark');}},readAlert(){action('read_alert');},openComputer(page:ComputerPage='tasks'){return computer(page);},arriveB4(){if(story.stage==='to_b4'){transition('reach_b4');handOff();}},catchNow(){catchPlayer();},recover(){recoverFromCatch(true);},setHearts(n:number){runtime={...runtime,hearts:Math.max(0,Math.min(OPENING_MAX_HEARTS,Math.round(n)))};},state(){return{story:structuredClone(story),runtime:structuredClone(runtime),worldThreat:cloneWorldThreat(worldThreat),modal,staffTalkStarted,staffTalkDone,staffTalkLine,staffVoiceStarted,acceptVoicePlayed,repeatVoiceBusy};},worldThreat(){return cloneWorldThreat(worldThreat);},sealWorld(){return beginIncident();},markLionDefeated(){worldThreat=markLionDefeated();return cloneWorldThreat(worldThreat);},markPowerCut(){worldThreat=markPowerCut();return cloneWorldThreat(worldThreat);},markLocalModelCleared(){worldThreat=markLocalModelCleared();return cloneWorldThreat(worldThreat);},purgeWorld(){const result=tryPurgeWorld();worldThreat=result.threat;if(result.purged){runtime={...runtime,curtain_deployed:false};atmo()?.release();audio.openingAmbience('day');}return result.purged;},resetWorld(){worldThreat=resetWorldThreat();runtime={...runtime,curtain_deployed:false};atmo()?.reset();return cloneWorldThreat(worldThreat);},tickAtmosphere(seconds:number){const sealed=worldThreat.phase==='sealed';for(let i=0;i<Math.max(0,Math.round(seconds*60));i++)atmo()?.update(1/60,{incident:sealed,curtain:sealed,paused:false});}},get settings(){return settings;},get saveStatus(){return{message:saveMessage,storageOkay,ownsSave};},get story(){return story;},get runtime(){return runtime;},dispose(){persist(true);disposed=true;events.abort();clearRobotHold();explorer.clearImpact();explorer.interactions.delete(humanInteract);explorer.computers.delete(humanComputer);g.scenario=null;invitation?.dispose();removeActorBodies();escort.dispose();fleet.dispose();dogs.dispose();npcs.dispose();crowd.dispose();flipWall.dispose();ui.dispose();voice.dispose();audio.dispose();}};
}
