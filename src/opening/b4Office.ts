import {B4_LIFT as L, OPENING} from './spatialLayout';
import {LIFT, LIFT_LANDING, callLift, type LiftBox} from './lift';
import type {OpeningStage} from './contracts';

/**
 * The fifth-floor principal's office and the three abduction beats (Task E).
 *
 * Everything here is measured from Task D's landing (`LIFT_LANDING`): the office hangs off the
 * corridor's closed door, so its floor, ceiling and door share the landing's planes and no
 * value is restated. Collision is a box list mounted by `navigation.ts` next to the landing's,
 * and the room's shell is rendered by `b4Shell.ts` from the same list.
 *
 * The beats are **state**, not timers: each fires once, latches, and is readable through
 * `officeDebug()`. Nothing is gated on elapsed time — the 30–45 s traversal is an outcome, not
 * a stopwatch. `tickOffice` is called from `openingSupport` with the queried point, the same
 * one hook the lift uses, so the beats advance at simulation rate with no per-frame owner.
 *
 * Two things are gated on *story*, never on time: the beats wait for `setOfficeArmed` (the
 * errand has been accepted), and both shaft openings are sealed by a guard whenever the car is
 * on the other floor. Neither is a pause: the lift still answers, the lamps still light.
 */

const WALL = L.wall;
/** Keep neighbouring collision boxes touching without sharing a plane (same trick as lift.ts). */
const HAIR = 1e-6;

/* ------------------------------------------------------------------ */
/* Geometry                                                            */
/* ------------------------------------------------------------------ */

const doorX0 = LIFT_LANDING.corridorX1;                 // 55.13, the corridor's end wall
const doorX1 = doorX0 + WALL;                           // 55.25
const zMid = (L.z0 + L.z1) / 2;                         // 12.40, the doorway centre
const floorTop = LIFT_LANDING.floorTop;                 // 21.06
const ceilBottom = LIFT_LANDING.ceilBottom;             // 21.50

/** The office interior: 5.0 m deep behind the door, 6.0 m across, the landing's clear height. */
const interior = {
 x0: doorX1, x1: doorX1 + 5.0,
 z0: zMid - 3.0, z1: zMid + 3.0,
} as const;

const desk = {x0: interior.x1 - 1.95, x1: interior.x1 - 1.15, z0: zMid - .90, z1: zMid + .90, h: .76} as const;
const shelf = {x0: interior.x0 + 1.05, x1: interior.x0 + 3.05, z0: interior.z0 + .05, z1: interior.z0 + .45, h: 2.00} as const;
const chair = {x: desk.x1 + .52, z: zMid, size: .54, seat: .46} as const;
const laptop = {x: (desk.x0 + desk.x1) / 2, z: zMid, y: floorTop + desk.h + .02} as const;

export const B4_OFFICE = {
 revision: 'opening-2030-v9-office',
 floorTop, ceilBottom, wall: WALL,
 door: {x0: doorX0, x1: doorX1, z0: LIFT_LANDING.officeZ0, z1: LIFT_LANDING.officeZ1, height: L.officeDoor.height, centre: zMid},
 /** How long the leaf takes to swing open (and back). The doorway stays solid until it has. */
 doorSwingSeconds: .9,
 interior, desk, shelf, chair, laptop,
 /**
  * Where the player stands to pick the MacBook up: directly south of the desk, facing north
  * across it. Not `desk.x0 - .45` — that lands on the chair, which is what turns the approach
  * into a step around it.
  */
 laptopStand: {x: laptop.x, z: desk.z1 + .55},
 /**
  * Wall-mounted CCTV on the B6 hall's west wall, beside the lift: walking the west aisle
  * puts the screen in view before the lift doors. It faces +x, so the mesh's own orientation
  * is unchanged. The .24 m stand-off keeps the swung frame clear of the wall (same geometry
  * as the old B04 mount), and `y` is measured from the hall floor, not from zero: the hall
  * stands on the auditorium's 5.1 m entrance landing.
  */
 cctv: {x: OPENING.b6.x0 + .06 + .24, z: -56.00, y: L.ground + 1.92, w: .90, h: .54, tilt: -.42},
 /** The volume in front of the screen that fires beat 1. */
 cctvTrigger: {x0: OPENING.b6.x0 + .07, x1: OPENING.b6.x0 + 2.2, z0: -57.60, z1: -54.40},
 /**
  * Ground call button on the hall-facing face of the shaft's east wall, south of the doors.
  * The shaft now stands free inside the B6 hall, so the face is `x1 + wall`, not `x1`; the
  * plate sits on the 0.30 m pier south of the doorway.
  */
 callGround: {x: L.x1 + L.wall + .02, z: (L.door.z1 + L.z1) / 2, y: L.ground + 1.15, radius: .70},
 /** 5F call point: on the corridor's south wall, a step past the lobby mouth, so the car can
  * be called back down from the office side as well as from the car. */
 call5f: {x: LIFT_LANDING.lobbyX1 + .45, z: LIFT_LANDING.corridorZ1 - .40, y: L.landing + 1.15, radius: .95},
 /** Beat 3's volume: the 5F corridor, before the office door. */
 corridorTrigger: {x0: LIFT_LANDING.lobbyX1 + .2, x1: LIFT_LANDING.corridorX1 - .2, z0: LIFT_LANDING.corridorZ0 + .1, z1: LIFT_LANDING.corridorZ1 - .1},
 /**
  * The shaft's 5F landing guard. Task D leaves the doorway open when the car is elsewhere; at
  * the 5F plate that is a 15.96 m drop, so a leaf closes it whenever the car is away. It sits
  * 1 cm west of the plate edge so it never overlaps the landing footprint.
  */
 shaftGuard: {x0: L.x1 - .05, x1: L.x1, z0: L.z0, z1: L.z1},
 /**
  * The shaft's ground-side guard (E.5 / A.3.1): the car's own door leaves travel with the car,
  * so with the car parked at the landing the lobby doorway is an open shaft. Same pattern as
  * the 5F guard, in the doorway itself. Its top is the **ground lobby's** ceiling, not the
  * shaft's: a guard tall enough to reach 5F would stand in the car's own 5F doorway and seal
  * the way out of the lift whenever the car is parked upstairs — the normal state. The ground
  * room's ceiling is the highest a ground-floor player can be, so sealing to it seals the hole.
  */
 groundGuard: {x0: L.x1 - .05, x1: L.x1, z0: L.door.z0, z1: L.door.z1, bottom: L.ground, top: OPENING.b6.floor + OPENING.b6.clearHeight},
 /**
  * E.8's secondary dressing. Scenery only: no collision, no trigger, nothing that stops the
  * player. The trolley is the one object in the beat that says people left in a hurry.
  */
 dressing: {
  /** The building's own evacuation notice, on the corridor's north wall, facing the walker. */
  evacSign: {x: (LIFT_LANDING.lobbyX1 + LIFT_LANDING.corridorX1) / 2 + 1.2, y: floorTop + 1.55, z: LIFT_LANDING.corridorZ0 + .012},
  /** Park lengthwise at the north wall, leaving the direct route clear. */
  trolley: {x: (LIFT_LANDING.lobbyX1 + LIFT_LANDING.corridorX1) / 2 - 1.0, y: floorTop, z: LIFT_LANDING.corridorZ0+.36, yaw: Math.PI/2},
  /** One corridor ceiling panel that is not quite dead, near the corridor mouth. */
  flickerPanel: {x: LIFT_LANDING.lobbyX1 + 1.0, y: ceilBottom - .02, z: (LIFT_LANDING.corridorZ0 + LIFT_LANDING.corridorZ1) / 2},
 },
} as const;

/** Every cue the office plays, so a gate can prove each one exists in the audio manifest. */
export const OFFICE_CUES = {
 feed: 'robot_servo_loop',
 glitch: 'sfx_glitch_burst',
 /** Placeholder for E.2 beat 3's muffled shout: the closest shipped cue to a human cry of
  * being taken. Replaced by the Phase 2 abduction SFX pass (Task 6.7). */
 shout: 'robot_capture',
 doorClose: 'ui_cancel',
 doorOpen: 'ui_confirm',
} as const;

/* ------------------------------------------------------------------ */
/* Collision                                                           */
/* ------------------------------------------------------------------ */

/** Walkable office footprint: the floor box `b4OfficeBoxes()` mounts, threshold included. */
export function officeFloorContains(x: number, z: number): boolean {
 return x >= doorX0 && x <= interior.x1 && z >= interior.z0 && z <= interior.z1;
}

/** The office shell, its furniture and the 5F shaft guard: the boxes `navigation.ts` mounts. */
export function b4OfficeBoxes(): LiftBox[] {
 const {x0, x1, z0, z1} = interior, out: LiftBox[] = [];
 const push = (name: string, bx0: number, bx1: number, bz0: number, bz1: number, bottom: number, top: number) => {
  if (bx1 - bx0 > HAIR && bz1 - bz0 > HAIR && top - bottom > HAIR) out.push({name, x0: bx0, x1: bx1, z0: bz0, z1: bz1, bottom, top});
 };
 // Floor starts at the door wall so there is no gap in the threshold.
 push('opening-office-floor', doorX0, x1, z0, z1, floorTop - .30, floorTop);
 push('opening-office-wall-north', x0, x1, z0 - WALL, z0, floorTop, ceilBottom);
 push('opening-office-wall-south', x0, x1, z1, z1 + WALL, floorTop, ceilBottom);
 push('opening-office-wall-east', x1, x1 + WALL, z0 - WALL, z1 + WALL, floorTop, ceilBottom);
 push('opening-office-ceiling', doorX0, x1 + WALL, z0 - WALL, z1 + WALL, ceilBottom, ceilBottom + WALL);
 push('opening-office-desk', desk.x0, desk.x1, desk.z0, desk.z1, floorTop, floorTop + desk.h);
 push('opening-office-shelf', shelf.x0, shelf.x1, shelf.z0, shelf.z1, floorTop, floorTop + shelf.h);
 push('opening-office-chair', chair.x - chair.size / 2, chair.x + chair.size / 2, chair.z - chair.size / 2, chair.z + chair.size / 2, floorTop, floorTop + chair.seat);
 // Both shaft guards start solid; `installOffice`/`tickOffice` open the one whose floor the
 // car is standing at (see `syncShaftGuard` / `syncGroundGuard`).
 push('opening-office-shaft-guard', B4_OFFICE.shaftGuard.x0, B4_OFFICE.shaftGuard.x1, B4_OFFICE.shaftGuard.z0, B4_OFFICE.shaftGuard.z1, floorTop, ceilBottom);
 push('opening-office-ground-guard', B4_OFFICE.groundGuard.x0, B4_OFFICE.groundGuard.x1, B4_OFFICE.groundGuard.z0, B4_OFFICE.groundGuard.z1, B4_OFFICE.groundGuard.bottom, B4_OFFICE.groundGuard.top);
 return out;
}

/* ------------------------------------------------------------------ */
/* State                                                               */
/* ------------------------------------------------------------------ */

/** Wall-clock seconds (`performance.now()`), the same clock `lift.ts` rides on. */
function nowSeconds(): number {
 return (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;
}

export type OfficeBeat = 'lobby_feed' | 'feed_dies' | 'corridor_sound';
interface OfficeState {
 doorOpen: boolean;
 beats: Record<OfficeBeat, number | null>;
 /** The screen's last drawn frame and when it was drawn, so the feed animates without a frame loop. */
 feedFrame: number;
 /**
  * Every completed drawing of the feed, monotonically. A gate samples the figure rects only
  * when this has advanced, so a read can never be mistaken for a stale frame. A plain
  * integer increment inside the existing draw: no allocation, no change to what is drawn.
  */
 feedDraws: number;
 feedDrawnAt: number;
 feedDead: boolean;
 startedAt: number;
 /**
  * E-F3: the three beats are armed by the errand, not by walking into the lobby. `false` until
  * `experience.ts` says the story has reached the errand, so a player who finds the side door
  * early cannot spend the scene.
  */
 armed: boolean;
 /** The leaf's current hinge angle, and the swing that is moving it there. */
 doorAngle: number;
 doorSwing: {from: number; to: number; at: number} | null;
 /** The last lamp intensities `syncCallLamps` wrote, so a gate can read what the plates got. */
 lamps: {ground: number; top: number};
}
const state: OfficeState = {
 doorOpen: false,
 beats: {lobby_feed: null, feed_dies: null, corridor_sound: null},
 feedFrame: 0, feedDraws: 0, feedDrawnAt: -1, feedDead: false, startedAt: nowSeconds(),
 armed: false, doorAngle: 0, doorSwing: null, lamps: {ground: .25, top: .25},
};

/** Arm or disarm the beats (E-F3). Disarming never unlatches a beat that has already fired. */
export function setOfficeArmed(on: boolean): void {
 state.armed = on;
}

/** Everything the gate reads. Plain data: no functions, no class instances. */
export function officeDebug() {
 return {
  revision: B4_OFFICE.revision,
  armed: state.armed,
  doorOpen: state.doorOpen,
  door: {angle: +state.doorAngle.toFixed(4), target: DOOR_SWING, seconds: B4_OFFICE.doorSwingSeconds, swinging: state.doorSwing !== null},
  lamps: {...state.lamps},
  beats: {...state.beats},
  beatOrder: (Object.entries(state.beats) as [OfficeBeat, number | null][])
   .filter(([, at]) => at !== null).sort((a, b) => a[1]! - b[1]!).map(([name]) => name),
  feed: state.feedDead ? 'dead' : state.beats.lobby_feed === null ? 'idle' : 'playing',
 /** E.10: what the canvas was last drawn with, and how many draws have completed. */
 feedFrame: state.feedFrame,
 feedDraws: state.feedDraws,
 feedFigures: state.feedDead ? [] : feedLayout(state.feedFrame),
  lift: {phase: LIFT.phase, y: +LIFT.y.toFixed(4), doors: +LIFT.doors.toFixed(3), call: LIFT.call, ground: L.ground, landing: L.landing},
  geometry: {
   door: B4_OFFICE.door, interior: B4_OFFICE.interior, laptop: B4_OFFICE.laptop,
   cctv: B4_OFFICE.cctv, callGround: B4_OFFICE.callGround, call5f: B4_OFFICE.call5f,
   dressing: B4_OFFICE.dressing, shaftGuard: B4_OFFICE.shaftGuard, groundGuard: B4_OFFICE.groundGuard,
  },
 };
}

/**
 * Addendum 5 C.3 — may the office door be offered as an interaction right now?
 *
 * This used to live inline in `experience.ts`'s `target()`, where no gate could reach it:
 * mutation-testing the `armed` term left every check green because the stage ternary
 * short-circuits before the door item is evaluated. Extracted here, the rule has one
 * home and the gate can hold each term:
 *  - `stage !== 'to_b5'`: the dinner hand-off owns the interaction slot on the walk in;
 *  - `!hasRepeat`: the coordinator's repeat line owns the slot on the walk back;
 *  - `atFifth`: the door is only reachable from the fifth floor;
 *  - `armed` / `!doorOpen`: a player exploring before the hand-off must not spend the
 *    one abduction on an empty office (C.3), and a door already open is not a target.
 */
export function officeDoorOffered(where:{stage:OpeningStage;atFifth:boolean;hasRepeat:boolean}):boolean {
 const now = officeDebug();
 return where.stage !== 'to_b5' && !where.hasRepeat && where.atFifth && now.armed && !now.doorOpen;
}

/* ------------------------------------------------------------------ */
/* Visuals (registered by b4Shell; absent in Node)                     */
/* ------------------------------------------------------------------ */

export interface OfficeVisual {
 /** The office door's hinge group: rotating it swings the leaf into the office. */
 doorHinge?: {rotation: {y: number}};
 /** The CCTV screen: a canvas the office redraws, or a plain material when there is no DOM. */
 screen?: {canvas?: HTMLCanvasElement; texture?: {needsUpdate: boolean}; material?: {emissiveIntensity: number}};
 /** The two call plates, lit while their call is pending. */
 callGround?: {material?: {emissiveIntensity: number}};
 call5f?: {material?: {emissiveIntensity: number}};
 /** The car's small screen, which carries the dying feed between floors. */
 carScreen?: {material?: {emissiveIntensity: number}};
 /** E.8's dying ceiling panel: one corridor lamp that is not quite out. */
 flicker?: {material?: {emissiveIntensity: number}};
}
let visual: OfficeVisual = {};

export function attachOfficeVisual(next: OfficeVisual): void {
 visual = {...visual, ...next};
 syncCallLamps();
 syncDoorVisual();
 animateFlicker();
 drawFeed(true);
}

/** The cue sink `experience.ts` registers so a beat can use the game's own mixer. */
let cue: ((name: string, position?: [number, number, number]) => void) | null = null;
export function setOfficeCue(fn: typeof cue): void { cue = fn; }

/* ------------------------------------------------------------------ */
/* The beats                                                           */
/* ------------------------------------------------------------------ */

function fire(beat: OfficeBeat): void {
 if (state.beats[beat] !== null) return;                    // latches: once, ever
 state.beats[beat] = +(nowSeconds() - state.startedAt).toFixed(3);
 if (beat === 'feed_dies') {
  state.feedDead = true;
  drawFeed(true);
  cue?.(OFFICE_CUES.glitch, [B4_OFFICE.cctv.x, B4_OFFICE.cctv.y, B4_OFFICE.cctv.z]);
 } else if (beat === 'lobby_feed') {
  cue?.(OFFICE_CUES.feed, [B4_OFFICE.cctv.x, B4_OFFICE.cctv.y, B4_OFFICE.cctv.z]);
 } else {
  // Placeholder abduction sound: a distant servo, a muffled shout, then a door closing.
  // Phase 2's SFX pass (Task 6.7) replaces all three.
  const at: [number, number, number] = [LIFT_LANDING.corridorX1 - .5, floorTop + 1.2, zMid];
  cue?.(OFFICE_CUES.feed, at);
  cue?.(OFFICE_CUES.shout, at);
  cue?.(OFFICE_CUES.doorClose, at);
 }
}

const inside = (x: number, z: number, r: {x0: number; x1: number; z0: number; z1: number}) =>
 x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1;

/**
 * Advance the office from one world query. `x,z,y` is the queried point, the same one the lift
 * uses: a player standing in a trigger volume is enough, so no input or frame hook is needed.
 */
export function tickOffice(x: number, z: number, y: number): void {
 const atGround = Math.abs(y - L.ground) <= .30;
 const atFifth = Math.abs(y - floorTop) <= .30;
 // E-F3: nothing fires — and nothing latches — until the errand has armed the scene. A player
 // who walks in at `to_b5`/`to_b4` still gets a working lift, a lit button and a live feed;
 // they just do not spend the one run of the abduction.
 if (state.armed) {
  // Beat 1: the first clear look at the screen walking in from the side door.
  if (atGround && inside(x, z, B4_OFFICE.cctvTrigger)) fire('lobby_feed');
  // Beat 2: the feed dies the moment the car's doors start to close.
  if (state.beats.lobby_feed !== null && LIFT.phase === 'doors-closing') fire('feed_dies');
  // Beat 3: the corridor carries it by sound, before the office door.
  if (atFifth && inside(x, z, B4_OFFICE.corridorTrigger)) fire('corridor_sound');
 }

 // Call points. `tickOffice` runs before `tickLift` in `openingSupport`, so a press set here
 // is honoured by the same frame's lift step.
 if (atGround && Math.hypot(x - B4_OFFICE.callGround.x, z - B4_OFFICE.callGround.z) <= B4_OFFICE.callGround.radius) callLift('ground');
 if (atFifth && Math.hypot(x - B4_OFFICE.call5f.x, z - B4_OFFICE.call5f.z) <= B4_OFFICE.call5f.radius) callLift('top');

 syncShaftGuard();
 syncGroundGuard();
 syncCallLamps();
 syncDoorVisual();
 animateFeed();
 animateFlicker();
}

/* ------------------------------------------------------------------ */
/* Door, guard, lamps                                                  */
/* ------------------------------------------------------------------ */

export function openOfficeDoorInstant(): void {
 state.doorOpen = true;
 state.doorAngle = DOOR_SWING;
 state.doorSwing = null;
 syncDoorObstacle();
 syncDoorVisual();
}

/** Open the office door. Returns false when it is already open. */
export function openOfficeDoor(): boolean {
 if (state.doorOpen) return false;
 state.doorOpen = true;
 cue?.(OFFICE_CUES.doorOpen, [B4_OFFICE.door.x0, floorTop + 1.1, zMid]);
 startDoorSwing(DOOR_SWING);
 // The leaf is still across its doorway: `syncDoorObstacle` only clears it once the swing has
 // finished (E.6), so the player cannot walk through a door that is visibly moving.
 syncDoorObstacle();
 syncDoorVisual();
 return true;
}

/** Close it again on a restart, so a fresh run starts at a closed office. */
export function resetOffice(): void {
 const wasMoved = state.doorOpen || state.doorAngle > 1e-3;
 state.doorOpen = false;
 state.beats = {lobby_feed: null, feed_dies: null, corridor_sound: null};
 state.feedDead = false;
 state.feedFrame = 0;
 state.feedDrawnAt = -1;
 state.startedAt = nowSeconds();
 // The reverse swing: the leaf walks back to the jamb over the same duration. The doorway is
 // solid from the first frame of it, which is the safe direction to be wrong in.
 if (wasMoved) startDoorSwing(0); else state.doorSwing = null;
 syncDoorObstacle();
 syncDoorVisual();
 syncCallLamps();
 drawFeed(true);
}

type MutableBox = {name: string; x: number; z: number; w: number; d: number; bottom: number; top: number};
let doorObstacles: {obstacles: MutableBox[]; door: MutableBox | null; guard: MutableBox | null; groundGuard: MutableBox | null} | null = null;
let syncMesh: ((o: any) => void) | null = null;

export function bindOfficeMeshSync(sync: (o: any) => void): void {
 syncMesh = sync;
 if (doorObstacles?.door) sync(doorObstacles.door);
 if (doorObstacles?.guard) sync(doorObstacles.guard);
 if (doorObstacles?.groundGuard) sync(doorObstacles.groundGuard);
}

export function detachOffice(): void {
 visual = {};
 doorObstacles = null;
 syncMesh = null;
 cue = null;
}

/**
 * Capture the three obstacles the office animates, after `navigation.ts` has mounted them.
 * All are rewritten in place, exactly like the lift's car, so nothing is rebuilt.
 */
export function installOffice(obstacles: MutableBox[]): void {
 const door = obstacles.find(o => o.name === 'opening-lift-5f-office-door') ?? null;
 const guard = obstacles.find(o => o.name === 'opening-office-shaft-guard') ?? null;
 const groundGuard = obstacles.find(o => o.name === 'opening-office-ground-guard') ?? null;
 doorObstacles = {obstacles, door, guard, groundGuard};
 syncDoorObstacle();
 syncShaftGuard();
 syncGroundGuard();
}

/**
 * True once the leaf has cleared its doorway; until then the doorway stays solid (E.6).
 * The leaf swings east into the room, clear of the approaching player.
 */
const doorClear = () => state.doorOpen && state.doorAngle >= DOOR_SWING - 1e-3;

function syncDoorObstacle(): void {
 const o = doorObstacles?.door;
 if (!o) return;
 if (doorClear()) { o.bottom = floorTop; o.top = floorTop; }     // no height, no collision
 else { o.bottom = floorTop; o.top = floorTop + L.officeDoor.height; }
 syncMesh?.(o);
}

function syncShaftGuard(): void {
 const o = doorObstacles?.guard;
 if (!o) return;
 // The car is at 5F: the doorway is a doorway. Anywhere else it is a 15.96 m drop.
 const carAtTop = Math.abs(LIFT.y - floorTop) <= .30;
 o.bottom = floorTop;
 o.top = carAtTop ? floorTop : ceilBottom;
 syncMesh?.(o);
}

/**
 * A.3.1: the ground side of the same hole. The car's door leaves travel with the car, so with
 * the car parked at the landing the lobby doorway has a 15.96 m shaft behind it. Mirror of
 * `syncShaftGuard`, one floor down: solid to the ground lobby's ceiling unless the car is here.
 */
function syncGroundGuard(): void {
 const o = doorObstacles?.groundGuard;
 if (!o) return;
 const carAtGround = Math.abs(LIFT.y - L.ground) <= .30;
 o.bottom = L.ground;
 o.top = carAtGround ? L.ground : B4_OFFICE.groundGuard.top;
 syncMesh?.(o);
}

/** The hinge sits on the north jamb; stow the leaf inside the room. */
const DOOR_SWING = Math.PI/2;
function startDoorSwing(to: number): void {
 state.doorSwing = {from: state.doorAngle, to, at: nowSeconds()};
}

/**
 * Advance the swing from the wall clock (the same clock the lift rides on) and write the hinge.
 * While it runs, the doorway's collision is re-evaluated every tick, so the leaf is solid to
 * the player until it has cleared and then lets them through — no teleporting leaf.
 */
function syncDoorVisual(): void {
 const swing = state.doorSwing;
 if (swing) {
  const t = Math.min(1, (nowSeconds() - swing.at) / B4_OFFICE.doorSwingSeconds);
  const eased = t * t * (3 - 2 * t);
  state.doorAngle = swing.from + (swing.to - swing.from) * eased;
  if (t >= 1) {
   state.doorAngle = swing.to;
   state.doorSwing = null;
  }
  syncDoorObstacle();
 }
 if (visual.doorHinge && visual.doorHinge.rotation.y !== state.doorAngle) visual.doorHinge.rotation.y = state.doorAngle;
}

function syncCallLamps(): void {
 const ground = LIFT.call === 'ground' && Math.abs(LIFT.y - L.ground) > .30;
 const top = LIFT.call === 'top' && Math.abs(LIFT.y - floorTop) > .30;
 // The values are kept, not only written: `officeDebug().lamps` reports what the plates got.
 state.lamps = {ground: ground ? 1.4 : .25, top: top ? 1.4 : .25};
 if (visual.callGround?.material) visual.callGround.material.emissiveIntensity = state.lamps.ground;
 if (visual.call5f?.material) visual.call5f.material.emissiveIntensity = state.lamps.top;
 if (visual.carScreen?.material) visual.carScreen.material.emissiveIntensity = state.feedDead ? 1.6 : 0;
}

/** E.8's dying corridor panel: mostly lit, with an intermittent stutter. No light, no cost. */
function animateFlicker(): void {
 const m = visual.flicker?.material;
 if (!m) return;
 const t = nowSeconds() - state.startedAt;
 const stutter = Math.sin(t * 2.1) > .72 ? Math.sin(t * 41) * .5 + .5 : 1;
 const dip = .94 + Math.sin(t * 13.7) * .06;
 m.emissiveIntensity = +(1.05 * dip * stutter).toFixed(3);
}

/* ------------------------------------------------------------------ */
/* The feed (a procedural canvas texture, never a second render pass)  */
/* ------------------------------------------------------------------ */

const FEED_FPS = 8;
/** The canvas the feed is drawn into, shared with `b4Shell`. */
export const FEED_CANVAS = {width: 192, height: 112} as const;
/** Canvas pixels the convoy slides right per drawn frame. */
const FEED_DRIFT = 2.1;
/** Canvas pixels kept clear at each end, so the convoy is never cropped by the monitor edge. */
const FEED_MARGIN = 10;
/** Canvas pixels between two figures' drawn bounds. */
const FEED_GAP = 7;

/** One figure in the feed, in canvas-normalised coordinates (origin top-left). */
export interface FeedFigure {
 kind: 'student' | 'robot';
 /** Everything drawn for the figure, arms included. */
 rect: [number, number, number, number];
 /** Robots' red eye bar, on its own, so a gate can measure it at screen scale. */
 eye?: [number, number, number, number];
 /** The convoy only ever moves right; the field exists so a gate can assert it. */
 dir: 1;
}

/**
 * E.9/E.10: the convoy, front to back. A machine, four students, a machine — an escort, not a
 * queue: the brief says the robots are *leading people away*, and an escort may flank as
 * easily as lead, so the gate asserts a bounded group and a shared direction, not an edge.
 */
const FEED_ORDER: readonly ('student' | 'robot')[] = ['robot', 'student', 'student', 'robot', 'student', 'student'];
/** Drawn width of each kind, canvas px. The robot's includes its outstretched arm. */
const FEED_WIDTH = {student: 9, robot: 17.5} as const;
/** Drawn height above the row's baseline, canvas px. */
const FEED_HEIGHT = {student: 33.4, robot: 46} as const;

/**
 * The convoy's left edge and each figure's anchor, for a given drawn frame. The group slides
 * right until its leading edge reaches the margin, then the whole group re-enters from the
 * left — a cut, like a CCTV loop, never a cropped figure.
 */
function feedAnchor(frame: number): {xs: number[]; bases: number[]} {
 const xs: number[] = [], bases: number[] = [];
 let cursor = 0;
 for (const [i, kind] of FEED_ORDER.entries()) {
  xs.push(cursor);
  bases.push(i % 2 ? 4 : 0);
  cursor += FEED_WIDTH[kind] + FEED_GAP;
 }
 const groupWidth = cursor - FEED_GAP;
 const span = FEED_CANVAS.width - groupWidth - 2 * FEED_MARGIN;
 const slide = span > 0 ? (frame * FEED_DRIFT) % span : 0;
 const left = FEED_MARGIN + slide;
 return {xs: xs.map(x => left + x), bases};
}

/** The six figures' normalised rects, computed from the same numbers the canvas is drawn from. */
function feedLayout(frame: number): FeedFigure[] {
 const {xs, bases} = feedAnchor(frame);
 const W = FEED_CANVAS.width, H = FEED_CANVAS.height;
 return FEED_ORDER.map((kind, i) => {
  const x = xs[i]!, base = H * .60 + bases[i]!;
  const rect: [number, number, number, number] = [
   +(x / W).toFixed(6), +((base - FEED_HEIGHT[kind]) / H).toFixed(6),
   +((x + FEED_WIDTH[kind]) / W).toFixed(6), +(base / H).toFixed(6),
  ];
  if (kind === 'student') return {kind, rect, dir: 1 as const};
  const eye: [number, number, number, number] = [
   +((x + 5.5) / W).toFixed(6), +((base - 44) / H).toFixed(6),
   +((x + 13.5) / W).toFixed(6), +((base - 41) / H).toFixed(6),
  ];
  return {kind, rect, eye, dir: 1 as const};
 });
}
/** A student at `x` (left edge) and `base` (feet): head, narrowed neck, visible leg gap. */
function drawStudent(ctx: CanvasRenderingContext2D, x: number, base: number): void {
 ctx.fillStyle = '#b9c2c9';
 ctx.fillRect(x + .75, base - 23, 7.5, 11);                   // torso
 ctx.fillStyle = '#aab3ba';
 ctx.fillRect(x + 1, base - 12, 3, 12);                       // left leg
 ctx.fillRect(x + 5.8, base - 12, 3, 12);                     // right leg: 1.8 px gap at the base
 ctx.fillStyle = '#c8d0d6';
 ctx.fillRect(x + 1.75, base - 25, 5.5, 2.4);                 // shoulder line, narrower than the head
 ctx.fillStyle = '#d3dade';
 ctx.fillRect(x + 3.5, base - 27.5, 2, 2.5);                  // neck on a narrower stem
 ctx.beginPath(); ctx.arc(x + 4.5, base - 30.2, 3.2, 0, Math.PI * 2); ctx.fill();  // head
}

/** A robot at `x` (left edge) and `base` (feet): solid base, heavy shoulders, red eye bar. */
function drawRobot(ctx: CanvasRenderingContext2D, x: number, base: number): void {
 const steel = '#66727a', rim = '#b6c2ca';
 ctx.fillStyle = steel;
 ctx.fillRect(x + 3.5, base - 14, 12, 14);                    // solid base: no leg gap
 ctx.fillRect(x + 4.5, base - 36, 10, 22);                    // torso
 ctx.fillRect(x + 3, base - 38.5, 13, 4.5);                   // heavier shoulder plate
 ctx.fillRect(x + 7.5, base - 40.5, 3, 2);                    // neck
 ctx.fillRect(x + 5, base - 46, 9, 6);                        // head unit
 ctx.strokeStyle = rim; ctx.lineWidth = 1;
 ctx.strokeRect(x + 4.5, base - 39.5, 10, 21);
 ctx.strokeRect(x + 5.5, base - 45.5, 8, 5);
 ctx.fillStyle = '#ff3b30'; ctx.fillRect(x + 5.5, base - 44, 8, 3);  // eye bar
 ctx.strokeStyle = steel; ctx.lineWidth = 2;
 ctx.beginPath(); ctx.moveTo(x + 4, base - 31); ctx.lineTo(x + 1, base - 27); ctx.stroke();
}

/** Redraw the monitor's canvas: robots walking people out of frame, left to right. */
function drawFeed(force = false): void {
 const screen = visual.screen;
 const canvas = screen?.canvas;
 if (!canvas || !screen) return;
 const now = nowSeconds();
 if (!force && now - state.feedDrawnAt < 1 / FEED_FPS) return;
 state.feedDrawnAt = now;
 state.feedFrame += 1;
 state.feedDraws += 1;
 const ctx = canvas.getContext('2d');
 if (!ctx) return;
 const w = canvas.width, h = canvas.height, f = state.feedFrame;
 ctx.fillStyle = '#05080a';
 ctx.fillRect(0, 0, w, h);
 if (state.feedDead) {
  // Cut to static: the feed is gone, the screen is not.
  for (let i = 0; i < 260; i++) {
   const v = Math.random() * 70 + 8;
   ctx.fillStyle = `rgb(${v},${v + 6},${v + 8})`;
   ctx.fillRect(Math.random() * w, Math.random() * h, 3, 2);
  }
  screen.texture!.needsUpdate = true;
  return;
 }
 // Perspective floor and a back wall, so the frame reads as a corridor camera.
 ctx.fillStyle = '#0d1214';
 ctx.fillRect(0, 0, w, h * .62);
 ctx.fillStyle = '#1b2226';
 for (let i = 0; i < 6; i++) ctx.fillRect(0, h * .62 + i * (h * .38 / 6), w, 1);
 ctx.fillStyle = '#2a2118';
 ctx.fillRect(0, 0, w, h * .62);
 ctx.fillStyle = '#151b1e';
 ctx.fillRect(0, h * .25, w, h * .37);
 // The convoy, drawn from the same anchors `feedFigures` reports: one group, all moving
 // right, never touching an edge. Students first so a robot can never hide behind one.
 const {xs, bases} = feedAnchor(f);
 FEED_ORDER.forEach((kind, i) => {
  const base = h * .60 + bases[i]!;
  if (kind === 'student') drawStudent(ctx, xs[i]!, base);
 });
 FEED_ORDER.forEach((kind, i) => {
  const base = h * .60 + bases[i]!;
  if (kind === 'robot') drawRobot(ctx, xs[i]!, base);
 });
 // Scanlines and a timestamp, so it reads as CCTV rather than as a poster.
 ctx.fillStyle = 'rgba(0,0,0,.22)';
 for (let y = 0; y < h; y += 3) ctx.fillRect(0, y, w, 1);
 ctx.fillStyle = 'rgba(255,255,255,.55)';
 ctx.font = '7px monospace';
 ctx.fillText(`CAM 05  ${String(18 + Math.floor(f / 60)).padStart(2, '0')}:${String(f % 60).padStart(2, '0')}`, 4, h - 4);
 ctx.fillStyle = '#ff3b30';
 ctx.beginPath(); ctx.arc(w - 8, 6, 2.4, 0, Math.PI * 2); ctx.fill();
 screen.texture!.needsUpdate = true;
}

/** The feed keeps drawing only while the page is up: no renderer, no second pass. */
function animateFeed(): void {
 if (state.feedDead) return;
 drawFeed();
}
