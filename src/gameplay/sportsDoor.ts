import * as T from 'three';
import type {CampusGame} from '../exploration/game';
import type {createExplorer} from '../exploration/controller';
import {KEYS,keyLabel} from '../exploration/config';
import {SPORTS_DOOR,sportsDoorWorld} from '../model/sportsDoor';
import {SPORTS_HALL_PUZZLE} from './sudokuPuzzle';
import {nearSportsLock,createSportsDoorCore,rescueBannerMarkup} from './sportsDoorCore';
import {CampusAudio} from './audio';
import {DEFAULT_SETTINGS,SAVE_KEY,parseSave} from './save';
import {OPENING_SAVE_KEY,parseOpeningSave} from '../opening/persistence';
import {hasCorePowerCut} from '../lionBoss/mission';
import './sportsDoor.css';

/** A short, replayable rescue. Each visit begins at the east door and has no save writer. */
export function createSportsRescueExperience(explorer:ReturnType<typeof createExplorer>,interact:()=>boolean){
 const {game}=explorer;
 const savedSettings=(()=>{
  try{
   const op=parseOpeningSave(JSON.parse(localStorage.getItem(OPENING_SAVE_KEY)??'null'));
   if(op?.settings)return {...DEFAULT_SETTINGS,...op.settings};
   const sv=parseSave(JSON.parse(localStorage.getItem(SAVE_KEY)??'null'));
   if(sv?.settings)return {...DEFAULT_SETTINGS,...sv.settings};
  }catch{}
  return {...DEFAULT_SETTINGS};
 })();
 const audio=new CampusAudio(savedSettings),events=new AbortController();
 const pause=document.querySelector<HTMLElement>('.pause-card')!;
 const start=pause.querySelector<HTMLButtonElement>('#enter-game')!;
 const next=document.createElement('a');
 next.href='?experience=levels';next.textContent='Back to chapters';next.style.textDecoration='underline';next.hidden=true;
 start.before(next);
 const brief=pause.querySelector('p')!;
 pause.querySelector('h2')!.textContent='Sports Hall Rescue';
 const restored=hasCorePowerCut(new URLSearchParams(location.search).get('device')??'');
 brief.textContent=(restored?'Core power is cut and the rescue route to the sports hall is open. ':'')+'100 students are trapped in the sports hall. You are facing the east door. Press F to inspect the lock, complete the sudoku, then enter the four-digit password.';
 start.textContent='Start the rescue';
 pause.querySelector<HTMLElement>('#session-save')!.textContent='Each visit starts again at the east door.';
 pause.querySelector<HTMLElement>('#experience-settings')!.hidden=true;
 const replay=pause.querySelector<HTMLButtonElement>('#new-game')!;
 replay.textContent='Replay Sports Hall Rescue';
 replay.addEventListener('click',()=>location.reload(),{signal:events.signal});
 function relocate(){
  const door=sportsDoorWorld(game.site.sportsZ),x=door.x+2.6;
  const y=game.body.world.floorAt(x,door.z,0)??0;
  game.body.position.set(x,y,door.z);game.body.velocity.set(0,0,0);
  game.body.grounded=true;game.yaw=Math.PI/2;game.pitch=0;
  explorer.pause('sports_east_door');
 }
 relocate();
 const openSettings=()=>explorer.pause('rescue_briefing');
 const startAudio=()=>{void audio.start();};
 for(const id of ['#enter-game','#enter-compat','#enable-ai']){
  pause.querySelector(id)!.addEventListener('click',startAudio,{signal:events.signal});
 }
 explorer.interactions.add(interact);explorer.computers.add(openSettings);
 let started=false,rescued=false;
 return{
  audio,relocate,openSettings,
  persist(_force=false){/* Standalone rescue is session-only. */},
  update(){
   if(!game.paused&&!started){started=true;start.textContent='Continue the rescue';}
   if(game.doors[SPORTS_DOOR.id]&&!rescued){
    rescued=true;next.hidden=false;start.textContent='Enter the sports hall';
    brief.textContent='The east door is open and 100 students are free. Go inside to look around, or return to the chapters.';
   }
   const p=game.body.position;
   audio.update(explorer.student.gait,game.paused||!explorer.enabled,explorer.world.surface(p.x,p.z,p.y),p,explorer.camera.position,game.yaw);
  },
  dispose(){events.abort();explorer.interactions.delete(interact);explorer.computers.delete(openSettings);audio.dispose();}
 };
}

/** Runtime for the fictional sports-hall east door: prompt, two-stage lock (sudoku, then a
 * numeric password), swing animation, collision toggle and save-backed lock state. All
 * answers live in content/puzzles/sports-hall-lock.json; the model never holds them. */
export function createSportsDoor(options:{root:()=>T.Object3D;game:()=>CampusGame;notify:(text:string)=>void;openPanel:()=>void;closePanel:()=>void;resume:()=>void;persist?:()=>void;standalone?:boolean;campaign?:boolean}){
 const {game,notify}=options;
 const core=createSportsDoorCore({game,notify,persist:options.persist});
 const prompt=document.createElement('div');prompt.id='door-prompt';prompt.hidden=true;prompt.setAttribute('role','status');
 document.querySelector('.stage')!.append(prompt);
 const puzzle=SPORTS_HALL_PUZZLE,pass=puzzle.password;
 const panel=document.createElement('div');panel.id='door-lock-panel';panel.hidden=true;
 panel.innerHTML=`<section role="dialog" aria-modal="true" aria-labelledby="door-lock-title"><header><div><span class="eyebrow">SPORTS HALL · EAST DOOR</span><h2 id="door-lock-title">${puzzle.title}</h2></div><button id="door-lock-close" aria-label="Close the door lock">Close</button></header><div id="door-lock-sudoku-step"><p class="door-lock-lead">${puzzle.lead}</p><div id="door-lock-grid" role="group" aria-label="9 by 9 sudoku, ${puzzle.blanks.length} blanks"></div><div class="door-lock-actions"><button id="door-lock-hint">Hint</button><button id="door-lock-confirm">Confirm</button></div><p id="door-lock-status" role="status"></p></div><div id="door-lock-password-step" hidden><p class="door-lock-lead">${pass.lead}</p><p class="door-lock-hint">Hint: <b>${pass.hint}</b></p><div id="door-lock-code" role="group" aria-label="${pass.length}-digit password"></div><div id="door-lock-keypad" role="group" aria-label="Number keypad"></div><p id="door-lock-code-status" role="status"></p></div></section>`;
 document.body.append(panel);
 const banner=document.createElement('div');banner.id='rescue-banner';banner.hidden=true;
 banner.innerHTML=rescueBannerMarkup(!!options.campaign);
 document.body.append(banner);
 if(options.campaign)for(const node of [prompt,panel,banner])node.classList.add('campaign-door');
 if(options.standalone){
  const actions=document.createElement('p');
  const next=document.createElement('a');next.href='?experience=levels';next.textContent='Back to chapters';next.style.textDecoration='underline';
  const dismiss=document.createElement('button');dismiss.type='button';dismiss.textContent='Stay in the sports hall';
  actions.append(next,'　',dismiss);banner.querySelector('small')!.replaceWith(actions);
  next.addEventListener('click',event=>event.stopPropagation());
 }
 let bannerTimer=0;
 function hideRescue(){banner.classList.remove('show');bannerTimer=window.setTimeout(()=>{banner.hidden=true;},420);}
 function showRescue(){
  banner.hidden=false;
  requestAnimationFrame(()=>{banner.classList.add('show');if(options.standalone)banner.querySelector('a')?.focus();});
  clearTimeout(bannerTimer);if(!options.standalone)bannerTimer=window.setTimeout(hideRescue,8000);
 }
 banner.addEventListener('click',()=>{clearTimeout(bannerTimer);hideRescue();});
 const card=panel.querySelector('section')!,title=panel.querySelector<HTMLElement>('#door-lock-title')!,sudokuStep=panel.querySelector<HTMLElement>('#door-lock-sudoku-step')!,passwordStep=panel.querySelector<HTMLElement>('#door-lock-password-step')!;
 const grid=panel.querySelector<HTMLElement>('#door-lock-grid')!,statusLine=panel.querySelector<HTMLElement>('#door-lock-status')!;
 const codeBox=panel.querySelector<HTMLElement>('#door-lock-code')!,keypad=panel.querySelector<HTMLElement>('#door-lock-keypad')!,codeStatus=panel.querySelector<HTMLElement>('#door-lock-code-status')!;
 const inputs:HTMLInputElement[]=[],slots:HTMLElement[]=[];
 puzzle.rows.forEach((row,r)=>[...row].forEach((digit,c)=>{
  if(digit!=='*'){const cell=document.createElement('div');cell.className='sudoku-cell';cell.textContent=digit;cell.setAttribute('aria-label',`Row ${r+1}, column ${c+1}: ${digit}`);grid.append(cell);return;}
  const blank=puzzle.blanks[inputs.length],input=document.createElement('input');
  input.className='sudoku-cell';input.type='text';input.inputMode='numeric';input.autocomplete='off';input.maxLength=1;input.dataset.blank=String(blank.order);
  input.setAttribute('aria-label',`Blank ${blank.order}, row ${r+1}, column ${c+1}, enter 1–9`);grid.append(input);inputs.push(input);
 }));
 for(let i=0;i<pass.length;i++){const slot=document.createElement('div');slot.className='code-slot';slot.textContent='·';slots.push(slot);codeBox.append(slot);}
 for(const key of ['1','2','3','4','5','6','7','8','9','back','0','ok']){const button=document.createElement('button');button.type='button';button.dataset.key=key;button.textContent=key==='back'?'←':key==='ok'?'Confirm':key;if(key==='ok')button.setAttribute('aria-label','Confirm password');if(key==='back')button.setAttribute('aria-label','Delete one digit');keypad.append(button);}
 let rootRef:T.Object3D|null=null,left:T.Object3D|null=null,right:T.Object3D|null=null,led:T.MeshStandardMaterial|null=null;
 let swing=0,flash=0,opened=false,stage:'sudoku'|'password'='sudoku',sudokuSolved=false,code:string[]=[];
 const isOpen=()=>core.open;
 const setStatus=(el:HTMLElement,text:string,tone:'ok'|'warn'|'error'|''='')=>{el.textContent=text;el.dataset.tone=tone;};
 function renderCode(){slots.forEach((slot,i)=>{slot.textContent=code[i]??'·';slot.classList.toggle('filled',!!code[i]);});codeBox.setAttribute('aria-label',`${pass.length}-digit password, ${code.length} entered`);}
 function showStage(next:'sudoku'|'password'){
  stage=next;const sudoku=next==='sudoku';sudokuStep.hidden=!sudoku;passwordStep.hidden=sudoku;title.textContent=sudoku?puzzle.title:'Door password';
  if(sudoku){inputs[0]?.focus({preventScroll:true});}else{code=[];renderCode();setStatus(codeStatus,'');keypad.querySelector<HTMLButtonElement>('[data-key="1"]')?.focus({preventScroll:true});}
 }
 function reset(){for(const input of inputs)input.value='';setStatus(statusLine,'');code=[];renderCode();setStatus(codeStatus,'');card.classList.remove('shake');}
 function openLock(){
  if(opened)return;opened=true;options.openPanel();panel.hidden=false;reset();showStage(sudokuSolved?'password':'sudoku');
 }
 function closeLock(resume=true){
  if(!opened)return;opened=false;panel.hidden=true;card.classList.remove('shake');options.closePanel();if(resume)options.resume();
 }
 function tryConfirm(){
  if(!opened||stage!=='sudoku')return;
  const digits=inputs.map(input=>input.value.trim());
  const missing=digits.filter(d=>!/^[1-9]$/.test(d)).length;
  if(missing){setStatus(statusLine,`${missing} blanks are still empty.`,'warn');inputs[digits.findIndex(d=>!/^[1-9]$/.test(d))]?.focus();return;}
  if(!core.submitSudoku(digits)){setStatus(statusLine,puzzle.failure,'error');card.classList.remove('shake');void card.offsetWidth;card.classList.add('shake');audio(false);return;}
  sudokuSolved=true;showStage('password');
 }
 function submitPassword(){
  if(!opened||stage!=='password')return;
  if(code.length<pass.length){setStatus(codeStatus,`Enter ${pass.length} digits.`,'warn');return;}
  if(!core.submitPassword(code)){setStatus(codeStatus,pass.failure,'error');code=[];renderCode();card.classList.remove('shake');void card.offsetWidth;card.classList.add('shake');audio(false);return;}
  audio(true);showRescue();closeLock(!options.standalone);
 }
 function pressKey(key:string){
  if(stage!=='password')return;
  if(key==='ok'){submitPassword();return;}
  setStatus(codeStatus,'');
  if(key==='back'){code.pop();renderCode();return;}
  if(code.length>=pass.length){code=[];}
  code.push(key);renderCode();
 }
 // A short beep keeps the lock readable without a new asset. It goes through the page's one
 // mixer, so the player's effects volume and mute apply; the private AudioContext it
 // replaces played straight to the destination and ignored both (S-31).
 function audio(ok:boolean){
  CampusAudio.live?.beep(ok?660:300);
 }
 grid.addEventListener('input',event=>{
  const input=event.target as HTMLInputElement;if(!(input instanceof HTMLInputElement))return;
  const digit=input.value.replace(/[^1-9]/g,'').slice(-1);input.value=digit;
  if(digit){const next=inputs[inputs.indexOf(input)+1];if(next)next.focus();}
  setStatus(statusLine,'');
 });
 grid.addEventListener('keydown',event=>{
  const input=event.target as HTMLInputElement;if(!(input instanceof HTMLInputElement))return;
  if(event.key==='Backspace'&&!input.value){event.preventDefault();const previous=inputs[inputs.indexOf(input)-1];if(previous){previous.value='';previous.focus();}}
  if(event.key==='Enter'){event.preventDefault();tryConfirm();}
 });
 grid.addEventListener('focusin',()=>card.classList.remove('shake'));
 keypad.addEventListener('click',event=>{const button=(event.target as HTMLElement).closest<HTMLButtonElement>('button[data-key]');if(button)pressKey(button.dataset.key!);});
 panel.querySelector('#door-lock-confirm')!.addEventListener('click',tryConfirm);
 panel.querySelector('#door-lock-hint')!.addEventListener('click',()=>setStatus(statusLine,puzzle.hint,''));
 panel.querySelector('#door-lock-close')!.addEventListener('click',()=>closeLock());
 const onDocKey=(event:KeyboardEvent)=>{
  if(!opened)return;
  if(event.key==='Escape'){event.preventDefault();event.stopPropagation();closeLock();return;}
  if(event.key==='Tab'){
   const items=Array.from(panel.querySelectorAll<HTMLElement>('button:not([disabled]),input:not([disabled])')).filter(n=>n.offsetParent!==null);
   if(!items.length)return;
   const first=items[0]!,last=items[items.length-1]!,active=document.activeElement;
   if(event.shiftKey&&(!panel.contains(active)||active===first)){event.preventDefault();last.focus();}
   else if(!event.shiftKey&&(!panel.contains(active)||active===last)){event.preventDefault();first.focus();}
   return;
  }
  if(stage!=='password')return;
  if(/^[0-9]$/.test(event.key)){event.preventDefault();pressKey(event.key);}
  else if(event.key==='Backspace'){event.preventDefault();pressKey('back');}
  else if(event.key==='Enter'){event.preventDefault();submitPassword();}
 };
 document.addEventListener('keydown',onDocKey,true);
 function ensure(){
  const root=options.root();if(root===rootRef&&left)return;rootRef=root;
  const door=root.getObjectByName(SPORTS_DOOR.name);
  left=door?.getObjectByName('Leaf_Left')??null;right=door?.getObjectByName('Leaf_Right')??null;
  const mesh=door?.getObjectByName('Night_door_lock_led');
  led=mesh instanceof T.Mesh&&!Array.isArray(mesh.material)?mesh.material as T.MeshStandardMaterial:null;
  swing=isOpen()?1:0;
 }
 function syncCollision(_g:CampusGame){core.syncCollision();}
 function interact(){
  const g=game();if(g.paused||g.inventoryOpen||g.panel)return false;if(!nearSportsLock(g))return false;
  if(isOpen()){notify('The glass door is open. Walk through.');return true;}
  flash=1;openLock();return true;
 }
 function unlock(silent=false){const nowOpen=core.unlock(silent);if(nowOpen&&!silent){audio(true);showRescue();}return nowOpen;}
 function lock(silent=false){core.lock(silent);}
 function update(dt:number){
  ensure();const g=game(),open=isOpen();
  swing=T.MathUtils.damp(swing,open?1:0,7,Math.min(dt,.1));
  if(left)left.rotation.y=-Math.PI/2+swing*SPORTS_DOOR.swing;
  if(right)right.rotation.y=Math.PI/2-swing*SPORTS_DOOR.swing;
  flash=Math.max(0,flash-dt*2.6);
  if(led){led.emissive.setHex(open?0x37e07a:0xff3b2f);led.color.setHex(open?0x0b2a16:0x2a0f0d);led.emissiveIntensity=1.15+flash*1.9;}
  syncCollision(g);
  const show=!g.paused&&!g.inventoryOpen&&!g.panel&&!open&&nearSportsLock(g);
  prompt.hidden=!show;
  if(show)prompt.textContent=`${keyLabel(KEYS.interact)}  Inspect the lock · Glass door locked`;
  if(opened&&!g.panel)closeLock();
 }
 function dispose(){document.removeEventListener('keydown',onDocKey,true);clearTimeout(bannerTimer);banner.remove();panel.remove();prompt.remove();}
 return{update,interact,unlock,lock,dispose,submitSudoku(digits:string[]){sudokuSolved=core.submitSudoku(digits);return sudokuSolved;},submitPassword:core.submitPassword,core,get open(){return isOpen();},get swing(){return swing;},get state(){return{id:SPORTS_DOOR.id,open:isOpen(),swing:Number(swing.toFixed(3)),panel:opened,stage,sudokuSolved};}};
}
