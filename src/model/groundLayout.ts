import type {SiteParameters} from './campusParameters';
import {VIDEO_DETAILS as V} from './videoDetailsParameters';
import {LANDSCAPE as L} from '../exploration/config';
import {COLUMN_X,MID_TOWER_Z,CDS1_DEPTH} from './scaleCalibration';

/** Shared render / navigation footprints. Metres, axis aligned, no stacked junctions. */
export interface GroundRect {x:number;z:number;width:number;depth:number}
export const DRIVE_RECTS:GroundRect[]=[
 ...[-94,94].map(x=>({x,z:0,width:7,depth:193})),
 ...[-47.9,98].map(z=>({x:0,z,width:188,depth:7})),
];
// IMG_4462 00:04/00:12, IMG_4463 00:01: continuous swept granite edge,
// local entry treads and adjacent striped stone. Positions and dimensions are visual estimates.
export const SOUTH_LAWN={halfWidth:14,north:10,south:94,radius:3,top:.13,kerb:.50,kerbTop:.14};
export const LAWN_ENTRY={side:1,north:76.75,south:79.25,
 treads:[{inside:0,outside:.22,top:.112},{inside:.22,outside:.50,top:.089}]};
export const LAWN_WALK_TOP=.07;
export type LawnPoint=[x:number,z:number];
const edgeKeys=[10,60,66,70,73,76.75,79.25,83,86,89,91];
const smooth=(t:number)=>t*t*(3-2*t);
function shoulder(side:number,z:number){
 const up=z<=76.75?smooth(Math.min(1,Math.max(0,(z-70)/6.75))):1-smooth(Math.min(1,(z-76.75)/12.25));
 return up*(side>0?1.16:.73);
}
// Sampled once; the same piecewise-linear sections determine meshes and physics.
export function lawnSide(side:number,offset=0):LawnPoint[]{
 const l=SOUTH_LAWN,c=l.south-l.radius;
 const zs=[l.north-offset,...edgeKeys.slice(1)];
 return [...zs.map(z=>[side*(l.halfWidth+offset+shoulder(side,z)),z] as LawnPoint),
  ...Array.from({length:24},(_,i)=>{
   const angle=(i+1)*Math.PI/48;
   return [side*(l.halfWidth-l.radius+(l.radius+offset)*Math.cos(angle)),c+(l.radius+offset)*Math.sin(angle)] as LawnPoint;
  })];
}
const inner=[lawnSide(-1),lawnSide(1)],outer=[lawnSide(-1,SOUTH_LAWN.kerb),lawnSide(1,SOUTH_LAWN.kerb)];
export function lawnEdgeAt(side:number,z:number,offset=0){
 const points=(offset===0?inner:offset===SOUTH_LAWN.kerb?outer:null)?.[side>0?1:0]??lawnSide(side,offset);
 let lo=0,hi=points.length-1;
 if(z<=points[lo][1])return points[lo][0];
 if(z>=points[hi][1])return points[hi][0];
 while(hi-lo>1){const mid=(lo+hi)>>>1;if(z<points[mid][1])hi=mid;else lo=mid;}
 const [x0,z0]=points[lo],[x1,z1]=points[hi];
 return x0+(x1-x0)*(z-z0)/(z1-z0);
}
export function lawnSupport(x:number,z:number){
 const l=SOUTH_LAWN,side=x<0?-1:1,ax=Math.abs(x);
 if(z<l.north-l.kerb||z>l.south+l.kerb||ax>16||ax>Math.abs(lawnEdgeAt(side,z,l.kerb)))return 0;
 const edge=Math.abs(lawnEdgeAt(side,z));
 if(z>=l.north&&z<=l.south&&ax<=edge)return l.top;
 if(side===LAWN_ENTRY.side&&z>=LAWN_ENTRY.north&&z<=LAWN_ENTRY.south){
  return LAWN_ENTRY.treads.find(t=>ax-edge<=t.outside+1e-8)?.top??0;
 }
 return l.kerbTop;
}
export function lawnWalkRange(s:SiteParameters){return [Math.max(12,s.plazaZ+s.plazaRadiusZ+2),94.5] as const;}
export function lawnWalkInner(side:number,z:number){
 // Straighten the path's terminal apron without turning the lawn's corner square.
 return Math.abs(lawnEdgeAt(side,Math.min(z,91),SOUTH_LAWN.kerb));
}
export function lawnWalkSupport(s:SiteParameters,x:number,z:number){
 const [start,end]=lawnWalkRange(s);if(z<start||z>end||Math.abs(x)<14||Math.abs(x)>18.8)return 0;
 const edge=lawnWalkInner(Math.sign(x)||1,z),ax=Math.abs(x);
 return ax>=edge-1e-8&&ax<=18.8+1e-8?LAWN_WALK_TOP:0;
}
export const GRAND_STAIR_FOOTPRINT:GroundRect={x:0,z:-39.4,width:30,depth:24};
export function contains(r:GroundRect,x:number,z:number){return Math.abs(x-r.x)<=r.width/2+1e-8&&Math.abs(z-r.z)<=r.depth/2+1e-8;}
export function subtractRects(base:GroundRect,cuts:GroundRect[]):GroundRect[]{
 let pieces=[base];
 for(const cut of cuts)pieces=pieces.flatMap(r=>{
  const x0=r.x-r.width/2,x1=r.x+r.width/2,z0=r.z-r.depth/2,z1=r.z+r.depth/2;
  const a=Math.max(x0,cut.x-cut.width/2),b=Math.min(x1,cut.x+cut.width/2),c=Math.max(z0,cut.z-cut.depth/2),d=Math.min(z1,cut.z+cut.depth/2);
  if(a>=b||c>=d)return[r];
  return[[x0,a,z0,z1],[b,x1,z0,z1],[a,b,z0,c],[a,b,d,z1]].filter(([l,h,n,s])=>h-l>1e-7&&s-n>1e-7).map(([l,h,n,s])=>({x:(l+h)/2,z:(n+s)/2,width:h-l,depth:s-n}));
 });
 return pieces;
}
export function driveSections(){return DRIVE_RECTS.map((r,i)=>({id:`R00${i+1}`,name:['西侧车道','东侧车道','北侧横向车道','南侧横向车道'][i],parts:subtractRects(r,[GRAND_STAIR_FOOTPRINT,...DRIVE_RECTS.slice(0,i)])}));}
export function driveLayout(){return driveSections().flatMap(s=>s.parts);}
export function promenadeCuts(index:number){return [...DRIVE_RECTS,...V.promenade.slice(0,index)];}
export function promenadeLayout(){return V.promenade.flatMap((r,i)=>subtractRects(r,promenadeCuts(i)));}
/**
 * The planting strips between the three tower rows. The middle strip is the one
 * between CDS-1 (B04) and Building 5 (B05), so two things matter there:
 *  - it fits in the narrow verge between R003 and the north wall;
 *  - it opens a 5 m gap on each tower door axis (x = ±COLUMN_X), so the walk out
 *    of the Building 5 door is a path rather than a wall.
 * Render (buildSite) and collision (exploration/navigation) both read this.
 */
const northVerge=MID_TOWER_Z-CDS1_DEPTH/2-1.85;
export const PLANTING_BED={width:55,depth:3.5,rows:[-94,northVerge,92],middleRow:northVerge,gapWidth:5,vergeDepth:.8,axes:[-COLUMN_X,COLUMN_X]};
export function plantingBedLayout():GroundRect[]{
 const out:GroundRect[]=[];
 for(const z of PLANTING_BED.rows)for(const x of PLANTING_BED.axes){
  if(z!==PLANTING_BED.middleRow){out.push({x,z,width:PLANTING_BED.width,depth:PLANTING_BED.depth});continue;}
  const segment=(PLANTING_BED.width-PLANTING_BED.gapWidth)/2,offset=PLANTING_BED.gapWidth/2+segment/2;
  for(const sign of [-1,1])out.push({x:x+sign*offset,z,width:segment,depth:PLANTING_BED.vergeDepth});
 }
 return out;
}

/** IMG_4379: staircase above a cross passage. Opening-only position/size estimates. */export const OPENING_STAIR_PASSAGE={x:0,z:-49,width:30,depth:3.2,clearHeight:3.2,source:'IMG_4379.MOV 00:01–00:09; topology observed, dimensions estimated'};
export function stairPassageSlabBottom(z:number,depth:number,top:number){
 const p=OPENING_STAIR_PASSAGE;
 return top>p.clearHeight+.15&&z+depth/2>p.z-p.depth/2&&z-depth/2<p.z+p.depth/2?p.clearHeight:0;
}

// A016. Each paving segment has radial ends and straight chords between them.
// The path stays inside the existing east kerb at x=20.6 on the default site.
export const EAST_WALK={offset:3.65,width:3.6,from:-62*Math.PI/180,to:66*Math.PI/180,segments:26,height:.04};
const stride=(EAST_WALK.to-EAST_WALK.from)/EAST_WALK.segments;
export function axisWalkSupport(s:SiteParameters,x:number,z:number){
 const dx=Math.abs(x-s.plazaX),dz=z-s.plazaZ,c=EAST_WALK;
 const inner=c.offset-c.width/2,outer=c.offset+c.width/2;
 if(dx>s.plazaRadiusX+outer||Math.abs(dz)>s.plazaRadiusZ+outer)return 0;
 // Test against the two polygonal arcs, including the end cuts on ellipses.
 function inside(offset:number){
  const u=dx/(s.plazaRadiusX+offset),v=dz/(s.plazaRadiusZ+offset);
  const a=Math.atan2(v,u),mid=c.from+(Math.floor((a-c.from)/stride)+.5)*stride;
  return u*Math.cos(mid)+v*Math.sin(mid)<=Math.cos(stride/2);
 }
 if(!inside(outer)||inside(inner))return 0;
 const end=(a:number)=>(dz-s.plazaRadiusZ*Math.sin(a))*Math.cos(a)-(dx-s.plazaRadiusX*Math.cos(a))*Math.sin(a);
 return end(c.from)>=0&&end(c.to)<=0?c.height:0;
}

// C08 and Nov 21. Loops belong on individual seating platforms. The observed
// stagger is reproduced with estimated offsets, keeping the middle flight clear.
export const STAIR_EDGE=L.stairWidth/2-.09;
export const STAIR_BACK=L.stairStartZ-L.stairRun/2;
export const STAIR_FRONT=STAIR_BACK+L.stairCount*L.stairRun;
export const stairHeight=(i:number)=>(L.stairCount-i)*L.stairRise;
export const seatCentre=(i:number)=>L.stairStartZ+(i+1)*L.stairRun;
export const stairLoops=Array.from({length:L.stairCount/3},(_,j)=>[-1,1].map(side=>({
 x:side*(L.stairWalkWidth/2+[1.25,4.65,2.9,5.5,1.85][(j+(side>0?2:0))%5]),
 z:seatCentre(3*j),y:stairHeight(3*j),half:.64,height:.57,thick:.085,
}))).flat();

/** C08 and the view from the landing. Stepped beds flank the two walk arcs.
 * Keep the B5 approach (z=-26) and the stair landings clear. */
export function courtBeds(s:SiteParameters){
 const beds:(GroundRect & {tree:boolean;low:boolean})[]=[];
 for(const side of [-1,1]){
  for(let j=0;j<5;j++){
   const edge=2.8+j,front=s.plazaZ-s.plazaRadiusZ*Math.sqrt(1-(edge/s.plazaRadiusX)**2)-.16;
   const back=s.plazaZ-s.plazaRadiusZ-.5;
   beds.push({x:s.plazaX+side*(edge+.5),z:(front+back)/2,width:1,depth:front-back,tree:false,low:true});
  }
  for(const direction of [-1,1])for(let j=0;j<6;j++){
   const edge=s.plazaRadiusX-1.6+j*1.15,depthAxis=s.plazaRadiusZ+5.7;
   const start=depthAxis*Math.sqrt(1-(edge/(s.plazaRadiusX+5.7))**2);
   const end=s.plazaRadiusZ+(direction===1?3.4:1.65);
   if(end<=start)continue;
   beds.push({x:s.plazaX+side*(edge+.575),z:s.plazaZ+direction*(start+end)/2,width:1.15,depth:end-start,tree:j===4,low:false});
  }
 }
 return beds;
}

// IMG-61B3CA52, IMG-16AD10DD. Preserve the game's north access lane.
// Court placement and goal dimensions are model estimates.
export const COURTS=[{x:-5,width:44},{x:53,width:51}];
export const PITCH=COURTS[1];
export const GOAL={half:2.5,height:2.2,depth:.85};
export const goalLine=(side:number)=>PITCH.x+side*(PITCH.width/2-1);
export const monumentTrees=[-2.42,2.42].map(x=>({x,z:-1.62}));
