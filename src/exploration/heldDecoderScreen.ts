import {CanvasTexture,Group,Mesh,MeshBasicMaterial,PlaneGeometry,SRGBColorSpace} from 'three';

export interface HeldDecoderFrame {
 progress:number; status:string; active:boolean; ready:boolean; inZone:boolean; perfect:boolean;
 at:number; from:number; to:number; perfectFrom:number; perfectTo:number;
}

/** One small, throttled texture on the existing MacBook display. World rendering is untouched. */
export function createHeldDecoderScreen(){
 let canvas:HTMLCanvasElement|null=null,ctx:CanvasRenderingContext2D|null=null,texture:CanvasTexture|null=null;
 let surface:Mesh<PlaneGeometry,MeshBasicMaterial>|null=null;
 let shown:Group|null=null,signature='',lastDraw=-Infinity;
 function detach(){surface?.removeFromParent();shown=null;signature='';}
 function update(model:Group|null,frame:HeldDecoderFrame|null,clock:number){
  if(!model||!frame){if(shown)detach();return false;}
  const hinge=model.getObjectByName('Lid_Hinge'),screen=model.getObjectByName('Screen');
  if(!hinge||!screen){if(shown)detach();return false;}
  if(!surface){
   canvas=document.createElement('canvas');canvas.width=512;canvas.height=320;
   ctx=canvas.getContext('2d');if(!ctx)return false;
   texture=new CanvasTexture(canvas);texture.colorSpace=SRGBColorSpace;
   surface=new Mesh(new PlaneGeometry(.275,.173),new MeshBasicMaterial({map:texture,toneMapped:false}));
   surface.name='Live_guardian_MacBook_display';
   surface.rotation.x=Math.PI/2;surface.position.copy(screen.position);surface.position.y-=.0012;
  }
  if(shown!==model){hinge.add(surface);shown=model;signature='';}
  const key=[frame.progress,frame.status,frame.active,frame.ready,frame.inZone,frame.perfect,frame.from,frame.to].join('|');
  if(key===signature&&(!frame.active||clock-lastDraw<1/30))return true;
  signature=key;lastDraw=clock;
  const c=ctx!,w=512,h=320;
  c.fillStyle='#081917';c.fillRect(0,0,w,h);
  c.fillStyle='#17322b';c.fillRect(0,0,w,48);
  c.fillStyle='#a7e9c5';c.font='bold 22px monospace';c.fillText('MACBOOK / L001',24,32);
  c.fillStyle='#d6f3dc';c.font='19px monospace';c.fillText('DEFENSE OVERRIDE',24,83);
  c.font='bold 32px monospace';c.textAlign='right';c.fillText(frame.progress+'%',488,88);c.textAlign='left';
  c.fillStyle='#243f37';c.fillRect(24,103,464,12);
  c.fillStyle='#90e3ac';c.fillRect(24,103,464*frame.progress/100,12);
  c.fillStyle='#e5f2e5';c.font='19px monospace';
  const words=frame.status.split(' ');let row='',y=153;
  for(const word of words){const next=row?row+' '+word:word;if(c.measureText(next).width>463&&row){c.fillText(row,24,y);y+=24;row=word;}else row=next;}
  if(row)c.fillText(row,24,y,464);
  if(frame.active){
   c.fillStyle='#243f37';c.fillRect(24,218,464,17);
   c.fillStyle=frame.inZone?'#f2ce76':'#aa8647';c.fillRect(24+464*frame.from,218,464*(frame.to-frame.from),17);
   c.fillStyle=frame.perfect?'#edffc4':'#e5dd9a';c.fillRect(24+464*frame.perfectFrom,216,464*(frame.perfectTo-frame.perfectFrom),21);
   if(!frame.ready){c.fillStyle='#fffdf2';c.fillRect(21+464*frame.at,213,6,27);}
  }
  c.fillStyle=frame.inZone?'#ffe294':'#95baaa';c.font='bold 19px monospace';c.fillText(frame.ready?'GET READY':'R  CALIBRATE',24,275);
  c.fillStyle=frame.progress===100?'#a7efb6':'#95baaa';c.fillText('Q  AGENT FREEZE',256,275);
  c.fillStyle='#9ab2a9';c.font='16px monospace';c.fillText('C  Stow MacBook',24,302);
  texture!.needsUpdate=true;return true;
 }
 return {update,detach,dispose(){detach();surface?.geometry.dispose();surface?.material.dispose();texture?.dispose();surface=null;texture=null;ctx=null;canvas=null;}};
}
