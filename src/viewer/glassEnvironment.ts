import * as T from 'three';
/** One local, low-resolution reflection probe of the actual scene per lighting/build change.
 * No per-frame cube render, no external HDR asset. Reflections are approximate, not planar mirrors. */
export function createGlassEnvironment(renderer:T.WebGLRenderer,scene:T.Scene){
 let lastRoot:T.Object3D|undefined,lastNight:boolean|undefined,target:T.WebGLRenderTarget|undefined;
 let lastMaterials=new Set<T.MeshStandardMaterial>();
 const pmrem=new T.PMREMGenerator(renderer);
 function refresh(root:T.Object3D,night:boolean){
  if(renderer.getContext().isContextLost()||root===lastRoot&&night===lastNight)return;
  const materials=new Set<T.MeshStandardMaterial>(),hidden:{object:T.Mesh;visible:boolean}[]=[];
  scene.traverse(o=>{if(!(o instanceof T.Mesh))return;const ms=Array.isArray(o.material)?o.material:[o.material];if(ms.some(m=>m.userData.surfaceRole==='glass')){hidden.push({object:o,visible:o.visible});o.visible=false;}});
  root.traverse(o=>{if(o instanceof T.Mesh)for(const m of Array.isArray(o.material)?o.material:[o.material])if(m instanceof T.MeshStandardMaterial&&m.userData.surfaceRole==='glass')materials.add(m);});
  const cube=new T.WebGLCubeRenderTarget(128,{type:T.HalfFloatType}),camera=new T.CubeCamera(.2,500,cube);camera.position.set(0,8,0);
  // Six views of one instant share the same light-space depth map. Refresh it
  // on the first face and restore normal shadow updates even if a face fails.
  const shadows=renderer.shadowMap,auto=shadows.autoUpdate,dirty=shadows.needsUpdate;
  try{
   shadows.autoUpdate=false;
   shadows.needsUpdate=auto||dirty;
   camera.update(renderer,scene);
   const next=pmrem.fromCubemap(cube.texture);
   for(const m of lastMaterials)if(!materials.has(m)&&m.envMap===target?.texture){m.envMap=null;m.needsUpdate=true;}
   for(const m of materials){m.envMap=next.texture;m.needsUpdate=true;}
   target?.dispose();target=next;lastRoot=root;lastNight=night;lastMaterials=materials;
  }finally{
   shadows.autoUpdate=auto;shadows.needsUpdate=dirty;
   hidden.forEach(({object,visible})=>object.visible=visible);cube.dispose();
  }
 }
 return {refresh,invalidate(){lastRoot=undefined;lastNight=undefined;},dispose(){for(const m of lastMaterials)if(m.envMap===target?.texture)m.envMap=null;lastMaterials.clear();target?.dispose();target=undefined;lastRoot=undefined;lastNight=undefined;pmrem.dispose();}};
}
