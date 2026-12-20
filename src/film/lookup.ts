import * as T from 'three';

// Vite fingerprints the bytes of each production asset separately. An updated
// lookup gets a new URL. Local edits retain normal development revalidation.
export async function assetResponse(url:URL,signal:AbortSignal){
 const r=await fetch(url,{signal,cache:import.meta.env.PROD?'force-cache':'default'});
 if(!r.ok)throw Error('Missing landscape texture: '+url.pathname);
 return r;
}
export async function lookup(url:URL,signal:AbortSignal){
 const blob=await (await assetResponse(url,signal)).blob();
 const bitmap=await createImageBitmap(blob,{colorSpaceConversion:'none',premultiplyAlpha:'none'});
 const tex=new T.Texture(bitmap);
 tex.name=url.pathname;tex.flipY=false;tex.needsUpdate=true;
 tex.addEventListener('dispose',()=>bitmap.close());
 return tex;
}
