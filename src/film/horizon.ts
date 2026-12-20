import * as T from 'three';

// Match sky radiance and far haze at the skyline to avoid silhouettes of the fog plane.
export function horizon(sky:T.Texture,night:T.Uniform<number>,fog:T.FogExp2){
 const dome=new T.Mesh(new T.SphereGeometry(1540,48,24),new T.ShaderMaterial({
  side:T.BackSide,depthWrite:false,
  uniforms:{domeMap:{value:sky},mist:{value:fog.color},night},
  vertexShader:`varying vec3 direction;
   void main(){direction=position;gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);gl_Position.z=.999999*gl_Position.w;}`,
  fragmentShader:`
   #include <common>
   uniform sampler2D domeMap;
   uniform vec3 mist;
   uniform float night;
   varying vec3 direction;
   void main(){
    vec3 ray=normalize(direction);
    vec3 c=texture2D(domeMap,equirectUv(normalize(vec3(ray.x,max(.03,ray.y),ray.z)))).rgb;
    vec3 color=mix(c*vec3(.81,1.,1.22)*.94,c*vec3(.074,.16,.33)*.86,night);
    color+=vec3(.62,.21,.08)*exp(-18.*abs(ray.y-.08))*sin(night*3.14159);
    color=mix(mist,color,smoothstep(.01,.34,max(ray.y,0.)));
    gl_FragColor=vec4(color,1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
   }`
 }));
 dome.frustumCulled=false;dome.renderOrder=-10;
 return dome;
}
