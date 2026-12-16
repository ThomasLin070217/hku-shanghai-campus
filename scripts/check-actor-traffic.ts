import assert from 'node:assert/strict';
import {createNavigation} from '../src/exploration/navigation';
import {STUDENT_BODY as BODY} from '../src/exploration/actorBodies';
import {BUILDINGS,SITE} from '../src/model/campusParameters';
import {createCrowdDirector} from '../src/opening/crowdDirector';
import {crowdArrivals,createHallRouter,dinnerTables,crowdWorld} from '../src/opening/crowdArrivals';
import {dinnerChairPlaces} from '../src/opening/spatialLayout';
import {createOpeningNPCs} from '../src/opening/npcs';
import {approachHall,socialSeats} from '../src/opening/socialWalk';
const world=createNavigation(BUILDINGS,SITE,true),ground=crowdWorld(()=>world);
const cast=createOpeningNPCs(),occupiedCast=cast.root.children.map(o=>({x:o.position.x,z:o.position.z,half:.45}));
const chairs=dinnerChairPlaces(),route=createHallRouter(ground,chairs);
for(const count of [28,52]){
 const seats=socialSeats(ground,count),places=crowdArrivals(count,ground,dinnerTables(world),chairs.concat(occupiedCast));
 const routes=seats.map((_,i)=>{
  const path=approachHall(i),last=path.at(-1)!;
  return path.concat(route(last.x,last.z,places[i]).map(([x,z])=>({x,z})));
 });
 const d=createCrowdDirector({seats,routes,startTarget:()=>0,floorAt:(x,z)=>ground.support(x,z,4),
  sidestepAt:(x,y,z)=>!ground.blocked(x,z,y+.15,.24),
  settleAt:(x,y,z)=>x>62.5&&x<80&&z<-58&&z>-78.2&&y<.4});
 let best=Infinity;
 for(let i=0;i<7200;i++){
  d.frame(i<60?'crowd':'to_b5',.05);
  for(let j=0;j<count;j++)for(let k=j+1;k<count;k++){
   const a=d.students[j],b=d.students[k];
   if(Math.abs(a.y-b.y)>=1.55)continue;
   const gap=Math.hypot(a.x-b.x,a.z-b.z)-BODY.radius*(a.scale+b.scale);
   best=Math.min(best,gap);
   assert.ok(gap>=-.001,`crowd ${count}: ${j} and ${k} overlap by ${-gap} m on tick ${i}`);
  }
  if(d.students.every(s=>s.done))break;
 }
 const stuck=d.students.flatMap((s,i)=>s.done?[]:[{i,x:+s.x.toFixed(2),z:+s.z.toFixed(2),target:s.target,goal:routes[i][s.target]}]);
 console.log(count,'minimum surface gap',best.toFixed(4),'outstanding',stuck.length,stuck.slice(0,12));
 assert.equal(stuck.length,0,`all ${count} people must eventually reach dinner without overlap`);
}
cast.dispose();world.dispose();
