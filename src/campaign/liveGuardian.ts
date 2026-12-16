export type SignalWindow='chargeRecover'|'swipeRecover'|'pulseRecover';
export const SIGNAL_WINDOW:Record<SignalWindow,{duration:number;from:number;to:number;caption:string}>={
 chargeRecover:{duration:1.42,from:.40,to:.73,caption:'Charge motor exposed'},
 swipeRecover:{duration:1.24,from:.34,to:.69,caption:'Sweep servo exposed'},
 pulseRecover:{duration:1.36,from:.45,to:.78,caption:'Pulse core exposed'},
};
export const FREEZE_RESERVE=75;
export function createLiveDecoder(deviceId:string){
 const key='hku.lawn.decoder.v1.'+deviceId;
 let progress=0,elapsed=0,current:SignalWindow|null=null,verdict='';
 try{const saved=Number(localStorage.getItem(key));if(Number.isInteger(saved)&&saved>=0&&saved<=100)progress=saved;}catch{}
 const store=()=>{try{if(deviceId)localStorage.setItem(key,String(progress));}catch{}};
 function windowFor(move:SignalWindow){
  if(progress===100)return;
  current=move;elapsed=0;verdict='';
 }
 function interrupt(message=''){current=null;elapsed=0;verdict=message;}
 function tick(dt:number){
  if(!current)return;
  elapsed=Math.min(SIGNAL_WINDOW[current].duration,elapsed+Math.max(0,dt));
  if(elapsed>=SIGNAL_WINDOW[current].duration)interrupt('Signal lost · progress kept');
 }
 function calibrate(){
  if(!current)return false;
  const w=SIGNAL_WINDOW[current];
  const at=elapsed/w.duration,center=(w.from+w.to)/2;
  if(at<w.from||at>w.to){interrupt('Missed · progress kept');return false;}
  const perfect=Math.abs(at-center)<=.075;
  progress=Math.min(100,progress+(perfect?25:20));store();
  interrupt(progress===100?'Override ready · deploy your Agent':perfect?'Perfect · +25%':'Signal locked · +20%');return true;
 }
 function deploy(){if(progress<100)return false;progress=FREEZE_RESERVE;store();interrupt('Agent deployed');return true;}
 return {windowFor,interrupt,tick,calibrate,deploy,
  get state(){const w=current?SIGNAL_WINDOW[current]:null;return{progress,verdict,move:current,caption:w?.caption??'',at:w?elapsed/w.duration:0,from:w?.from??0,to:w?.to??0};}};
}
export type LiveDecoder=ReturnType<typeof createLiveDecoder>;

export function liveGuardianHUD(handlers:{calibrate:()=>void;deploy:()=>void;close:()=>void}){
 if(typeof document==='undefined')return null;
 const panel=document.createElement('aside');panel.className='live-decoder';panel.hidden=true;
 panel.setAttribute('aria-label','MacBook defense decoder');
 panel.innerHTML=`<header><strong>MACBOOK / L001</strong><button class="decoder-close" aria-label="Close MacBook">×</button></header>
 <div class="decoder-label"><span>Defense override</span><output>0%</output></div><div class="decoder-progress"><i></i></div>
 <p role="status"></p><div class="decoder-timing" aria-hidden="true"><i></i><b></b></div>
 <footer><button class="decoder-hit">R · Calibrate</button><button class="decoder-deploy">Q · Agent freeze</button></footer>`;
 const feedback=document.createElement('div');feedback.className='guardian-impact';feedback.hidden=true;
 feedback.innerHTML='<strong></strong>';
 (document.querySelector('.stage')??document.body).append(panel,feedback);
 const hit=panel.querySelector<HTMLButtonElement>('.decoder-hit')!,deploy=panel.querySelector<HTMLButtonElement>('.decoder-deploy')!,close=panel.querySelector<HTMLButtonElement>('.decoder-close')!;
 const out=panel.querySelector('output')!,status=panel.querySelector('p')!,progress=panel.querySelector<HTMLElement>('.decoder-progress i')!,timing=panel.querySelector<HTMLElement>('.decoder-timing')!,band=timing.querySelector('i')!,needle=timing.querySelector('b')!;
 // On desktop mouse, leave canvas focus / pointer lock alone; never suppress touch clicks.
 for(const button of [hit,deploy,close])button.addEventListener('pointerdown',e=>{if(e.pointerType==='mouse')e.preventDefault();});
 hit.onclick=handlers.calibrate;deploy.onclick=handlers.deploy;close.onclick=handlers.close;
 const write=(el:HTMLElement,label:string)=>{if(el.textContent!==label)el.textContent=label;};
 return{
  show(show:boolean){if(panel.hidden===show)panel.hidden=!show;},
  update(s:LiveDecoder['state'],frozen:boolean,staggered:boolean){
   if(panel.hidden)return;
   write(out,s.progress+'%');progress.style.transform='scaleX('+s.progress/100+')';
   write(status,staggered?'Staggered · step away when steady':frozen?'Guardian frozen · hold F at the power ring':s.caption||s.verdict||'Dodge an attack. Decode during recovery.');
   timing.hidden=!s.move;timing.style.setProperty('--from',s.from*100+'%');timing.style.setProperty('--width',(s.to-s.from)*100+'%');
   needle.style.left=s.at*100+'%';band.hidden=!s.move;
   hit.disabled=!s.move||staggered||frozen;deploy.disabled=s.progress!==100||staggered||frozen;
  },
  impact(label:string){feedback.hidden=false;write(feedback.querySelector('strong')!,label);feedback.classList.remove('firing');void feedback.offsetWidth;feedback.classList.add('firing');},
  hideImpact(){feedback.hidden=true;},
  dispose(){panel.remove();feedback.remove();},
 };
}
