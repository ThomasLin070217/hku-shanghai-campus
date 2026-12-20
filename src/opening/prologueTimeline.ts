import {LION} from '../model/lionParameters';
import {STAIR_BACK,stairHeight} from '../model/groundLayout';
import {LANDSCAPE} from '../exploration/config';
/**
 * Prologue narration timeline: the selected recorded lines play back to back with
 * a short gap between them. Pure data math so the cinematic and the check
 * script agree on exactly when each line starts and the narration ends.
 */
export const PROLOGUE_GAP = 0.35;

export interface PrologueClip {
  id: string;
  speaker: 'narrator' | 'player' | 'staff';
  text: string;
  duration: number;
  file: string;
  voiceId: string;
}

export interface PrologueLine extends PrologueClip {
  start: number;
  end: number;
}

/** Lays the clips out in order: first at 0, each next one gap seconds after the
 * previous end. Total is the end of the last line; audioTotal is the recorded
 * time without gaps. A clip with no usable duration is a data error. */
export function prologueTimeline(
  clips: PrologueClip[],
  gap = PROLOGUE_GAP,
): {lines: PrologueLine[]; total: number; audioTotal: number} {
  const lines: PrologueLine[] = [];
  let cursor = 0;
  let audioTotal = 0;
  for (const clip of clips) {
    if (!Number.isFinite(clip.duration) || clip.duration < 0) {
      throw new Error(`prologue clip ${clip.id} has no valid duration`);
    }
    lines.push({...clip, start: cursor, end: cursor + clip.duration});
    cursor += clip.duration + gap;
    audioTotal += clip.duration;
  }
  return {lines, total: lines.length ? lines[lines.length - 1].end : 0, audioTotal};
}

// The edit cuts between separate exterior shots instead of rushing a camera
// through buildings. Only the two poses of the current shot are interpolated.
export type Vec3=[number,number,number];
interface Pose {position:Vec3;look:Vec3}
export interface ExteriorShot {name:string;start:number;end:number;from:Pose;to:Pose}
const smooth=(x:number)=>{const u=Math.min(1,Math.max(0,x));return u*u*(3-2*u);};

export function prologuePath(lines:readonly PrologueLine[]):ExteriorShot[]{
 const [world,dusk,hello]=lines;
 const shots:ExteriorShot[]=[];
 const add=(name:string,start:number,end:number,p:Vec3,l:Vec3,q:Vec3,m:Vec3)=>
  shots.push({name,start,end,from:{position:p,look:l},to:{position:q,look:m}});
 const lionAt=world.end*.58,closeAt=dusk.start+dusk.duration*.31;
 const stepsAt=dusk.start+dusk.duration*.60,guestAt=hello.start-4.7;
 add('aerial',0,lionAt,[-28,126,235],[10,24,-32],[-8,94,172],[5,21,-30]);
 add('lion',lionAt,dusk.start,[-7.1,LION.groundY+3.97,LION.z+11.6],[LION.x,LION.groundY+3.12,LION.z],[3.2,LION.groundY+3.27,LION.z+9.7],[LION.x,LION.groundY+3.52,LION.z]);
 add('hall',dusk.start,closeAt,[16,22,-6],[0,12,-54],[5,15,-15],[0,13,-54]);
 add('crest',closeAt,stepsAt,[-13,18.5,-40],[-9.5,18.5,-54],[-7,17.1,-40],[-8,18,-54]);
 add('steps',stepsAt,guestAt,[4.9,1.8,-26.1],[0,10,-54],[4.4,2.14,-29.5],[0,10,-54]);
 add('greeting',guestAt,hello.start,[4.4,2.14,-29.5],[3.96,2.926,-31.95],[4.4,2.14,-29.5],[4.67,2.33,-31.9]);
 add('host',hello.start,hello.end,[4.4,2.14,-29.5],[4.67,2.33,-31.9],[4.4,2.14,-29.5],[4.67,2.33,-31.9]);
 return shots;
}
export function exteriorPose(shots:readonly ExteriorShot[],t:number,reduced=false){
 const i=shots.findIndex(s=>s.end>t);
 const shot=shots[i<0?shots.length-1:i];
 const u=reduced?(shot.name==='greeting'?1:.5):smooth((t-shot.start)/(shot.end-shot.start));
 const mix=(a:Vec3,b:Vec3):Vec3=>a.map((v,j)=>v+(b[j]-v)*u) as Vec3;
 return {position:mix(shot.from.position,shot.to.position),look:mix(shot.from.look,shot.to.look),name:shot.name};
}
/** Walk straight down the clear east stair lane, never through the central handrail. */
export function hostPose(t:number,greeting:number){
 const u=Math.max(0,Math.min(1,(t-greeting+4.7)/4.5));
 const z=-37.2+5.3*u,x=5.85-1.18*u;
 const y=stairHeight(Math.floor((z-STAIR_BACK)/LANDSCAPE.stairRun));
 return {x,y,z,yaw:Math.atan2(x-4.4,z+29.5),visible:t>=greeting-7.85,walking:u>0&&u<1};
}
