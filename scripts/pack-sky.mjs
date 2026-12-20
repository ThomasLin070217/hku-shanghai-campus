// Convert the source panorama to a compact lighting lookup, preserving
// luminance above 1 for reflections. Average linear radiance before encoding.
import {readFileSync,writeFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import {FloatType} from 'three';
import {HDRLoader} from 'three/addons/loaders/HDRLoader.js';
const src=readFileSync('assets/environment/zhangjiang.hdr');
const {data,width,height}=new HDRLoader().setDataType(FloatType).parse(
 src.buffer.slice(src.byteOffset,src.byteOffset+src.byteLength));
if(width!==2048||height!==1024)throw Error('Unexpected environment dimensions');
const side=1024,rows=side/2,area=side*rows;
const buffer=Buffer.alloc(area*6);
function logRadiance(i){
 const linear=(data[i]+data[i+4]+data[i+width*4]+data[i+(width+1)*4])*.25;
 return Math.log2(1+linear*32);
}
for(let c=0;c<3;c++)for(let y=0;y<rows;y++){
 let previous=0;
 for(let x=0;x<side;x++){
  const i=8*(y*width+x);
  const green=logRadiance(i+1);
  const value=Math.round(c===1?96*green:64*(logRadiance(i+c)-green));
  buffer.writeInt16LE(value-previous,2*(area*c+y*side+x));
  previous=value;
 }
}
const packed=gzipSync(buffer,{level:9});
writeFileSync('assets/render/sky.bin',packed);
console.log('HDR lookup',side,rows,packed.byteLength,'bytes');
