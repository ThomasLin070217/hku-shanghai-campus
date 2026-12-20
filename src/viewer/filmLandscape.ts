import * as T from 'three';

import type {Sight} from './sight';
import {assetResponse,lookup} from '../film/lookup';
import {district} from '../film/district';
import {fitGlass} from '../film/glass';
import {turf} from '../film/blades';
import {horizon} from '../film/horizon';
import {nightLight} from '../film/lighting';

// Inverse of scripts/pack-sky.mjs. The file is a luminance reference
// and two chroma residuals, not an 8-bit display-referred sky.
async function skyTexture(url:URL,signal:AbortSignal){
 const res=await assetResponse(url,signal);
 if(!res.ok||!res.body)throw Error('Missing sky lookup');
 const body=res.body.pipeThrough(new DecompressionStream('gzip'));
 const packed=new Int16Array(await new Response(body).arrayBuffer());
 const width=1024,height=512,n=width*height;
 if(packed.length!==3*n)throw Error('Unexpected sky geometry');
 const rgba=new Uint16Array(n*4);
 const half=T.DataUtils.toHalfFloat;
 for(let y=0;y<height;y++){
  let g=0,r=0,b=0;
  for(let i=y*width;i<(y+1)*width;i++){
   r+=packed[i];g+=packed[i+n];b+=packed[i+2*n];
   rgba[4*i]=half(Math.max(0,(2**(g/96+r/64)-1)/32));
   rgba[4*i+1]=half((2**(g/96)-1)/32);
   rgba[4*i+2]=half(Math.max(0,(2**(g/96+b/64)-1)/32));
   rgba[4*i+3]=0x3c00;
  }
 }
 const result=new T.DataTexture(rgba,width,height,T.RGBAFormat,T.HalfFloatType);
 result.flipY=true;result.colorSpace=T.LinearSRGBColorSpace;
 result.minFilter=result.magFilter=T.LinearFilter;result.needsUpdate=true;
 return result;
}

// Only outside the playable perimeter. Never register the neighbouring buildings
// as game rooms or pass them through the opening's collision cutter.
export function filmLandscape(scene:T.Scene,sun:T.DirectionalLight,low:boolean,invalidate:()=>void){
 const layers=new T.Group();
 layers.name='Film district and sky';
 scene.add(layers);
 const dayMist=new T.Color(0xaabfd2),duskMist=new T.Color(0x384e77);
 const mist=new T.FogExp2(dayMist,.00105);
 scene.fog=mist;
 const hour=new T.Uniform(0);
 const bay=new T.Uniform<T.Texture|null>(null);
 const city=district(layers,hour,low,bay),lamps=nightLight(layers);
 const grass=turf(low?13500:65500);
 layers.add(grass.group);
 const centre=new T.Vector3(0,0,70);
 let sky:T.DataTexture|undefined,dome:T.Mesh|undefined,disposed=false;
 let bound:T.Group|undefined,time=0;
 let lights:((dusk:number)=>void)|undefined;
 const cloud=new URL('../../assets/render/sky.bin',import.meta.url);
 const load=new AbortController();
 void lookup(new URL('../../assets/render/bay-windows.png',import.meta.url),load.signal).then(texture=>{
  if(disposed){texture.dispose();return;}
  texture.wrapS=texture.wrapT=T.RepeatWrapping;texture.anisotropy=4;
  bay.value=texture;invalidate();
 }).catch(err=>{if(!disposed)console.warn('Using procedural facades',err);});
 void skyTexture(cloud,load.signal).then(texture=>{
  if(disposed){texture.dispose();return;}
  sky=texture;
  sky.mapping=T.EquirectangularReflectionMapping;
  scene.environment=sky;
  dome=horizon(sky,hour,mist);
  layers.add(dome);
  invalidate();
 }).catch(err=>{if(!disposed)console.warn('HDR unavailable, using the lighting probe',err);});
 function update(camera:T.Camera,dt:number,sight?:Sight){
  const campus=scene.children.find(c=>c.name==='HKU_Shanghai_Zhangjiang_Campus') as T.Group|undefined;
  layers.visible=!!campus?.visible;
  if(!layers.visible||!campus)return;
  // Allow the sealed sky, day/night transitions and prologue to drive the
  // same weather. Do not replace the incident fog or touch player controls.
  if(sky){
   scene.environment=sky;
   if(campus!==bound){lights=fitGlass(campus,sky,hour);bound=campus;}
  }
  const dusk=scene.fog!==mist&&sun.intensity>2.9;
  const night=dusk?.37:T.MathUtils.smoothstep(1-sun.intensity/3.62,.025,.97);
  hour.value=night;
  mist.color.copy(dayMist).lerp(duskMist,night);
  mist.density=.00105+.00024*night;
  if(scene.fog instanceof T.FogExp2&&scene.fog!==mist)mist.color.copy(scene.fog.color);
  time+=Math.min(dt,.1);
  if(dome)dome.visible=camera instanceof T.PerspectiveCamera;
  grass.group.visible=camera.position.distanceToSquared(centre)<60**2;
  if(grass.group.visible)grass.update(sight);
  lamps(night);city(night,time,sight);lights?.(night);
 }
 function dispose(){
  disposed=true;load.abort();
  layers.removeFromParent();
  const materials=new Set<T.Material>(),textures=new Set<T.Texture>(),geometry=new Set<T.BufferGeometry>();
  layers.traverse(o=>{
   if(o instanceof T.InstancedMesh)o.dispose();
   if(o instanceof T.Mesh||o instanceof T.Points||o instanceof T.Line){
    geometry.add(o.geometry);
    for(const m of Array.isArray(o.material)?o.material:[o.material])materials.add(m);
   }
  });
  layers.clear();
  for(const m of materials){
   for(const value of Object.values(m))if(value instanceof T.Texture)textures.add(value);
   m.dispose();
  }
  if(sky)textures.add(sky);
  if(bay.value)textures.add(bay.value);
  for(const t of textures)t.dispose();
  for(const g of geometry)g.dispose();
 }
 return {update,dispose};
}
