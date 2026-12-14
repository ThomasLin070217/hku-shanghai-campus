import {groundMaterial} from './groundFinishes';
import {campusFont as font} from './fonts';
import {monumentGarden} from './photoDetails';
import {addMonumentFace} from './monumentFace';
import {COURTS,PITCH,subtractRects,promenadeCuts} from './groundLayout';
import * as T from 'three';
import {CALIBRATED_LAYOUT as CL} from './scaleCalibration';

import {TextGeometry} from 'three/addons/geometries/TextGeometry.js';

import {MONUMENT_NIGHT_POLE, VIDEO_DETAILS as V} from './videoDetailsParameters';
import type {BuildingSpec} from './campusParameters';

export function addVideoDetails(environment:T.Group,circulation:T.Group,sports:T.Group,buildings:Map<string,T.Group>,specs:BuildingSpec[],sportsZ:number){
 const root=new T.Group();root.name='Video_Observed_Exterior_Details';root.userData={source:'U03 00:00–03:08 / user IMG_4333.MOV',confidence:'observed-components; estimated dimensions and route placement'};environment.add(root);
 const mat=(name:string,color:number)=>new T.MeshStandardMaterial({name,color,roughness:.85});
 const stone=mat('Video pale stone',0xbfc2b2),dark=mat('Video basalt paving bands',0x5b6666),leaf=mat('Video leaf hedge',0x4d7142),wood=mat('Video tree bark and supports',0x645841),steel=mat('Video dark fence steel',0x586b67),white=mat('Video readable signage',0xf3f0dc),blue=mat('Video running track',0x3e6887);
 const glow=(name:string,color:number,intensity:number)=>{const m=mat('Night_'+name,color);m.emissive.setHex(color);m.emissiveIntensity=0;m.userData.nightIntensity=intensity;return m;};
 const warm=glow('warm lamps',0xffde9b,2.1),purple=glow('observed lavender facade strips',0xa99aff,1.1);
 function box(g:T.Object3D,name:string,w:number,h:number,d:number,x:number,y:number,z:number,m:T.Material){const o=new T.Mesh(new T.BoxGeometry(w,h,d),m);o.name=name;o.position.set(x,y,z);o.castShadow=true;o.receiveShadow=true;g.add(o);return o;}
 function label(g:T.Object3D,name:string,text:string,size:number,x:number,y:number,z:number,m:T.Material){const geo=new TextGeometry(text,{font,size,depth:.012,curveSegments:1});geo.computeBoundingBox();geo.translate(-geo.boundingBox!.max.x/2,0,0);const o=new T.Mesh(geo,m);o.name=name;o.position.set(x,y,z);g.add(o);return o;}
 function beam(a:T.Vector3,b:T.Vector3,w:number){const o=box(root,'Young_tree_support',w,a.distanceTo(b),w,0,0,0,wood);o.position.copy(a).add(b).multiplyScalar(.5);o.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),b.clone().sub(a).normalize());}
 function uplight(x:number,z:number){box(root,'Landscape_uplight_housing',.20,.14,.24,x,.11,z,steel);box(root,'Landscape_uplight_lens',.16,.035,.16,x,.19,z,warm);}
 function sapling(x:number,z:number){box(root,'Slender_deciduous_tree',.16,3.7,.16,x,1.85,z,wood);for(const s of [-1,1]){beam(new T.Vector3(x+s*.5,.04,z+.2),new T.Vector3(x,1.7,z),.05);beam(new T.Vector3(x,2.2,z),new T.Vector3(x+s*.8,3.6,z+s*.25),.06);box(root,'Sparse_voxel_leaves',.65,.7,.55,x+s*.5,3.5,z+s*.25,leaf);}uplight(x-.45,z+.25);}
 for(const [i,p] of V.promenade.entries()){
  const section=new T.Group();section.name=`R00${i+5}`;section.userData={sceneId:section.name,label:i?'北侧带状步道':'东侧带状步道',source:'U03',sourceFile:'src/model/videoDetails.ts'};root.add(section);
  const cuts=promenadeCuts(i);
  const paving=(name:string,r:{x:number;z:number;width:number;depth:number},height:number,y:number,m:T.Material)=>{for(const part of subtractRects(r,cuts))box(section,name,part.width,height,part.depth,part.x,y,part.z,m);};
  paving('Video_banded_promenade',p,V.pathHeight,V.pathHeight/2,groundMaterial(stone,'promenade',p.width/2-p.x,p.depth/2-p.z-.5));
  // The shortened north approach still carries its original 18 bands.
  const bandPitch=i===1?(p.depth-1.14)/17:2.6;
  for(let z=p.z-p.depth/2+.5;z<p.z+p.depth/2;z+=bandPitch)paving('Contrasting_cross_band',{x:p.x,z,width:p.width,depth:.32},.008,V.pathHeight+.004,dark);
  for(const side of [-1,1])paving('Walkway_drain',{x:p.x+side*(p.width/2-.035),z:p.z,width:.07,depth:p.depth},.012,V.pathHeight+.006,steel);
 }
 for(const p of V.hedgeCenters){box(root,'Trimmed_hedge_bed',1.65,.20,V.hedgeLength,p.x,.10,p.z,stone);box(root,'Low_voxel_hedge',1.55,.42,V.hedgeLength-.05,p.x,.41,p.z,leaf);sapling(p.x,p.z+2.3);}
 // Low linear beds along the northern facades leave the observed blue running strip unobstructed.
 for(const p of V.northernBeds){const x=p.x;box(root,'Northern_raised_bed',p.width,.32,2.6,x,.16,-90.5,stone);box(root,'Northern_low_hedge',p.width-.3,.45,2.3,x,.53,-90.5,leaf);uplight(x,-91.6);}
 const track=new T.Group();track.name='R010';track.userData={sceneId:'R010',label:'北侧蓝色跑道',sourceFile:'src/model/videoDetails.ts',source:'U03'};sports.add(track);
 const t=V.track;box(track,'Observed_blue_two_way_track',t.width,t.height,t.depth,t.x,t.height/2,t.z,blue);
 for(const s of [-1,1])box(track,'Track_white_edge',t.width,.009,.075,t.x,t.height+.006,t.z+s*(t.depth/2-.12),white);
 for(let x=-84;x<86;x+=3.5)box(track,'Track_dashed_centre',1.6,.009,.075,x,t.height+.006,t.z,white);
 // Drain channel separates the jogging surface from the pedestrian margin.
 box(track,'Track_side_drain',t.width,.012,.12,0,.07,t.z+t.depth/2+.10,steel);
 for(let x=-84;x<=84;x+=28)for(const lane of [-1,1]){const z=t.z+lane*.78;box(track,'Track_direction_arrow',.65,.01,.08,x,.074,z,white);for(const s of [-1,1]){const a=box(track,'Arrow_head',.42,.01,.07,x+lane*.18,.075,z+s*.12,white);a.rotation.y=lane*s*.6;}}

 // Retain the original mesh keys. Nine intermediate struts now reinforce
 // the adjacent tennis section instead of crossing the north access lane.
 const westEnd=COURTS[0].x+COURTS[0].width/2;
 for(let x=-24;x<79;x+=1.25){
  const px=x>westEnd&&x<PITCH.x-PITCH.width/2?x-11.875:Math.min(PITCH.x+PITCH.width/2-.02,x);
  box(sports,'Fine_vertical_court_mesh',.015,3.8,.025,px,2,sportsZ+13,steel);
 }
 // A dark windscreen is observed on a section, not asserted for every court fence.
 box(sports,'Observed_partial_court_windscreen',34,2.45,.035,0,2.5,sportsZ+13,steel);
 for(const x of [-78,-40,0,40,78]){box(root,'Court_light_pole',.13,6.1,.13,x,3.05,-102.5,steel);box(root,'Court_light_head',.6,.12,.35,x,6.12,-102.5,warm);}
 const steps=V.northernSteps,b=specs.find(b=>b.id===steps.building)!;
 for(let i=0;i<steps.count;i++){const y=(i+1)*steps.rise,z=b.z-b.depth/2-steps.run*(steps.count-i-.5);box(root,'Northern_door_step',steps.width,y,steps.run,b.x,y/2,z,stone);for(const side of [-1,1])box(root,'Recessed_step_light',.12,.07,.018,b.x+side*(steps.width/2-.2),y-.08,z-steps.run/2-.01,warm);}
 const sign=new T.Group();sign.name='CDS_Landscape_Monument';sign.userData={source:'U03 00:17 + U06 02:55 panel close-up + 20261116-P03 night lighting',dimensions:'estimated',placement:'approximate southwest of CDS-1'};sign.position.set(V.monument.x,0,V.monument.z);sign.rotation.y=V.monument.rotation;root.add(sign);
 box(sign,'Pale_stone_sign',V.monument.width,V.monument.height,V.monument.depth,0,V.monument.height/2,0,stone);
 box(sign,'Monument_grass_patch',5.2,.14,3.0,0,.07,.5,mat('U06 monument lawn',0x69964a));
 monumentGarden(sign);
 addMonumentFace(sign,V.monument);uplight(V.monument.x,V.monument.z+.8);
 const pole=MONUMENT_NIGHT_POLE;
 box(sign,'Monument_lamp_pole',pole.radius*2,pole.height,pole.radius*2,pole.localX,pole.height/2,pole.localZ,steel);
 box(sign,'Monument_lamp_head',.32,.095,.23,pole.localX+.12,pole.height,pole.localZ,steel);
 box(sign,'Monument_lamp_lens',.23,.025,.15,pole.localX+.12,pole.height-.052,pole.localZ,warm);
 const q=V.hallSign;box(root,'Building_6_wayfinding',q.width,q.height,q.depth,q.x,q.height/2,q.z,stone);box(root,'Building_6_number_panel',q.width-.10,.80,.025,q.x,q.height-.50,q.z+.125,steel);label(root,'Observed_building_6_number','6',.53,q.x,q.height-.75,q.z+.15,white);
 // A few observed path luminaires; no guessed fixtures spread across unseen streets.
 for(const z of [-42,-19,48]){box(root,'Walk_light_pole',.10,4.8,.10,CL.eastLampX,2.4,z,steel);box(root,'Walk_light_lamp',.35,.10,.42,CL.eastLampX,4.82,z,warm);}
 // Warm vestibule glazing preserves the existing frame and door rhythm.
 const cds=specs.find(b=>b.id==='B04')!,bd=buildings.get('B04')!;
 const vestibule=new T.Group();vestibule.name='Observed_Entrance_Light_And_Inlay';vestibule.userData={source:'U03 00:00–00:09 + 20261116-P04–P05',confidence:'lit-vestibule observed; panes simplified'};bd.add(vestibule);
 // Lighting now lives behind real clear glazing in the shallow lobby recess. No opaque facade overlay.
 const entranceLights = new T.Group();
 entranceLights.name='CDS_front_paving_lights';
 entranceLights.userData.source='20261116-P04, staggered layout estimated from the photographed forecourt';
 root.add(entranceLights);
 const points=[[-6.8,5.4],[-4.8,5.4],[-2.2,5.4],[.1,5.4],[2.45,5.4],[4.8,5.4],[6.9,5.4],[-3.9,7.15],[-1.4,7.15],[-2.0,3.9],[.6,3.9],[3.2,3.9]];
 // Retain the seven existing part keys. Add the other observed lights under a separate group.
 for(const [i,[x,z]] of points.entries())box(i<7?root:entranceLights,'Entrance_flush_ground_light',.095,.010,.095,cds.x+x,.090,cds.z+cds.depth/2+z,warm);
 // Visible low-level interior light bands are scenic facades, not navigable rooms.
 // Removed Night_side_glazing/Night_northern_glazing opaque surface patches; recessed lamps supply night depth.
 purple.userData={...purple.userData,dayColor:0x8b9491,nightColor:0xa99aff};purple.color.setHex(0x8b9491);
 for(const id of ['B01','B02']){const b=specs.find(s=>s.id===id)!,g=buildings.get(id)!;for(let z=-b.depth/2+.8;z<b.depth/2;z+=1.6)box(g,'Observed_vertical_LED',.035,b.height-8,.055,b.width/2+.53,(b.height+4)/2,z,purple);}
 root.userData.note='Video shows physical details. Layout and light intensity are adjustable approximations, not photometric survey.';
}
