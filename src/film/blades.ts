import * as T from 'three';
import {randomSource} from '../model/garden';
import {SOUTH_LAWN as lawn} from '../model/groundLayout';
import {field,lawnLight} from '../model/southLayout';

/** The film passes within a metre of the sward. Grow loose tillers with
 * shared roots and a cross-grain lean. Distribution is fixed between frames. */
export function turf(budget=65500){
 const r=randomSource(7318),tau=Math.PI*2;
 const count=budget,max=count*5*9;
 const pos=new Float32Array(max),color=new Float32Array(max),normal=new Float32Array(max);
 let k=0;
 for(let i=0;i<count;i++){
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
    color[k]=red*l;color[k+1]=green*l;color[k+2]=blue*l;
    normal[k]=dx*(tip?.33:.67);normal[k+1]=tip?.944:.742;normal[k+2]=dz*(tip?.33:.67);
    k+=3;
   }
  }
 }
 const g=new T.BufferGeometry();
 for(const [key,attr] of Object.entries({position:pos,color,normal}))g.setAttribute(key,new T.BufferAttribute(attr.slice(0,k),3));
 const m=new T.MeshStandardMaterial({name:'Close grass',vertexColors:true,side:T.DoubleSide,roughness:.95});
 m.onBeforeCompile=s=>{s.fragmentShader=s.fragmentShader.replace('#include <normal_fragment_begin>',`
  #include <normal_fragment_begin>
  normal *= faceDirection;
 `);};
 const o=new T.Mesh(g,m);
 o.name='South lawn · close grass';o.receiveShadow=true;return o;
}
