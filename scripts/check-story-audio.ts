import {B4_OFFICE} from '../src/opening/b4Office';
import {B4_LOUNGE} from '../src/opening/b4Layout';
import assert from 'node:assert/strict';
import {OPENING_FOLEY} from '../src/opening/audioAssets';
import {CampusAudio} from '../src/gameplay/audio';
import {DEFAULT_SETTINGS,readSettings} from '../src/gameplay/save';
import {type StoryAudioFrame} from '../src/gameplay/storyAudio';

import {roomAt,floorAt} from '../src/gameplay/acoustics';

for(const [x,y,z,room,surface] of [
 [62,.02,-60,'dinner','wood'],[B4_OFFICE.laptop.x,B4_OFFICE.floorTop,B4_OFFICE.laptop.z,'office','carpet'],
 [58,.26,B4_LOUNGE.plinth.z0+.4,'relay','wood'],[65,.02,14.2,'outside','paving'],[53,.19,-117,'outside','grass'],
 [24,0,27,'outside','paving'],
] as const){
 const point={x,y,z};
 assert.equal(roomAt(point),room);
 assert.equal(floorAt(point,'paving',room),surface);
}

// Routing/lifecycle checks; real decoding and rendered signal are verified in the browser report.
const listeners=new Map<string,()=>void>();
const doc={hidden:false,addEventListener(name:string,fn:()=>void){listeners.set(name,fn);},removeEventListener(name:string){listeners.delete(name);}};
Object.assign(globalThis,{document:doc});
const automation:{value:number;time:number}[]=[];
const param=()=>({value:1,cancelScheduledValues(){},setValueAtTime(v:number){this.value=v;},setTargetAtTime(v:number,t:number){this.value=v;automation.push({value:v,time:t});}});
const gain=()=>({gain:param(),connect(){},disconnect(){}});
let stopped=0,failScan=true;
const requests:string[]=[],sources:{offset:number;loop:boolean;stopped:boolean}[]=[];
const context={state:'running',currentTime:0,destination:{},listener:Object.fromEntries(['positionX','positionY','positionZ','forwardX','forwardY','forwardZ','upX','upY','upZ'].map(k=>[k,param()])),
 createGain:gain,createPanner:()=>({positionX:param(),positionY:param(),positionZ:param(),connect(){},disconnect(){}}),
 createBufferSource(){const source={buffer:null,playbackRate:param(),loop:false,offset:0,stopped:false,connect(){},disconnect(){},start(_at?:number,offset=0){this.offset=offset;},stop(){this.stopped=true;stopped++;},onended:null};sources.push(source);return source;},
 decodeAudioData:async()=>({duration:26.618,numberOfChannels:1,sampleRate:48000,length:1277664}),
 resume:async()=>{},suspend:async()=>{context.state='suspended';},close:async()=>{context.state='closed';},
};
Object.assign(globalThis,{AudioContext:class {constructor(){return context;}},fetch:async(url:URL)=>{requests.push(url.pathname);const failure=failScan&&url.pathname.endsWith('/robot_scan.wav');if(failure)failScan=false;return{ok:!failure,status:failure?503:200,arrayBuffer:async()=>new ArrayBuffer(0)};}});
const initialNames=['select','equip','bag','collect','complete','view','campus-breeze','mus_prologue','mus_invitation','mus_dinner'];
const initialFiles=['select.wav','equip.wav','bag.wav','collect.wav','complete.wav','view.wav','campus-breeze.wav','mus_prologue.mp3','mus_invitation.mp3','mus_dinner.mp3'];
const audio=new CampusAudio({...DEFAULT_SETTINGS,music:.2});audio.enableStory();
await Promise.all([audio.start(),audio.start()]);
assert.equal(requests.length,initialNames.length,'the first click loads only the immediate cinematic/UI set');
assert.deepEqual(new Set(requests.map(path=>path.slice(path.lastIndexOf('/')+1))),new Set(initialFiles));
assert.ok(!requests.some(p=>p.includes('/run-')),'gameplay foley must not load on the first click');
assert.ok(!requests.some(p=>p.includes('boss')));
const beforePreview=requests.length;await audio.preview('steps');assert.equal(requests.length,beforePreview+1,'story preview fetches one deferred footstep on demand');assert.ok(requests.at(-1)?.endsWith('/step-paving-0.wav'));
audio.setActive(true);
const player={x:0,y:0,z:0};
const frame:StoryAudioFrame={stage:'crowd',dark:false,chasing:false,player,dt:.1,robots:[]};
const flush=()=>new Promise<void>(resolve=>setTimeout(resolve,0));
const tick=(count=1)=>{for(let i=0;i<count;i++){context.currentTime+=.1;audio.story!.update(frame);assert.ok(audio.voiceCount<=16);}};
audio.story!.update(frame);await flush();
assert.equal(requests.filter(p=>p.includes('/run-')).length,10,'the first active story frame loads all gameplay foley once');
assert.ok(requests.some(p=>p.endsWith('/robot_scan.wav')),'the first active story frame loads gameplay SFX');
assert.ok(requests.some(p=>p.endsWith('/mus_dinner.mp3')),'crowd entry prefetches the dinner chapter');
for(const mood of ['safe','unease','tension','hope'])assert.ok(requests.some(p=>p.endsWith(`/mus_${mood}.wav`)),`the first active frame loads the ${mood} score variant`);
assert.ok(!requests.some(p=>p.endsWith('/mus_office.mp3')),'office music waits for the dinner chapter');
assert.ok(!requests.some(p=>p.endsWith('/mus_sports.mp3')),'sports music waits for the final approach');
assert.deepEqual(audio.failedFiles,['robot_scan']);
const beforeRetry=requests.length;await audio.start(true);assert.equal(requests.length,beforeRetry+1,'retry fetches only the failed deferred cue');assert.deepEqual(audio.failedFiles,[]);
frame.stage='to_b5';audio.story!.update(frame);await flush();assert.ok(requests.some(p=>p.endsWith('/mus_office.mp3')),'dinner entry prefetches the office chapter');
assert.ok(!requests.some(p=>p.endsWith('/mus_alert.mp3')),'incident music is not prefetched two chapters early');
frame.stage='to_b6';audio.story!.update(frame);await flush();
frame.stage='return_b5';audio.story!.update(frame);await flush();assert.ok(requests.some(p=>p.endsWith('/mus_alert.mp3')),'return entry prefetches the incident chapter');assert.ok(requests.some(p=>p.endsWith('/mus_chase.mp3')),'return entry prefetches chase music');
frame.stage='incident';audio.story!.update(frame);await flush();
frame.stage='to_b4';audio.story!.update(frame);await flush();assert.ok(requests.some(p=>p.endsWith('/mus_sports.mp3')),'the final approach prefetches completion music');
frame.stage='bus';frame.dark=false;frame.chasing=false;frame.robots=[];
tick();await flush();tick(20);assert.equal(audio.story!.diagnostics.loopStarts['music:mus_safe'],1);assert.equal(audio.story!.diagnostics.loopStarts['ambient:cc0_bus_engine_idle'],1);
frame.stage='to_b5';tick(20);assert.ok(!audio.story!.diagnostics.loops.includes('ambient:cc0_bus_engine_idle'));assert.ok(audio.story!.diagnostics.loops.includes('ambient:campus-breeze'));
frame.dark=true;frame.robots=[{id:'near',position:{x:3,y:0,z:0},state:'scanning'},{id:'far',position:{x:80,y:0,z:0},state:'chase'}];
tick(20);assert.equal(audio.counts.robot_scan,1);assert.ok(!audio.story!.diagnostics.loops.some(k=>k.includes('far')));
assert.equal(audio.counts.robot_patrol_step??0,0,'stationary scanning robots must not emit footsteps');
for(let i=0;i<4;i++){frame.robots[0].position.x+=.2;tick();}assert.equal(audio.counts.robot_patrol_step,1);
frame.chasing=true;frame.robots[0].state='chase';tick();await flush();tick();assert.equal(audio.counts.robot_lockon,1);assert.ok(audio.story!.diagnostics.loops.includes('music:mus_chase'));
assert.ok(automation.some(a=>Math.abs(a.value-Math.pow(10,-6/20))<1e-8));
tick(10);assert.equal(audio.counts.robot_lockon,1);assert.ok(!audio.story!.diagnostics.loops.includes('music:mus_tension'));
frame.chasing=false;frame.robots[0].state='search';tick();await flush();tick();tick(20);assert.ok(audio.story!.diagnostics.loops.includes('music:mus_chase'),'release from chase keeps a four-second tail');tick(25);assert.ok(!audio.story!.diagnostics.loops.includes('music:mus_chase'));
audio.story!.curtain();tick(20);const elapsed=audio.story!.diagnostics.timeline!.elapsed;
audio.setActive(false);tick(20);assert.equal(audio.story!.diagnostics.timeline!.elapsed,elapsed);assert.equal(audio.story!.voices,0);
audio.story!.cue('robot_capture',undefined,true);assert.equal(audio.counts.robot_capture,1,'capture feedback survives the caught modal');
audio.setActive(true);tick(30);assert.equal(audio.counts.sfx_veil_seal,1);tick(20);assert.equal(audio.counts.sfx_veil_seal,1);
assert.equal(audio.counts.sfx_veil_descend,1,'resume must not replay the curtain');
for(let i=0;i<50;i++)audio.play('collect');assert.ok(audio.voiceCount<=16);
const gait={steps:0,landings:0,grounded:true,speed:0,motion:'idle',impact:.5} as any;
audio.update(gait,false,'paving',player,player,0);gait.grounded=false;gait.motion='jump';
audio.update(gait,false,'paving',{...player,y:.1},player,0);assert.equal(audio.counts.step_jump,1);
gait.grounded=true;gait.landings++;gait.steps++;audio.update(gait,false,'paving',player,player,0);assert.equal(audio.counts.step_land,1);
audio.apply({...audio.settings,sfx:0,music:0,muted:true});assert.equal(audio.groups.sfx.gain.value,0);assert.equal(audio.master!.gain.value,0);
doc.hidden=true;listeners.get('visibilitychange')!();assert.equal(audio.story!.voices,0);assert.equal(audio.diagnostics.activeShots,0);
doc.hidden=false;audio.setActive(true);tick();audio.story!.reset();assert.equal(audio.story!.voices,0);assert.equal(audio.story!.diagnostics.timeline,null);
audio.dispose();assert.equal(audio.voiceCount,0);assert.ok(stopped>0);assert.equal(listeners.size,0);
assert.equal(readSettings({sfx:9}).sfx,1);assert.equal(readSettings({}).sfx,DEFAULT_SETTINGS.sfx);
const pausedRequests=requests.length;
const pausedAudio=new CampusAudio(DEFAULT_SETTINGS);pausedAudio.enableStory();await pausedAudio.start();
pausedAudio.story!.update({stage:'return_b5',dark:true,chasing:true,player,dt:.1,robots:[]});await flush();
const pausedFetches=requests.slice(pausedRequests);
assert.ok(pausedFetches.some(p=>p.endsWith('/mus_alert.mp3')),'stage entry prefetches incident music even while a modal pauses playback');
assert.ok(pausedFetches.some(p=>p.endsWith('/mus_chase.mp3')),'stage entry prefetches chase music even while a modal pauses playback');
assert.ok(!pausedFetches.some(p=>p.includes('/run-')),'gameplay foley still waits for the first active frame');
pausedAudio.dispose();
console.log('PASS 10-cue first click, first-frame gameplay/score load, paused stage-entry prefetch, one-chapter prefetch, deferred retry, synchronized singleton music, chase fades, positional robot transitions, curtain pause/resume, capture feedback, jump/landing dedup, shared 16-voice budget, mute/hidden/dispose and old settings');

const resumeRequests=requests.length;
const resumed=new CampusAudio(DEFAULT_SETTINGS);
resumed.enableStory();
const resumedFrame:StoryAudioFrame={...frame,stage:'to_b6',music:'mus_office',dark:false,chasing:false,robots:[]};
resumed.story!.update(resumedFrame); // restore the checkpoint before the first gesture
await resumed.start();resumed.setActive(true);
resumed.story!.update(resumedFrame);await flush();resumed.story!.update(resumedFrame);
assert.equal(resumed.story!.diagnostics.music,'mus_office');
assert.ok(resumed.story!.diagnostics.loops.includes('music:mus_office'));
assert.ok(requests.slice(resumeRequests).some(p=>p.endsWith('/mus_patrol.mp3')),'prefetch the future score as a compressed file');
assert.equal(resumed.buffers.has('mus_patrol'),false,'resuming the office does not decode patrol music before it is needed');
assert.ok(!requests.slice(resumeRequests).some(p=>/mus_(prologue|dinner|invitation)\.mp3$/.test(p)),'resuming the office does not fetch already skipped cinematics');
resumedFrame.dark=true;resumedFrame.music='mus_patrol';
resumed.story!.update(resumedFrame);
assert.ok(resumed.story!.diagnostics.loops.includes('music:mus_office'),'old score continues while replacement decodes');
await flush();resumed.story!.update(resumedFrame);
assert.ok(resumed.story!.diagnostics.loops.includes('music:mus_patrol'),'replacement starts once decoded');
assert.equal(requests.slice(resumeRequests).filter(p=>p.endsWith('/mus_patrol.mp3')).length,1,'decode uses the compressed prefetch instead of requesting it twice');
context.currentTime+=12;resumed.story!.update(resumedFrame);
assert.equal(resumed.buffers.has('mus_office'),false,'retired scores release decoded PCM after crossfade');
assert.ok(resumed.buffers.has('mus_patrol'));
resumed.dispose();
console.log('PASS checkpoint-only score decoding, compressed prefetch reuse, no-gap crossfade and retired PCM release');
