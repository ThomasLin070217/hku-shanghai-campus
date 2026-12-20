import {cds1Z} from '../model/scaleCalibration';
import {pathLighting} from './pathLighting';
import {createStreets} from './streets';
import * as T from 'three';

/**
 * Thomas opening atmosphere: a warm campus afternoon that is replaced by a cold,
 * sealed night when the AI takes over.
 *
 * Three layers:
 *  1. scene lighting / sky / fog / tone mapping (animated, not a hard cut);
 *  2. a dark hemispherical dome that descends over the whole campus and closes the sky;
 *  3. red emergency beacons around the Thomas route.
 *
 * The dome is deliberately NOT a flat box ceiling: the campus towers reach ~80 m,
 * so a low slab slices their tops. The hemisphere radius is larger than every
 * building corner's distance from the dome centre, which keeps every roof inside.
 *
 * DOM-free so it can also be instantiated in a headless check. The renderer is only
 * used for tone-mapping exposure.
 */

type Lights={hemi:T.Light;sun:T.Light;fill:T.Light};

export type OpeningAtmospherePhase='day'|'disturbance'|'night'|'dusk';

export interface OpeningAtmosphereState{
 incident:boolean;
 curtain:boolean;
 paused:boolean;
 /** Optional monotonic frame time for the cinematic only. */
 timeMs?:number;
}

export interface OpeningAtmosphereSnapshot{
 phase:OpeningAtmospherePhase;
 curtainProgress:number;
 curtainVisible:boolean;
 /** True while an explicit purge plays the dome back up into the sky. */
 releasing:boolean;
 background:string;
 fogDensity:number;
 hemiIntensity:number;
 sunIntensity:number;
 fillIntensity:number;
 redLights:number;
 /** Radius of the sealing hemisphere, metres. */
 domeRadius:number;
 /** World height of the dome apex when fully deployed, metres. */
 domeTop:number;
 /** True while the prologue's Magic Hour override owns the lights. */
 dusk:boolean;
}

/**
 * Exported so the geometry check can prove the dome clears every authored roof.
 * Centre follows the site centre (x=0, z=-14); the rim is sunk 3 m so the mesh
 * meets uneven ground without floating.
 */
export const OPENING_DOME={
 radius:170,
 centerX:0,
 centerZ:-14,
 sink:3,
 top:167,
 seconds:5.2,
} as const;

const DOME_RADIUS=OPENING_DOME.radius;
const DOME_SINK=OPENING_DOME.sink;
const DOME_SECONDS=OPENING_DOME.seconds;
const DOME_DROP=DOME_RADIUS*1.18;
const NIGHT_FOG=.0075;
const DAY_BG=new T.Color(0xb5d7e4);
const NIGHT_BG=new T.Color(0x05080c);
/** Prologue-only Magic Hour: low warm sun, rose-amber sky, cool east fill. */
const DUSK_BG=new T.Color(0xe08a5a);
const DUSK_FOG=new T.Color(0xd6976e);
const DUSK_SUN=new T.Color(0xffb36b);
const DUSK_FILL=new T.Color(0x7d9bd6);
const DUSK_HEMI_SKY=new T.Color(0xffd2a0);
const DUSK_HEMI_GROUND=new T.Color(0x3f3a3a);
const DUSK_SUN_POSITION=new T.Vector3(-190,52,160);

const lerp=(a:number,b:number,t:number)=>a+(b-a)*t;
const smooth=(x:number)=>{const t=Math.min(1,Math.max(0,x));return t*t*(3-2*t);};
const dropFor=(p:number)=>(1-p)*DOME_DROP-DOME_SINK;

/** Dark energy skin of the sealing dome. */
function domeMaterial(){
 return new T.ShaderMaterial({
  name:'Opening_AI_dome_skin',
  transparent:true,
  depthWrite:false,
  side:T.BackSide,
  uniforms:{
   uTime:{value:0},
   uProgress:{value:0},
   uColor:{value:new T.Color(0x06090d)},
   uEdge:{value:new T.Color(0x8f1d16)},
  },
  vertexShader:`
   varying vec3 vLocal;
   varying vec2 vUv;
   void main(){vLocal=position;vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}
  `,
  fragmentShader:`
   uniform float uTime;uniform float uProgress;uniform vec3 uColor;uniform vec3 uEdge;
   varying vec3 vLocal;varying vec2 vUv;
   float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
   void main(){
    float h=clamp(vLocal.y/${DOME_RADIUS.toFixed(1)},0.0,1.0);
    float grain=hash(floor(vUv*vec2(150.0,220.0)))*0.030;
    float bands=0.5+0.5*sin(vUv.y*180.0+uTime*0.5);
    float scan=exp(-pow((fract(vUv.y*3.0-uTime*0.04)-0.5)*14.0,2.0));
    float horizon=exp(-pow((h-0.018)*26.0,2.0));
    // Spherical cage lattice: 24 meridians and 8 parallels, soft enough not to alias.
    float lon=vUv.x*6.2831853;
    float lat=vUv.y*1.5707963;
    float lonLine=smoothstep(0.988,1.0,abs(cos(lon*24.0)));
    float latLine=smoothstep(0.982,1.0,abs(cos(lat*32.0)));
    float lattice=max(lonLine,latLine);
    vec3 col=uColor*(0.62+0.70*h)+grain;
    col+=uEdge*horizon*0.85;
    col+=uEdge*scan*0.09*(0.4+0.6*uProgress);
    col+=uEdge*bands*0.015;
    col+=uEdge*lattice*(0.16+0.14*uProgress);
    float alpha=(0.56+0.24*uProgress)*(0.35+0.65*smoothstep(0.0,0.22,h));
    alpha*=smoothstep(0.0,0.035,h);
    gl_FragColor=vec4(col,alpha);
    #include <colorspace_fragment>
   }
  `,
 });
}

/** Segmented cage lines: crisp meridians/parallels that read as a machine boundary. */
function cageGeometry(radius:number,meridians:number,meridianSteps:number,parallels:number,parallelSteps:number,includeRim=false){
 const positions:number[]=[];
 const point=(theta:number,phi:number):[number,number,number]=>[radius*Math.sin(theta)*Math.cos(phi),radius*Math.cos(theta),radius*Math.sin(theta)*Math.sin(phi)];
 for(let m=0;m<meridians;m++){
  const phi=m/meridians*Math.PI*2;
  for(let s=0;s<meridianSteps;s++){
   positions.push(...point(s/meridianSteps*Math.PI/2,phi),...point((s+1)/meridianSteps*Math.PI/2,phi));
  }
 }
 for(let ring=1;ring<=parallels;ring++){
  const theta=ring/(parallels+1)*Math.PI/2;
  for(let s=0;s<parallelSteps;s++){
   positions.push(...point(theta,s/parallelSteps*Math.PI*2),...point(theta,(s+1)/parallelSteps*Math.PI*2));
  }
 }
 if(includeRim){
  for(let s=0;s<parallelSteps;s++){
   const t0=s/parallelSteps*Math.PI*2,t1=(s+1)/parallelSteps*Math.PI*2;
   positions.push(radius*Math.cos(t0),0,radius*Math.sin(t0),radius*Math.cos(t1),0,radius*Math.sin(t1));
  }
 }
 const geometry=new T.BufferGeometry();
 geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
 return geometry;
}

export function createOpeningAtmosphere(scene:T.Scene,renderer:T.WebGLRenderer,lights:Lights,eye?:T.Vector3){
 // Standalone previews without the full district retain the compact street backdrop.
 const streets=scene.getObjectByName('Film district and sky')?undefined:createStreets();
 if(streets)scene.add(streets.root);
 const root=new T.Group();root.name='Opening_AI_curtain_boundary';scene.add(root);
 const visuals=new T.Group();visuals.visible=false;root.add(visuals);

 const paths=pathLighting(scene,root);
 const baseBackground=(scene.background as T.Color|null)?.clone?.()??DAY_BG.clone();
 const baseHemi=lights.hemi.intensity,baseSun=lights.sun.intensity,baseFill=lights.fill.intensity;
 const baseHemiColor=(lights.hemi as T.HemisphereLight).color.clone();
 const baseHemiGround=(lights.hemi as T.HemisphereLight).groundColor.clone();
 const baseExposure=renderer.toneMappingExposure;
 const baseEnvironment=scene.environmentIntensity;
 const baseFog=scene.fog??null;
 // Keeping the fog type stable avoids recompiling every standard material
 // when the first trace of fog appears. Zero density is clear daylight.
 const fog=new T.FogExp2(0x05080c,0);
 const bg=baseBackground.clone(),nightSun=new T.Color(0x7b93b8),nightFill=new T.Color(0x7e1b17);

 // The whole sealing volume moves as one group so the descent animates the dome,
 // the cage and the ground rim together.
 const curtainRoot=new T.Group();curtainRoot.name='Opening_curtain_dome';curtainRoot.position.set(OPENING_DOME.centerX,dropFor(0),OPENING_DOME.centerZ);visuals.add(curtainRoot);

 const domeMaterialInstance=domeMaterial();
 const dome=new T.Mesh(new T.SphereGeometry(DOME_RADIUS,96,40,0,Math.PI*2,0,Math.PI/2),domeMaterialInstance);
 dome.name='Opening_AI_curtain_dome';dome.renderOrder=3;curtainRoot.add(dome);

 // Dim cage + brighter ribs + horizon ring.
 const cageMaterial=new T.LineBasicMaterial({name:'Opening_AI_dome_cage',color:0x8f1d16,transparent:true,opacity:0,blending:T.AdditiveBlending,depthWrite:false});
 const cage=new T.LineSegments(cageGeometry(DOME_RADIUS,36,40,9,96),cageMaterial);
 cage.name='Opening_AI_dome_cage';cage.renderOrder=4;curtainRoot.add(cage);

 const ribMaterial=new T.LineBasicMaterial({name:'Opening_AI_dome_ribs',color:0xff3b2f,transparent:true,opacity:0,blending:T.AdditiveBlending,depthWrite:false});
 const ribs=new T.LineSegments(cageGeometry(DOME_RADIUS,8,48,3,128),ribMaterial);
 ribs.name='Opening_AI_dome_ribs';ribs.renderOrder=4;curtainRoot.add(ribs);

 const rimMaterial=new T.LineBasicMaterial({name:'Opening_AI_dome_rim',color:0xff4a35,transparent:true,opacity:0,blending:T.AdditiveBlending,depthWrite:false});
 const rim=new T.LineSegments(cageGeometry(DOME_RADIUS,0,0,0,192,true),rimMaterial);
 rim.name='Opening_AI_dome_rim';rim.renderOrder=4;curtainRoot.add(rim);

 root.traverse(o=>{o.frustumCulled=false;});

 // Red emergency beacons on the Thomas route, plus one over the shuttle stop.
 // The B04 entrance beacon is mounted on the facade above the door, under the canopy
 // (soffit y 5.18), with no ground stem: a stem drew a black line or a lone pole there (FU1, FU5).
 const beaconPoints:{p:[number,number,number];stem:boolean}[]=[
  {p:[58,5.4,-52],stem:true},{p:[4,6.8,-54],stem:true},{p:[58,4.6,cds1Z(.4)],stem:false},
  {p:[24,5.6,-48],stem:true},{p:[69,4.6,cds1Z(8.6)],stem:true},{p:[20,5.4,10],stem:true},
 ];
 const beaconLights:T.PointLight[]=[];
 const beaconMaterials:T.MeshStandardMaterial[]=[];
 for(const {p:[x,y,z],stem:onStem} of beaconPoints){
  const light=new T.PointLight(0xff2a1c,0,20,2);light.name='Opening_beacon_light';light.position.set(x,y+.2,z);root.add(light);beaconLights.push(light);
  const material=new T.MeshStandardMaterial({color:0x2a0605,emissive:0xff2a1c,emissiveIntensity:0,roughness:.4,metalness:.2,name:'Opening_beacon_red'});
  beaconMaterials.push(material);
  const housing=new T.Mesh(new T.BoxGeometry(.34,.2,.34),material);housing.name='Opening_beacon_housing';
  housing.position.set(x,y,z);visuals.add(housing);
  if(!onStem)continue;
  const stem=new T.Mesh(new T.BoxGeometry(.06,y,.06),new T.MeshStandardMaterial({color:0x1d2328,roughness:.8}));stem.name='Opening_beacon_stem';
  stem.position.set(x,y/2,z);visuals.add(stem);
 }

 // Reserve two light slots throughout play. The six housings still pulse,
 // but only the two nearest lamps need per-pixel lighting in first person.
 // Do not add/remove lights as the curtain crosses the camera.
 function selectBeacons(){
  let first=0,second=1;
  if(eye){
   let near=Infinity,next=Infinity;
   for(let i=0;i<beaconLights.length;i++){
    const distance=beaconLights[i].position.distanceToSquared(eye);
    if(distance<near){second=first;next=near;first=i;near=distance;}
    else if(distance<next){second=i;next=distance;}
   }
  }
  for(let i=0;i<beaconLights.length;i++)beaconLights[i].visible=i===first||i===second;
 }
 let lastTransitionMs:number|undefined;
 let phase:OpeningAtmospherePhase='day';
 let progress=0;
 let target=0;
 let curtain=false;
 let releasing=false;
 let clock=0;
 let pulse=0;
 /** Wall-clock time of the previous update: the dome is a transition authored in seconds. */
 let lastAt=0;
 let lastSnapshot:OpeningAtmosphereSnapshot|null=null;
 /** Prologue-only dusk override. While true, update() leaves the Magic Hour
  * lighting alone; endDusk() restores the saved day/sealed state. */
 let dusk=false;
 let savedSunPosition:T.Vector3|null=null;
 let savedPreDusk:{progress:number;target:number;curtain:boolean;releasing:boolean}|null=null;

 function apply(p:number,dt:number){
  const dark=smooth(p);
  bg.copy(baseBackground).lerp(NIGHT_BG,dark);
  scene.background=bg;
  scene.environmentIntensity=lerp(baseEnvironment,.03,dark);
  const hemi=lights.hemi as T.HemisphereLight;
  hemi.color.copy(baseHemiColor);hemi.groundColor.copy(baseHemiGround);
  hemi.intensity=lerp(baseHemi,.46,dark);
  lights.sun.intensity=lerp(baseSun,.08,dark);
  lights.fill.intensity=lerp(baseFill,.32,dark);
  (lights.sun as T.DirectionalLight).color.setHex(0xffefd6).lerp(nightSun,dark);
  (lights.fill as T.DirectionalLight).color.setHex(0xc1d8e0).lerp(nightFill,dark);
  renderer.toneMappingExposure=lerp(baseExposure,.98,dark);
  fog.color.copy(bg);fog.density=NIGHT_FOG*dark;
  scene.fog=baseFog&&dark===0?baseFog:fog;
  paths.update(dark);selectBeacons();
  clock+=dt;streets?.update(clock,dark);
  domeMaterialInstance.uniforms.uTime.value=clock;
  domeMaterialInstance.uniforms.uProgress.value=p;
  curtainRoot.position.y=dropFor(p);
  root.visible=true;visuals.visible=p>.001;
  const lit=smooth(p);
  const breathe=.72+.28*Math.sin(clock*2.1);
  cageMaterial.opacity=.20*lit*breathe;
  ribMaterial.opacity=.34*lit*(.70+.30*Math.sin(clock*2.7));
  rimMaterial.opacity=.42*lit*(.75+.25*Math.sin(clock*1.9));
  pulse+=dt;
  const flash=0.65+0.35*Math.sin(pulse*3.1);
  for(let i=0;i<beaconLights.length;i++){
   beaconLights[i].intensity=dark*(22+11*Math.sin(pulse*2.4+i*1.7));
   beaconMaterials[i].emissiveIntensity=dark*(1.4+1.0*flash);
  }
 }

 /** Prologue-only Magic Hour. Saved values are the authored preview defaults;
  * `endDusk()` replays the current day/sealed state through apply(). */
 function enterDusk(){
  if(dusk)return;
  savedPreDusk={progress,target,curtain,releasing};
  dusk=true;releasing=false;curtain=false;target=0;progress=0;
  if(!savedSunPosition)savedSunPosition=(lights.sun as T.DirectionalLight).position.clone();
  root.visible=false;
  scene.background=DUSK_BG.clone();
  scene.environmentIntensity=.18;
  const hemi=lights.hemi as T.HemisphereLight;
  hemi.intensity=.82;hemi.color.copy(DUSK_HEMI_SKY);hemi.groundColor.copy(DUSK_HEMI_GROUND);
  const sun=lights.sun as T.DirectionalLight;
  sun.intensity=3.1;sun.color.copy(DUSK_SUN);sun.position.copy(DUSK_SUN_POSITION);
  const fill=lights.fill as T.DirectionalLight;
  fill.intensity=.6;fill.color.copy(DUSK_FILL);
  renderer.toneMappingExposure=1.12;
  const fog=new T.FogExp2(DUSK_FOG.getHex(),.0016);
  scene.fog=fog;
 }

 /** Restore the pre-prologue atmosphere: the authored lighting plus whatever
  * day/sealed progress the run already holds. */
 function endDusk(){
  if(!dusk)return;
  dusk=false;
  if(savedPreDusk){({progress,target,curtain,releasing}=savedPreDusk);savedPreDusk=null;}
  if(savedSunPosition)(lights.sun as T.DirectionalLight).position.copy(savedSunPosition);
  phase=progress>=1?'night':progress>0?'disturbance':'day';
  apply(progress,0);
 }

 /** Called by the experience when the laptop pickup starts the takeover. */
 function startIncident(){
  target=1;curtain=true;releasing=false;
  visuals.visible=true;
  if(phase==='day')phase='disturbance';
 }

 /**
  * Restore an already-sealed campus without replaying the descent.
  * Used on page load and when the lion-boss route opens after a sealed opening.
  */
 function restoreSealed(){
  lastTransitionMs=undefined;progress=1;target=1;curtain=true;releasing=false;phase='night';
  visuals.visible=true;curtainRoot.position.y=dropFor(1);
  apply(1,0);
 }

 /**
  * Purge the campus: play the dome back up into the sky and return the scene to
  * daylight. Only an explicit endgame transition may call this; an ordinary
  * false/no-seal frame no longer resets the atmosphere by itself.
  */
 function release(){
  if(progress<=0&&phase==='day'){releasing=false;return;}
  target=0;curtain=false;releasing=true;
  if(progress<1&&phase!=='disturbance')phase='disturbance';
 }

 function update(dt:number,state:OpeningAtmosphereState){
  // The dome is a transition authored in seconds, so it follows the wall clock rather
  // than the frame clock. The viewer caps frame dt at 0.1 s; at the ending's 58 m crane
  // view a software-rasterised browser runs at 0.25-0.37 fps, and a 5.2 s drop became
  // 140 s — the ending's own clock (now wall-based) reached the credits with the dome
  // still 88% down. A zero dt still means the explorer is off, and `state.paused`
  // still holds it, so nothing advances behind a pause. A fixed-dt caller keeps its dt.
  const now=typeof performance!=='undefined'?performance.now():0;
  const wall=lastAt&&now>lastAt?Math.min(2,(now-lastAt)/1000):0;
  lastAt=now;
  const step=dt>0?Math.max(dt,wall):0;
  // The prologue owns the sky while it runs: no day/night application, no dome.
  if(dusk){root.visible=false;return;}
  const wantsSeal=state.incident||state.curtain;
  const moving=!state.paused&&dt>0&&(wantsSeal?progress<1:progress>0);
  const stamp=moving?state.timeMs:undefined;
  const gap=stamp!==undefined&&lastTransitionMs!==undefined?(stamp-lastTransitionMs)/1000:0;
  const elapsed=gap>dt&&gap<2&&wantsSeal===!!target?gap:dt;
  lastTransitionMs=stamp;
  if(wantsSeal){
   // A new seal cancels an in-flight purge.
   releasing=false;
   startIncident();
  }else if(progress>0&&!releasing){
   release();
  }
  if(releasing){
   if(step>0&&!state.paused&&progress>0)progress=Math.max(0,progress-Math.max(step,elapsed)/DOME_SECONDS);
   if(progress>0&&progress<1&&phase!=='disturbance')phase='disturbance';
   if(progress<=0){
    progress=0;target=0;curtain=false;releasing=false;phase='day';
    visuals.visible=false;curtainRoot.position.y=dropFor(0);
    apply(0,0);return;
   }
  }else{
   if(step>0&&!state.paused&&progress<target)progress=Math.min(target,progress+Math.max(step,elapsed)/DOME_SECONDS);
   if(progress>=1&&phase!=='night')phase='night';
   if(progress>0&&progress<1&&phase!=='disturbance')phase='disturbance';
  }
  apply(progress,state.paused?0:dt);
 }

 function reset(){
  progress=0;target=0;curtain=false;releasing=false;phase='day';clock=0;pulse=0;lastAt=0;
  dusk=false;savedPreDusk=null;
  if(savedSunPosition)(lights.sun as T.DirectionalLight).position.copy(savedSunPosition);
  streets?.update(0,0);paths.update(0);visuals.visible=false;curtainRoot.position.y=dropFor(0);
  scene.background=baseBackground.clone();
  scene.environmentIntensity=baseEnvironment;
  const hemi=lights.hemi as T.HemisphereLight;
  hemi.color.copy(baseHemiColor);hemi.groundColor.copy(baseHemiGround);
  hemi.intensity=baseHemi;lights.sun.intensity=baseSun;lights.fill.intensity=baseFill;
  (lights.sun as T.DirectionalLight).color.setHex(0xffefd6);
  (lights.fill as T.DirectionalLight).color.setHex(0xc1d8e0);
  renderer.toneMappingExposure=baseExposure;
  fog.density=0;scene.fog=baseFog??fog;
  for(const light of beaconLights)light.intensity=0;
  for(const material of beaconMaterials)material.emissiveIntensity=0;
  lastSnapshot=null;
 }

 function snapshot():OpeningAtmosphereSnapshot{
  const s:OpeningAtmosphereSnapshot={
   phase,curtainProgress:Math.round(progress*1000)/1000,curtainVisible:visuals.visible,releasing,
   background:'#'+new T.Color(scene.background instanceof T.Color?scene.background:DAY_BG).getHexString(),
   fogDensity:scene.fog instanceof T.FogExp2?scene.fog.density:0,
   hemiIntensity:Math.round(lights.hemi.intensity*100)/100,
   sunIntensity:Math.round(lights.sun.intensity*100)/100,
   fillIntensity:Math.round(lights.fill.intensity*100)/100,
   redLights:beaconLights.filter(l=>l.intensity>.1).length,
   domeRadius:DOME_RADIUS,domeTop:OPENING_DOME.top,
   dusk,
  };
  lastSnapshot=s;return s;
 }

 // Prime the day state without hiding any authored scenery.
 apply(0,0);
 return{
  root,
  update,
  startIncident,
  restoreSealed,
  release,
  enterDusk,
  endDusk,
  reset,
  snapshot,
  get phase(){return phase;},
  get curtainProgress(){return progress;},
  get releasing(){return releasing;},
  get dusk(){return dusk;},
  reapply(){if(dusk){dusk=false;enterDusk();}else apply(progress,0);},
  dispose(){
   streets?.dispose();paths.dispose();
   root.traverse(o=>{
    const renderable=o as T.Mesh;
    if(!renderable.isMesh&&!(renderable as unknown as T.LineSegments).isLineSegments)return;
    renderable.geometry?.dispose();
    for(const mat of Array.isArray(renderable.material)?renderable.material:[renderable.material])mat.dispose();
   });
   root.removeFromParent();
   scene.background=baseBackground.clone();
   scene.environmentIntensity=baseEnvironment;
   scene.fog=baseFog;
   const hemi=lights.hemi as T.HemisphereLight;
   hemi.color.copy(baseHemiColor);hemi.groundColor.copy(baseHemiGround);
   hemi.intensity=baseHemi;lights.sun.intensity=baseSun;lights.fill.intensity=baseFill;
   (lights.sun as T.DirectionalLight).color.setHex(0xffefd6);
   (lights.fill as T.DirectionalLight).color.setHex(0xc1d8e0);
   if(savedSunPosition)(lights.sun as T.DirectionalLight).position.copy(savedSunPosition);
   renderer.toneMappingExposure=baseExposure;
  },
 };
}

export type OpeningAtmosphere=ReturnType<typeof createOpeningAtmosphere>;
