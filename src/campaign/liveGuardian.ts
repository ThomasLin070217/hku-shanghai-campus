export type SignalWindow='chargeRecover'|'swipeRecover'|'pulseRecover';
// One clear cue, then a single non-looping sweep. Values are our encounter's
// balance, not Identity V timings. All three attacks grant the same tolerance.
export const CALIBRATION_LEAD=.45;
export const SWEEP_SECONDS=1.8;
export const PERFECT_HALF_WIDTH=.07;
export const CALIBRATION_NOW_TONE_HZ=988;
const HIT_EPS=1e-8;
export const SIGNAL_WINDOW:Record<SignalWindow,{duration:number;from:number;to:number;caption:string}>={
 chargeRecover:{duration:SWEEP_SECONDS,from:.28,to:.68,caption:'Charge motor exposed'},
 swipeRecover:{duration:SWEEP_SECONDS,from:.25,to:.65,caption:'Sweep servo exposed'},
 pulseRecover:{duration:SWEEP_SECONDS,from:.32,to:.72,caption:'Pulse core exposed'},
};
export const FREEZE_RESERVE=75;
export function createLiveDecoder(deviceId:string){
 const key='hku.lawn.decoder.v1.'+deviceId;
 let progress=0,elapsed=0,current:SignalWindow|null=null,verdict='';
 try{const saved=Number(localStorage.getItem(key));if(Number.isInteger(saved)&&saved>=0&&saved<=100)progress=saved;}catch{}
 const store=()=>{try{if(deviceId)localStorage.setItem(key,String(progress));}catch{}};
 function windowFor(move:SignalWindow){
  if(progress===100||current)return false;
  current=move;elapsed=0;verdict='';return true;
 }
 function interrupt(message=''){current=null;elapsed=0;verdict=message;}
 function tick(dt:number){
  if(!current)return;
  const w=SIGNAL_WINDOW[current],before=(elapsed-CALIBRATION_LEAD)/w.duration;
  elapsed+=Math.max(0,dt);
  if(elapsed+HIT_EPS>=CALIBRATION_LEAD+w.duration){
   interrupt('Missed · progress kept');return 'missed' as const;
  }
  const at=(elapsed-CALIBRATION_LEAD)/w.duration;
  if(before<w.from-HIT_EPS&&at>=w.from-HIT_EPS&&at<=w.to+HIT_EPS)return 'hit-zone' as const;
 }
 function calibrate(){
  if(!current||elapsed<CALIBRATION_LEAD)return false;
  const w=SIGNAL_WINDOW[current];
  const at=(elapsed-CALIBRATION_LEAD)/w.duration,center=(w.from+w.to)/2;
  if(at<w.from-HIT_EPS||at>w.to+HIT_EPS){interrupt(at<w.from?'Too early · progress kept':'Too late · progress kept');return false;}
  const perfect=Math.abs(at-center)<=PERFECT_HALF_WIDTH+HIT_EPS;
  progress=Math.min(100,progress+(perfect?25:20));store();
  interrupt(progress===100?'Override ready · deploy your Agent':perfect?'Perfect · +25%':'Signal locked · +20%');return true;
 }
 function deploy(){if(progress<100)return false;progress=FREEZE_RESERVE;store();interrupt('Agent deployed');return true;}
 return {windowFor,interrupt,tick,calibrate,deploy,
  get state(){
   const w=current?SIGNAL_WINDOW[current]:null,ready=!!w&&elapsed<CALIBRATION_LEAD;
   const at=w?Math.max(0,(elapsed-CALIBRATION_LEAD)/w.duration):0,center=w?(w.from+w.to)/2:0;
   const inZone=!!w&&!ready&&at>=w.from-HIT_EPS&&at<=w.to+HIT_EPS;
   const perfect=inZone&&Math.abs(at-center)<=PERFECT_HALF_WIDTH+HIT_EPS;
   return{progress,verdict,move:current,ready,inZone,perfect,
    caption:ready?'Get ready · wait for the needle':perfect?'Perfect zone · press R':inZone?'Calibrate now · press R':w&&at>w.to?'Too late · wait for next opening':w?.caption??'',
    at,from:w?.from??0,to:w?.to??0,perfectFrom:w?center-PERFECT_HALF_WIDTH:0,perfectTo:w?center+PERFECT_HALF_WIDTH:0};
  }};
}
export type LiveDecoder=ReturnType<typeof createLiveDecoder>;

export function liveGuardianHUD(handlers:{calibrate:()=>void;deploy:()=>void;close:()=>void}){
 if(typeof document==='undefined')return null;
 const panel=document.createElement('aside');panel.className='live-decoder';panel.hidden=true;
 panel.setAttribute('aria-label','MacBook defense decoder');
 panel.innerHTML=`<header><strong>MACBOOK / L001</strong><button class="decoder-close" aria-label="Close MacBook">×</button></header>
 <div class="decoder-label"><span>Defense override</span><output>0%</output></div><div class="decoder-progress"><i></i></div>
 <p role="status"></p><div class="decoder-timing" aria-hidden="true"><i></i><em></em><b></b></div>
 <footer><button class="decoder-hit">R · Calibrate</button><button class="decoder-deploy">Q · Agent freeze</button></footer>`;
 const feedback=document.createElement('div');feedback.className='guardian-impact';feedback.hidden=true;
 feedback.innerHTML='<strong></strong>';
 (document.querySelector('.stage')??document.body).append(panel,feedback);
 const hit=panel.querySelector<HTMLButtonElement>('.decoder-hit')!,deploy=panel.querySelector<HTMLButtonElement>('.decoder-deploy')!,close=panel.querySelector<HTMLButtonElement>('.decoder-close')!;
 const out=panel.querySelector('output')!,status=panel.querySelector('p')!,progress=panel.querySelector<HTMLElement>('.decoder-progress i')!,timing=panel.querySelector<HTMLElement>('.decoder-timing')!,band=timing.querySelector('i')!,perfect=timing.querySelector('em')!,needle=timing.querySelector('b')!;
 // On desktop, leave canvas focus / pointer lock alone. Touch can still tap the real buttons.
 for(const button of [hit,deploy,close])button.addEventListener('pointerdown',e=>e.preventDefault());
 hit.onclick=handlers.calibrate;deploy.onclick=handlers.deploy;close.onclick=handlers.close;
 const write=(el:HTMLElement,label:string)=>{if(el.textContent!==label)el.textContent=label;};
 return{
  show(show:boolean){if(panel.hidden===show)panel.hidden=!show;},
  update(s:LiveDecoder['state'],frozen:boolean,staggered:boolean){
   if(panel.hidden)return;
   write(out,s.progress+'%');progress.style.transform='scaleX('+s.progress/100+')';
   write(status,staggered?'Staggered · step away when steady':frozen?'Guardian frozen · hold F at the power ring':s.caption||s.verdict||'Dodge an attack. Decode during recovery.');
   timing.hidden=!s.move;timing.style.setProperty('--from',s.from*100+'%');timing.style.setProperty('--width',(s.to-s.from)*100+'%');
   timing.dataset.phase=s.ready?'ready':s.perfect?'perfect':s.inZone?'hit':'sweep';
   needle.style.left=s.at*100+'%';band.hidden=!s.move;needle.hidden=s.ready;
   perfect.style.left=s.perfectFrom*100+'%';perfect.style.width=(s.perfectTo-s.perfectFrom)*100+'%';
   hit.disabled=!s.move||s.ready||staggered||frozen;deploy.disabled=s.progress!==100||staggered||frozen;
  },
  impact(label:string){feedback.hidden=false;write(feedback.querySelector('strong')!,label);feedback.classList.remove('firing');void feedback.offsetWidth;feedback.classList.add('firing');},
  hideImpact(){feedback.hidden=true;},
  dispose(){panel.remove();feedback.remove();},
 };
}
