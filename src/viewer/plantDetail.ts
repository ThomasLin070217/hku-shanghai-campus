import * as T from 'three';
import type {PrimitiveTrace} from '../scene/authoring';
import type {Sight} from './sight';

type Cell={bounds:T.Box3;tiers:number[][];level:number};

/** Keep the original positions, UVs, normals and colours. Only select a
 * smaller index stream, once per change of visible cells or tier. */
export function plantDetail(mesh:T.Mesh){
 const g=mesh.geometry,index=g.index,position=g.attributes.position;
 const parts=mesh.userData.authorParts as PrimitiveTrace[]|undefined;
 if(!index||!parts||index.count<8500||Array.isArray(mesh.material))return;
 const name=mesh.material.name;
 const sedge=mesh.name==='Arching_sedge',twigs=name==='Sapling timber',shrub=name==='Evergreen interior';
 const sprays=mesh.name==='Living_leaf_clusters'||(mesh.material instanceof T.MeshStandardMaterial&&mesh.material.map?.name==='Branchlets');
 if(!sedge&&!twigs&&!shrub&&!sprays)return;
 const cells=new Map<string,Cell>(),v=new T.Vector3(),p=new T.Vector3();
 function cellFor(point:T.Vector3){
  const key=Math.floor(point.x/10)+','+Math.floor(point.z/10);
  let c=cells.get(key);
  if(!c){c={bounds:new T.Box3(),tiers:[[],[],[]],level:-1};cells.set(key,c);}
  return c;
 }
 if(sprays||sedge){
  // The source emits each complete spray as two triangles, or eight for a sedge blade.
  const step=sedge?24:6;
  if(index.count%step)return;
  for(let i=0;i<index.count;i+=step){
   v.fromBufferAttribute(position,index.getX(i));
   const cell=cellFor(v),n=i/step;
   const medium=sedge?n%2===0:n%3!==0,far=sedge?n%5===0:n%3===1;
   for(let j=i;j<i+step;j++){
    const k=index.getX(j);
    cell.bounds.expandByPoint(p.fromBufferAttribute(position,k));
    cell.tiers[0].push(k);
    if(medium||far)cell.tiers[1].push(k);
    if(far)cell.tiers[2].push(k);
   }
  }
 }else{
  for(const part of parts){
   const bounds=new T.Box3(v.fromArray(part.bounds),p.fromArray(part.bounds,3));
   const cell=cellFor(bounds.getCenter(new T.Vector3()));
   cell.bounds.union(bounds);
   const start=part.start,end=start+part.count;
   for(let j=start;j<end;j++)cell.tiers[0].push(index.getX(j));
   if(twigs){
    if(part.name==='Sapling_twig')continue;
    for(let j=start;j<end;j++){
     cell.tiers[1].push(index.getX(j));
     if(part.name!=='Sapling_leader')cell.tiers[2].push(index.getX(j));
    }
    continue;
   }
   // The two evergreen sphere grids in southGarden.ts have duplicated
   // seam and pole vertices. Preserve both poles, seams and winding.
   const [w,h]=part.count===21*13*6?[21,14]:[13,9];
   if(part.count!==w*(h-1)*6)return;
   const first=index.getX(start);
   for(const [level,stride] of [[1,2],[2,3]]){
    const dst=cell.tiers[level];
    for(let y=0;y<h;y+=stride)for(let x=0;x<w;x+=stride){
     const x1=Math.min(w,x+stride),y1=Math.min(h,y+stride);
     const a=first+y*(w+1)+x1,b=first+y*(w+1)+x;
     const c=first+y1*(w+1)+x,d=first+y1*(w+1)+x1;
     if(y)dst.push(a,b,d);
     if(y1<h)dst.push(b,c,d);
    }
   }
  }
 }
 const groups=[...cells.values()].map(c=>({
  bounds:c.bounds.applyMatrix4(mesh.matrixWorld),level:c.level,
  tiers:c.tiers.map(a=>index.array instanceof Uint16Array?new Uint16Array(a):new Uint32Array(a))
 }));
 const reduced=new T.BufferGeometry();
 for(const [key,a] of Object.entries(g.attributes))reduced.setAttribute(key,a);
 const selected=index.clone().setUsage(T.DynamicDrawUsage);
 reduced.setIndex(selected);
 reduced.boundingSphere=g.boundingSphere?.clone()??null;
 function update(sight:Sight){
  let changed=false;
  for(const c of groups){
   const d=c.bounds.distanceToPoint(sight.eye);
   const level=!sight.sees(c.bounds)&&!(mesh.castShadow&&sight.casts(c.bounds))?3:
    d>(c.level===2?56:63)?2:d>(c.level>=1?19:23)?1:0;
   if(c.level!==level){changed=true;c.level=level;}
  }
  if(changed){
   let n=0;
   for(const c of groups)if(c.level!==3){
    const array=c.tiers[c.level];selected.array.set(array,n);n+=array.length;
   }
   selected.clearUpdateRanges();
   if(n){selected.addUpdateRange(0,n);selected.needsUpdate=true;}
   reduced.setDrawRange(0,n);
  }
  return reduced.drawRange.count>0;
 }
 return {mesh,original:g,reduced,update};
}
