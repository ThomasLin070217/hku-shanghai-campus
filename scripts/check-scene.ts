import {createWalkDetail} from '../src/viewer/walkDetail';
import assert from 'node:assert/strict';
import * as T from 'three';
import {buildSite} from '../src/model/buildSite';
import {compact,disposeAsset} from '../src/model/buildCampus';
import {sceneRegistry,validEntityQuery} from '../src/scene/registry';
import {createSceneService} from '../src/scene/service';
import {cloneBuildings,SITE} from '../src/model/campusParameters';
import {createNavigation} from '../src/exploration/navigation';
import {CampusGame} from '../src/exploration/game';
import {goalLine,GOAL,EAST_WALK,stairLoops} from '../src/model/groundLayout';
const a=buildSite(),r=sceneRegistry(a.root);assert.ok(r.entities.length>15000);assert.equal(r.byId.size,r.entities.length);
for(const id of ['B01','B02','B03','B04','B05','B06','B07','S001','S001-TEXT','L001','A004','B04-ENTRY',...Array.from({length:14},(_,i)=>'R'+String(i+1).padStart(3,'0'))])assert.ok(r.get(id),id);
let meshes=0,vertices=0;a.root.traverse(o=>{if(o instanceof T.Mesh){meshes++;const ranges=r.ranges.get(o)!;assert.ok(ranges?.length);assert.equal(ranges.reduce((s,p)=>s+p.count,0),o.geometry.index?.count??o.geometry.getAttribute('position').count);vertices+=ranges.reduce((s,p)=>s+p.count,0);for(const part of ranges){assert.equal(r.pick({object:o,faceIndex:part.start/3,distance:0,point:new T.Vector3()}),part.id);}}});
console.log(`PASS all ${meshes} render meshes / ${vertices/3} triangles map to ${r.entities.length} unique scene entities`);
const specs=cloneBuildings().reverse();specs.find(b=>b.id==='B04')!.height+=2;const b=buildSite(specs),changed=sceneRegistry(b.root);assert.deepEqual(changed.entities.map(e=>e.id),r.entities.map(e=>e.id));assert.notEqual(changed.revision,r.revision);assert.equal(changed.get('B04')!.size[1]-r.get('B04')!.size[1],2);
console.log('PASS IDs survive building reorder and height changes; revision detects geometry change');
const sample=new T.Group();sample.name='sample';const material=new T.MeshStandardMaterial();for(let i=0;i<3;i++){const mesh=new T.Mesh(new T.BoxGeometry(1,1,1),material);mesh.name='post';mesh.position.x=i*3;sample.add(mesh);}compact(sample);const sr=sceneRegistry(sample);assert.equal(sample.children.length,1);const rays=new T.Raycaster();for(let i=0;i<3;i++){rays.set(new T.Vector3(i*3,0,5),new T.Vector3(0,0,-1));const hit=rays.intersectObject(sample,true)[0],id=sr.pick(hit)!;assert.equal(sr.get(id)!.center[0],i*3);}
console.log('PASS actual triangle picking distinguishes three posts after merging to one mesh');
assert.equal(r.query({kind:'building'}).total,7);assert.equal(r.query({kind:'road'}).total,14);assert.equal(r.query({q:'monument',kind:'area'}).total,2);assert.equal(validEntityQuery({limit:101}),false);assert.equal(validEntityQuery({near:[NaN,0,0]}),false);assert.equal(validEntityQuery({offset:-1}),false);assert.equal(validEntityQuery({kind:'road',limit:10}),true);
const nav=createNavigation(cloneBuildings(),SITE),g=new CampusGame(nav,cloneBuildings());let selected='';const service=createSceneService(()=>a.root,()=>g,id=>selected=id);
assert.equal(service('entity',{id:'S001'}).ok,true);assert.equal(service('entity',{id:'missing'}).ok,false);assert.equal(service('selectEntity',{id:'S001',controlEpoch:g.epoch,sceneRevision:r.revision}).ok,false);
g.enableAI();g.acquireControl('scene-test');const epoch=g.epoch;assert.equal(service('selectEntity',{id:'S001',controlEpoch:epoch,sceneRevision:'stale'}).ok,false);assert.equal(service('selectEntity',{id:'S001',controlEpoch:epoch,sceneRevision:r.revision}).ok,true);assert.equal(selected,'S001');const position=g.body.position.toArray();g.takeover();assert.equal(service('selectEntity',{id:'R001',controlEpoch:epoch,sceneRevision:r.revision}).ok,false);assert.deepEqual(g.body.position.toArray(),position);
console.log('PASS entity discovery, source routing, query limits, selection grant/revision checks and human revocation');
// Probe the actual merged triangles as well as the support/collision model.
a.root.updateMatrixWorld(true);
for(const side of [-1,1]){
 const z=SITE.sportsZ+13*side;
 assert.equal(nav.blocked(24,z,.14),false);
 assert.equal(nav.blocked(36,z,.14),true);
 rays.set(new T.Vector3(24,1.6,z+1),new T.Vector3(0,0,-1));
 assert.ok(!rays.intersectObject(a.root,true).some(hit=>hit.distance<2),'The rescue route must be clear of visible fence wires');
 const netX=goalLine(side)+side*GOAL.depth;
 assert.equal(nav.blocked(netX,SITE.sportsZ,.19),true);
 assert.equal(nav.blocked(goalLine(side)-side,SITE.sportsZ,.19),false);
}
console.log('PASS north access lane, court fences and goal nets');
const staircase=a.root.getObjectByName('Auditorium_Grand_Stair')!;
const walk=a.root.getObjectByName('Curved_East_Walk')!;
function topHit(root:T.Object3D,x:number,z:number){
 rays.set(new T.Vector3(x,10,z),new T.Vector3(0,-1,0));
 const hit=rays.intersectObject(root,true)[0];
 assert.ok(hit,`Missing surface at ${x},${z}`);
 return {height:hit.point.y,name:r.get(r.pick(hit)!)!.name};
}
for(const {x,y,z,half,height,thick} of stairLoops){
 assert.equal(nav.support(x,z,y),y);
 for(const dz of [-half,0,half]){
  const hit=topHit(staircase,x,z+dz);
  assert.equal(hit.name,'Black_stair_handrail_top');
  assert.ok(Math.abs(hit.height-y-height-thick)<1e-5);
  assert.ok(nav.contacts(x,z+dz,y).some(o=>o.name==='seating-loop'));
 }
}
const c=EAST_WALK;
for(const side of [-1,1])for(let i=0;i<c.segments;i++){
 const angle=c.from+(c.to-c.from)*(i+.25)/c.segments;
 const x=SITE.plazaX+side*(SITE.plazaRadiusX+c.offset)*Math.cos(angle);
 const z=SITE.plazaZ+(SITE.plazaRadiusZ+c.offset)*Math.sin(angle);
 const hit=topHit(walk,x,z);
 assert.equal(hit.name,'Axis_curved_walk');
 assert.ok(Math.abs(hit.height-c.height)<1e-5);
 assert.equal(nav.support(x,z,0),c.height);
 assert.equal(nav.blocked(x,z,c.height),false);
}
console.log(`PASS ${stairLoops.length} seating loops and ${2*c.segments} walk segments match navigation`);
// The far representation is only borrowed during a render. It must not
// leak into the authored hierarchy, close-up view or a rebuilt asset.
{
 const scene=new T.Scene(),camera=new T.PerspectiveCamera(),detail=createWalkDetail(scene);
 scene.add(a.root);
 const court=a.root.getObjectByName('U06_Curved_courtyard')!;
 const panes=court.children.filter(o=>o instanceof T.Mesh&&o.geometry instanceof T.PlaneGeometry);
 assert.ok(panes.length>100);
 const prior=panes.map(o=>o.visible);
 camera.position.set(24,1.65,27);
 detail.begin(camera);
 assert.equal(scene.children.length,2);
 assert.ok(panes.filter(o=>!o.visible).length>100);
 detail.end();
 assert.deepEqual(panes.map(o=>o.visible),prior);
 assert.deepEqual(scene.children,[a.root]);
 camera.position.set(0,1,3);
 detail.begin(camera);
 assert.deepEqual(panes.map(o=>o.visible),prior);
 detail.end();
 scene.remove(a.root);scene.add(b.root);
 detail.begin(camera);detail.end();detail.dispose();
 assert.deepEqual(scene.children,[b.root]);
 assert.equal(sceneRegistry(a.root).revision,r.revision);
 console.log('PASS far glass batching restores authored panes, hierarchy and revision');
}
for(const root of [a.root,b.root,sample])disposeAsset(root);nav.dispose();

assert.ok(r.entities.filter(e=>e.name==='Observed_gate_body').every(e=>e.sourceFile==='src/model/observedInteriors.ts'));
