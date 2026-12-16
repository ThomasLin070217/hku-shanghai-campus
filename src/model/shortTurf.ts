import * as T from 'three';
import {deferredTexture} from './deferredTextures';

const colorURL=new URL('../../assets/turf/lawn-color.webp',import.meta.url);
const normalURL=new URL('../../assets/turf/lawn-normal.webp',import.meta.url);
type BitmapPixels={data:Uint8Array;width:number;height:number};
const images=new Map<string,Promise<BitmapPixels>>();
async function decode(url:URL):Promise<BitmapPixels>{
 if(typeof document==='undefined'){
  const fsName='node:fs/promises',canvasName='@napi-rs/canvas';
  const fs=await import(/* @vite-ignore */ fsName),canvas=await import(/* @vite-ignore */ canvasName);
  const im=await canvas.loadImage(await fs.readFile(url)),surface=canvas.createCanvas(im.width,im.height),ctx=surface.getContext('2d');ctx.drawImage(im,0,0);
  return {data:new Uint8Array(ctx.getImageData(0,0,im.width,im.height).data),width:im.width,height:im.height};
 }
 const r=await fetch(url,{signal:AbortSignal.timeout(20000)});if(!r.ok)throw new Error('Campus turf texture HTTP '+r.status);
 const bitmap=await createImageBitmap(await r.blob(),{colorSpaceConversion:'none',premultiplyAlpha:'none'});
 try{
  const c=document.createElement('canvas');c.width=bitmap.width;c.height=bitmap.height;const ctx=c.getContext('2d')!;
  ctx.drawImage(bitmap,0,0);return {data:new Uint8Array(ctx.getImageData(0,0,c.width,c.height).data),width:c.width,height:c.height};
 }finally{bitmap.close();}
}
function texture(url:URL,name:string,initial:number[],space:T.ColorSpace){
 const tex=deferredTexture(()=>{
  const key=url.href;if(!images.has(key))images.set(key,decode(url).catch(e=>{images.delete(key);throw e;}));return images.get(key)!;
 });
 tex.image={data:new Uint8Array(initial),width:1,height:1};
 tex.name=name;tex.colorSpace=space;tex.flipY=true;tex.wrapS=tex.wrapT=T.RepeatWrapping;
 tex.generateMipmaps=true;tex.minFilter=T.LinearMipmapLinearFilter;tex.magFilter=T.LinearFilter;tex.anisotropy=8;
 return tex;
}
export function shortTurfMaterial(){
 const m=new T.MeshStandardMaterial({
  name:'South lawn turf',
  map:texture(colorURL,'Campus_turf',[95,122,51,255],T.SRGBColorSpace),
  normalMap:texture(normalURL,'Campus_turf_NormalGL',[128,128,255,255],T.NoColorSpace),
  normalScale:new T.Vector2(.42,.42),metalness:0,roughness:.96,
 });
 // The tile represents a real 1.4 m footprint. Long, low contrast mown bands
 // and irregular multi-metre patches use world space, not the repeating leaf UVs.
 m.userData={keepColor:true,groundUV:[1.4,1.4,0,0],source:'ambientCG Grass005 CC0 / campus IMG_4462'};
 m.onBeforeCompile=(shader)=>{
  shader.vertexShader='varying vec2 vTurfXZ;\n'+shader.vertexShader;
  shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n vTurfXZ = (modelMatrix * vec4(transformed, 1.0)).xz;');
  shader.fragmentShader=`varying vec2 vTurfXZ;
  float turfHash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
  float turfPatch(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(turfHash(i),turfHash(i+vec2(1.,0.)),f.x),mix(turfHash(i+vec2(0.,1.)),turfHash(i+1.),f.x),f.y);}
  `+shader.fragmentShader;
  shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
  float turfVariation=turfPatch(vTurfXZ*.22)*.22+turfPatch(vTurfXZ*.69)*.07;
  float stripe=sin(dot(vTurfXZ,vec2(.39,1.83))+.36*sin(vTurfXZ.x*.15))*.031;
  diffuseColor.rgb*=.95+turfVariation+stripe;`);
 };
 m.customProgramCacheKey=()=> 'campus-short-turf-v1';
 return m;
}
