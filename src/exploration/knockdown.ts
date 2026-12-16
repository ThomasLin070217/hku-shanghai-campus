export const KNOCKDOWN_SECONDS=1.56;
export const TERMINAL_FALL_SECONDS=.54;
const ease=(a:number,b:number,t:number)=>{const v=Math.max(0,Math.min(1,(t-a)/(b-a)));return v*v*(3-2*v);};
// A reflexive brace, hip collapse, floor contact, then a planted-arm rise.
export function knockdownPose(t:number,terminal=false){
 const rise=terminal?0:ease(.72,1.40,t),drop=ease(.06,.51,t)*(1-rise);
 const brace=ease(0,.13,t)*(1-ease(.32,.58,t));
 const plant=terminal?0:ease(.68,.92,t)*(1-ease(1.13,1.51,t));
 return {drop,brace,plant,slide:ease(0,.10,t)*(1-ease(.15,.50,t))};
}
