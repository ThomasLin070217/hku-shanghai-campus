import {createTurfBlades} from './turfBlades';
import {floatNormalClone} from '../model/staticBuffers';
import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';

/** Render-only substitutions. Keep the authored objects and transforms intact
 * for selection, collision, scene queries, exports and close-up transparency. */
export function createWalkDetail(scene:T.Scene,low=false){
 const turf=createTurfBlades(scene,low);
 let lawn:T.Object3D|undefined;
 let campus:T.Object3D|undefined;
 const proxies=new T.Group();
 const panes:T.Mesh[]=[],hidden:T.Object3D[]=[];
 const rooms:{object:T.Object3D;bounds:T.Box3}[]=[];
 const center=new T.Vector3(),eye=new T.Vector3();
 function clearCampus(){
  for(const mesh of proxies.children)(mesh as T.Mesh).geometry.dispose();
  proxies.clear();panes.length=rooms.length=0;campus=undefined;lawn=undefined;
 }
 function prepare(root:T.Object3D){
  campus=root;lawn=root.getObjectByName('South_lawn');
  const bands=new Map<string,T.Mesh[]>();
  root.updateWorldMatrix(true,true);
  const court=root.getObjectByName('U06_Curved_courtyard');
  if(court){
   new T.Box3().setFromObject(court).getCenter(center);
   for(const mesh of court.children){
    if(!(mesh instanceof T.Mesh)||!(mesh.geometry instanceof T.PlaneGeometry)||mesh.material.userData.surfaceRole!=='glass')continue;
    const p=mesh.getWorldPosition(new T.Vector3());
    // Small sectors keep far and near faces sorted separately across the pit.
    const key=mesh.material.id+'/'+Math.floor(Math.atan2(p.z-center.z,p.x-center.x)*6/Math.PI);
    if(!bands.has(key))bands.set(key,[]);
    bands.get(key)!.push(mesh);
   }
  }
  for(const group of bands.values()){
   if(group.length<2)continue;
   const pieces=group.map(m=>floatNormalClone(m.geometry).applyMatrix4(m.matrixWorld));
   const geometry=mergeGeometries(pieces);
   pieces.forEach(g=>g.dispose());
   if(!geometry)continue;
   proxies.add(new T.Mesh(geometry,group[0].material));
   panes.push(...group);
  }
  for(const name of ['Opening_b6_macbook','Opening_b6_office_supplies','Opening_b5_horizontal_frame']){
   const object=root.getObjectByName(name);
   if(object)rooms.push({object,bounds:new T.Box3().setFromObject(object)});
  }
 }
 function hide(object:T.Object3D){
  if(object.visible){object.visible=false;hidden.push(object);}
 }
 function begin(camera:T.Camera){
  const root=scene.children.find(o=>o.name==='HKU_Shanghai_Zhangjiang_Campus');
  if(campus!==root){clearCampus();if(root)prepare(root);}
  if(!root?.visible)return;
  camera.getWorldPosition(eye);
  if(lawn){let node:T.Object3D|null=lawn;while(node?.visible)node=node.parent;if(!node)turf.begin(eye);}
  if(panes.length&&eye.distanceToSquared(center)>32*32&&panes.every(p=>p.visible&&p.parent?.visible)){
   panes.forEach(hide);scene.add(proxies);
  }
  for(const {object,bounds} of rooms)if(bounds.distanceToPoint(eye)>52)hide(object);
 }
 function end(){
  turf.end();proxies.removeFromParent();
  for(const object of hidden)object.visible=true;
  hidden.length=0;
 }
 return {begin,end,dispose(){clearCampus();turf.dispose();}};
}
