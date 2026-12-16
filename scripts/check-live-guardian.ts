import assert from 'node:assert/strict';
import {createLiveDecoder,SIGNAL_WINDOW,FREEZE_RESERVE,CALIBRATION_LEAD,PERFECT_HALF_WIDTH} from '../src/campaign/liveGuardian';
import {BOSS,createCombat,CHARGE_WARNING,CHARGE_HALF_WIDTH,SAFE} from '../src/lionBoss/combat';

const storage=new Map<string,string>();
Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:(k:string)=>storage.get(k)??null,setItem:(k:string,v:string)=>storage.set(k,v)}});
const player={x:BOSS.x,z:BOSS.z+5};
const d=createLiveDecoder('device-a');
assert.equal(d.deploy(),false);
d.windowFor('chargeRecover');
assert.equal(d.calibrate(),false,'early input during the cue is ignored');
assert.equal(d.state.ready,true);assert.equal(d.state.at,0);
assert.equal(d.windowFor('pulseRecover'),false,'second signal cannot restart a live sweep');
assert.equal(d.state.progress,0);
d.tick(CALIBRATION_LEAD+.04);
assert.equal(d.state.ready,false);
assert.equal(d.calibrate(),false);
assert.match(d.state.verdict,/Too early/);
for(const [move,window] of Object.entries(SIGNAL_WINDOW) as [keyof typeof SIGNAL_WINDOW,typeof SIGNAL_WINDOW.swipeRecover][]){
 const test=createLiveDecoder('test-'+move),duration=window.duration;
 assert.ok(Math.abs((window.to-window.from)*duration-.72)<1e-8);
 assert.ok(CALIBRATION_LEAD+window.from*duration>=.899);
 const cue=createLiveDecoder('cue-'+move);
 cue.windowFor(move);
 const enters=CALIBRATION_LEAD+window.from*duration;
 assert.equal(cue.tick(enters-.01),undefined,'no tone during lead or pre-zone sweep');
 assert.equal(cue.state.inZone,false);
 assert.equal(cue.tick(.01),'hit-zone');
 assert.equal(cue.state.inZone,true,'tone matches first accepted input');
 assert.equal(cue.tick(.02),undefined,'never repeat during the same check');
 cue.interrupt('Stowed');
 assert.equal(cue.tick(.8),undefined,'no tone after interrupt');
 cue.windowFor(move);
 assert.equal(cue.tick(CALIBRATION_LEAD+(window.to+.01)*duration),undefined,'no late tone if the zone was skipped');
 assert.equal(cue.tick(duration),'missed');
 for(const boundary of [window.from,window.to]){
  assert.equal(test.windowFor(move),true);
  test.tick(CALIBRATION_LEAD+boundary*duration);
  assert.equal(test.state.inZone,true);
  assert.equal(test.state.perfect,false);
  assert.equal(test.calibrate(),true);
 }
 assert.equal(test.state.progress,40,'normal results award exactly 20');
 test.windowFor(move);test.tick(CALIBRATION_LEAD+(window.to+.01)*duration);
 assert.equal(test.calibrate(),false);
 assert.match(test.state.verdict,/Too late/);
 assert.equal(test.state.progress,40,'failure never removes earned progress');
 test.windowFor(move);test.tick(CALIBRATION_LEAD+((window.from+window.to)/2-PERFECT_HALF_WIDTH)*duration);
 assert.equal(test.calibrate(),true);
 assert.equal(test.state.progress,65);
 test.windowFor(move);test.interrupt('New attack · progress kept');test.tick(3);
 assert.equal(test.calibrate(),false);
 assert.equal(test.state.progress,65);
}
const w=SIGNAL_WINDOW.swipeRecover;
for(let i=0;i<4;i++){
 d.windowFor('swipeRecover');
 d.tick(CALIBRATION_LEAD+w.duration*(w.from+w.to)/2);
 assert.equal(d.calibrate(),true);
 assert.equal(d.calibrate(),false,'one attempt per recovery');
}
assert.equal(d.state.progress,100);
assert.equal(createLiveDecoder('device-a').state.progress,100);
assert.equal(createLiveDecoder('device-b').state.progress,0);
assert.equal(d.deploy(),true);
assert.equal(d.state.progress,FREEZE_RESERVE);
assert.equal(d.deploy(),false);
d.windowFor('pulseRecover');d.tick(4);assert.equal(d.state.move,null);assert.equal(d.state.progress,FREEZE_RESERVE);

function setCharge(c:ReturnType<typeof createCombat>){
 c.start();
 c.state.phase='chargeWarn';c.state.target='player';c.state.remaining=CHARGE_WARNING;
 c.state.yaw=0;c.state.origin={...BOSS};
}
const tracked=createCombat(0,true,true),classic=createCombat(0,true);
setCharge(tracked);setCharge(classic);
for(let i=1;i<=18;i++){
 const moving={x:BOSS.x+i*.10,z:player.z};
 tracked.step(.05,moving,false);classic.step(.05,moving,false);
}
assert.ok(tracked.state.yaw>.20,'telegraph follows early lateral motion');
assert.equal(classic.state.yaw,0,'legacy route is unchanged');
while(tracked.state.remaining>.94)tracked.step(.01,player,false);
const yaw=tracked.state.yaw, side=CHARGE_HALF_WIDTH+1;
const dodge={x:BOSS.x+Math.sin(yaw)*5+Math.cos(yaw)*side,z:BOSS.z+Math.cos(yaw)*5-Math.sin(yaw)*side};
let hit=false;
for(let i=0;i<80;i++){hit ||= tracked.step(.03,dodge,false)==='hit';if(tracked.state.phase==='chargeRecover')break;}
assert.equal(tracked.state.yaw,yaw,'final warning never chases a late dodge');
assert.equal(hit,false,'real geometry misses a player who steps out of the fixed lane');
assert.equal(tracked.freezeFromAgent(SAFE),false);
assert.equal(tracked.freezeFromAgent(player),true);
assert.equal(tracked.state.phase,'stunned');
assert.equal(tracked.state.remaining,6);
assert.equal(tracked.freezeFromAgent(player),false);
const standing=createCombat(0,true,true);setCharge(standing);let strike=0;
for(let i=0;i<120;i++)if(standing.step(.03,player,false)==='hit')strike++;
assert.equal(strike,1,'a committed charge hits the standing player once');
console.log('PASS: fair aim-lock and collision, three recovery windows, one attempt, saved progress, earned agent freeze');
