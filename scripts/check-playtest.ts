import assert from 'node:assert/strict';
import {decide,type Mission} from './playtest-policy';
import * as T from 'three';

const CAPTION = 'campaign-playtest';
let checks = 0;

function ok(condition: unknown, label: string): void {
  checks += 1;
  assert.ok(condition, label);
}

function report(summary: Record<string, unknown>): void {
  console.log(JSON.stringify({check: CAPTION, checks, ...summary}));
}

// Node has no browser storage or window: the real writers (relay, mission, world threat) run against these.
const saved=new Map<string,string>();
const storage={getItem:(k:string)=>saved.get(k)??null,setItem:(k:string,v:string)=>{saved.set(k,String(v));},removeItem:(k:string)=>{saved.delete(k);},
 get length(){return saved.size;},key:(i:number)=>[...saved.keys()][i]??null,clear:()=>saved.clear()};
const win=new EventTarget();
Object.assign(globalThis,{localStorage:storage,window:win});

const {CampusGame}=await import('../src/exploration/game');
const {createNavigation}=await import('../src/exploration/navigation');
const {BUILDINGS,SITE}=await import('../src/model/campusParameters');
const {buildSite}=await import('../src/model/buildSite');
const {createCampaignHost}=await import('../src/campaign/host');
const {CAMPAIGN_CHAPTERS}=await import('../src/campaign/chapters');
const {sealWorld}=await import('../src/gameplay/worldThreat');
type ChapterContext=import('../src/campaign/types').ChapterContext;
type Explorer=import('../src/campaign/types').Explorer;

const dt=1/120,device='playtest-mac';
const asset=buildSite(BUILDINGS,SITE,true);
const world=createNavigation(BUILDINGS,SITE,true);
const game=new CampusGame(world,BUILDINGS,SITE);
const camera=new T.PerspectiveCamera(70,16/9,.05,800);
const explorer={game,world,camera,enabled:true,interactions:new Set<()=>void>(),pause(){},enter(){},enterCompat(){},openPanel(){},closePanel(){}} as unknown as Explorer;
const notices:string[]=[],cards:string[]=[];
const atmosphere={release(){},restoreSealed(){},reset(){},startIncident(){},update(){}};
const settled={then(ok?:()=>void){ok?.();return settled;},catch(){return settled;}} as unknown as Promise<void>;
function makeHost(){
 return createCampaignHost({
  context:{scene:new T.Scene(),root:()=>asset.root,explorer,notify:t=>{notices.push(t);},atmosphere:()=>atmosphere as never,
   openPanel:()=>{},closePanel:()=>{},resume:()=>{},card:(k,t)=>{cards.push(k+' · '+t);return settled;}} as Omit<ChapterContext,'stage'|'emit'|'deviceId'>,
  storage,chapters:CAMPAIGN_CHAPTERS,
 });
}
// Isolated browser-less fixture, no bridge to a player's tab or storage.
const host=makeHost();
sealWorld();
host.start(device,'b4_enter');
game.scenario={
 tick:()=>{},snapshot:()=>({}),spawn:()=>{},
 computer:()=>({ok:false,code:'unsupported',message:'fixture'}),
 interact:id=>({ok:host.playAction(id!),code:'interaction',message:String(id)}),
};
ok(!game.acquireControl('test').ok,'grant required');
game.enableAI();game.acquireControl('test');
let count=0,now=Date.now(),stage='';
const seen:string[]=[];
for(let i=0;i<2400;i++){
 for(let j=0;j<24;j++){game.step(dt,now);host.update(dt);now+=dt*1000;}
 const goal=host.objective();
 const m={stage:host.stage(),target:goal?.target??null,route:goal?.route,interactions:[],...host.playOptions()} as Mission;
 if(stage!==m.stage){
  stage=m.stage;seen.push(stage);
  console.log(stage,game.body.position.toArray().map(Math.round));
 }
 if(stage==='done')break;
 if(game.active?.runner&&!m.interactions.includes('redirect'))continue;
 const op=decide(m,game.body.position.toArray());
 if(!op)continue;
 if(game.last?.status==='blocked'||game.last?.operation?.ok===false)throw Error(JSON.stringify({m,at:game.body.position,last:game.last}));
 const result=game.act({...op,commandId:'play-'+(++count),controlEpoch:game.epoch},now);
 ok(result.ok,JSON.stringify(op));
}
game.releaseControl(game.epoch);
ok(stage==='done',JSON.stringify({stage,at:game.body.position,last:game.last,options:host.playOptions()}));
ok(!game.owner,'control released');host.dispose();
report({seen,count});
