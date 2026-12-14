/** P01-keyboard-lounge-wide (16 Nov) and P05-cds-lobby-gates. The photographed
 * furniture is recomposed around the playable doorway, not survey dimensions.
 * Builder-local metres; +Z toward the entrance, +X toward the glazing. */
export const LOUNGE_PLAN={
 chairs:[[-2.93,1.29,.85],[-1.31,1.25,-.81],[-2.14,2.76,Math.PI]],
 tables:[[-2.13,1.91,.32],[2.59,1.61,.43]],
 planters:[[-4.97,1.29,1.03],[-4.96,1.94,.67],[4.87,1.12,1.02],[4.87,3.22,.81]],
 gates:[-1.79,-.72,.72,1.79],
 sofa:Array.from({length:7},(_,i)=>{
  const yaw=(i-3)*.425,s=Math.sin(yaw),c=Math.cos(yaw);
  return{x:2.64+1.26*s,z:1.44+1.26*c,yaw,bx:2.64+1.57*s,bz:1.44+1.57*c};
 }),
} as const;
