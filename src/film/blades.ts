import * as T from 'three';
import type {Sight} from '../viewer/sight';
import {randomSource} from '../model/garden';
import {SOUTH_LAWN as lawn} from '../model/groundLayout';
import {field,lawnLight} from '../model/southLayout';

/** The film passes within a metre of the sward. Grow loose tillers with
 * shared roots and a cross-grain lean. Distribution is fixed between frames. */
export function turf(budget=65500){
 const r=randomSource(7318),tau=Math.PI*2;
 const count=budget,max=count*5*9;
 const pos=new Float32Array(max),color=new Uint8ClampedArray(max),normal=new Int8Array(max);
 let k=0;
 const ends:number[]=[];
 for(let i=0;i<count;i++){
  if(i===Math.ceil(count*.666)||i===Math.ceil(count*.892))ends.push(k);
  // Overlap three densities. The Gaussian tails remove the old square density boundary.
  const reach=i<count*.666?1:i<count*.892?3.8:10;
  const x=(r()+r()+r()-1.5)*2.84*reach;
  const z=i<count*.892?92.23+(r()+r()+r()-1.62)*2.69*reach:10+r()*84;
  if(Math.abs(x)>lawn.halfWidth-.026||z>93.97||z<10.04||
    Math.hypot(Math.max(Math.abs(x)-11,0),Math.max(z-91,0))>2.96)continue;
  const t=lawnLight(x,z),tuft=field(x*10,z*10);
  if(r()<t.wear*.26)continue;
  const angle=field(x*2,z*1.7)*6.65,lean=.21+.46*tuft;
  const long=(.015+.018*r()+.012*t.vigour)*(.65+.64*tuft)*(1-t.wear*.26);
  const height=lawn.top-.002;
  const baseLight=(.69+.57*r())*(.74+.43*tuft);
  const blades=3+Math.floor(r()*3);
  for(let b=0;b<blades;b++){
   const a=tau*r(),dx=Math.cos(a),dz=Math.sin(a),h=long*(.5+.7*r());
   const sweepX=Math.cos(angle)*lean+.62*dx,sweepZ=Math.sin(angle)*lean+.62*dz;
   const xx=x+(r()-.5)*.017,zz=z+(r()-.5)*.017;
   const w=.0011+.0017*r(),side=a+r()*1.42-.71;
   const ex=-Math.sin(side)*w,ez=Math.cos(side)*w;
   const amber=r()<.035+.51*t.wear+.11*(1-t.vigour);
   const intensity=baseLight*(.68+.73*r());
   const red=t.r*(amber?.45:.212)*intensity,green=t.g*(amber?.412:.395)*intensity;
   const blue=t.b*(amber?.204:.064)*intensity;
   for(let j=0;j<3;j++){
    const tip=j===2,edge=j===0?-1:1,l=tip?1.45:j?.48:.26;
    pos[k]=xx+(tip?h*sweepX:edge*ex);
    pos[k+1]=height+(tip?h:0);
    pos[k+2]=zz+(tip?h*sweepZ:edge*ez);
    color[k]=red*l*127.5;color[k+1]=green*l*127.5;color[k+2]=blue*l*127.5;
    normal[k]=Math.round(dx*(tip?.33:.67)*127);normal[k+1]=tip?120:94;normal[k+2]=Math.round(dz*(tip?.33:.67)*127);
    k+=3;
   }
  }
 }
 ends.push(k);
 const m=new T.MeshStandardMaterial({name:'Close grass',vertexColors:true,side:T.DoubleSide,roughness:.95});
 m.onBeforeCompile=s=>{
  s.vertexShader=s.vertexShader.replace('#include <color_vertex>','#include <color_vertex>\n vColor.rgb *= 2.0;');
  s.fragmentShader=s.fragmentShader.replace('#include <normal_fragment_begin>',`
  #include <normal_fragment_begin>
  normal *= faceDirection;
 `);};
 // Prefixes are evenly scattered within each density band, so the number
 // of subpixel blades can change gradually, with no moving rings or uploads.
 const group=new T.Group();group.name='South lawn · close grass';
 let start=0;
 const fields=ends.map(end=>{
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.BufferAttribute(pos.slice(start,end),3));
  g.setAttribute('color',new T.BufferAttribute(new Uint8Array(color.slice(start,end).buffer),3,true));
  g.setAttribute('normal',new T.BufferAttribute(normal.slice(start,end),3,true));
  start=end;
  const o=new T.Mesh(g,m);o.receiveShadow=true;group.add(o);
  g.computeBoundingBox();return o;
 });
 const focus=new T.Vector3(0,lawn.top,91.8);
 function update(sight?:Sight){
  for(const o of fields){
   const g=o.geometry,b=g.boundingBox!;
   const d=sight?b.distanceToPoint(sight.eye):0;
   // Two thirds of the film budget sits in the few metres around
   // the letters. The large outer bounding box is a poor proxy here.
   const focusDistance=sight?sight.eye.distanceTo(focus):0;
   const density=1-(o===fields[0]?T.MathUtils.smoothstep(focusDistance,2.3,10):
    T.MathUtils.smoothstep(d,2.8,16));
   const vertices=Math.floor(g.attributes.position.count*density*density/3)*3;
   o.visible=vertices>0&&(!sight||sight.sees(b));
   g.setDrawRange(0,vertices);
  }
 }
 return {group,update};
}
