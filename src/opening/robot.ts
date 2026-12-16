/** Thomas opening: red-eye security robot.
 *
 * Local finite state machine for one encounter only: slow patrol -> red-eye scan ->
 * confirmed chase -> search of the last known position -> patrol. It never learns the
 * player position behind cover, it moves with the shared CharacterPhysics/Navigation
 * stack, and there is no damage system at all, so the player cannot attack it.
 *
 * Coordination (T28): a unit may publish a sighting only from its own line-of-sight hit.
 * The shared blackboard stores that stale point and an alert level; a nearby unit may
 * claim one search of the remembered point. Nobody ever receives the live player position
 * through a wall, and chase still requires the unit's own eye ray.
 *
 * Budget (T25/T26/T27): the static shell is two merged, vertex-coloured meshes shared by
 * the whole fleet; only `ROBOT.shadowUnits` units keep shadows and their point light; and
 * units farther than `ROBOT.farDistance` simulate at `ROBOT.farHz` while movement still
 * goes through the same physics step, so nothing teleports or clips.
 *
 * Look (owner, 2026-11-25: "加个八个人形机器人，宇树"): a low-poly humanoid in the
 * Unitree G1/H1 manner — sensor head, compact torso, two articulated arms and two legs on
 * shared limb buffers. The walk is visual only: it advances from real displacement and yaw
 * change on simulated ticks, so render reads (dt=0), pauses and standby never move a limb,
 * and no detection, movement or timing value depends on it. The detection eye and the
 * capture radius are unchanged; the shell got taller, the rules did not.
 *
 * Caller contract (already written by the integrator, see src/opening/experience.ts):
 *   const robot = createOpeningRobot(explorer.world);
 *   scene.add(robot.root);
 *   robot.update(dt, playerPosition, active, false);    // fixed physics tick
 *   robot.update(0, playerPosition, active && ..., true); // render read, no simulation
 * dt <= 0 or paused must never advance detection, timers or lastSeen and must never
 * move the robot; only reset() restores the initial patrol.
 */
import * as T from 'three';
import {CharacterPhysics} from '../exploration/physics';
import {ROBOT_BODY,type ActorBody} from '../exploration/actorBodies';
import {EXPLORATION as C} from '../exploration/config';
import {OPENING as O} from './spatialLayout';
import type {Navigation} from '../exploration/navigation';

const DEG=Math.PI/180;
const wrap=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a));
const headingTo=(dx:number,dz:number)=>Math.atan2(-dx,-dz);
const turnToward=(yaw:number,target:number,rate:number)=>{const d=wrap(target-yaw);return Math.abs(d)<=rate?target:yaw+Math.sign(d)*rate;};

export type OpeningRobotState='patrol'|'scanning'|'chase'|'search'|'caught';
/** Alias kept for callers that used the shorter name. */
export type RobotState=OpeningRobotState;
export type OpeningRobotGrabPhase='reaching'|'held';
export const OPENING_ROBOT_GRAB={reach:.94,contact:.72,maxRise:.48,windup:.36,hold:1.35,recover:.72,pushRecover:1.10} as const;
export interface OpeningRobotUpdate{caught:boolean;state:OpeningRobotState;warning:number;grab:OpeningRobotGrabPhase|null}
/** Alias kept for callers that used the shorter name. */
export type RobotResult=OpeningRobotUpdate;

export interface OpeningRobotParams{
 /** Ground speed while patrolling, m/s. The player walks at 2.6 m/s, so this stays slower. */
 patrolSpeed:number;
 /** Ground speed while chasing a confirmed target, m/s. */
 chaseSpeed:number;
 /** Ground speed while walking to the last known position, m/s. */
 searchSpeed:number;
 /** Maximum eye-to-chest distance that can be detected, metres. */
 range:number;
 /** Half angle of the red-eye sector, radians. */
 halfAngle:number;
 /** Continuous visibility needed before a target counts as confirmed, seconds. */
 confirm:number;
 /** How long a chase keeps pursuing the last seen point after sight is lost, seconds. */
 chaseMemory:number;
 /** Horizontal distance needed to catch the player, metres. */
 capture:number;
 /** Allowed foot height difference for a capture, metres. */
 captureRise:number;
 /** Height of the robot eye above its feet, metres. */
 eyeHeight:number;
 /** Height of the player torso used as the detection target, metres. */
 chestHeight:number;
 /** Peak head sweep while idling at a waypoint, radians. */
 sweep:number;
 /** Head sweep speed, radians per second. */
 sweepRate:number;
 /** Eye spin while searching in place, radians per second. */
 spinRate:number;
 /** Arrival radius while chasing, metres. */
 reach:number;
 /** Arrival radius at a patrol waypoint, metres. */
 patrolReach:number;
 /** Time without progress before a leg counts as blocked, seconds. */
 stall:number;
 /** Route re-plan interval, seconds. */
 replan:number;
 /** Re-plans allowed for one leg before it is abandoned. */
 maxReplans:number;
 /** How long the robot searches the last known position, seconds. */
 searchSeconds:number;
 /** Body turn rate, radians per second. */
 turnRate:number;
 /** Minimum chase time before a capture is allowed, seconds. */
 captureGrace:number;
 /** Pause at every patrol waypoint while sweeping the sector, seconds. */
 patrolDwell:number;
 /** Arrival radius for intermediate graph waypoints, metres. */
 waypointRadius:number;
 /** Length of the drawn scan sector, metres. */
 scanVisualRange:number;
 /** Rays used to shorten the drawn sector against walls. */
 scanSamples:number;
 /** Height of the drawn sector above the floor, metres. */
 scanVisualHeight:number;
 /** Height used for the sector probes, metres. Low kerbs shorten the sector too. */
 scanProbeHeight:number;
 /** Distance beyond which a unit drops to the far update tier, metres. */
 farDistance:number;
 /** Simulation rate for units beyond `farDistance`, Hz. Movement stays physics-stepped. */
 farHz:number;
 /** Extra distance around `farDistance` before the tier flips back, metres (hysteresis). */
 farHysteresis:number;
 /** Fleet-wide cap of units allowed to cast shadows and keep their point light. */
 shadowUnits:number;
 /** Re-ranking interval for the shadow budget, seconds. */
 shadowInterval:number;
 /** Distance margin before the last shadow slot changes hands, metres. */
 shadowHysteresis:number;
 /** How long a shared sighting stays actionable, seconds. */
 sightingFresh:number;
 /** Silence that starts a new sighting episode and frees the support claim, seconds. */
 sightingGap:number;
 /** Alert added by one sighting report. */
 alertGain:number;
 /** Alert lost per second once reports stop. */
 alertDecay:number;
 /** Units allowed to walk to one shared sighting. */
 supportResponders:number;
 /** A unit farther than this from a shared sighting ignores it, metres. */
 coordinationRadius:number;
 /** Minimum seconds between two sighting reports from the same unit. */
 reportInterval:number;
 /** Highest player speed the prediction may assume, m/s. Never above the real walk speed. */
 playerWalkSpeed:number;
 /** Velocity memory smoothing rate, 1/s. */
 velocitySmoothing:number;
 /** Lead used to predict where a target that just broke line of sight went, seconds. */
 predictTime:number;
 /** Hard cap on that prediction, metres. */
 predictMax:number;
 /** Prediction shorter than this is ignored, metres. */
 predictMin:number;
 /** Aim-ahead while chasing, seconds. */
 interceptLead:number;
 /** Hard cap on the chase aim-ahead, metres. */
 interceptMax:number;
 /** Seconds spent looking around each search point. */
 searchPointSeconds:number;
 /** Lateral spacing of the sweep points beside the last seen position, metres. */
 searchSpread:number;
 /** Travel allowance on top of the search look time before giving up, seconds. */
 searchTravelCap:number;
 /** Alert level that makes nearby units hold the guard point. */
 guardAlert:number;
 /** Dwell used while holding the guard point, seconds. */
 guardDwell:number;
 /** A patrol waypoint this close to the guard point can be held, metres. */
 guardRadius:number;
}

/** Single tunable table. Mutating it at runtime is picked up on the next tick. */
export const ROBOT:OpeningRobotParams={
 patrolSpeed:1.25,
 chaseSpeed:1.35,
 searchSpeed:1.2,
 range:9,
 halfAngle:35*DEG,
 confirm:0.35,
 chaseMemory:4,
 capture:0.65,
 captureRise:0.9,
 eyeHeight:1.05,
 chestHeight:1.15,
 sweep:50*DEG,
 sweepRate:42*DEG,
 spinRate:1.2,
 reach:0.5,
 patrolReach:0.55,
 stall:1.2,
 replan:0.35,
 maxReplans:3,
 searchSeconds:7,
 turnRate:4.2,
 captureGrace:0.25,
 patrolDwell:1.2,
 waypointRadius:0.45,
 scanVisualRange:9,
 scanSamples:11,
 // Drawn in the same plane the occlusion rays use, so a shortened wedge cannot poke past a surface.
 scanVisualHeight:0.3,
 scanProbeHeight:0.3,
 farDistance:26,
 farHz:24,
 farHysteresis:3,
 shadowUnits:3,
 shadowInterval:0.5,
 shadowHysteresis:2,
 sightingFresh:6,
 sightingGap:2,
 alertGain:0.55,
 alertDecay:0.12,
 supportResponders:1,
 coordinationRadius:18,
 reportInterval:0.4,
 playerWalkSpeed:2.6,
 velocitySmoothing:8,
 predictTime:0.45,
 predictMax:4,
 predictMin:0.35,
 interceptLead:0.25,
 interceptMax:1.2,
 searchPointSeconds:1.1,
 searchSpread:2.2,
 searchTravelCap:8,
 guardAlert:0.6,
 guardDwell:2.4,
 guardRadius:3.5,
};

/** Descriptive alias for the same live table. */
export const OPENING_ROBOT_PARAMS:OpeningRobotParams=ROBOT;

const sharedRay=new T.Raycaster();

/** Shared wall test: thick walls block the eye-to-chest line, low kerbs do not. */
export function openingRobotLineClear(world:Navigation,from:T.Vector3,to:T.Vector3):boolean{
 const offset=to.clone().sub(from),distance=offset.length();
 if(distance<0.001)return true;
 sharedRay.set(from,offset.divideScalar(distance));
 sharedRay.near=0.02;
 sharedRay.far=Math.max(0.04,distance-0.06);
 return sharedRay.intersectObjects(world.meshes,false).length===0;
}

// ---------------------------------------------------------------- shared fleet assets (T25)

/** One merged, vertex-coloured shell shared by every unit of the fleet.
 *  The owner (the fleet, or a lone robot) calls dispose() exactly once. */
export interface OpeningRobotAssets{
 readonly bodyGeometry:T.BufferGeometry;
 readonly headGeometry:T.BufferGeometry;
 readonly bandGeometry:T.BufferGeometry;
 readonly eyeGeometry:T.BufferGeometry;
 readonly beaconGeometry:T.BufferGeometry;
 /** Thigh with its hip and knee hubs, hanging 0.41 m down from the hip pivot. */
 readonly legUpperGeometry:T.BufferGeometry;
 /** Shank, hanging 0.41 m down from the knee pivot. */
 readonly legLowerGeometry:T.BufferGeometry;
 /** Flat foot at the end of the shank. */
 readonly footGeometry:T.BufferGeometry;
 /** Upper arm with shoulder and elbow hubs, hanging 0.27 m down from the shoulder pivot. */
 readonly armUpperGeometry:T.BufferGeometry;
 /** Forearm, hanging 0.25 m down from the elbow pivot. */
 readonly armLowerGeometry:T.BufferGeometry;
 /** Hand at the end of the forearm. */
 readonly handGeometry:T.BufferGeometry;
 readonly bodyMaterial:T.MeshStandardMaterial;
 readonly bandMaterial:T.MeshStandardMaterial;
 /** Dark graphite shared by every leg part of every unit. */
 readonly legMaterial:T.MeshStandardMaterial;
 dispose():void;
}

/** Humanoid rig dimensions in metres, rig space: +y up, the robot faces -z, left is -x.
 *  Unitree G1/H1 manner, scaled for the campus: about 1.67 m tall, so eight of them read as
 *  people-sized guards rather than toys. Detection still uses ROBOT.eyeHeight (1.05 m), so
 *  the taller shell does not change what the robot can see. */
const RIG={
 /** Hip pivots sit at x ±hipX, y hipY, z 0. */
 hipX:.115,hipY:.862,
 /** Thigh and shank length. */
 segment:.41,
 /** Ankle height in the standing pose; the sole then rests on y 0. */
 ankle:.05,
 /** Shoulder pivots and arm segments. */
 shoulderX:.235,shoulderY:1.35,arm:.27,forearm:.25,
 /** Sensor-head pivot on top of the neck. */
 turret:[0,1.44,0] as const,
};
/** Standing pose: thigh forward and shank back so each ankle sits under its hip with the
 *  sole exactly on the ground (rig origin, y 0). */
const STAND_ANGLE=Math.acos((RIG.hipY-RIG.ankle)/(2*RIG.segment));
const STAND_HIP=STAND_ANGLE,STAND_KNEE=-2*STAND_ANGLE;

const SHELL=0xe6eaed,SHELL_LIGHT=0xc9d0d5,GRAPHITE=0x2a2f34,SENSOR=0x14181b,HUB=0x4a535a;

/**
 * Gait and posture, visual only: nothing here feeds detection, movement or any timer.
 * Amplitudes come from docs/plans/2026-11-22-fidelity-round.md (Task 3, 3B/3C); the chase
 * exemption for the spacing bias is the Task 3 review ruling (fix round 1) on top of 3C.
 */
const GAIT={
 /** Thigh pitch either side of the standing pose, radians. */
 thighSwing:.34,
 /** Extra knee bend while a leg swings forward, radians (0 in stance). */
 kneeLift:.5,
 /** Hip roll either side of the standing pose, radians. */
 hipRoll:.025,
 /** Arm swing either side of rest, opposite the same-side leg, radians. */
 armSwing:.42,
 /** Constant elbow bend so the arms never lock straight, radians. */
 elbowBend:.16,
 /** Extra elbow bend when the arm swings forward, radians. */
 elbowSwing:.12,
 /** Rig bob amplitude, metres: 0.018·sin(2·phase), twice per gait cycle. */
 bob:.018,
 /** Stride credited per radian of body yaw, metres, so turning in place still steps. */
 turnStride:.32,
 /** Ground covered by one full gait cycle, metres. Two 0.82 m legs swinging ±0.34 rad
  *  step about 0.55 m each, so a cycle is two steps; planted feet barely skate. */
 cycle:1.05,
 /** Pace at which the walk reaches full amplitude, m/s. */
 fullPace:.45,
 /** Blend rate towards the walking or standing pose, 1/s; idle limbs settle inside a second. */
 blendRate:6,
 /** A displacement larger than this in one tick (reset, relocation) is never walked, metres. */
 maxStep:.5,
 /** Phase of the left leg against the bob, so the body rides highest at mid-stance. */
 phaseOffset:Math.PI*.75,
 /** Speed smoothing for the acceleration lean, 1/s. */
 speedRate:8,
 /** Lean per m/s² of acceleration, radians, nose down when speeding up. */
 pitchPerAccel:.03,
 maxPitch:.05,
 /** Head dip while searching near the last-seen point, radians, and the radius that counts as near.
  *  The turret only ever pitches between this and level. */
 searchPitch:-.12,
 searchRadius:2.5,
 /** "Notice" brace at the start of a chase, seconds: the beacon double-pulses while the unit keeps moving. */
 notice:.5,
 headRate:8,
 /** Fleet spacing: a neighbour inside this radius and inside the forward cone biases the heading. */
 neighbourRadius:1.2,
 /** Cosine of the forward cone half angle: 0 counts anything in front of the unit (±90°). */
 neighbourCone:0,
 /** Largest heading bias, radians. Steering only: speed and physics are unchanged. Kept at the
  *  plan's gentle value: every stronger setting that held a 0.5 m gap also moved the B5
  *  fairness timings in scripts/check-opening-fleet.ts (Task 3 review, fix round 1). */
 neighbourBias:.5,
};

/** Bakes one part colour into a vertex-colour attribute. */
const paint=(geometry:T.BufferGeometry,color:number)=>{
 const count=geometry.getAttribute('position').count;
 const colors=new Float32Array(count*3);
 const rgb=new T.Color(color);
 for(let i=0;i<count;i++){colors[i*3]=rgb.r;colors[i*3+1]=rgb.g;colors[i*3+2]=rgb.b;}
 geometry.setAttribute('color',new T.BufferAttribute(colors,3));
 return geometry;
};
/** Box with the part colour baked into a vertex-colour attribute. */
const coloredBox=(w:number,h:number,d:number,color:number,x:number,y:number,z:number)=>{
 const geometry=new T.BoxGeometry(w,h,d);
 if(x||y||z)geometry.translate(x,y,z);
 return paint(geometry,color);
};
/** Low-poly cylinder, upright or lying along x (hip and knee hubs). */
const coloredCylinder=(radius:number,height:number,segments:number,color:number,x:number,y:number,z:number,axis:'x'|'y'='y')=>{
 const geometry=new T.CylinderGeometry(radius,radius,height,segments);
 if(axis==='x')geometry.rotateZ(Math.PI/2);
 if(x||y||z)geometry.translate(x,y,z);
 return paint(geometry,color);
};
/** Replaces per-part meshes with one indexed buffer. Every part is an indexed three.js
 *  primitive (box, cylinder, sphere), so position/normal/colour share one layout and no
 *  exporter is needed; uv is dropped because the shell materials carry no textures. */
const mergeColored=(parts:T.BufferGeometry[]):T.BufferGeometry=>{
 const merged=new T.BufferGeometry();
 let vertices=0,indices=0;
 for(const part of parts){vertices+=part.getAttribute('position').count;indices+=part.getIndex()!.count;}
 const position=new Float32Array(vertices*3),normal=new Float32Array(vertices*3),color=new Float32Array(vertices*3);
 const index=new Uint32Array(indices);
 let v=0,ix=0;
 for(const part of parts){
  const p=part.getAttribute('position'),n=part.getAttribute('normal'),c=part.getAttribute('color'),idx=part.getIndex()!;
  position.set(p.array as Float32Array,v*3);
  normal.set(n.array as Float32Array,v*3);
  color.set(c.array as Float32Array,v*3);
  for(let i=0;i<idx.count;i++)index[ix+i]=idx.getX(i)+v;
  v+=p.count;ix+=idx.count;
  part.dispose();
 }
 merged.setAttribute('position',new T.BufferAttribute(position,3));
 merged.setAttribute('normal',new T.BufferAttribute(normal,3));
 merged.setAttribute('color',new T.BufferAttribute(color,3));
 merged.setIndex(new T.BufferAttribute(index,1));
 merged.computeBoundingBox();merged.computeBoundingSphere();
 return merged;
};

/**
 * Builds the fleet-wide geometry/material pool. Every robot draws the same shell, so the
 * eight units upload one set of static buffers instead of eight copies. The emissive eye,
 * lamp, scan wedge and the per-unit sector polygon stay per robot: their colour and shape
 * change at runtime and must not leak between units.
 */
export function createOpeningRobotAssets():OpeningRobotAssets{
 // Low-poly humanoid in the Unitree G1/H1 manner: white shells over graphite joints, a
 // dark visor plate for the face and a green status strip. Generic shapes only: no logo,
 // no text.
 const bodyGeometry=mergeColored([
  // Pelvis, waist seam and chest. The waist is deliberately narrow so the torso reads as a
  // machine rather than an armoured person.
  coloredBox(.27,.12,.19,GRAPHITE,0,.885,0),        // pelvis
  coloredBox(.31,.09,.21,SHELL,0,.98,0),             // belt
  coloredBox(.26,.045,.19,SENSOR,0,1.045,0),         // waist seam
  coloredBox(.35,.24,.225,SHELL,0,1.185,0),          // chest
  coloredBox(.24,.12,.015,SHELL_LIGHT,0,1.205,-.118),// chest front plate
  coloredBox(.30,.05,.02,GRAPHITE,0,1.075,-.10),     // lower chest vent
  // Backpack and shoulder caps; the arms hang from the shoulder pivots beside them.
  coloredBox(.24,.19,.055,GRAPHITE,0,1.19,.13),
  coloredBox(.09,.08,.12,SHELL_LIGHT,-.215,1.32,0),
  coloredBox(.09,.08,.12,SHELL_LIGHT,.215,1.32,0),
  coloredCylinder(.055,.05,10,GRAPHITE,0,1.395,0),   // neck ring
 ]);
 // Sensor head, built around the turret pivot so it can yaw and pitch in place.
 const headGeometry=mergeColored([
  coloredCylinder(.05,.06,10,GRAPHITE,0,.02,0),      // neck
  coloredBox(.19,.16,.20,SHELL,0,.12,0),             // skull
  coloredBox(.17,.10,.015,SENSOR,0,.125,-.103),      // visor plate
  coloredBox(.17,.03,.18,SHELL_LIGHT,0,.215,0),      // crown
  coloredCylinder(.035,.03,8,GRAPHITE,-.105,.13,0,'x'), // ear pods
  coloredCylinder(.035,.03,8,GRAPHITE,.105,.13,0,'x'),
 ]);
 // Chest status strip, in the band material.
 const bandGeometry=mergeColored([
  coloredBox(.25,.022,.012,0xffffff,0,1.15,-.12),
  coloredBox(.006,.02,.14,0xffffff,-.172,1.24,-.02),
  coloredBox(.006,.02,.14,0xffffff,.172,1.24,-.02),
 ]);
 bandGeometry.deleteAttribute('color');
 const eyeGeometry=coloredBox(.14,.02,.01,0xffffff,0,.13,-.112);
 eyeGeometry.deleteAttribute('color');
 const beaconGeometry=coloredBox(.05,.024,.04,0xffffff,0,.245,.02);
 beaconGeometry.deleteAttribute('color');
 // Limbs: one thigh, one shank, one foot, one upper arm, one forearm and one hand buffer,
 // shared by every unit and by both sides.
 const legUpperGeometry=mergeColored([
  coloredCylinder(.055,.10,8,HUB,0,0,0,'x'),         // hip hub
  coloredBox(.095,.20,.11,SHELL,0,-.11,0),
  coloredBox(.08,.16,.09,GRAPHITE,0,-.29,0),
  coloredCylinder(.048,.07,8,HUB,0,-RIG.segment,0,'x'), // knee hub
 ]);
 const legLowerGeometry=mergeColored([
  coloredBox(.075,.19,.085,SHELL,0,-.105,0),
  coloredBox(.06,.17,.07,GRAPHITE,0,-.28,0),
  coloredCylinder(.038,.06,8,HUB,0,-RIG.segment,0,'x'), // ankle hub
 ]);
 const footGeometry=mergeColored([
  coloredBox(.11,.05,.235,SHELL_LIGHT,0,-.025,-.05), // flat sole, toe forward
  coloredBox(.105,.025,.09,SENSOR,0,-.0375,-.105),   // toe cap, same sole line
 ]);
 const armUpperGeometry=mergeColored([
  coloredCylinder(.048,.085,8,HUB,0,0,0,'x'),        // shoulder hub
  coloredBox(.08,.17,.085,SHELL,0,-.105,0),
  coloredBox(.065,.10,.07,GRAPHITE,0,-.22,0),
  coloredCylinder(.04,.06,8,HUB,0,-RIG.arm,0,'x'),   // elbow hub
 ]);
 const armLowerGeometry=mergeColored([
  coloredBox(.065,.17,.07,SHELL,0,-.095,0),
  coloredBox(.055,.09,.06,GRAPHITE,0,-.20,0),
 ]);
 const handGeometry=mergeColored([
  coloredBox(.07,.10,.055,GRAPHITE,0,-.03,-.01),
 ]);
 const bodyMaterial=new T.MeshStandardMaterial({color:0xffffff,vertexColors:true,roughness:.5,metalness:.18});
 const bandMaterial=new T.MeshStandardMaterial({color:0x1c8f65,roughness:.5,metalness:.18,emissive:0x0c4f38,emissiveIntensity:.55});
 const legMaterial=new T.MeshStandardMaterial({color:0xffffff,vertexColors:true,roughness:.58,metalness:.32});
 return{
  bodyGeometry,headGeometry,bandGeometry,eyeGeometry,beaconGeometry,legUpperGeometry,legLowerGeometry,footGeometry,
  armUpperGeometry,armLowerGeometry,handGeometry,
  bodyMaterial,bandMaterial,legMaterial,
  dispose(){
   bodyGeometry.dispose();headGeometry.dispose();bandGeometry.dispose();eyeGeometry.dispose();beaconGeometry.dispose();
   legUpperGeometry.dispose();legLowerGeometry.dispose();footGeometry.dispose();
   armUpperGeometry.dispose();armLowerGeometry.dispose();handGeometry.dispose();
   bodyMaterial.dispose();bandMaterial.dispose();legMaterial.dispose();
  },
 };
}

// ---------------------------------------------------------------- shared awareness (T28)

/** One real line-of-sight hit. The position is already stale when other units read it. */
export interface OpeningRobotSighting{
 /** Episode id: reports inside one episode keep their id, so support claims are not reset. */
 id:number;
 by:string;
 position:T.Vector3;
 velocity:T.Vector3;
 at:number;
}

/** Fleet blackboard. Holds a remembered point and an alert level, never a live track. */
export interface OpeningRobotBlackboard{
 readonly time:number;
 readonly alert:number;
 readonly sighting:OpeningRobotSighting|null;
 /** Advance the fleet clock once per simulated tick, decay the alert, expire stale sightings. */
 tick(dt:number):void;
 /** Publish a sighting; only call after a real line-of-sight hit. */
 report(by:string,position:T.Vector3,velocity:T.Vector3):OpeningRobotSighting;
 /** Claim the shared sighting for one search; at most `ROBOT.supportResponders` win. */
 claim(id:number,by:string):boolean;
 reset():void;
}

export function createOpeningRobotBlackboard():OpeningRobotBlackboard{
 let time=0,alert=0,episode=0,current:OpeningRobotSighting|null=null;
 const claimed=new Set<string>();
 return{
  get time(){return time;},
  get alert(){return alert;},
  get sighting(){return current;},
  tick(dt){
   if(!(dt>0))return;
   time+=dt;
   alert=Math.max(0,alert-ROBOT.alertDecay*dt);
   if(current&&time-current.at>ROBOT.sightingFresh){current=null;claimed.clear();}
  },
  report(by,position,velocity){
   if(!current||time-current.at>ROBOT.sightingGap){episode++;claimed.clear();}
   current={id:episode,by,position:position.clone(),velocity:velocity.clone(),at:time};
   alert=Math.min(1,alert+ROBOT.alertGain);
   return current;
  },
  claim(id,by){
   if(!current||current.id!==id)return false;
   if(claimed.has(by))return true;
   if(claimed.size>=ROBOT.supportResponders)return false;
   claimed.add(by);
   return true;
  },
  reset(){time=0;alert=0;episode=0;current=null;claimed.clear();},
 };
}

interface GraphNode{x:number;z:number;y:number;name:string}
export interface GraphEdge{from:number;to:number;walked:boolean;seconds:number}
interface Graph{nodes:GraphNode[];links:number[][];edges:GraphEdge[]}

/**
 * Small waypoint graph around Building 5. Every candidate edge is proven by a real
 * CharacterPhysics walk before it is allowed, so the robot never plans through a wall.
 */
const graphCache=new WeakMap<Navigation,Map<string,Graph>>();
const routeSignature=(route:readonly (readonly number[])[])=>route.map(p=>`${p[0]},${p[2]}`).join(';');
const DEFAULT_ROUTE_SIGNATURE=routeSignature(O.patrol);
function graphFor(world:Navigation,route:readonly (readonly number[])[],approach:readonly (readonly number[])[]=[]):Graph{
 let bucket=graphCache.get(world);
 if(!bucket){bucket=new Map();graphCache.set(world,bucket);}
 const signature=routeSignature(route)+(approach.length?'|approach:'+routeSignature(approach):'');
 const cached=bucket.get(signature);
 if(cached)return cached;
 const nodes:GraphNode[]=[];
 const add=(x:number,z:number,name:string)=>{
  if(nodes.some(n=>Math.abs(n.x-x)<0.01&&Math.abs(n.z-z)<0.01))return;
  nodes.push({x,z,y:world.support(x,z,C.maxStep)??0,name});
 };
 const isDefault=routeSignature(route)===DEFAULT_ROUTE_SIGNATURE;
 for(const [x,,z] of route)add(x,z,'patrol');
 // The inside/outside door nodes only belong to the authored Building 5 ring.
 if(isDefault){
  add(O.b5.door,O.b5.z1+2.3,'b5-door-out');
  add(O.b5.door,O.b5.z1-1.9,'b5-door-in');
  add(O.staff[0],O.staff[2],'b5-staff');
 }
 for(const [x,,z]of approach)add(x,z,'deployment');
 const links:number[][]=nodes.map(()=>[]);
 const edges:GraphEdge[]=[];
 const probe=new CharacterPhysics(world);
 const walkable=(a:number,b:number)=>{
  const goal=nodes[b];
  probe.position.set(nodes[a].x,nodes[a].y,nodes[a].z);
  probe.velocity.set(0,0,0);probe.grounded=true;
  let yaw=headingTo(goal.x-probe.position.x,goal.z-probe.position.z);
  let best=Number.POSITIVE_INFINITY,still=0,seconds=0;
  for(let i=0;i<1800;i++){
   yaw=turnToward(yaw,headingTo(goal.x-probe.position.x,goal.z-probe.position.z),ROBOT.turnRate/60);
   probe.step(1/60,{forward:ROBOT.chaseSpeed/C.speed,right:0,sprint:false},yaw,false);
   seconds+=1/60;
   const gap=Math.hypot(goal.x-probe.position.x,goal.z-probe.position.z);
   if(gap<=ROBOT.waypointRadius)return{ok:true,seconds};
   if(gap<best-0.04){best=gap;still=0;}else if(++still>90)return{ok:false,seconds};
  }
  return{ok:false,seconds};
 };
 const pair=(ax:number,az:number,bx:number,bz:number)=>{
  const a=nodes.findIndex(n=>Math.abs(n.x-ax)<0.01&&Math.abs(n.z-az)<0.01);
  const b=nodes.findIndex(n=>Math.abs(n.x-bx)<0.01&&Math.abs(n.z-bz)<0.01);
  if(a<0||b<0||a===b||links[a].includes(b))return;
  const result=walkable(a,b);
  edges.push({from:a,to:b,walked:result.ok,seconds:Math.round(result.seconds*100)/100});
  if(!result.ok)return;
  links[a].push(b);links[b].push(a);
 };
 const ring=route.map(p=>[p[0],p[2]] as [number,number]);
 for(let i=0;i<ring.length;i++)pair(ring[i][0],ring[i][1],ring[(i+1)%ring.length][0],ring[(i+1)%ring.length][1]);
 if(isDefault){
  const doorOut=nodes.findIndex(n=>n.name==='b5-door-out');
  const doorIn=nodes.findIndex(n=>n.name==='b5-door-in');
  const staff=nodes.findIndex(n=>n.name==='b5-staff');
  if(doorOut>=0&&doorIn>=0)pair(nodes[doorOut].x,nodes[doorOut].z,nodes[doorIn].x,nodes[doorIn].z);
  // The doorway must work in both directions: link the outside of the door back to the
  // outside patrol points, otherwise the first cycle strands the robot inside the hall.
  if(doorOut>=0)pair(nodes[doorOut].x,nodes[doorOut].z,O.patrol[1][0],O.patrol[1][2]);
  if(doorOut>=0)pair(nodes[doorOut].x,nodes[doorOut].z,O.patrol[0][0],O.patrol[0][2]);
  if(doorIn>=0)pair(nodes[doorIn].x,nodes[doorIn].z,O.patrol[2][0],O.patrol[2][2]);
  if(doorIn>=0&&staff>=0)pair(nodes[doorIn].x,nodes[doorIn].z,nodes[staff].x,nodes[staff].z);
  if(staff>=0)pair(nodes[staff].x,nodes[staff].z,O.patrol[3][0],O.patrol[3][2]);
 }
 for(let i=0;i<approach.length;i++){const a=approach[i],b=approach[i+1]??route[0];pair(a[0],a[2],b[0],b[2]);}
 const graph:Graph={nodes,links,edges};
 bucket.set(signature,graph);
 return graph;
}

/** Optional per-instance configuration for the Thomas patrol fleet. */
export interface OpeningRobotOptions{
 /** Patrol loop in world metres. Defaults to the authored Building 5 ring `OPENING.patrol`. */
 route?:readonly (readonly number[])[];
 /** Index in the route where this unit starts, so a fleet does not spawn stacked. */
 startIndex?:number;
 /** Physically traversed, one-time departure from the visible entrance formation. */
 approach?:readonly (readonly number[])[];
 initialYaw?:number;
 /** Opening presentation flag; does not alter the actor API or advance physics. */
 standby?:()=>boolean;
 /** The fleet's moving shell stops at the player's body without suppressing capture. */
 solidPlayer?:boolean;
 /** The campaign fleet telegraphs and holds instead of dealing instant contact damage. */
 grabAttack?:boolean;
 /** Use the live fleet cylinder registry for physical crowd contacts. */
 solidActors?:boolean;
 /** Stable fleet id for diagnostics and scene metadata. */
 id?:string;
 /** Optional cap for the expensive drawn-sector rebuilds, e.g. 8 for a fleet. */
 visualHz?:number;
 /** Fleet balance multipliers; 1 keeps the single-robot acceptance values. */
 rangeScale?:number;
 angleScale?:number;
 confirmScale?:number;
 speedScale?:number;
 /** Shared fleet awareness. Standalone robots pass nothing and stay fully local. */
 blackboard?:OpeningRobotBlackboard;
 /** Shared merged shell pool. The owner disposes it; the robot never does. */
 assets?:OpeningRobotAssets;
 /** Waypoint a unit may hold when the fleet alert is high. Defaults to the B5 entrance. */
 guardPoint?:readonly [number,number,number];
}

export interface OpeningRobot{
 root:T.Group;
 /** `others`: optional live feet positions of the other fleet units, for spacing only. */
 update(dt:number,player:T.Vector3,active:boolean,paused:boolean,shadowBudget?:boolean,others?:readonly T.Vector3[],contactEnabled?:boolean):OpeningRobotUpdate;
 acknowledgeContact():void;
 releaseGrab(pushed:boolean):boolean;
 readonly grab:OpeningRobotGrabPhase|null;
 reset():void;
 dispose():void;
 /** Feet position of the robot body, same convention as the player body position. */
 readonly position:T.Vector3;
 readonly state:OpeningRobotState;
 readonly warning:number;
 /** Diagnostics for the offline checks; gameplay still flows through update(). */
 readonly diagnostics:OpeningRobotDiagnostics;
}

export interface OpeningRobotDiagnostics{
 state:OpeningRobotState;
 caught:boolean;
 warning:number;
 position:[number,number,number];
 lastSeen:[number,number,number]|null;
 visible:boolean;
 seenTime:number;
 searchClock:number;
 patrolIndex:number;
 heading:number;
 headOffset:number;
 /** Contacts reported by the shared integrator on the last physics step. */
 contacts:('wall'|'ceiling'|'landed'|'boundary')[];
 /** Routing internals, read by scripts/check-opening-robot.ts. */
 routing:{usedGraph:boolean;stalls:number;abandoned:boolean};
 goal:[number,number,number]|null;
 route:[number,number][];
 graph:GraphEdge[];
 graphNodes:[number,number,string][];
 /** Coordination: shared alert, whether this unit claimed a shared search, and guarding. */
 alert:number;
 supporting:boolean;
 guarding:boolean;
 searchSteps:[number,number][];
 searchStep:number;
 /** Budget: far update tier and whether this unit currently owns shadows/point light. */
 farTier:boolean;
 shadow:boolean;
}

/** Default guard post: the B5 entrance the player must cross after the alarm. */
const DEFAULT_GUARD:[number,number,number]=[O.b5.door,0,O.b5.z1+2.2];

export function createOpeningRobot(world:Navigation,options:OpeningRobotOptions={}):OpeningRobot{
 const patrolRoute=options.route??O.patrol;
 const startingIndex=Math.max(0,Math.min(patrolRoute.length-1,Math.round(options.startIndex??0)));
 const graph=graphFor(world,patrolRoute,options.approach);
 const body=new CharacterPhysics(world,options.solidActors,options.id,ROBOT_BODY.radius,ROBOT_BODY.height);
 const ray=new T.Raycaster();
 const eye=new T.Vector3();
 const scratch=new T.Vector3();
 const wedgeOrigin=new T.Vector3(),wedgeDirection=new T.Vector3();
 const blackboard=options.blackboard??null;
 const unitId=options.id??'opening-robot-0';
 const guardPoint=options.guardPoint??DEFAULT_GUARD;

 // ---------- model: merged shell (shared by the fleet) + per-unit emissive parts ----------
 const ownedAssets=options.assets?null:createOpeningRobotAssets();
 const assets=options.assets??ownedAssets!;
 const root=new T.Group();root.name='opening-security-robot';root.userData={...root.userData,fleetId:unitId};
 const rig=new T.Group();rig.name='opening-security-robot-rig';root.add(rig);
 const turret=new T.Group();turret.name='opening-security-robot-turret';rig.add(turret);
 const eyeMat=new T.MeshStandardMaterial({color:0x2a0b0b,roughness:.35,metalness:.1});
 eyeMat.emissive.setHex(0xff2b2b);eyeMat.emissiveIntensity=1.4;
 const lampMat=new T.MeshStandardMaterial({color:0x3a1010,roughness:.4,metalness:.1});
 lampMat.emissive.setHex(0xff4a30);lampMat.emissiveIntensity=.9;
 const beamMat=new T.MeshBasicMaterial({color:0xff3b30,transparent:true,opacity:.16,side:T.DoubleSide,depthWrite:false});
 const mount=(geometry:T.BufferGeometry,material:T.Material,name:string,parent:T.Object3D,shadow:boolean)=>{
  const mesh=new T.Mesh(geometry,material);mesh.name=name;mesh.castShadow=shadow;mesh.receiveShadow=shadow;parent.add(mesh);return mesh;
 };
 // Yaw first, then pitch in the body (or head) frame, so a lean never tips the heading.
 rig.rotation.order='YXZ';turret.rotation.order='YXZ';
 turret.position.set(...RIG.turret);
 const bodyMesh=mount(assets.bodyGeometry,assets.bodyMaterial,'robot-body',rig,true);
 mount(assets.bandGeometry,assets.bandMaterial,'robot-band',rig,false);
 const headMesh=mount(assets.headGeometry,assets.bodyMaterial,'robot-head',turret,true);
 mount(assets.eyeGeometry,eyeMat,'opening-robot-eye',turret,false);
 mount(assets.beaconGeometry,lampMat,'robot-beacon',turret,false);
 const shadowMeshes=[bodyMesh,headMesh];
 const LIMB_SOURCE={sourceFile:'src/opening/robot.ts'};
 /** Two articulated legs: hip group (pitch + roll) -> thigh, knee pivot group -> shank and foot. */
 const legs=([['ll',-1],['rl',1]] as const).map(([key,side])=>{
  const hip=new T.Group();hip.name='robot-leg-'+key;hip.userData={...LIMB_SOURCE,authorKey:'robot-leg-'+key};
  // Roll about the body axis first, then pitch: the hip abducts, then the thigh swings.
  hip.rotation.order='ZYX';
  hip.position.set(side*RIG.hipX,RIG.hipY,0);
  rig.add(hip);
  const knee=new T.Group();knee.name='robot-knee-'+key;knee.userData={...LIMB_SOURCE,authorKey:'robot-knee-'+key};
  knee.position.set(0,-RIG.segment,0);
  hip.add(knee);
  const upper=mount(assets.legUpperGeometry,assets.legMaterial,'robot-leg-upper',hip,true);
  const lower=mount(assets.legLowerGeometry,assets.legMaterial,'robot-leg-lower',knee,true);
  const foot=mount(assets.footGeometry,assets.legMaterial,'robot-foot',knee,false);
  foot.position.set(0,-RIG.segment,0);
  for(const [mesh,part] of [[upper,'upper'],[lower,'lower'],[foot,'foot']] as const){
   mesh.receiveShadow=false;mesh.userData={...LIMB_SOURCE,authorKey:`robot-leg-${part}-${key}`};
  }
  shadowMeshes.push(upper,lower);
  // The two legs alternate, half a gait cycle apart.
  const offset=(key==='ll'?0:Math.PI)+GAIT.phaseOffset;
  return{hip,knee,foot,side,offset};
 });
 /** Two articulated arms: shoulder group -> upper arm, elbow pivot group -> forearm and hand. */
 const arms=([['la',-1],['ra',1]] as const).map(([key,side])=>{
  const shoulder=new T.Group();shoulder.name='robot-arm-'+key;shoulder.userData={...LIMB_SOURCE,authorKey:'robot-arm-'+key};
  shoulder.rotation.order='ZYX';
  shoulder.position.set(side*RIG.shoulderX,RIG.shoulderY,0);
  rig.add(shoulder);
  const elbow=new T.Group();elbow.name='robot-elbow-'+key;elbow.userData={...LIMB_SOURCE,authorKey:'robot-elbow-'+key};
  elbow.position.set(0,-RIG.arm,0);
  shoulder.add(elbow);
  const upper=mount(assets.armUpperGeometry,assets.legMaterial,'robot-arm-upper',shoulder,true);
  const lower=mount(assets.armLowerGeometry,assets.legMaterial,'robot-arm-lower',elbow,true);
  const hand=mount(assets.handGeometry,assets.legMaterial,'robot-hand',elbow,false);
  hand.position.set(0,-RIG.forearm,0);
  for(const [mesh,part] of [[upper,'upper'],[lower,'lower'],[hand,'hand']] as const){
   mesh.receiveShadow=false;mesh.userData={...LIMB_SOURCE,authorKey:`robot-arm-${part}-${key}`};
  }
  shadowMeshes.push(upper,lower);
  // The arm swings opposite the leg on the same side, so the walk reads as a gait.
  const offset=(key==='la'?0:Math.PI)+GAIT.phaseOffset;
  return{shoulder,elbow,side,offset};
 });
 const sectorCount=Math.max(5,ROBOT.scanSamples);
 const sectorGeometry=new T.BufferGeometry();
 const sectorPositions=new Float32Array((sectorCount+1)*3);
 sectorGeometry.setAttribute('position',new T.BufferAttribute(sectorPositions,3));
 const sectorIndices:number[]=[];
 for(let i=0;i<sectorCount-1;i++)sectorIndices.push(0,i+1,i+2);
 sectorGeometry.setIndex(sectorIndices);
 const sector=new T.Mesh(sectorGeometry,beamMat);sector.name='opening-robot-scan-sector';sector.frustumCulled=false;sector.renderOrder=2;root.add(sector);
 const beaconLight=new T.PointLight(0xff2a1c,1.1,5.5,2);beaconLight.position.set(0,1.5,0);root.add(beaconLight);

 // ---------- authoritative state ----------
 let standby=options.standby?.()??false;
 let state:OpeningRobotState='patrol';
 let caught=false,warning=0,seenTime=0,searchClock=0,scanClock=0;
 let grabbing:OpeningRobotGrabPhase|null=null,reachTime=0,grabRecover=0,stagger=0;
 const reachShoulders={up:1.27,elbow:.18};
 let patrolIndex=1,moveYaw=0,scanYaw=0,routeClock=0,progressClock=0,progressBest=Number.POSITIVE_INFINITY;
 let dwell=0,chaseClock=0,unseenClock=0,visibleNowCache=false,visualClock=0;
 let routeUsedGraph=false,legStalls=0,legAbandoned=false;
 let route:{x:number;z:number}[]=[];
 const lastSeen=new T.Vector3();
 /** Where the body was when the current stall window opened; travel since then is real progress. */
 const progressAnchor=new T.Vector3();
 let hasLastSeen=false;
 /** Coordination and budget state. */
 let supporting=false,guarding=false,shadowOn=true;
 let reportClock=0;
 const playerVelocity=new T.Vector3(),lastSeenVelocity=new T.Vector3(),previousPlayer=new T.Vector3(),stepVelocity=new T.Vector3();
 let hasPreviousPlayer=false;
 let farTier=false,budgetClock=0;
 let searchStep=0,searchLook=0,searchElapsed=0;
 let searchSteps:{x:number;z:number;look:number}[]=[];
 /** Other units' live feet positions for this simulation tick only (fleet spacing, 3C). */
 let neighbours:readonly T.Vector3[]|null=null;
 /** Visual gait state. Advanced only from real displacement and yaw change on a simulated tick. */
 const gaitAnchor=new T.Vector3();
 let gaitYaw=0,gaitPhase=0,gaitWeight=0,gaitSpeed=0,bodyPitch=0,headPitch=0;

 /**
  * Gentle spacing: a unit within `neighbourRadius` and in front of this one turns the
  * heading away from it, more the closer it is. It only offsets the steering target, so the
  * body still moves through the same physics step at the same speed. Never in a chase: the
  * line to the player always wins, so a pincer cannot push a chaser into a door jamb.
  */
 const neighbourBias=()=>{
  if(state==='chase'||!neighbours||!neighbours.length)return 0;
  const fx=-Math.sin(moveYaw),fz=-Math.cos(moveYaw),rx=Math.cos(moveYaw),rz=-Math.sin(moveYaw);
  let bias=0;
  for(const other of neighbours){
   const ox=other.x-body.position.x,oz=other.z-body.position.z,distance=Math.hypot(ox,oz);
   if(distance<1e-3||distance>=GAIT.neighbourRadius||Math.abs(other.y-body.position.y)>C.maxStep*4)continue;
   const ahead=(ox*fx+oz*fz)/distance;
   if(ahead<GAIT.neighbourCone)continue;
   // Neighbour on the right (or dead ahead) -> bear left (+yaw); on the left -> bear right.
   bias+=(ox*rx+oz*rz>=0?1:-1)*GAIT.neighbourBias*(1-distance/GAIT.neighbourRadius);
  }
  return Math.max(-GAIT.neighbourBias,Math.min(GAIT.neighbourBias,bias));
 };

 /** Writes the current gait state onto the leg groups, the rig and the head. */
 const poseGait=()=>{
  const w=gaitWeight;
  for(const leg of legs){
   const phase=gaitPhase+leg.offset,swing=Math.cos(phase);
   leg.hip.rotation.x=STAND_HIP+w*GAIT.thighSwing*Math.sin(phase);
   // Outward roll while the foot swings forward, a touch inward in stance.
   leg.hip.rotation.z=w>0?leg.side*GAIT.hipRoll*w*swing:0;
   // The knee folds the opposite way to the thigh, so the foot lifts and tucks behind.
   leg.knee.rotation.x=STAND_KNEE-w*GAIT.kneeLift*Math.max(0,swing);
   // Keep the sole level while the shank swings under it.
   leg.foot.rotation.x=-(leg.hip.rotation.x+leg.knee.rotation.x);
  }
  for(const arm of arms){
   const phase=gaitPhase+arm.offset;
   arm.shoulder.rotation.z=arm.side*.06;
   arm.shoulder.rotation.x=-w*GAIT.armSwing*Math.sin(phase);
   arm.elbow.rotation.x=GAIT.elbowBend+w*GAIT.elbowSwing*Math.max(0,-Math.sin(phase));
  }
  // The bob lives on the rig only; the scan sector hangs from the root and never moves with it.
  rig.position.y=w>0?w*GAIT.bob*Math.sin(2*gaitPhase):0;
  rig.rotation.x=bodyPitch;
  turret.rotation.x=headPitch;
 };
 /** Standing pose, used at spawn, on reset and whenever the fleet stands down. */
 const standGait=()=>{
  gaitAnchor.copy(body.position);gaitYaw=moveYaw;
  gaitPhase=0;gaitWeight=0;gaitSpeed=0;bodyPitch=0;headPitch=0;
  poseGait();
 };
 /** One simulated tick of gait: stride from real travel plus |Δyaw|·turnStride, then pose. */
 const advanceGait=(dt:number)=>{
  const moved=Math.hypot(body.position.x-gaitAnchor.x,body.position.z-gaitAnchor.z);
  const turned=Math.abs(wrap(moveYaw-gaitYaw));
  gaitAnchor.copy(body.position);gaitYaw=moveYaw;
  const travel=moved<=GAIT.maxStep?moved:0;
  const stride=travel+turned*GAIT.turnStride;
  gaitPhase=(gaitPhase+stride/GAIT.cycle*Math.PI*2)%(Math.PI*2);
  const blend=1-Math.exp(-GAIT.blendRate*dt);
  gaitWeight+=(Math.min(1,stride/dt/GAIT.fullPace)-gaitWeight)*blend;
  // Lean into acceleration from a smoothed ground speed; physics speed itself is instant.
  const previous=gaitSpeed;
  gaitSpeed+=(travel/dt-gaitSpeed)*(1-Math.exp(-GAIT.speedRate*dt));
  const lean=Math.max(-GAIT.maxPitch,Math.min(GAIT.maxPitch,-(gaitSpeed-previous)/dt*GAIT.pitchPerAccel));
  bodyPitch+=(lean-bodyPitch)*blend;
  const nearLastSeen=state==='search'&&hasLastSeen&&Math.hypot(lastSeen.x-body.position.x,lastSeen.z-body.position.z)<GAIT.searchRadius;
  const headTarget=nearLastSeen?GAIT.searchPitch:0;
  headPitch+=(headTarget-headPitch)*(1-Math.exp(-GAIT.headRate*dt));
  poseGait();
 };

 const nodeNearest=(x:number,z:number)=>{
  let best=-1,bestD=Number.POSITIVE_INFINITY;
  for(let i=0;i<graph.nodes.length;i++){const d=Math.hypot(graph.nodes[i].x-x,graph.nodes[i].z-z);if(d<bestD){bestD=d;best=i;}}
  return best;
 };
 const shortestNodes=(from:number,to:number)=>{
  if(from<0||to<0)return null;
  if(from===to)return[from];
  const cost=graph.nodes.map(()=>Number.POSITIVE_INFINITY),prev=graph.nodes.map(()=>-1),seen=graph.nodes.map(()=>false);
  cost[from]=0;
  for(;;){
   let u=-1,uCost=Number.POSITIVE_INFINITY;
   for(let i=0;i<cost.length;i++)if(!seen[i]&&cost[i]<uCost){uCost=cost[i];u=i;}
   if(u<0||u===to)break;
   seen[u]=true;
   for(const v of graph.links[u]){const next=uCost+Math.hypot(graph.nodes[u].x-graph.nodes[v].x,graph.nodes[u].z-graph.nodes[v].z);if(next<cost[v]){cost[v]=next;prev[v]=u;}}
  }
  if(!Number.isFinite(cost[to]))return null;
  const path:number[]=[];
  for(let i=to;i>=0;i=prev[i]){path.unshift(i);if(i===from)break;}
  return path[0]===from?path:null;
 };

 /** Navigation-level corridor check; the physics walk in graphFor() proves the same edges. */
 function segmentClear(ax:number,az:number,bx:number,bz:number):boolean{
  const dx=bx-ax,dz=bz-az,len=Math.hypot(dx,dz);
  if(len<1e-3)return true;
  const probe=body.position.y;
  const steps=Math.max(2,Math.ceil(len/.25));
  for(let i=1;i<=steps;i++){
   const t=i/steps,x=ax+dx*t,z=az+dz*t;
   const h=world.support(x,z,probe+C.maxStep);
   if(h===null)return false;
   if(h>probe+C.maxStep+.001||h<probe-C.maxDrop-.001)return false;
   if(world.blocked(x,z,h))return false;
  }
  return true;
 }

 /** Straight line only when the navigation proves it, otherwise the verified waypoint graph. */
 const planRoute=(goalX:number,goalZ:number,preferGraph:boolean):'straight'|'graph'|'direct'=>{
  const here=body.position;
  if(!preferGraph&&segmentClear(here.x,here.z,goalX,goalZ)){route=[{x:goalX,z:goalZ}];return 'straight';}
  // A mid-leg re-plan has to continue forwards. Anchoring the search on the robot itself
  // would pick the nearest node, which sits behind the body once it has passed it, and the
  // robot would turn around on every re-plan. Anchor on the waypoint being followed instead.
  const anchor=preferGraph&&route.length?route[0]:here;
  const a=nodeNearest(anchor.x,anchor.z),b=nodeNearest(goalX,goalZ),nodes=shortestNodes(a,b);
  if(nodes&&nodes.length){
   const path=nodes.map(i=>({x:graph.nodes[i].x,z:graph.nodes[i].z}));
   const tail={x:goalX,z:goalZ};
   route=Math.hypot(path[0].x-here.x,path[0].z-here.z)<0.4?path.slice(1).concat([tail]):path.concat([tail]);
   return 'graph';
  }
  // No proven corridor exists to that goal: keep the direct attempt, but the stall budget below abandons it.
  route=[{x:goalX,z:goalZ}];
  return 'direct';
 };

 const playerBody=options.solidPlayer?{id:'player',x:0,y:0,z:0,radius:C.radius,height:C.height,visible:true} satisfies ActorBody:undefined;
 const steer=(goal:{x:number;z:number},reach:number,speed:number,dt:number)=>{
  const dx=goal.x-body.position.x,dz=goal.z-body.position.z,distance=Math.hypot(dx,dz);
  if(distance<=reach)return true;
  moveYaw=turnToward(moveYaw,headingTo(dx,dz)+neighbourBias(),ROBOT.turnRate*dt);
  body.step(dt,{forward:speed/C.speed,right:0,sprint:false},moveYaw,false,playerBody);
  return false;
 };
 /** Follows the current route. True on arrival, and also when the leg is abandoned after repeated stalls. */
 const following=(goalX:number,goalZ:number,reach:number,speed:number,dt:number)=>{
  routeClock-=dt;
  legAbandoned=false;
  if(!route.length||routeClock<=0){routeUsedGraph=planRoute(goalX,goalZ,routeUsedGraph)!=='straight';routeClock=ROBOT.replan;}
  let arrived=false;
  while(route.length){
   arrived=steer(route[0],reach,speed,dt);
   if(!arrived)break;
   route.shift();
  }
  if(!arrived){
   // Progress is measured on the point actually being steered at, plus real displacement, so a longer
   // verified detour is never mistaken for being stuck; only a body that goes nowhere counts as grinding.
   const steerTarget=route.length?route[0]:{x:goalX,z:goalZ};
   const gap=Math.hypot(steerTarget.x-body.position.x,steerTarget.z-body.position.z);
   if(gap<progressBest-0.03){progressBest=gap;progressClock=0;progressAnchor.copy(body.position);}
   else if((progressClock+=dt)>ROBOT.stall){
    progressClock=0;routeClock=0;
    if(Math.hypot(body.position.x-progressAnchor.x,body.position.z-progressAnchor.z)>0.4){
     // The body travelled: keep walking instead of treating a detour as a blocked leg.
     progressAnchor.copy(body.position);progressBest=gap;
    }else{
     route=[];
     if(routeUsedGraph&&++legStalls>=ROBOT.maxReplans){legStalls=0;routeUsedGraph=false;legAbandoned=true;return true;}
    }
   }
  }else{progressBest=Number.POSITIVE_INFINITY;progressClock=0;legStalls=0;routeUsedGraph=false;progressAnchor.copy(body.position);}
  return arrived;
 };

 const visibleNow=(player:T.Vector3)=>{
  const dx=player.x-body.position.x,dz=player.z-body.position.z;
  const horizontal=Math.hypot(dx,dz);
  if(horizontal>ROBOT.range*(options.rangeScale??1)||horizontal<0.001)return false;
  const cos=Math.cos(wrap(headingTo(dx,dz)-scanYaw));
  if(cos<Math.cos(ROBOT.halfAngle*(options.angleScale??1)))return false;
  eye.set(body.position.x,body.position.y+ROBOT.eyeHeight,body.position.z);
  scratch.set(player.x,player.y+ROBOT.chestHeight,player.z);
  return openingRobotLineClear(world,eye,scratch);
 };
 /** Reaching the player only counts when the same wall test proves the near side. */
 const canTouchPlayer=(player:T.Vector3)=>{
  eye.set(body.position.x,body.position.y+ROBOT.eyeHeight,body.position.z);
  scratch.set(player.x,player.y+ROBOT.chestHeight,player.z);
  return openingRobotLineClear(world,eye,scratch);
 };

 /** Smooth, speed-capped estimate of the player's own motion, used only for bounded prediction. */
 const trackPlayer=(player:T.Vector3,dt:number)=>{
  if(hasPreviousPlayer&&dt>0){
   stepVelocity.set((player.x-previousPlayer.x)/dt,0,(player.z-previousPlayer.z)/dt);
   const speed=Math.hypot(stepVelocity.x,stepVelocity.z);
   if(speed>ROBOT.playerWalkSpeed)stepVelocity.multiplyScalar(ROBOT.playerWalkSpeed/speed);
   playerVelocity.lerp(stepVelocity,1-Math.exp(-ROBOT.velocitySmoothing*dt));
  }
  previousPlayer.copy(player);
  hasPreviousPlayer=true;
 };

 const walkablePoint=(x:number,z:number,fromY:number)=>{
  const h=world.support(x,z,fromY+C.maxStep);
  if(h===null||Math.abs(h-fromY)>C.maxStep)return false;
  return !world.blocked(x,z,h);
 };

 /**
 * Sector search around the last seen point. The remembered position is always checked
 * first; only a target that was actually moving adds a predicted point and one lateral
 * sweep point, all bounded by `predictMax` so the robot never assumes more than a short
 * extrapolation of the player's last visible velocity.
 */
 const buildSearchPlan=(velocity:T.Vector3)=>{
  searchSteps=[];searchStep=0;searchLook=0;
  if(!hasLastSeen)return;
  const lx=lastSeen.x,lz=lastSeen.z,ly=lastSeen.y;
  searchSteps.push({x:lx,z:lz,look:ROBOT.searchPointSeconds});
  const ox=velocity.x*ROBOT.predictTime,oz=velocity.z*ROBOT.predictTime;
  const lead=Math.hypot(ox,oz);
  if(lead>=ROBOT.predictMin){
   const k=lead>ROBOT.predictMax?ROBOT.predictMax/lead:1;
   const px=lx+ox*k,pz=lz+oz*k;
   if(walkablePoint(px,pz,ly))searchSteps.push({x:px,z:pz,look:ROBOT.searchPointSeconds});
   const speed=Math.hypot(velocity.x,velocity.z);
   const nx=speed>0.2?-velocity.z/speed:0,nz=speed>0.2?velocity.x/speed:1;
   for(const side of [1,-1]){
    const sx=px+nx*ROBOT.searchSpread*side,sz=pz+nz*ROBOT.searchSpread*side;
    if(walkablePoint(sx,sz,ly)){searchSteps.push({x:sx,z:sz,look:ROBOT.searchPointSeconds});break;}
   }
  }
  // Split the same look budget over the plan: one point still gets the full search window.
  const look=Math.max(ROBOT.searchPointSeconds,ROBOT.searchSeconds/searchSteps.length);
  for(const point of searchSteps)point.look=look;
 };

 /** A nearby unit may claim one search of a shared sighting; it never receives a live track. */
 const considerSupport=()=>{
  if(!blackboard||state!=='patrol'&&state!=='scanning')return;
  const sighting=blackboard.sighting;
  if(!sighting)return;
  // Own eyes beat hearsay: a unit that can see the target, or that published this same
  // sighting, must never drop back into a search of its own report.
  if(sighting.by===unitId||visibleNowCache)return;
  if(Math.hypot(sighting.position.x-body.position.x,sighting.position.z-body.position.z)>ROBOT.coordinationRadius)return;
  if(!blackboard.claim(sighting.id,unitId))return;
  lastSeen.copy(sighting.position);hasLastSeen=true;supporting=true;
  buildSearchPlan(sighting.velocity);
  state='search';searchClock=0;searchElapsed=0;searchLook=0;searchStep=0;
  route=[];routeClock=0;progressBest=Number.POSITIVE_INFINITY;progressClock=0;
 };

 const poseInitial=()=>{
  const [px,,pz]=options.approach?.[0]??patrolRoute[startingIndex];
  body.position.set(px,world.support(px,pz,C.maxStep)??0,pz);
  body.velocity.set(0,0,0);body.grounded=true;body.contacts=[];
  patrolIndex=options.approach?.length?startingIndex:(startingIndex+1)%patrolRoute.length;
  const next=patrolRoute[patrolIndex];
  moveYaw=scanYaw=options.initialYaw??headingTo(next[0]-px,next[2]-pz);
  progressAnchor.copy(body.position);
 progressBest=Number.POSITIVE_INFINITY;progressClock=0;legStalls=0;routeUsedGraph=false;
 };
 poseInitial();
 standGait();

 function updateSector(){
  const count=sectorCount;
  const probeY=body.position.y+ROBOT.scanProbeHeight;
  const origin=wedgeOrigin.set(body.position.x,probeY,body.position.z);
  for(let i=0;i<count;i++){
   const t=count===1?0:i/(count-1);
   const angle=scanYaw+(t*2-1)*ROBOT.halfAngle;
   const dx=-Math.sin(angle),dz=-Math.cos(angle);
   ray.set(origin,wedgeDirection.set(dx,0,dz));
   ray.near=0.02;ray.far=ROBOT.scanVisualRange;
   const hits=ray.intersectObjects(world.meshes,false);
   // Land short of the blocker, so the drawn wedge always stays inside what the eye can actually see.
   const length=hits.length?Math.min(ROBOT.scanVisualRange,Math.max(0.35,hits[0].distance-Math.max(.12,Math.min(.4,hits[0].distance*.1)))):ROBOT.scanVisualRange;
   sectorPositions[(i+1)*3]=dx*length;
   sectorPositions[(i+1)*3+1]=ROBOT.scanVisualHeight;
   sectorPositions[(i+1)*3+2]=dz*length;
  }
  sectorPositions[0]=0;sectorPositions[1]=ROBOT.scanVisualHeight;sectorPositions[2]=0;
  sectorGeometry.attributes.position.needsUpdate=true;
 }

 /** Only the units the fleet ranked as nearest keep shadow casting and their point light. */
 const applyShadowBudget=(on:boolean)=>{
  if(on===shadowOn)return;
  shadowOn=on;
  for(const mesh of shadowMeshes)mesh.castShadow=on;
  beaconLight.visible=on;
 };

 const publish=(dt:number)=>{
  root.position.copy(body.position);
  rig.rotation.y=moveYaw;
  turret.rotation.y=wrap(scanYaw-moveYaw);
  // Standing down always shows the standing pose; otherwise only a simulated tick moves a leg.
  if(standby)standGait();else if(dt>0)advanceGait(dt);
  if(!standby&&grabbing){
   const lift=grabbing==='held'?1:Math.min(1,reachTime/(OPENING_ROBOT_GRAB.windup*.7));
   for(const {shoulder,elbow,side} of arms){
    shoulder.rotation.x=T.MathUtils.lerp(shoulder.rotation.x,reachShoulders.up,lift);
    shoulder.rotation.z=T.MathUtils.lerp(shoulder.rotation.z,side*.20,lift);
    elbow.rotation.x=T.MathUtils.lerp(elbow.rotation.x,reachShoulders.elbow,lift);
   }
  }
  rig.rotation.x=stagger>0?-.12*Math.min(1,stagger/.34):0;
  beamMat.opacity=state==='patrol'?.12:state==='scanning'?.18:state==='search'?.16:.26;
  const pulse=dt>0?Math.sin(scanClock*(state==='chase'||state==='caught'?9:2.2)):0;
  eyeMat.emissiveIntensity=(state==='chase'||state==='caught'?2.2:state==='search'?1.7:1.1)+pulse*0.3;
  // Chase: a double-pulse "notice" over the first half second (movement carries on), then a solid beacon.
  const chasing=state==='chase',noticing=chasing&&chaseClock<GAIT.notice;
  const flash=noticing?Math.max(0,Math.sin(chaseClock*Math.PI*4/GAIT.notice)):0;
  beaconLight.intensity=noticing?.6+1.6*flash:chasing?1.5:(state==='patrol'?.75:.95)+.35*(0.5+0.5*Math.sin(scanClock*3.1));
  lampMat.emissiveIntensity=noticing?.5+2.6*flash:chasing?2.2:(state==='caught'?2.4:.9)+pulse*0.4;
  sector.visible=!standby;
  eyeMat.emissive.setHex(standby?0x35bf98:0xff2b2b);eyeMat.color.setHex(standby?0x163e32:0x2a0b0b);
  lampMat.emissive.setHex(standby?0x35bf98:0xff4a30);lampMat.color.setHex(standby?0x163e32:0x3a1010);
  beaconLight.color.setHex(standby?0x35bf98:0xff2a1c);
  if(standby){eyeMat.emissiveIntensity=.6;lampMat.emissiveIntensity=.45;beaconLight.intensity=.18;return;}
  if(grabbing==='reaching'){
   eyeMat.emissive.setHex(0xffa24f);lampMat.emissive.setHex(0xffa24f);
   eyeMat.emissiveIntensity=2.75;lampMat.emissiveIntensity=3.15;
  }
  // A single robot rebuilds the wedge every frame. A fleet caps the expensive sector
  // probes (opts.visualHz) while the detection rays keep running at full physics rate.
  if(!options.visualHz||dt<=0){updateSector();}
  else{
   visualClock+=dt;
   if(visualClock>=1/options.visualHz){visualClock=0;updateSector();}
  }
 };
 publish(0);

 const snapshot=():OpeningRobotUpdate=>({caught,state,warning,grab:grabbing});

 const nextPatrolIndex=()=>{
  let best=0,bestD=Number.POSITIVE_INFINITY;
  for(let i=0;i<patrolRoute.length;i++){const d=Math.hypot(patrolRoute[i][0]-body.position.x,patrolRoute[i][2]-body.position.z);if(d<bestD){bestD=d;best=i;}}
  return best;
 };

 function advance(dt:number,player:T.Vector3,contactEnabled:boolean){
  scanClock+=dt;
  trackPlayer(player,dt);
  grabRecover=Math.max(0,grabRecover-dt);
  if(stagger>0){
   const back=Math.min(1,stagger/.24)*1.72;
   stagger=Math.max(0,stagger-dt);
   body.step(dt,{forward:-back/C.speed,right:0,sprint:false},moveYaw,false,playerBody);
   warning=.48;
   return;
  }
  if(grabbing==='reaching'){
   const dx=player.x-body.position.x,dz=player.z-body.position.z;
   const height=Math.abs(player.y-body.position.y),gap=Math.hypot(dx,dz);
   if(!contactEnabled||gap>OPENING_ROBOT_GRAB.reach+.14||height>OPENING_ROBOT_GRAB.maxRise||!canTouchPlayer(player)){
    grabbing=null;reachTime=0;grabRecover=.28;
   }else{
    const facing=headingTo(dx,dz);
    moveYaw=turnToward(moveYaw,facing,ROBOT.turnRate*1.4*dt);scanYaw=moveYaw;
    if(gap>ROBOT.reach&&Math.abs(wrap(facing-moveYaw))<.4){
     body.step(dt,{forward:.84/C.speed,right:0,sprint:false},moveYaw,false,playerBody);
    }
    warning=.95;
    reachTime+=dt;
    if(reachTime>=OPENING_ROBOT_GRAB.windup){
     const atContact=Math.hypot(player.x-body.position.x,player.z-body.position.z);
     if(atContact<=OPENING_ROBOT_GRAB.contact&&canTouchPlayer(player)){
      caught=true;grabbing='held';state='caught';warning=1;seenTime=0;supporting=false;guarding=false;
     }else{grabbing=null;reachTime=0;grabRecover=.28;}
    }
    return;
   }
  }
  if(grabbing==='held'){warning=1;return;}
  const seen=visibleNow(player);
  visibleNowCache=seen;
  const gap=Math.hypot(player.x-body.position.x,player.z-body.position.z);
  const rise=Math.abs(player.y-body.position.y);
  if(seen){seenTime+=dt;lastSeen.copy(player);lastSeenVelocity.copy(playerVelocity);hasLastSeen=true;}
  else seenTime=Math.max(0,seenTime-dt*2);
  // A sighting is published only from this unit's own eye ray. The blackboard is a stale
  // point plus an alert level; it never receives a live position through cover.
  if(seen&&blackboard){
   reportClock-=dt;
   if(reportClock<=0){reportClock=ROBOT.reportInterval;blackboard.report(unitId,player,playerVelocity);}
  }else if(!seen)reportClock=0;

  if(state==='patrol'||state==='scanning'){
   // A visible target only becomes a chase after the confirm window; being seen is never a failure.
   if(seen&&seenTime>=ROBOT.confirm*(options.confirmScale??1)){
    state='chase';chaseClock=0;unseenClock=0;route=[];routeClock=0;progressBest=Number.POSITIVE_INFINITY;progressClock=0;searchClock=0;routeUsedGraph=false;legStalls=0;legAbandoned=false;supporting=false;
   }else if(seen&&state==='patrol')state='scanning';
   else if(!seen&&state==='scanning')state='patrol';
   considerSupport();
  }else if(state==='chase'){
   chaseClock+=dt;
   // GTA-style lock: one scanned frame opens the chase, and losing sight does not drop it.
   // The unit keeps walking the remembered point for `chaseMemory` seconds first; only then
   // does it fall back to the search pattern. Escape means staying unseen (and getting away)
   // for the whole window, not stepping behind the turret for a frame (owner, 2026-11-27).
   if(seen)unseenClock=0;else unseenClock+=dt;
   if(unseenClock>=ROBOT.chaseMemory){
    // The remembered spot (plus a bounded prediction) is the only allowed goal, never the
    // live position behind cover. A nearby unit may claim the shared search once.
    state='search';searchClock=0;searchElapsed=0;route=[];routeClock=0;progressBest=Number.POSITIVE_INFINITY;progressClock=0;
    buildSearchPlan(lastSeenVelocity);
   }
  }

  guarding=false;
  switch(state){
   case 'patrol':
   case 'scanning':{
    const holdGuard=blackboard!==null&&blackboard.alert>=ROBOT.guardAlert&&Math.hypot(guardPoint[0]-body.position.x,guardPoint[2]-body.position.z)<=ROBOT.guardRadius;
    guarding=holdGuard&&dwell>0;
    if(dwell>0){
     dwell-=dt;
     if(holdGuard){
      // Route guarding (T28): hold the choke point the objective sits behind and face it.
      dwell=Math.max(dwell,ROBOT.guardDwell);
      scanYaw=turnToward(scanYaw,headingTo(guardPoint[0]-body.position.x,guardPoint[2]-body.position.z),ROBOT.turnRate*dt);
     }else if(seen){
      // A scan contact locks the turret on the target: the sweep stops and the head follows
      // it while the confirm window fills. Otherwise the head sweeps past a target it just
      // touched, so being scanned never reads as being locked (owner, 2026-11-27).
      scanYaw=turnToward(scanYaw,headingTo(player.x-body.position.x,player.z-body.position.z),ROBOT.turnRate*dt);
     }else{
      scanYaw=turnToward(scanYaw,moveYaw+Math.sin(scanClock*ROBOT.sweepRate)*ROBOT.sweep,ROBOT.turnRate*dt);
     }
     body.step(dt,{forward:0,right:0,sprint:false},moveYaw,false);
    }else if(seen){
     scanYaw=turnToward(scanYaw,headingTo(player.x-body.position.x,player.z-body.position.z),ROBOT.turnRate*dt);
     body.step(dt,{forward:0,right:0,sprint:false},moveYaw,false);
    }else{
     scanYaw=turnToward(scanYaw,moveYaw+Math.sin(scanClock*ROBOT.sweepRate)*ROBOT.sweep,ROBOT.turnRate*dt);
     const [tx,,tz]=patrolRoute[patrolIndex];
     if(following(tx,tz,ROBOT.patrolReach,ROBOT.patrolSpeed,dt)){
      patrolIndex=(patrolIndex+1)%patrolRoute.length;route=[];routeClock=0;dwell=ROBOT.patrolDwell;
     }
    }
    warning=state==='scanning'?0.15+0.35*Math.min(1,seenTime/ROBOT.confirm):0;
    break;
   }
   case 'chase':{
    let goalX=seen?player.x:lastSeen.x,goalZ=seen?player.z:lastSeen.z;
    if(seen){
     // Bounded aim-ahead only: capture still checks the real player position, and the
     // predicted point must be on walkable ground before it is used.
     const ox=playerVelocity.x*ROBOT.interceptLead,oz=playerVelocity.z*ROBOT.interceptLead;
     const lead=Math.hypot(ox,oz);
     if(lead>0.02){
      const k=lead>ROBOT.interceptMax?ROBOT.interceptMax/lead:1;
      const ax=player.x+ox*k,az=player.z+oz*k;
      const h=world.support(ax,az,player.y+C.maxStep);
      if(h!==null&&Math.abs(h-player.y)<=C.maxStep&&!world.blocked(ax,az,h)){goalX=ax;goalZ=az;}
     }
    }
    following(goalX,goalZ,ROBOT.reach,ROBOT.chaseSpeed*(options.speedScale??1)*(options.grabAttack?1.20:1),dt);
    // A goal it cannot physically reach is treated as lost sight, never ground into the wall.
    if(legAbandoned){state='search';searchClock=0;searchElapsed=0;route=[];routeClock=0;buildSearchPlan(lastSeenVelocity);}
    scanYaw=turnToward(scanYaw,headingTo(goalX-body.position.x,goalZ-body.position.z),ROBOT.turnRate*dt);
    warning=0.7+0.3*Math.max(0,1-Math.hypot(player.x-body.position.x,player.z-body.position.z)/ROBOT.range);
    const reach=options.grabAttack?OPENING_ROBOT_GRAB.reach:ROBOT.capture;
    const maxRise=options.grabAttack?OPENING_ROBOT_GRAB.maxRise:ROBOT.captureRise;
    if(state==='chase'&&contactEnabled&&seen&&grabRecover<=0&&chaseClock>=ROBOT.captureGrace&&gap<=reach&&rise<=maxRise&&canTouchPlayer(player)){
     if(options.grabAttack){grabbing='reaching';reachTime=0;warning=.95;}
     else{caught=true;state='caught';warning=1;seenTime=0;supporting=false;guarding=false;}
    }
    break;
   }
   case 'search':{
    if(seen&&seenTime>=ROBOT.confirm*(options.confirmScale??1)){
     state='chase';chaseClock=0;unseenClock=0;route=[];routeClock=0;supporting=false;
    }else{
     searchElapsed+=dt;
     const step=searchSteps[searchStep];
     if(step){
      // Walk the sector points in order; look around on arrival, then move to the next one.
      const arrived=following(step.x,step.z,ROBOT.patrolReach,ROBOT.searchSpeed*(options.speedScale??1),dt);
      if(arrived){searchClock+=dt;searchLook+=dt;}
      if(legAbandoned||searchLook>=step.look){
       searchLook=0;
       if(searchStep+1<searchSteps.length)searchStep++;
       else searchClock=Math.max(searchClock,ROBOT.searchSeconds);
      }
     }else searchClock+=dt;
     scanYaw=wrap(scanYaw+ROBOT.spinRate*dt);
     warning=0.4;
     if(searchClock>=ROBOT.searchSeconds||searchElapsed>ROBOT.searchSeconds+ROBOT.searchTravelCap){
      state='patrol';seenTime=0;route=[];routeClock=0;patrolIndex=nextPatrolIndex();dwell=ROBOT.patrolDwell;hasLastSeen=false;
      supporting=false;guarding=false;searchSteps=[];searchStep=0;searchLook=0;
     }
    }
    break;
   }
   case 'caught':
    warning=1;
    break;
  }
 }

 function reset(){
  caught=false;grabbing=null;reachTime=0;grabRecover=0;stagger=0;state='patrol';warning=0;seenTime=0;searchClock=0;scanClock=0;chaseClock=0;unseenClock=0;
  hasLastSeen=false;lastSeen.set(0,0,0);visibleNowCache=false;
  route=[];routeClock=0;progressBest=Number.POSITIVE_INFINITY;progressClock=0;dwell=0;
  routeUsedGraph=false;legStalls=0;legAbandoned=false;visualClock=0;
  supporting=false;guarding=false;reportClock=0;farTier=false;budgetClock=0;
  searchStep=0;searchLook=0;searchElapsed=0;searchSteps=[];
  playerVelocity.set(0,0,0);lastSeenVelocity.set(0,0,0);hasPreviousPlayer=false;
  poseInitial();
  standGait();
  publish(0);
 }

 root.visible=true;

 return{
  root,
  /**
   * active=false -> hide the model and freeze everything.
   * paused=true or dt<=0 -> read only: same state, warning and timers, no movement, no lastSeen change.
   * shadowBudget=false -> emissive-only unit: no shadow casting, no point light (T26).
   * others -> other units' feet positions; outside a chase, one inside 1.2 m ahead biases the heading (3C).
   */
  update(dt:number,player:T.Vector3,active:boolean,paused:boolean,shadowBudget=true,others?:readonly T.Vector3[],contactEnabled=true):OpeningRobotUpdate{
   const quiet=options.standby?.()??false;if(quiet!==standby){standby=quiet;publish(0);}
   root.visible=active;
   applyShadowBudget(active&&shadowBudget);
   if(!active||paused||!(dt>0))return snapshot();
   // T27: far units simulate at a fixed lower rate. Movement still uses the same physics
   // step and a fixed step size, so the body never jumps; the leftover time is carried.
   let simDt=dt;
   const distance=Math.hypot(player.x-body.position.x,player.z-body.position.z);
   const far=distance>ROBOT.farDistance+(farTier?-ROBOT.farHysteresis:ROBOT.farHysteresis);
   farTier=far;
   if(far){
    budgetClock+=dt;
    if(budgetClock<1/ROBOT.farHz)return snapshot();
    simDt=1/ROBOT.farHz;
    budgetClock=Math.min(budgetClock-simDt,simDt);
   }else budgetClock=0;
   neighbours=others??null;
   if(playerBody){playerBody.x=player.x;playerBody.y=player.y;playerBody.z=player.z;}
   advance(simDt,player,contactEnabled);
   neighbours=null;
   publish(simDt);
   return snapshot();
  },
  // A live contact costs health, not a trip back to the checkpoint. Recheck
  // proximity on a later simulation tick instead of retaining a historic hit.
  acknowledgeContact(){if(caught||grabbing){caught=false;grabbing=null;reachTime=0;grabRecover=OPENING_ROBOT_GRAB.recover;state='chase';}},
  releaseGrab(pushed){
   if(grabbing!=='held')return false;
   caught=false;grabbing=null;reachTime=0;state='chase';route=[];routeClock=0;
   stagger=pushed?.50:0;grabRecover=pushed?OPENING_ROBOT_GRAB.pushRecover:OPENING_ROBOT_GRAB.recover;
   return true;
  },
  get grab(){return grabbing;},
  reset,
  dispose(){
   root.removeFromParent();
   sectorGeometry.dispose();
   eyeMat.dispose();lampMat.dispose();beamMat.dispose();
   if(ownedAssets)ownedAssets.dispose();
   graphCache.delete(world);
  },
  get position(){return body.position;},
  get state(){return state;},
  get warning(){return warning;},
  get diagnostics(){
   return{
    state,caught,warning,
    position:body.position.toArray() as [number,number,number],
    lastSeen:hasLastSeen?lastSeen.toArray() as [number,number,number]:null,
    visible:visibleNowCache,seenTime,searchClock,patrolIndex,
    heading:moveYaw,headOffset:wrap(scanYaw-moveYaw),
    contacts:body.contacts.map(c=>c.type) as ('wall'|'ceiling'|'landed'|'boundary')[],
    routing:{usedGraph:routeUsedGraph,stalls:legStalls,abandoned:legAbandoned},
    goal:route.length?[route[route.length-1].x,0,route[route.length-1].z] as [number,number,number]:null,
    route:route.map(r=>[Math.round(r.x*100)/100,Math.round(r.z*100)/100] as [number,number]),
    graph:graph.edges,
    graphNodes:graph.nodes.map(n=>[n.x,n.z,n.name] as [number,number,string]),
    alert:blackboard?blackboard.alert:0,
    supporting,guarding,
    searchSteps:searchSteps.map(s=>[Math.round(s.x*100)/100,Math.round(s.z*100)/100] as [number,number]),
    searchStep,
    farTier,shadow:shadowOn,
   };
  },
 };
}
