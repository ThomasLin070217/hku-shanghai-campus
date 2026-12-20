import {createCanvas} from '@napi-rs/canvas';
import {writeFileSync} from 'node:fs';
import {lawnLight} from '../src/model/southLayout';
import {SOUTH_LAWN as lawn} from '../src/model/groundLayout';

// Linear data, packed in RGB. No directional sunlight, moving shadows, time
// of day or camera information is baked into these reusable surfaces.
function bake(name:string,w:number,h:number,sample:(u:number,v:number)=>number[]){
 const canvas=createCanvas(w,h),ctx=canvas.getContext('2d'),im=ctx.createImageData(w,h);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const c=sample((x+.5)/w,(y+.5)/h),offset=(y*w+x)*4;
  for(let i=0;i<3;i++)im.data[offset+i]=255*c[i];
  im.data[offset+3]=255;
 }
 ctx.putImageData(im,0,0);
 const bytes=canvas.toBuffer('image/png');
 writeFileSync(new URL('../assets/render/'+name+'.png',import.meta.url),bytes);
 console.log(name,w,h,bytes.length);
}
bake('lawn-light',156,444,(u,v)=>{
 const c=lawnLight((u*2-1)*lawn.halfWidth,lawn.north+(lawn.south-lawn.north)*v);
 return [c.r/2,c.g/2,c.b/2];
});
// Shared, tiling 16x16 window bays. Coverage and recess shading, room
// brightness and lamp mask are independent so dusk can still animate.
function random(x:number,y:number){
 const n=Math.sin(37.21*x+17.4*y)*13758.956;
 return n-Math.floor(n);
}
bake('bay-windows',512,512,(u,v)=>{
 const x=u*16,y=v*16,i=Math.floor(x),j=Math.floor(y),fx=x-i,fy=y-j;
 const room=random(Math.floor(i*.3),j),variation=random(i+45,j);
 const edge=Math.min(Math.min(fx,1-fx)-.0275,Math.min(fy,1-fy)-.034);
 const glass=Math.max(0,Math.min(1,.5+32*edge));
 const ao=1-.18*Math.exp(-Math.max(edge,0)*19);
 const brightness=(.61+room*.54+.09*variation+.14*fy+(room>.83&&fy>.51?.22:0))*ao;
 return [glass,brightness/1.6,room>.75?(.24+.43*variation)*(.67+.31*fy):0];
});
