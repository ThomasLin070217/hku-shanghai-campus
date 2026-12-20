import {nearBlocks,heightOf} from './blocks';
import * as T from 'three';
import {BUILDINGS} from '../model/campusParameters';

const projected=nearBlocks.filter(b=>b.style==='chip'||(b.style==='bay'&&b.floors>8));
const count=BUILDINGS.length+projected.length;
const skyline=/*glsl*/`
uniform sampler2D sunSky;
uniform float twilight;
uniform float glassStrength;
uniform vec3 low[${count}];
uniform vec3 high[${count}];
varying vec3 wall;
varying vec3 face;


float randomCell(vec2 c){
 vec3 b=fract(c.xyx*vec3(.1031,.1030,.0973));
 b+=dot(b,b.yzx+33.33);
 return fract((b.x+b.y)*b.z);
}
vec3 reflectSite(vec3 point,vec3 ray){
 float d=1100.;
 vec3 hit=vec3(0.);
 vec3 dir=1./(ray+vec3(.00001));
 // Intersection against the calibrated building envelopes. Skip the wall we are on.
 for(int i=0;i<${count};i++){
  vec3 a=(low[i]-point)*dir,b=(high[i]-point)*dir;
  vec3 enter=min(a,b),leave=max(a,b);
  float start=max(enter.x,max(enter.y,enter.z));
  float end=min(leave.x,min(leave.y,leave.z));
  if(start>.9 && end>start && start<d){
   d=start;
   hit=vec3(step(enter.z,enter.x),step(max(enter.x,enter.z),enter.y),low[i].y);
  }
 }
 vec3 reflection;
 vec2 envuv=equirectUv(normalize(vec3(ray.x,max(ray.y,.035),ray.z)));
 vec3 sky=min(texture2D(sunSky,envuv).rgb,vec3(4.));
 sky=sky*vec3(.72,.94,1.12)*.51;
 if(d<1000.){
  vec3 p=point+ray*d;
  vec2 grid=vec2(mix(p.x,p.z,hit.x)/2.38,p.y/4.59);
  vec2 uv=fract(grid);
  float variation=randomCell(floor(grid));
  float fin=step(uv.x,.10)+step(uv.y,.033);
  reflection=vec3(.046,.087,.124)*(.77+.57*variation);
  reflection+=fin*vec3(.19,.215,.22);
  reflection+=vec3(.39,.27,.12)*step(.66,variation)*twilight;
  reflection=mix(reflection,sky,.047+clamp(d*.00065,0.,.15));
 }else{
  float horizonSmooth=smoothstep(-.04,.17,ray.y);
  vec3 ground=vec3(.124,.148,.137)*(.8+.43*ray.y);
  reflection=mix(ground,sky,horizonSmooth);
 }
 return reflection*mix(vec3(1.),vec3(.13,.23,.42),twilight);
}
`;
const tint=/*glsl*/`
 vec3 V=normalize(wall-cameraPosition);
 vec3 N=normalize(face);
 vec2 panel=vec2(abs(N.x)>.72?wall.z:wall.x,wall.y);
 vec2 tile=vec2(panel.x/2.38,panel.y/4.6);
 vec2 cell=floor(tile);
 float r=randomCell(cell+vec2(30.,2.));
 float room=randomCell(vec2(floor(tile.x*.42),cell.y));
 vec3 n=normalize(N+vec3(.006*sin(panel.x*2.74+panel.y*.34),.006*cos(panel.y*1.4+panel.x*.14),.005*sin(panel.x*2.09)));
 vec3 dir=reflect(V,n);
 float fres=pow(1.-abs(dot(n,V)),3.2);
 vec3 refl=reflectSite(wall,dir)*(.92+.16*r);
 vec2 roomUV=fract(tile+vec2((V.x*N.z+V.z*N.x)*.17,V.y*.22));
 float top=smoothstep(.08,.8,roomUV.y);
 float blind=step(.79,room)*step(1.22-room*.8,roomUV.y);
 float ledge=step(.94,roomUV.y)*step(.24,roomUV.x)*step(roomUV.x,.72);
 vec3 shade=vec3(.025,.047,.065)*(.56+room*.69+top*.19)*(1.-twilight*.81);
 shade+=vec3(.085,.094,.097)*blind*(1.-twilight*.8);
 float illuminated=step(.72,room)*(.38+.46*r);
 vec3 indoor=mix(vec3(1.,.57,.26),vec3(.7,.85,1.),step(.78,room));
 shade+=indoor*(.12+top*.16+ledge*1.24)*illuminated*twilight;
 vec3 result=mix(shade,refl,clamp(.42+fres*.55,0.,1.))*vec3(.76,.94,1.08);
 outgoingLight=mix(min(outgoingLight*.51,vec3(.44)),result,glassStrength);
 diffuseColor.a=min(.985,opacity+.27*fres);
`;

/** Use one shader for the campus. Glazed guards stay transparent and office panes retain depth. */
export function fitGlass(root:T.Group,sky:T.Texture,dusk:T.Uniform<number>){
 const lo=BUILDINGS.map(b=>new T.Vector3(b.x-b.width/2,0,b.z-b.depth/2));
 const hi=BUILDINGS.map(b=>new T.Vector3(b.x+b.width/2,b.height,b.z+b.depth/2));
 for(const b of projected){
  lo.push(new T.Vector3(b.x-b.w/2,0,b.z-b.d/2));
  hi.push(new T.Vector3(b.x+b.w/2,heightOf(b),b.z+b.d/2));
 }
 const lights=new Map<T.MeshStandardMaterial,number>(),seen=new Set<T.Material>();
 root.traverse(o=>{
  if(!(o instanceof T.Mesh)||Array.isArray(o.material))return;
  const m=o.material as T.MeshStandardMaterial;
  // Keep existing game shaders, including the prologue's animated panes.
  if(seen.has(m)||m.onBeforeCompile!==T.Material.prototype.onBeforeCompile)return;
  seen.add(m);
  if(m.userData.nightIntensity)lights.set(m,m.userData.nightIntensity);
  if(!m.isMeshStandardMaterial)return;
  if(m.name==='Sign_actual_user_photo_U06_175s'){
   m.onBeforeCompile=s=>{s.fragmentShader=s.fragmentShader.replace('#include <map_fragment>',`
    #include <map_fragment>
    float ink=smoothstep(.27,.67,dot(diffuseColor.rgb,vec3(.33)));
    diffuseColor.rgb=mix(vec3(.045,.031,.023),vec3(.815,.79,.706),ink);`);};
   m.customProgramCacheKey=()=> 'etched-armorial';
  }else if(m.userData.surfaceRole==='glass'){
   const p=m.userData.profile;
   if(p==='frosted')return;
   const clear=p==='clear',guard=p==='guard';
   m.opacity=clear?.46:guard?.23:.934;
   m.onBeforeCompile=s=>{
    Object.assign(s.uniforms,{sunSky:{value:sky},twilight:dusk,glassStrength:{value:guard?.68:clear?.83:.98},low:{value:lo},high:{value:hi}});
    s.vertexShader='varying vec3 wall;varying vec3 face;\n'+s.vertexShader.replace('#include <begin_vertex>',`
     #include <begin_vertex>
     wall=(modelMatrix*vec4(transformed,1.)).xyz;
     face=mat3(modelMatrix)*normal;
`);
    s.fragmentShader=s.fragmentShader.replace('void main() {',skyline+'\nvoid main() {')
     .replace('#include <opaque_fragment>',tint+'\n#include <opaque_fragment>');
   };
   m.customProgramCacheKey=()=> 'zhangjiang-curtain-wall';
  }else if(/granite|limestone|pav|stone|concrete|stair|silver|aluminium|sawn|monument_face|light grey|roof membrane/i.test(m.name)){
   // Fine aggregate and gently weathered joints in metre space.
   const metal=/silver|aluminium/i.test(m.name);
   const kerb=/Ivory granite kerb|Flamed granite tread|Granite edge reveal/.test(m.name);
   m.onBeforeCompile=s=>{
    s.uniforms.kerbContact={value:kerb?1:0};
    s.uniforms.grit={value:metal?.022:.117};
    s.vertexShader='varying vec3 metric;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nmetric=(modelMatrix*vec4(transformed,1.)).xyz;');
    s.fragmentShader='varying vec3 metric;uniform float grit;uniform float kerbContact;\n'+s.fragmentShader.replace('#include <color_fragment>',`
     #include <color_fragment>
     vec3 f=fract(floor(metric*176.)*vec3(.1733,.1432,.1099));
     f+=dot(f,f.zyx+19.19);
     float grain=fract((f.x+f.y)*f.z);
     float strength=1.-smoothstep(6.,39.,length(vViewPosition));
     diffuseColor.rgb*=1.-kerbContact*(.69*(1.-smoothstep(.054,.079,metric.y))+.13*(1.-smoothstep(.06,.145,metric.y)));
     diffuseColor.rgb*=1.+grit*((grain-.5)*2.*strength+.17*sin(metric.x*.8+metric.z)*cos(metric.y*2.+metric.z*1.8));`);
   };
   m.customProgramCacheKey=()=> 'zhangjiang-aggregate';
  }
 });
 return (t:number)=>lights.forEach((v,m)=>{m.emissiveIntensity=v*(.09+t*1.5)});
}
