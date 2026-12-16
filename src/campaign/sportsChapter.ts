import type {ActorBodyGroup} from '../exploration/actorBodies';
import type {Navigation} from '../exploration/navigation';
import {SPORTS_HALL_PUZZLE} from '../gameplay/sudokuPuzzle';
import {createSportsDoorCore,nearSportsLock} from '../gameplay/sportsDoorCore';
import {CROWD,createStudentCrowd} from '../gameplay/studentCrowd';
import {SPORTS_DOOR,SPORTS_HALL,sportsDoorWorld} from '../model/sportsDoor';
import {SITE} from '../model/campusParameters';
import {stageIndex,type CampaignEvent} from './state';
import {createStudentRunout,type StudentRunout,type StudentRunoutWorld} from './studentRunout';
import type {Chapter,ChapterContext} from './types';

/** Outside the sports hall east door, 2.6 m east like `createSportsRescueExperience.relocate`. */
const door=sportsDoorWorld(SITE.sportsZ);
export const SPORTS_ENTRY:Chapter['entry']={point:[door.x+2.6,0,door.z],radius:2.5,event:'reach_sports'};
/**
 * The rescue holds the campaign on `sports` until the crowd has cleared the
 * doorway, so the player watches the run-out; `door_opened` then hands the roll call to the ambassador. The cap keeps an obstacle from stranding the run.
 */
export const RUNOUT_EMIT_CAP=30;
/** Chapter checks attach the chapter with a stubbed explorer; the real game always has a world. */
const HEADLESS_WORLD:StudentRunoutWorld={support:(x,_z,_from)=>x<SPORTS_HALL.x+SPORTS_HALL.eastX?SPORTS_HALL.floorTop:0};
/**
 * The walking leg from the lawn shelter to the east door. It stays in the
 * corridor between the towers, enters the sports strip through the gap between
 * the two court fences (x 17–27.5), then passes north of the tennis nets along
 * z=-106 before turning to the door. Straight lines across the courts are
 * blocked by the nets, so the last bend is deliberate.
 */
export const SPORTS_APPROACH:Chapter['approach']=[
 [1,87],[24,87],[24,-106],[-40,-106],[-40,door.z],[SPORTS_ENTRY.point[0],door.z],
];

/** Both door runtimes (panel + headless core) expose the same campaign surface. */
type SportsDoorRuntime={
 update(dt:number):void;interact():boolean;unlock(silent?:boolean):boolean;lock(silent?:boolean):void;
 submitSudoku(digits:string[]):boolean;submitPassword(entries:string[]|string):boolean;
 dispose():void;readonly open:boolean;readonly state?:Record<string,unknown>|(()=>Record<string,unknown>);
};

/**
 * Chapter 3: the east door that frees the 100 students. In the browser the
 * chapter mounts the real lock panel (sudoku then password) with the campaign
 * banner; headless it uses the same core, so the checks exercise the same
 * answers and the same collision toggle.
 */
export function createSportsChapter():Chapter{
 let ctx:ChapterContext|null=null,doorRuntime:SportsDoorRuntime|null=null,opened=false;
 let outside=0,emitted=false,runTime=0,crowd:ReturnType<typeof createStudentCrowd>|null=null,runout:StudentRunout|null=null;
 let bed='';
 let bodyWorld:Navigation|undefined,bodies:ActorBodyGroup|undefined;
 function syncBodies(){
  const world=ctx?.explorer.world;
  if(world!==bodyWorld){
   bodies?.remove();bodyWorld=world;
   bodies=world?.actorBodies?.add(crowd?.count??0,i=>'sports-student-'+i);
  }
  if(bodies)runout?.syncBodies(bodies.bodies);
 }

 const isOpen=()=>doorRuntime?.open??false;
 /** The rescue owns the score from the walk in until the last student is through the door. */
 function score(name:string|null){
  if(bed===(name??''))return;bed=name??'';
  if(name)ctx?.music?.(name,{loop:true});else ctx?.stopMusic?.();
 }
 /** The crowd cheer is optional and must never block the rescue. It goes through the page's
  * one mixer, so the player's mute, effects volume and pause apply (S-31). */
 function playCheer(){
  if(typeof window==='undefined')return;
  void import('../gameplay/audio').then(({CampusAudio})=>{CampusAudio.live?.playSfx('sfx_crowd_cheer','sfx',.45);},()=>{/* Audio is optional. */});
 }
 function openDoor():{sudoku:boolean;password:boolean;open:boolean}{
  if(!doorRuntime)return{sudoku:false,password:false,open:false};
  const sudoku=doorRuntime.submitSudoku([...SPORTS_HALL_PUZZLE.answer]);
  const password=sudoku&&doorRuntime.submitPassword(SPORTS_HALL_PUZZLE.password.answer);
  doorRuntime.update(0);
  return{sudoku,password,open:doorRuntime.open};
 }
 /** A run restored past the rescue finds the door open and the crowd already outside. */
 function restore(c:ChapterContext){
  if(!doorRuntime||stageIndex(c.stage())<=stageIndex('sports'))return;
  doorRuntime.unlock(true);opened=true;emitted=true;runout?.finish();outside=CROWD.count;
 }
 function attach(c:ChapterContext){
  if(crowd)return;
  ctx=c;
  // The crowd is the same in both runtimes: it waits in the hall before the
  // player reaches the door and runs out when the lock opens below.
  crowd=createStudentCrowd();
  crowd.root.userData.dynamicGameplay=true;
  c.root().add(crowd.root);
  runout=createStudentRunout(crowd,c.explorer.world??HEADLESS_WORLD);
  syncBodies();
  if(typeof document==='undefined'){
   doorRuntime=createSportsDoorCore({game:()=>c.explorer.game,notify:c.notify});
   restore(c);
   return;
  }
  // The panel lives in `sportsDoor.ts`, which imports its stylesheet; loading it
  // on demand keeps this module importable by the headless campaign checks.
  void import('../gameplay/sportsDoor').then(m=>{
   if(ctx!==c)return;
   doorRuntime=m.createSportsDoor({
    root:()=>c.root(),game:()=>c.explorer.game,notify:c.notify,
    openPanel:()=>c.openPanel('door'),closePanel:()=>c.closePanel(),resume:()=>c.resume(),
    standalone:false,campaign:true,
   });
   restore(c);
  }).catch(error=>{c.notify('The door lock could not load.');console.error(error);});
 }
 function update(dt:number){
  const stage=ctx?.stage();
  score(stage==='to_sports'||stage==='sports'?'mus_sports':null);
  doorRuntime?.update(dt);
  // Release the moment the lock opens on the `sports` stage. The walking leg can
  // arrive with the door already open (a per-run door never reset), and the crowd
  // must not run out behind the player's back.
  if(!opened&&ctx?.stage()==='sports'&&isOpen()){
   opened=true;
   runout?.release();
   ctx.sound?.('power_switch',[door.x,1.25,door.z]);
   ctx.notify('The students are running for the gate.');
  }
  runout?.update(dt,ctx?.explorer.game.body?.position);
  syncBodies();
  // Hold `door_opened` until the crowd is through the doorway: the ending's
  // overlay would otherwise hide the whole run-out. The cap keeps a stuck student
  // from stranding the campaign.
  if(opened&&!emitted&&dt>0){
   runTime+=dt;
   let counts=runout?.counts();
   if(!counts)return;
   outside=counts.outside;
   if(runTime>=RUNOUT_EMIT_CAP&&(counts.inside||counts.moving)){
    // Resolve a stranded runner at their assigned stop before enabling clearance.
    runout!.finish();
    syncBodies();
    counts=runout!.counts();outside=counts.outside;
   }
   if(outside===CROWD.count&&!counts.moving&&!counts.inside){
    emitted=ctx?.emit('door_opened')??false;
    if(emitted)playCheer();
   }
  }
 }
 return{
  id:'sports',entry:SPORTS_ENTRY,approach:SPORTS_APPROACH,
  attach,
  update,
  playOptions(){
   const state=doorRuntime?.state;
   const solved=(typeof state==='function'?state():state)?.sudokuSolved;
   const {rows,hint,password}=SPORTS_HALL_PUZZLE;
   const near=!!ctx&&ctx.stage()==='sports'&&!isOpen()&&!!doorRuntime&&nearSportsLock(ctx.explorer.game);
   const interactions=ctx?.stage()==='roll_call'&&outside===CROWD.count?['send_clearance']:[];
   const puzzle=near?(solved?{prefix:'password_',length:password.length,hint:password.hint,lead:password.lead}
     :{prefix:'sudoku_',rows,hint}):undefined;
   return {interactions,mechanic:{near,door:[door.x,1.4,door.z],open:isOpen(),outside,puzzle}};
  },
  playAction(id){
   if(!ctx||!doorRuntime)return false;
   if(ctx.stage()==='roll_call'&&id==='send_clearance')return this.interact();
   if(ctx.stage()!=='sports'||isOpen()||!nearSportsLock(ctx.explorer.game))return false;
   if(/^sudoku_[1-9]{1,9}$/.test(id))return doorRuntime.submitSudoku([...id.slice(7)]);
   return /^password_[0-9]{1,32}$/.test(id)&&doorRuntime.submitPassword(id.slice(9));
  },
  interact(){
   if(ctx?.stage()==='roll_call'){
    if(ctx.explorer.game.paused||!ctx.explorer.enabled||outside!==CROWD.count)return false;
    return ctx.emit('send_clearance');
   }
   if(opened)return true;
   return doorRuntime?.interact()??false;
  },
  objective(stage){
   if(stage==='roll_call')return{text:`${outside} / ${CROWD.count} guests safe · Confirm with F`,evacuated:outside,target:null};
   const open=isOpen();
   return{
    evacuated:open?outside:undefined,
    text:open?`Evacuating · ${outside} / ${CROWD.count} outside`:'Open the sports hall east door',
    target:open?null:[SPORTS_ENTRY.point[0],SPORTS_ENTRY.point[1],SPORTS_ENTRY.point[2]],
   };
  },
  // Restart in the same tab: the next run's Chapter 3 starts at a locked door (the state is not saved).
  detach(){if(bed)ctx?.stopMusic?.();bed="";bodies?.remove();bodies=undefined;bodyWorld=undefined;runout?.dispose();runout=null;crowd?.dispose();crowd=null;doorRuntime?.lock(true);doorRuntime?.update(0);doorRuntime?.dispose();doorRuntime=null;ctx=null;opened=false;emitted=false;runTime=0;outside=0;},
  debug:{
   open:openDoor,
   door(){const state=doorRuntime?.state;return{...(typeof state==='function'?state():state??{}),entry:SPORTS_ENTRY};},
   complete(){ctx?.emit('reach_sports');return openDoor();},
   /** Read-only snapshot for the checks and the owner's visual pass. */
   runout(){return crowd&&runout?{...runout.counts(),crowd:crowd.root.name}:null;},
  },
 };
}
