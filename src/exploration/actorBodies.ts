import {EXPLORATION as C} from './config';

/** Dynamic gameplay cylinders, not Three meshes or static navigation obstacles. */
export const STUDENT_BODY={radius:.30,height:1.72} as const;
export const ROBOT_BODY={radius:.28,height:1.68} as const;
export interface ActorBody {
 id:string;x:number;y:number;z:number;radius:number;height:number;visible:boolean;
}
export interface Feet {x:number;y:number;z:number}

/** Test one small horizontal step at the proposed feet height. If a scripted
 * spawn or a moving actor already intersects us, allow moving out of it. */
export function cylinderBlocksStep(from:Feet,x:number,y:number,z:number,radius:number,height:number,other:Feet,otherRadius:number,otherHeight:number):boolean {
 if(y+height<=other.y+.015||y>=other.y+otherHeight-.015)return false;
 const r=radius+otherRadius,dx=x-other.x,dz=z-other.z;
 if(Math.abs(dx)>=r||Math.abs(dz)>=r)return false;
 const after=dx*dx+dz*dz;
 if(after>=r*r)return false;
 const oldX=from.x-other.x,oldZ=from.z-other.z;
 return after<=oldX*oldX+oldZ*oldZ+1e-9;
}

/** Guest animation can wait if the player is in the way. Pathfinders and floor
 * queries never see these transient bodies, so an occupied door isn't a wall. */
export function guestCanStep(from:Feet,x:number,y:number,z:number,scale:number,player?:Feet):boolean{
 return !player||!cylinderBlocksStep(from,x,y,z,STUDENT_BODY.radius*scale,STUDENT_BODY.height*scale,player,C.radius,C.height);
}

export function createActorBodies(){
 const groups=new Set<ActorBody[]>();
 return {
  add(count:number,id:(i:number)=>string){
   const bodies=Array.from({length:count},(_,i):ActorBody=>({id:id(i),x:0,y:0,z:0,radius:0,height:0,visible:false}));
   groups.add(bodies);
   return {bodies,remove:()=>{groups.delete(bodies);}};
  },
  hit(from:Feet,x:number,y:number,z:number,radius:number=C.radius,height:number=C.height):ActorBody|null {
   if(x===from.x&&z===from.z)return null;
   for(const bodies of groups)for(const other of bodies){
    if(other.visible&&cylinderBlocksStep(from,x,y,z,radius,height,other,other.radius,other.height))return other;
   }
   return null;
  },
  snapshot(){return [...groups].flat().filter(body=>body.visible).map(body=>({...body}));},
  clear(){groups.clear();},
 };
}
export type ActorBodyGroup=ReturnType<ReturnType<typeof createActorBodies>['add']>;
