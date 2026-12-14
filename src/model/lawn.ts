import * as T from 'three';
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
export function lawnGeometry(kerb:boolean){
 const shape=new T.Shape();
 outline(shape,kerb?lawn.kerb:0);
 if(kerb){
  const hole=new T.Path();
  outline(hole,0);
  shape.holes.push(hole);
 }
 const depth=kerb?lawn.kerbTop:lawn.top;
 return new T.ExtrudeGeometry(shape,{depth,bevelEnabled:false,curveSegments:12}).rotateX(-Math.PI/2);
}
