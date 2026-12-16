import delivery from '../../assets/audio/story/audio-triggers.json';
import {roomAt,type Point} from './acoustics';
import {B4_LAYOUT} from '../opening/b4Layout';
import type {CampusAudio} from './audio';


type Music='safe'|'unease'|'tension'|'chase'|'hope';
export interface AudioRobot {id:string;state:string;position:Point}
export interface StoryAudioFrame {dropout?:boolean;stage:string;dark:boolean;chasing:boolean;robots:AudioRobot[];player:Point;dt:number;liftMotor?:{position:Point;aboard:boolean};/** Explicit cue id, e.g. `mus_dinner`. Falls back to the stage mapping. */music?:string}
type Loop={source:AudioBufferSourceNode;gain:GainNode;panner?:PannerNode;level:number;retireAt?:number};
interface Cue {id:string;bus:string;loop:boolean;spatial:boolean;gain:number;duck?:{music:number;ambient:number;durationMs:number;recoverMs:number}}
const cues=new Map<string,Cue>(delivery.cues.map(c=>[c.id,c]));
cues.set('bus_door',{id:'bus_door',bus:'sfx',loop:false,spatial:false,gain:.65});
// Score one-shots. They are not in the synthetic delivery manifest, so they are
// registered here with the same cue shape as the rest of the story audio.
for(const id of ['mus_invitation','mus_dinner_toast','mus_abduction','mus_abduction_stinger','mus_lion_victory','mus_finale']){
 cues.set(id,{id,bus:'music',loop:false,spatial:false,gain:.55});
}

// Physical props use the effects slider even if their original pack labels them UI.
for(const [id,gain] of Object.entries({
 macbook_type:.34,power_switch:.47,power_surge:.23,boss_roar:.54,boss_footstep:.34,boss_attack_windup:.31,
 boss_damage:.36,boss_defeat:.45,cc0_impact_metal_hit:.38,cc0_celebration_applause_loop:.67,
}))cues.set(id,{id,bus:'sfx',loop:false,spatial:true,gain});
const [x,y,z]=B4_LAYOUT.lights.rack.p;
const rack={x,y,z};
export const LAWN_SOUNDS=['boss_roar','boss_footstep','boss_attack_windup','boss_damage','boss_defeat','cc0_impact_metal_hit'];
export const HALL_SOUNDS=['cc0_celebration_applause_loop','gym_ambience'];

export const OPENING_AUDIO_NAMES=[
 'sfx_anomaly_low','sfx_glitch_burst','sfx_ai_boot','sfx_disturbance_spread','sfx_veil_descend','sfx_veil_seal',
 'amb_dark_hum','robot_servo_loop','robot_patrol_step','robot_scan','robot_lockon','robot_chase_loop','robot_capture',
 'sfx_safe_restore','step_jump','step_land','macbook_open','macbook_close',
 'agent_status','ui_confirm','ui_cancel','ui_error','decrypt_success','cc0_bus_engine_idle','cc0_amb_birds_loop','bus_door',
 'macbook_type','power_switch','power_surge','cc0_mechanical_motor_hum','cc0_impact_metal_hit',
 'mus_safe','mus_unease','mus_tension','mus_chase','mus_hope',
 'mus_prologue','mus_invitation','mus_dinner','mus_dinner_toast','mus_office','mus_alert','mus_patrol','mus_sports',
];
/**
 * The ending's closing theme. Registered with the story URL map (so the credits can
 * load it) but deliberately not in `OPENING_AUDIO_NAMES`: the first click must not
 * fetch it. The credits ask for it on demand, once, at the moment they appear.
 *
 * `mus_finale` sits here too: the four-tower light show asks for it on demand at the
 * release beat, and the credits take the bed over six seconds later.
 */
export const ENDING_AUDIO_NAMES=['mus_credits','mus_finale'] as const;
/**
 * Score for the campaign's own beats. Registered with the story URL map so a chapter
 * can ask for its cue at the moment it needs it; never part of the first click.
 * Take, role and length for each are set in `docs/plans/2026-11-23-score-cue-map.md`.
 */
export const CHAPTER_SCORE_NAMES=[
 'mus_lawn',          // the lawn, lion approach
 'mus_lion_boss',     // the L001 fight
 'mus_lion_victory',  // L001 shut down, one shot
 'mus_puzzle',        // the B4 flip wall and breaker
 'mus_sports',        // the sports hall rescue
] as const;

/** Current chapter plus one chapter of prefetch. Conditional score cues are added from each live frame. */
const CHAPTER_AUDIO_NAMES:Readonly<Record<string,readonly string[]>>={
 crowd:['mus_prologue','mus_invitation','mus_dinner','mus_safe','mus_unease','mus_tension','mus_hope'],
 to_b5:['mus_dinner','mus_office'],
 to_b6:['mus_office','mus_unease','mus_patrol'],
 return_b5:['mus_office','mus_unease','mus_patrol','mus_alert','mus_chase'],
 incident:['mus_patrol','mus_alert','mus_chase','mus_hope'],
 to_b4:['mus_patrol','mus_alert','mus_chase','mus_sports'],
 complete:['mus_sports','mus_hope'],
};
/** Uses the CampusAudio context/mixer; never owns a second AudioContext or movement clock. */
export class StoryAudio {
 private loops=new Map<string,Loop>();
 private ducks:Partial<Record<'ambient'|'music',GainNode>>={};
 private music:string|null=null;
 private epoch:number|null=null;
 private timeline:{elapsed:number;events:{at:number;id:string}[]}|null=null;
 private robotStates=new Map<string,string>();
 private robotMotion=new Map<string,{x:number;z:number;distance:number}>();
 private paused=true;
 private duckUntil=0;
 /** When set, this cue owns the music bed instead of the opening's stage mapping. */
 private score:string|null=null;
 private birdDelay=0;
 private starts:Record<string,number>={};
 private gameplayRequested=false;
 private requestedChapterKey:string|null=null;
 private lastStage='crowd';
 private lastSweep=0;
 usesOpeningCinematics(){return this.lastStage==='crowd'||this.lastStage==='bus';}
 constructor(private owner:CampusAudio){}
 get voices(){return this.loops.size;}
 /** True before the first frame and whenever the mixer dropped the bed (pause, hidden tab). */
 get suspended(){return this.paused;}
 /** A campaign chapter takes the bed, or hands it back with `null`. */
 setScore(id:string|null){this.score=id;}
 get diagnostics(){return{music:this.music,loops:[...this.loops.keys()],loopStarts:{...this.starts},timeline:this.timeline?{elapsed:this.timeline.elapsed,pending:this.timeline.events.map(e=>e.id)}:null,paused:this.paused,duckUntil:this.duckUntil};}
 private bus(group:'ambient'|'music'){
  if(!this.ducks[group]){const node=this.owner.context!.createGain();node.connect(this.owner.groups[group]);this.ducks[group]=node;}
  return this.ducks[group]!;
 }
 cue(id:string,position?:Point,feedback=false){
  const cue=cues.get(id);if(!cue||cue.loop||!this.owner.context||!feedback&&!this.owner.active)return;
  const before=this.owner.counts[id]??0;
  this.owner.play(id,feedback&&cue.bus==='sfx'?'feedback':cue.bus, cue.spatial?position:undefined,cue.gain*.65,id==='macbook_type'||id==='boss_footstep'?.92+Math.random()*.16:1);
  if((this.owner.counts[id]??0)===before)return;
  if('duck' in cue&&cue.duck){
   const c=this.owner.context,t=c.currentTime,d=cue.duck;
   this.duckUntil=t+d.durationMs/1000;
   for(const group of ['ambient','music'] as const){
    const p=this.bus(group).gain;p.cancelScheduledValues(t);p.setValueAtTime(p.value,t);
    p.setTargetAtTime(Math.pow(10,d[group]/20),t,.025);
    p.setTargetAtTime(1,this.duckUntil,d.recoverMs/3000);
   }
  }
 }
 /** Compress the prelude to the existing game beats. The seal follows the 4.6 s visual curtain. */
 disturbance(){this.cue('sfx_anomaly_low');this.timeline={elapsed:0,events:[{at:.5,id:'sfx_glitch_burst'},{at:1.4,id:'sfx_ai_boot'},{at:2.4,id:'sfx_disturbance_spread'}]};}
 curtain(){this.cue('sfx_veil_descend');this.timeline={elapsed:0,events:[{at:4.6,id:'sfx_veil_seal'}]};}
 /**
  * Short interface feedback through the same mixer and 16-voice budget.
  * UI sounds must survive an open modal, so this bypasses the story `active` gate
  * (the modal sets it false) but still respects mute, volume groups and hidden tabs.
  */
 ui(kind:'hover'|'confirm'|'cancel'|'notify'|'alert'){
  const map={hover:['ui_confirm',.16,1.32],confirm:['ui_confirm',.44,1],cancel:['ui_cancel',.52,1],notify:['ui_confirm',.34,1.12],alert:['ui_error',.6,.92]} as const;
  const [id,gain,rate]=map[kind];
  if(!this.owner.context||!this.owner.buffers.has(id))return;
  this.owner.play(id,'ui',undefined,gain,rate);
 }
 /** The handoff chord: bright, final, and audible while the completion modal owns the input. */
 ending(){
  const layer=(id:string,gain:number,delay:number)=>{if(delay<=0){this.owner.play(id,'sfx',undefined,gain,1);return;}setTimeout(()=>{if(this.owner.context&&this.owner.buffers.has(id))this.owner.play(id,'sfx',undefined,gain,1);},delay);};
  if(!this.owner.context||!this.owner.buffers.has('decrypt_success'))return;
  layer('decrypt_success',.46,0);layer('sfx_safe_restore',.22,420);layer('agent_status',.3,900);
 }
 private drop(key:string){const loop=this.loops.get(key);if(!loop)return;this.loops.delete(key);loop.source.onended=null;try{loop.source.stop();}catch{}loop.source.disconnect();loop.gain.disconnect();loop.panner?.disconnect();}
 private loop(key:string,id:string,group:'ambient'|'music'|'sfx',level:number,fade:number,position?:Point){
  const c=this.owner.context!,buffer=this.owner.buffers.get(id);if(!buffer)return;
  let loop=this.loops.get(key);
  if(!loop){
   if(this.loops.size>=8){const retired=[...this.loops].find(([,l])=>l.retireAt!==undefined);if(retired)this.drop(retired[0]);else return;}
   if(this.owner.voiceCount>=16)return;
   const source=c.createBufferSource(),gain=c.createGain();source.buffer=buffer;source.loop=true;source.connect(gain);gain.gain.value=0;
   let panner:PannerNode|undefined;
   if(position){panner=c.createPanner();panner.panningModel='equalpower';panner.distanceModel='inverse';panner.refDistance=2;panner.rolloffFactor=.6;gain.connect(panner);panner.connect(this.owner.groups.sfx);}
   else gain.connect(group==='sfx'?this.owner.groups.sfx:this.bus(group));
   if(this.epoch===null)this.epoch=c.currentTime;
   // All stems share one transport, including after pause/retry. No drifting independent start times.
   source.start(0,group==='music'?Math.max(0,c.currentTime-this.epoch)%buffer.duration:0);
   loop={source,gain,panner,level:-1};this.loops.set(key,loop);this.starts[key]=(this.starts[key]??0)+1;
  }
  if(loop.level!==level||loop.retireAt!==undefined){const t=c.currentTime,p=loop.gain.gain;p.cancelScheduledValues(t);p.setValueAtTime(p.value,t);p.setTargetAtTime(level,t,Math.max(.01,fade/3));loop.level=level;delete loop.retireAt;}
  if(loop.panner&&position){
   const t=c.currentTime;
   loop.panner.positionX.setTargetAtTime(position.x,t,.035);
   loop.panner.positionY.setTargetAtTime(position.y,t,.035);
   loop.panner.positionZ.setTargetAtTime(position.z,t,.035);
  }
 }
 private retire(key:string,seconds=.4){const l=this.loops.get(key),c=this.owner.context;if(!l||!c||l.retireAt!==undefined)return;const t=c.currentTime;l.gain.gain.cancelScheduledValues(t);l.gain.gain.setValueAtTime(l.gain.gain.value,t);l.gain.gain.setTargetAtTime(0,t,seconds/4);l.retireAt=t+seconds;}
 update(frame:StoryAudioFrame){
  this.lastStage=frame.stage;
  if(!this.owner.context){this.pause();return;}
  const chapterKey=[frame.stage,frame.music??'',frame.dark,frame.chasing].join('|');
  if(chapterKey!==this.requestedChapterKey){
   this.requestedChapterKey=chapterKey;
   const chapter=CHAPTER_AUDIO_NAMES[frame.stage]??CHAPTER_AUDIO_NAMES.crowd;
   this.owner.prefetchScores(frame.music?[...chapter,frame.music]:chapter);
  }
  const fallback:Music=frame.stage==='complete'?'hope':frame.chasing?'chase':frame.dark?'tension':frame.stage==='return_b5'?'unease':'safe';
  // A chapter's own score replaces the stage mapping while it holds the bed, so
  // the campaign never stacks a second music bus on top of this one.
  const music=this.score??frame.music??'mus_'+fallback;
  if(!this.owner.buffers.has(music))void this.owner.loadAudioNames([music]);
  if(frame.dark&&!this.owner.buffers.has('mus_chase'))void this.owner.loadAudioNames(['mus_chase']);
  if(!this.owner.active){this.pause();return;}
  if(!this.gameplayRequested){this.gameplayRequested=true;void this.owner.loadGameplayAudio();}
  this.paused=false;const dt=Math.min(.1,Math.max(0,frame.dt));
  if(this.timeline){this.timeline.elapsed+=dt;while(this.timeline.events[0]?.at<=this.timeline.elapsed)this.cue(this.timeline.events.shift()!.id);if(!this.timeline.events.length)this.timeline=null;}
  const ready=this.owner.buffers.has(music);
  const changed=ready&&this.music!==music,previous=this.music;
  if(changed)this.music=music;
  // Chapter cues are registered but not eagerly fetched; the first frame that asks
  // for one starts its fetch, and `loop` picks it up on a later frame.
  const fade=music==='mus_chase'?delivery.crossfadeMs.toChase/1000:previous==='mus_chase'?delivery.crossfadeMs.fromChase/1000:delivery.crossfadeMs.normal/1000;
  if(changed)for(const key of this.loops.keys())if(key.startsWith('music:')&&key!=='music:'+music)this.retire(key,fade);
  this.loop('music:'+music,music,'music',.5,fade);
  const bed=frame.dropout?.025:1;
  const room=roomAt(frame.player),outdoors=room==='outside';
  const bus=frame.stage==='bus';
  const wantedBeds=new Set<string>();
  const ambience=(id:string,gain:number)=>{
   const key='ambient:'+id;
   wantedBeds.add(key);
   this.loop(key,id,'ambient',gain*bed,frame.dropout?.15:.85);
  };
  if(bus)ambience('cc0_bus_engine_idle',.29);
  else{
   ambience('campus-breeze',outdoors?(frame.dark?.51:.79):.085);
   if(frame.dark)ambience('amb_dark_hum',outdoors?.069:.031);
   if(room==='gym')ambience('gym_ambience',.05);
   // The recording is only three seconds long. Leave space between calls.
   if(outdoors&&!frame.dark&&!frame.dropout){
    this.birdDelay-=dt;
    if(this.birdDelay<=0&&this.owner.buffers.has('cc0_amb_birds_loop')){
     this.owner.play('cc0_amb_birds_loop','ambient',undefined,.14+Math.random()*.065,.9+Math.random()*.18);
     this.birdDelay=7+Math.random()*12;
    }
   }
  }
  for(const key of this.loops.keys())if(key.startsWith('ambient:')&&!wantedBeds.has(key))this.retire(key,.55);
  const motor=frame.liftMotor;
  if(motor)this.loop('lift:motor','cc0_mechanical_motor_hum','sfx',motor.aboard?.19:.10,.27,motor.position);
  else this.retire('lift:motor',.24);
  const near=frame.robots.map(robot=>({robot,distance:Math.hypot(robot.position.x-frame.player.x,robot.position.z-frame.player.z)})).filter(r=>r.distance<24).sort((a,b)=>a.distance-b.distance).slice(0,2);
  const wanted=new Set<string>();
  for(const {robot,distance} of near){
   const key='robot:'+robot.id;wanted.add(key);
   const chasing=robot.state==='chase'||robot.state==='caught',id=chasing?'robot_chase_loop':'robot_servo_loop',loopKey=key+':'+id;wanted.add(loopKey);
   const acrossWall=roomAt(robot.position)!==room;
   this.loop(loopKey,id,'sfx',(chasing?.18:.092)*(acrossWall?.23:1),.25,{...robot.position,y:robot.position.y+1});
   const old=this.robotStates.get(robot.id);
   if(old!==robot.state){
    if(chasing&&old!=='chase'&&old!=='caught')this.cue('robot_lockon',robot.position);
    else if(robot.state==='scanning')this.cue('robot_scan',robot.position);
    this.robotStates.set(robot.id,robot.state);
   }
   const motion=this.robotMotion.get(robot.id),moved=motion?Math.hypot(robot.position.x-motion.x,robot.position.z-motion.z):0;
   const traveled=(motion?.distance??0)+(moved<=Math.max(.05,dt*8)?moved:0),stride=chasing?.85:.65;
   if(traveled>=stride&&distance<16)this.cue('robot_patrol_step',robot.position);
   this.robotMotion.set(robot.id,{x:robot.position.x,z:robot.position.z,distance:traveled%stride});
  }
  for(const key of this.loops.keys())if(key.startsWith('robot:')&&!wanted.has(key))this.retire(key,.25);
  for(const id of this.robotStates.keys())if(!near.some(n=>n.robot.id===id)){this.robotStates.delete(id);this.robotMotion.delete(id);}
  for(const [key,l]of this.loops)if(l.retireAt!==undefined&&l.retireAt<=this.owner.context.currentTime)this.drop(key);
  const now=this.owner.context.currentTime;
  if(now-this.lastSweep>=1){
   this.lastSweep=now;
   const keep=new Set([music]);
   for(const key of this.loops.keys())if(key.startsWith('music:'))keep.add(key.slice(6));
   if(this.usesOpeningCinematics())keep.add('mus_invitation');
   // Chase can toggle rapidly. Pin the already decoded chase track while
   // danger is active; all other old tracks can be reused from compressed bytes.
   if(frame.dark)keep.add('mus_chase');
   this.owner.releaseScoreBuffers(keep);
  }
 }
 pause(){if(this.paused&&!this.loops.size)return;this.paused=true;for(const key of [...this.loops.keys()])this.drop(key);for(const node of Object.values(this.ducks)){node.gain.cancelScheduledValues(this.owner.context!.currentTime);node.gain.value=1;}this.duckUntil=0;}
 reset(){this.pause();this.timeline=null;this.birdDelay=0;this.music=null;this.epoch=null;this.robotStates.clear();this.robotMotion.clear();}
 dispose(){this.reset();for(const node of Object.values(this.ducks))node.disconnect();this.ducks={};}
}
