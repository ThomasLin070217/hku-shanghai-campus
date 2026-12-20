import * as T from 'three';
import type {Sight} from '../viewer/sight';

type Cell={box:T.Box3;matrices:T.Matrix4[];start:number;end:number;live:boolean;limit:number};
const unit=new T.Box3(new T.Vector3(-.5,-.5,-.5),new T.Vector3(.5,.5,.5));

/** A city-wide InstancedMesh cannot be rejected while even one kerb is in view.
 * Sort its immutable transforms into short contiguous runs. Changes to the set of
 * visible cells trigger one compact upload, with no new draws per street tile. */
export function streetBatch(parent:T.Group,material:T.Material,matrices:T.Matrix4[],cast:boolean,receive:boolean){
 const tiles=new Map<string,Cell>(),bounds=new T.Box3(),size=new T.Vector3();
 for(const matrix of matrices){
  bounds.copy(unit).applyMatrix4(matrix).getSize(size);
  const e=matrix.elements,x=e[12],z=e[14];
  const pitch=Math.max(Math.abs(x),Math.abs(z))>400?96:32;
  // The wall shader still supplies its mullions beyond the point where the
  // narrow 3D strips become sub-pixel. Preserve long lane marks and roofs.
  const thin=size.y>=1.2&&Math.max(size.x,size.z)<.65;
  const tiny=Math.max(size.x,size.y,size.z)<1.25;
  const limit=thin?146:tiny?175:Infinity;
  const key=Math.floor(x/pitch)+','+Math.floor(z/pitch)+','+limit;
  let c=tiles.get(key);
  if(!c){c={box:new T.Box3(),matrices:[],start:0,end:0,live:true,limit};tiles.set(key,c);}
  c.box.union(bounds);c.matrices.push(matrix);
 }
 const cells=[...tiles.values()],source=new Float32Array(matrices.length*16);
 let offset=0;
 for(const c of cells){
  c.start=offset;
  for(const matrix of c.matrices){matrix.toArray(source,offset);offset+=16;}
  c.matrices.length=0;c.end=offset;
 }
 const mesh=new T.InstancedMesh(new T.BoxGeometry(),material,matrices.length);
 mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);mesh.instanceMatrix.array.set(source);
 mesh.castShadow=cast;mesh.receiveShadow=receive;mesh.frustumCulled=false;
 parent.add(mesh);
 return (sight?:Sight)=>{
  let changed=false,shadow=false;
  for(const c of cells){
   const caster=cast&&!!sight?.casts(c.box);
   const live=!sight||((c.limit===Infinity||c.box.distanceToPoint(sight.eye)<c.limit+(c.live?8:0))&&(caster||sight.sees(c.box)));
   if(live&&caster)shadow=true;
   if(c.live!==live){c.live=live;changed=true;}
  }
  mesh.castShadow=sight?shadow:cast;
  if(!changed)return;
  let next=0;
  for(const c of cells)if(c.live){
   mesh.instanceMatrix.array.set(source.subarray(c.start,c.end),next);next+=c.end-c.start;
  }
  mesh.count=next/16;mesh.visible=next>0;
  if(next){
   mesh.instanceMatrix.clearUpdateRanges();mesh.instanceMatrix.addUpdateRange(0,next);
   mesh.instanceMatrix.needsUpdate=true;
  }
 };
}
