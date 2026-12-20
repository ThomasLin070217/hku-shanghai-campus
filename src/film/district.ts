import * as T from 'three';
import {crown,leaves,randomSource} from '../model/garden';
import {BUILDINGS} from '../model/campusParameters';
import {nearBlocks,streets,bends,creek,heightOf,pitch,type Mass} from './blocks';
import {districtMaterials} from './districtMaterials';
import {traffic} from './traffic';

type XY=[number,number];
const tau=2*Math.PI;
/** Units in metres. Neighbouring sites are scenery, independent of the seven-site registry. */
export function district(scene:T.Object3D,dusk:T.Uniform<number>,low=false){
 const root=new T.Group();root.name='Zhangjiang · surrounding streets';scene.add(root);
 const rand=randomSource(200313),range=(a:number,b:number)=>a+(b-a)*rand();
 const batches=new Map<T.Material,T.Matrix4[]>();
 const matte=(color:number)=>new T.MeshStandardMaterial({color,roughness:.83});
 const {ground,asphalt,river,walls}=districtMaterials(dusk);
 const silver=matte(0xb6bbc1),white=matte(0xdadbd6),slat=matte(0x4c5c67),roof=matte(0x83878b);
 const path=matte(0xa09788),tan=matte(0xd2b590),patio=matte(0x818379),kerb=matte(0xbebbb0);
 const hedge=matte(0x435932),hedgeLight=matte(0x718044),soil=matte(0x605944);
 const line=matte(0xdfdecf),yellow=matte(0xdba84f),warm=new T.MeshBasicMaterial({color:0xffdbac});
 const glass=new T.MeshStandardMaterial({color:0x334d5c,metalness:.5,roughness:.17});
 const pv=matte(0x384653),bark=matte(0x493829);
 const treeSites:number[][]=[];
 const plant=(x:number,z:number,h=range(6,11))=>treeSites.push([x,z,h]);
 function block(m:T.Material,x:number,y:number,z:number,w:number,h:number,d:number,angle=0){
  if(!batches.has(m))batches.set(m,[]);
  batches.get(m)!.push(new T.Matrix4().makeRotationY(angle).scale(new T.Vector3(w,h,d)).setPosition(x,y,z));
 }
 function strip(m:T.Material,x:number,z:number,X:number,Z:number,width:number,y:number,h:number,extra=0){
  block(m,(x+X)/2,y,(z+Z)/2,width,h,Math.hypot(x-X,z-Z)+extra,Math.atan2(X-x,Z-z));
 }
 function mesh(g:T.BufferGeometry,m:T.Material){
  const o=new T.Mesh(g,m);o.castShadow=o.receiveShadow=true;root.add(o);return o;
 }
 function rounded(m:T.Material,x:number,y:number,z:number,w:number,h:number,d:number,r:number){
  const s=new T.Shape(),u=w/2,v=d/2;
  s.moveTo(-u+r,-v);s.lineTo(u-r,-v);s.quadraticCurveTo(u,-v,u,-v+r);
  s.lineTo(u,v-r);s.quadraticCurveTo(u,v,u-r,v);s.lineTo(-u+r,v);
  s.quadraticCurveTo(-u,v,-u,v-r);s.lineTo(-u,-v+r);s.quadraticCurveTo(-u,-v,-u+r,-v);
  mesh(new T.ExtrudeGeometry(s,{depth:h,curveSegments:5,bevelEnabled:false})
   .rotateX(-Math.PI/2).translate(x,y-h/2,z),m);
 }
 // The ground is split around the interior to keep the sunken courtyard open.
 for(const s of [-1,1]){
  block(ground,s*862,-.91,-14,1516,.96,3200);
  block(ground,0,-.91,-14+s*864,208,.96,1472);
 }
 block(patio,-248,-.31,-10,242,.19,260);
 block(patio,0,-.31,259,216,.19,239);
 block(ground,-246,-.34,255,241,.17,231);
 block(patio,-130,-.34,-315,468,.17,263);
 for(let j=-333;j<100;j+=39){
  block(ground,j,-.22,-179,37,.1,8);
  for(let k=-14;k<=14;k+=7)plant(j+k,-179,range(5,9));
 }
 // Actual mechanical roof shapes vary. This adds set-back screens, seams, fans and walkways.
 function parapet(x:number,z:number,w:number,d:number,h:number,solar=false){
  block(roof,x,h+.06,z,w-.55,.2,d-.55);
  for(const s of [-1,1]){
   block(silver,x+s*(w/2-.52),h+.56,z,.39,1,d-.74);
   block(silver,x,h+.55,z+s*(d/2-.5),w-.66,1,.38);
  }
  for(let j=-2;j<=2;j++)block(slat,x+j*w*.15,h+.168,z,.094,.02,d-.98);
  const a=x-w*.1;
  block(silver,a,h+1.94,z+.06*d,w*.35,3.6,d*.39);
  block(white,a,h+3.8,z+.06*d,w*.365,.28,d*.4);
  for(let j=0;j<5;j++)block(slat,a,h+.62+j*.55,z+.26*d,w*.28,.24,.26);
  for(let j=0;j<4;j++){
   const u=x+w*.282,v=z+(j-1.5)*d*.142;
   block(silver,u,h+.91,v,3.9,1.5,3.5);
   block(slat,u,h+1.71,v,2.3,.16,2.35);
  }
  block(slat,x-w*.21,h+.42,z-d*.26,w*.41,.53,d*.16);
  if(solar){
   for(let i=-3;i<=3;i++)for(let j=-2;j<=2;j++)
    block(pv,x+i*w*.105,h+4.16,z+j*d*.126,w*.099,.17,d*.115);
  }
 }
 function building(b:Mass){
  const {key,x,z,w,d,style,floors}=b,H=heightOf(b),p=pitch[style];
  block(path,x,-.17,z,w+6,.18,d+6);
  if(style==='chip'){
   // Recessed transfer floors between the prismatic volumes; setbacks vary by address.
   const split=b.step||floors;
   for(const [start,end] of [[0,split],[split,floors]]){
    if(start===end)continue;
    const top=start>0,dx=top?(key.endsWith('3')?3:-2):0;
    const width=w-(top?5.8:0),depth=d-(top?3.4:0);
    block(walls.chip,x+dx,p*(start+end+1)*.5,z,width,p*(end-start-1),depth);
    block(glass,x,p*(start+.5),z,width-5,p,depth-5);
    for(let i=start+1;i<=end;i++){
     const y=i*p;
     block(silver,x+dx,y-.13,z,width+.92,.34,depth+.92);
     block(white,x+dx,y+.19,z,width+.82,.24,depth+.82);
     block(slat,x+dx,y-.41,z,width+.5,.19,depth+.51);
     if(i===end)continue;
     for(const s of [-1,1]){
      for(let a=-width/2+1;a<width/2;a+=2.35)
       block(silver,x+dx+a,y+p/2,z+s*(depth/2+.075),.16,p-.61,.38,s*.43);
      for(let a=-depth/2+1;a<depth/2;a+=2.35)
       block(silver,x+dx+s*(width/2+.08),y+p/2,z+a,.38,p-.61,.16,-s*.43);
     }
    }
    for(let i=-2;i<=2;i++)for(const s of [-1,1])
     block(white,x+dx+i*width*.226,p*(start+.5),z+s*(depth/2-1.26),.62,p,.64);
    if(end===floors)parapet(x+dx,z,width,depth,H);
   }
  }else if(style==='bay'){
   // Rounded north corners and dark, striped plinths in the view from the auditorium.
   const tower=floors>8;
   const offset=key.endsWith('东')?-5:0;
   const W=w+(tower?2.3:0);
   rounded(walls.bay,x,H/2,z,w,H,d,3.5);
   rounded(glass,x+offset*.35,tower?10.17:1.98,z,W+1.5,tower?20.3:3.9,d+3,3.8);
   for(let i=1;i<=(tower?5:4);i++)
    rounded(silver,x+offset*.35,tower?i*4.07:i*p-.14,z,W+2.4,.59,d+3.7,3.94);
   if(tower){
    for(const s of [-1,1]){
     for(let j=-w*.425;j<w*.433;j+=1.61){
      block(silver,x+j,(H+20.3)/2,z+s*(d/2+.07),.099,H-20.3,.26);
     }
     for(let j=-d*.414;j<d*.43;j+=1.64)block(silver,x+s*(w/2+.08),(H+20.3)/2,z+j,.25,H-20.3,.084);
     for(let j=-w*.395;j<w*.416;j+=3.21)block(slat,x+j,10.34,z+s*(d/2+1.53),.32,20.24,.28);
    }
    rounded(slat,x,H-.36,z,w+.06,.7,d+.08,3.5);
    parapet(x,z,w-2.4,d-2.4,H,true);
   }else parapet(x,z,w-2.1,d-2.1,H);
  }else{
   block(walls[style],x,H/2,z,w,H,d);
   if(style==='sand'){
    for(const s of [-1,1]){
     for(let a=-w/2+1;a<=w/2;a+=5.3)block(tan,x+a,H/2,z+s*d/2,.56,H,.52);
     for(let a=-d/2+1;a<=d/2;a+=5.3)block(tan,x+s*w/2,H/2,z+a,.52,H,.54);
     block(glass,x,p*3.45,z+s*d/2,w-.96,p*.93,.62);
    }
    block(tan,x,H-.42,z,w+.58,1.5,d+.58);
   }
   if(style==='ribbon'||style==='steel'){
    for(let a=1;a<=floors;a++)block(silver,x,p*a-.16,z,w+.68,.53,d+.66);
   }
   parapet(x,z,w,d,H,key.includes('威盛')||key.includes('海洋'));
  }
 }
 nearBlocks.forEach(building);
 // The blue glazed sphere is visible over the northwest corner in the architect's aerial.
 const orb=mesh(new T.SphereGeometry(11,28,18),new T.MeshStandardMaterial({color:0x306288,metalness:.59,roughness:.22}));
 orb.position.set(-286,43,-190);
 for(let i=0;i<9;i++){
  const arc=mesh(new T.TorusGeometry(11.04,.068,5,48),silver);
  arc.position.copy(orb.position);arc.rotation.y=i*Math.PI/9;
 }
 block(white,-285,27,-188,26,7,4);
 block(walls.steel,-287,11,-195,23,22,18);
 // Render the north access garden and the transverse paths together with the A1–A5 site.
 for(const [x,z,w,d] of [[-297,-110,132,33],[-169,-110,74,30],[-319,-42,52,55],[-226,-19,29,43],[-287,59,14,36],[-195,84,14,34]]){
  block(ground,x,-.074,z,w,.054,d);
  for(let j=0;j<15;j++)plant(x+range(-.43,.43)*w,z+range(-.39,.39)*d,range(3.8,8.6));
 }
 for(const x of [-296,-202,-136])block(kerb,x,-.033,-31,3.8,.036,185);
 block(kerb,-252,-.022,-54,222,.034,4.3);
 block(kerb,-245,-.024,38,199,.028,4.7);
 // Shared canopy and landscaped central court. Keep the public strip open to the north.
 for(const [x,z,w,d] of [[-264,32,130,7],[-205,19,6,117],[-250,90,123,7],[-233,-15,9,46],[-232,-72,11,70]]){
  block(silver,x,6.28,z,w,.52,d);
  const n=Math.ceil(Math.max(w,d)/11);
  for(let i=0;i<n;i++)block(white,x+(w>d?w*((i+.5)/n-.5):0),3.1,z+(d>w?d*((i+.5)/n-.5):0),.38,6.22,.4);
 }
 for(const [x,z,w,d] of [[-234,11,39,27],[-276,-83,96,49],[-159,-81,52,52],[-334,-32,43,110],[-273,76,15,40],[-233,220,67,53]]){
  block(ground,x,-.138,z,w,.16,d);
  for(let i=0;i<14;i++)plant(x+range(-.46,.46)*w,z+range(-.46,.46)*d,range(4,9));
 }
 for(const x of [-339,-302]){
  block(white,x,5.4,8,26,10.9,13);block(roof,x,11,8,25,.45,12);
 }
 // Campus rooftop louvres stay separate from all inherited building parts.
 for(const b of BUILDINGS){
  if(b.kind==='auditorium')continue;
  const {x,z,width:w,height:h,depth:d}=b;
  if(b.kind==='frameTower')for(let i=0;i<4;i++)for(let j=-1;j<=1;j++)
   block(slat,x+w*(i*.2-.3)+j*w*.034,h+1.53,z+(i%2-.5)*d*.25,w*.027,.09,d*.16);
  for(let i=0;i<8;i++)block(slat,x-w*.45+i*w*.084,h+.06,z+d*.42,.14,.13,d*.06);
 }
 // The southwest court is a loop, with two pedestrian axes.
 for(let i=0;i<40;i++){
  const a=i*tau/40,b=(i+1)*tau/40;
  strip(path,-247+33*Math.cos(a),235+35*Math.sin(a),-247+33*Math.cos(b),235+35*Math.sin(b),3.5,-.05,.1,.36);
 }
 for(const x of [-270,-204])block(path,x,-.11,231,3.3,.18,187);
 for(const z of [189,280])block(path,-244,-.1,z,217,.18,3.2);
 // Perimeter planting and screens at the service floors. Keep the centreline and drive lanes clear.
 for(const sign of [-1,1]){
  block(ground,sign*100.8,.037,2,5.55,.095,188);
  block(ground,sign*62,.038,107,81,.094,10);
  for(let j=0;j<20;j++){
   const x=sign*(24+j*4);
   if(j%3===1)plant(x,108,range(3.6,5.8));
   block(hedge,x,.31,103.3,3.95,range(.4,.74),1.32);
  }
  for(let j=0;j<32;j++){
   const z=-84+j*5.58;
   if(Math.abs(z-13)<10)continue;
   if(j%2===1)plant(sign*101.5,z,range(3.8,6.8));
   block(hedge,sign*98.98,.31,z,1.11,range(.41,.78),5.54);
  }
 }
 for(const b of BUILDINGS){
  if(b.kind!=='bandTower')continue;
  const {x,z,width:w,height:h,depth:d}=b;
  const deck=h-2.86;
  for(const s of [-1,1]){
   block(silver,x,deck+1.94,z+s*(d/2-1.08),w-.55,3.67,.29);
   block(silver,x+s*(w/2-1.15),deck+1.94,z,.28,3.67,d-1.2);
   block(white,x,h+.97,z+s*(d/2-1),w-.52,.33,.58);
   for(let i=0;i<42;i++){
    block(white,x+i*1.36-27.9,deck+2,z+s*(d/2-1.32),.15,3.5,.19);
   }
   const xx=x+s*9.72;
   block(roof,xx,h+.34,z,11.5,2.1,7.32);
   block(silver,xx,h+1.44,z,11.67,.26,7.47);
   for(let k=-3;k<=3;k++)block(slat,xx+k*1.37,h+1.61,z,.79,.14,5.4);
  }
 }
 // Low planting along the two sides of the lawn, outside the paths and the lion sightline.
 for(const s of [-1,1])for(let j=0;j<7;j++){
  const x=s*20.68,z=24+j*10.3;
  if(j!==0||s===-1){
   block(ground,x,.04,z,3.52,.094,7.2);
   block(hedge,x,.119,z,2.81,.128,6.7);
   plant(x,z,range(3.55,5.94));
  }
 }
 for(const b of nearBlocks){
  if(b.style!=='bay')continue;
  for(const j of [-1,1]){
   const z=b.z+j*(b.d*.5+6.4);
   block(ground,b.x,-.1,z,b.w,.12,7);
   for(let k=0;k<b.w-2;k+=6)plant(b.x-b.w*.5+k,z,range(5.1,9));
  }
 }
 for(const j of [-1,1])for(let i=0;i<15;i++){
  plant(j*101,150+8*i,range(5,10));
  block(hedge,j*103,.28,150+8*i,1.3,.7,7.8);
 }
 // Local roads: curb to curb, two lanes each way, a short stop line and a zebra at every arm.
 const {jichuang,fangchun,jidian,zuchongzhi,zhangdong}=streets;
 const ns=[zhangdong,jichuang,fangchun],ew=[zuchongzhi,jidian];
 function avenue(horizontal:boolean,axis:number,start:number,end:number,half:number,cross:number[]){
  const stamp=(m:T.Material,t:number,lateral:number,y:number,len:number,w:number,h:number)=>{
   if(horizontal)block(m,t,y,axis+lateral,len,h,w);
   else block(m,axis+lateral,y,t,w,h,len);
  };
  const mid=(start+end)/2;
  // Do not sandwich a full-width light stone slab below the asphalt.
  // Split sidewalks, stopping them at each cross street to clear the intersections.
  const gaps=[...cross].sort((a,b)=>a-b);
  let cursor=start;
  for(const cut of [...gaps,end+13]){
   const finish=Math.min(end,cut-13);
   if(finish>cursor)for(const sign of [-1,1])
    stamp(path,(cursor+finish)/2,sign*(half+1.85),-.213,finish-cursor,3.7,.16);
   cursor=Math.max(cursor,cut+13);
  }
  stamp(asphalt,mid,0,horizontal?-.181:-.197,end-start,half*2,.101);
  const clear=(n:number,d:number)=>cross.every(c=>Math.abs(n-c)>d);
  for(const s of [-1,1]){
   for(let t=start+1;t<end;t+=2.65){
    if(!clear(t,12.5))continue;
    stamp(kerb,t,s*(half+.45),-.1,2.64,.62,.203);
    stamp(yellow,t,s*.19,-.088,2.649,.115,.022);
    stamp(line,t,s*(half-1.75),-.09,2.649,.135,.021);
   }
   for(let t=start+2;t<end;t+=7.2){
    if(!clear(t,20))continue;
    stamp(line,t,s*(half*.47),-.092,3.24,.135,.022);
    const side=axis+s*(half+2.1);
    if(Math.abs(t)<595&&!(Math.abs(t)<13&&axis===jidian)){
     plant(horizontal?t:side,horizontal?side:t,range(5.6,9.3));
     if(rand()>.39)stamp(hedge,t,s*(half+1.92),.21,6.3,1.17,.65);
    }
   }
   for(let t=start+15;t<end;t+=27){
    if(!clear(t,12.5))continue;
    stamp(slat,t,s*(half+.92),4.34,.19,.21,8.87);
    stamp(slat,t,s*(half-.25),8.67,.18,2.58,.16);
    stamp(warm,t,s*(half-1.42),8.55,.55,1.36,.17);
   }
  }
  for(const c of cross)for(const s of [-1,1]){
   for(let j=-half+1;j<=half-1;j+=1.12)
    stamp(line,c+s*14.47,j,-.055,3.33,.53,.024);
   stamp(line,c+s*17.41,(horizontal?-s:s)*half*.49,-.049,.38,half*.88,.02);
   // Straight-through lane arrow on the approach.
   const side=(horizontal?-s:s)*2.55;
   stamp(line,c+s*27,side,-.053,4.65,.21,.027);
   for(let k=0;k<6;k++)stamp(line,c+s*(23.46+.24*k),side,-.051,.25,.13+.21*k,.024);
   stamp(slat,c+s*12.9,s*(half+1),3.77,.19,.19,7.6);
   stamp(slat,c+s*12.9,s*(half*.52),7.52,.22,half+1.4,.18);
   stamp(slat,c+s*12.9,s*4.1,7.15,.5,1.72,.77);
  }
 }
 avenue(true,zuchongzhi,-1260,1310,11.6,ns);
 avenue(true,jidian,-1050,fangchun+10,8.03,ns);
 avenue(false,fangchun,-770,506,8.75,ew);
 avenue(false,jichuang,-167,499,7.76,ew);
 avenue(false,zhangdong,-1120,803,12.5,ew);
 // The displayed campus uses an orthogonal approximation at the junctions.
 // Main pavement pieces between the right of way and the campus wall.
 for(const s of [-1,1])block(path,s*106,-.132,-14,4.05,.17,256);
 block(path,0,-.13,116,208,.17,4);
 block(path,0,-.13,-144.6,208,.17,5.2);
 // Eastern bank, village, plots and the playing fields across the water.
 function waterway(nodes:XY[],width:number){
  for(let i=1;i<nodes.length;i++){
   const [x,z]=nodes[i-1],[X,Z]=nodes[i];
   strip(hedge,x,z,X,Z,width+8,-.36,.18,3);
   strip(soil,x,z,X,Z,width+2,-.26,.18,4);
   strip(river,x,z,X,Z,width,-.184+i*.001,.137,5);
   const len=Math.hypot(X-x,Z-z);
   for(let j=4;j<len;j+=5.6)for(const side of [-1,1]){
    const px=x+(X-x)*j/len+(Z-z)*(width/2+range(2,6))*side/len;
    const pz=z+(Z-z)*j/len-(X-x)*(width/2+range(2,6))*side/len;
    if(Math.abs(pz-zuchongzhi)>17&&px>137&&rand()>.19)plant(px,pz,range(3.7,10.2));
   }
  }
 }
 waterway(creek,18);waterway(bends,13);waterway([[303,130],[335,211],[363,329],[471,480]],12);
 block(asphalt,328,-.03,zuchongzhi,92,.2,23.2);
 for(const side of [-1,1])block(white,327,.53,zuchongzhi+side*11.9,90,1.17,.4);
 const fields=[0x546b38,0x707948,0x858351,0x64783d,0x605d3e,0x455f31].map(matte);
 for(let j=0;j<12;j++){
  const z=-129+j*23;
  const span=z<-35?98: z<38?71:111;
  for(let k=0;k<4;k++){
   const x=133+span*(k+.5)/4,a=range(.4,.86);
   block(fields[Math.floor(rand()*fields.length)],x,-.375,z,span*.247,.076,21.5);
   if(rand()<.74)for(let n=-2;n<=2;n++)block(hedgeLight,x+n*3.1,-.24,z,1.2,.22,16.2,a*.28);
   if(rand()<.34)plant(x,z,range(4,9));
  }
 }
 strip(path,137,146,263,120,4,-.31,.18);
 strip(path,138,4,277,-130,3.1,-.26,.17);
 for(let i=0;i<154;i++){
  const z=range(-118,108),x=range(144,z<-38?238:207);
  plant(x,z,range(3.1,7.9));
 }
 // Flat village roofs with overlapping eaves in the diagonal eastern settlement.
 const tiles=[0x545457,0x704c42,0x414345,0x716961].map(matte);
 for(let row=0;row<4;row++){
  const x0=298+row*36;
  strip(patio,x0,-128,x0+143,66,4.4,-.26,.19);
  for(let j=0;j<13;j++){
   if(rand()<.15)continue;
   const x=x0+j*10,z=-102+j*13,w=range(8,12),d=range(9,15),h=range(6.3,10.5);
   block(walls.sand,x,h/2,z,w,h,d,.59);
   block(tiles[Math.floor(rand()*4)],x,h+.42,z,w+1,.98,d+.75,.59);
   plant(x+range(-14,-7),z,range(5.5,11));
  }
 }
 const sport=matte(0x356040),hard=matte(0x496981);
 block(sport,244,-.21,230,81,.18,112,.35);
 for(let j=-4;j<=4;j++)block(line,244+j*7,-.102,230,.084,.023,92,.35);
 for(let j=0;j<4;j++)block(hard,212+j*18,-.21,316-j*6,16,.16,33,.35);
 // Northern village plots are set back from the metro corridor.
 for(let i=0;i<3;i++){
  const x=186+i*52;
  strip(path,x-30,-319,x+67,-197,5,-.24,.16);
  for(let j=0;j<7;j++){
   const xx=x+j*12-24,z=-306+j*15;
   block(walls.brick,xx,4.14,z,10,8.5,12,.54);
   block(tiles[(i+j)%4],xx,8.88,z,11,1.06,12.6,.54);
   plant(xx+9,z,range(4.4,9.8));
  }
 }
 for(let j=0;j<310;j++)plant(range(158,413),range(-449,-347),range(4.8,12.4));
 // Far east remains low and green. Carry the ring road on piers past the skyline.
 for(let j=-760;j<746;j+=27)block(roof,662-j*.05,4.3,j,15,9,2.9);
 block(asphalt,662,9,0,39,.97,1560,-.05);
 for(const k of [-1,0,1])block(silver,662+k*19,10,0,.67,1.5,1560,-.05);
 for(let i=0;i<625;i++){
  const z=range(-680,604);
  plant(range(435,626),z,range(5,15));
 }
 // Warehouse aprons and landscaped belts along the north logistics sites.
 for(let j=0;j<13;j++){
  const x=-95+j*14.5;
  for(const z of [-316,-310,-188])plant(x,z,range(5,11));
 }
 for(let j=0;j<7;j++)for(let k=0;k<5;k++)
  block((j+k)%2===0?roof:silver,30+j*3.7,.76,-293+k*18,3,2,12);
 for(const z of [-296,-347,-402])for(const x of [-329,-207]){
  block(walls.steel,x,10,z,77,20,39);
  block(roof,x,20,z,78,.56,40);
  for(let i=-1;i<=1;i++)block(white,x+i*18,21.1,z,11,2,26);
 }
 // Beyond the directly observed blocks, use lower, more widely spaced office/lab compounds.
 const districts=[
  [-953,-406,-650,486],[-369,98,-912,-462],
  [-345,99,345,489],[-755,410,522,991],[139,632,-911,-480],
  [-1360,-967,-1000,967],[750,1315,-975,960]
 ];
 for(const [west,east,north,south] of districts){
  const cols=Math.max(1,Math.round((east-west)/89)),rows=Math.max(1,Math.round((south-north)/81));
  const binX=(east-west)/cols,binZ=(south-north)/rows;
  for(let i=0;i<cols;i++)for(let j=0;j<rows;j++){
   const x=west+binX*(i+.5),z=north+binZ*(j+.5);
   const near=Math.hypot(x,z)<760,homes=z>498||x>670;
   if(j%3===0)block(asphalt,x,-.294,z-binZ*.5,binX,.18,12);
   if(i%3===0)block(asphalt,x,-.296,z-binZ*.04,10,.19,binZ);
   if(rand()<(homes?.19:.09))continue;
   block(patio,x,-.282,z,binX-14,.18,binZ-14);
   if(near)for(const side of [-1,1]){
    block(hedge,x,-.11,z+side*(binZ*.5-10),binX-17,.35,5);
    for(let j=-3;j<=3;j++)plant(x+j*9,z+side*(binZ*.5-10),range(6,11));
   }
   const w=Math.min(binX-21,range(42,67)),d=homes?17:Math.min(binZ-24,range(24,59));
   const floors=near?Math.floor(range(3,10)):Math.floor(range(6,homes?23:16));
   const style=homes?'sand':rand()<.55?'ribbon':'steel',h=floors*pitch[style];
   block(walls[style],x,h*.5,z,w,h,d);
   block(roof,x,h,z,w+.76,.62,d+.8);
   block(silver,x-w*.17,h+1.41,z,w*.23,3.3,d*.49);
   if(near){
    for(let k=0;k<6;k++)plant(x-w*.5+w*k/6,z+d*.5+5,range(5,11));
    for(let k=0;k<4;k++)block(slat,x+w*.28,h+1,z+(k-1.5)*3.8,5,2.2,2.9);
   }
  }
 }
 for(const [m,matrices] of batches){
  const base=new T.InstancedMesh(new T.BoxGeometry(),m,matrices.length);
  matrices.forEach((a,i)=>base.setMatrixAt(i,a));
  base.castShadow=![line,yellow,warm,river,asphalt,ground].includes(m as T.MeshStandardMaterial);
  base.receiveShadow=m!==warm;root.add(base);
 }
 // Keep street foliage in spatial batches. A first-person camera can
 // reject whole blocks behind the player, especially during shadow passes.
 const branch=leaves();
 const leafMats=[0x79915a,0x526f3b,0x829346].map(color=>new T.MeshStandardMaterial({
  color,map:branch,alphaTest:.32,side:T.DoubleSide,roughness:1,vertexColors:true
 }));
 const crowns=leafMats.map((_,i)=>[
  crown(.89,.77,.83,low?20:63,randomSource(481+i)),
  crown(.89,.77,.83,low?6:14,randomSource(771+i))
 ]);
 const sites=new Map<string,number[][]>();
 for(const pt of treeSites){
  const tile=Math.floor(pt[0]/146)+','+Math.floor(pt[1]/146);
  if(!sites.has(tile))sites.set(tile,[]);
  sites.get(tile)!.push(pt);
 }
 const temp=new T.Object3D(),trunk=new T.BoxGeometry();
 let batch=0;
 for(const group of sites.values()){
  const [cx,cz]=group[0],far=Math.abs(cx)>260||Math.abs(cz)>275;
  const k=batch++%3;
  const forest=new T.InstancedMesh(crowns[k][far?1:0],leafMats[k],group.length);
  const trunks=new T.InstancedMesh(trunk,bark,group.length);
  group.forEach(([x,z,h],i)=>{
   temp.position.set(x,h*.677-.12,z);temp.scale.setScalar(h);temp.rotation.y=range(0,6);temp.updateMatrix();
   forest.setMatrixAt(i,temp.matrix);forest.setColorAt(i,new T.Color().setScalar(range(.5,1.36)));
   trunks.setMatrixAt(i,new T.Matrix4().makeScale(.27,h*.66,.27).setPosition(x,h*.23,z));
  });
  forest.castShadow=!far&&!low;forest.receiveShadow=true;root.add(forest,trunks);
 }
 const drive=traffic(root);
 return (night:number,time:number)=>{
  warm.color.setRGB(.71+night*5,.5+night*2.73,.26+night*1.03);
  drive(time,night);
 };
}
