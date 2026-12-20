import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {randomSource} from '../model/garden';
import {DINNER_LAYOUT as D} from '../opening/spatialLayout';

// Fit the film's light fittings, table flowers, silverware and vaulted trim to
// the actual dinner scene. Keep its original chair spacing, interactive props,
// open doors, support height and two incident-controlled point lights.
export function dressDinner(parent:T.Group,floorTop:number,strips:T.MeshStandardMaterial[]){
 const scene=new T.Group(),rand=randomSource(816);
 scene.name='Dinner table and vault details';
 parent.add(scene);
 const batches=new Map<T.Material,T.BufferGeometry[]>(),PI=Math.PI;
 const material=(color:number,roughness=.68,metalness=0)=>new T.MeshStandardMaterial({color,roughness,metalness});
 const emit=(color:number,gain:number)=>{
  const m=material(color);m.emissive.setHex(color);m.emissiveIntensity=gain;return m;
 };

 const oak=material(0x673428,.51),silk=material(0x0e4d51,.67);
 const gold=material(0xd39352,.26,.69),ivory=material(0xfff1db,.21);
 const enamel=material(0x9cabae,.14,.64),crystal=material(0xbcceda,.14,.76);
 const leaf=material(0x406434),rose=[0xffedf1,0xf5ad95,0xf16179,0xffc769].map(c=>material(c));
 const lamp=emit(0xffba5b,1.28),bulb=emit(0xffdaa1,5.6),diode=emit(0xa7bcff,1.84);
 strips.push(lamp,bulb,diode);
 const add=(geo:T.BufferGeometry,m:T.Material,x:number,y:number,z:number)=>{
  geo.translate(x,y,z);
  if(!batches.has(m))batches.set(m,[]);
  batches.get(m)!.push(geo);
 };
 function box(m:T.Material,x:number,y:number,z:number,w:number,h:number,d:number,tilt=0){
  add(new T.BoxGeometry(w,h,d).rotateX(tilt),m,x,y,z);
 }
 function round(m:T.Material,x:number,y:number,z:number,rt:number,rb:number,h:number,n=16){
  add(new T.CylinderGeometry(rt,rb,h,n),m,x,y,z);
 }
 const globe=(m:T.Material,x:number,y:number,z:number,r:number)=>add(new T.IcosahedronGeometry(r,0),m,x,y,z);
 function rib(x:number,y:number,z:number,w:number,h:number,breadth:number,depth:number,m:T.Material){
  const shape=new T.Shape();
  for(let k=0;k<=48;k++){
   const a=k*PI/48;
   if(k===0)shape.moveTo(w,0);else shape.lineTo(w*Math.cos(a),h*Math.sin(a));
  }
  for(let k=48;k>=0;k--){
   const a=k*PI/48;
   shape.lineTo((w+breadth)*Math.cos(a),(h+breadth)*Math.sin(a));
  }
  shape.closePath();
  add(new T.ExtrudeGeometry(shape,{depth,bevelEnabled:false}).translate(0,0,-depth/2),m,x,y,z);
 }
 function chandelier(x:number,z:number,y:number,size:number){
  round(gold,x,y+.39*size,z,.025,.025,.98*size,8);
  round(gold,x,y-.13*size,z,.19*size,.097*size,.21*size,18);
  globe(bulb,x,y-.32*size,z,.083*size);
  for(let k=0;k<14;k++){
   const a=2*PI*k/14,dx=Math.cos(a)*size,dz=Math.sin(a)*size;
   const points=[[0,0],[.27,-.124],[.52,-.09],[.66,.08]].map(([l,b])=>
    new T.Vector3(x+dx*l,y+b*size,z+dz*l));
   add(new T.TubeGeometry(new T.CatmullRomCurve3(points),10,.016*size,5,false),gold,0,0,0);
   const p=points[3];
   round(gold,p.x,p.y,p.z,.073*size,.024*size,.053*size,9);
   round(bulb,p.x,p.y+.076*size,p.z,.013*size,.036*size,.122*size,8);
   for(let j=1;j<10;j++){
    const d=j/10,yy=y+(Math.pow(d,2)*.49-.114+.28*(1-d))*size;
    globe(j%3?ivory:crystal,x+dx*.59*(1-d),yy,z+dz*.59*(1-d),size*.024);
   }
   for(let j=0;j<5;j++)globe(j===4?lamp:crystal,x+.485*dx,y-(.13+j*.045)*size,z+.485*dz,.024*size);
  }
 }
 function bouquet(x:number,y:number,z:number){
  round(gold,x,y+.082,z,.078,.064,.164);
  for(let i=0;i<14;i++){
   const a=i*2.4,l=.162*Math.sqrt(rand()),h=.218+.093*rand()-.33*l;
   const px=x+Math.sin(a)*l,pz=z+Math.cos(a)*l,py=y+h,r=.037+rand()*.021;
   const blossom=i%3?rose[Math.floor(rand()*4)]:leaf;
   globe(blossom,px,py,pz,r*.8);
   for(let k=0;k<4;k++){
    const theta=a+k*PI/2;
    add(new T.SphereGeometry(1,5,3).scale(r*.71,r*.28,r*.99).rotateX(.62).rotateY(theta),
     blossom,px+r*.64*Math.sin(theta),py,pz+r*.64*Math.cos(theta));
   }
  }
 }
 function tableLamp(x:number,y:number,z:number){
  round(gold,x,y+.02,z,.074,.094,.04);
  round(gold,x,y+.32,z,.014,.016,.585,12);
  globe(gold,x,y+.43,z,.036);
  const pleats=new T.CylinderGeometry(.109,.206,.27,72,1,true);
  const v=pleats.attributes.position;
  for(let k=0;k<v.count;k++){
   const l=k%2?1.037:.966;
   v.setXYZ(k,v.getX(k)*l,v.getY(k),v.getZ(k)*l);
  }
  pleats.computeVertexNormals();add(pleats,lamp,x,y+.67,z);
  round(gold,x,y+.532,z,.208,.208,.009,28);
  round(gold,x,y+.805,z,.112,.112,.008,28);
  globe(bulb,x,y+.516,z,.044);
 }
 for(const x of D.archCenters){
  for(const z of [-65,-73])chandelier(x,z,3.24,.97);
  for(const z of D.archStations)rib(x,D.archSpring,z,D.archHalfWidth-.134,D.archRise-.154,.078,.203,oak);
  for(let i=0;i<18;i++)round(diode,x+.97,4.079,-78+i*.92,.032,.048,.035,8);
 }
 const y=floorTop+.82;
 for(const [x,z] of D.tables){
  // Keep the apron inside the existing collision footprint.
  box(silk,x,y-.409,z,D.tableWidth-.012,.754,D.tableLength-.012);
  for(const dx of [-1,1]){
   box(gold,x+dx*.612,y-.059,z,.008,.012,D.tableLength);
   for(const dz of D.chairOffsets){
    for(const k of [-1,1])box(enamel,x+dx*.318,y+.001,z+dz+.154*k,.192,.009,.016);
    const gx=x+dx*.17,gz=z+dz-.162;
    round(crystal,gx,y+.043,gz,.005,.008,.083,7);
    round(crystal,gx,y+.117,gz,.038,.021,.085,9);
    round(ivory,gx,y+.16,gz,.039,.038,.004,10);
   }
  }
  for(const offset of [-1.97,0,1.97])tableLamp(x,y,z+offset);
  for(const offset of [-1,1])bouquet(x,y,z+offset);
 }
 for(const [m,geos] of batches){
  const indexed=geos.every(g=>g.index);
  const prepared=geos.map(g=>!indexed&&g.index?g.toNonIndexed():g);
  const merged=mergeGeometries(prepared,false);
  const obj=new T.Mesh(merged,m);obj.name='Dinner_detail_'+(m as T.MeshStandardMaterial).color.getHexString();
  obj.receiveShadow=true;scene.add(obj);
  for(const g of new Set([...geos,...prepared]))g.dispose();
 }
}

// Glazing-blue light in the aisles, warm pools on the tables. Compute the
// wash in hall coordinates even after the architecture has been batched.
export function dinnerFinishes(root:T.Object3D){
 const seen=new Set<T.Material>();
 root.traverse(obj=>{
  if(!(obj instanceof T.Mesh))return;
  const m=obj.material;
  if(!(m instanceof T.MeshStandardMaterial)||seen.has(m)||m.userData.surfaceRole==='glass')return;
  seen.add(m);
  const floor=m.name==='Opening_b5_floor';
  const wood=/timber|floor|chair|table_top/.test(m.name);
  m.customProgramCacheKey=()=>floor?'hall-boards':wood?'hall-wood':'hall-cloth';
  m.onBeforeCompile=s=>{
   s.vertexShader='varying vec3 hall;\n'+s.vertexShader.replace('#include <begin_vertex>',`
    #include <begin_vertex>
    #ifdef USE_INSTANCING
     hall=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;
    #else
     hall=(modelMatrix*vec4(transformed,1.)).xyz;
    #endif`);
   s.fragmentShader='varying vec3 hall;\n'+s.fragmentShader.replace('#include <opaque_fragment>',`
    vec3 pt=vec3(hall.z+78.+60.5,hall.y,0.-hall.x+60.5-60.);
    float aisle=abs(mod(pt.x-60.5,5.3)-2.65);
    float arm=abs(mod(pt.z+69.,8.)-4.);
    float glow=exp(-.42*abs(arm)-1.25*aisle);
    float blue=exp(-1.55*abs(aisle-2.55))*smoothstep(.65,2.8,pt.y);
    float edge=exp(-.55*abs(pt.z+81.));
    float light=.7;
    #if NUM_DIR_LIGHTS > 0
     light=clamp(directionalLights[0].color.r*.4,.1,1.);
    #endif
    vec3 bounce=vec3(.82,.42,.17)*(.18+1.12*glow+.52*edge)+vec3(.16,.09,.94)*blue*1.48;
    outgoingLight+=light*diffuseColor.rgb*bounce;
    ${wood?'outgoingLight*=.94+.048*sin(193.*pt.x+sin(31.*pt.x+pt.z*5.)*4.);':''}
    ${floor?`float plank=floor(pt.x*4.7);
    float joint=fract(pt.x*4.7);
    float offset=fract(sin(plank*32.1)*1243.);
    float across=fract(pt.z*.37+offset);
    float groove=1.-smoothstep(.003,.021,min(joint,1.-joint));
    float seam=1.-smoothstep(.0004,.006,min(across,1.-across));
    outgoingLight*=vec3(.69,.54,.42)*(.81+offset*.22-.48*groove-.48*seam);
    outgoingLight+=vec3(.145,.069,.032)*glow+.09*vec3(.26,.15,.83)*blue;`:''}
    #include <opaque_fragment>`);
  };
 });
}
