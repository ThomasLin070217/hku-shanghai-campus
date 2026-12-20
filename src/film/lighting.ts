import * as T from 'three';
import {BUILDINGS} from '../model/campusParameters';
import {streets} from './blocks';

// Only scenic light proxies. Opaque materials still receive the physical sun and sky.
export function nightLight(scene:T.Object3D){
 const root=new T.Group();scene.add(root);
 const runs:T.Matrix4[]=[],points:T.Matrix4[]=[],dots:T.Matrix4[]=[];
 const m4=(x:number,y:number,z:number,w:number,h:number,d:number)=>new T.Matrix4().makeScale(w,h,d).setPosition(x,y,z);
 for(const b of BUILDINGS){
  const {x,z,width:w,height:h,depth:d}=b;
  if(b.kind==='auditorium')continue;
  const start=b.kind==='bandTower'?9.24:4.72;
  for(const s of [-1,1]){
   for(let i=0;i<=b.bays;i++){
    const dx=w*(i/b.bays-.5);
    const front=z+s*(d/2+.654);
    if(b.kind==='frameTower'&&Math.abs(dx-(b.id==='B01'?-1:1)*w*.23)<w*.21)continue;
    runs.push(m4(x+dx,(h+start)/2,front,.095,h-start,.116));
   }
   const depthBays=Math.round(d/2.4);
   for(let j=0;j<=depthBays;j++){
    const rz=d*(j/depthBays-.5);
    if(b.kind==='bandTower'&&Math.abs(rz)<5.25)continue;
    runs.push(m4(x+s*(w/2+.61),(h+start)/2,z+rz,.122,h-start,.096));
   }
   if(b.kind==='bandTower'){
    for(const y of [9.18,22.68,31.68,45.18,54.18,66.31]){
     runs.push(m4(x,y,z+s*(d*.5+.66),w,.17,.14));
     for(const end of [-1,1])runs.push(m4(x+s*(w*.5+.68),y,z+end*(d*.25+2.45),.1,.16,d*.5-5.1));
    }
   }
   if(b.kind==='frameTower'){
    const centre=h*(b.id==='B01'?.65:.40);
    const cx=x+(b.id==='B01'?-1:1)*w*.23;
    for(const k of [-1,1]){
     runs.push(m4(cx+w*.19*k,centre,z+s*(d/2+2.83),.26,h*.56,.13));
     runs.push(m4(cx,centre+h*.28*k,z+s*(d/2+2.83),w*.38,.26,.13));
    }
   }
   runs.push(m4(x,h-.1,z+s*(d/2+.65),w,.094,.05));
   runs.push(m4(x+s*(w/2+.625),h-.1,z,.07,.094,d));
   for(let i=-2;i<=2;i++)points.push(m4(x+w*.2*i,.103,z+s*(d/2+2.8),20,1,9));
  }
 }
 const {jichuang,fangchun,zhangdong,jidian,zuchongzhi}=streets;
 for(let j=-594;j<=594;j+=27){
  for(const s of [-1,1]){
   for(const x of [jichuang,fangchun,zhangdong]){
    if(x===jichuang&&j<zuchongzhi||j>490)continue;
    points.push(m4(x+s*4.6,-.055,j,23,1,53));
   }
   for(const z of [zuchongzhi,jidian]){
    if(z===jidian&&j>fangchun)continue;
    points.push(m4(j,-.056,z+s*5.6,52,1,24));
   }
   if(Math.abs(j)<90)points.push(m4(j,.113,s>0?98:-47.6,38,1,12),m4(94*s,.08,j,12,1,38));
  }
  if(j<106)dots.push(m4(j,8.5,jidian-6.62,.53,.2,1.3));
 }
 const linear=new T.MeshBasicMaterial({color:0xffffff});
 const pin=new T.MeshBasicMaterial({color:0xffc451});
 const glow=new T.ShaderMaterial({
  transparent:true,depthWrite:false,blending:T.AdditiveBlending,
  uniforms:{power:{value:0}},
  vertexShader:'varying vec2 xy;void main(){xy=uv*2.-1.;gl_Position=projectionMatrix*viewMatrix*modelMatrix*instanceMatrix*vec4(position,1.);}',
  fragmentShader:'varying vec2 xy;uniform float power;void main(){float r=dot(xy,xy);gl_FragColor=vec4(vec3(1.,.59,.305)*max(exp(-4.6*r)-.01,0.)*power,1.);}'
 });
 for(const [geo,m,arr] of [[new T.BoxGeometry(),linear,runs],[new T.BoxGeometry(),pin,dots],[new T.PlaneGeometry().rotateX(-Math.PI/2),glow,points]] as const){
  const inst=new T.InstancedMesh(geo,m,arr.length);
  arr.forEach((a,i)=>inst.setMatrixAt(i,a));root.add(inst);
 }
 linear.transparent=true;linear.depthWrite=false;
 return (t:number)=>{
  const f=T.MathUtils.smoothstep(t,.27,.92);
  root.visible=f>0;linear.opacity=f*.86;
  linear.color.setRGB(.61,.74,1.2);pin.color.setRGB(f*5.1,f*3.1,f*1.5);
  glow.uniforms.power.value=f*.244;
 };
}
