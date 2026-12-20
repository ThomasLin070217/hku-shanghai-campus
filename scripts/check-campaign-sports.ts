import {SAFE} from '../src/lionBoss/combat';
import {LION} from '../src/model/lionParameters';
/**
 * Task 4 check: the sports hall east door inside the one-world campaign, and the
 * ending sequence that lifts the dome.
 *
 * Headless: real opening-mode campus asset + opening navigation, the real
 * CampusGame physics for the walking leg, the real campaign host and the real
 * world-threat record (with an injected Storage).
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as T from 'three';
import {CampusGame} from '../src/exploration/game';
import {createNavigation} from '../src/exploration/navigation';
import {BUILDINGS,SITE} from '../src/model/campusParameters';
import {buildSite} from '../src/model/buildSite';
import {SPORTS_DOOR,sportsDoorWorld} from '../src/model/sportsDoor';
import {SPORTS_HALL_PUZZLE} from '../src/gameplay/sudokuPuzzle';
import {createCampaignHost} from '../src/campaign/host';
import {CAMPAIGN_CHAPTERS} from '../src/campaign/chapters';
import {CAMPAIGN_SAVE_KEY} from '../src/campaign/state';
import type {ChapterContext,Explorer} from '../src/campaign/types';
import {WORLD_THREAT_KEY,loadWorldThreat,refreshedWorldThreat} from '../src/gameplay/worldThreat';
import {OPENING_SAVE_KEY} from '../src/opening/persistence';
import {clearProgress} from '../src/levels/resetProgress';
import {SPORTS_ENTRY,RUNOUT_EMIT_CAP} from '../src/campaign/sportsChapter';
import {createThreatRefresh} from '../src/opening/threatRefresh';
import {CROWD} from '../src/gameplay/studentCrowd';
import {ENDING_BEATS,ENDING_CLEAR_AT,ENDING_HOLD_SECONDS,ENDING_SECONDS,clearAllProgress,creditsMarkup,playAgain} from '../src/campaign/endingChapter';
import {rescueBannerMarkup} from '../src/gameplay/sportsDoorCore';

let passed=0;
const failures:string[]=[];
function group(name:string,fn:()=>void):void{
 try{fn();passed++;console.log('  ok  ',name);}
 catch(error){failures.push(name);console.log('  FAIL',name,'\n        ',error instanceof Error?error.stack:String(error));}
}

/** localStorage-shaped memory storage shared by the campaign and world threat. */
function memoryStorage(seed:Record<string,string>={}){
 const data=new Map(Object.entries(seed));
 const storage={
  get length(){return data.size;},
  key:(index:number)=>[...data.keys()][index]??null,
  getItem:(key:string)=>data.get(key)??null,
  setItem:(key:string,value:string)=>{data.set(key,value);},
  removeItem:(key:string)=>{data.delete(key);},
  clear:()=>data.clear(),
 };
 return{storage,data};
}

/** The ending chapter writes the world threat through the real localStorage seam. */
function useStorage(storage:unknown){
 Object.defineProperty(globalThis,'localStorage',{value:storage,configurable:true,writable:true});
}

const SEALED_WITH_POWER=JSON.stringify({
 schemaVersion:1,phase:'sealed',sealedAt:1000,purgedAt:null,
 flags:{lionDefeated:true,powerCut:true,localModelCleared:false},
});

/** The opening-mode campus, the same model the campaign renders. */
const asset=buildSite(undefined,undefined,true);
const nav=createNavigation(BUILDINGS,SITE,true);
const game=new CampusGame(nav,BUILDINGS,SITE);
const centre=sportsDoorWorld(SITE.sportsZ);

type AtmosphereFrame={incident:boolean;curtain:boolean;paused:boolean};
/** A promise-shaped gate that fires `.then` synchronously when opened. */
function cardGate(){
 let open=false;const waiting:(()=>void)[]=[];
 const gate={
  then(ok?:()=>void){if(open)ok?.();else if(ok)waiting.push(ok);return gate;},
  catch(){return gate;},
 } as unknown as Promise<void>;
 return{gate,open(){open=true;for(const fn of waiting.splice(0))fn();}};
}
/** An already-settled card: every headless host in this check starts with one. */
function immediateCard(){
 const gate={then(ok?:()=>void){ok?.();return gate;},catch(){return gate;}} as unknown as Promise<void>;
 return gate;
}
function makeHost(seed:Record<string,string>={},card?:(kicker:string,title:string)=>Promise<void>){
 // No door reset between groups: `CampusGame.doors` is a real per-run fact and
 // the chapter must cope with a door that is already open (I4).
 game.body.velocity.set(0,0,0);
 const store=memoryStorage(seed),notices:string[]=[],cards:[string,string][]=[],music:string[]=[];
 const updates:AtmosphereFrame[]=[];
 let released=0;
 useStorage(store.storage);
 const explorer={game,enabled:true,pause(){},enter(){},enterCompat(){},resume(){}} as unknown as Explorer;
 const atmosphere={
  release(){released++;},restoreSealed(){},reset(){},startIncident(){},
  update(_dt:number,state:AtmosphereFrame){updates.push({...state});},
 };
 const host=createCampaignHost({
  context:{
   scene:new T.Scene(),root:()=>asset.root,explorer,notify:text=>notices.push(text),
   atmosphere:()=>atmosphere as never,openPanel:()=>{},closePanel:()=>{},resume:()=>{},
   card:card??((kicker,title)=>{cards.push([kicker,title]);return immediateCard();}),
   music:(name,options)=>{music.push(options?.loop?name+':loop':name);},stopMusic:()=>{music.push('stop');},
  } as Omit<ChapterContext,'stage'|'emit'|'deviceId'>,
  storage:store.storage,chapters:CAMPAIGN_CHAPTERS,
 });
 return{host,store,notices,cards,updates,atmosphere,music,get released(){return released;}};
}

/** Drive the real physics toward a point, exactly like the opening integration check. */
function walkTo(x:number,z:number,max=20000){
 let count=0;
 while(Math.hypot(x-game.body.position.x,z-game.body.position.z)>.12&&count<max){
  game.yaw=Math.atan2(-(x-game.body.position.x),-(z-game.body.position.z));
  game.human={forward:1,right:0,sprint:true};
  game.step(1/120);count++;
 }
 assert.ok(count<max,`blocked walking toward ${x.toFixed(1)},${z.toFixed(1)} at ${game.body.position.toArray().map(n=>n.toFixed(2))} contacts ${JSON.stringify(game.body.contacts)}`);
 return count;
}

/** Drive chapter time until the delayed `door_opened` lands: the run-out holds `sports`. */
function runOut(host:ReturnType<typeof makeHost>['host'],cap=RUNOUT_EMIT_CAP+1){
 game.paused=false;
 let elapsed=0;
 while(host.stage()==='sports'&&elapsed<cap){host.update(1/60);elapsed+=1/60;}
 assert.equal(host.stage(),'roll_call');
 assert.match(host.objective()!.text,/100.*100/);
 assert.equal(host.emit('ending_finished'),false);
 host.update(15);
 assert.equal(host.stage(),'roll_call','no timed auto-confirmation');
 game.paused=true;
 assert.equal(host.interact(),false);
 game.paused=false;
 assert.equal(host.interact(),true,'F sends the all-clear');
 assert.equal(host.stage(),'ending');
 return elapsed;
}

group('(a) the opening-mode campus contains the east door and its collision',()=>{
 const door=asset.root.getObjectByName(SPORTS_DOOR.name);
 assert.ok(door,'the sports east door is built in opening mode');
 assert.ok(door!.getObjectByName('Leaf_Left')&&door!.getObjectByName('Leaf_Right'),'both hinged leaves');
 assert.ok(door!.getObjectByName('Night_door_lock_led') instanceof T.Mesh,'lock LED is present');
 assert.equal(nav.blocked(centre.x,centre.z,0),true,'the closed east door blocks the doorway');
 assert.equal(nav.blocked(centre.x+3,centre.z,0),false,'the approach east of the door is clear');
});

group('(b) the sports chapter attaches the door in opening mode with collision',()=>{
 const {host}=makeHost();
 host.start('mac-device','to_sports');
 host.update(1/120);
 assert.ok(host.attached().includes('sports'),'the walking leg attaches the sports chapter');
 // The crowd is animated gameplay, not static geometry: a scene-registry re-index of the asset
 // must skip its instanced meshes instead of throwing "Unindexed scene mesh".
 const crowd=asset.root.getObjectByName(CROWD.name);
 assert.ok(crowd,'the sports chapter attaches the crowd in opening mode');
 assert.equal(crowd!.userData.dynamicGameplay,true,'the attached crowd root is flagged dynamic gameplay');
 // A run past B4 and the lawn keeps those chapters' aftermath in the world (Task 6, reload past the lawn).
 assert.deepEqual(host.attached(),['b4','lawn','sports'],'passed chapters stay attached, in story order');
 assert.equal(host.chapter(),null,'to_sports is a walking leg');
 assert.equal(nav.doorOpen(SPORTS_DOOR.id),false,'the campaign door starts closed');
 assert.equal(nav.blocked(centre.x,centre.z,0),true,'closed door blocks the campaign body');
});

group('(c) the lawn-to-sports walking leg is walkable on foot along approach',()=>{
 const {host}=makeHost();
 host.start('mac-device','to_sports');
 game.body.position.set(SAFE.x,LION.groundY,SAFE.z);game.body.velocity.set(0,0,0);game.body.grounded=true;game.paused=false;
 let steps=0;
 for(const [x,z] of CAMPAIGN_CHAPTERS.sports().approach){
  steps+=walkTo(x,z);
  host.update(1/120);
 }
 assert.equal(host.stage(),'sports',`the approach reaches SPORTS_ENTRY and emits reach_sports (walked ${(steps/120).toFixed(1)} s)`);
 assert.ok(Math.hypot(game.body.position.x-SPORTS_ENTRY.point[0],game.body.position.z-SPORTS_ENTRY.point[2])<=SPORTS_ENTRY.radius+.2,'the leg ends at the east door');
 assert.ok(steps<20000*6,`the leg is direct enough to be walked in one go (${steps} steps)`);
});

group('(d) the lock validates with the puzzle answers, then the crowded run emits door_opened',()=>{
 const {host,store,music}=makeHost({[WORLD_THREAT_KEY]:SEALED_WITH_POWER});
 host.start('mac-device','to_sports');
 game.body.position.set(...SPORTS_ENTRY.point as [number,number,number]);game.body.velocity.set(0,0,0);
 host.update(1/120);
 assert.equal(host.stage(),'sports');
 assert.ok(music.includes('mus_sports:loop'),'the rescue takes the bed from the walk in');
 const debug=host.debug.sports as unknown as {open:()=>({sudoku:boolean;password:boolean;open:boolean})};
 const result=debug.open();
 assert.deepEqual(result,{sudoku:true,password:true,open:true},'the content file answers open the lock');
 assert.equal(game.doors[SPORTS_DOOR.id],true,'the door state is open');
 host.update(1/120);
 assert.equal(nav.doorOpen(SPORTS_DOOR.id),true,'collision opens with the door');
 assert.equal(nav.blocked(centre.x,centre.z,0),false,'the player can walk through');
 assert.equal(host.stage(),'sports','the stage holds on sports while the crowd runs out');
 const waited=runOut(host);
 assert.equal(host.stage(),'ending','the all-clear moves the campaign to the ending after the run-out');
 assert.ok(waited<=RUNOUT_EMIT_CAP,`the run-out lands within its ${RUNOUT_EMIT_CAP} s cap (${waited.toFixed(2)} s)`);
 const threat=loadWorldThreat({storage:store.storage});
 assert.deepEqual(threat.flags,{lionDefeated:true,powerCut:true,localModelCleared:true},'the ending clears the local model');
 assert.equal(threat.phase,'sealed','the purge waits for the ADMINISTRATOR beat so the dome lifts on screen');
});

group('(e) an already-open door still advances the campaign and the ending finishes',()=>{
 const harness=makeHost({[WORLD_THREAT_KEY]:SEALED_WITH_POWER}),{host,store}=harness;
 // Group (d) opened the door and left it open; a fresh host must not strand the run.
 assert.equal(game.doors[SPORTS_DOOR.id],true,'the door is already open before this host starts');
 host.start('mac-device','to_sports');
 game.body.position.set(...SPORTS_ENTRY.point as [number,number,number]);
 host.update(1/120);
 assert.equal(host.stage(),'sports','reach_sports still arrives with the door open');
 const waited=runOut(host);
 assert.equal(host.stage(),'ending','an open door emits door_opened once the stage is sports (I4), after the run-out');
 assert.ok(waited<=RUNOUT_EMIT_CAP,`the run-out lands within its ${RUNOUT_EMIT_CAP} s cap (${waited.toFixed(2)} s)`);
 assert.equal(loadWorldThreat({storage:store.storage}).phase,'sealed','nothing purges during the rescue hold');
 const lines=ENDING_BEATS.map(beat=>beat.line).join('\n');
 for(const line of ['HKU SUPERCOMPUTER','CPU 01–04 … OFFLINE','CPU 01 ONLINE','CPU 02 ONLINE','CPU 03 ONLINE','CPU 04 ONLINE','SYNCHRONIZATION STARTED…','ALL PROCESSING UNITS ONLINE','ADMINISTRATOR ACCESS RESTORED'])assert.ok(lines.includes(line),`ending shows ${line}`);
 assert.ok(ENDING_BEATS.every((beat,index)=>index===0||beat.at>ENDING_BEATS[index-1].at),'beats are strictly ordered');
 assert.ok(ENDING_SECONDS>=10&&ENDING_SECONDS<=14,`the sequence stays about 12 s (${ENDING_SECONDS})`);
 assert.ok(ENDING_BEATS.some(beat=>beat.release),'a beat releases the dome');
 // The hold must outlast the rescue banner and the host card before the Mac screen.
 host.update(ENDING_HOLD_SECONDS+2);
 host.update(ENDING_SECONDS+1);
 assert.ok(harness.released>=1,'the ending actually calls atmosphere.release()');
 assert.equal(host.stage(),'done','ending_finished closes the campaign');
 assert.equal(loadWorldThreat({storage:store.storage}).phase,'purged','the ending purges a sealed campus with lion+power');
});

group('(f) credits and the campaign rescue banner read correctly',()=>{
 const credits=creditsMarkup();
 // The owner's naming ruling (2026-11-23): one name, "HKU: Barrier 2030", no subtitle; the
 // subtitle slot carries "A CDS campus story". Assert that, not the retired all-caps form.
 for(const text of ['HKU: Barrier 2030','A CDS campus story','Thomas · Harry · Frost · WHL','HKU Shanghai · CDS'])assert.ok(credits.includes(text),`credits show ${text}`);
 assert.doesNotMatch(credits,/BARRIER 2030/,'the credits never carry the retired all-caps title');
 const heading=credits.match(/<h2>([^<]*)<\/h2>/);
 assert.equal(heading?.[1],'HKU: Barrier 2030','the credits heading is exactly the ruled name');
 assert.ok(credits.includes('>Play again<'),'credits offer Play again');
 assert.ok(credits.includes('>Chapters<'),'credits offer Chapters');
 assert.doesNotMatch(credits,/The End/i,'the credits do not pretend the story ends at the sports hall');
 // F6: the review and ?tools=1 shells never add body.game-shell (src/entry.ts:8), so the
 // credits rule itself must hide the .stage-top "Return to checkpoint" button.
 const endingSource=fs.readFileSync(new URL('../src/campaign/endingChapter.ts',import.meta.url),'utf8');
 const creditsRule=endingSource.match(/body:has\(#ending-credits\) :is\(([^)]*)\)\{display:none\}/);
 assert.ok(creditsRule,'the credits hide the stale HUD through one selector list');
 assert.ok(creditsRule![1]!.split(',').includes('.stage-top'),'the credits rule hides .stage-top without body.game-shell');
 const campaignBanner=rescueBannerMarkup(true);
 assert.match(campaignBanner,/students are free/i,'the campaign banner says the students are free');
 assert.match(campaignBanner,/100 students/);
 assert.doesNotMatch(campaignBanner,/The End/i,'the campaign banner does not say The End');
 assert.doesNotMatch(campaignBanner,/experience=levels/,'the campaign banner links nowhere');
 const standaloneBanner=rescueBannerMarkup(false);
 assert.match(standaloneBanner,/The End/i,'the standalone rescue keeps its ending line');
});

group('(g) Play again clears the same keys as Reset progress plus the world threat',()=>{
 const seed:Record<string,string>={
  [OPENING_SAVE_KEY]:'opening',
  [OPENING_SAVE_KEY+'.writer']:'writer',
  [OPENING_SAVE_KEY+'.backup']:'backup',
  'hku.digital-survey.v1':'survey',
  'hku.lion-boss.v1.instance':'lion',
  [CAMPAIGN_SAVE_KEY]:'campaign',
  [WORLD_THREAT_KEY]:SEALED_WITH_POWER,
  unrelated:'keep',
 };
 const reset=memoryStorage(seed);
 const removedByReset=clearProgress(reset.storage);
 // `hku.world.v1` lives under the `hku.` namespace, so Reset progress removes it.
 assert.equal(reset.storage.getItem(WORLD_THREAT_KEY),null,'Reset progress removes the world-threat record');
 const store=memoryStorage(seed);
 const cleared=clearAllProgress(store.storage);
 // Only resetWorldThreat writes a clear record back, so its presence proves the
 // Play-again path called it (removal alone is not enough).
 const written=store.storage.getItem(WORLD_THREAT_KEY);
 assert.ok(written,'Play again writes the world threat back as a clear record');
 assert.equal((JSON.parse(written!) as {phase:string}).phase,'clear','the written record is clear');
 assert.deepEqual([...cleared].sort(),[...removedByReset].sort(),'Play again removes exactly the Reset-progress keys');
 for(const key of removedByReset){
  if(key===WORLD_THREAT_KEY)continue; // written back as a clear record, checked below
  assert.equal(store.storage.getItem(key),null,`${key} is cleared`);
 }
 assert.equal(store.storage.getItem('unrelated'),'keep','unrelated keys survive');
 assert.ok(cleared.includes(CAMPAIGN_SAVE_KEY),'the removed list reports the campaign save');
 assert.ok(cleared.includes(OPENING_SAVE_KEY),'the removed list reports the opening save');
 const threat=loadWorldThreat({storage:store.storage});
 assert.equal(threat.phase,'clear','Play again resets the world threat');
 assert.deepEqual(threat.flags,{lionDefeated:false,powerCut:false,localModelCleared:false},'Play again clears the endgame flags');
});

group('(h) the lock panel carries the opening dark tokens in campaign mode',()=>{
 const css=fs.readFileSync(new URL('../src/gameplay/sportsDoor.css',import.meta.url),'utf8');
 assert.match(css,/#door-lock-panel\.campaign-door/,'the panel has a campaign scope');
 assert.match(css,/--opening-paper:\s*rgba\(8,\s*18,\s*15/,'campaign scope uses the dark opening paper');
 assert.match(css,/--opening-green:\s*#74e6b4/,'campaign scope uses the opening green');
 assert.match(css,/#rescue-banner\.campaign-door/,'the rescue banner has a campaign scope');
});

group('(i) the epilogue holds the banner and leaves the atmosphere to the experience',()=>{
 const harness=makeHost({[WORLD_THREAT_KEY]:SEALED_WITH_POWER}),{host}=harness;
 host.start('mac-device','to_sports');
 game.body.position.set(...SPORTS_ENTRY.point as [number,number,number]);
 host.update(1/120);
 runOut(host);
 assert.equal(host.stage(),'ending');
 const state=()=>(host.debug.ending as unknown as {state:()=>Record<string,unknown>}).state();
 assert.ok(ENDING_HOLD_SECONDS>=3,`the rescue banner is readable for about 3 s (${ENDING_HOLD_SECONDS})`);
 assert.equal(state().started,false,'the Mac screen does not mount over the rescue banner');
 host.update(1);
 assert.equal(state().started,false,'the hold is still running after 1 s');
 host.update(ENDING_HOLD_SECONDS+2);
 assert.equal(state().started,true,'the Mac screen starts after the banner hold');
 host.update(ENDING_CLEAR_AT-0.2);
 assert.equal(state().cleared,false,'the Mac screen is still up while the CPUs come online');
 assert.ok(ENDING_CLEAR_AT<8,'the Mac screen clears before the dome release beat');
 host.update(8.2-ENDING_CLEAR_AT+0.2);
 assert.equal(state().released,true,'the release lands after the ADMINISTRATOR ACCESS RESTORED beat');
 assert.equal(loadWorldThreat({storage:harness.store.storage}).phase,'purged','the release beat purges the campus');
 // I3: the ending must not replace another module's atmosphere.update. If it did,
 // this direct call would record a forced, unsealed frame instead of the caller's.
 const fake=harness.atmosphere,original=fake.update;
 fake.update(1/60,{incident:true,curtain:true,paused:false});
 assert.equal(fake.update,original,'the ending leaves atmosphere.update alone (no monkey-patch)');
 assert.deepEqual(harness.updates.at(-1),{incident:true,curtain:true,paused:false},'the atmosphere sees exactly the frame the experience passes');
});

group('(j) the experience adopts a purge written after its cached sealed frame',()=>{
 const sealed=loadWorldThreat({storage:memoryStorage({[WORLD_THREAT_KEY]:SEALED_WITH_POWER}).storage});
 assert.equal(sealed.phase,'sealed');
 const purged={...sealed,phase:'purged' as const,purgedAt:2000};
 assert.equal(refreshedWorldThreat(sealed,()=>purged).phase,'purged','a purged record wins over the cached sealed frame');
 let reads=0;
 const final=refreshedWorldThreat(purged,()=>{reads++;return sealed;});
 assert.equal(final.phase,'purged','a purged cache is final');
 assert.equal(reads,0,'a purged cache is not re-read');
});

group('(k) the rescue banner is readable before the Mac screen',()=>{
 const gate=cardGate();
 const harness=makeHost({[WORLD_THREAT_KEY]:SEALED_WITH_POWER},()=>gate.gate),{host}=harness;
 host.start('mac-device','to_sports');
 game.body.position.set(...SPORTS_ENTRY.point as [number,number,number]);
 host.update(1/120);
 runOut(host);
 assert.equal(host.stage(),'ending');
 const state=()=>(host.debug.ending as unknown as {state:()=>Record<string,unknown>}).state();
 let elapsed=0;
 const tick=(seconds:number)=>{host.update(seconds);elapsed+=seconds;};
 // The host card covers the banner for its 3.0 s. The banner hold must not run under it.
 for(let i=0;i<30;i++)tick(0.1);
 assert.equal(state().cardResolved,false,'the card is still fading out at 3.0 s');
 assert.equal(state().started,false,'the Mac screen is not up while the card covers the banner');
 assert.equal(state().hold,0,'the banner hold does not run underneath the card');
 gate.open();
 tick(0.1);
 assert.equal(state().cardResolved,true,'the ending sees the card promise resolve');
 assert.ok((state().hold as number)>0,'the banner hold starts only after the card is gone');
 assert.equal(state().started,false);
 let guard=0;
 while(!state().started&&guard<100){tick(0.1);guard++;}
 assert.equal(state().started,true,'the Mac screen mounts after the banner hold');
 assert.ok(elapsed>=6.1&&elapsed<=6.7,`Mac at ${elapsed.toFixed(1)} s = card 3.0 s + banner ${ENDING_HOLD_SECONDS} s`);
});

group('(l) a corrupt world-threat record is not re-read every frame',()=>{
 const sealed=loadWorldThreat({storage:memoryStorage({[WORLD_THREAT_KEY]:SEALED_WITH_POWER}).storage});
 const refresh=createThreatRefresh(1);
 let reads=0;
 let threat=sealed;
 const loadUnchanged=()=>{reads++;return{...sealed};};
 for(let i=0;i<600;i++)threat=refresh(threat,1/60,loadUnchanged);
 assert.equal(threat.phase,'sealed');
 assert.ok(reads>=10&&reads<=11,`600 frames (10 s) cause ~10 reads, not 600 (${reads})`);
 let adopted=0;
 const loadPurged=()=>{adopted++;return{...sealed,phase:'purged' as const,purgedAt:2000};};
 for(let i=0;i<120;i++)threat=refresh(threat,1/60,loadPurged);
 assert.equal(threat.phase,'purged','a mid-run purge is still adopted');
 assert.equal(adopted,1,'the purged record is read once; a purged cache is final');
 // A corrupt record whose repair write is blocked must not log one key per frame.
 const data=new Map<string,string>([[WORLD_THREAT_KEY,'{not json']]);
 const storage={
  get length(){return data.size;},key:(index:number)=>[...data.keys()][index]??null,
  getItem:(key:string)=>data.get(key)??null,
  setItem:(key:string,value:string)=>{if(key!==WORLD_THREAT_KEY)data.set(key,value);},
  removeItem:(key:string)=>{data.delete(key);},
 };
 const corrupt=createThreatRefresh(1);
 let cached=sealed;
 for(let i=0;i<600;i++)cached=corrupt(cached,1/60,()=>loadWorldThreat({storage,now:1_000_000+i}));
 const backups=[...data.keys()].filter(key=>key.startsWith(WORLD_THREAT_KEY+'.unreadable.'));
 assert.ok(backups.length>=1,'the corrupt record is reported once');
 assert.ok(backups.length<=11,`10 s writes ~10 repair keys, not 600 (${backups.length})`);
});

group('(m) a run restored past the sports hall finds the door open, silently (M4)',()=>{
 game.doors[SPORTS_DOOR.id]=false;
 for(const stage of ['roll_call','ending','done'] as const){
  game.doors[SPORTS_DOOR.id]=false;
  const {host,notices}=makeHost({[WORLD_THREAT_KEY]:SEALED_WITH_POWER});
  host.start('mac-device',stage);
  host.update(0);
  assert.equal(game.doors[SPORTS_DOOR.id],true,`at ${stage} the east door is already open`);
  assert.equal(nav.doorOpen(SPORTS_DOOR.id),true,`at ${stage} the doorway collision is open`);
  const counts=(host.debug.sports as unknown as {runout:()=>({inside:number;outside:number;moving:number;crowd:string})}).runout();
  assert.deepEqual({inside:counts.inside,outside:counts.outside,moving:counts.moving},{inside:0,outside:100,moving:0},`at ${stage} the crowd is already outside`);
  assert.deepEqual(notices.filter(n=>/door|lock/i.test(n)),[],`no door notice at ${stage}`);
  host.reset();
 }
 game.doors[SPORTS_DOOR.id]=false;
 const before=makeHost();before.host.start('mac-device','sports');before.host.update(0);
 assert.equal(game.doors[SPORTS_DOOR.id],false,'at sports the door is still locked');
 before.host.reset();
});

group('(n) an in-tab restart relocks the door, so the next Chapter 3 waits for the lock (M3)',()=>{
 game.doors[SPORTS_DOOR.id]=false;
 const first=makeHost({[WORLD_THREAT_KEY]:SEALED_WITH_POWER});
 first.host.start('mac-device','to_sports');
 game.body.position.set(...SPORTS_ENTRY.point as [number,number,number]);game.body.velocity.set(0,0,0);
 first.host.update(1/120);
 assert.equal(first.host.stage(),'sports');
 (first.host.debug.sports as unknown as {open:()=>unknown}).open();
 first.host.update(1/120);
 runOut(first.host);
 assert.equal(first.host.stage(),'ending','the first run opened the door');
 // "Restart opening…" resets the host in the same document (experience.restart).
 first.host.reset();
 assert.equal(game.doors[SPORTS_DOOR.id],false,'restart relocks the door');
 assert.deepEqual(first.notices.filter(n=>/engaged/i.test(n)),[],'the relock is silent');
 const next=makeHost({[WORLD_THREAT_KEY]:SEALED_WITH_POWER});
 next.host.start('mac-device','to_sports');
 game.body.position.set(...SPORTS_ENTRY.point as [number,number,number]);game.body.velocity.set(0,0,0);
 for(let i=0;i<5;i++)next.host.update(1/120);
 assert.equal(next.host.stage(),'sports','the next run\'s Chapter 3 does not complete by itself');
 next.host.reset();
});

group('(p) a reload at done goes straight to the credits, no replay (M1)',()=>{
 const harness=makeHost({[WORLD_THREAT_KEY]:SEALED_WITH_POWER});
 harness.host.start('mac-device','done');
 harness.host.update(1/60);
 const state=(harness.host.debug.ending as unknown as {state:()=>{finished:boolean;started:boolean;clock:number}}).state();
 assert.equal(state.finished,true,'the ending is already finished at done');
 harness.host.update(ENDING_HOLD_SECONDS+ENDING_SECONDS+2);
 assert.equal(harness.released,0,'the dome release does not play again');
 assert.equal(harness.host.stage(),'done');
 harness.host.reset();
});

group('(o) Play again clears progress and starts the game, not the checkpoint (I2)',()=>{
 const {storage,data}=memoryStorage({[CAMPAIGN_SAVE_KEY]:'{}',[OPENING_SAVE_KEY]:'{}',[WORLD_THREAT_KEY]:SEALED_WITH_POWER});
 let target='';
 playAgain(storage,{assign:url=>{target=url;}},'?experience=opening&checkpoint=ending&shell=1&intro=0&quality=low');
 assert.ok(target,'Play again navigates once, on the player\'s click');
 const url=new URL(target,'http://127.0.0.1:5258/?experience=opening&checkpoint=ending');
 assert.equal(url.searchParams.get('experience'),'opening');
 assert.equal(url.searchParams.has('checkpoint'),false,`no checkpoint parameter in ${url.search}`);
 // R-08: the caller's boot parameters survive, like the chapter menus' links (D-01). A
 // dropped `shell=1` booted the review build with the authoring chrome over the game.
 assert.equal(url.searchParams.get('shell'),'1',`Play again keeps shell=1 in ${url.search}`);
 assert.equal(url.searchParams.get('quality'),'low',`Play again keeps the caller's quality in ${url.search}`);
 assert.equal(url.searchParams.get('intro'),'0',`Play again keeps the caller's intro choice in ${url.search}`);
 assert.equal(url.searchParams.get('fresh'),'1',`Play again asks for a new run in ${url.search}`);
 assert.equal(data.has(CAMPAIGN_SAVE_KEY)||data.has(OPENING_SAVE_KEY),false,'progress is cleared first');
 assert.equal(loadWorldThreat({storage}).phase,'clear','the world threat is reset first');
});

if(failures.length){
 console.error(`\ncheck-campaign-sports: ${failures.length} failing group(s): ${failures.join(', ')}`);
 process.exit(1);
}
console.log(`\ncheck-campaign-sports: ${passed} groups passed · ${SPORTS_HALL_PUZZLE.answer} / ${SPORTS_HALL_PUZZLE.password.answer}`);
