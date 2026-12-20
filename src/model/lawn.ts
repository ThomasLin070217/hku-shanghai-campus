import * as T from 'three';
import {lawnLight} from './southLayout';
import {SOUTH_LAWN as lawn} from './groundLayout';

// Trace X/-Z in the shape plane, then turn extrusion depth into height.
// Inner and outer curves share their centres so the granite stays a constant width.
function outline(path:T.Path,offset:number){
 const {halfWidth,north,south,radius}=lawn;
 const edge=halfWidth+offset,cx=halfWidth-radius,cy=radius-south;
 path.moveTo(-edge,offset-north);
 path.lineTo(-edge,cy);
 path.absarc(-cx,cy,radius+offset,Math.PI,1.5*Math.PI,false);
 path.lineTo(cx,-south-offset);
 path.absarc(cx,cy,radius+offset,1.5*Math.PI,2*Math.PI,false);
 path.lineTo(edge,offset-north);
 path.closePath();
}
export function lawnGeometry(kerb:boolean,baked=false){
 const shape=new T.Shape();
 outline(shape,kerb?lawn.kerb:0);
 if(kerb){
  const hole=new T.Path();
  outline(hole,0);
  shape.holes.push(hole);
 }
 const depth=kerb?lawn.kerbTop:lawn.top;
 const shell=new T.ExtrudeGeometry(shape,{depth,bevelEnabled:false,curveSegments:12}).rotateX(-Math.PI/2);
 if(kerb)return shell;
 // Replace just the top face. Match the exact 12-segment quarter-circle kerb.
 // Carry the colour field in vertex colours so a plain glTF viewer sees it too.
 const pos:number[]=[],rgb:number[]=[],norm:number[]=[],idx:number[]=[];
 const {position,normal}=shell.attributes;
 for(let j=0;j<position.count;j++){
  if(normal.getY(j)>.99)continue;
  idx.push(pos.length/3);
  pos.push(position.getX(j),position.getY(j),position.getZ(j));
  norm.push(normal.getX(j),normal.getY(j),normal.getZ(j));
  rgb.push(.49,.48,.37);
 }
 shell.dispose();
 const {halfWidth,north,south,radius,top}=lawn,arc=south-radius;
 // The live baked surface only needs endpoints and the rounded rim.
 // Keep the original coloured vertices for picks, GLB and the offline viewer.
 const rows=baked?1:Math.ceil((arc-north)*5),cols=baked?1:154;
 for(let j=0;j<=rows+12;j++){
  const a=Math.max(j-rows,0)*Math.PI/24;
  const z=j>rows?arc+radius*Math.sin(a):north+(arc-north)*j/rows;
  const half=halfWidth+radius*(Math.cos(a)-1);
  for(let i=0;i<=cols;i++){
   const x=half*(i*2/cols-1),t=baked?{r:1,g:1,b:1}:lawnLight(x,z);
   const k=pos.length/3,n=cols+1;
   pos.push(x,top,z);norm.push(0,1,0);rgb.push(t.r,t.g,t.b);
   if(j&&i)idx.push(k-n-1,k-1,k,k,k-n,k-n-1);
  }
 }
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
 g.setAttribute('normal',new T.Float32BufferAttribute(norm,3));
 g.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
 g.setIndex(idx);return g;
}
