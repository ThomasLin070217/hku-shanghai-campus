import * as T from 'three';
import {LION} from '../model/lionParameters';
import {BOSS,CHARGE_WARNING,SWIPE_WARNING,PULSE_WARNING,type CombatState} from '../lionBoss/combat';
import {RELAYS,type GuardianLink} from './guardianLink';

export const INTRO_SECONDS=13;
export const WAKE_AT=4;
const shots=[
 {at:0,tag:'SOUTH LAWN    /    L001',title:'The Lawn Guardian',line:'L001 used to guide us out during fire drills.'},
 {at:WAKE_AT,tag:'COORDINATOR    /    SPORTS HALL',title:'100 students inside',line:'Now it’s keeping the east door locked. Both power feeds run through the lion.'},
 {at:8,tag:'B4    /    MACBOOK LINK',title:'Turn its charge against the lock',line:'C opens Guardian Link. Arm both beacons in turn. Press Q on a red lane. Record a fan or circle to code a chime.'},
];
const ease=(v:number)=>v*v*(3-2*v);
export function directLawn(camera:T.PerspectiveCamera,t:number){
 const wide=camera.aspect<1?1/camera.aspect:1;
 const {x,z}=BOSS;
 if(t<WAKE_AT){
  const k=ease(t/WAKE_AT),angle=.77-.57*k,r=(11-3*k)*wide;
  camera.position.set(x+Math.sin(angle)*r,2.3+k*2.2,z+Math.cos(angle)*r);
  camera.lookAt(x,2.7,z);
 }else if(t<8){
  const k=ease((t-4)/4);
  camera.position.set(x+.85-.68*k,5.65-.31*k,z+(5.85-.94*k)*Math.min(1.75,wide));
  camera.lookAt(x,4.32,z+.8);
 }else{
  const k=ease((t-8)/5);
  camera.position.set(x-2+2*k,8.8-4*k,z+(12.6-1.5*k)*wide);
  camera.lookAt(x,1.25,z+1.1);
 }
 camera.updateMatrixWorld();
}

// Two floor projections, rather than solid obstacles on the walking route.
export function createRelays(scene:T.Scene){
 const root=new T.Group();root.name='L001_relay_projections';root.userData.dynamicGameplay=true;
 const ringGeo=new T.RingGeometry(1.05,1.15,48),gemGeo=new T.OctahedronGeometry(.34);
 const beamGeo=new T.CylinderGeometry(.018,.045,1.65,8);
 const data=RELAYS.map(r=>{
  const color=new T.MeshBasicMaterial({color:0xf3c76d,toneMapped:false,side:T.DoubleSide});
  const ring=new T.Mesh(ringGeo,color),gem=new T.Mesh(gemGeo,color),beam=new T.Mesh(beamGeo,color);
  ring.rotation.x=-Math.PI/2;ring.position.set(r.x,LION.groundY+.055,r.z);
  gem.position.set(r.x,1.8,r.z);beam.position.set(r.x,.99,r.z);
  root.add(ring,gem,beam);
  return {ring,gem,beam,color};
 });
 scene.add(root);
 let prior=0,burst=0;
 return {
  update(link:GuardianLink,t:number,dt:number,visible:boolean){
   root.visible=visible;
   if(!visible)return;
   if(prior!==link.count){prior=link.count;burst=.7;}
   burst=Math.max(0,burst-dt);
   for(const [i,v] of data.entries()){
    const done=i<link.count,on=i===link.count&&link.armed;
    const pulse=i===prior-1?burst/.7:0;
    v.gem.visible=v.beam.visible=!done;
    v.gem.rotation.y=t*1.8;
    v.gem.position.y=1.86+.09*Math.sin(t*3);
    v.gem.scale.setScalar(on?1.35:1);
    v.ring.scale.setScalar(pulse?1+2*(1-pulse):on?1+.1*Math.sin(t*5):1);
    v.color.color.setHex(pulse?0xffffff:done?0x365457:on?0x5affd1:0xffb744);
   }
  },
  dispose(){root.removeFromParent();for(const v of data)v.color.dispose();ringGeo.dispose();gemGeo.dispose();beamGeo.dispose();},
 };
}

export function lawnOverlay(){
 if(typeof document==='undefined')return null;
 const el=document.createElement('aside');el.className='lawn-feed';el.hidden=true;
 el.innerHTML=`<small></small><strong></strong><p></p><div><i></i></div><span>F &nbsp; Skip</span>`;
 const label=el.querySelector('small')!,heading=el.querySelector('strong')!,copy=el.querySelector('p')!,bar=el.querySelector('i')!;
 const set=(node:HTMLElement,text:string)=>{if(node.textContent!==text)node.textContent=text;};
 (document.querySelector('.stage')??document.body).append(el);
 function mode(value:string){
  if(el.dataset.mode===value)return;
  el.hidden=!value;el.dataset.mode=value;
  if(value)document.body.dataset.guardian=value;
  else {delete document.body.dataset.guardian;document.body.removeAttribute('data-chime');}
 }
 return {
  hide:()=>mode(''),
  intro(t:number,live=false){
   mode('intro');
   const shot=shots[t<WAKE_AT?0:t<8?1:2];
   set(label,shot.tag);
   if(live&&shot.at===8){set(heading,'Decode it while it hunts');set(copy,'Open the MacBook with C. Dodge, wait for the cue, then hit R in the gold zone. At 100%, Q sends your Agent. Get to the power ring.');}
   else{set(heading,shot.title);set(copy,shot.line);}
   bar.style.transform='scaleX('+t/INTRO_SECONDS+')';
  },
  field(link:GuardianLink,s:CombatState,line:string,decodeProgress?:number){
   mode('field');
   const warn=(s.phase==='chargeWarn'||s.phase==='pulseWarn'||s.phase==='swipeWarn')&&s.target==='player',open=(decodeProgress!==undefined||link.count===2)&&s.phase==='stunned';
   el.classList.toggle('warning',warn);
   set(label,decodeProgress!==undefined?`L001   /   DEFENSE DECODE ${decodeProgress}%`:`L001   /   WEST ${link.count?'OFF':'ON'}   ·   EAST ${link.count===2?'OFF':'ON'}`);
   set(heading,line);
   if(el.dataset.move!==s.phase)el.dataset.move=s.phase;
   document.body.toggleAttribute('data-chime',decodeProgress===undefined&&s.phase===link.refrain);
   const duration=s.phase==='pulseWarn'?PULSE_WARNING:s.phase==='swipeWarn'?SWIPE_WARNING:CHARGE_WARNING;
   const value=warn?s.remaining/duration:open?(s.submit||s.remaining/(decodeProgress!==undefined?6:12)):(decodeProgress!==undefined?decodeProgress/100:link.count/2);
   bar.style.transform='scaleX('+Math.min(1,value)+')';
  },
  dispose(){mode('');el.remove();},
 };
}
