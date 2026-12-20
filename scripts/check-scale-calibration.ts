import * as T from 'three';
import {OCULUS,oculusDeck} from '../src/model/videoFollowup';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {BUILDINGS,SITE} from '../src/model/campusParameters';
import {SCALE_CALIBRATION as SC,CALIBRATED_LAYOUT as CL} from '../src/model/scaleCalibration';
import {VIDEO_DETAILS as V} from '../src/model/videoDetailsParameters';
import {buildSite} from '../src/model/buildSite';
import {createNavigation} from '../src/exploration/navigation';
import {CampusGame} from '../src/exploration/game';
import {CharacterPhysics} from '../src/exploration/physics';
import {EXPLORATION as C} from '../src/exploration/config';
const b=(id:string)=>BUILDINGS.find(b=>b.id===id)!;
const readings=JSON.parse(readFileSync('references/scale-calibration/measurements.json','utf8')).measurements;
const values=[b('B04').width,b('B04').depth,b('B03').width,b('B03').z-b('B04').z,b('B05').width,b('B05').x-b('B07').x,b('B07').width,SITE.width];
const measured=readings.map((r:any,i:number)=>{assert.ok(Math.abs(values[i]-r.metres)<=r.practicalUncertaintyMetres,`${r.id} exceeds measurement tolerance`);return {id:r.id,ruler:r.metres,model:values[i],withinTolerance:true};});
const nav=createNavigation(BUILDINGS,SITE),asset=buildSite(),game=new CampusGame(nav,BUILDINGS);
for(const spec of BUILDINGS){
 const model=asset.byId.get(spec.id)!;
 assert.deepEqual(model.position.toArray(),[spec.x,0,spec.z]);
 assert.ok(nav.contacts(spec.x,spec.z,0).some(o=>o.name.startsWith(spec.id+'/')));
}
// R04 west roof bounds in the original 1698 x 980 image. Scale the Y
// difference with the measured east pair, never with the viewport width.
const anchor=readings.find((r:{id:string})=>r.id==='SM04');
const westPx=(508+645-205-377)/2;
const westMetres=westPx*anchor.metres/Math.abs(anchor.endpointsCSSPixels[1][1]-anchor.endpointsCSSPixels[0][1]);
assert.equal(b('B03').z-b('B04').z,anchor.metres);
assert.ok(Math.abs(b('B02').z-b('B01').z-westMetres)<1);
assert.equal(b('B07').x-b('B05').x,-SC.columnCentreSpacing);
for(const id of ['B02','B03']){
 const spec=b(id),north=spec.z-spec.depth/2;
 const inside=(z:number)=>nav.contacts(spec.x,z,0).some(o=>o.name.startsWith(id+'/'));
 assert.ok(!inside(north-.82)&&inside(north+.15),id+' north collision moved with the facade');
}
assert.equal(oculusDeck(BUILDINGS).south,b('B02').z-b('B02').depth/2);
const gaps=['07-06','06-05','01-04','02-03','07-01','05-04','01-02','04-03'].map(pair=>{
 const [a,c]=pair.split('-').map(n=>b('B'+n));
 const dx=Math.abs(a.x-c.x),dz=Math.abs(a.z-c.z);
 assert.ok(dx===0||dz===0);
 const clear=dx?dx-(a.width+c.width)/2:dz-(a.depth+c.depth)/2;
 assert.ok(clear>0);
 return {pair,axis:dx?'x':'z',centres:dx||dz,bodyGap:+clear.toFixed(3)};
});
// Same-axis wall-to-wall distances. The directory and footprint photos
// agree on ~13 m across the lane, versus ~30 m across the south forecourt.
const eastGap=(pair:string)=>gaps.find(g=>g.pair===pair)!.bodyGap;
assert.equal(eastGap('05-04'),13);
assert.ok(Math.abs(eastGap('04-03')-30)<3);
for(const x of [33,58,82])for(let z=-51;z<=-45;z+=.25){
 assert.equal(nav.support(x,z,0),.05);
 assert.ok(!nav.blocked(x,z,.05),'R003 blocked at '+x+','+z);
}
// Compare the parameter footprints to the built mesh at eye level. Sample
// across the block so a projecting door or a recessed bay cannot set the gap.
asset.root.updateMatrixWorld(true);
const facadeSamples=['05-04','04-03'].map(pair=>{
 const [north,south]=pair.split('-').map(n=>b('B'+n));
 const mid=(north.z+north.depth/2+south.z-south.depth/2)/2;
 const spans:number[]=[];
 const half=Math.floor(Math.min(north.width,south.width)/2)-1;
 for(let dx=-half;dx<=half;dx++){
  const origin=new T.Vector3(north.x+dx,1.6,mid);
  const hit=(id:string,dir:number)=>new T.Raycaster(origin,new T.Vector3(0,0,dir),0,eastGap(pair))
   .intersectObject(asset.byId.get(id)!,true)[0];
  const left=hit(north.id,-1),right=hit(south.id,1);
  if(left&&right)spans.push(left.distance+right.distance);
 }
 assert.ok(spans.length>half*1.8,pair+' too few facade hits');
 spans.sort((l,r)=>l-r);
 const median=spans[Math.floor(spans.length/2)];
 assert.ok(Math.abs(median-eastGap(pair))<.25,pair+' facade no longer matches footprint');
 return {pair,height:1.6,step:1,count:spans.length,median:+median.toFixed(3)};
});
const finishes=new Set<string>();
asset.root.traverse(o=>{
 if(!(o instanceof T.Mesh)||Array.isArray(o.material)||!o.material.userData.groundUV)return;
 const map=o.material.map as T.DataTexture;
 assert.ok(map.generateMipmaps&&map.magFilter===T.LinearFilter&&map.minFilter===T.LinearMipmapLinearFilter);
 const uv=o.geometry.getAttribute('uv');
 assert.equal(uv.count,o.geometry.getAttribute('position').count);
 assert.ok(uv.array.every(Number.isFinite));
 finishes.add(map.name);
});
assert.equal(finishes.size,8);
assert.equal(nav.support(0,98,0),.05);
for(const [x,z,h,texture] of [[0,35,.29,'grass'],[0,93.6,.29,'grass'],[.43,94.44,.171,'paving'],[14.5,71.7,.126,'paving'],[14.1,70,.305,'paving'],[13.85,93.9,0,'paving'],[-13.2,93.2,.305,'paving']] as const){
 assert.equal(nav.support(x,z,0),h);
 assert.equal(nav.surface(x,z,h),texture);
 const ray=new T.Raycaster(new T.Vector3(x,1,z),new T.Vector3(0,-1,0));
 const hit=ray.intersectObjects([...['South_lawn','South_lawn_kerb'].map(n=>asset.root.getObjectByName(n)!),...asset.root.getObjectsByProperty('isMesh',true).filter(m=>(m as T.Mesh<T.BufferGeometry,T.Material>).material.name==='Flamed granite tread')])[0];
 assert.ok(Math.abs((hit?.point.y??0)-h)<1e-5,'lawn/stone render mismatch at '+[x,z,hit?.point.y,h]);
}
const south=asset.root.getObjectByName('South_gate_stone_courses') as T.Mesh;
const southBox=new T.Box3().setFromObject(south);
assert.ok(Math.abs(southBox.max.y-nav.support(0,98,0)!)<.001);
assert.ok(southBox.min.z>=94.5&&southBox.max.z<=101.5);
assert.equal(asset.root.getObjectByName('Oculus_Pavilion')!.position.x,OCULUS.x);
assert.ok(nav.obstacles.some(o=>o.name==='oculus-column'&&o.x===OCULUS.x-5));
assert.ok(!nav.blocked(game.body.position.x,game.body.position.z,game.body.position.y));
assert.equal(game.body.position.x,b('B04').x);
// The moved west wall blocks at its new location; the vacated strip is now usable.
assert.ok(nav.contacts(-86,b('B01').z,0).some(o=>o.name.startsWith('B01/')));
assert.ok(!nav.contacts(-24,b('B01').z,0).some(o=>o.name.startsWith('B01/')));
// Traverse the actual model's narrow east perimeter lane after spreading columns.
const walker=new CharacterPhysics(nav);const x=b('B04').x+b('B04').width/2+1.65;
walker.position.set(x,nav.support(x,30,0)!,30);
for(let i=0;i<120*22;i++)walker.step(C.fixedStep,{forward:1,right:0,sprint:false},0,false);
assert.ok(walker.position.z< -26.9,JSON.stringify(walker.position.toArray()));
assert.equal(C.height,1.8);assert.equal(C.speed,2.6);assert.equal(SC.globalScaleFactor,1);
assert.equal(game.observe().world.scaleCalibration?.id,SC.id);
const report={date:new Date().toISOString(),measured,gaps,facadeSamples,groundFinishes:[...finishes],buildingVisualCollisionSync:true,spawn:game.body.position.toArray(),vacatedStripPassable:true,newWallSolid:true,eastPerimeterLaneEnd:walker.position.toArray(),eastPromenadeX:V.promenade[0].x,verticalScaleUnverified:true};
writeFileSync('evidence/scale-calibration/checks.json',JSON.stringify(report,null,2));console.log(report);nav.dispose();
