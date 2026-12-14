import {cds1Z} from '../model/scaleCalibration';
import {RELAYS,createGuardianLink,type GuardianLink} from './guardianLink';
import {createRelays,directLawn,INTRO_SECONDS,lawnOverlay,WAKE_AT} from './lawnPresentation';
import {KEYS} from '../exploration/config';
import {LION} from '../model/lionParameters';
import {NOV13} from '../model/nov13Parameters';
import {BOSS,NODES,SAFE,atMaintenance,canSubmit,createCombat,SUBMIT_RADIUS} from '../lionBoss/combat';
import {distanceToNode,placeAtShelter,shutDownGuardian} from '../lionBoss/encounter';
import {hasCorePowerCut} from '../lionBoss/mission';
import {createBossScene} from '../lionBoss/scene';
import {OPENING_CAPTURE_DAMAGE,OPENING_MAX_HEARTS,OPENING_RESPAWN_GRACE_SECONDS} from '../opening/runtime';
import {stageIndex,type CampaignEvent} from './state';
import type {Chapter,ChapterContext} from './types';

/** The lawn guardian trigger: the shelter point `src/lionBoss/play.ts` starts the fight from. */
export const LAWN_ENTRY:Chapter['entry']={point:[SAFE.x,LION.groundY,SAFE.z],radius:3,event:'reach_lawn'};
/** The walking leg from the B04 entrance to the lawn shelter (x/z pairs). */
export const LAWN_APPROACH:Chapter['approach']=[[58,cds1Z(4.5)],[58,cds1Z(13)],[24,cds1Z(13)],[24,SAFE.z],[SAFE.x,SAFE.z]];
const EVENTS:CampaignEvent[]=['reach_lawn','guardian_shutdown'];

/** Same rule as the explorer's key handler: keys typed into a HUD field or dialog are not game keys. */
const editable=(t:EventTarget|null)=>typeof HTMLElement!=='undefined'&&t instanceof HTMLElement&&!!t.closest('input,select,textarea,[contenteditable="true"],dialog');

export function createLawnChapter():Chapter{
 let ctx:ChapterContext|null=null,visuals:ReturnType<typeof createBossScene>|null=null;
 let combat:ReturnType<typeof createCombat>|null=null,prompt:ReturnType<typeof lawnOverlay>=null;
 let link:GuardianLink|null=null,relays:ReturnType<typeof createRelays>|null=null;
 let intro=-1,clock=0,lastShotMs:number|undefined;
 let localHearts=OPENING_MAX_HEARTS,holding=false,started=false,finished=false,grace=0;
 let bed='';
 let events:AbortController|null=null;

 const game=()=>ctx!.explorer.game;
 const fighting=()=>!!ctx&&!!combat&&ctx.stage()==='lawn'&&started&&!finished;
 /** The fight clock runs whenever play does (the AI may be driving); human keys need the human in control. */
 const running=()=>fighting()&&!game().paused&&!game().panel&&!game().inventoryOpen;
 const canAct=()=>running()&&!game().armed;

 /** Hearts are the opening runtime's, through ctx.hearts (the opening vitals HUD and save follow).
  * Stub contexts without the channel (headless host checks) keep a local count and touch no DOM. */
 const hearts={
  get:()=>ctx?.hearts?.get()??localHearts,
  damage:(n:number)=>ctx?.hearts?ctx.hearts.damage(n):(localHearts=Math.max(0,localHearts-n)),
  heal:()=>ctx?.hearts?ctx.hearts.heal():(localHearts=OPENING_MAX_HEARTS),
 };
 /** One bed at a time, and `null` hands the bed back to the opening's stage mapping. */
 function score(name:string|null){
  if(bed===(name??''))return;bed=name??'';
  if(name)ctx?.music?.(name,{loop:true});else ctx?.stopMusic?.();
 }
 let stride=0;
 function lionSound(id:string){
  const p=combat!.state.lion;
  ctx?.sound?.(id,[p.x,LION.groundY+1.6,p.z]);
 }
 function releaseCamera(){
  if(intro<0)return;
  intro=-1;lastShotMs=undefined;
  ctx?.explorer.setStoryCamera?.(false);
  ctx?.explorer.setFirstPersonHidden?.(false);
  prompt?.hide();
 }
 function begin(){
  if(!game().armed){
   const p=game().body.position;
   game().yaw=Math.atan2(p.x-BOSS.x,p.z-BOSS.z);
   game().pitch=-.1;
  }
  releaseCamera();
  combat!.reset(0);combat!.start();started=true;holding=false;grace=0;stride=0;
 }
 function cinematic(dt:number){
  if(intro<0){
   if(dt<=0)return;
   if(game().armed||link!.armed||link!.count||typeof matchMedia!=='undefined'&&matchMedia('(prefers-reduced-motion: reduce)').matches){begin();return;}
   intro=0;ctx!.explorer.setStoryCamera?.(true,begin);
  }
  if(game().armed){begin();return;}
  if(dt<=0){lastShotMs=undefined;prompt?.hide();return;}
  // The viewer caps physics at 100 ms. Recover only lost film time on
  // capped frames, never time spent paused or returning from another tab.
  const now=performance.now();
  const gap=lastShotMs===undefined?0:(now-lastShotMs)/1000;
  lastShotMs=now;
  const last=intro;
  intro+=dt>=.1&&gap>dt&&gap<2?gap:dt;
  if(intro>=INTRO_SECONDS){begin();return;}
  if(last<WAKE_AT&&intro>=WAKE_AT){combat!.awaken();lionSound('boss_roar');}
  if(combat!.state.phase==='awakening')combat!.step(intro-Math.max(last,WAKE_AT),game().body.position,false);
  ctx!.explorer.setFirstPersonHidden?.(true);
  directLawn(ctx!.explorer.camera,intro);prompt?.intro(intro);
 }
 /** Caught by L001: lose hearts, back to the shelter; at zero, heal and retry there. No game over, no reload. */
 function capture(){
  if(grace>0)return;
  const before=hearts.get(),left=hearts.damage(OPENING_CAPTURE_DAMAGE),lost=before-left,dead=left<=0;
  if(dead)hearts.heal();
  holding=false;grace=OPENING_RESPAWN_GRACE_SECONDS;
  combat!.reset(0);combat!.start();
  placeAtShelter(ctx!.explorer.world,game());visuals?.syncCollision(combat!.state);
  ctx!.notify(dead?'Signal lost · Hearts restored, try again from the shelter':`Caught by L001 · −${lost} hearts`);
 }
 function finish(){
  releaseCamera();prompt?.hide();lionSound('boss_defeat');
  finished=true;holding=false;
  ctx!.music?.('mus_lion_victory');   // one shot over the bed, which the next frame hands back
  if(shutDownGuardian(ctx!.deviceId()))game().event('ai_core_power_cut','AI core power is off',{next:'sports-hall'});
  ctx!.emit('guardian_shutdown');
  ctx!.notify('L001 offline · Sports hall east door switched to manual');
 }
 function fieldHint(){
  const s=combat!.state,p=game().body.position,relay=link!.relay;
  if(s.phase==='calmed')return 'Listening… · '+Math.ceil(s.remaining)+' s to reposition';
  if(s.phase==='swipeWarn'||s.phase==='pulseWarn'){
   if(link!.refrain===s.phase&&combat!.calmCooldown<=0)return 'Q   /   Play your chime now';
   return s.phase==='swipeWarn'?'Sweep · Step behind the amber fan':'Pulse · Clear the violet circle';
  }
  if(s.target==='signal')return 'Signal locked · L001 redirected';
  if(link!.count===2&&canSubmit(s)){
   if(distanceToNode(p)>SUBMIT_RADIUS)return 'Run to the green power ring · '+Math.ceil(s.remaining)+' s';
   return s.submit?'Disconnecting · '+Math.round(s.submit*100)+'%':'Hold F to release the east door';
  }
  if(s.phase==='charge'||s.phase==='chargeWarn'&&relay&&!link!.armed)return 'Charge · Sidestep the red lane';
  if(s.phase==='swipeRecover'||s.phase==='pulseRecover')return 'C   /   Teach your MacBook the pattern';
  if(relay&&!link!.armed)return 'C   /   Route the '+relay.name.toLowerCase()+' beacon on your MacBook';
  if(s.phase==='chargeWarn')return relay?'Q   /   Redirect to '+relay.name+' now':'Q   /   Reopen the shutdown window';
  if(atMaintenance(p))return 'Leave the shelter · Approach L001';
  if(s.phase==='alert'||s.phase==='chase')return 'Wait for the red lane, then press Q';
  return 'Draw L001 toward the power ring';
 }
 let note=0,noteDelay=0;
 function interrupt(){
  const phase=combat!.state.phase;
  if((phase==='swipeWarn'||phase==='pulseWarn')&&link!.refrain===phase){
   if(!combat!.calm()){ctx!.notify('Chime recharging · '+Math.ceil(combat!.calmCooldown)+' s');return false;}
   note=3;noteDelay=0;
   return true;
  }
  const relay=link!.relay;
  if(relay){
   if(!link!.armed||!combat!.redirect(relay,link!.count===1)){ctx!.notify(fieldHint());return false;}
   lionSound('macbook_type');
  }else if(combat!.redirect(RELAYS[1],true))lionSound('macbook_type');
  else {ctx!.notify(fieldHint());return false;}
  return true;
 }
 function keydown(event:KeyboardEvent){
  if(event.code!=='KeyQ'||event.repeat||event.defaultPrevented||event.isComposing||event.ctrlKey||event.metaKey||event.altKey||editable(event.target))return;
  if(!canAct())return;   // Q belongs to the lawn only while the fight runs
  event.preventDefault();interrupt();
 }
 function keyup(event:KeyboardEvent){if(event.code===KEYS.interact)holding=false;}

 return{
  id:'lawn',entry:LAWN_ENTRY,approach:LAWN_APPROACH,
  attach(c){
   ctx=c;
   // A run already past the lawn (resume or checkpoint) keeps the guardian shut down.
   const done=stageIndex(c.stage())>stageIndex('lawn')||hasCorePowerCut(c.deviceId());
   combat=createCombat(done?1:0,true);finished=done;started=done;
   // The opening campus model always carries L001 (check:campaign-lawn); a bare root or an explorer
   // without navigation (host and sports checks) runs the rules only.
   if(c.root().getObjectByName(NOV13.lion.id)&&c.explorer.world){visuals=createBossScene(c.root(),c.explorer.world,c.scene);visuals.render(combat.state,0);}
   if(!done){
    link=createGuardianLink(c.deviceId());prompt=lawnOverlay();
    if(visuals)relays=createRelays(c.scene);
   }
   if(typeof window!=='undefined'&&typeof window.addEventListener==='function'){
    events=new AbortController();
    window.addEventListener('keydown',keydown,{signal:events.signal});
    window.addEventListener('keyup',keyup,{signal:events.signal});
   }
  },
  update(dt){
   if(!ctx||!combat)return;
   // The walking leg into the lawn owns `mus_lawn`; the fight takes `mus_lion_boss`;
   // past the shutdown the bed goes back to the campaign's own mapping.
   clock+=dt;const stage=ctx.stage();
   score(finished?null:stage==='lawn'?'mus_lion_boss':stage==='to_lawn'?'mus_lawn':null);
   if(stage==='lawn'){
    if(finished&&combat.state.phase==='complete')ctx.emit('guardian_shutdown');   // core power was cut before the stage caught up
    else if(!started)cinematic(dt);
   }
   if(running()){
    grace=Math.max(0,grace-dt);
    const {x,z}=combat.state.lion,phase=combat.state.phase;
    // A held interaction belongs to its live epoch. A stop, replacement or
    // takeover immediately ends the hold just as releasing F would.
    const g=game();
    const pressed=g.owner?g.active?.action.interact==='hold_ring'&&g.active.record.operation?.ok:holding;
    if(g.owner)holding=false;
    const event=combat.step(dt,g.body.position,!!pressed&&link!.count===2);
    if(phase==='charge'&&combat.state.phase==='stunned'){
     lionSound('boss_damage');
     if(link!.hit())ctx.notify(link!.count===1?'West feed down. Press C to connect the east beacon.':'Both feeds down. Release the lock at the green ring.');
    }
    const after=combat.state.phase;
    if(phase!==after){
     if(after==='swipeWarn'||after==='pulseWarn')link!.hear(after);
     if(after==='chargeWarn'||after==='swipeWarn'||after==='pulseWarn')lionSound('boss_attack_windup');
    }
    if(note>0){
     noteDelay-=dt;
     if(noteDelay<=0){lionSound('guardian_chime_'+note);note--;noteDelay+=.21;}
    }
    const moved=Math.hypot(combat.state.lion.x-x,combat.state.lion.z-z);
    if(moved<2)stride+=moved;
    if(stride>=2.65){stride%=2.65;lionSound('boss_footstep');}
    if(event==='hit')capture();
    else if(event==='repair')finish();
   }else holding=false;
   visuals?.render(combat.state,dt,link?.count===2);
   if(link)relays?.update(link,clock,dt,ctx.stage()==='lawn'&&!finished);
   if(running())prompt?.field(link!,combat.state,fieldHint());
   else if(intro<0)prompt?.hide();
  },
  playOptions(){
   const interactions:string[]=[];
   if(!combat||!link||!fighting())return {interactions};
   const s=combat.state;
   if(!link.armed&&link.relay)interactions.push(...link.tiles.map((_,i)=>'turn_'+i),'send_link');
   if(s.phase==='chargeWarn'&&s.target==='player'&&(link.armed||!link.relay))interactions.push('redirect');
   if(link.count===2&&canSubmit(s)&&distanceToNode(game().body.position)<=SUBMIT_RADIUS)interactions.push('hold_ring');
   return {interactions,mechanic:{phase:s.phase,remaining:s.remaining,lion:{...s.lion},feedsDown:link.count,
    relay:link.relay,armed:link.armed,tiles:[...link.tiles],submit:s.submit,radius:SUBMIT_RADIUS}};
  },
  playAction(id){
   if(!running()||!link||!combat)return false;
   if(id==='redirect')return combat.state.phase==='chargeWarn'&&interrupt();
   if(id==='hold_ring')return link.count===2&&canSubmit(combat.state)&&distanceToNode(game().body.position)<=SUBMIT_RADIUS;
   if(id==='send_link')return link.send();
   if(!/^turn_[0-8]$/.test(id)||link.armed||!link.relay)return false;
   link.turn(Number(id.slice(-1)));return true;
  },
  guardian(){return fighting()?link:null;},
  interact(){
   if(intro>=0&&!game().paused&&!game().armed){begin();return true;}
   if(!canAct())return false;
   if(link!.count===2&&canSubmit(combat!.state))holding=true;
   else ctx!.notify(fieldHint());
   return true;
  },
  objective(stage){
   if(stage!=='lawn'||!combat)return null;
   const node=NODES[0];
   return{text:fighting()?fieldHint():'Watch the guardian briefing · F to skip',target:[node.x,LION.groundY,node.z]};
  },
  detach(){
   events?.abort();events=null;
   if(bed)ctx?.stopMusic?.();bed="";
   releaseCamera();prompt?.dispose();prompt=null;
   relays?.dispose();relays=null;link=null;clock=note=noteDelay=0;
   visuals?.dispose();visuals=null;
   ctx=null;combat=null;holding=false;started=false;finished=false;localHearts=OPENING_MAX_HEARTS;
  },
  debug:{
   /** Lawn shortcut only: from any stage other than to_lawn/lawn it changes nothing. */
   complete(){
    if(!ctx||!combat)return ctx?.stage();
    if(ctx.stage()==='to_lawn')ctx.emit(EVENTS[0]);
    if(ctx.stage()!=='lawn')return ctx.stage();
    if(!finished){combat.reset(1);finish();}
    return ctx.stage();
   },
   rig:()=>visuals?{meshes:visuals.rig.meshes,clips:visuals.rig.clips}:null,
   state:()=>combat?structuredClone(combat.state):null,
   hearts:()=>hearts.get(),
   /** Caught by L001 now (same path as a hit in the fight). */
   capture(){if(fighting())capture();return hearts.get();},
  },
 };
}
