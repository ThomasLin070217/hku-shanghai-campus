import * as T from 'three';
import {signPhotoTexture,SIGN_PHOTO_SOURCE} from './signPhoto';
import type {BuildingSpec,SiteParameters} from './campusParameters';
export const NOV14={revision:'2026-11-14-U06',link:{width:14,bottom:5.8,height:6.8},greenLink:{centerZ:-12,depth:25,pathWidth:4,bedWidth:11},source:'references/nov14-video/REPORT.md'};
export function signPhotoMaterial(){const map=signPhotoTexture();map.colorSpace=T.SRGBColorSpace;map.magFilter=T.NearestFilter;map.minFilter=T.NearestMipmapLinearFilter;map.generateMipmaps=true;map.anisotropy=4;map.needsUpdate=true;map.name='U06_CDS_monument_rectified';const m=new T.MeshStandardMaterial({name:'Sign_actual_user_photo_U06_175s',map,roughness:.9});m.userData={source:SIGN_PHOTO_SOURCE};return m;}
/** Former A012 footprint; retained for ground planting and historical evidence only. */
export function linkLayout(specs:BuildingSpec[]){const a=specs.find(b=>b.id==='B04')!,b=specs.find(b=>b.id==='B05')!,north=a.z-a.depth/2,south=b.z+b.depth/2;return{x:(a.x+b.x)/2,z:(north+south)/2,planterZ:south+1.6,length:north-south+.6,...NOV14.link};}
export function addNov14Details(env:T.Group,circulation:T.Group,specs:BuildingSpec[],site:SiteParameters){
 const root=new T.Group();root.name='U06_Daylight_Details';root.userData={source:NOV14.source,confidence:'observed components, approximate positions and dimensions'};env.add(root);
 const material=(name:string,color:number)=>{const m=new T.MeshStandardMaterial({name,color,roughness:.85});m.userData.keepColor=true;return m;};
 const ivory=material('U06 pale limestone',0xc9cabb),grass=material('U06 lawn',0x69964a),leaf=material('U06 foliage low hedge',0x59783c),metal=material('U06 dark metal',0x485957),bark=material('U06 bark',0x72634f),soil=material('U06 soil',0x756649),warm=material('Night_U06_lobby_light',0xf2d7a3);warm.emissive.setHex(0xffdfb1);warm.emissiveIntensity=.5;
 const box=(g:T.Object3D,n:string,w:number,h:number,d:number,x:number,y:number,z:number,m:T.Material)=>{const o=new T.Mesh(new T.BoxGeometry(w,h,d),m);o.name=n;o.position.set(x,y,z);o.castShadow=o.receiveShadow=true;g.add(o);return o;};
 // 2026-11-21 correction: the sunken court reaches the auditorium stair foot; the former
 // 25 m north lawn and its centre walk sat inside the new court opening and are removed.
 // R011 survives as the short paved link from the stair foot to the court's north landing.
 const walk=new T.Group();walk.name='R011';walk.userData={sceneId:'R011',label:'礼堂台阶—下沉庭院连接步道',sourceFile:'src/model/nov14Details.ts'};root.add(walk);box(walk,'North_court_stair_link',4,.04,3,0,.02,-25.5,ivory);
 // C08: stagger the yellow-green tips along the outer edge of the darker hedge.
 const tips=[0x839b47,0x708e3a,0x94a645].map((c,i)=>material('U06 hedge tips '+i,c));
 for(let i=0;i<80;i++){
  const a=(i+.5)/80*Math.PI*2,rx=site.plazaRadiusX+1.15,rz=site.plazaRadiusZ+1.15;
  const x=site.plazaX+rx*Math.cos(a),z=site.plazaZ+rz*Math.sin(a);
  if(Math.abs(x-site.plazaX)<3&&Math.abs(z-site.plazaZ)>site.plazaRadiusZ-2)continue;
  const yaw=-Math.atan2(rz*Math.cos(a),-rx*Math.sin(a));
  box(root,'Curved_low_hedge',1.45,.43,1.05,x,.245,z,leaf).rotation.y=yaw;
  const h=[.10,.14,.12,.16,.09][i%5];
  box(root,'Hedge_outer_leaves',1.18,h,.51,x+.21*Math.cos(a),.45+h/2,z+.21*Math.sin(a),tips[i%3]).rotation.y=yaw;
 }
 // User screenshot correction, 2026-11-20: A012 is retired. The guessed
 // elevated B04/B05 corridor (deck, roof, glazing, fins and supports) is removed.
 // Keep its former footprint only to locate the existing ground-level planters.
 const l=linkLayout(specs);
 // Two observed dark, movable troughs near the side passage, kept outside its clear centre.
 for(const side of [-1,1]){const x=l.x+side*(l.width/2+1.6);box(root,'Side_passage_planter',3.4,.65,1.2,x,.325,l.planterZ,metal);box(root,'Side_passage_planter_foliage',3.25,.40,1.1,x,.82,l.planterZ,leaf);}
 // Rectangular lighting is a low-poly simplification of the bright rings seen through lower glazing.
 return root;
}
