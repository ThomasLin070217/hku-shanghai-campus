import assert from 'node:assert/strict';
import {GRAB_ATTEMPT_SECONDS as duration,gradeGrabRelease,grabWindow} from '../src/opening/grabTiming';
import {KNOCKDOWN_SECONDS,TERMINAL_FALL_SECONDS,knockdownPose} from '../src/exploration/knockdown';

const distinct=new Set<number>();
for(let i=0;i<12;i++){
 const {start,end}=grabWindow(i),middle=(start+end)/2*duration;
 distinct.add(start);
 assert.equal(gradeGrabRelease(middle,.1,start,end),'success');
 assert.equal(gradeGrabRelease(middle,middle-.01,start,end),'early','A tap inside the zone is not enough');
 assert.equal(gradeGrabRelease((start-.01)*duration,0,start,end),'early');
 assert.equal(gradeGrabRelease((end+.01)*duration,0,start,end),'late');
 assert.ok((end-start)*duration>=.30&&(end-start)*duration<.45);
}
assert.equal(distinct.size,4,'Window placement varies between holds');
assert.equal(knockdownPose(0).drop,0);
assert.ok(knockdownPose(.13).brace>.98);
assert.equal(knockdownPose(TERMINAL_FALL_SECONDS,true).drop,1);
assert.equal(knockdownPose(2,true).drop,1);
assert.ok(knockdownPose(.95).plant>.96);
assert.equal(knockdownPose(KNOCKDOWN_SECONDS).drop,0);
assert.equal(knockdownPose(KNOCKDOWN_SECONDS).plant,0);
console.log('Grab timing, minimum hold, variable window, brace/collapse/stand, terminal fall: pass');
