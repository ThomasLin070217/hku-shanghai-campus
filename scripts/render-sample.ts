import * as T from 'three';
import {prepareModelTextures} from '../src/model/deferredTextures';
import {LION} from '../src/model/lionParameters';
import {buildSite} from '../src/model/buildSite';
import {packStaticBuffers} from '../src/model/staticBuffers';
import {createSiteViewer} from '../src/viewer/siteViewer';

// Reference cameras, independent of the player's pose or campaign state.
const views:Record<string,[number,number,number,number,number,number]>={
 aerial:[-28,126,235,10,24,-32],
 lion:[-7.1,LION.groundY+3.97,LION.z+11.6,LION.x,LION.groundY+3.12,LION.z],
 bay:[0,5,82,-26,29,176],
 lawn:[-3,1.69,96,0,2.25,83],
 walk:[15,1.66,25,50,6,-6],
 sign:[-1.06,1.07,93.26,0,.67,91.04],
 dinner:[64.2,1.64,-67.7,73.2,1.9,-67.7],
};
type Cost={calls:number;triangles:number};
export async function setup(){
 const asset=buildSite(undefined,undefined,true);
 packStaticBuffers(asset.root);
 await prepareModelTextures(asset.root);
 const viewer=createSiteViewer(document.body),r=viewer.renderer;
 viewer.scene.add(asset.root);
 viewer.controls.enabled=false;
 const gl=r.getContext(),ext=gl.getExtension('WEBGL_debug_renderer_info');
 const info={gpu:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):'unknown',size:[gl.drawingBufferWidth,gl.drawingBufferHeight],views:Object.keys(views)};
 const camera=new T.PerspectiveCamera(72,16/9,.045,700);
 viewer.setActiveCamera(camera);
 const next=()=>new Promise<void>(resolve=>{
  function done(){viewer.callbacks.delete(done);resolve();}
  viewer.callbacks.add(done);
 });
 for(let i=0;!(viewer.scene.environment instanceof T.DataTexture)&&i<100;i++)await next();
 if(!(viewer.scene.environment instanceof T.DataTexture))throw Error('Sky failed to load');
 async function sample(name:string,n:number){
  const [x,y,z,tx,ty,tz]=views[name];
  camera.fov=name==='sign'?43:72;camera.updateProjectionMatrix();
  camera.position.set(x,y,z);camera.lookAt(tx,ty,tz);
  viewer.followSunShadow({x,y:y-1.65,z});
  for(let i=0;i<16;i++)await next();
  const frames:number[]=[],calls:number[]=[],triangles:number[]=[];
  const layers:Record<string,Cost>={};
  const sub=r.renderBufferDirect;
  let last=performance.now();
  for(let i=0;i<n;i++){
   camera.lookAt(tx,ty,tz);camera.rotateY(.11*Math.sin(2*Math.PI*i/n));
   await next();
   const now=performance.now(),p=viewer.perf();
   if(p.resolutionScale!==1)throw Error('Unexpected adaptive scale');
   frames.push(now-last);last=now;calls.push(p.calls);triangles.push(p.triangles);
  }
  // Instrument separately from timing. One full shadow cycle.
  r.renderBufferDirect=function(cam,sc,g,m,obj,gr){
   const counters=r.info.render,before=counters.triangles,c=counters.calls;
   sub.call(this,cam,sc,g,m,obj,gr);
   const path:string[]=[];
   for(let node:T.Object3D|null=obj;node&&node!==viewer.scene;node=node.parent)if(node.name)path.unshift(node.name);
   const layer=(cam===camera?'view':'depth')+' '+path.slice(1,4).join('/')+' '+(m.name||obj.name||g.type);
   const item=layers[layer]??={calls:0,triangles:0};
   item.calls+=counters.calls-c;item.triangles+=counters.triangles-before;
  };
  camera.lookAt(tx,ty,tz);
  for(let i=0;i<4;i++)await next();
  r.renderBufferDirect=sub;
  const image=r.domElement.toDataURL();
  // Wait for GPU completion separately: a one-pixel read flushes queued
  // drawing. This includes readback overhead and is not the frame rate.
  const syncMs:number[]=[],pixel=new Uint8Array(4);
  let start=0;
  const stamp=()=>{start=performance.now();};
  viewer.beforeRender.add(stamp);
  for(let i=0;i<28;i++){
   await next();
   gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
   if(i>=4)syncMs.push(performance.now()-start);
  }
  viewer.beforeRender.delete(stamp);
  const mean=(a:number[])=>a.reduce((a,b)=>a+b,0)/a.length;
  const sorted=frames.slice().sort((a,b)=>a-b);
  const metrics={calls:mean(calls),triangles:mean(triangles),fps:+(1000/mean(frames)).toFixed(1),syncMs:+mean(syncMs).toFixed(2),p95:+sorted[Math.ceil(.95*n)-1].toFixed(2)};
  return {image,metrics,frames,syncMs,layers};
 }
 return {info,sample};
}
