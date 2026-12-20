import * as T from 'three';
import {pitch,type Style} from './blocks';

// All materials share a world-space varying, including the instanced street furniture.
function metric(mat:T.MeshStandardMaterial,night:T.Uniform<number>,body:string,tag:string,atlas?:T.Uniform<T.Texture|null>){
 mat.customProgramCacheKey=()=>tag;
 mat.onBeforeCompile=s=>{
  s.uniforms.dusk=night;
  if(atlas)s.uniforms.facadeAtlas=atlas;
  s.vertexShader='varying vec3 wp; varying vec3 sideDir;\n'+s.vertexShader.replace('#include <begin_vertex>',`
   #include <begin_vertex>
   #ifdef USE_INSTANCING
    wp=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;
    sideDir=normalize(mat3(modelMatrix*instanceMatrix)*normal);
   #else
    wp=(modelMatrix*vec4(transformed,1.)).xyz;
    sideDir=normalize(mat3(modelMatrix)*normal);
   #endif
  `);
  s.fragmentShader=`
   varying vec3 wp; varying vec3 sideDir; uniform float dusk;
   ${atlas?'uniform sampler2D facadeAtlas;':''}
   float cell(vec2 p){
    vec3 h=fract(p.xyx*vec3(.1031,.1030,.0973));
    h+=dot(h,h.yzx+33.33);
    return fract((h.x+h.y)*h.z);
   }
   float field(vec2 p){
    vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
    return mix(mix(cell(i),cell(i+vec2(1,0)),f.x),mix(cell(i+vec2(0,1)),cell(i+1.),f.x),f.y);
   }
  `+s.fragmentShader.replace('#include <opaque_fragment>',body+'\n#include <opaque_fragment>');
 };
 return mat;
}
export function districtMaterials(dusk:T.Uniform<number>,bayMap?:T.Uniform<T.Texture|null>){
 const ground=metric(new T.MeshStandardMaterial({color:0x576638,roughness:.98}),dusk,`
   vec2 patchPos=wp.xz;
   float soil=field(patchPos*.065)*.49+field(patchPos*.44)*.33+field(patchPos*2.47)*.18;
   outgoingLight*=vec3(.55+soil*.99,.63+soil*.77,.58+soil*.85);
   outgoingLight*=.93+.185*cell(floor(patchPos/vec2(31.,14.)));
 `,'grassland');
 const asphalt=metric(new T.MeshStandardMaterial({color:0x464749,roughness:.89}),dusk,`
   float grain=field(wp.xz*.43)*.13+field(wp.xz*2.)*.07;
   outgoingLight*=.86+grain+.065*cos((wp.x+wp.z)*1.4);
 `,'street');
 const river=metric(new T.MeshStandardMaterial({color:0x305958,roughness:.31}),dusk,`
   vec3 ray=normalize(wp-cameraPosition);
   float wind=field(wp.xz*vec2(.55,5.))*.75+field(wp.xz*vec2(1.,13.))*.25;
   float spec=pow(1.-abs(ray.y),3.);
   vec3 ripple=mix(vec3(.11,.17,.21),vec3(.48,.56,.6),spec)*(.19+wind*.42);
   outgoingLight=mix(outgoingLight,ripple,.42)*(1.-.9*dusk);
 `,'water');
 const styles:Record<Style,[number,number,number,number]>={
  chip:[0xc2c7c8,1.66,.08,.19],bay:[0x73858d,1.43,.055,.068],
  sand:[0xd4bd9c,2.65,.32,.23],steel:[0xb5bdc1,2.01,.15,.23],
  brick:[0xa27c61,2.94,.28,.36],ribbon:[0xc6c9c6,2.25,.072,.45]
 };
 const walls={} as Record<Style,T.MeshStandardMaterial>;
 for(const style of Object.keys(styles) as Style[]){
  const [tone,bay,post,band]=styles[style];
  const atlas=style==='bay'?bayMap:undefined;
  const mat=new T.MeshStandardMaterial({color:tone,roughness:.58,metalness:.14});
  metric(mat,dusk,`
   vec3 N=normalize(sideDir);
   vec3 eyeRay=normalize(wp-cameraPosition);
   float elevation=wp.y/${pitch[style].toFixed(3)};
   float along=abs(N.z)>.71?wp.x:wp.z;
   vec2 st=vec2(along/${bay.toFixed(3)},elevation);
   vec2 sizeAA=clamp(fwidth(st)*.57,vec2(.004),vec2(.235));
   ${atlas?`
    // Keep nearby windows and blinds. Mip-filter the static detail in
    // the distance, while view-dependent reflection and dusk stay live.
    float transition=textureSize(facadeAtlas,0).x>1?smoothstep(121.,168.,length(wp-cameraPosition)):0.;
    vec3 farLight=outgoingLight;
    vec2 du=dFdx(st)/16.,dv=dFdy(st)/16.;
    if(transition>0.){
     vec3 mask=textureGrad(facadeAtlas,st/16.,du,dv).rgb;
     float horizon=pow(1.-abs(dot(eyeRay,N)),3.);
     float refl=clamp(.49+.68*eyeRay.y+.19*horizon,0.,1.);
     vec3 lit=mix(vec3(.032,.058,.081),vec3(.252,.349,.412),refl*refl);
     lit*=vec3(.88,.94,1.04)*(.43+.61*smoothstep(7.,13.,elevation))*mask.g*1.6*(1.-.90*dusk);
     lit+=vec3(.78,.51,.30)*mask.b*smoothstep(.28,.89,dusk);
     farLight=mix(outgoingLight,lit+outgoingLight*.072,mask.r*(1.-step(.5,abs(N.y))));
    }
    if(transition<1.){`:''}
   vec2 coord=fract(st);
   vec2 frameWidth=vec2(${post},${band})*.5;
   vec2 panel=smoothstep(frameWidth-sizeAA,frameWidth+sizeAA,min(coord,1.-coord));
   float pane=panel.x*panel.y*(1.-step(.5,abs(N.y)));
   vec2 id=floor(st);
   float v=cell(id),room=cell(floor(st*vec2(.30,1.)));
   float blind=step(.83,room)*smoothstep(.48,.54,coord.y);
   float horizon=pow(1.-abs(dot(eyeRay,N)),3.);
   float edge=.5+.5*sin(along*1.39+wp.y*.11);
   float refl=clamp(.46+.68*eyeRay.y+.19*horizon+v*.061,0.,1.);
   vec3 rgb=mix(vec3(.032,.058,.081),vec3(.252,.349,.412),refl*refl);
   rgb+=vec3(.075,.088,.10)*blind;
   rgb*=.61+room*.54+.09*v+.14*coord.y;
   ${style==='chip'?'rgb*=.84+.18*edge; rgb+=vec3(.014,.018,.017)*step(.72,coord.x);':''}
   ${style==='bay'?'rgb*=vec3(.88,.94,1.04)*(.43+.61*smoothstep(7.,13.,elevation));':''}
   rgb*=1.-.90*dusk;
   float glow=smoothstep(.28,.89,dusk)*step(.75,room)*(.24+.43*v);
   rgb+=mix(vec3(.82,.48,.21),vec3(.56,.69,.82),step(.71,v))*glow*(.67+.31*coord.y);
   outgoingLight=mix(outgoingLight,rgb+outgoingLight*.072,pane);
   ${atlas?`
    }
    outgoingLight=mix(outgoingLight,farLight,transition);`:''}
  `,'front-'+style,atlas);
  walls[style]=mat;
 }
 return {ground,asphalt,river,walls};
}
