import * as T from 'three';
import {SOUTH_LAWN} from './groundLayout';
import type {BuildingSpec,SiteParameters} from './campusParameters';
import {COLUMN_X,cds1Z} from './scaleCalibration';
/** Outdoor lettering traced as solid outlines, not a font extrusion.
 * Front proportion from outdoor photo 13; width remains the U08 field estimate. */
export const LAWN_SIGN={hWidth:.4,height:.57,x:0,z:91,bottom:SOUTH_LAWN.top,depth:.085,source:'OUT-13 / U08 00:21–00:27 / December lawn rear view; proportions estimated'};
export const LAWN_LETTER_LAMPS=[-.53,0,.53].map(x=>({x,y:LAWN_SIGN.bottom+.085,z:LAWN_SIGN.z+.46}));
function polygon(points:number[][],offset:number){
 const path=new T.Shape();points.forEach(([x,y],i)=>i?path.lineTo(x+offset,y):path.moveTo(x+offset,y));path.closePath();return path;
}
export function lawnLetterGeometry(){
 const h=polygon([[0,0],[.09,0],[.09,.245],[.31,.245],[.31,0],[.4,0],[.4,.57],[.31,.57],[.31,.335],[.09,.335],[.09,.57],[0,.57]],0);
 const k=polygon([[0,0],[.086,0],[.086,.22],[.145,.28],[.322,0],[.432,0],[.205,.341],[.421,.57],[.304,.57],[.086,.338],[.086,.57],[0,.57]],.49);
 const u=new T.Shape(),x=.999;u.moveTo(x,.57);u.lineTo(x,.205);u.bezierCurveTo(x,.069,x+.076,0,x+.212,0);u.bezierCurveTo(x+.352,0,x+.425,.074,x+.425,.205);u.lineTo(x+.425,.57);u.lineTo(x+.335,.57);u.lineTo(x+.335,.205);u.bezierCurveTo(x+.335,.122,x+.292,.086,x+.212,.086);u.bezierCurveTo(x+.132,.086,x+.09,.122,x+.09,.205);u.lineTo(x+.09,.57);u.closePath();
 const g=new T.ExtrudeGeometry([h,k,u],{depth:LAWN_SIGN.depth,curveSegments:9,bevelEnabled:false});g.computeBoundingBox();
 const b=g.boundingBox!;return g.translate(-(b.min.x+b.max.x)/2,-b.min.y,0);
}
const sample=lawnLetterGeometry();sample.computeBoundingBox();export const LAWN_SIZE=sample.boundingBox!.getSize(new T.Vector3());sample.dispose();
/** U07 00:57–01:12 places the oculus between the west pair, off the roadside. Position within gap remains estimated. */
export const OCULUS={x:-COLUMN_X,z:cds1Z(14.5),source:'U07 IMG_4348.MOV 00:57–01:12; between west pair, not over the roadside'};

export function oculusDeck(specs:BuildingSpec[]){const n=specs.find(b=>b.id==='B01')!,s=specs.find(b=>b.id==='B02')!;return{width:15,north:n.z+n.depth/2,south:s.z-s.depth/2,holeRadius:3.12};}
export function oculusDeckGeometry(specs:BuildingSpec[],height:number){const d=oculusDeck(specs),shape=new T.Shape();shape.moveTo(-d.width/2,-(d.north-OCULUS.z));shape.lineTo(d.width/2,-(d.north-OCULUS.z));shape.lineTo(d.width/2,-(d.south-OCULUS.z));shape.lineTo(-d.width/2,-(d.south-OCULUS.z));shape.closePath();const hole=new T.Path();hole.absarc(0,0,d.holeRadius,0,Math.PI*2,true);shape.holes.push(hole);const g=new T.ExtrudeGeometry(shape,{depth:.4,bevelEnabled:false,curveSegments:24});g.rotateX(-Math.PI/2);g.translate(0,height-.2,0);return g;}

/** U08 00:28–00:34: perimeter planting. Exact widths/heights inferred; road gateways left open. */
export function perimeterBeds(s:SiteParameters){const beds:{x:number;z:number;w:number;d:number}[]=[];
 for(const side of [-1,1])for(const [a,b]of [[-95,-50],[-38,90]])beds.push({x:side*(s.width/2-1.8),z:(a+b)/2,w:1.8,d:b-a});
 for(const side of [-1,1])for(const [a,b]of [[-87,-10],[10,87]])beds.push({x:(a+b)/2,z:s.centerZ+side*(s.depth/2-1.8),w:b-a,d:1.8});
 return beds;
}
export function addVideoFollowup(env:T.Group,s:SiteParameters){
 const root=new T.Group();root.name='U08_Perimeter_and_lawn_lights';root.userData={sceneId:'A015',label:'外围绿化与 HKU 草坪地灯',sourceFile:'src/model/videoFollowup.ts',source:'U08 00:18–00:34',confidence:'observed type and continuity; placement and dimensions estimated'};env.add(root);
 const leaf=new T.MeshStandardMaterial({name:'U08 perimeter low hedge',color:0x52703b,roughness:1}),soil=new T.MeshStandardMaterial({name:'U08 perimeter soil',color:0x5f6046,roughness:1}),housing=new T.MeshStandardMaterial({name:'U08 uplight dark housing',color:0x343c33,roughness:.8});
 const lens=new T.MeshStandardMaterial({name:'Night_U08_lawn_lens',color:0x353c2c,emissive:0xefff99,emissiveIntensity:0});lens.userData={nightIntensity:1.1,dayColor:0x353c2c,nightColor:0xe8efbb};
 const box=(name:string,w:number,h:number,d:number,x:number,y:number,z:number,m:T.Material)=>{const o=new T.Mesh(new T.BoxGeometry(w,h,d),m);o.name=name;o.position.set(x,y,z);o.castShadow=o.receiveShadow=true;root.add(o);return o;};
 for(const [i,b]of perimeterBeds(s).entries()){
  const bed=new T.Group();bed.name='Perimeter_bed_'+i;root.add(bed);
  const along=b.w>b.d,count=Math.ceil(Math.max(b.w,b.d)/2);
  const base=box('Perimeter_soil',b.w,.08,b.d,b.x,.04,b.z,soil);bed.attach(base);
  for(let n=0;n<count;n++){const offset=(n+.5)/count-.5,w=along?b.w/count:b.w,d=along?b.d:b.d/count;
   for(const [factor,height,y]of [[1,.35,.22],[.8,.23,.50]]){const o=box('Perimeter_hedge_block',w*factor,height,d*factor,b.x+(along?offset*b.w:0),y,b.z+(along?0:offset*b.d),leaf);bed.attach(o);}}
 }
 for(const p of LAWN_LETTER_LAMPS){box('Lawn_uplight_housing',.12,.075,.15,p.x,p.y-.0475,p.z,housing);const o=box('Lawn_uplight_lens',.09,.022,.10,p.x,p.y,p.z,lens);o.rotation.x=-.35;}
 return root;
}
