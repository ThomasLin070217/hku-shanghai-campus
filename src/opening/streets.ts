import * as T from 'three';
import {SITE} from '../model/campusParameters';

// A fictional street beyond the playable perimeter. Nothing here is a campus
// landmark, a collision surface or an exported part of the surveyed model.
type Block=[number,number,number,number,number,number,number];
const fronts=['张江书店','咖啡 • 烘焙','便利店','面馆','文印社','花店'];
function shopStrip(){
 if(typeof document==='undefined'||!document.createElement)return;
 const canvas=document.createElement('canvas');canvas.width=1536;canvas.height=160;
 const c=canvas.getContext('2d');if(!c)return;
 for(let i=0;i<6;i++){
  const x=i*256;
  c.fillStyle='#3b515a';c.fillRect(x,0,256,160);
  c.fillStyle=['#804134','#295752','#225789','#a54132','#364252','#576541'][i];
  c.fillRect(x,0,256,44);
  c.fillStyle='#fff1cb';c.textAlign='center';c.font='bold 26px sans-serif';
  c.fillText(fronts[i],x+128,32);
  c.fillStyle='#172f36';c.fillRect(x+91,46,74,114);
  for(let j=0;j<6;j++){
   c.fillStyle='#25373f';c.fillRect(x+2+j*42,44,5,116);
   if(j===2||j===3)continue;
   for(let k=0;k<4;k++){
    c.fillStyle=['#97775a','#887f6b','#8d6750','#a08d68'][(j+k+i)%4];
    c.fillRect(x+8+j*42,91+k*13,35,8);
   }
  }
  c.fillStyle='#e3bb70';c.fillRect(x+10,57,235,4);
  c.fillStyle='#233138';c.fillRect(x,44,256,9);
 }
 const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
 return new T.MeshBasicMaterial({map});
}

export function createStreets(){
 const root=new T.Group();root.name='Opening_day_streets';root.position.z=SITE.centerZ;
 const unit=new T.BoxGeometry(),wall=new T.PlaneGeometry(42,3.8);
 // Match the small tonal steps of the campus foliage without another batch.
 const texels=new Uint8Array(16*16*4);
 for(let i=0;i<256;i++){
  const value=185+((i*137+i*i*7)%71);
  texels.set([value,value,value,255],i*4);
 }
 const grain=new T.DataTexture(texels,16,16);
 grain.colorSpace=T.SRGBColorSpace;
 grain.magFilter=T.NearestFilter;grain.minFilter=T.LinearMipMapLinearFilter;
 grain.generateMipmaps=true;grain.needsUpdate=true;
 const finish=new T.MeshLambertMaterial({map:grain}),shop=shopStrip();
 const batches:T.InstancedMesh[]=[];
 const movers:((t:number)=>void)[]=[];
 const m=new T.Matrix4(),color=new T.Color();
 function batch(parent:T.Group,parts:Block[],moving=false){
  const mesh=new T.InstancedMesh(unit,finish,parts.length);
  const place=(i:number,dx:number)=>{
   const [x,y,z,w,h,d]=parts[i];
   mesh.setMatrixAt(i,m.makeScale(w,h,d).setPosition(x+dx,y,z));
  };
  parts.forEach((b,i)=>{place(i,0);mesh.setColorAt(i,color.setHex(b[6]));});
  if(moving)mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  else{mesh.matrixAutoUpdate=false;mesh.updateMatrix();}
  parent.add(mesh);batches.push(mesh);
  return {mesh,place};
 }
 let seed=731;
 const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 for(let i=0;i<4;i++){
  const side=new T.Group();side.rotation.y=i*Math.PI/2;root.add(side);
  const edge=(i%2?SITE.width:SITE.depth)/2,half=(i%2?SITE.depth:SITE.width)/2;
  const street=new T.Group();street.position.z=edge;side.add(street);
  const fixed:Block[]=[],cars:Block[]=[],routes:((t:number)=>number)[]=[];
  const box=(...b:Block)=>fixed.push(b);
  const end=half+(i%2?0:18);
  box(0,-.24,9,end*2,.32,18,0x555d60);
  box(0,-.2,1.6,half*2,.45,3.2,0xbfbeb2);
  box(0,-.2,18.4,half*2,.45,6,0xb3afa4);
  box(0,-.4,65,half*2+150,.5,89,0x747e76);
  for(const z of [9.1,9.44])box(0,-.069,z,2*half,.016,.11,0xe0b04d);
  for(let x=-half+3;x<half;x+=8)for(const z of [6.1,12.4])box(x,-.065,z,3.7,.02,.13,0xe8e6d4);
  for(let j=0;j<15;j++)box(0,-.046,3.6+j*.8,4.5,.026,.41,0xe8e6d4);
  // Street trees, whitewashed trunks, lights and a sheltered stop.
  for(let j=0;j<Math.floor(half/5);j++){
   const x=(j+.5)*10-half;
   for(const z of [2.5,16.4]){
    if(Math.abs(x)<4||z>10&&Math.abs(x-11)<6)continue;
    const h=4+rand()*1.5;
    box(x,h/2,z,.35,h,.35,0x625446);
    box(x,.65,z,.38,1.26,.38,0xe1e1d5);
    box(x,.048,z,1.4,.04,1.1,0x645e50);
    box(x,h,z,4.3,2,3.2,0x548456);
    box(x+.4,h+1.1,z,3.1,1.2,2.7,0x83a864);
    box(x-1,h+.6,z+.25,2.8,1.6,2.6,0x709653);
    if(j%3===1){
     const s=z>10?-1:1;
     box(x+2,3.8,z,.13,7.6,.13,0x4c585e);
     box(x+2,7.55,z+s*1.55,.15,.14,3.2,0x4c585e);
     box(x+2,7.48,z+s*3,.4,.14,1.05,0xdedecd);
    }
   }
  }
  for(const x of [7,11,15])box(x,1.5,18,.13,3,.15,0x33474b);
  box(11,3.1,17.4,8.8,.22,2.3,0x263e46);
  box(11,2.82,16.35,8.7,.36,.09,0x395186);
  box(13,1.45,18,3.8,2.2,.08,0x9dbdbf);
  box(9,.57,17.6,3.5,.15,.55,0x89654b);
  for(const x of [7.7,10.3])box(x,.29,17.6,.1,.56,.45,0x384951);
  box(5,1.5,16.4,.11,3,.11,0x364756);
  box(5,2.6,16.4,.8,.9,.13,0x325aa2);
  box(5,1.4,16.4,.74,1.5,.12,0xe1ddcd);
  // Shop houses in front of stepped office and apartment silhouettes.
  for(let j=-3;j<=3;j++){
   const x=j*43,h=10+Math.floor(rand()*4)*3;
   box(x,h/2,28,42,h,14,[0xcdc4b2,0xb2aba0,0x9c8776,0xabb5af][(i+j+4)%4]);
   box(x,h,28,42.4,.38,14.4,0xddd6c8);
   box(x-9,h+1.35,30,9,2.7,5,0x93938a);
   if(shop){
    const panel=new T.Mesh(wall,shop);panel.rotation.y=Math.PI;
    panel.position.set(x,1.93,20.96);street.add(panel);
   }
   box(x,3.96,20.3,42,.26,1.7,0xd1c6ad);
   for(let y=5.7;y<h-1;y+=3){
    box(x,y,20.94,40,1.72,.14,0x425969);
    box(x,y-.94,20.88,40.5,.16,.43,0xded6c8);
   }
   for(let a=-18;a<=18;a+=3)box(x+a,(h+4)/2,20.8,.33,h-4,.5,0xb2aea3);
   for(let a=-21;a<=21;a+=7)box(x+a,1.95,20.8,.26,3.9,.51,0xb5ac9b);
  }
  for(let j=-6;j<=6;j++){
   const x=j*27+rand()*8,z=51+rand()*38,h=24+Math.floor(rand()*15)*3,w=17+rand()*9;
   if((j+6+i)%4===0)continue;
   box(x,h/2,z,w,h,17,j%2?0x95a4aa:0xb0b9b9);
   box(x,h+1,z,w*.58,2,10,0x9eaaad);
   for(let y=15;y<h;y+=3)box(x,y,z-8.6,w-.8,1.65,.3,0x728894);
   if(j%2)for(const s of [-1,1])box(x+s*w*.24,h/2,z-8.8,1.5,h,.7,0xb6bfc0);
   else box(x-w*.39,h*.49,z-9,w*.25,h,.98,0x88999e);
  }
  batch(street,fixed);
  for(let j=0;j<10;j++){
   const dir=j%2?1:-1,z=dir===1?5:13.7,bus=j===2;
   const length=bus?10:4.2,w=bus?2.45:1.8;
   const paint=[0x315368,0xf1ead8,0x238c8b,0x782929,0xc1c4c4,0x383944][j%6];
   const route=(t:number)=>dir*((t*(dir>0?7:6)+j*.1*2*half+half*.26)%(2*half)-half);
   const vehicle=(x:number,y:number,dz:number,a:number,b:number,d:number,c:number)=>{
    cars.push([x*dir,y,z+dz,a,b,d,c]);routes.push(route);
   };
   vehicle(0,.61,0,length,.76,w,paint);
   vehicle(bus?0:-.14,bus?1.78:1.19,0,bus?9.95:2.65,bus?1.6:.52,w-.13,0x243c49);
   vehicle(bus?0:-.18,bus?2.66:1.5,0,bus?10:2.49,.16,w-.14,bus?0xe9eddd:paint);
   if(bus)for(let k=-4;k<5;k++)vehicle(k,1.79,0,.083,1.61,w-.1,0x172733);
   for(const s of [-1,1]){
    vehicle(s*length*.32,.29,0,.65,.65,w+.04,0x242830);
    vehicle(s*length/2,.66,0,.06,.17,w-.29,s===1?0xffe7a3:0xbb3735);
   }
  }
  const {mesh,place}=batch(street,cars,true);
  mesh.name='Street_traffic_'+i;
  mesh.boundingSphere=new T.Sphere(new T.Vector3(0,1.4,9),half+8);
  movers.push(t=>{routes.forEach((route,index)=>place(index,route(t)));mesh.instanceMatrix.needsUpdate=true;});
 }
 const sky=new T.Mesh(new T.SphereGeometry(390,32,16),new T.ShaderMaterial({
  side:T.BackSide,depthWrite:false,
  uniforms:{dusk:{value:0}},
  vertexShader:`varying vec3 v;
   void main(){v=(modelMatrix*vec4(position,1.)).xyz-cameraPosition;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`varying vec3 v;uniform float dusk;
   void main(){
    vec3 ray=normalize(v);
    vec3 color=mix(vec3(.87,.88,.81),vec3(.16,.43,.72),smoothstep(0.,.75,ray.y));
    float sun=max(dot(ray,normalize(vec3(-.8,.52,.4))),0.);
    color+=vec3(1.,.76,.46)*(.3*pow(sun,9.)+1.1*pow(sun,230.));
    gl_FragColor=vec4(mix(color,vec3(.002,.003,.005),dusk),1.);
    #include <colorspace_fragment>
   }`
 }));
 sky.renderOrder=-10;root.add(sky);
 let last=-1;
 function update(seconds:number,dark:number){
  root.visible=dark<.995;
  sky.material.uniforms.dusk.value=dark;
  if(!root.visible||seconds===last)return;
  last=seconds;movers.forEach(move=>move(seconds));
 }
 update(0,0);
 return {root,update,dispose(){
  root.removeFromParent();batches.forEach(mesh=>mesh.dispose());
  grain.dispose();finish.dispose();unit.dispose();wall.dispose();shop?.map?.dispose();shop?.dispose();
  sky.geometry.dispose();sky.material.dispose();
 }};
}
