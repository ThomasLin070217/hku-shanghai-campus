import {lawnWordmark as sign} from './lawnDatum';
import {randomSource} from './garden';
import {LION} from './lionParameters';

/** C02 and the HKU Horizons wide view, checked against IMG_4339, 4342 and 4462.
 * Planting envelopes are visual estimates in metres. Preserve a clear central view.
 * x, z, crown radii (east, south), height above the soil and foliage palette. */
export type Clump=[number,number,number,number,number,number];
export const beds:Clump[]=[
 // West of the lion – low front, taller second layer and staggered ends.
 [-3.6,52.8,.88,.85,.76,3],[-4.8,52.5,1.04,.95,1.24,1],[-5.9,53.27,.91,.8,.9,0],
 [-6.5,51.94,1.18,1.07,1.58,0],[-7.8,52.87,1.23,1.07,1.22,4],[-9.1,52.47,.84,.81,.92,1],
 [-10.41,52.04,1.08,1.09,1.35,0],[-11.35,52.9,.81,.69,.8,3],[-12.67,52.51,1.03,.93,1.28,1],
 [-4.17,51.45,.79,.69,.92,2],[-8.45,51.52,1.02,.9,1.54,1],[-12.3,51.25,1.3,.87,.74,4],
 // East – different rhythm, a lighter group at the turn of the walk.
 [3.36,52.6,.76,.81,.75,0],[4.61,52.1,.96,1.02,1.41,1],[4.53,53.45,.91,.85,.87,3],
 [5.96,53.31,.94,.84,1.12,0],[6.22,52.05,1.19,.92,1.55,4],[7.48,52.72,.9,.71,.91,2],
 [8.89,52.18,1.14,1.09,1.27,0],[9.58,53.25,.86,.93,.86,1],[10.38,52.4,.97,.87,.99,4],
 [11.67,52.7,1.18,.97,1.34,2],[12.86,52.4,.81,.88,.83,0],[7.86,51.65,.82,.93,1.08,1],
 // A small flowering bed on the west side in the low, wide-angle photograph.
 [-7.76,87.56,1.05,.87,.81,0],[-6.68,88.06,.82,.95,1.03,1],[-5.41,88.15,.72,.76,.86,2],
 [-4.76,88.86,.57,.71,.75,2],[-6.08,89.07,.72,.63,.58,3],[-7.31,89.08,.76,.71,.53,4],
 [-8.19,88.64,.64,.7,.7,1],
];
// Front and rear ground cover follow the planted contours, not the kerb.
const r=randomSource(7312);
for(const side of [-1,1])for(const back of [false,true]){
 for(let i=0;i<18;i++){
  const x=3+i*.59+.17*r();
  beds.push([side*x,(back?50.89:53.88)+Math.sin(x*1.41+side)*.29+.25*r(),
    .41+.21*r(),.42+.29*r(),.22+.26*r(),r()<.56?4:r()<.66?1:3]);
 }
}
for(let i=0;i<12;i++){
 const a=i*.27;
 beds.push([-6.5+2.22*Math.cos(a),88.37+1.46*Math.sin(a),.55,.44,.25+r()*.23,i%3?3:4]);
}
// Four existing trees retain the original trunks and author keys. Fill intervening gaps with young trees.
export const trees=[-1,1].flatMap(s=>[
 [s*12.7,85,5,1],[s*12.7,60,5.7,1],[s*12.55,74+s*.54,5.42,0],
 [s*12.18,42+s*.43,5.8,0],[s*12.48,29-s*.5,5.18,0],[s*12.06,18.7,5.63,0],
]);

// Continuous seeded field shared by the exported mesh and the much smaller clumps in the close shot.
const ease=(x:number)=>x*x*(3-2*x);
function hash(x:number,z:number){
 let n=Math.imul(x,374761393)+Math.imul(z,668265263);
 n=Math.imul(n^(n>>>13),1274126177);
 return ((n^(n>>>16))>>>0)/4294967296;
}
export function field(x:number,z:number){
 const i=Math.floor(x),j=Math.floor(z),a=ease(x-i),b=ease(z-j);
 return (hash(i,j)*(1-a)+hash(i+1,j)*a)*(1-b)+(hash(i,j+1)*(1-a)+hash(i+1,j+1)*a)*b;
}
const falloff=(v:number)=>Math.max(0,1-v*v);
const centre=LION.z;
export function lawnLight(x:number,z:number){
 const broad=field(9.5+x*.26,z*.24),patch=field(x*1.45,z*1.53),grain=field(x*6.1,z*6.1);
 const vigour=broad*.54+patch*.28+grain*.18;
 const cut=.038*Math.sin(2.12*z+x*.28+.6*broad);
 const thin=Math.min(1,Math.max(0,(.48-vigour)*1.69+.084*grain));
 let ao=1,wear=0;
 if(Math.abs(z-sign.contactZ)<1&&Math.abs(x-sign.x)<sign.contactHalf+.5){
  const d=Math.hypot(Math.max(0,Math.abs(x-sign.x)-sign.contactHalf),1.4*(z-sign.contactZ));
  wear=Math.min(1,falloff((d+.09*grain)/.42)*(.55+.33*patch));
  ao=1-.36*falloff(d/.139);
 }
 if(Math.abs(z-centre)<3)ao*=1-.82*falloff(x/2.52)*falloff((z-centre-.36)/2.38);
 if(Math.abs(x)>10)for(const [tx,tz] of trees){
  if(Math.abs(z-tz)>1.6)continue;
  const d=Math.hypot(tx-x,tz-z);
  ao=Math.min(ao,1-.7*falloff(d/1.39));
  wear=Math.max(wear,falloff(d/.98));
 }
 if((z>48&&z<56)||(x< -3&&z>85&&z<92)){
  for(const [px,pz,rx,rz] of beds){
   if(Math.abs(x-px)>2||Math.abs(z-pz)>2)continue;
   const d=((px-x)/(rx+.51))**2+((pz-z)/(rz+.51))**2;
   ao=Math.min(ao,.223+.777*Math.min(1,d));
  }
 }
 const intensity=(.52+.76*vigour+cut)*ao;
 return {r:intensity*(.76+.43*thin+1.23*wear),g:intensity*(1.025-.063*thin+.498*wear),
  b:intensity*(.413+.32*thin+1.35*wear),wear,patch,vigour};
}
