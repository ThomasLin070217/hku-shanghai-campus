import assert from 'node:assert/strict';
import {createNavigation} from '../src/exploration/navigation';
import {BUILDINGS,SITE} from '../src/model/campusParameters';
import {crowdArrivals,createHallRouter,dinnerTables,crowdWorld,type Occupied,type Place} from '../src/opening/crowdArrivals';
import {OPENING as O,dinnerChairPlaces} from '../src/opening/spatialLayout';

const navigation=createNavigation(BUILDINGS,SITE,true),hall=O.b5,y=hall.floor+.02;
const world=crowdWorld(()=>navigation);

import {approachHall,socialSeats} from '../src/opening/socialWalk';
import {createCrowdDirector} from '../src/opening/crowdDirector';
for(const count of [52,28]){
 const seats=socialSeats(world,count);
 assert.equal(seats.length,count);
 const routes=seats.map((seat,i)=>{
  const path=approachHall(i);let a:{x:number;z:number}=seat;
  for(const b of path){
   const n=Math.ceil(Math.hypot(b.x-a.x,b.z-a.z)*10);
   for(let j=1;j<=n;j++){
    const x=a.x+(b.x-a.x)*j/n,z=a.z+(b.z-a.z)*j/n,h=world.support(x,z,4);
    assert.ok(h!==null&&!world.blocked(x,z,h+.2,.23),i+' blocked at '+x+','+z+' '+navigation.contacts(x,z,(h??0)+.2).map(o=>o.name));
   }
   a=b;
  }
  return path;
 });
 const d=createCrowdDirector({seats,routes,startTarget:()=>0,floorAt:(x,z)=>world.support(x,z,4),sidestepAt:(x,y,z)=>!world.blocked(x,z,y+.15,.24)});
 for(let i=0;i<180;i++)d.frame('crowd',1/60);
 assert.ok(d.students.filter((s,i)=>Math.abs(s.x-seats[i].x)>.28).length>=3);
 assert.ok(d.students.some((s,i)=>Math.abs(s.x-seats[i].x)<.05));
 for(let i=0;i<5200;i++)d.frame('to_b5',.05);
 // The approach-only fixture ends at one shared door marker; the live game adds
 // distinct routes inside the hall (covered by check-actor-traffic).
 assert.ok(d.students.filter(s=>s.target>=5).length>=Math.floor(count*.8));
 console.log('PASS',count,'plaza students: small groups, stroll, gap, staggered arrival');
}
