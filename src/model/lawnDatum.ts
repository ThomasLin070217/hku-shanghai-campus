// U04, IMG_4462 and the marked south-east return. Top of the road stone is
// 0.0505 m. Difference to the turf is estimated at 24 cm, not surveyed.
export const lawnDatum={top:.29,kerbTop:.305,kerb:.285,stepTop:.171,stepWidth:.38,stepHalf:10.48,sideWidth:.48,sideTop:.126};

// U08 is an estimate. The in-game wordmark is deliberately 1.5 times
// that model, about its old footprint centre and resting on the same turf.
const scale=1.5,depth=.08*scale;
export const lawnWordmark={
 scale,hWidth:.4*scale,depth,x:0,z:91.04-depth/2,bottom:lawnDatum.top,
 lamps:[-.58,.086,.584].map(x=>x*scale),
 contactHalf:.58*scale,contactZ:91.04+.02*scale,
};
