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
   <button type="button" class="guardian-back">Back to lawn</button>
  </section>`;
 const board=body.querySelector<HTMLElement>('.guardian-board')!;
 const grid=board.querySelector('div')!;
 const send=body.querySelector<HTMLButtonElement>('.guardian-send')!;
 const back=body.querySelector<HTMLButtonElement>('.guardian-back')!;
 const status=body.querySelector('strong')!;
 const directions=[[N,'North','M24 24V0'],[E,'East','M24 24H48'],[S,'South','M24 24V48'],[W,'West','M24 24H0']] as const;
 let link:GuardianLink|null=null;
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
  link=next;
  const {relay,armed,count}=link;
  const routing=!!relay&&!armed;
  body.classList.toggle('routing',routing);
  board.hidden=send.hidden=!routing;
  body.querySelector('small')!.textContent=`B4   /   L001     ·     ${count} OF 2 OFFLINE`;
  body.querySelector('h2')!.textContent=relay?relay.name+' beacon':'Return to the power ring';
  const detail=body.querySelector('p')!;
  if(routing){
   board.querySelector('b:last-child')!.textContent=relay.name[0];
   detail.textContent='Rotate the tiles to link B4 to the beacon. It will copy your MacBook’s signal. Press Q during the red warning to draw L001 away.';
   send.textContent='Arm '+relay.name.toLowerCase()+' beacon';
   draw();
  }else{
   status.textContent=armed?'Beacon armed':'Both feeds disconnected';
   detail.textContent=armed?'Walk out of the shelter. When you see the red lane, press Q to send L001 into the beacon.':'Hold F inside the lit ring while L001 is down. If it recovers, press Q during its next wind-up.';
  }
 }
 send.onclick=()=>{if(link?.send())close();};
 back.onclick=close;
 return {body,activate};
}
