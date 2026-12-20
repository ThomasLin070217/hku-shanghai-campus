import * as T from 'three';
import {OCULUS} from './videoFollowup';
import {BUILDINGS,type BuildingSpec} from './campusParameters';
import {randomSource} from './garden';
import {shortTurfMaterial} from './shortTurf';
import {southGarden} from './southGarden';
import {groundMaterial} from './groundFinishes';


function finish(color:number,name:string,roughness=.67,metalness=.15){
 return new T.MeshStandardMaterial({name,color,roughness,metalness});
}

export function facadeDetails(root:T.Group,specs:BuildingSpec[]=BUILDINGS){
 const g=new T.Group();
 g.name='Photographic_details';
 g.userData={sceneId:'FILM-DETAILS',sourceFile:'src/model/finish.ts',
  source:'A04, C06, R01 and C02; assembly, seams, planting and lighting are inferred',
  confidence:'scenic estimates'};
 root.add(g);
 const joint=finish(0x7c878b,'Shadow joint'),aluminium=finish(0xc9cdd0,'Aluminium cap',.35,.54);
 const warm=finish(0xfff9dd,'Diffuser',.7,.1);
 warm.emissive.setHex(0xffedcd);warm.emissiveIntensity=.62;
 const black=finish(0x424849,'Machinery grille',.67,.3);
 const leaf=[0x567341,0x8eae51,0x799038,0x4a662e,0x758e43].map((c,i)=>finish(c,'Plant foliage border '+i));
 const stalk=finish(0x594534,'Plant bark'),r=randomSource(2233);
 const box=(name:string,m:T.Material,x:number,y:number,z:number,w:number,h:number,d:number)=>{
  const o=new T.Mesh(new T.BoxGeometry(w,h,d),m);o.name=name;o.position.set(x,y,z);
  o.castShadow=o.receiveShadow=true;g.add(o);return o;
 };
 const b=specs.find(b=>b.id==='B04')!,front=b.z+b.depth/2;
 const turf=shortTurfMaterial();turf.name='Forecourt turf';
 for(const k of [-1,1]){
  const x=b.x+k*7.94;
  box('Forecourt_verge',turf,x,.105,front+3.91,4.12,.068,5.93);
  for(let i=0;i<6;i++)for(let j=0;j<7;j++){
   const h=(.13+r()*.24+(6-j)*.09)*(i>0?1:.69);
   box('Forecourt_evergreen',leaf[(i*3+j+Math.floor(r()*2))%5],x+k*(i-2.5)*.66,.14+h*.52,
    front+1.6+j*.72,.76,h,.83);
  }
  for(let j=0;j<13;j++)box('Canopy_downlight',warm,b.x+k*(.42+j*.68),5.17,front+3.12,.57,.045,1.01);
 }
 const patch=root.getObjectByName('Monument_grass_patch') as T.Mesh;
 const lawn=shortTurfMaterial();lawn.name='Monument turf';patch.material=lawn;
 const fascia=finish(0xacaaa3,'Garden stone');
 const kerb=box('Monument_verge_facing',fascia,0,.064,0,5.21,.136,3.015);
 kerb.position.copy(patch.position);kerb.position.y=.068;patch.parent!.add(kerb);
 // C06. Envelope stays on the existing canopy footprint.
 const {x,z}=OCULUS;
 for(let i=-7;i<=7;i++){
  const a=i*1.02;
  const gap=Math.sqrt(Math.max(0,3.2*3.2-a*a));
  for(const k of [-1,1]){
   box('Soffit_course',joint,x+a,5.097,z+k*(gap+7.2)/2,.014,.009,7.2-gap);
   box('Soffit_stack',joint,x+k*(gap+7.38)/2,5.096,z+a,7.38-gap,.008,.012);
  }
 }
 const collar=new T.Mesh(new T.CylinderGeometry(3.112,3.112,.446,96,1,true),aluminium);
 collar.name='Oculus_reveal';collar.position.set(x,5.303,z);g.add(collar);aluminium.side=T.DoubleSide;
 for(let i=0;i<12;i++){
  const a=i*Math.PI/6;
  box('Oculus_recessed_light',warm,x+4.24*Math.cos(a),5.084,z+4.24*Math.sin(a),.145,.025,.145);
 }
 // Shade trees only along existing landscape strips. No centreline obstacles.
 for(const sign of [-1,1])for(const xx of [-58,58]){
  for(let j=-3;j<=3;j++){
   const px=xx+j*7.6,pz=sign===1?92:-94;
   const h=4.8+r()*2.3;
   box('Block_tree_trunk',stalk,px,h*.36,pz,.25,h*.72,.25);
   for(let n=0;n<4;n++){
    const a=n*2.41,reach=1.2+r()*.47;
    const dx=Math.sin(a)*reach,dz=Math.cos(a)*reach;
    const v=new T.Vector3(dx,h*(.24+r()*.17),dz);
    const branch=box('Young_tree_branch',stalk,px+dx/2,h*.37+v.y/2,pz+dz/2,.14,v.length(),.14);
    branch.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),v.clone().normalize());
    box('Block_leaf_cluster',leaf[(j+3+n)%5],px+dx*.87,h*.42+v.y,pz+dz*.87,2.56,2.41,2.46);
   }
  }
 }
 // Vents, coping and service routes follow the roof level rather than an arbitrary world plane.
 for(const s of specs){
  if(s.kind!=='frameTower'&&s.kind!=='bandTower')continue;
  const band=s.kind==='bandTower',deck=band?s.height-2.88:s.height-.54;
  for(const sign of [-1,1]){
   for(let j=0;j<3;j++){
    const rz=s.z+sign*(s.depth/2-2-j*.52);
    box('Service_run',aluminium,s.x,deck+.3,rz,s.width-4,.22,.28);
    for(let k=0;k<7;k++)box('Pipe_frame',joint,s.x+(k-3)*8,deck+.15,rz,.12,.33,.51);
   }
   for(let j=0;j<9;j++){
    const px=s.x+(j-4)*5.75,pz=s.z+sign*(s.depth/2-5.8);
    box('Rooftop_air_handler',aluminium,px,deck+.65,pz,4.2,1.27,2.96);
    for(let k=0;k<2;k++){
     const hub=new T.Mesh(new T.CylinderGeometry(.876,.876,.11,16),black);
     hub.name='Condenser_fan';hub.position.set(px+(k-.5)*2.04,deck+1.336,pz);g.add(hub);
     box('Fan_centre',joint,hub.position.x,deck+1.398,pz,.41,.085,.41);
    }
    for(let n=0;n<4;n++)box('Air_intake',black,px,deck+.23+n*.26,pz+sign*1.5,3.86,.09,.073);
   }
  }
 }
 southGarden(g);
 const courtSurfaces=new Map<T.Material,T.Material>();
 root.traverse(o=>{
  if(!(o instanceof T.Mesh))return;
  const m=o.material as T.MeshStandardMaterial;
  if(m.name==='Sports turf'||m.name==='Jogging surface'||m.name==='Video running track'){
   if(!m.map){
    if(courtSurfaces.has(m)){o.material=courtSurfaces.get(m);return;}
    const orig=m.color;
    const replace=groundMaterial(m,'granite');replace.color.copy(orig);
    o.material=replace;courtSurfaces.set(m,replace);
   }
  }
 });
}
