import * as T from 'three';
import type {PrimitiveTrace} from '../scene/authoring';

/** Visibility of an axis-aligned *solid* rectangle. All four projected
 * edges of a box must be strictly inside the shadow of one wall. Never
 * bridge a doorway, a glazed opening or gaps between separate walls. */
class Wall {
 private readonly xFace:boolean;
 private readonly plane:number;
 private readonly u0:number;
 private readonly u1:number;
 private readonly y0:number;
 private readonly y1:number;
 private forward=false;
 private left=0;
 private right=0;
 private bottom=0;
 private top=0;
 constructor(readonly mesh:T.Mesh,readonly box:T.Box3){
  const b=box;
  this.xFace=b.max.x-b.min.x<b.max.z-b.min.z;
  const axis=this.xFace?'x':'z',across=this.xFace?'z':'x';
  this.plane=(b.min[axis]+b.max[axis])*.5;
  this.u0=b.min[across]+.06;this.u1=b.max[across]-.06;
  this.y0=b.min.y+.06;this.y1=b.max.y-.06;
 }
 project(eye:T.Vector3){
  // The rays through the four edges are shared by every box in this frame.
  const dz=this.plane-(this.xFace?eye.x:eye.z);
  if(Math.abs(dz)<.35)return false;
  this.forward=dz>0;
  const u=this.xFace?eye.z:eye.x;
  this.left=(this.u0-u)/dz;this.right=(this.u1-u)/dz;
  this.bottom=(this.y0-eye.y)/dz;this.top=(this.y1-eye.y)/dz;
  return true;
 }
 blocks(b:T.Box3){
  const lo=(this.xFace?b.min.x:b.min.z)-this.plane;
  const hi=(this.xFace?b.max.x:b.max.z)-this.plane;
  if(this.forward?lo<=0:hi>=0)return false;
  // For each edge test the least favourable corner of the box. If even
  // one corner falls outside, preserve the entire object's silhouette.
  return (this.xFace?b.min.z:b.min.x)>=this.u0+this.left*(this.left>0?hi:lo)&&
         (this.xFace?b.max.z:b.max.x)<=this.u1+this.right*(this.right>0?lo:hi)&&
         b.min.y>=this.y0+this.bottom*(this.bottom>0?hi:lo)&&
         b.max.y<=this.y1+this.top*(this.top>0?lo:hi);
 }
}

export function shown(o:T.Object3D|null){
 for(;o;o=o.parent)if(!o.visible)return false;
 return true;
}

export class Sight {
 readonly eye=new T.Vector3();
 readonly frustum=new T.Frustum();
 readonly matrix=new T.Matrix4();
 private sun?:T.Frustum;
 private root?:T.Object3D;
 private walls:Wall[]=[];
 private active:Wall[]=[];
 private collect(root?:T.Object3D){
  this.root=root;this.walls=[];
  if(!root)return;
  root.updateWorldMatrix(true,true);
  root.traverse(o=>{
   if(!(o instanceof T.Mesh)||Array.isArray(o.material)||o.material.transparent)return;
   const parts=o.userData.authorParts as PrimitiveTrace[]|undefined;
   if(!parts)return;
   for(const part of parts){
    if(part.count!==36||!['Opaque_facade_backing','Recess_back','opening-b5-lobby-wall','opening-b5-end-wall'].includes(part.name))continue;
    // Ignore clipped primitives, whose stored bounds can span a cutout.
    if(!o.geometry.index)continue;
    const b=new T.Box3(new T.Vector3().fromArray(part.bounds),new T.Vector3().fromArray(part.bounds,3)).applyMatrix4(o.matrixWorld);
    const w=b.max.x-b.min.x,d=b.max.z-b.min.z;
    // A cut wall, a custom rotation or a thin mullion is not an occluder.
    if(Math.min(w,d)>.16||Math.max(w,d)<8||b.max.y-b.min.y<3)continue;
    if(!o.matrixWorld.elements.every((v,i)=>![0,1,2,4,5,6,8,9,10].includes(i)||Math.abs(v-Math.round(v))<1e-7))continue;
    this.walls.push(new Wall(o,b));
   }
  });
 }
 update(camera:T.Camera,root?:T.Object3D,sun?:T.DirectionalLight,refresh=true){
  if(root!==this.root)this.collect(root);
  camera.updateWorldMatrix(true,false);
  this.eye.setFromMatrixPosition(camera.matrixWorld);
  this.frustum.setFromProjectionMatrix(this.matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
  this.active.length=0;
  if(camera instanceof T.PerspectiveCamera)for(const wall of this.walls){
   if(!this.frustum.intersectsBox(wall.box)||!shown(wall.mesh))continue;
   const m=wall.mesh.material;
   if(!Array.isArray(m)&&m.visible&&!m.transparent&&m.depthWrite&&wall.project(this.eye))this.active.push(wall);
  }
  this.sun=undefined;
  if(sun?.castShadow){
   // The depth pass is amortised. Never move its projection between
   // refreshes: the old matrix belongs to the stored depth texture.
   if(refresh){
    sun.updateWorldMatrix(true,false);sun.target.updateWorldMatrix(true,false);
    sun.shadow.updateMatrices(sun);
   }
   this.sun=sun.shadow.getFrustum();
  }
 }
 sees(b:T.Box3){
  if(!this.frustum.intersectsBox(b))return false;
  for(const wall of this.active)if(wall.blocks(b))return false;
  return true;
 }
 casts(b:T.Box3){return this.sun?.intersectsBox(b)??false;}
}
