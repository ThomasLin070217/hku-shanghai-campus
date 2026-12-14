import {prepareModelTextures} from '../model/deferredTextures';
import {restoreGlassRenderState} from '../model/glazing';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import {Mesh,BufferAttribute,type BufferGeometry,type Object3D} from 'three';
import {floatNormalClone} from '../model/staticBuffers';
export async function exportGLB(root:Object3D){
  await prepareModelTextures(root);
  root.updateMatrixWorld(true);
  const meshes:Mesh[]=[];
  root.traverse(o=>{if(!(o instanceof Mesh))return;const a=o.geometry.getAttribute('normal');if(a instanceof BufferAttribute&&a.array instanceof Int8Array&&a.normalized)meshes.push(o);});
  const copies=new Map<BufferGeometry,BufferGeometry>();
  let target=root;
  if(meshes.length){
    target=root.clone(true);
    target.traverse(o=>{
      if(!(o instanceof Mesh))return;
      const a=o.geometry.getAttribute('normal');
      if(!(a instanceof BufferAttribute)||!(a.array instanceof Int8Array)||!a.normalized)return;
      let copy=copies.get(o.geometry);
      if(!copy){copy=floatNormalClone(o.geometry);copies.set(o.geometry,copy);}
      o.geometry=copy;
    });
    target.updateMatrixWorld(true);
  }
  try{
    const result=await new GLTFExporter().parseAsync(target,{binary:true,onlyVisible:true});
    if(!(result instanceof ArrayBuffer))throw new Error('GLB export did not produce a binary buffer');return result;
  }finally{for(const g of copies.values())g.dispose();}
}
export function reloadGLB(data:ArrayBuffer){return new GLTFLoader().parseAsync(data,'').then(g=>{restoreGlassRenderState(g.scene);return g;});}
export function download(data:Blob|string,name:string){
  const url=typeof data==='string'?data:URL.createObjectURL(data);const a=document.createElement('a');a.href=url;a.download=name;a.click();if(typeof data!=='string')setTimeout(()=>URL.revokeObjectURL(url),1000);
}
