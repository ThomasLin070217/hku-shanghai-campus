import {OPENING as O,DINNER_LAYOUT} from '../opening/spatialLayout';
import {B4_OFFICE} from '../opening/b4Office';
import {B4_LOUNGE} from '../opening/b4Layout';
import {SPORTS_HALL} from '../model/sportsDoor';
import {SITE} from '../model/campusParameters';
import {PITCH} from '../model/groundLayout';

export type Point={x:number;y:number;z:number};
export type Floor='grass'|'paving'|'wood'|'carpet';
// Wet sends for the two fixed stereo responses. Approximate by room volume
// and furnishings, not measured impulse responses of the actual buildings.
const rooms={
 outside:[0,0],shuttle:[.17,0],lobby:[.22,.15],dinner:[.14,.25],
 office:[.16,.025],relay:[.25,.13],gym:[.16,.36],
} as const;
export type Room=keyof typeof rooms;
function inside({x,z}:Point,r:{x0:number;x1:number;z0:number;z1:number}){
 return x>=r.x0&&x<=r.x1&&z>=r.z0&&z<=r.z1;
}
export function roomAt(p:Point):Room{
 const {x,y,z}=p,b=O.bus;
 if(y>=b.floor-.15&&Math.abs(x-b.x)<b.length/2&&Math.abs(z-b.z)<b.width/2)return 'shuttle';
 if(inside(p,O.b5))return x>DINNER_LAYOUT.partitionX?'dinner':'lobby';
 if(y>=B4_OFFICE.floorTop-.3&&inside(p,B4_OFFICE.interior))return 'office';
 if(inside(p,O.b4))return 'relay';
 if(Math.abs(x-SPORTS_HALL.x)<SPORTS_HALL.width/2&&Math.abs(z-SITE.sportsZ)<SPORTS_HALL.depth/2)return 'gym';
 return 'outside';
}
export function floorAt(p:Point,base:'grass'|'paving',room:Room):Floor{
 if(room==='dinner')return 'wood';
 if(room==='office'||room==='shuttle')return 'carpet';
 if(room==='relay'&&inside(p,B4_LOUNGE.plinth))return 'wood';
 if(Math.abs(p.x-PITCH.x)<PITCH.width/2&&Math.abs(p.z-SITE.sportsZ)<12.5)return 'grass';
 return base;
}

// A few asymmetric wall returns followed by a diffuse, high-frequency damped
// tail. Build once per context. A fixed seed keeps repeat renders comparable.
function response(c:AudioContext,long:boolean){
 const rate=c.sampleRate,decay=long?1.28:.32;
 const ir=c.createBuffer(2,Math.ceil(rate*decay),rate);
 let seed=long?32709:183;
 for(let ear=0;ear<2;ear++){
  const data=ir.getChannelData(ear);
  let low=0,energy=0;
  for(let i=0;i<data.length;i++){
   const t=i/rate;
   seed=(Math.imul(1664525,seed)+1013904223)>>>0;
   low+=((seed/2147483648-1)-low)*(.43-.32*t/decay);
   data[i]=low*Math.max(0,Math.min(1,(t-(long?.032:.008))/.018))*Math.exp(-6.91*t/decay);
   energy+=data[i]**2;
  }
  const scale=.78/Math.sqrt(energy);
  for(let i=0;i<data.length;i++)data[i]*=scale;
  [7,13,19,31,43].forEach((ms,j)=>{
   const time=(ms*(long?2.4:1)+ear*(j%2?1.7:-.8))/1000;
   data[Math.round(rate*time)]+=(j%2?-.36:.42)*Math.exp(-j*.34);
  });
 }
 return ir;
}
export function roomSends(c:AudioContext,steps:GainNode,sfx:GainNode,master:GainNode){
 const paths=[false,true].map(long=>{
  const input=c.createGain(),convolver=c.createConvolver(),out=c.createGain();
  input.gain.value=out.gain.value=0;
  convolver.normalize=false;convolver.buffer=response(c,long);
  steps.connect(input);sfx.connect(input);input.connect(convolver);convolver.connect(out);out.connect(master);
  return {input,convolver,out};
 });
 let current:Room|undefined;
 return{
  set(room:Room|undefined){
   if(room===current)return;
   current=room;
   paths.forEach(({input,out},i)=>{
    const t=c.currentTime;
    input.gain.cancelScheduledValues(t);out.gain.cancelScheduledValues(t);
    if(!room){input.gain.value=out.gain.value=0;return;}
    input.gain.setTargetAtTime(rooms[room][i],t,.075);
    out.gain.setTargetAtTime(room==='outside'?0:1,t,.085);
   });
  },
  dispose(){for(const {input,convolver,out} of paths){input.disconnect();convolver.disconnect();out.disconnect();}},
 };
}

// Preserve the original attack and add a quieter, slightly stretched sole contact.
// This replaces the decoded mono buffer, never the files or the gait event.
export function prepareStep(c:AudioContext,name:string,source:AudioBuffer){
 const m=/^(step|run)-(grass|paving|wood|carpet)-(\d)$/.exec(name);
 if(!m||!source.getChannelData)return source;
 const [,pace,floor,variant]=m,run=pace==='run',rate=source.sampleRate;
 const dry=source.getChannelData(0);
 const delay=Math.round(rate*((run?.041:.067)+Number(variant)*.004));
 const dest=c.createBuffer(1,delay+Math.ceil(dry.length*1.22),rate);
 const data=dest.getChannelData(0);
 let low=0,power=0,peak=0;
 for(let i=0;i<data.length;i++){
  const tail=dry[Math.floor((i-delay)/1.22)]??0;
  low+=(tail-low)*.36;
  const v=(dry[i]??0)+low*(floor==='grass'?.62:.39);
  data[i]=v;peak=Math.max(peak,Math.abs(v));power+=v*v;
 }
 const level=(run?.033:.022)*(floor==='carpet'?.72:1);
 const gain=Math.min(10,.46/(peak||1),level/Math.sqrt((power||1)/(.2*rate)));
 for(let i=0;i<data.length;i++)data[i]*=gain;
 return dest;
}
