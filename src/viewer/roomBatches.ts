import * as T from 'three';
import {shown} from './sight';

/** Only identical parts: the geometry retains the authored UV scale for
 * wood grain. A fallen chair or moving bus part supplies its live transform. */
export function roomBatches(root:T.Object3D){
 const groups=new Map<string,T.Mesh[]>();
 const world=root.getObjectByName('Opening_world');
 world?.traverse(o=>{
  if(!(o instanceof T.Mesh)||Array.isArray(o.material)||o.material.transparent)return;
  const box=o.geometry instanceof T.BoxGeometry&&/^opening-(bus|b5|b6)-/.test(o.name);
  const robot=o.material.name.startsWith('Demo ');
  if(!box&&!robot)return;
  // Cloned robot limbs share the actual geometry, including their pivots.
  const size=box?Object.values(o.geometry.parameters).join('/'):o.geometry.id;
  const key=[o.material.id,size,o.castShadow,o.receiveShadow].join('/');
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key)!.push(o);
 });
 const batches:{sources:T.Mesh[];inst:T.InstancedMesh}[]=[];
 for(const sources of groups.values()){
  if(sources.length<2)continue;
  const o=sources[0],g=o.geometry as T.BufferGeometry;
  if(Array.isArray(o.material))continue;
  // Reject meshes with baked transforms or per-part grain coordinates.
  if(!sources.every(m=>Object.entries(g.attributes).every(([key,a])=>
   a.array.every((n,i)=>m.geometry.attributes[key].array[i]===n))))continue;
  const inst=new T.InstancedMesh(g,o.material,sources.length);
  inst.name='Furniture · '+o.material.name;
  inst.castShadow=o.castShadow;inst.receiveShadow=o.receiveShadow;
  inst.instanceMatrix.setUsage(T.DynamicDrawUsage);
  batches.push({inst,sources});
 }
 function draw(parent:T.Group,hide:(o:T.Object3D)=>void){
  if(!world||!shown(world))return;
  for(const {sources,inst} of batches){
   let n=0,changed=inst.boundingSphere===null;
   for(const source of sources)if(shown(source)&&source.material===inst.material){
    source.updateWorldMatrix(true,false);
    const matrix=source.matrixWorld;
    // Cached furniture normally stays still. Only upload again after
    // animation, incident changes or a change to the list of visible parts.
    for(let j=0;j<16;j++)if(inst.instanceMatrix.array[n*16+j]!==Math.fround(matrix.elements[j])){
     inst.setMatrixAt(n,matrix);changed=true;break;
    }
    n++;hide(source);
   }
   if(!n)continue;
   if(changed||inst.count!==n){
    inst.count=n;inst.instanceMatrix.needsUpdate=true;inst.computeBoundingSphere();
   }
   parent.add(inst);
  }
 }
 return {draw,dispose:()=>batches.forEach(({inst})=>inst.dispose())};
}
