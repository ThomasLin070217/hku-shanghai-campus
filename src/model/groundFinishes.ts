import * as T from 'three';

// Metric repeats, authored in local X/Z metres. R01 forecourt, U03 promenade,
// U04 00:09 south approach, C02 lawn. The modules are estimates, not shop drawings.
const repeats={
 plaza:[6,3.6,320,192],
 entrance:[9.6,5.2,384,208],
 walk:[4.8,5.2,256,256],
 promenade:[4.2,5.2,224,288],
 granite:[3,3,128,128],
 asphalt:[4,4,192,192],
 south:[48,7,1536,224],
 turf:[14,14,384,384],
} as const;
type Finish=keyof typeof repeats;
const pixels=new Map<Finish,Uint8Array>();
function noise(x:number,y:number){
 let n=Math.imul(x,374761393)+Math.imul(y,668265263);
 n=Math.imul(n^(n>>>13),1274126177);
 return ((n^(n>>>16))>>>0)/4294967296;
}
function paint(kind:Finish){
 const [w,d,n,m]=repeats[kind];
 const data=new Uint8Array(n*m*4);
 for(let j=0;j<m;j++)for(let i=0;i<n;i++){
  const x=i*w/n,z=j*d/m;
  const grit=noise(i+7,j)-.5, fleck=noise(i>>1,j>>1)-.5;
  const grain=grit*15+fleck*7+(grit>.469?13:grit<-.476?-17:0);
  let r=0,g=0,b=0;
  if(kind==='turf'){
   // Irregular blades over larger, continuous patches of dry and new grass.
   const patch=9*Math.sin((i+2*j)*Math.PI/192)+6*Math.sin((3*i-j)*Math.PI/192);
   const tufts=30*(noise(i>>2,j>>2)-.5)+45*grit+24*fleck+patch;
   r=103+tufts;g=146+tufts*.85;b=48+tufts*.45;
  }else if(kind==='asphalt'){
   const c=70+grain*1.65+6*(noise(i>>3,j>>3)-.5);
   r=c;g=c+4;b=c+7;
  }else if(kind==='granite'){
   // The geometry already carries staggered edges and per-stone colours.
   r=g=b=241+grain;
  }else{
   const south=kind==='south',walk=kind==='walk',entry=kind==='entrance',axis=kind==='promenade';
   const rows=south?28:entry||walk||axis?8:12,cols=south?80:walk?5:entry?8:axis?6:10;
   const row=Math.floor(j*rows/m),stagger=(south||kind==='plaza')&&row%2 ? .5 : 0;
   const u=i*cols/n+stagger,v=j*rows/m;
   const col=Math.floor(u)%cols;
   const joint=Math.min((u%1)*w/cols,(v%1)*d/rows);
   const tint=noise(col+51,row)-.5;
   let c=(entry?201:south?158:walk||axis?187:168)+tint*(south?32:19)+grain;
   // The entrance already has modelled 1.20 × 0.65 m joints.
   if(!entry&&joint<.009)c-=south?40:32;
   else if(!entry&&joint<.028)c+=6;
   if(walk){
    // December lawn walk: broad cross-bands dominate, with finer seams underneath.
    const band=z%2.6;
    c+=(band<.72?25:band<.94?-12:-32);
    c+=tint*6;
   }
   if(south){
    const side=Math.abs(z-3.5);
    if(side<.24||Math.abs(side-2.6)<.18)c-=45;
    if(side>3.34)c=92+grain;
    // White opposing arrows and service covers in the paved arrival strip.
    const along=(x%24-12)*(z>3.5?1:-1),across=Math.abs(side-1.58);
    if((along>-.95&&along<.3&&across<.11)||(along>=.3&&along<1.02&&across<(1.02-along)*.61))c=236+grain;
    const radius=Math.hypot(x%24-5,z-5.85);
    if(radius<.34)c=radius>.29?54:85+grain+(i%3===0?20:0);
   }
   r=c;g=c+2+tint*3;b=c+4-tint*5;
  }
  const at=(j*n+i)*4;
  data[at]=T.MathUtils.clamp(r,0,255);data[at+1]=T.MathUtils.clamp(g,0,255);
  data[at+2]=T.MathUtils.clamp(b,0,255);data[at+3]=255;
 }
 return data;
}

// Only immutable pixels are cached across rebuilds. A site's materials own
// their GPU textures so disposing the old model cannot invalidate a new one.
export function groundMaterial(base:T.MeshStandardMaterial,kind:Finish,offsetX=0,offsetZ=0){
 const [w,d,n,m]=repeats[kind];
 if(!pixels.has(kind))pixels.set(kind,paint(kind));
 const map=new T.DataTexture(pixels.get(kind)!,n,m);
 map.name='Campus_'+kind;map.colorSpace=T.SRGBColorSpace;
 map.wrapS=map.wrapT=T.RepeatWrapping;
 map.generateMipmaps=true;map.minFilter=T.LinearMipmapLinearFilter;
 map.magFilter=T.NearestFilter;map.anisotropy=4;map.needsUpdate=true;
 const mat=base.clone();
 mat.map=map;mat.color.setHex(0xffffff);mat.metalness=0;
 mat.roughness=kind==='granite' ? .83 : .94;
 mat.userData.groundUV=[w,d,offsetX,offsetZ];
 return mat;
}

// Apply after sibling batching. Split paving at intersections must keep the
// same phase, even when a surviving piece has its own object translation.
export function projectGround(mesh:T.Mesh){
 if(Array.isArray(mesh.material))return false;
 const grid=mesh.material.userData.groundUV;
 if(!grid)return false;
 const [w,d,ox,oz]=grid,p=mesh.geometry.getAttribute('position');
 const uv=new Float32Array(p.count*2);
 for(let i=0;i<p.count;i++){
  uv[2*i]=(p.getX(i)+mesh.position.x+ox)/w;
  uv[2*i+1]=(p.getZ(i)+mesh.position.z+oz)/d;
 }
 mesh.geometry.setAttribute('uv',new T.BufferAttribute(uv,2));
 return true;
}
