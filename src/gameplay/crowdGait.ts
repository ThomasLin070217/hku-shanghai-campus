import * as T from 'three';
export const CROWD_CYCLE_METRES=1.12;
export function gaitPhase(phase:number,distance:number){return (phase+distance/CROWD_CYCLE_METRES)%1;}
export function gaitBlend(previous:number,speed:number,dt:number){
 return T.MathUtils.damp(previous,T.MathUtils.smoothstep(speed,.07,1.1),11,dt);
}
/** One byte per vertex and two floats per instance; retains the original draw batches. */
export function crowdJoint(mesh:T.Object3D){
 for(let n:T.Object3D|null=mesh;n;n=n.parent){
  if(n.name==='leg-left')return 1;
  if(n.name==='leg-right')return 2;
  if(n.name==='arm-left')return 3;
  if(n.name==='arm-right')return 4;
 }
 return 0;
}
const shaderCode=`
attribute float crowdJoint;
attribute float crowdUnit;
attribute vec2 crowdGait;
mat2 gaitRotation(float a) {
 float c=cos(a),s=sin(a);return mat2(c,s,-s,c);
}
float gaitSign(){return mod(crowdJoint,2.)>.5?1.:-1.;}
float gaitAngle(){
 if(crowdJoint<.5)return 0.;
 return cos(crowdGait.x*6.2831853)*gaitSign()*crowdGait.y*(crowdJoint<2.5?.51:-.31);
}
vec3 gaitPosition(vec3 p){
 if(crowdJoint<.5)return p;
 bool leg=crowdJoint<2.5;
 vec2 pivot=vec2(leg?crowdUnit:1.1*crowdUnit,leg?0.:.1*crowdUnit);
 float a=gaitAngle();
 p.yz=gaitRotation(a)*(p.yz-pivot)+pivot;
 if(leg){
  // Lower the stance leg as it rotates to keep one foot near the floor.
  p.y-=crowdUnit*(1.-cos(a));
  p.y+=max(0.,sin(crowdGait.x*6.2831853)*gaitSign())*.12*crowdUnit*crowdGait.y;
 }
 return p;
}
`;
export function installCrowdGait(material:T.Material){
 material.onBeforeCompile=shader=>{
  shader.vertexShader=shaderCode+shader.vertexShader
   .replace('#include <beginnormal_vertex>','#include <beginnormal_vertex>\nobjectNormal.yz=gaitRotation(gaitAngle())*objectNormal.yz;')
   .replace('#include <begin_vertex>','#include <begin_vertex>\ntransformed=gaitPosition(transformed);');
 };
 material.customProgramCacheKey=()=> 'crowd-articulated-gait-v1';
}
export function setCrowdGait(mesh:T.InstancedMesh,index:number,phase:number,blend:number){
 mesh.geometry.getAttribute('crowdGait').setXY(index,phase,blend);
}
