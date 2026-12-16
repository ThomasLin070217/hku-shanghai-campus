import * as T from 'three';
import {B4_LIFT as L} from './spatialLayout';
import type {Obstacle} from '../exploration/navigation';
import {escortLandingBoxes} from './officeEscortPlan';

/**
 * B04 core lift — the first runtime-mutable geometry in the opening world.
 *
 * The world's collision is authored once: `openingObstacles` builds the obstacle list and
 * `openingSupport` answers every floor query from constants. A lift breaks both assumptions,
 * so the car is **modelled state**, not a moving room: `LIFT` is a single module-level state
 * object, `openingSupport` reads its floor on every query and the mounted `Obstacle` objects
 * are the *same objects* the physics walks — their fields are rewritten when the car moves.
 * Nothing is rebuilt per frame: `stepLift` mutates `y`/`doors`, `syncLiftObstacles` writes
 * ten boxes in place, and `blocked()`/`contacts()` see the new values immediately because
 * they read the array on every call.
 *
 * Physics advances the car on queries to openingSupport: a paused player stays paused,
 * and the floor cannot outrun a rider at low frame rates. Queries observe occupancy,
 * but only a deliberate hall call or cabin selection dispatches the car.
 */

/** `call` is a landing call: a request from one of the two floors, not a passenger. */
export type LiftCall='ground'|'top';
export const CABIN_KEYS={
 ground:{x:L.x0+L.wall+.046,y:1.13,z:(L.z0+L.z1)/2-.52},
 top:{x:L.x0+L.wall+.046,y:1.39,z:(L.z0+L.z1)/2-.52},
};
export function liftRemainingSeconds():number{
 const clockNow=clock(LIFT),requested=LIFT.call||clockNow.destination;
 if(LIFT.phase==='rising'||LIFT.phase==='descending')return Math.max(0,TRAVEL-clockNow.rise)+L.doorSeconds;
 if(LIFT.phase==='doors-closing')return LIFT.doors*L.doorSeconds+TRAVEL+L.doorSeconds;
 if(requested){
  const hold=LIFT.call?L.dispatchSeconds:L.dwellSeconds;
  const finishOpening=(1-LIFT.doors)*L.doorSeconds;
  return finishOpening+Math.max(0,hold-clockNow.open)+L.doorSeconds+TRAVEL+L.doorSeconds;
 }
 return 0;
}
export function liftFloorNumber(y:number):number{return Math.max(1,Math.min(5,Math.round((y-L.ground)/L.floorToFloor)+1));}
export function aboardLift(x:number,z:number,y:number):boolean{
 return x>L.x0+L.wall && x<L.x1-L.wall*.6 && z>L.z0+L.wall && z<L.z1-L.wall && Math.abs(y-LIFT.y)<=.30;
}
export function dockedLift():LiftCall|null{
 if(LIFT.phase==='rising'||LIFT.phase==='descending')return null;
 if(Math.abs(LIFT.y-L.ground)<.01)return 'ground';
 return Math.abs(LIFT.y-L.landing)<.01?'top':null;
}
export function selectedLiftFloor():LiftCall|null{return clock(LIFT).destination;}
export function selectLiftFloor(floor:LiftCall,x:number,z:number,y:number):boolean{
 const here=dockedLift(),c=clock(LIFT);
 if(!aboardLift(x,z,y)||!here||here===floor||LIFT.doors<.92||LIFT.phase==='doors-closing'||c.destination||LIFT.call)return false;
 c.destination=floor;
 lastPassenger=nowSeconds();
 syncLiftVisual();
 return true;
}
export interface LiftState{
 phase:'idle'|'doors-opening'|'open'|'doors-closing'|'rising'|'descending'|'arrived';
 y:number;doors:number;call:LiftCall|null;
}
export interface LiftBox{name:string;x0:number;x1:number;z0:number;z1:number;bottom:number;top:number}

/** Accel and decel each take a quarter of the travel time; the middle half is cruise. */
const ACCEL=.25;
const TRAVEL=L.travelSeconds;
/** The car floor rests on the hall floor when it is down, so the ride is 15.96 m, the full hall-to-landing rise. */
export const LIFT_TRAVEL_DISTANCE=L.landing-L.ground;

/** Height above the ground floor after `seconds` of the accel–cruise–decel ride. */
function liftTravelY(seconds:number):number{
 const t=Math.max(0,Math.min(TRAVEL,seconds)),a=ACCEL*TRAVEL,v=LIFT_TRAVEL_DISTANCE/(TRAVEL*(1-ACCEL));
 if(t<=0)return 0;
 if(t>=TRAVEL)return LIFT_TRAVEL_DISTANCE;
 if(t<a)return .5*(v/a)*t*t;
 if(t<=TRAVEL-a)return .5*v*a+v*(t-a);
 const r=TRAVEL-t;return LIFT_TRAVEL_DISTANCE-.5*(v/a)*r*r;
}

/**
 * A lift's home floor is the **landing**: the people who went up used it, so it is up there
 * Every first ground call therefore brings down the actual car before opening;
 * a chapter reset parks the car upstairs, not in the lobby.
 */
export function createLift():LiftState{return{phase:'idle',y:L.landing,doors:0,call:null};}

/** The declared `LiftState` carries no timers; they live beside it, not in the interface. */
interface LiftClock{
 /** Seconds the doors have been held open with someone in the car or a call pending. */
 open:number;
 /** Seconds into the current trip, in the same accel–cruise–decel shape either way. */
 rise:number;
 /**
  * Set when the car arrives with a passenger aboard. The passenger must leave once before the
  * car will move again, or a rider who stays put would be carried straight back down (or up)
  * instead of being given the time to step out.
  */
 hold:boolean;
 destination:LiftCall|null;
}
const clocks=new WeakMap<LiftState,LiftClock>();
function clock(s:LiftState):LiftClock{
 let c=clocks.get(s);
 if(!c){c={open:0,rise:0,hold:false,destination:null};clocks.set(s,c);}
 return c;
}

/** True when the car is standing at the top of its shaft. */
const atTop=(s:LiftState)=>s.y>L.ground+1;
/** True when a landing call is asking the car to come to the floor it is not on. */
function calledElsewhere(s:LiftState):boolean{
 return s.call==='top'?s.y<L.landing-.3:s.call==='ground'?s.y>L.ground+.3:false;
}

/** Latch the first hall request until arrival; another landing cannot reverse a moving car. */
export function callLift(floor:LiftCall):boolean{
 if(LIFT.call||clock(LIFT).destination||dockedLift()===floor||LIFT.phase==='rising'||LIFT.phase==='descending')return false;
 LIFT.call=floor;
 return true;
}

/**
 * "called" is an authorized cabin departure, not mere occupancy. A hall call
 * dispatches an empty car independently. The passenger flag tracks arrival hold.
 */
export function stepLift(s:LiftState,dt:number,called:boolean,passenger:boolean=called):void{
 if(!Number.isFinite(dt)||dt<=0)return;
 const c=clock(s);
 if(s.phase==='idle'){s.phase='doors-opening';s.doors=0;}
 if(s.phase==='doors-opening'){
  s.doors=Math.min(1,s.doors+dt/L.doorSeconds);
  if(s.doors>=1){s.doors=1;s.phase='open';c.open=0;}
  return;
 }
 if(s.phase==='open'||s.phase==='arrived'){
  s.doors=Math.min(1,s.doors+dt/L.doorSeconds);
  if(s.doors<1)return;
  // Stepping out releases the arrival hold. Keyed on the *passenger* query, not on `called`:
  // `called` may still be true for the .25 s grace after the last in-car query, and clearing
  // the hold then would start the dwell .25 s late (Addendum 5 B.2 — the stale grace must not
  // keep an empty car's doors open).
  if(!passenger)c.hold=false;
  // The dwell restarts whenever nobody is waiting, so the doors never close on someone
  // who is still stepping in.
  const wants=(called&&(!c.hold||c.destination!==null))||calledElsewhere(s);
  c.open=wants?c.open+dt:0;
  if(c.open>=(calledElsewhere(s)?L.dispatchSeconds:L.dwellSeconds)){c.open=0;s.phase='doors-closing';}
  return;
 }
 if(s.phase==='doors-closing'){
  // The player can step back out before the ride. Release the selection and
  // reopen instead of leaving the empty car headed in the wrong direction.
  if(c.destination&&!called){c.destination=null;s.phase='doors-opening';return;}
  s.doors=Math.max(0,s.doors-dt/L.doorSeconds);
  if(s.doors<=0){
   s.doors=0;c.rise=0;
   s.phase=atTop(s)?'descending':'rising';
  }
  return;
 }
 if(s.phase==='rising'){
  c.rise=Math.min(TRAVEL,c.rise+dt);
  s.y=L.ground+liftTravelY(c.rise);
  // The doors stay shut for the whole ride: they open only once the floor has stopped.
  if(c.rise>=TRAVEL){s.y=L.landing;s.phase='arrived';s.call=null;c.hold=passenger||called;c.destination=null;}
  return;
 }
 if(s.phase==='descending'){
  c.rise=Math.min(TRAVEL,c.rise+dt);
  s.y=L.landing-liftTravelY(c.rise);
  if(c.rise>=TRAVEL){s.y=L.ground;s.phase='arrived';s.call=null;c.hold=passenger||called;c.destination=null;}
  return;
 }
 // Defensive: an unknown phase parks the car with its doors open rather than moving it.
 s.phase='arrived';
 s.doors=Math.min(1,s.doors+dt/L.doorSeconds);
}

/** The car floor, or `null` outside the car footprint. */
export function liftSupport(s:LiftState,x:number,z:number):number|null{
 return x>=L.x0&&x<=L.x1&&z>=L.z0&&z<=L.z1?s.y:null;
}

const leafX0=L.x1-L.wall/2-.03,leafX1=L.x1-L.wall/2+.03;

/**
 * The car's collision boxes at a given floor height and door opening. Car walls, floor,
 * ceiling, the two door jambs, the door head and the two sliding leaves.
 *
 * `out` lets a caller hand in a preallocated list to fill, so the per-query sync can write
 * the ten boxes without allocating. Callers that keep the result get fresh boxes.
 */
export function liftObstacleBoxes(y:number,doors:number,out:LiftBox[]=[]):LiftBox[]{
 const {x0,x1,z0,z1}=L,top=y+L.clearHeight,wall=L.wall;
 const mid=(L.door.z0+L.door.z1)/2,half=(L.door.z1-L.door.z0)/2;
 const slide=Math.max(0,Math.min(1,doors))*half;
 const put=(i:number,name:string,bx0:number,bx1:number,bz0:number,bz1:number,bottom:number,btop:number)=>{
  const b=out[i]??(out[i]={name,x0:0,x1:0,z0:0,z1:0,bottom:0,top:0});
  b.name=name;b.x0=bx0;b.x1=bx1;b.z0=bz0;b.z1=bz1;b.bottom=bottom;b.top=btop;
 };
 put(0,'opening-lift-car-floor',x0,x1,z0,z1,y-wall,y);
 put(1,'opening-lift-car-west',x0,x0+wall,z0,z1,y,top);
 put(2,'opening-lift-car-north',x0,x1,z0,z0+wall,y,top);
 put(3,'opening-lift-car-south',x0,x1,z1-wall,z1,y,top);
 put(4,'opening-lift-car-ceiling',x0,x1,z0,z1,top,top+wall);
 put(5,'opening-lift-jamb-north',x1-wall,x1,z0,L.door.z0,y,top);
 put(6,'opening-lift-jamb-south',x1-wall,x1,L.door.z1,z1,y,top);
 put(7,'opening-lift-door-head',x1-wall,x1,L.door.z0,L.door.z1,y+L.door.height,top);
 put(8,'opening-lift-door-north',leafX0,leafX1,L.door.z0-slide,mid-slide,y,y+L.door.height);
 put(9,'opening-lift-door-south',leafX0,leafX1,mid+slide,L.door.z1+slide,y,y+L.door.height);
 out.length=10;
 return out;
}

const toObstacle=(b:LiftBox):Obstacle=>({name:b.name,x:(b.x0+b.x1)/2,z:(b.z0+b.z1)/2,w:b.x1-b.x0,d:b.z1-b.z0,bottom:b.bottom,top:b.top,angle:0});

/** A throw-away snapshot of the car's collision, for checks and for mounting. */
export function liftObstacles(s:LiftState):Obstacle[]{
 return liftObstacleBoxes(s.y,s.doors).map(toObstacle);
}

/**
 * A band-tower mass box, split so the lift shaft is hollow from the ground lobby to the
 * top of the 5F car. Four boxes, no overlap: west of the shaft, the two z flanks, and the
 * mass above it.
 */
export function liftShaftSplit(name:string,r:{x0:number;x1:number;z0:number;z1:number;bottom:number;top:number}):LiftBox[]{
 const sx0=Math.max(r.x0,L.x0),sx1=Math.min(r.x1,L.x1),sz0=Math.max(r.z0,L.z0),sz1=Math.min(r.z1,L.z1);
 if(sx0>=sx1||sz0>=sz1)return [{name,x0:r.x0,x1:r.x1,z0:r.z0,z1:r.z1,bottom:r.bottom,top:r.top}];
 const shaftTop=Math.min(r.top,L.landing+L.clearHeight),out:LiftBox[]=[];
 const push=(key:string,x0:number,x1:number,z0:number,z1:number,bottom:number,top:number)=>{
  if(x1-x0>1e-6&&z1-z0>1e-6&&top-bottom>1e-6)out.push({name:key,x0,x1,z0,z1,bottom,top});
 };
 push(name+'-west',r.x0,sx0,r.z0,r.z1,r.bottom,r.top);
 push(name+'-north',sx0,sx1,r.z0,sz0,r.bottom,r.top);
 push(name+'-south',sx0,sx1,sz1,r.z1,r.bottom,r.top);
 push(name+'-above',sx0,sx1,sz0,sz1,shaftTop,r.top);
 return out;
}

/* ------------------------------------------------------------------ */
/* The 5F landing                                                      */
/* ------------------------------------------------------------------ */

const WALL=L.wall-1e-6;                     // 0.12 m minus a hair: neighbouring boxes touch, never share a plane
const lobbyX1=L.x1+L.lobbyDepth;
const corridorX1=lobbyX1+L.corridorLength;
const corridorZ0=(L.z0+L.z1)/2-L.corridorWidth/2,corridorZ1=(L.z0+L.z1)/2+L.corridorWidth/2;
const doorMid=(L.z0+L.z1)/2,doorX0=corridorX1,doorX1=corridorX1+WALL;
const officeZ0=doorMid-L.officeDoor.width/2,officeZ1=doorMid+L.officeDoor.width/2;
const floorTop=L.landing,ceilBottom=L.landing+L.clearHeight;

export const LIFT_LANDING={lobbyX1,corridorX1,corridorZ0,corridorZ1,officeZ0,officeZ1,floorTop,ceilBottom};

/** Walkable 5F plate: the car footprint's lobby, then the corridor to the office door. */
export function liftLandingContains(x:number,z:number):boolean{
 if(x>=L.x1&&x<=lobbyX1&&z>=L.z0&&z<=L.z1)return true;
 return x>=lobbyX1&&x<=corridorX1&&z>=corridorZ0&&z<=corridorZ1;
}

/**
 * The 5F landing shell: two floor slabs, the lobby and corridor walls, the ceiling and a
 * closed office door with its lintel. All of it sits inside the band-tower mass's void, so
 * it needs no carve; the shaft west of `L.x1` is carved by `liftShaftSplit`.
 */
export function liftLandingBoxes():LiftBox[]{
 const out:LiftBox[]=[
  // Floors: a 0.30 m slab whose top is the landing, so physics lands on it like any prop.
  {name:'opening-lift-5f-floor-lobby',x0:L.x1,x1:lobbyX1,z0:L.z0,z1:L.z1,bottom:floorTop-.30,top:floorTop},
  {name:'opening-lift-5f-floor-corridor',x0:lobbyX1,x1:corridorX1,z0:corridorZ0,z1:corridorZ1,bottom:floorTop-.30,top:floorTop},
  // Lobby shell.
  {name:'opening-lift-5f-wall-north',x0:L.x1,x1:lobbyX1,z0:L.z0-WALL,z1:L.z0,bottom:floorTop,top:ceilBottom},
  {name:'opening-lift-5f-wall-south',x0:L.x1,x1:lobbyX1,z0:L.z1,z1:L.z1+WALL,bottom:floorTop,top:ceilBottom},
  // The lobby's east wall is the corridor's opening; only the two returns are solid.
  {name:'opening-lift-5f-return-north',x0:lobbyX1,x1:lobbyX1+WALL,z0:L.z0,z1:corridorZ0,bottom:floorTop,top:ceilBottom},
  {name:'opening-lift-5f-return-south',x0:lobbyX1,x1:lobbyX1+WALL,z0:corridorZ1,z1:L.z1,bottom:floorTop,top:ceilBottom},
  // Corridor shell.
  {name:'opening-lift-5f-corridor-north',x0:lobbyX1,x1:corridorX1,z0:corridorZ0-WALL,z1:corridorZ0,bottom:floorTop,top:ceilBottom},
  {name:'opening-lift-5f-corridor-south',x0:lobbyX1,x1:corridorX1,z0:corridorZ1,z1:corridorZ1+WALL,bottom:floorTop,top:ceilBottom},
  // Office door wall, split around the 1.00 × 2.20 m door.
  {name:'opening-lift-5f-office-wall-north',x0:doorX0,x1:doorX1,z0:corridorZ0-WALL,z1:officeZ0,bottom:floorTop,top:ceilBottom},
  {name:'opening-lift-5f-office-wall-south',x0:doorX0,x1:doorX1,z0:officeZ1,z1:corridorZ1+WALL,bottom:floorTop,top:ceilBottom},
  {name:'opening-lift-5f-office-lintel',x0:doorX0,x1:doorX1,z0:officeZ0,z1:officeZ1,bottom:floorTop+L.officeDoor.height,top:ceilBottom},
  // The closed leaf: 6 cm thick, centred in the wall.
  {name:'opening-lift-5f-office-door',x0:doorX0+.03,x1:doorX1-.03,z0:officeZ0+.01,z1:officeZ1-.01,bottom:floorTop,top:floorTop+L.officeDoor.height},
  // Ceilings.
  {name:'opening-lift-5f-ceiling-lobby',x0:L.x1,x1:lobbyX1,z0:L.z0,z1:L.z1,bottom:ceilBottom,top:ceilBottom+WALL},
  {name:'opening-lift-5f-ceiling-corridor',x0:lobbyX1,x1:corridorX1,z0:corridorZ0-WALL,z1:corridorZ1+WALL,bottom:ceilBottom,top:ceilBottom+WALL},
 ];
 return escortLandingBoxes(out);
}

/* ------------------------------------------------------------------ */
/* The live world                                                      */
/* ------------------------------------------------------------------ */

/** The one lift the opening world owns. A rebuild remounts into the new obstacle array. */
export const LIFT=createLift();

let mounted:{obstacles:Obstacle[];boxes:Obstacle[]}|null=null;
/** A private ten-box scratch, rewritten by every sync, so the sync reuses the same ten boxes. */
const SCRATCH:LiftBox[]=[];

/**
 * Move the mounted collision boxes to the car's current pose. The ten `Obstacle` objects are
 * rewritten where they sit and the ten description boxes are reused rather than reallocated, so
 * the obstacle array is never rebuilt; everything that holds a reference to those objects (the
 * path finder, the vision cone, the bus door) sees the new pose immediately.
 */
export function syncLiftObstacles():void{
 if(!mounted)return;
 liftObstacleBoxes(LIFT.y,LIFT.doors,SCRATCH);
 for(let i=0;i<SCRATCH.length;i++){
  const b=SCRATCH[i]!,o=mounted.boxes[i]!;
  o.x=(b.x0+b.x1)/2;o.z=(b.z0+b.z1)/2;o.w=b.x1-b.x0;o.d=b.z1-b.z0;o.bottom=b.bottom;o.top=b.top;
 }
}

/** Mount the car into a navigation obstacle list, replacing any earlier mount. */
export function mountLift(obstacles:Obstacle[]):void{
 if(mounted&&mounted.obstacles===obstacles){syncLiftObstacles();return;}
 if(mounted){
  for(const o of mounted.boxes){const i=mounted.obstacles.indexOf(o);if(i>=0)mounted.obstacles.splice(i,1);}
 }
 const boxes=liftObstacles(LIFT);
 obstacles.push(...boxes);
 mounted={obstacles,boxes};
 syncLiftObstacles();
}

/** The car's scenery, registered by `b4Shell` so the same tick moves the meshes. */
export interface LiftVisual{root:T.Object3D;leaves:T.Object3D[];shutters?:T.Object3D[];pip?:T.Object3D;keys?:Record<LiftCall,{material:T.MeshStandardMaterial}>}
let visual:LiftVisual|null=null;

export function attachLiftVisual(next:LiftVisual):void{
 visual=next;
 syncLiftVisual();
}

function syncLiftVisual():void{
 if(!visual)return;
 if(visual.root.position.y!==LIFT.y)visual.root.position.y=LIFT.y;
 if(visual.pip)visual.pip.position.z=(L.z0+L.z1)/2+.175*(liftFloorNumber(LIFT.y)-3);
 const destination=selectedLiftFloor();
 if(visual.keys)for(const floor of ['ground','top'] as const){
  visual.keys[floor].material.emissiveIntensity=destination===floor?2.5:.38;
 }
 const slide=LIFT.doors*((L.door.z1-L.door.z0)/2);
 for(const shutter of visual.shutters??[]){
  const docked=Math.abs(shutter.position.y-LIFT.y)<.01;
  shutter.position.z=shutter.userData.closedZ+shutter.userData.slideDirection*(docked?slide:0);
 }
 for(const leaf of visual.leaves){
  const closed=leaf.userData.closedZ;
  if(typeof closed!=='number')continue;
  const direction=leaf.userData.slideDirection===-1?-1:1;
  const z=closed+direction*slide;
  if(leaf.position.z!==z)leaf.position.z=z;
 }
}

/** Floor clock. `performance` exists in Node and in every browser this ships to. */
function nowSeconds():number{
 return (typeof performance!=='undefined'?performance.now():Date.now())/1000;
}
let lastAdvance=-1;
/** When a passenger last queried the world from inside the car (Task E fix round, E-F5). */
let lastPassenger=-1;
/** A rider can never be outrun: one query moves the car at most 5 cm. */
const MAX_RISE_PER_ADVANCE=.05;
const SLICE=1/240;
/**
 * How long a passenger's query keeps counting after it was made. The lift only sees the query
 * point, not who asked: the camera, the path finder and the robot fleet all call
 * `world.support` too, and every one of their queries used to reset the boarding dwell. Once
 * the fleet wakes (the `return_b5` incident floods the world with thousands of probes a
 * second) a passenger standing in the car could never make the doors close. The grace is
 * shorter than the passenger confirmation, so a car still never leaves without someone aboard.
 */
const PASSENGER_GRACE=.25;

/**
 * Advance the lift from a world query. `x,z,y` are the queried point: a passenger is a
 * point inside the car footprint at the car floor. Queries that are not the player (the
 * camera, the path finder) are far from the car floor and do not call the car.
 */
function advanceLift(now:number,x:number,z:number,y:number):void{
 if(lastAdvance<0){lastAdvance=now;return;}
 const dt=Math.min(.05,Math.max(0,now-lastAdvance));
 if(dt<=0)return;
 lastAdvance=now;
 const inCar=x>=L.x0&&x<=L.x1&&z>=L.z0&&z<=L.z1&&Math.abs(y-LIFT.y)<=.30;
 if(inCar)lastPassenger=now;
 const c=clock(LIFT),present=inCar||now-lastPassenger<=PASSENGER_GRACE;
 // Only cancel before doors start closing. During a ride the selected key stays lit.
 if(!present&&(LIFT.phase==='open'||LIFT.phase==='arrived'))c.destination=null;
 const called=c.destination!==null&&present;
 let remaining=dt;
 for(let i=0;i<12&&remaining>1e-6;i++){
  const before=LIFT.y;
  const slice=Math.min(remaining,SLICE);
  stepLift(LIFT,slice,called,inCar);
  remaining-=slice;
  if(LIFT.phase==='rising'&&LIFT.y-before>=MAX_RISE_PER_ADVANCE)break;
 }
 syncLiftObstacles();
 syncLiftVisual();
}

/** Advance the lift from a world query, using the wall clock. */
export function tickLift(x:number,z:number,y:number):void{advanceLift(nowSeconds(),x,z,y);}

/** Test seam: put the one lift back at its home floor (the landing), doors closed. */
export function resetLift():void{
 LIFT.phase='idle';LIFT.y=L.landing;LIFT.doors=0;LIFT.call=null;
 clocks.delete(LIFT);
 // The clock is discarded too: a later query must bootstrap instead of measuring a gap
 // across the reset (which would hand the car up to the 50 ms clamp in one go).
 lastAdvance=-1;
 lastPassenger=-1;
 syncLiftObstacles();
 syncLiftVisual();
}

/**
 * Read-only view of the timing latches behind the grace (Addendum 5 B). No behaviour, no
 * allocation per frame: a gate calls it, the lift never does.
 */
export function liftDebug(){
 const c=clock(LIFT),now=nowSeconds();
 return{
  phase:LIFT.phase,open:+c.open.toFixed(3),rise:+c.rise.toFixed(3),hold:c.hold,
  lastPassengerAge:lastPassenger<0?null:+(now-lastPassenger).toFixed(3),
  lastAdvanceAge:lastAdvance<0?null:+(now-lastAdvance).toFixed(3),
  grace:PASSENGER_GRACE,dwell:L.dwellSeconds,doorSeconds:L.doorSeconds,
 };
}
