import assert from 'node:assert/strict';
import * as T from 'three';
import {buildSite} from '../src/model/buildSite';
import {disposeAsset} from '../src/model/buildCampus';

// The retired exterior checkerboard must not appear on either side of the facade.
const tileKind=(o:T.Mesh)=>{
 const mats=(Array.isArray(o.material)?o.material:[o.material]) as T.Material[];
 for(const m of mats){
  if(!(m instanceof T.MeshStandardMaterial))continue;
  const name=m.map?.name??'';
  if(/^Original_pixel_/.test(name))return name.slice('Original_pixel_'.length);
 }
 return '';
};

// `opening` is what puts the playable B5/B6/B4 interiors in the tree; without it there is
// nothing to check, which is exactly the bug this gate exists to catch.
const site=buildSite(undefined,undefined,true);
const interior:T.Mesh[]=[],exterior:T.Mesh[]=[];
const exemptRoots=new Set<string>();
const walk=(o:T.Object3D,insideInterior:boolean)=>{
 const here=insideInterior||o.userData.noVoxelTile===true;
 if(here&&o.userData.noVoxelTile===true)exemptRoots.add(o.name||'(unnamed)');
 if(o instanceof T.Mesh)(here?interior:exterior).push(o);
 for(const child of o.children)walk(child,here);
};
walk(site.root,false);

for(const name of ['Opening_b5_dinner','Opening_b6_hall','B04_lift_car','B04_lift_landing','B04_principal_office','B04_room_shell'])
 assert.ok(exemptRoots.has(name),`${name} must opt out of the pixel tile`);

const tiledInterior=interior.filter(o=>tileKind(o)!=='');
assert.equal(tiledInterior.length,0,
 `${tiledInterior.length} interior mesh(es) still carry the exterior tile, first: ${tiledInterior[0]?.name??''}`);

const tiledExterior=exterior.filter(o=>tileKind(o)!=='');
assert.equal(tiledExterior.length,0,'Exterior pixels reintroduced on '+tiledExterior[0]?.name);
const finishes=exterior.flatMap(o=>[o.material].flat()).filter((m):m is T.MeshStandardMaterial=>m instanceof T.MeshStandardMaterial);
const pavement=finishes.filter(m=>m.userData.groundUV);
assert.ok(exterior.length>200&&new Set(pavement.map(m=>m.map?.name)).size>=8,'Authored ground finishes missing');
assert.ok(pavement.every(m=>m.map&&m.map.magFilter===T.LinearFilter&&m.map.generateMipmaps),'Unfiltered ground');
assert.ok(finishes.some(m=>m.map?.name==='Campus_turf'&&m.normalMap?.name==='Campus_turf_NormalGL'&&m.vertexColors),'Missing shaded lawn');
assert.ok(finishes.some(m=>m.map?.name==='Branchlets'&&m.alphaTest>0),'Missing cutout trees');
assert.ok(finishes.some(m=>m.userData.surfaceRole==='glass'&&m.transparent&&!m.depthWrite),'Missing glazing');

// The opt-out must not mean "flat". Interiors get the finish-scale grain instead, and a
// render with neither is the untextured-CG look this pass exists to remove.
const grainName=(o:T.Mesh)=>{
 const mats=(Array.isArray(o.material)?o.material:[o.material]) as T.Material[];
 for(const m of mats){
  if(!(m instanceof T.MeshStandardMaterial))continue;
  const name=m.map?.name??'';
  if(/^Interior_grain_/.test(name))return name.slice('Interior_grain_'.length);
 }
 return '';
};
const grainedInterior=interior.filter(o=>grainName(o)!='');
const grainedPrimitives=grainedInterior.reduce((n,o)=>n+(typeof o.userData.primitiveCount==='number'?o.userData.primitiveCount:1),0);
assert.ok(grainedInterior.length>=60&&grainedPrimitives>200,
 `only ${grainedInterior.length} interior meshes (${grainedPrimitives} primitives) carry the finish grain - interiors read as flat CG`);
console.log(`PASS ${grainedInterior.length} of ${interior.length} interior meshes (${grainedPrimitives} primitives) carry the finish grain (${[...new Set(grainedInterior.map(grainName))].sort().join(', ')})`);

console.log(`PASS ${interior.length} interior and ${exterior.length} exterior meshes have no checkerboard. Lawn, trees, glass and paving verified.`);
console.log(`PASS ${exemptRoots.size} interior roots opt out: ${[...exemptRoots].sort().join(', ')}`);
disposeAsset(site.root);
