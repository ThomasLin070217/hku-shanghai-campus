import * as T from 'three';
import {STUDENT} from '../characters/config';

/** A short-lived prop, not an inventory item. Camera and player rigs are never re-equipped. */
function invitationPaper(){
 const canvas=document.createElement('canvas');canvas.width=1080;canvas.height=760;
 const c=canvas.getContext('2d')!;
 let seed=143;
 const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 const paper=c.createRadialGradient(500,305,35,515,360,686);
 paper.addColorStop(0,'#fff1d2');paper.addColorStop(.78,'#f1d29a');paper.addColorStop(.96,'#cf9855');paper.addColorStop(1,'#92562c');
 c.fillStyle=paper;c.fillRect(0,0,1080,760);
 // A few longer pulp fibres and the shadow of two imperfect real folds (tiled pattern avoids 33k main-thread draw calls).
 const grainTile=document.createElement('canvas');grainTile.width=128;grainTile.height=128;
 const gc=grainTile.getContext('2d');
 if(gc){
  for(let i=0;i<660;i++){
   gc.fillStyle=rnd()<.5?'#693f1813':'#fffff838';
   gc.fillRect(128*rnd(),128*rnd(),rnd()*6+.3,rnd()*1.8+.5);
  }
  const pat=c.createPattern(grainTile,'repeat');
  if(pat){c.fillStyle=pat;c.fillRect(0,0,1080,760);}
 }
 for(const y of [247,516]){
  const f=c.createLinearGradient(0,y-16,0,y+18);
  f.addColorStop(0,'#7e431900');f.addColorStop(.48,'#8b521721');f.addColorStop(.5,'#fffce365');f.addColorStop(1,'#fbdca000');
  c.fillStyle=f;c.fillRect(0,y-16,1080,34);
 }
 c.strokeStyle='#936130';c.lineWidth=3;c.strokeRect(32,32,1016,696);c.lineWidth=1.2;c.strokeRect(41,41,998,678);
 for(const x of [53,1027])for(const y of [53,707]){
  c.save();c.translate(x,y);c.rotate(Math.PI/4);c.fillStyle='#8e5e2f';c.fillRect(-8,-8,16,16);c.restore();
 }
 function label(s:string,y:number,font:string,ink='#38271d'){
  c.textAlign='center';c.font=font;c.fillStyle=ink;c.fillText(s,540,y,925);
 }
 label('THE UNIVERSITY OF HONG KONG',125,'bold 32px Georgia, serif','#664425');
 label('S H A N G H A I    /    2 0 3 0',172,'bold 23px Georgia, serif','#8a5629');
 label('You are cordially invited to',274,'italic 37px Georgia, serif');
 label('High Table Dinner',386,'italic bold 96px Georgia, serif');
 label('Student Ambassador',456,'36px Georgia, serif');
 c.fillStyle='#95602c';c.fillRect(270,496,540,2);
 label('BUILDING 5     ·     18:00',560,'bold 32px Georgia, serif');
 c.save();c.translate(540,639);c.rotate(-.14);
 for(let i=0;i<23;i++){
  c.fillStyle='#822c1e';c.beginPath();c.arc(41*Math.sin(i*2*Math.PI/23),41*Math.cos(i*2*Math.PI/23),12+rnd()*4,0,Math.PI*2);c.fill();
 }
 const seal=c.createRadialGradient(-14,-16,4,0,0,52);
 seal.addColorStop(0,'#c95938');seal.addColorStop(1,'#741b16');c.fillStyle=seal;c.beginPath();c.arc(0,0,48,0,Math.PI*2);c.fill();
 c.strokeStyle='#ce7c45';c.lineWidth=2.5;c.beginPath();c.arc(0,0,39,0,Math.PI*2);c.stroke();
 c.fillStyle='#efb983';c.font='bold 24px Georgia';c.fillText('HKU',0,9);c.restore();
 const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;map.anisotropy=4;
 return map;
}

export function createInvitation(camera:T.PerspectiveCamera,socket?:T.Group){
 const sheet=new T.PlaneGeometry(.38,.2674,28,16),p=sheet.attributes.position;
 for(let i=0;i<p.count;i++){
  const x=p.getX(i),y=p.getY(i);
  p.setZ(i,.005*Math.cos(22*x)+.003*Math.sin(y*38+x*14));
  if(Math.abs(y)>.133)p.setY(i,y+Math.sin(330*x)*.00065);
 }
 const map=invitationPaper(),face=new T.MeshBasicMaterial({map,transparent:true,depthTest:false,depthWrite:false,side:T.DoubleSide,toneMapped:false});
 const prop=new T.Group();prop.name='Ambassador_invitation';camera.add(prop);
 const page=new T.Mesh(sheet,face);page.name='Vellum_invitation';page.renderOrder=1002;prop.add(page);
 const handSheet=socket?new T.Mesh(sheet,new T.MeshBasicMaterial({map,side:T.DoubleSide,toneMapped:false})):null;
 if(handSheet&&socket){
  handSheet.name='Carried_invitation';handSheet.position.set(-.08,-.07,.06);handSheet.rotation.set(.05,1.35,-.18);
  handSheet.scale.setScalar(.68);socket.add(handSheet);handSheet.visible=false;
 }
 const cube=new T.BoxGeometry(),paints=[STUDENT.coat,STUDENT.shirt,STUDENT.skin].map(color=>new T.MeshBasicMaterial({color,depthTest:false,depthWrite:false,transparent:true,toneMapped:false}));
 for(const side of [-1,1]){
  const grip=(color:number,x:number,y:number,z:number,w:number,h:number,d:number,tilt:number,order:number)=>{
   const mesh=new T.Mesh(cube,paints[color]);mesh.scale.set(w,h,d);mesh.position.set(side*x,y,z);
   mesh.rotation.z=side*tilt;mesh.renderOrder=order;prop.add(mesh);
  };
  grip(0,.249,-.256,-.019,.077,.29,.064,.33,999);
  grip(1,.205,-.135,-.016,.079,.036,.063,.33,1000);
  grip(2,.193,-.092,-.013,.062,.076,.051,.33,1001);
  grip(2,.172,-.086,.015,.038,.054,.024,.36,1003);
 }
 prop.visible=false;
 return{
  show(mode:'title'|'held'|'third'|'off',t:number,exit=0){
   if(handSheet)handSheet.visible=mode==='third';
   prop.visible=mode==='title'||mode==='held';
   if(!prop.visible)return;
   const title=mode==='title',a=camera.aspect,portrait=a<.9;
   const h=2*.43*Math.tan(T.MathUtils.degToRad(camera.fov*.5));
   const scale=h/.38*(title?Math.min(.72,portrait?a*.70:a*.39):Math.min(.43,a*.36));
   prop.scale.setScalar(scale);
   prop.position.set((title?(portrait?0:.207):.245)*h*a,(title?(portrait?-.033:-.045):-.401)*h+h*(.006*Math.sin(t*1.9)-exit*.95),-.43);
   prop.rotation.set(-.13+.018*Math.sin(t*1.17)-exit*.6,title?-.10:-.18,(title?-.056:-.105)+.012*Math.cos(t*1.4));
  },
  dispose(){prop.removeFromParent();handSheet?.removeFromParent();handSheet?.material.dispose();sheet.dispose();cube.dispose();map.dispose();face.dispose();paints.forEach(m=>m.dispose());},
 };
}
