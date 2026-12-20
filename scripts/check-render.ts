import assert from 'node:assert/strict';
import * as T from 'three';
import {Sight} from '../src/viewer/sight';
import {createWalkDetail} from '../src/viewer/walkDetail';
import {streetBatch} from '../src/film/streetBatches';
import {buildSite} from '../src/model/buildSite';
import {disposeAsset} from '../src/model/buildCampus';
import {lawnGeometry} from '../src/model/lawn';
import {packStaticBuffers} from '../src/model/staticBuffers';
import {tagChildren} from '../src/scene/authoring';
import {sceneRegistry} from '../src/scene/registry';

const camera=new T.PerspectiveCamera(72,16/9,.045,700);
const sight=new Sight();
const root=new T.Group(),wall=new T.Mesh(new T.BoxGeometry(10,6,.1),new T.MeshBasicMaterial());
wall.name='Recess_back';wall.position.z=-5;root.add(wall);tagChildren(root);
const box=(x:number,z:number)=>new T.Box3().setFromCenterAndSize(new T.Vector3(x,0,z),new T.Vector3(1,1,1));
sight.update(camera,root);
assert.ok(sight.sees(box(0,-2))&&!sight.sees(box(0,-11)),'only solids behind the wall are blocked');
assert.ok(sight.sees(box(10.9,-11)),'preserve silhouettes extending beyond a wall');
assert.ok(!sight.sees(box(0,5)),'reject cells behind the eye');
// Exercise the same wall from the opposite side, then from above.
camera.position.set(0,0,-10);camera.lookAt(0,0,0);sight.update(camera,root);
assert.ok(!sight.sees(box(0,1))&&sight.sees(box(0,-8)));
camera.position.set(0,7,-10);camera.lookAt(0,0,1);sight.update(camera,root);
assert.ok(sight.sees(box(0,1)),'camera can see over a wall after rising');
const side=new T.Group();
const panel=new T.Mesh(new T.BoxGeometry(.1,6,10),wall.material);
panel.name='Recess_back';panel.position.x=5;side.add(panel);tagChildren(side);
camera.position.set(0,0,0);camera.lookAt(11,0,0);sight.update(camera,side);
assert.ok(!sight.sees(box(11,0))&&sight.sees(box(11,10.9)),'side wall preserves the exposed edge');
panel.geometry.dispose();camera.lookAt(0,0,-1);
wall.visible=false;sight.update(camera,root);
assert.ok(sight.sees(box(0,-11)),'hidden walls cannot block');
wall.visible=true;wall.material.transparent=true;sight.update(camera,undefined);sight.update(camera,root);
assert.ok(sight.sees(box(0,-11)),'glass is not an occluder');

const sun=new T.DirectionalLight();sun.castShadow=true;sun.position.set(0,4,3);
sight.update(camera,root,sun);
const prior=sun.shadow.matrix.clone();
sun.position.x=5;sight.update(camera,root,sun,false);
assert.ok(sun.shadow.matrix.equals(prior),'a reused shadow must retain its original projection');
sight.update(camera,root,sun);
assert.ok(!sun.shadow.matrix.equals(prior));

const street=new T.Group(),matrix=(z:number)=>new T.Matrix4().makeTranslation(0,0,z);
const update=streetBatch(street,wall.material,[matrix(-100),matrix(100)],false,false);
const batch=street.children[0] as T.InstancedMesh;
update(sight);assert.equal(batch.count,1);
const version=batch.instanceMatrix.version;
update(sight);assert.equal(batch.instanceMatrix.version,version,'stationary view reuses the instance upload');
camera.lookAt(0,0,1);sight.update(camera);update(sight);
const selected=new T.Matrix4();batch.getMatrixAt(0,selected);assert.equal(selected.elements[14],100);
update();assert.equal(batch.count,2,'full capture restores both streets');
batch.dispose();batch.geometry.dispose();wall.material.dispose();wall.geometry.dispose();sun.shadow.dispose();

const lawn=lawnGeometry(false),simple=lawnGeometry(false,true);
lawn.computeBoundingBox();simple.computeBoundingBox();
assert.deepEqual(simple.boundingBox,lawn.boundingBox);
assert.ok(simple.index!.count<lawn.index!.count/100);
const plain=new T.MeshBasicMaterial();
const originalLawn=new T.Mesh(lawn,plain),bakedLawn=new T.Mesh(simple,plain);
for(const z of [10.1,60,91,93.8])for(const x of [0,11.5,13.95]){
 const ray=new T.Raycaster(new T.Vector3(x,4,z),new T.Vector3(0,-1,0));
 const a=ray.intersectObject(originalLawn)[0]?.distance,b=ray.intersectObject(bakedLawn)[0]?.distance;
 assert.ok(a===b||Math.abs(a-b)<1e-8);
}
plain.dispose();lawn.dispose();simple.dispose();

const asset=buildSite(undefined,undefined,true),scene=new T.Scene(),detail=createWalkDetail(scene);
packStaticBuffers(asset.root);scene.add(asset.root);
const registry=sceneRegistry(asset.root),original=new Map<T.Mesh,T.BufferGeometry>(),flags=new Map<T.Object3D,boolean>();
asset.root.traverse(o=>{flags.set(o,o.visible);if(o instanceof T.Mesh)original.set(o,o.geometry);});
let reduced=0,instanced=0;
for(const incident of [false,true]){
 asset.openingWorld!.update({incident,doorOpen:incident,laptopAcquired:false},.1);
 for(const [x,y,z,tx,ty,tz] of [[-28,126,235,10,24,-32],[0,1.7,96,0,2,65],[64,1.7,-67,74,1.8,-67]]){
  camera.position.set(x,y,z);camera.lookAt(tx,ty,tz);
  sight.update(camera,asset.root);
  try{
   detail.begin(camera,sight);
   scene.traverseVisible(o=>{
    if(o instanceof T.InstancedMesh)instanced+=o.count;
    if(!(o instanceof T.Mesh)||!original.has(o)||o.geometry===original.get(o))return;
    const g=o.geometry;
    assert.ok(g.drawRange.count<=g.index.count);
    for(let i=0;i<g.drawRange.count;i++)assert.ok(g.index.getX(i)<g.attributes.position.count);
    reduced++;
   });
  }finally{detail.end();}
  assert.deepEqual(scene.children,[asset.root]);
  for(const [mesh,g] of original)assert.equal(mesh.geometry,g);
  for(const [node,v] of flags)assert.equal(node.visible,v,node.name);
 }
}
assert.ok(reduced>0&&instanced>0);
assert.equal(sceneRegistry(asset.root).revision,registry.revision);
detail.dispose();disposeAsset(asset.root);
console.log('PASS occlusion edges, glass, shadow projection, resident street data, lawn outline, vegetation indices, instancing and authored scene restoration');
