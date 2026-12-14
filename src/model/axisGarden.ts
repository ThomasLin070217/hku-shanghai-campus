import * as T from 'three';
import type {SiteParameters} from './campusParameters';
import {LANDSCAPE as L} from '../exploration/config';
import {courtBeds,EAST_WALK,STAIR_EDGE,STAIR_BACK,STAIR_FRONT,stairLoops,stairHeight} from './groundLayout';
import {glassMaterial} from './glazing';

export {EAST_WALK} from './groundLayout';
const sourceFile='src/model/axisGarden.ts';
function material(name:string,color:number,metalness=0){
 const m=new T.MeshStandardMaterial({name,color,metalness,roughness:metalness ? .5 : .93});
 m.userData.keepColor=true;
 return m;
}
function put(parent:T.Object3D,name:string,geometry:T.BufferGeometry,m:T.Material,x=0,y=0,z=0){
 const mesh=new T.Mesh(geometry,m);
 mesh.name=name;mesh.position.set(x,y,z);mesh.userData.sourceFile=sourceFile;
 mesh.castShadow=mesh.receiveShadow=true;
 parent.add(mesh);
 return mesh;
}

/** A016, Nov 21. The strip, each drain and the contrasting courses share the
 * same radial joints. Each box is sheared into a closed trapezoid. */
export function addCurvedEastWalk(parent:T.Object3D,s:SiteParameters){
 const root=new T.Group();root.name='Curved_East_Walk';
 root.userData={source:'U04,U06,Nov 21 2026 site photos',confidence:'curved banded walk confirmed; radius/angles estimated'};
 parent.add(root);
 const stone=material('Axis walk pale stone',0xbec5c6),dark=material('Axis walk dark bands',0x697478);
 const steel=material('Axis walk drain steel',0x384744,.35),joint=material('Axis stone joints',0x919c9e);
 const c=EAST_WALK,inner=c.offset-c.width/2,outer=c.offset+c.width/2;
 const spans=[[c.from,c.to],[Math.PI-c.to,Math.PI-c.from]];
 for(const [start,end] of spans)for(let i=0;i<c.segments;i++){
  const a=start+(end-start)*i/c.segments,b=start+(end-start)*(i+1)/c.segments;
  function strip(name:string,lo:number,hi:number,bottom:number,top:number,m:T.Material,t0=0,t1=1){
   const g=new T.BoxGeometry(),p=g.attributes.position;
   for(let j=0;j<p.count;j++){
    const t=p.getX(j)>0?t1:t0,r=p.getZ(j)>0?lo:hi;
    p.setXYZ(j,s.plazaX+(s.plazaRadiusX+r)*T.MathUtils.lerp(Math.cos(a),Math.cos(b),t),
     p.getY(j)>0?top:bottom,s.plazaZ+(s.plazaRadiusZ+r)*T.MathUtils.lerp(Math.sin(a),Math.sin(b),t));
   }
   g.computeVertexNormals();
   put(root,name,g,m).castShadow=false;
  }
  strip('Axis_curved_walk',inner,outer,0,c.height,stone);
  for(const edge of [inner+.065,outer-.065])strip('Axis_walk_drain',edge-.035,edge+.035,c.height,c.height+.005,steel);
  if(i%2===0)strip('Axis_walk_cross_band',inner+.11,outer-.11,c.height,c.height+.004,dark,.41,.59);
  strip('Axis_stone_joint',inner+.11,outer-.11,c.height,c.height+.002,joint,0,.012);
  for(const r of [inner+1.2,outer-1.2])strip('Axis_lengthwise_joint',r-.008,r+.008,c.height,c.height+.0025,joint);
 }
 const turf=material('Axis grass',0x709047),soil=material('Axis soil',0x504d3b);
 const shrubs=[0x486132,0x728438,0x879342,0x425e3a].map((c,i)=>material('Axis leaf '+i,c));
 const bark=material('Axis bark',0x675341);
 const block=(name:string,w:number,h:number,d:number,x:number,y:number,z:number,m:T.Material)=>
  put(root,name,new T.BoxGeometry(w,h,d),m,x,y,z);
 for(const bed of courtBeds(s)){
  const {x,z,width:w,depth:d}=bed;
  block('Court_planting_base',w,.065,d,x,.0325,z,soil);
  block('Court_grass',w,.025,d,x,.0775,z,turf);
  if(bed.low)continue;
  const count=Math.floor(d/.85);
  for(let j=0;j<count;j++){
   const pz=z-d/2+(j+.5)*d/count;
   if(bed.tree&&Math.abs(pz-z)<.7)continue;
   const tone=(j+Math.round(Math.abs(x)*2))%4,h=[.28,.34,.22,.36][tone];
   block('Court_shrub',1.11,h,d/count-.04,x,.09+h/2,pz,shrubs[tone]);
   block('Court_shrub_tip',.82,.085,.56,x+.07,.13+h,pz,shrubs[(tone+1)%4]);
  }
  if(!bed.tree)continue;
  block('Court_tree_trunk',.19,4.2,.19,x,2.1,z,bark);
  for(const k of [-1,1]){
   block('Court_tree_brace',.065,1.88,.065,x+k*.37,.96,z,bark).rotation.z=k*.34;
   block('Court_tree_branch',.1,1.45,.1,x+k*.42,3.35,z,bark).rotation.z=-k*.62;
  }
  for(const [dx,dy,dz,size,tone] of [[0,4.4,0,1.82,0],[-.86,4.1,-.4,1.23,3],[.8,3.95,.4,1.28,1],[.3,4.35,-.85,1.1,3],[-.24,5.18,0,1.15,1]]){
   block('Court_tree_crown',size,size*.74,size,x+dx,dy,z+dz,shrubs[tone]);
  }
 }
 return root;
}

/** C08, Nov 21. The black loops run up the slope on the broad side seats.
 * The clear outer balustrades follow the stair pitch between their posts. */
export function addStairHandrails(parent:T.Object3D){
 const black=material('Stair black handrail',0x1c2024,.27);
 const frame=material('Stair aluminium',0x899599,.46),glass=glassMaterial('guard');
 const groove=material('Stair joint shadow',0x788285),lip=material('Stair edge limestone',0xe1e1d9);
 const box=(name:string,w:number,h:number,d:number,x:number,y:number,z:number,m:T.Material)=>
  put(parent,name,new T.BoxGeometry(w,h,d),m,x,y,z);
 for(const {x,y,z,half,height,thick} of stairLoops){
  for(const side of [-1,1]){
   box('Black_stair_handrail_side',thick,height,thick,x,y+height/2,z+side*half,black);
   box('Loop_anchor_plate',.17,.025,.20,x,y+.0125,z+side*half,black);
  }
  box('Black_stair_handrail_top',thick,thick,2*half+thick,x,y+height+thick/2,z,black);
  box('Black_stair_handrail_base',thick,thick,2*half-thick,x,y+thick/2,z,black);
 }
 for(let i=0;i<L.stairCount;i++){
  const top=stairHeight(i),front=STAIR_BACK+(i+1)*L.stairRun;
  box('Tread_nosing',L.stairWalkWidth,.03,.05,0,top-.015,front-.018,lip);
  box('Tread_shadow_line',L.stairWalkWidth,.022,.009,0,top-.042,front+.002,groove);
  if(i%3===2)for(const side of [-1,1]){
   const w=(L.stairWidth-L.stairWalkWidth)/2,x=side*(L.stairWalkWidth+w)/2,y=stairHeight(i-2);
   box('Seat_nosing',w,.048,.075,x,y-.024,front-.028,lip);
   box('Seat_reveal',w,.038,.012,x,y-.068,front+.003,groove);
   for(let j=1;j<4;j++)box('Seat_stone_joint',.015,.49,.009,side*(L.stairWalkWidth/2+j*w/4),y-.25,front+.001,groove);
  }
 }
 const rise=stairHeight(0),length=STAIR_FRONT-STAIR_BACK;
 const railY=(z:number)=>1.14+rise*(STAIR_FRONT-z)/length;
 for(const x of [-STAIR_EDGE,STAIR_EDGE,0]){
  for(let j=0;j<=10;j++){
   const z=T.MathUtils.lerp(STAIR_BACK+.065,STAIR_FRONT-.065,j/10);
   const top=railY(z),bottom=stairHeight(Math.floor((z-STAIR_BACK)/L.stairRun));
   box('Stair_rail_post',.064,top-bottom,.064,x,(top+bottom)/2,z,frame);
   if(j===10||x===0)continue;
   // The raised seating step is flat between posts, so the bottom edge is level.
   const z0=z+.04,z1=z+(length-.13)/10-.04,y=stairHeight(j*3)+.025;
   const g=new T.BufferGeometry();
   g.setAttribute('position',new T.Float32BufferAttribute([x,y,z0,x,y,z1,x,railY(z1)-.04,z1,x,railY(z0)-.04,z0],3));
   g.setAttribute('uv',new T.Float32BufferAttribute([0,0,1,0,1,1,0,1],2));
   g.setIndex([0,1,2,0,2,3]);g.computeVertexNormals();
   const pane=put(parent,'Stair_side_glass',g,glass);pane.userData.surfaceRole='glass';
  }
 }
}
