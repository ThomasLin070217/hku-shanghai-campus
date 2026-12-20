import * as T from 'three';
import {crown,leaves,randomSource} from '../model/garden';
import type {Sight} from '../viewer/sight';

type Cell={box:T.Box3;first:number;end:number;remote:boolean;level:number;trunk:boolean};

/** Keep the authored seeds and colours. A compact list per crown shape
 * replaces a separate trunk and canopy draw for every visible city block. */
export function streetTrees(root:T.Group,sites:number[][],bark:T.Material,low:boolean,range:(a:number,b:number)=>number){
 const branch=leaves(),trunk=new T.BoxGeometry(),temp=new T.Object3D();
 const tiles=new Map<string,number[][]>();
 for(const pt of sites){
  const key=Math.floor(pt[0]/146)+','+Math.floor(pt[1]/146);
  if(!tiles.has(key))tiles.set(key,[]);
  tiles.get(key)!.push(pt);
 }
 const palettes=[0x79915a,0x526f3b,0x829346].map((color,i)=>{
  const m=new T.MeshStandardMaterial({color,map:branch,alphaTest:.32,side:T.DoubleSide,roughness:1,vertexColors:true});
  const near=crown(.89,.77,.83,low?20:63,randomSource(481+i));
  const mid=near.clone();mid.setDrawRange(0,Math.floor(near.index!.count/12)*6);
  const far=crown(.89,.77,.83,low?6:14,randomSource(771+i));
  return {m,shapes:[near,mid,far],groups:new Map<string,number[][]>()};
 });
 let n=0;
 for(const group of tiles.values()){
  const [x,z]=group[0],remote=Math.abs(x)>260||Math.abs(z)>275;
  const {groups}=palettes[n++%3];
  for(const [x,z,h] of group){
   const key=[Math.floor(x/42),Math.floor(z/42),remote].join('/');
   if(!groups.has(key))groups.set(key,[]);
   groups.get(key)!.push([x,z,h,range(0,6),range(.5,1.36),+remote]);
  }
 }
 const updates=palettes.map(({groups,m,shapes})=>{
  const size=[...groups.values()].reduce((n,a)=>n+a.length,0);
  const matrices=new Float32Array(size*16),poles=new Float32Array(size*16),tints=new Float32Array(size*3);
  const cells:Cell[]=[];
  let index=0;
  for(const points of groups.values()){
   const box=new T.Box3(),first=index;
   for(const [x,z,h,angle,tint] of points){
    temp.position.set(x,h*.677-.12,z);temp.scale.setScalar(h);temp.rotation.y=angle;temp.updateMatrix();
    temp.matrix.toArray(matrices,index*16);
    new T.Matrix4().makeScale(.27,h*.66,.27).setPosition(x,h*.23,z).toArray(poles,index*16);
    tints.fill(tint,index*3,index*3+3);
    box.expandByPoint(new T.Vector3(x-h,-h*.4,z-h));
    box.expandByPoint(new T.Vector3(x+h,h*1.75,z+h));
    index++;
   }
   cells.push({box,first,end:index,remote:!!points[0][5],level:-1,trunk:false});
  }
  const batches:T.InstancedMesh[]=shapes.map((g,i)=>{
   const mesh=new T.InstancedMesh(g,m,size);mesh.receiveShadow=true;
   mesh.instanceColor=new T.InstancedBufferAttribute(new Float32Array(size*3),3).setUsage(T.DynamicDrawUsage);
   mesh.name='Street trees · '+i;
   return mesh;
  });
  const trunks=new T.InstancedMesh(trunk,bark,size);trunks.name='Street trunks';
  batches.push(trunks);
  for(const mesh of batches){
   mesh.frustumCulled=false;mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
   root.add(mesh);
  }
  return (sight?:Sight)=>{
   let dirty=false;
   for(const mesh of batches)mesh.castShadow=false;
   for(const c of cells){
    const d=sight?c.box.distanceToPoint(sight.eye):0;
    const seen=!sight||sight.sees(c.box);
    const casts=!low&&!c.remote&&(!sight||sight.casts(c.box));
    const trunk=seen&&d<385;
    const level=!seen&&!casts?3:c.remote||d>(c.level===2?196:216)?2:d>(c.level>=1?88:101)?1:0;
    if(casts)batches[level].castShadow=true;
    if(level!==c.level||trunk!==c.trunk){dirty=true;c.level=level;c.trunk=trunk;}
   }
   if(!dirty)return;
   for(const mesh of batches)mesh.count=0;
   for(const c of cells){
    if(c.level===3)continue;
    const mesh=batches[c.level],a=c.first,b=c.end;
    mesh.instanceMatrix.array.set(matrices.subarray(16*a,16*b),16*mesh.count);
    mesh.instanceColor!.array.set(tints.subarray(3*a,3*b),3*mesh.count);
    mesh.count+=b-a;
    if(c.trunk){
     trunks.instanceMatrix.array.set(poles.subarray(16*a,16*b),16*trunks.count);
     trunks.count+=b-a;
    }
   }
   for(const mesh of batches){
    mesh.visible=mesh.count>0;
    if(!mesh.visible)continue;
    for(const attr of [mesh.instanceMatrix,mesh.instanceColor])if(attr){
     attr.clearUpdateRanges();attr.addUpdateRange(0,mesh.count*attr.itemSize);attr.needsUpdate=true;
    }
   }
  };
 });
 return (sight?:Sight)=>{for(const update of updates)update(sight);};
}
