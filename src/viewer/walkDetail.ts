import {SPORTS_DOOR} from '../model/sportsDoor';
import {floatNormalClone} from '../model/staticBuffers';
import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {shown,type Sight} from './sight';
import {bakedLawn} from './bakedLawn';
import {plantDetail} from './plantDetail';
import {roomBatches} from './roomBatches';

type Batch={sources:T.Mesh[];proxy:T.Mesh;bounds:T.Box3;near:number;far:number};
type Plant=NonNullable<ReturnType<typeof plantDetail>>;

/** Borrow the proxies only for the player's draw. Selection, collision, scene
 * queries, exports and the editor always see the authored scene graph. */
export function createWalkDetail(scene:T.Scene,invalidate=()=>{}){
 let campus:T.Object3D|undefined,lawn:ReturnType<typeof bakedLawn>,furniture:ReturnType<typeof roomBatches>|undefined;
 const proxies=new T.Group(),hidden:T.Object3D[]=[],batches:Batch[]=[],plants:Plant[]=[],swaps:Plant[]=[];
 const rooms:{object:T.Object3D;bounds:T.Box3;limit:number}[]=[];
 const staticMeshes:{mesh:T.Mesh;box:T.Box3;limit:number}[]=[];
 const center=new T.Vector3(),eye=new T.Vector3();
 function dispose(){
  end();lawn?.dispose();lawn=undefined;furniture?.dispose();furniture=undefined;
  for(const batch of batches)batch.proxy.geometry.dispose();
  for(const plant of plants)plant.reduced.dispose();
  staticMeshes.length=batches.length=plants.length=rooms.length=0;campus=undefined;
 }
 function batch(sources:T.Mesh[],near=0,far=Infinity){
  if(sources.length<2||Array.isArray(sources[0].material))return;
  const indexed=sources.every(m=>m.geometry.index);
  const pieces=sources.map(m=>{
   const g=floatNormalClone(m.geometry).applyMatrix4(m.matrixWorld);
   if(indexed||!g.index)return g;
   const flat=g.toNonIndexed();g.dispose();return flat;
  });
  const geometry=mergeGeometries(pieces);
  pieces.forEach(g=>g.dispose());
  if(!geometry)return;
  const proxy=new T.Mesh(geometry,sources[0].material);
  proxy.name='Walk · '+sources[0].material.name;
  proxy.receiveShadow=sources[0].receiveShadow;proxy.castShadow=sources[0].castShadow;
  geometry.computeBoundingBox();
  batches.push({proxy,sources,bounds:geometry.boundingBox!,near,far});
 }
 function prepare(root:T.Object3D){
  campus=root;
  root.updateWorldMatrix(true,true);
  const ground=root.getObjectByName('South_lawn');
  if(ground instanceof T.Mesh)lawn=bakedLawn(ground,invalidate);
  furniture=roomBatches(root);
  for(const name of ['U06_Curved_courtyard','Oculus_glass_guard']){
   const court=root.getObjectByName(name);
   if(!court)continue;
   const bands=new Map<string,T.Mesh[]>();
   new T.Box3().setFromObject(court).getCenter(center);
   for(const mesh of court.children){
    if(!(mesh instanceof T.Mesh)||!(mesh.geometry instanceof T.PlaneGeometry)||mesh.material.userData.surfaceRole!=='glass')continue;
    const p=mesh.getWorldPosition(new T.Vector3());
    const sector=Math.floor(Math.atan2(p.z-center.z,p.x-center.x)*6/Math.PI);
    const key=mesh.material.id+'/'+sector;
    if(!bands.has(key))bands.set(key,[]);
    bands.get(key)!.push(mesh);
   }
   for(const group of bands.values())batch(group,32);
  }
  // The same recess palette is constructed separately for each elevation.
  // Only combine distant panes that face the same way. Sorting adjacent
  // facades as a single draw puts sky reflections over the wrong corners.
  const buildings=root.getObjectByName('Buildings');
  const normal=new T.Vector3();
  for(const building of buildings?.children??[]){
   const groups=new Map<string,T.Mesh[]>();
   for(const section of building.children){
    if(!/^(01_MainBody|02_Glass|03_Columns|04_FloorBands)/.test(section.name))continue;
    section.traverse(o=>{
     if(!(o instanceof T.Mesh)||Array.isArray(o.material))return;
     const m=o.material,scenic=o.parent?.name==='Scenic_depth_PROVISIONAL';
     if(m.map||m.transparent&&m.userData.surfaceRole!=='glass')return;
     if(!scenic&&!/^(Glazing_|Opaque structural core|Mullion aluminium|Opaque facade backing|Silver facade fins|Warm silver aluminium|Slender anodised mullions)/.test(m.name))return;
     const facing=m.transparent?normal.fromBufferAttribute(o.geometry.attributes.normal,0)
      .transformDirection(o.matrixWorld).toArray().map(v=>Math.round(v*1000)).join(','):'';
     const key=scenic?[m.name,m.color?.getHex(),m.emissive?.getHex(),m.roughness,m.metalness,o.castShadow,o.receiveShadow].join('/'):
      [m.id,o.castShadow,o.receiveShadow,facing].join('/');
     if(!groups.has(key))groups.set(key,[]);
     groups.get(key)!.push(o);
    });
   }
   for(const group of groups.values()){
    const detail=!Array.isArray(group[0].material)&&/Scenic_seat|Opaque_recess_shadow_panel/.test(group[0].material.name);
    const pane=!Array.isArray(group[0].material)&&group[0].material.transparent;
    batch(group,pane?22:0,detail?65:Infinity);
   }
  }
  function visit(o:T.Object3D){
   // Moving doors and lifts do not have fixed world-space bounds.
   if(o.userData.dynamicGameplay||o.name===SPORTS_DOOR.name||o.name==='B04_room_shell'||o===ground)return;
   if(o instanceof T.Mesh&&!(o instanceof T.InstancedMesh)&&!(o instanceof T.SkinnedMesh)&&!Array.isArray(o.material)){
    const plant=plantDetail(o);
    if(plant)plants.push(plant);
    else if(o.parent?.name!=='Scenic_depth_PROVISIONAL'&&o.parent?.name!=='U06_Curved_courtyard'){
     const g=o.geometry;
     if(!g.boundingBox)g.computeBoundingBox();
     const box=g.boundingBox.clone().applyMatrix4(o.matrixWorld);
     const limit=/^(Pink bloom|Flower centre|Floral stem)/.test(o.material.name)?42:Infinity;
     staticMeshes.push({mesh:o,box,limit});
    }
   }
   for(const child of o.children)visit(child);
  }
  visit(root);
  for(const name of ['Opening_b6_hall','B04_principal_office','B04_5f_dressing','B04_lobby_devices','Opening_b5_horizontal_frame','B04_keyboard_lounge']){
   const object=root.getObjectByName(name);
   if(object)rooms.push({object,bounds:new T.Box3().setFromObject(object),limit:52});
  }
 }
 function hide(object:T.Object3D){
  if(object.visible){object.visible=false;hidden.push(object);}
 }
 function begin(camera:T.Camera,sight?:Sight){
  const root=scene.children.find(o=>o.name==='HKU_Shanghai_Zhangjiang_Campus');
  if(campus!==root){dispose();if(root)prepare(root);}
  if(!root?.visible)return;
  camera.getWorldPosition(eye);
  for(const {object,bounds,limit} of rooms)if(bounds.distanceToPoint(eye)>limit)hide(object);
  for(const {sources,proxy,bounds,near,far} of batches){
   const d=bounds.distanceToPoint(eye);
   if(d<near||!sources.every(shown))continue;
   sources.forEach(hide);
   if(d<=far&&(!sight||sight.sees(bounds)||(proxy.castShadow&&sight.casts(bounds))))proxies.add(proxy);
  }
  if(sight){
   for(const {mesh,box,limit} of staticMeshes){
    if(!mesh.visible)continue;
    if((limit!==Infinity&&box.distanceToPoint(eye)>limit)||(!sight.sees(box)&&!(mesh.castShadow&&sight.casts(box))))hide(mesh);
   }
   for(const p of plants)if(shown(p.mesh)){
    if(!p.update(sight))hide(p.mesh);
    else{swaps.push(p);p.mesh.geometry=p.reduced;}
   }
   if(lawn?.ready()&&shown(lawn.mesh)){
    hide(lawn.mesh);proxies.add(lawn.proxy);
   }
   furniture?.draw(proxies,hide);
  }
  if(proxies.children.length)scene.add(proxies);
 }
 function end(){
  proxies.removeFromParent();proxies.clear();
  for(const p of swaps)p.mesh.geometry=p.original;
  swaps.length=0;
  for(const object of hidden)object.visible=true;
  hidden.length=0;
 }
 return {begin,end,dispose};
}
