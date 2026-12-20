import * as T from 'three';
import {lawnGeometry} from '../model/lawn';
import {SOUTH_LAWN as lawn} from '../model/groundLayout';
import {projectGround} from '../model/groundFinishes';
import {lookup} from '../film/lookup';

/** Swap only during the player's draw. Keep the exact raised edge and
 * projected 1.4 m repeating normal map. The baked map replaces vertex RGB. */
export function bakedLawn(mesh:T.Mesh,invalidate:()=>void){
 const source=mesh.material;
 if(!(source instanceof T.MeshStandardMaterial)||typeof document==='undefined')return;
 const pending=new AbortController(),material=source.clone();
 let map:T.Texture|undefined;
 const proxy=new T.Mesh(lawnGeometry(false,true),material);
 proxy.receiveShadow=true;
 proxy.matrixAutoUpdate=false;proxy.matrix.copy(mesh.matrixWorld);
 projectGround(proxy);
 material.onBeforeCompile=function(shader,r){
  source.onBeforeCompile.call(this,shader,r);
  shader.uniforms.lawnField={value:map};
  shader.fragmentShader='uniform sampler2D lawnField;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
   #include <color_fragment>
   vec2 fieldUV=(vTurfXZ-vec2(-${lawn.halfWidth.toFixed(4)},${lawn.north.toFixed(4)}))/vec2(${(2*lawn.halfWidth).toFixed(4)},${(lawn.south-lawn.north).toFixed(4)});
   diffuseColor.rgb*=texture2D(lawnField,fieldUV).rgb*2.;
  `);
 };
 material.customProgramCacheKey=()=>source.customProgramCacheKey()+'-baked';
 void lookup(new URL('../../assets/render/lawn-light.png',import.meta.url),pending.signal).then(texture=>{
  if(pending.signal.aborted){texture.dispose();return;}
  texture.anisotropy=4;map=texture;invalidate();
 }).catch(e=>{if(!pending.signal.aborted)console.warn('Using authored lawn colours',e);});
 return {mesh,proxy,ready:()=>!!map,dispose(){
  pending.abort();map?.dispose();material.dispose();proxy.geometry.dispose();
 }};
}
