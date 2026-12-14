import * as T from 'three';
import type {BuildingSpec} from './campusParameters';

// C08 shows the west sign suspended in front of a shaded gallery and a separate,
// flush east curtain wall. Depths, joints and colours are fits to the photograph.
export function finishAuditorium(frame:T.Group,east:T.Group,west:T.Group,s:BuildingSpec){
 const W=s.width,H=s.height,F=s.depth/2;
 const details=new T.Group();details.name='Auditorium_south_detail';
 details.userData={source:'C08 · references/photos/07-Main-Site-3-scaled.jpeg',sourceFile:'src/model/auditorium.ts',confidence:'visible construction, estimated dimensions and finishes'};
 frame.add(details);
 const finish=(name:string,color:number,metalness=.06)=>new T.MeshStandardMaterial({name,color,metalness,roughness:.73});
 const chalk=finish('Ivory hall fascia',0xe0e2df),seam=finish('Hall panel joint',0x828f99);
 const bronze=finish('Hall charcoal frame',0x28333b,.38),reveal=finish('Hall shaded soffit',0x46525b);
 const limestone=finish('Ivory hall facing',0xb4b9b7),glint=finish('Hall aluminium trim',0x96abba,.38);
 const cool=finish('Hall blue reveal',0x456081),deep=finish('Hall shadow bay',0x24394e);
 const warm=finish('Ivory internal lining',0xb3ada0);
 function box(name:string,w:number,h:number,d:number,x:number,y:number,z:number,m:T.Material){
  const o=new T.Mesh(new T.BoxGeometry(w,h,d),m);
  o.name=name;o.position.set(x,y,z);o.castShadow=o.receiveShadow=true;details.add(o);
  return o;
 }
 // Slim face caps, dark recess and staggered slab shadows behind the glass.
 // Keep glazing on its original plane and retain its individually authored keys.
 for(const facade of [east,west]){
  facade.traverse(o=>{
   if(!(o instanceof T.Mesh))return;
   if(o.name==='Mullion'||o.name==='Floor_separator'){
    o.material=facade===west?bronze:glint;
    if(o.name==='Mullion')o.scale.x=.65;else o.scale.y=.50;
   }
   if(o.name==='Recess_back')o.material.color.copy((facade===west?deep:cool).color);
  });
 }
 for(const o of frame.children)if(o instanceof T.Mesh&&o.name==='Wide_frame'&&o.position.z>0)o.material=chalk;
 // This detail set fits the full-height hall with the sign at 19 m.
 if(H<21)return;
 const z=F+1.155;
 for(const side of [-1,1]){
  box('Fascia_side_return',1.06,H-10,3.86,side*(W/2-.54),(H+8)/2,F-2.26,chalk);
 }
 for(const y of [8.6,H-.6])for(let i=1;i<8;i++)
  box('Fascia_vertical_joint',.024,1.29,.016,W*(i/8-.5),y,z,seam);
 for(const side of [-1,1])for(let i=1;i<4;i++)
  box('Fascia_horizontal_joint',1.28,.026,.016,side*(W/2-.5),9.25+(H-10.5)*i/4,z,seam);
 // Roof returns and beams project forward from the recessed entry glazing.
 const westX=-W*.25;
 for(let j=0;j<4;j++){
  box('Gallery_roof_beam',W*.46,.19,.20,westX,H-1.56,F-.29-j*1.08,bronze);
  if(j<3)box('Gallery_skylight',W*.45,.04,.86,westX,H-1.37,F-.83-j*1.08,chalk);
 }
 for(let i=0;i<5;i++){
  const x=westX+W*.445*(i/4-.5);
  box('Gallery_suspended_fin',.072,H-10.65,.105,x,(H+7.65)/2,F-.58,bronze);
 }
 for(const y of [18.32,19.35,20.4])
  box('Hall_letter_carrier',W*.415,.055,.18,westX,y,F-.445,bronze);
 for(const x of [westX-W*.18,westX+W*.18]){
  box('Hall_sign_stay',.068,H-19.75,.1,x,(H+16.85)/2,F-.43,bronze);
 }
 box('Gallery_entry_canopy',W*.29,.22,2.3,westX,12.34,F-2.36,bronze);
 box('Gallery_canopy_reveal',W*.29,.09,2.14,westX,12.185,F-2.42,reveal);
 for(const dx of [-2.8,-1.4,0,1.4,2.8])box('Gallery_door_stile',.06,3.1,.085,westX+dx,10.62,F-3.36,glint);
 // C08: different depths behind the eastern five rows of glass. The lower
 // gallery shows pale lining, the upper storey recedes into shadow.
 const w=W*.47/7,row=(H-10)/5;
 for(let j=0;j<5;j++)for(let i=0;i<7;i++){
  const x=W*.005+w*(i+.5),y=9+row*(j+.5);
  const face=j<2&&i>2?warm:i>4||j===2?deep:cool;
  box('East_gallery_reveal',w-.05,row-.1,.06,x,y,F-1.80-(i%3)*.14,face);
  box('East_gallery_reveal_fin',.065,row-.1,1.37,x-w*.36,y,F-1.03,i%3===1?limestone:reveal);
 }
 for(const j of [1,2,4]){
  const y=9+row*j;
  box('East_gallery_slab',W*.467,.21,1.88,W*.24,y-.08,F-1.03,j===2?chalk:limestone);
  box('East_gallery_shadow',W*.467,.09,1.52,W*.24,y-.232,F-1.14,deep);
 }
 // The secondary flight is visible within the closed west recess. The
 // campaign's accessible B06 office and its doorway occupy the opposite bay.
 const run=Math.min(4.65,F*.24),steps=20;
 for(let i=0;i<steps;i++){
  const top=5.1+3.8*(i+1)/steps;
  box('Recessed_hall_stair',W*.26,top-5,run/steps,westX,(top+5)/2,F+.22-run*(i+.5)/steps,i%2?reveal:seam);
 }
 for(const k of [-1,0,1]){
  const x=westX+k*W*.129;
  const rail=box('Inner_flight_rail',.065,.08,Math.hypot(run,3.8),x,7.92,F+.22-run/2,bronze);
  rail.rotation.x=Math.atan2(3.8,run);
  for(let i=0;i<=4;i++)box('Inner_flight_post',.064,.94,.064,x,5.56+3.8*i/4,F+.22-run*i/4,bronze);
 }
 for(const side of [-1,1])box('Undercroft_column',.68,7.93,.82,side*W*.385,3.965,F-.25,limestone);
 for(let i=0;i<12;i++)box('Undercroft_soffit',W/12-.03,.09,2.38,W*((i+.5)/12-.5),7.91,F-.055,limestone);
}
