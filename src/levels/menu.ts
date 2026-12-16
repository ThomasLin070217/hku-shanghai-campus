import {page} from '../opening/entryHref';
import './menu.css';
import {BEATS,CHAPTERS,chapterLabel} from '../campaign/story';
import {CAMPAIGN_SAVE_KEY,parseCampaignState} from '../campaign/state';
import {OPENING_SAVE_KEY,parseOpeningSave} from '../opening/persistence';
import {campusSignature,setWordmark} from '../campaign/identity';
import entryPhoto from './high-table.jpg';
import pitchPhoto from './sports.jpg';
import axisPhoto from './ending.jpg';
import lawnPhoto from './lawn.webp';
import {getGraphicsQuality,setGraphicsQuality,type GraphicsQuality} from '../viewer/graphicsQuality';
import {clearProgress} from './resetProgress';


function resumeChapter(){
  try{
    const save=parseOpeningSave(JSON.parse(localStorage.getItem(OPENING_SAVE_KEY)??'null'));
    if(!save)return null;
    const campaign=parseCampaignState(JSON.parse(localStorage.getItem(CAMPAIGN_SAVE_KEY)??'null'));
    if(save.story.stage==='complete'&&campaign&&save.slots.some(item=>item?.instanceId===campaign.deviceId)){
      return {chapter:BEATS[campaign.stage].chapter,complete:campaign.stage==='done'};
    }
    return {chapter:0 as const,complete:false};
  }catch{return null;}
}
const resume=resumeChapter();

document.title = 'BARRIER 2030 · HKU Shanghai';

/**
 * Every chapter and checkpoint is the same one-world page: `?experience=opening`. The
 * link keeps the caller's parameters (`shell=1`, `intro`, `tools`, …); a hand-built
 * `?experience=…` dropped them and booted the chapter without the player shell (D-01).
 * Chapter 1 asks for a new run (`fresh=1`) instead of reloading the tab's save (S-09).
 */
const at = (checkpoint: string) => page('opening', {checkpoint});

const photos=[entryPhoto,lawnPhoto,pitchPhoto,axisPhoto];
const checkpoints=[
  ['b5','B5','High Table dinner'],
  ['b6','B6','Fetch the MacBook'],
  ['incident','B5','The incident'],
  ['b4','B4','Emergency control'],
  ['b4-inside','B4','The Keyboard Wall'],
];
const current=resume?.chapter??0;
const cards=CHAPTERS.map((name,i)=>{
  const tag=i===0?'button':'a';
  const action=i===0?'type="button" aria-haspopup="dialog" aria-controls="checkpoints"':`href="${at(['','lawn','sports','ending'][i])}"`;
  return `<${tag} class="chapter" ${action} ${i===current?'aria-current="step"':''}>
    <img src="${photos[i]}" alt="">
    <small>${i===3?'Epilogue':'Chapter 0'+(i+1)}</small>
    <b>${name}</b>
    ${i===0?`<span>${checkpoints.length+1} checkpoints ＋</span>`:''}
  </${tag}>`;
}).join('');

document.querySelector('#app')!.innerHTML = `
  <main class="levels levels-list">
    <header class="levels-heading">
      <a href="${page('survey')}">Campus survey <span aria-hidden="true">↗</span></a>
    </header>
    <section class="briefing" aria-labelledby="levels-title">
      <div class="dateline">Zhangjiang, Shanghai &nbsp;/&nbsp; 14 Nov 2030</div>
      <h1 id="levels-title"></h1>
      <p>The dinner hall is empty. Someone has sealed the campus. Find the missing guests and bring them home.</p>
      <a class="story-start" href="${page('opening')}">
        <b>${resume?.complete?'View credits':resume?'Continue':'Start story'}</b>
        <span>${chapterLabel(current)}</span>
      </a>
    </section>
    <nav aria-labelledby="chapter-label">
      <h2 id="chapter-label">Chapter select</h2>
      <div class="chapters">${cards}</div>
      <dialog id="checkpoints" aria-labelledby="checkpoint-heading">
        <form method="dialog"><button aria-label="Close checkpoints">✕</button></form>
        <small>Chapter 01 &nbsp;/&nbsp; High Table</small>
        <h2 id="checkpoint-heading">Checkpoints</h2>
        <a class="levels-checkpoint" href="${page('opening',{fresh:true})}"><small>01</small>Start at the plaza</a>
        ${resume?'<p>Choosing a checkpoint replaces the story saved on this device.</p>':''}
        ${checkpoints.map(([id,bldg,name])=>`<a class="levels-checkpoint" href="${at(id)}"><small>${bldg}</small>${name}</a>`).join('')}
      </dialog>
    </nav>
    <footer class="levels-reset">
      <span>Keyboard &amp; mouse &nbsp; / &nbsp; Esc to pause</span>
      <label title="Lower 3D resolution and disable shadows"><input type="checkbox" id="low-graphics"> Low graphics</label>
      <button id="reset-progress" type="button">Reset progress</button>
    </footer>
  </main>`;

document.querySelector('.levels-heading')!.prepend(campusSignature());
setWordmark(document.getElementById('levels-title')!);
const dialog=document.querySelector<HTMLDialogElement>('#checkpoints')!;
document.querySelector('button.chapter')!.addEventListener('click',()=>dialog.showModal());

const lowGraphics = document.querySelector<HTMLInputElement>('#low-graphics')!;
function showQuality(quality:GraphicsQuality) {
  lowGraphics.checked = quality === 'low';
  document.querySelectorAll<HTMLAnchorElement>('.levels-list a').forEach(link => {
    const params = new URLSearchParams(link.search);
    if (quality === 'low' || new URLSearchParams(location.search).has('quality')) params.set('quality',quality);
    else params.delete('quality');
    link.search = params.toString();
  });
}
showQuality(getGraphicsQuality());
if(resume)document.querySelectorAll<HTMLAnchorElement>('.levels-list a[href*="checkpoint="],.levels-list a[href*="fresh=1"]').forEach(link=>{
  link.addEventListener('click',event=>{
    if(!confirm('Start from this checkpoint and replace the current story progress on this device?'))event.preventDefault();
  });
});
lowGraphics.addEventListener('change', () => {
  const quality = lowGraphics.checked ? 'low' : 'auto';
  setGraphicsQuality(quality);
  showQuality(quality);
});

// Clear only this game's namespaces (the one list lives in resetProgress.ts):
// the opening save and its slots, everything under hku.*, the lion boss save
// and the campaign save.
document.querySelector<HTMLButtonElement>('#reset-progress')!.addEventListener('click', () => {
  if (!confirm('Reset all local progress for HKU: Barrier 2030 on this device? The opening, chapter and mission saves are cleared.')) return;
  try { clearProgress(localStorage); } catch { /* storage unavailable */ }
  try { sessionStorage.removeItem('hku.campus.prologue.v1'); } catch {}
  location.reload();
});
