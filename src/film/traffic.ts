import * as T from 'three';
import type {Sight} from '../viewer/sight';
import {streets} from './blocks';
import {randomSource} from '../model/garden';

// Deterministic moving vehicles. East/west traffic crosses the intersections;
// north/south vehicles are parked or stay within the central block.
export function traffic(parent:T.Group){
 const {jichuang,fangchun,jidian,zuchongzhi,zhangdong}=streets;
 const random=randomSource(226);
 const paint=[0xe5e6e3,0x324357,0x8e969b,0xe4e3e4,0x242526,0x555c62,0x9c4839];
 const autos:{x:number;z:number;a:number;v:number;end:number;span:number;paint:number}[]=[];
 function car(x:number,z:number,a:number,v=0,end=0,span=0){
  autos.push({x,z,a,v,end,span,paint:paint[Math.floor(random()*paint.length)]});
 }
 for(const x of [jichuang,fangchun,zhangdong]){
  for(let j=-126;j<101;j+=7.8)if(random()>.52&&Math.abs(j)>14)car(x+(x===jichuang?-6.7:x===fangchun?7.5:10.8),j,0);
 }
 // Low-speed queues near the two signals turn the corner beyond the camera's view.
 for(const s of [-1,1]){
  for(const x of [fangchun,jichuang]){
   for(let k=0;k<3;k++)car(x-s*2.4,(s===1?96:-130)-k*8*s,s===1?0:Math.PI);
  }
  for(let x=-775;x<=700;x+=49)car(x+random()*15,zuchongzhi+s*4.6,s*Math.PI/2,s*11,800,1600);
  for(let x=-642;x<90;x+=70)car(x+random()*17,jidian+s*3,s*Math.PI/2,s*7.3,109,782);
  for(let z=-825;z<714;z+=28)car(662-z*.05-s*5,z,s===1?-.05:Math.PI-.05,0);
 }
 const body=new T.MeshStandardMaterial({roughness:.38,metalness:.32});
 const window=new T.MeshStandardMaterial({color:0x24313a,metalness:.5,roughness:.18});
 const head=new T.MeshBasicMaterial(),tail=new T.MeshBasicMaterial(),tire=new T.MeshStandardMaterial({color:0x171819});
 const pieces:[T.InstancedMesh,T.Matrix4][]=[];
 function part(m:T.Material,x:number,y:number,z:number,w:number,h:number,d:number){
  const batch=new T.InstancedMesh(new T.BoxGeometry(w,h,d),m,autos.length);
  batch.castShadow=false;batch.receiveShadow=true;batch.frustumCulled=false;

  pieces.push([batch,new T.Matrix4().makeTranslation(x,y,z)]);
  parent.add(batch);
 }
 part(body,0,.46,0,1.86,.76,4.62);
 part(window,0,1.09,-.19,1.76,.57,2.83);
 part(body,0,1.42,-.26,1.64,.098,2.32);
 for(const s of [-1,1]){
  part(head,s*.63,.55,2.32,.47,.2,.12);
  part(tail,s*.61,.61,-2.32,.54,.2,.12);
  part(tire,0,.16,1.4*s,1.89,.51,.52);
 }
 const transform=new T.Matrix4(),result=new T.Matrix4();
 const colours=autos.map(a=>new T.Color(a.paint));
 const bounds=new T.Box3(),half=new T.Vector3(2.65,1.66,2.65),centre=new T.Vector3();
 return (t:number,f:number,sight?:Sight)=>{
  head.color.setRGB(.8+f*6,.78+f*5,.69+f*3.8);
  tail.color.setRGB(.53+f*4,.025+f*.04,.013);
  let count=0;
  autos.forEach((a,i)=>{
   const x=a.v?a.end-T.MathUtils.euclideanModulo(a.end-a.x-t*a.v,a.span):a.x;
   const y=Math.abs(x)>605&&a.v===0?9.48:-.117;
   centre.set(x,y,a.z);
   bounds.min.subVectors(centre,half);bounds.max.addVectors(centre,half);
   if(sight&&!sight.sees(bounds))return;
   transform.makeRotationY(a.a).setPosition(x,y,a.z);
   for(const [mesh,offset] of pieces){
    mesh.setMatrixAt(count,result.multiplyMatrices(transform,offset));
    if(mesh.material===body)mesh.setColorAt(count,colours[i]);
   }
   count++;
  });
  for(const [mesh] of pieces){
   mesh.count=count;mesh.visible=count>0;mesh.instanceMatrix.needsUpdate=true;
   if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
  }
 };
}
