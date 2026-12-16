import assert from 'node:assert/strict';
import * as T from 'three';
import {packStaticBuffers,floatNormalClone} from '../src/model/staticBuffers';
import {resourceReport} from '../src/model/buildCampus';

const root=new T.Group();
const a=new T.Mesh(new T.BoxGeometry(2,3,4));
const b=new T.Mesh(new T.BoxGeometry(2,8,4));
const dynamic=new T.Group();dynamic.userData.dynamicGameplay=true;
const door=new T.Mesh(new T.BoxGeometry());dynamic.add(door);
const sphere=new T.Mesh(new T.SphereGeometry());
root.add(a,b,dynamic,sphere);
const g=a.geometry;
const pos=g.attributes.position,boxNormal=g.attributes.normal.clone(),index=g.index!.clone(),uv=g.attributes.uv.clone();
const before=resourceReport(root).geometryBytes;
packStaticBuffers(root);
assert.equal(g.attributes.position,pos);
assert.equal(g.attributes.normal.normalized,true);
assert.ok(g.attributes.normal.array instanceof Int8Array);
assert.ok(door.geometry.attributes.normal.array instanceof Float32Array);
assert.ok(sphere.geometry.attributes.normal.array instanceof Float32Array);
assert.deepEqual([...g.index!.array],[...index.array]);
assert.deepEqual([...g.attributes.uv.array],[...uv.array]);
assert.notEqual(g.index,b.geometry.index);
assert.equal(g.index!.array,b.geometry.index!.array);
assert.equal(g.attributes.uv.array,b.geometry.attributes.uv.array);
const clone=floatNormalClone(g);
for(let i=0;i<clone.attributes.normal.array.length;i++)assert.equal(clone.attributes.normal.array[i],boxNormal.array[i]||0);
assert.ok(resourceReport(root).geometryBytes<before);
const ray=new T.Raycaster(new T.Vector3(0,0,10),new T.Vector3(0,0,-1));
assert.equal(ray.intersectObject(a)[0].distance,8);
console.log('PASS exact campus buffer reuse, untouched gameplay geometry, float export normals and unchanged ray hits');

// Compare the complete rendered floor stream, not just bounds or triangles.
// Each fixture triangle must retain its original group, winding, UV and normal.
const {loungeFloorGeometry}=await import('../src/model/loungeFloor');
const {buildObservedFeatureRoom,keyboardKeycaps}=await import('../src/model/observedFeatureRooms');
const floor=loungeFloorGeometry(10.8,10.7,1.25);
const oldGrid=new T.PlaneGeometry(10.8,10.7,160,160).rotateX(-Math.PI/2).toNonIndexed();
const p=oldGrid.getAttribute('position');
const indexFloor=floor.getIndex()!;
const offsets=floor.groups.map(g=>g.start);
assert.ok(indexFloor.array instanceof Uint16Array);
assert.equal(indexFloor.count,p.count);
assert.equal(floor.groups.length,4);
for(let i=0;i<p.count;i+=3){
 const x=(p.getX(i)+p.getX(i+1)+p.getX(i+2))/3,z=(p.getZ(i)+p.getZ(i+1)+p.getZ(i+2))/3+1.25;
 const distance=Math.hypot((x-.2)*.67,(z-1.96)*1.91);
 let bucket=0;
 if(distance<3.15){
  bucket=1;
  if(distance>2.76&&distance<3.08)bucket=2;
  else if(Math.abs(distance-1.72)<.075)bucket=3;
 }
 for(let v=0;v<3;v++){
  const source=indexFloor.getX(offsets[bucket]++);
  for(const name of ['position','normal','uv']){
   const before=oldGrid.getAttribute(name),after=floor.getAttribute(name);
   for(let c=0;c<before.itemSize;c++)assert.equal(before.array[(i+v)*before.itemSize+c],after.array[source*after.itemSize+c]);
  }
 }
}
assert.deepEqual(offsets,floor.groups.map(g=>g.start+g.count));
floor.dispose();oldGrid.dispose();

const panel=buildObservedFeatureRoom('keyboard',{keyboardParts:['panel']});
assert.equal(keyboardKeycaps(panel).length,52);
assert.ok(panel.getObjectByName('Keyboard_timber_wall'));
assert.equal(panel.getObjectByName('Lounge_stone_and_rug_surface'),undefined);
const presentation=buildObservedFeatureRoom('keyboard',{keyboardParts:['presentation']});
assert.equal(keyboardKeycaps(presentation).length,0);
assert.ok(presentation.getObjectByName('Lounge_stone_and_rug_surface'));
const full=buildObservedFeatureRoom('keyboard');
assert.equal(keyboardKeycaps(full).length,52);
assert.ok(full.getObjectByName('Lounge_stone_and_rug_surface'));
console.log('PASS identical 51,200 lounge triangles, materials and vertex data; separate room and puzzle builds');
