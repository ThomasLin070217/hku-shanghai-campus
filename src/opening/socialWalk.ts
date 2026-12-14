import type {CrowdSeat} from './crowdDirector';
import type {ArrivalWorld} from './crowdArrivals';

/** Hand-chosen conversation islands. A few empty spaces are left beside them
 * for students strolling in pairs. No person spawns on the CDS demo apron. */
const islands=[
 [54.5,12.5],[51.5,10.9],[49.2,14.1],[57.9,14.2],[53.8,17.4],[45.6,12.6],
 [41.6,15.3],[47.4,17.8],[38.4,12.2],[56.9,19.2],[36.2,16.8],[43.4,19.1],
 [40,19],[45.2,16],[51,20.2],[35,11.7],[43.2,10.9],[37.5,20.4],
 [33.6,14.2],[47.6,20.5],[34.5,20.7],[40.4,10.2],[50.4,17.1],
] as const;
export function socialSeats(world:ArrivalWorld,count:number){
 const out:CrowdSeat[]=[];
 for(const [group,[cx,cz]] of islands.entries()){
  const walk=group%4===1,size=walk?2:3;
  for(let j=0;j<size;j++){
   const a=(group*2.4+j*Math.PI*2/size),r=.79+.08*Math.sin(a*3.42);
   const x=walk?cx:cx+Math.sin(a)*r,z=walk?cz+j*.83:cz+Math.cos(a)*r;
   const drift=walk?1.34:.045;
   const clear=[-1,-.5,0,.5,1].every(k=>{
    const u=x+k*drift,y=world.support(u,z,4);
    return y!==null&&y<.3&&!world.blocked(u,z,y+.2,.29)
     &&!out.some(p=>Math.hypot(Math.max(0,Math.abs(p.x-u)-(p.social?.drift??0)),p.z-z)<.8);
   });
   if(!clear)continue;
   out.push({x,z,yaw:walk?-Math.PI/2:a,scale:.93+.12*(.5+.5*Math.sin(group*1.54+j*2)),
    social:{delay:.45+(group*7.12)%18+j*.56,phase:group*2.18+(walk?0:j*.36),drift}});
   if(out.length===count)return out;
  }
 }
 return out;
}
export function approachHall(index:number){
 const lane=Math.sin(index*2.42)*1.23;
 return [{x:34.1,z:16+lane*.69},{x:24+lane,z:16+lane*.69},
  {x:24+lane,z:-45.4},{x:26+lane,z:-48.6+lane},{x:52,z:-48.6+lane},
  {x:58+lane*.3,z:-52},{x:58+lane*.3,z:-55.5},{x:58,z:-62}];
}
