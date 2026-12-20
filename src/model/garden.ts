import * as T from 'three';

// Fixed, repeatable botanical variation. Nothing uses sorting or spatial positions for identity.
export function randomSource(seed:number){
 return ()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296};
}
const tau=2*Math.PI;
const v=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);

/** Painted branchlets in a cutout atlas. DataTexture also works in the offline GLB exporter. */
export function leaves(){
 const n=256,data=new Uint8Array(n*n*4),r=randomSource(149);
 function ellipse(x:number,y:number,a:number,b:number,angle:number,tone:number){
  const co=Math.cos(angle),si=Math.sin(angle);
  for(let j=Math.max(0,Math.floor(y-a));j<=Math.min(n-1,y+a);j++)
  for(let i=Math.max(0,Math.floor(x-a));i<=Math.min(n-1,x+a);i++){
   const dx=i-x,dy=j-y,u=(dx*co+dy*si)/a,w=(dy*co-dx*si)/b;
   if(u*u+w*w>1)continue;
   const k=(j*n+i)*4;
   const c=tone*(w<0?.86:1)*(1+.08*u);
   data[k]=Math.min(255,c*1.01);data[k+1]=Math.min(255,c*1.04);
   data[k+2]=Math.min(255,c*.87);data[k+3]=255;
  }
 }
 function branch(x:number,y:number,angle:number,len:number,depth:number){
  const dx=Math.cos(angle),dy=Math.sin(angle);
  ellipse(x+dx*len/2,y+dy*len/2,len*.51,depth?1.75:1,angle,100);
  for(let i=1;i<9;i++){
   const offset=len*i/9,a=angle+((i%2)*2-1)*(.38+.8*r());
   const xx=x+dx*offset,yy=y+dy*offset;
   if(depth)branch(xx,yy,a,(.45+r()*.35)*len,depth-1);
   else {
    const h=7+r()*9;
    ellipse(xx+h*.63*Math.cos(a),yy+h*.63*Math.sin(a),h,h*(.30+r()*.21),a,117+120*r());
   }
  }
 }
 branch(128,3,Math.PI/2,168,1);
 branch(120,40,1.9,136,1);
 branch(121,44,1.16,132,1);
 // Extend RGB to empty texels before filtering the cutout.
 for(let i=0;i<data.length;i+=4)if(!data[i+3])data[i]=data[i+1]=data[i+2]=146;
 const tex=new T.DataTexture(data,n,n);tex.name='Branchlets';tex.colorSpace=T.SRGBColorSpace;
 tex.magFilter=T.LinearFilter;tex.minFilter=T.LinearMipmapLinearFilter;tex.generateMipmaps=true;tex.needsUpdate=true;
 return tex;
}

/** Distribute intersecting sprays over a crown, shading the underside and the interior. */
export function crown(w:number,h:number,d:number,count:number,r:()=>number,shrub=false){
 const pos:number[]=[],normal:number[]=[],uv:number[]=[],color:number[]=[],idx:number[]=[];
 for(let i=0;i<count;i++){
  const a=tau*r(),y=r()*2-1,l=Math.sqrt(1-y*y),radius=Math.pow(r(),.33);
  const dir=v(Math.cos(a)*l,y,Math.sin(a)*l);
  const p=dir.clone().multiplyScalar(.47*radius);
  if(shrub){p.x=r()-.5;p.z=r()-.5;p.y=.32*r()-.08}
  const up=v(Math.cos(a)*(.32+.68*r()),.18+r()*.95,Math.sin(a)*(.32+.68*r())).normalize();
  const across=v(Math.sin(a),0,-Math.cos(a)).applyAxisAngle(up,(r()-.5)*1.9);
  const length=(shrub?Math.min(1,h*1.48):Math.min(w,h,d)*.75)*(.48+r()*.64);
  const cp=p.multiply(v(w,h,d)),tint=(.68+r()*.53)*(shrub?.84:1+dir.y*.23)*(.75+.36*radius);
  for(const [u,t] of [[0,0],[1,0],[1,1],[0,1]]){
   const coord=cp.clone().addScaledVector(up,length*(t-.48)).addScaledVector(across,length*(u-.5)*.97);
   pos.push(...coord.toArray());uv.push(u,t);
   const norm=dir.clone().add(v(0,shrub?1.1:.55,0)).addScaledVector(across,u-.5).normalize();
   normal.push(...norm.toArray());
   const lum=tint*(.42+.58*t);
   color.push(lum,lum,.93*lum);
  }
  const j=i*4;idx.push(j,j+1,j+2,j,j+2,j+3);
 }
 const g=new T.BufferGeometry();
 for(const [key,a] of Object.entries({position:pos,normal,uv,color}))g.setAttribute(key,new T.Float32BufferAttribute(a,key==='uv'?2:3));
 g.setIndex(idx);return g;
}

export function plantGarden(root:T.Group){
 const atlas=leaves(),r=randomSource(1911),mats=new Map<T.Material,T.Material>();
 root.traverse(o=>{
  if(!(o instanceof T.Mesh))return;
  const name=o.name,mat=o.material as T.MeshStandardMaterial;
  if(!mat?.isMeshStandardMaterial)return;
  const tree=/Block_leaf_cluster|tree_crown|Sparse_voxel_leaves/.test(name);
  const shrub=/Plant foliage|Video leaf hedge|Monument foliage|Axis leaf|Tree foliage|U06 hedge|U06 foliage|U08 perimeter low hedge/.test(mat.name);
  const limb=/^(Block_tree_trunk|Young_tree_(trunk|branch|support)|Slender_deciduous_tree|Court_tree_(branch|trunk|brace)|Monument_tree_(stem|branch))$/.test(name);
  if(!tree&&!shrub&&!limb)return;
  const geo=o.geometry;geo.computeBoundingBox();
  const size=geo.boundingBox!.getSize(v()),center=geo.boundingBox!.getCenter(v());
  const {x:w,y:h,z:d}=size;
  if(limb){
   o.geometry=new T.CylinderGeometry(Math.min(w*.27,.073),Math.min(w*.55,.16),h,9).translate(center.x,center.y,center.z);
   mat.color.setHex(0x574535);
  }else{
   if(!mats.has(mat)){
    const m=mat.clone();m.map=atlas;m.alphaTest=.36;m.side=T.DoubleSide;m.vertexColors=true;
    m.metalness=0;m.roughness=.94;m.color.multiplyScalar(1.48);
    if(tree)m.color.setHex(0x75974a);
    if(mat.name==='Monument foliage 5')m.color.setHex(0xff7b53);
    mats.set(mat,m);
   }
   o.material=mats.get(mat);
   const perimeter=name==='Perimeter_hedge_block';
   const count=tree?(name==='Block_leaf_cluster'?86:130):Math.max(10,Math.ceil(w*d*(perimeter?5:Math.min(230,34/(h+.13)))));
   const spread=name==='Sparse_voxel_leaves'?3.6:name==='Layered_block_shrub'&&o.position.y>3?1.86:tree?1.2:1;
   o.geometry=crown(w*spread,h*spread,d*spread,count,r,!tree).translate(center.x,center.y,center.z);
   o.castShadow=o.receiveShadow=true;
  }
  if(o.userData.authorParts)throw Error('Garden pass requires pre-batch vegetation');
 });
}
