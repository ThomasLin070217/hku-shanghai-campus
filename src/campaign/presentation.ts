import './lawn.css';
import './liveGuardian.css';
import type {OpeningView} from '../opening/contracts';
import {setHidden,setText} from '../ui/dom';
import {BEATS,CHAPTERS,chapterLabel,relayAt,transmission} from './story';
import './presentation.css';

/** Shared by the opening and the campaign. The stage is the only progress
 * source. Messages wait behind chapter cards, puzzles and the pause screen. */
export function createStoryPresentation(stage:HTMLElement,heading:HTMLElement,signal:()=>void){
 const card=document.querySelector<HTMLElement>('.pause-card')!;
 const title=card.querySelector('h2')!,copy=card.querySelector('p')!;
 const eyebrow=card.querySelector<HTMLElement>('.eyebrow')!;
 const track=document.createElement('ol');
 track.className='story-track';
 track.setAttribute('aria-label','Story progress');
 const items=CHAPTERS.map((name,i)=>{
  const item=document.createElement('li');
  item.textContent=i<3?'0'+(i+1):'END';
  item.title=name;
  item.setAttribute('aria-label',name);
  track.append(item);
  return item;
 });
 const task=document.createElement('h3');
 task.className='story-task';
 title.after(track,task);
 const radio=document.createElement('aside');
 radio.className='story-radio';
 radio.setAttribute('role','status');
 radio.hidden=true;
 const sender=document.createElement('strong'),line=document.createElement('p');
 radio.append(sender,line);
 const guide=document.createElement('div');
 guide.className='story-guide';
 guide.hidden=true;
 guide.setAttribute('aria-hidden','true');
 const distance=document.createElement('span');
 guide.append(distance);
 stage.append(radio,guide);
 let heard=0;
 function transmit(message?:string){
  setText(line,message??'');
  remaining=message?9:0;
  played=false;
 }
 let last='',remaining=0,played=false;
 function update(view:OpeningView,dt:number){
  const current=view.campaignStage;
  const key=current??view.story.stage;
  const index=current?BEATS[current].chapter:0;
  const fresh=key==='crowd'&&!view.story.invitation_read&&view.story.elapsedSeconds===0;
  if(key!==last){
   last=key;heard=0;
   const label=chapterLabel(index);
   document.title='BARRIER 2030 · '+label;
   setText(heading,label);
   setText(eyebrow,'ZHANGJIANG, SHANGHAI    /    14 NOV 2030');
   items.forEach((item,i)=>{
    item.classList.toggle('cleared',i<index||key==='done');
    if(i===index)item.setAttribute('aria-current','step');
    else item.removeAttribute('aria-current');
   });
   const message=transmission(view.story,current??null);
   const channel=current?'CAMPUS RELAY':key==='return_b5'||key==='to_b4'?'CACHED MESSAGE':'DINNER GROUP';
   setText(sender,current?channel:'COORDINATOR  /  '+channel);
   transmit(message);
   card.dataset.chapter=String(index);
  }
  if(dt===0){
   card.classList.toggle('story-new',fresh);
   setText(task,chapterLabel(index));
   setText(copy,fresh?'“I’ve saved you a seat. Come find me when you arrive.”':key==='b4_keyboard'?view.detail:view.objective+' · '+view.detail);
  }
  const live=dt>0&&!document.body.dataset.campaignFocus&&(!view.cinema||view.cinema.mode==='off');
  const g=view.guide;
  setHidden(guide,!g||!live);
  if(g&&live){
   guide.style.left=g.left+'%';
   guide.style.top=g.top+'%';
   if(guide.dataset.edge!==g.edge)guide.dataset.edge=g.edge;
   setText(distance,g.meters+' M');
  }
  if(live&&remaining<=0){
   const cue=relayAt(key,view.player[0],view.player[2]);
   if(cue&&cue.index>heard){heard=cue.index;transmit(cue.line);}
  }
  const audible=remaining>0&&live&&!document.querySelector('.campaign-card:not([hidden])');
  setHidden(radio,!audible);
  if(audible){
   if(!played){signal();played=true;}
   remaining-=dt;
  }
 }
 return{update,dispose(){track.remove();task.remove();radio.remove();guide.remove();}};
}
