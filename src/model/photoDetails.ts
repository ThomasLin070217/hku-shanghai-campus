import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {COURTS,GOAL,PITCH,goalLine,monumentTrees} from './groundLayout';
import type {ModelParameters} from './parameters';

function detail(parent:T.Group,name:string,source:string){
 const group=new T.Group();
 group.name=name;
 group.userData={source,sourceFile:'src/model/photoDetails.ts',confidence:'observed forms, estimated dimensions and colours'};
 parent.add(group);
 function add(label:string,geometry:T.BufferGeometry,x:number,y:number,z:number,material:T.Material){
  const mesh=new T.Mesh(geometry,material);
  mesh.name=label;mesh.position.set(x,y,z);
  mesh.castShadow=mesh.receiveShadow=true;
  group.add(mesh);return mesh;
 }
 function box(label:string,w:number,h:number,d:number,x:number,y:number,z:number,m:T.Material){
  return add(label,new T.BoxGeometry(w,h,d),x,y,z,m);
 }
 return {add,box,group};
}
function finish(name:string,color:number){
 const material=new T.MeshStandardMaterial({name,color,roughness:.82});
 material.userData.keepColor=true;
 return material;
}

/** IMG-70E16945. The dark reveal and rounded light strips sit behind the
 * suspended lettering. Nothing enters the opening chapter's sliding doorway. */
export function entranceDetail(parent:T.Group,p:ModelParameters){
 const {box,group}=detail(parent,'CDS_portal_reveal','素材库 IMG-70E16945, IMG-62231FBD, IMG-21CA05D7');
 group.position.set(p.entranceX,p.plinthHeight,p.depth/2+.23);
 const dark=finish('CDS shadow lining',0x172738),bronze=finish('CDS bronze lining',0x756c58);
 const frame=finish('CDS steel transom',0x374349),silver=finish('CDS aluminium edge',0xbdc1bf);
 const light=finish('Night_portal_ribbon',0xe7dcc0);
 light.emissive.setHex(0xffe4bd);light.emissiveIntensity=.12;light.userData.nightIntensity=1.35;
 const w=p.entranceWidth,h=p.entranceHeight;
 box('Portal_upper_reveal',w-.35,h-4.35,.08,0,(h+4.35)/2,-.72,dark);
 for(let i=-3;i<=3;i++)box('Portal_vertical_cap',.065,h-4.4,.09,i*w/8,(h+4.4)/2,.22,frame);
 for(const side of [-1,1]){
  const flank=(w-p.doorWidth)/2;
  box('Portal_side_reveal',flank-.15,4.4,.11,side*(p.doorWidth+flank)/2,2.2,-1.42,dark);
  box('Door_reveal',.42,4.38,.38,side*(p.doorWidth/2+.3),2.19,-.1,bronze);
  for(let j=0;j<3;j++)box('Door_shadow_line',.035,3.62,.07,side*(1.47+j*1.25),1.84,.315,frame);
  for(const k of [-1,1])box('Sign_suspension',.037,3.15,.046,side*(2.14+k*.14),h-1.575,.30,frame);
 }
 for(const y of [6.17,7.34])box('Sign_mounting_bar',w*.41,.06,.09,0,y,.29,frame);
 for(let j=0;j<3;j++){
  const top=h-.74-j*.49,half=w*.41-j*.48,r=1.04;
  box('Portal_ribbon_lintel',2*(half-r),.052,.045,0,top,-.35,light);
  for(const side of [-1,1]){
   const bottom=4.48;
   box('Portal_ribbon_return',.052,top-r-bottom,.045,side*half,(bottom+top-r)/2,-.35,light);
   for(let i=0;i<8;i++){
    const a=(i+.5)*Math.PI/16;
    box('Portal_ribbon_bend',2*r*Math.tan(Math.PI/32),.052,.045,
     side*(half-r+r*Math.sin(a)),top-r+r*Math.cos(a),-.35,light).rotation.z=-side*a;
   }
  }
 }
 const front=p.canopyDepth,lip=front*.32;
 box('Canopy_shadow_gap',p.canopyWidth,.055,.16,0,p.canopyHeight-.11,front-lip,frame);
 for(let i=0;i<15;i++){
  const x=p.canopyWidth*(i/14-.5);
  box('Canopy_dark_joint',.045,.035,lip,x,p.canopyHeight-.085,front-lip/2,frame);
  if(i<14)box('Canopy_panel',p.canopyWidth/14-.052,.04,lip-.09,x+p.canopyWidth/28,p.canopyHeight-.05,front-lip/2,silver);
 }
}

/** IMG-035DE35B and IMG-25B2E661. The frontage stays clear of the sign. */
export function monumentGarden(parent:T.Group){
 const {box}=detail(parent,'Monument_planting','素材库 IMG-035DE35B, IMG-25B2E661, IMG-62231FBD');
 const palette=[0x3f5833,0x607638,0x89974a,0x744031,0xa14c42,0xc75887].map((c,i)=>finish('Monument foliage '+i,c));
 const bark=finish('Monument bark',0x544938);
 for(const {x,z} of monumentTrees){
  box('Monument_tree_stem',.14,2.4,.14,x,1.2,z,bark);
  for(const side of [-1,1])box('Monument_tree_branch',.08,1.54,.08,x+side*.38,1.65,z,bark).rotation.z=-side*.54;
  for(const [dx,dy,dz,w,h,t] of [[0,2.7,0,1.64,2,0],[-.58,2.86,.1,1.24,1.63,1],[.54,2.42,.1,1.23,1.37,0],
   [.16,3.59,0,1.41,1.13,1],[-.12,4.07,0,.94,.74,2],[-.23,2.56,.72,1.14,1.24,1],[.32,3.35,.65,.8,.81,2]])
   box('Monument_tree_crown',w,h,w*.85,x+dx,dy,z+dz,palette[t]);
 }
 for(let j=-8;j<=8;j++){
  const x=j*.57;
  box('Copper_hedge',.58,.72,.76,x,.36,-2.2,palette[3]);
  box('Copper_hedge_tip',.54,.11,.69,x,.73,-2.19,palette[3+Math.abs(j)%2]);
  if(Math.abs(j)<4)continue;
  box('Clipped_border',.57,.46,1.03,x,.23,-.44,palette[1]);
  box('Clipped_border_tip',.56,.09,.89,x,.49,-.41,palette[2]);
  for(let k=0;k<3;k++)box('Azalea_flower',.12,.11,.16,x+(k-1)*.165,.37+.05*((k+j)%2),.12,palette[5]);
 }
}

/** One author part per physical panel. The openings are real holes in the mesh. */
function wireGrid(width:number,height:number,spacing:number,gauge:number){
 const parts:T.BoxGeometry[]=[];
 for(let i=1,n=Math.ceil(width/spacing);i<n;i++)
  parts.push(new T.BoxGeometry(gauge,height,gauge).translate(width*(i/n-.5),0,0));
 for(let i=1,n=Math.ceil(height/spacing);i<n;i++)
  parts.push(new T.BoxGeometry(width,gauge,gauge).translate(0,height*(i/n-.5),0));
 const result=mergeGeometries(parts,false);
 parts.forEach(p=>p.dispose());return result;
}

export function sportsDetail(parent:T.Group,z:number){
 const {add,box,group}=detail(parent,'North_court_detail','素材库 IMG-61B3CA52, IMG-16AD10DD, IMG-4A7F6BF0');
 group.position.z=z;
 const white=finish('Pitch marking',0xe5e7db),steel=finish('Galvanized fence steel',0x68767b);
 const net=finish('Goal net',0xc1c8c1);
 for(const {x,width:w} of COURTS)for(const side of [-1,1]){
  const dz=side*13;
  add('Court_fence_panel',wireGrid(w,3.8,.26,.014),x,2.1,dz,steel);
  box('Court_fence_kickboard',w,.22,.09,x,.29,dz,steel);
  box('Court_fence_cap',w,.065,.07,x,4.02,dz,steel);
 }
 const stripe=(w:number,d:number,x:number,dz:number)=>box('Football_area_line',w,.009,d,x,.2,dz,white);
 function arc(x:number,dz:number,r:number,a:number,b:number){
  const g=new T.RingGeometry(r-.047,r+.047,Math.ceil((b-a)*10),1,a,b-a);
  g.rotateX(-Math.PI/2);
  add('Football_arc',g,x,.206,dz,white);
 }
 arc(PITCH.x,0,4.1,0,Math.PI*2);
 for(const side of [-1,1]){
  const line=goalLine(side),back=line+side*GOAL.depth;
  stripe(.10,13.6,line-side*5.6,0);
  stripe(.10,7.5,line-side*2.1,0);
  const start=side>0?Math.PI:0;
  arc(line-side*3.6,0,3,start-.84,start+.84);
  stripe(.22,.22,line-side*3.6,0);
  for(const end of [-1,1]){
   stripe(5.6,.10,line-side*2.8,end*6.8);
   stripe(2.1,.10,line-side*1.05,end*3.75);
   const angle=Math.atan2(end,-side);
   arc(line,end*11.5,.65,angle-Math.PI/4,angle+Math.PI/4);
   const dz=end*GOAL.half;
   box('Goal_back_post',.062,GOAL.height,.062,back,1.3,dz,white);
   for(const y of [.23,2.4])box('Goal_return',GOAL.depth,.058,.058,(line+back)/2,y,dz,white);
   add('Goal_net_side',wireGrid(GOAL.depth,GOAL.height,.22,.014),(line+back)/2,1.3,dz,net);
  }
  add('Goal_net_back',wireGrid(2*GOAL.half,GOAL.height,.22,.014),back,1.3,0,net).rotation.y=Math.PI/2;
  add('Goal_net_top',wireGrid(GOAL.depth,2*GOAL.half,.22,.014),(line+back)/2,2.4,0,net).rotation.x=Math.PI/2;
 }
}
