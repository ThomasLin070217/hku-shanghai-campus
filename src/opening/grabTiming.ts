// The free-running sweep pressures the player even before they press. A fresh
// down/up pair owns one attempt; a tap cannot bypass the minimum hold.
export const GRAB_ATTEMPT_SECONDS=2.25;
export const GRAB_WINDOW_WIDTH=.16;
export const GRAB_MIN_HOLD=.20;
export type GrabInput='key'|'pointer'|'button-key';
export function grabWindow(attempt:number){
 const start=[.54,.62,.50,.58][attempt%4];
 return {start,end:start+GRAB_WINDOW_WIDTH};
}
export function gradeGrabRelease(elapsed:number,pressedAt:number,start:number,end:number){
 const progress=elapsed/GRAB_ATTEMPT_SECONDS;
 return progress>end?'late':elapsed-pressedAt<GRAB_MIN_HOLD||progress<start?'early':'success';
}
