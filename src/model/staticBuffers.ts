import * as T from 'three';

/** Static campus meshes never rewrite UVs or indices after construction. Share
 * byte-identical backing memory while retaining separate BufferAttributes (and
 * therefore independent WebGL ownership on disposal). Pack only exact axis-aligned
 * normals: the normalized signed-byte values decode to the very same vectors. */
export function packStaticBuffers(root:T.Object3D){
 const seen=new Set<T.BufferGeometry>();
 const pool=new Map<string,{bytes:Uint8Array;array:T.TypedArray}[]>();
 function intern(a:T.BufferAttribute){
  const x=a.array;if(!x.byteLength)return;
  const bytes=new Uint8Array(x.buffer,x.byteOffset,x.byteLength);
  let hash=2166136261;
  for(let i=0;i<bytes.length;i++)hash=Math.imul(hash^bytes[i],16777619);
  const key=x.constructor.name+':'+bytes.length+':'+hash;
  const options=pool.get(key);
  if(options){
   for(const y of options)if(bytes.every((n,i)=>n===y.bytes[i])){a.array=y.array;return;}
   options.push({bytes,array:x});
  }else pool.set(key,[{bytes,array:x}]);
 }
 function visit(o:T.Object3D){
  if(o.userData.dynamicGameplay)return;
  if(o instanceof T.Mesh&&!('isSkinnedMesh' in o)&&!('isInstancedMesh' in o)&&!seen.has(o.geometry)){
   const g=o.geometry;seen.add(g);
   const normal=g.getAttribute('normal');
   if(normal instanceof T.BufferAttribute&&normal.itemSize===3&&normal.array instanceof Float32Array&&normal.usage===T.StaticDrawUsage){
    if(normal.array.every(n=>n===0||n===1||n===-1)){
     const packed=new T.Int8BufferAttribute(Int8Array.from(normal.array,n=>n*127),3,true);
     g.setAttribute('normal',packed);intern(packed);
    }else intern(normal);
   }
   const uv=g.getAttribute('uv');
   if(uv instanceof T.BufferAttribute&&uv.usage===T.StaticDrawUsage)intern(uv);
   const index=g.getIndex();
   if(index&&index.usage===T.StaticDrawUsage)intern(index);
  }
  for(const child of o.children)visit(child);
 }
 visit(root);
}

/** CPU transforms need full-precision writable normals, and core glTF NORMAL
 * accessors must be floats. Normalize into a private copy for those paths. */
export function floatNormalClone(g:T.BufferGeometry){
 const copy=g.clone();
 const a=g.getAttribute('normal');
 if(a instanceof T.BufferAttribute&&a.array instanceof Int8Array&&a.normalized){
  const normals=new Float32Array(a.count*3);
  for(let i=0;i<a.count;i++){normals[3*i]=a.getX(i);normals[3*i+1]=a.getY(i);normals[3*i+2]=a.getZ(i);}
  copy.setAttribute('normal',new T.BufferAttribute(normals,3));
 }
 return copy;
}
