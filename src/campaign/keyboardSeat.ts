import * as T from 'three';
import {B4_LOUNGE} from '../opening/b4Layout';
import {OPENING} from '../opening/spatialLayout';

// Borrow the actual stool, preserving the exact socket or stair pose (including
// the inset of a recovered letter). The cap's local +Z is the seat normal.
export function borrowStool(cap:T.Group){
 const parent=cap.parent!;
 const start=cap.position.clone(),rotation=cap.rotation.clone();
 const floor=OPENING.b4.floor;
 const point=parent.getWorldPosition(new T.Vector3());
 point.x=B4_LOUNGE.origin[0];point.z=B4_LOUNGE.plinth.z0-.55;
 point.y=floor+.522;
 const end=parent.worldToLocal(point.clone());
 const upright=new T.Quaternion().setFromEuler(new T.Euler(-Math.PI/2,0,0));
 const original=cap.quaternion.clone();
 const eye=point.clone();eye.y=floor+1.19;
 const reduced=typeof matchMedia!=='undefined'&&matchMedia('(prefers-reduced-motion: reduce)').matches;
 let t=0,seated=false,returning=false;
 function restore(){
  cap.position.copy(start);cap.rotation.copy(rotation);cap.updateWorldMatrix(false,true);
 }
 function update(dt:number){
  t=T.MathUtils.clamp(t+(returning?-1:1)*(reduced?1:dt/.66),0,1);
  if(returning&&t===0){restore();return true;}
  const k=t*t*(3-2*t);
  cap.position.lerpVectors(start,end,k);
  cap.position.z+=.42*Math.sin(Math.PI*k);
  cap.position.y+=.39*Math.sin(Math.PI*k);
  cap.quaternion.slerpQuaternions(original,upright,k);
  cap.updateWorldMatrix(false,true);
  return false;
 }
 return {eye,update,restore,label:String(cap.userData.label),
  get ready(){return t===1&&!returning;},get seated(){return seated;},
  sit(){if(this.ready)seated=!seated;},
  putBack(){seated=false;returning=true;}
 };
}
