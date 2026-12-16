import * as T from 'three';
import type {PrimitiveTrace} from '../scene/authoring';

// Read authored centres once, including the parts packed into merged meshes.
// One batch for ground spill and one for depth-tested camera-facing halos.
export function pathLighting(scene:T.Scene,root:T.Group){
 const fixtures:T.Vector3[]=[];
 const levels=new Map<T.MeshStandardMaterial,number>();
 scene.traverse(mesh=>{
  if(!(mesh instanceof T.Mesh))return;
  for(const m of Array.isArray(mesh.material)?mesh.material:[mesh.material]){
   if(!(m instanceof T.MeshStandardMaterial))continue;
   if(m.name==='Night_recess_ceiling_light')levels.set(m,m.emissiveIntensity);
   if(m.name!=='Night_warm lamps')continue;
   levels.set(m,m.emissiveIntensity);
   mesh.updateWorldMatrix(true,false);
   for(const part of (mesh.userData.authorParts??[]) as PrimitiveTrace[]){
    if(!['Walk_light_lamp','Monument_lamp_lens','Landscape_uplight_lens','Entrance_flush_ground_light'].includes(part.name))continue;
    const pos=new T.Vector3().fromArray(part.bounds).lerp(new T.Vector3().fromArray(part.bounds,3),.5);
    fixtures.push(pos.applyMatrix4(mesh.matrixWorld));
   }
  }
 });
 const fade={value:0};
 const batches:T.InstancedMesh[]=[];
 if(fixtures.length)for(const halo of [false,true]){
  const material=new T.ShaderMaterial({
   transparent:true,depthWrite:false,blending:T.AdditiveBlending,uniforms:{fade},
   vertexShader:`
    varying vec2 q;
    void main(){
     q=uv*2.-1.;
     vec4 centre=modelViewMatrix*instanceMatrix[3];
     ${halo?'centre.xy+=position.xy*instanceMatrix[0].x;':'centre+=modelViewMatrix*vec4(position.x,0.,-position.y,0.)*instanceMatrix[0].x;'}
     gl_Position=projectionMatrix*centre;
    }`,
   fragmentShader:`
    uniform float fade;
    varying vec2 q;
    void main(){
     float r=dot(q,q);
     float light=${halo?'0.34*exp(-5.*r)+0.66*exp(-62.*r)':'0.32*exp(-3.8*r)'};
     gl_FragColor=vec4(1.,.70,.34,fade*light*(1.-smoothstep(.65,1.,r)));
     #include <colorspace_fragment>
    }`
  });
  const batch=new T.InstancedMesh(new T.PlaneGeometry(),material,fixtures.length);
  batch.name=halo?'Campus lamp halos':'Campus lamp pools';
  fixtures.forEach(({x,y,z},i)=>{
   const size=halo?(y>1?2.6:.48):(y>1?13:1.25);
   batch.setMatrixAt(i,new T.Matrix4().makeScale(size,size,size).setPosition(x,halo?y-.045:.104,z));
  });
  // Prime the shader under the loading screen rather than on first seal.
  batch.onAfterRender=()=>{if(!fade.value)batch.visible=false;};
  batch.renderOrder=2;root.add(batch);batches.push(batch);
 }
 function update(dark:number){
  if(dark===fade.value)return;
  fade.value=dark;
  for(const b of batches)b.visible=dark>0;
  for(const [m,day] of levels)m.emissiveIntensity=T.MathUtils.lerp(day,m.name==='Night_warm lamps'?2.5:.48,dark);
 }
 return {update,dispose(){update(0);for(const b of batches){b.geometry.dispose();(b.material as T.Material).dispose();b.dispose();}}};
}
