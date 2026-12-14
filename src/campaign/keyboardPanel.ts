import {B4_PHRASE} from './b4Puzzle';
import {LOOSE_KEYS} from './keyboardRecovery';

export function createKeyboardPanel(press:(key:string)=>unknown,leave:()=>void,chairMode:(action:'toggle'|'sit'|'return')=>void){
 const panel=document.createElement('section');
 panel.className='cds-keyboard';
 panel.setAttribute('role','dialog');
 panel.setAttribute('aria-label','CDS Keyboard Wall');
 panel.innerHTML=`
  <div class="cds-readout"><strong>CDS-1 &nbsp; / &nbsp; CPU 01</strong><output></output></div>
  <div class="cds-key-title" role="status"></div>
  <div class="cds-keys">
   <button type="button" aria-expanded="false" aria-controls="mac-clue">Clue</button>
   <button type="button" aria-expanded="false" aria-controls="loose-keys">Keypad</button>
   <button type="button" class="boot">Enter</button>
   <button type="button">Chairs</button>
   <button type="button" hidden>Sit</button>
   <button type="button" hidden>Return</button>
   <button type="button">Exit</button>
  </div>
  <div id="mac-clue" hidden>MacBook &nbsp; / &nbsp; One letter for yourself. Four for a heart. Three for your school.</div>
  <div id="loose-keys" hidden></div>`;
 const status=panel.querySelector('.cds-key-title')!;
 const display=panel.querySelector('output')!;
 const keys=panel.querySelector<HTMLElement>('#loose-keys')!;
 const [hint,toggle,boot,chairsButton,sit,putBack,exit]=Array.from(panel.querySelectorAll('button'));
 const clue=panel.querySelector<HTMLElement>('#mac-clue')!;
 hint.onclick=()=>{
  clue.hidden=!clue.hidden;
  hint.setAttribute('aria-expanded',String(!clue.hidden));
 };
 toggle.onclick=()=>{
  keys.hidden=!keys.hidden;
  toggle.setAttribute('aria-expanded',String(!keys.hidden));
 };
 boot.onclick=()=>press('Enter');
 exit.onclick=leave;
 chairsButton.onclick=()=>chairMode('toggle');
 sit.onclick=()=>chairMode('sit');
 putBack.onclick=()=>chairMode('return');
 function chairs(active:boolean,seat:{seated:boolean;ready:boolean;label:string}|undefined,typed:string){
  keys.hidden=clue.hidden=true;
  for(const el of [hint,toggle])el.setAttribute('aria-expanded','false');
  hint.hidden=toggle.hidden=boot.hidden=active;
  chairsButton.hidden=!!seat;
  chairsButton.textContent=active?'Puzzle':'Chairs';
  sit.hidden=putBack.hidden=!seat;
  sit.disabled=putBack.disabled=!seat?.ready;
  sit.textContent=seat?.seated?'Stand':'Sit';
  if(!active){update(typed);return;}
  display.textContent=seat?'Seat  /  '+seat.label:'52 STOOLS';
  status.textContent=!seat?'Choose any key on the wall or platform to use as a stool.'
   :seat.seated?'Seated. Use the arrow keys to look around.':'Return the stool to resume the puzzle.';
 }
 const letters=Array.from(LOOSE_KEYS,key=>{
  const el=document.createElement('button');
  el.type='button';el.textContent=key;
  el.onclick=()=>press(key);
  keys.append(el);return el;
 });
 function booting(){
  boot.disabled=true;
  status.textContent='Keys returning to their sockets…';
 }
 function update(typed:string,missing=false){
  letters.forEach(el=>{el.disabled=typed.includes(el.textContent!);});
  const mask=Array.from(B4_PHRASE,k=>typed.includes(k)?k:'_').join('');
  display.textContent=mask[0]+' '+mask.slice(1,5)+' '+mask.slice(5);
  boot.disabled=typed!==B4_PHRASE;
  status.textContent=!boot.disabled?'All keys recovered. Press Enter to start CPU 01.'
   :missing?`Still missing ${B4_PHRASE.length-typed.length} keys. Check the platform.`
   :`${typed.length} / 8   Pick up gold keys in any order, or type the phrase left to right.`;
 }
 (document.querySelector('.stage')??document.body).append(panel);
 panel.addEventListener('click',e=>{
  if(e.detail>0&&panel.isConnected)panel.focus({preventScroll:true});
 });
 panel.addEventListener('keydown',e=>{
  if(e.key!=='Tab')return;
  const options=Array.from(panel.querySelectorAll<HTMLButtonElement>('button:enabled')).filter(b=>b.getClientRects().length);
  const first=options[0],last=options[options.length-1];
  if(e.shiftKey&&(e.target===panel||e.target===first)){e.preventDefault();last.focus();}
  else if(!e.shiftKey&&e.target===last){e.preventDefault();first.focus();}
 });
 panel.tabIndex=-1;panel.focus({preventScroll:true});
 let aside:HTMLDivElement|undefined,done:(()=>void)|undefined;
 function dismiss(){aside?.remove();aside=undefined;done?.();done=undefined;}
 function think(stop:()=>void){
  done=stop;aside=document.createElement('div');aside.className='cds-thought';aside.setAttribute('role','status');
  aside.innerHTML='<span>YOU</span><em>Those stools have letters… Do they fit the empty sockets?</em><button type="button">Skip</button>';
  aside.querySelector('button')!.onclick=dismiss;
  panel.prepend(aside);
 }
 panel.addEventListener('click',dismiss,{capture:true});
 return {think,dismiss,update,booting,chairs,moving:()=>chairsButton.disabled=true,settled:()=>chairsButton.disabled=false,remove:()=>panel.remove()};
}
