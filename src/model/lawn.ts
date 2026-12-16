import * as T from 'three';
import {SOUTH_LAWN as l,LAWN_ENTRY as entry,LAWN_WALK_TOP,lawnSide,lawnWalkRange,lawnWalkInner,type LawnPoint} from './groundLayout';
import type {SiteParameters} from './campusParameters';

function outline(points:LawnPoint[],path:T.Path=new T.Shape()){
 points.forEach(([x,z],i)=>i?path.lineTo(x,-z):path.moveTo(x,-z));
 path.closePath();return path;
}
function solid(points:LawnPoint[],height:number){
 return new T.ExtrudeGeometry(outline(points) as T.Shape,{depth:height,bevelEnabled:false,curveSegments:1}).rotateX(-Math.PI/2);
}
const range=(points:LawnPoint[],a:number,b:number)=>points.filter(([,z])=>z>=a&&z<=b);
function around(offset:number){
 const e=lawnSide(1,offset),w=lawnSide(-1,offset);
 return [...range(e,-Infinity,entry.north).reverse(),...w,...range(e,entry.south,Infinity).reverse()];
}
export function lawnGeometry(kerb:boolean){
 if(kerb)return solid([...around(l.kerb),...around(0).reverse()],l.kerbTop);
 return solid([...lawnSide(-1),...lawnSide(1).reverse()],l.top);
}
export function lawnKerbSeamGeometry(){
 // A narrow, slightly raised seam follows the same course and cannot bridge the entry.
 const geom=solid([...around(.37),...around(.345).reverse()],.001);
 geom.translate(0,l.kerbTop,0);return geom;
}
export function lawnTreadGeometry(i:number){
 const t=entry.treads[i];
 const segment=(offset:number)=>range(lawnSide(1),entry.north,entry.south).map(([x,z])=>[x+offset,z] as LawnPoint);
 return solid([...segment(t.inside),...segment(t.outside).reverse()],t.top);
}
export function lawnWalkGeometry(s:SiteParameters,side:number){
 const [start,end]=lawnWalkRange(s);
 const zs=[start,...lawnSide(side).map(p=>p[1]).filter(z=>z>start&&z<91),...(start<91?[91]:[]),end];
 return start<end?solid([...zs.map(z=>[side*lawnWalkInner(side,z),z] as LawnPoint),[side*18.8,end],[side*18.8,start]],LAWN_WALK_TOP):null;
}
