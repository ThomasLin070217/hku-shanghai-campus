import {N,E,S,W,traceCircuit,type GuardianLink} from './guardianLink';
import './guardianConsole.css';

export function createGuardianConsole(close:()=>void){
 const body=document.createElement('section');
 body.className='guardian-console';
 body.innerHTML=`<section class="guardian-board">
   <b>B4</b><div role="group" aria-label="Signal path"></div><b></b>
  </section>
  <section class="guardian-copy">
   <small></small><h2></h2><p></p>
   <strong role="status"></strong>
   <button type="button" class="guardian-send"></button>
   <button type="button" class="guardian-studio">AI Coding · Chimes</button>
   <button type="button" class="guardian-back">Back to lawn</button>
  </section>
  <section class="guardian-copy refrain-editor" hidden>
   <small>AI CODING · OFFLINE PRESETS</small>
   <h2>Teach it a lullaby</h2>
   <p>Watch a warning first. Pick a signal, compile a response, then press Q during that same warning.</p>
   <div class="refrain-choices">
    <button type="button" data-cue="swipeWarn">Sweep</button>
    <button type="button" data-cue="pulseWarn">Pulse</button>
   </div>
   <label>Intent<input type="text" maxlength="56" autocomplete="off" spellcheck="false" placeholder="Calm the pulse"></label>
   <output aria-live="polite"></output>
   <button type="button" class="guardian-compile">Compile chime</button>
   <button type="button" class="guardian-again">Back to circuits</button>
  </section>`;
 const board=body.querySelector<HTMLElement>('.guardian-board')!;
 const grid=board.querySelector('div')!;
 const send=body.querySelector<HTMLButtonElement>('.guardian-send')!;
 const back=body.querySelector<HTMLButtonElement>('.guardian-back')!;
 const status=body.querySelector('strong')!;
 const directions=[[N,'North','M24 24V0'],[E,'East','M24 24H48'],[S,'South','M24 24V48'],[W,'West','M24 24H0']] as const;
 let link:GuardianLink|null=null;
 const studio=body.querySelector<HTMLButtonElement>('.guardian-studio')!;
 const panel=body.querySelector<HTMLElement>('.refrain-editor')!;
 const main=body.querySelector<HTMLElement>('.guardian-copy')!;
 const input=panel.querySelector('input')!,out=panel.querySelector('output')!;
 const build=panel.querySelector<HTMLButtonElement>('.guardian-compile')!;
 const choices=Array.from(panel.querySelectorAll<HTMLButtonElement>('[data-cue]'));
 const preset=(pulse:boolean)=>pulse?'Calm the pulse':'Settle the sweep';
 function compile(){
  if(!link)return;
  if(!link.compile(input.value)){
   out.textContent='Choose a recorded signal. Only these local presets can run.';return;
  }
  out.textContent='Ready · on '+(link.refrain==='pulseWarn'?'circle':'fan')+' + Q → chime(3 s) · 12 s cooldown';
 }
 studio.onclick=()=>{
  if(!link)return;
  panel.hidden=false;main.hidden=board.hidden=true;
  let first='';
  for(const option of choices){
   const pulse=option.dataset.cue==='pulseWarn';
   option.disabled=!link.heard(pulse?'pulseWarn':'swipeWarn');
   option.textContent=(pulse?'Circle · pulse':'Fan · sweep')+(option.disabled?' · unseen':'');
   if(!first&&!option.disabled)first=preset(pulse);
   option.onclick=()=>{input.value=preset(pulse);out.textContent='Press Compile to equip this chime.';};
  }
  input.value=link.refrain?preset(link.refrain==='pulseWarn'):first;
  out.textContent=first?'Q pauses the matching move. It does not disconnect power.':'Dodge a fan or circle to record it.';
  build.disabled=!first;
 };
 build.onclick=compile;
 input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing&&!build.disabled){e.preventDefault();compile();}};
 panel.querySelector<HTMLButtonElement>('.guardian-again')!.onclick=()=>{if(link)activate(link);};
 const cells=Array.from({length:9},(_,i)=>{
  const button=document.createElement('button');
  button.type='button';
  button.onclick=()=>{link?.turn(i);draw();};
  grid.append(button);return button;
 });
 function draw(){
  if(!link)return;
  const {live,connected}=traceCircuit(link.tiles);
  cells.forEach((cell,i)=>{
   const arms=directions.filter(([mask])=>link!.tiles[i]&mask);
   cell.classList.toggle('live',live.has(i));
   cell.setAttribute('aria-label',`Rotate tile ${i+1}, ${arms.map(a=>a[1]).join(' to ')}${live.has(i)?', powered':''}`);
   cell.innerHTML=`<svg viewBox="0 0 48 48" aria-hidden="true"><path d="${arms.map(a=>a[2]).join('')}"/><circle cx="24" cy="24" r="5"/></svg>`;
  });
  board.classList.toggle('connected',connected);
  send.disabled=!connected;
  status.textContent=connected?'Signal connected':'Open circuit';
 }
 function activate(next:GuardianLink){
  link=next;panel.hidden=true;main.hidden=false;
  studio.textContent='AI Coding · '+(link.refrain?(link.refrain==='pulseWarn'?'Pulse':'Sweep')+' chime ready':'Chimes');
  const {relay,armed,count}=link;
  const routing=!!relay&&!armed;
  body.classList.toggle('routing',routing);
  board.hidden=send.hidden=!routing;
  body.querySelector('small')!.textContent=`B4   /   L001     ·     ${count} OF 2 OFFLINE`;
  body.querySelector('h2')!.textContent=relay?relay.name+' beacon':'Return to the power ring';
  const detail=body.querySelector('p')!;
  if(routing){
   board.querySelector('b:last-child')!.textContent=relay.name[0];
   detail.textContent='Connect B4 to the beacon. Q redirects a red charge. Step behind a fan or outside a circle. Record either cue to write a chime.';
   send.textContent='Arm '+relay.name.toLowerCase()+' beacon';
   draw();
  }else{
   status.textContent=armed?'Beacon armed':'Both feeds disconnected';
   detail.textContent=armed?'Leave the shelter. Q on the red lane sends L001 to the beacon. Use Chimes to interrupt other moves.':'Hold F inside the lit ring while L001 is down. If it recovers, press Q during its next wind-up.';
  }
 }
 send.onclick=()=>{if(link?.send())close();};
 back.onclick=close;
 return {body,activate};
}
