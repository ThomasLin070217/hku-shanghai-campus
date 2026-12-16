import * as T from 'three';
import {lawnSupport,SOUTH_LAWN} from '../model/groundLayout';

const tileSize=3,rows=14,maxCached=64;
const border=.075;
type BladeTile={mesh:T.InstancedMesh;used:number};
function sample(i:number,j:number,s:number){
 let n=Math.imul(i+97,374761393)^Math.imul(j+117,668265263)^Math.imul(s,1597334677);
 n=Math.imul(n^(n>>>13),1274126177);return ((n^(n>>>16))>>>0)/4294967296;
}
export function turfPoint(x:number,z:number){
 // Collision geometry remains authoritative. No drift over the stone, cut, or pavement.
 return [[0,0],[border,0],[-border,0],[0,border],[0,-border]]
  .every(([dx,dz])=>lawnSupport(x+dx,z+dz)===SOUTH_LAWN.top);
}
function bladeGeometry(){
 const pos:number[]=[],norm:number[]=[],indices:number[]=[],color:number[]=[];
 for(const [x,z,h,az] of [[-.027,.011,.033,0],[.024,-.017,.047,1.44],[.014,.028,.037,2.75],[.001,-.029,.031,.8]]){
  const c=Math.cos(az),s=Math.sin(az),w=.0042,n=pos.length/3;
  const pts=[
   [x-w*c,0,z-w*s],[x+w*c,0,z+w*s],
   [x-.0027*c-.010*s,h*.61,z-.0027*s+.010*c],
   [x+.0027*c-.010*s,h*.61,z+.0027*s+.010*c],
   [x-.024*s,h,z+.024*c],
  ];
  pts.forEach((p,i)=>{pos.push(...p);norm.push(0,1,0);const shade=i<2?.75:i<4?.92:1.02;color.push(shade,shade,shade);});
  indices.push(n,n+1,n+2,n+2,n+1,n+3,n+2,n+3,n+4);
 }
 const g=new T.BufferGeometry();
 g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
 g.setAttribute('normal',new T.Float32BufferAttribute(norm,3));
 g.setAttribute('color',new T.Float32BufferAttribute(color,3));
 g.setIndex(indices);return g;
}
/** View-only near layer. Shared blade shape, bounded pooled tiles, no gameplay colliders. */
export function createTurfBlades(scene:T.Scene,low:boolean){
 const radius=low?7:10;
 const root=new T.Group();root.name='Camera_near_lawn_blades';
 const map=new Map<string,BladeTile|null>();
 const geom=bladeGeometry();
 const mat=new T.MeshStandardMaterial({color:0xffffff,roughness:.97,vertexColors:true,side:T.DoubleSide});
 mat.onBeforeCompile=(shader)=>{
  shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
  vec3 turfOrigin=(modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.)).xyz;
  float turfKeep=1.0-smoothstep(${(radius-2.6).toFixed(1)},${radius.toFixed(1)}, distance(cameraPosition.xz,turfOrigin.xz));
  transformed*=turfKeep;`);
  // These short blades use lawn-facing lighting on both sides, not near-black
  // opposite normals on the rear triangles of each paper-thin blade.
  shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_begin>',
   '#include <normal_fragment_begin>\nnormal *= faceDirection;');
 };
 mat.customProgramCacheKey=()=> 'short-lawn-blade-v1-'+radius;
 const dummy=new T.Object3D(),color=new T.Color();
 let frame=0;
 function create(i:number,j:number):BladeTile|null{
  // Flat collision plane, thinned low-detail scatter; exact positions repeat across visits.
  const mesh=new T.InstancedMesh(geom,mat,rows*rows);let count=0;
  for(let u=0;u<rows;u++)for(let v=0;v<rows;v++){
   const ix=i*rows+u,iz=j*rows+v;
   const x=i*tileSize+(u+.12+.76*sample(ix,iz,2))*tileSize/rows;
   const z=j*tileSize+(v+.12+.76*sample(ix,iz,3))*tileSize/rows;
   if(!turfPoint(x,z)||sample(ix,iz,5)<(low?.39:.21))continue;
   dummy.position.set(x,SOUTH_LAWN.top-.003,z);dummy.rotation.set(0,sample(ix,iz,4)*2*Math.PI,0);
   dummy.scale.setScalar(.67+.59*sample(ix,iz,1));dummy.updateMatrix();
   mesh.setMatrixAt(count,dummy.matrix);
   const t=sample(ix,iz,6);
   mesh.setColorAt(count,color.setRGB(.102+t*.034,.158+t*.055,.048+t*.017));count++;
  }
  if(!count){mesh.dispose();return null;}
  mesh.count=count;mesh.receiveShadow=true;mesh.castShadow=false;mesh.computeBoundingBox();mesh.computeBoundingSphere();
  root.add(mesh);return {mesh,used:frame};
 }
 function begin(eye:T.Vector3){
  if(eye.y>7||Math.abs(eye.x)>23.8||eye.z<SOUTH_LAWN.north-radius||eye.z>SOUTH_LAWN.south+radius)return;
  frame++;
  for(const tile of map.values())if(tile)tile.mesh.visible=false;
  let visible=false;
  for(let i=Math.floor((eye.x-radius)/tileSize);i<=Math.floor((eye.x+radius)/tileSize);i++){
   for(let j=Math.floor((eye.z-radius)/tileSize);j<=Math.floor((eye.z+radius)/tileSize);j++){
    const dx=Math.max(0,i*tileSize-eye.x,eye.x-(i+1)*tileSize),dz=Math.max(0,j*tileSize-eye.z,eye.z-(j+1)*tileSize);
    if(dx*dx+dz*dz>radius*radius)continue;
    const key=i+'/'+j;if(map.has(key)&&!map.get(key))continue;
    let tile=map.get(key);
    if(!tile){tile=create(i,j);map.set(key,tile);if(!tile)continue;}
    tile.mesh.visible=true;tile.used=frame;visible=true;
   }
  }
  // Drop old and empty tiles too; never retain the whole grass field in GPU memory.
  if(map.size>maxCached){for(const [key,tile] of map){if(map.size<=maxCached)break;if(tile?.used===frame)continue;if(tile){root.remove(tile.mesh);tile.mesh.dispose();}map.delete(key);}}
  if(visible)scene.add(root);
 }
 function end(){root.removeFromParent();}
 function dispose(){end();for(const tile of map.values())tile?.mesh.dispose();map.clear();root.clear();mat.dispose();geom.dispose();}
 return {begin,end,dispose};
}
