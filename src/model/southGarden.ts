import * as T from 'three';
import {leaves,randomSource} from './garden';
import {SOUTH_LAWN as lawn} from './groundLayout';
import {beds,trees,field,type Clump} from './southLayout';

const tau=Math.PI*2;
const vec=(x:number,y:number,z:number)=>new T.Vector3(x,y,z);
const up=vec(0,1,0);
const tones=[0x486324,0x658330,0xa2bd3f,0x778b60,0x506d25].map(c=>new T.Color(c));

// Dense, overlapping glossy leaves seen between projecting shoots. Tile in
// both axes; per-leaf creases keep the unlit side of each shrub legible.
function leafLitter(soil=false){
 const n=384,r=randomSource(soil?2119:9742),data=new Uint8Array(n*n*4);
 for(let i=0;i<data.length;i+=4){
  const c=(soil?107:76)+63*r();
  data[i]=data[i+1]=data[i+2]=c;data[i+3]=255;
 }
 for(let i=0;i<(soil?11100:4280);i++){
  const x=r()*n,y=r()*n,radius=soil?1+6*r():3.1+6.4*r(),a=r()*tau;
  const c=Math.cos(a),s=Math.sin(a),w=.27+.35*r();
  const light=soil?64+r()*176:87+r()*157;
  for(let v=-Math.ceil(radius);v<=radius;v++)for(let u=-Math.ceil(radius);u<=radius;u++){
   const dx=(u*c+v*s)/radius,dz=(v*c-u*s)/(radius*w);
   if(dx*dx+dz*dz>1)continue;
   const k=4*(((x+u+n)|0)%n+(((y+v+n)|0)%n)*n);
   const t=Math.min(255,light*((dz<0?.69:1)+.13*dx+.1*r()));
   data[k]=t;data[k+1]=Math.min(255,t*1.02);data[k+2]=t*.88;data[k+3]=255;
  }
 }
 const map=new T.DataTexture(data,n,n);
 map.name=soil?'Bark chips':'Small leaves';map.colorSpace=T.SRGBColorSpace;
 map.wrapS=map.wrapT=T.RepeatWrapping;
 map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipmapLinearFilter;
 map.generateMipmaps=true;map.anisotropy=4;map.needsUpdate=true;
 return map;
}

/** Build the leaves as intersecting branchlets around an irregular shaded core.
 * Everything except the individual grass blades survives the static GLB export. */
export function southGarden(parent:T.Group){
 const group=new T.Group(),r=randomSource(83577);
 group.name='South_lawn_planting';
 group.userData={sourceFile:'src/model/southGarden.ts',source:'C02, HKU Horizons 1, U04, U05, IMG_4462',
  confidence:'Sightlines and species groups only. Spacing, dimensions and leaf colour estimated.'};
 parent.add(group);
 const material=(name:string,color:number,roughness=.93)=>new T.MeshStandardMaterial({name,color,roughness});
 const base=lawn.top;
 // Low approach tread stops before the two radiused returns. The vertical edge
 // runs past the end of the step as seen in IMG_4339, 00:09.
 const lip=material('Flamed granite tread',0xbcbab1);
 const run=lawn.south-lawn.radius-lawn.north;
 for(const sign of [-1,1]){
  const edge=add('Lawn_side_apron',new T.BoxGeometry(lawn.sideWidth,lawn.sideTop,run),lip,
   sign*(lawn.halfWidth+lawn.kerb+lawn.sideWidth/2),lawn.sideTop/2,lawn.north+run/2);
  edge.userData.source='Playable access detail, dimensions estimated';
 }
 const joint=material('Granite edge reveal',0x787769);
 const z0=lawn.south+lawn.kerb;
 const blocks=18,span=2*lawn.stepHalf/blocks;
 for(let i=0;i<blocks;i++){
  const x=-lawn.stepHalf+(i+.5)*span;
  add('South_approach_tread',new T.BoxGeometry(span-.005,lawn.stepTop,lawn.stepWidth),
   lip,x,lawn.stepTop/2,z0+lawn.stepWidth/2);
  add('South_stone_joint',new T.BoxGeometry(.006,lawn.kerbTop+.001,lawn.kerb+.003),
   joint,x+span/2,lawn.kerbTop/2,lawn.south+lawn.kerb/2);
 }
 const r0=lawn.radius+lawn.kerb;
 for(const side of [-1,1]){
  for(let j=0;j<6;j++){
   const a=j*Math.PI/12;
   const jointMesh=add('Radial_joint',new T.BoxGeometry(lawn.kerb+.006,lawn.kerbTop+.001,.008),
    joint,side*(lawn.halfWidth-lawn.radius+(r0-lawn.kerb/2)*Math.cos(a)),lawn.kerbTop/2,
    lawn.south-lawn.radius+(r0-lawn.kerb/2)*Math.sin(a));
   jointMesh.rotation.y=-side*a;
  }
  const z1=lawn.south-lawn.radius;
  for(let z=z1-1.2;z>lawn.north;z-=1.2)
   add('Side_kerb_joint',new T.BoxGeometry(lawn.kerb+.004,lawn.kerbTop+.001,.006),
    joint,side*(lawn.halfWidth+lawn.kerb/2),lawn.kerbTop/2,z);
 }
 const inner=material('Evergreen interior',0xffffff);inner.vertexColors=true;inner.map=leafLitter();
 const leafy=material('Broadleaf sprays',0xffffff);
 leafy.map=leaves();leafy.alphaTest=.285;leafy.vertexColors=true;leafy.side=T.DoubleSide;
 leafy.onBeforeCompile=s=>{
  s.fragmentShader=s.fragmentShader.replace('#include <normal_fragment_begin>',
   '#include <normal_fragment_begin>\n normal *= faceDirection;');
 };
 const bark=material('Sapling timber',0x675544),pole=material('Pale tree prop',0xbab9ad,.78);
 const ties=material('Trunk webbing',0x3b3024),mulch=material('Mulched root collar',0x756450);
 mulch.map=leafLitter(true);
 function add(name:string,geometry:T.BufferGeometry,m:T.Material,x=0,y=0,z=0){
  const mesh=new T.Mesh(geometry,m);mesh.name=name;mesh.position.set(x,y,z);
  mesh.castShadow=mesh.receiveShadow=true;group.add(mesh);return mesh;
 }
 function stick(name:string,m:T.Material,start:T.Vector3,end:T.Vector3,r0:number,r1:number){
  const d=end.clone().sub(start),mid=start.clone().lerp(end,.5);
  const stem=add(name,new T.CylinderGeometry(r1,r0,d.length(),7),m,mid.x,mid.y,mid.z);
  stem.quaternion.setFromUnitVectors(up,d.normalize());return stem;
 }
 const pos:number[]=[],norm:number[]=[],uv:number[]=[],rgb:number[]=[],idx:number[]=[];
 function spray(c:T.Vector3,facing:T.Vector3,axis:T.Vector3,span:number,tone:T.Color,light:number){
  const across=axis.clone().cross(Math.abs(axis.y)>.986?vec(1,0,0):up).normalize();
  across.applyAxisAngle(axis,(r()-.5)*2.63);
  const width=span*(.73+.44*r()),start=pos.length/3;
  for(let i=0;i<4;i++){
   const side=i===1||i===2?.5:-.5,t=i>>1;
   const p=c.clone().addScaledVector(axis,span*(t-.63)).addScaledVector(across,width*side);
   const n=facing.clone().addScaledVector(across,side*.6).addScaledVector(up,.44+.36*t).normalize();
   pos.push(p.x,p.y,p.z);norm.push(n.x,n.y,n.z);uv.push(side+.5,t);
   const l=light*(t?1.7:.59);
   rgb.push(tone.r*l,tone.g*l,tone.b*l);
  }
  idx.push(start,start+1,start+2,start,start+2,start+3);
 }
 function clippedShrub([x,z,w,d,h,tone]:Clump){
  const verge=Math.abs(x)>lawn.halfWidth;
  const tint=tones[tone],shift=r()*10,lum=.79+r()*.51;
  const body=new T.SphereGeometry(1,h>.63?21:13,h>.63?14:9);
  const a=body.attributes.position,col:number[]=[];
  const center=.31*h;
  function profile(u:number,v:number,s:number){
   const wave=field(x+u*2.5+shift,v+s*3.6+z);
   const bulge=.815+wave*.121+.044*Math.sin(9*u+7*v-4*s+shift);
   return vec(w*u*bulge,Math.max(-.004,center+h*v*bulge*.721),d*s*bulge);
  }
  for(let i=0;i<a.count;i++){
   const v=a.getY(i);
   const p=profile(a.getX(i),v,a.getZ(i));
   a.setXYZ(i,p.x,p.y,p.z);
   const b=lum*(.64+.94*Math.max(0,v))*(.72+.55*r());
   body.attributes.uv.setXY(i,body.attributes.uv.getX(i)*(h>.63?2:1),body.attributes.uv.getY(i));
   col.push(tint.r*b,tint.g*b,tint.b*b);
  }
  body.computeVertexNormals();
  // Sphere poles use duplicate vertices. Give unused pole normals a unit vector too.
  const normals=body.attributes.normal;
  for(let i=0;i<normals.count;i++)if(!normals.getX(i)&&!normals.getY(i)&&!normals.getZ(i))
   normals.setXYZ(i,0,a.getY(i)>center?1:-1,0);
  body.setAttribute('color',new T.Float32BufferAttribute(col,3));
  add(h<.58?'Skirt_of_groundcover':'Clipped_evergreen',body,inner,x,verge?.136:base,z);
  const n=verge?75:Math.ceil(74+w*d*292+h*71);
  for(let j=0;j<n;j++){
   const a=r()*tau,v=r()*1.328-.328,l=Math.sqrt(1-v*v);
   const facing=vec(Math.cos(a)*l,v,Math.sin(a)*l);
   const p=profile(facing.x,v,facing.z);
   const len=(.111+r()*.162)*Math.min(1.34,.47+.89*h);
   const axis=facing.clone().add(vec(r()-.5,.51+r()*.57,r()-.5)).normalize();
   p.addScaledVector(facing,len*(.044+r()*.31)).add(vec(x,verge?.136:base,z));
   spray(p,facing,axis,len,tint,lum*(.68+r()*.75)*(.49+.78*Math.max(0,v)));
  }
 }
 for(const b of beds)clippedShrub(b);

 // Bunches of fine silvery, arching leaves between the clipped shrubs.
 const blades:number[]=[],bladeColors:number[]=[],bladeNormals:number[]=[],ribbon:number[]=[];
 // Bend each narrow leaf from a dark base to a lighter tip. A shared normal field
 // keeps it from turning black when a two-sided ribbon faces away from the sun.
 for(const sign of [-1,1])for(const [cx,cz] of [[4.06,54.18],[6.85,54.12],[10.83,54.07],[12.47,54.21]]){
  for(let j=0;j<22;j++){
   const x=sign*(cx+r()*.76-.38),z=cz+r()*.33,h=.2+.31*r();
   for(let k=0;k<19;k++){
    const a=r()*tau,dx=Math.cos(a),dz=Math.sin(a),reach=(.26+r()*.73)*h,w=.003+.005*r();
    const b=.51+r()*.64,y=h*(.55+.47*r());
    for(let step=0;step<=4;step++){
     const t=step/4,l=t*t*reach,e=w*(1-.94*t*t),n=blades.length/3;
     for(const side of [-1,1]){
      blades.push(x+dx*l+dz*e*side,base+y*(1.84*t-1.11*t*t),z+dz*l-dx*e*side);
      const lum=(.24+1.16*t-.44*t*t)*b*(1+.21*side);
      bladeColors.push(.25*lum,.32*lum,.135*lum);
      bladeNormals.push(.6*dx,.8,.6*dz);
     }
     if(step)ribbon.push(n-2,n-1,n,n,n-1,n+1);
    }
   }
  }
 }
 const sedge=new T.BufferGeometry();
 for(const [key,arr] of Object.entries({position:blades,color:bladeColors,normal:bladeNormals}))
  sedge.setAttribute(key,new T.Float32BufferAttribute(arr,3));
 sedge.setIndex(ribbon);
 const grass=material('Sedge',0xffffff);grass.vertexColors=true;grass.side=T.DoubleSide;
 grass.onBeforeCompile=leafy.onBeforeCompile;
 add('Arching_sedge',sedge,grass);

 // Slender stems connect the pink flower clusters to the low grey-green plants.
 const stem=material('Floral stem',0x53622d),yellow=material('Flower centre',0xe4ad49);
 const flower=[0xb73154,0xd9576e,0xf59ba0,0xed7f87].map((c,i)=>material('Pink bloom '+i,c));
 const petal=new T.SphereGeometry(1,6,4).scale(.012,.005,.021);
 const heart=new T.SphereGeometry(.008,7,4);
 const blooms=randomSource(4123);
 for(const [x,y,z] of [[-5.51,.68,89.16],[-6.16,.62,89.65],[-6.91,.6,89.44],[-7.37,.63,89.2]]){
  for(let k=0;k<28;k++){
   const a=blooms()*tau,d=Math.sqrt(blooms())*.223;
   const p=vec(x+d*Math.cos(a),base+y-.5*d+.123*blooms(),z+d*Math.sin(a));
   const foot=vec(x+(p.x-x)*.62,base+.22,z+(p.z-z)*.62);
   stick('Flower_stalk',stem,foot,p,.004,.0027);
   const dir=vec(blooms()-.5,.52+blooms(),blooms()*.97).normalize();
   const rotation=new T.Quaternion().setFromUnitVectors(up,dir);
   for(let layer=0;layer<2;layer++)for(let m=0;m<6;m++){
    const angle=a+(m+.5*layer)*tau/6;
    const offset=vec(0,.003+layer*.005,.019-.007*layer).applyAxisAngle(up,angle).applyQuaternion(rotation);
    const q=p.clone().add(offset);
    const disk=add('Petal',petal,flower[Math.floor(blooms()*3)+layer],q.x,q.y,q.z);
    disk.quaternion.copy(rotation);disk.rotateY(angle);disk.rotateX(-.23-.65*layer-.25*blooms());
    disk.scale.setScalar(.75+.4*blooms()-.15*layer);
   }
   const mid=p.clone().addScaledVector(dir,.012);
   add('Pollen',heart,yellow,mid.x,mid.y,mid.z);
   for(const sign of [-1,1]){
    const axis=vec(sign*.4,.65,blooms()-.5).normalize();
    spray(p.clone().lerp(foot,.31+blooms()*.31),axis,axis,.193,tones[0],1.52);
   }
  }
 }
 const leafColors=[0x7d9944,0x8d9951,0x60833c,0x7b8747].map(c=>new T.Color(c));
 for(const [x,z,h,existing] of trees){
  const seed=r()*tau;
  const pit=new T.CylinderGeometry(.725,.76,.019,34);
  const points=pit.attributes.position;
  for(let i=0;i<points.count;i++){
   const px=points.getX(i),pz=points.getZ(i),jitter=.94+.13*field(10*x+px*8,z+8*pz);
   points.setXYZ(i,px*jitter,points.getY(i),pz*jitter);
  }
  add('Root_collar',pit,mulch,x,base+.004,z);
  const tie=vec(x,base+1.21,z);
  for(let j=0;j<3;j++){
   const a=seed+j*tau/3;
   const foot=vec(x+1.02*Math.cos(a),base,z+1.02*Math.sin(a));
   stick('Tree_brace',pole,foot,tie,.029,.022);
   stick('Brace_shoe',ties,foot,foot.clone().lerp(tie,.128),.035,.034);
  }
  add('Tree_binding',new T.CylinderGeometry(.117,.117,.162,11),ties,x,tie.y,z);
  if(!existing)stick('Sapling_stem',bark,vec(x,base,z),vec(x,base+h*.78,z),.094,.041);
  // The trees at 60 and 85 m use the four preserved L002 leaders. Add fine forks to all.
  for(let j=0;j<12;j++){
   const a=seed+2.4*j,reach=(.68+.91*r())*(1-j*.041);
   const start=vec(x,base+h*(.24+j*.034),z);
   const elbow=vec(x+reach*.41*Math.cos(a),start.y+h*.16,z+reach*.41*Math.sin(a));
   const end=vec(x+reach*Math.cos(a),base+h*(.57+j*.035+.09*r()),z+reach*Math.sin(a));
   stick('Sapling_scaffold',bark,start,elbow,.034,.025);
   stick('Sapling_leader',bark,elbow,end,.025,.011);
   for(let k=0;k<6;k++){
    const fork=elbow.clone().lerp(end,.13+.163*k),angle=a+(k%2?-1:1)*(.36+.9*r());
    const tip=fork.clone().add(vec(.44*Math.cos(angle),.19+.46*r(),.44*Math.sin(angle)));
    stick('Sapling_twig',bark,fork,tip,.011,.004);
    for(let v=0;v<4;v++){
     const p=tip.clone().add(vec((r()-.5)*.408,r()*.28-.086,(r()-.5)*.408));
     const axis=vec(Math.cos(angle),.34+r(),Math.sin(angle)).normalize();
     const normal=vec(p.x-x,(p.y-base)/h-.51,p.z-z).normalize();
     spray(p,normal,axis,.39+r()*.363,leafColors[Math.floor(r()*4)],1.16+r()*.7);
    }
   }
  }
 }
 // U04 looks north along the pale walk. Tuck the lower shrub layer outside it,
 // in the foreground of the existing trees. Leave the east ramp and doorways open.
 for(const sign of [-1,1])for(let j=0;j<7;j++){
  if(j===0&&sign===1)continue;
  const z=24+j*10.3;
  for(let k=0;k<7;k++){
   const h=.44+.29*r()+(k===2||k===5?.32:0);
   clippedShrub([sign*(19.84+.32*r()),z-2.72+.93*k,.78,.74,h,k===2?1:k%2?0:4]);
  }
 }
 const leavesGeometry=new T.BufferGeometry();
 for(const [key,arr] of Object.entries({position:pos,normal:norm,uv,color:rgb}))
  leavesGeometry.setAttribute(key,new T.Float32BufferAttribute(arr,key==='uv'?2:3));
 leavesGeometry.setIndex(idx);
 add('Living_leaf_clusters',leavesGeometry,leafy);
}
