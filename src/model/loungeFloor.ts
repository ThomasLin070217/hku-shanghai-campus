import * as T from 'three';

/**
 * Keep the exact 160×160 grid, vertex values, triangle winding and material
 * buckets of the lounge floor. Only the index stream is grouped by finish:
 * copying the vertices into four unindexed triangle lists costs ~3.8 MB.
 */
export function loungeFloorGeometry(width:number,depth:number,centreZ:number){
 const plane=new T.PlaneGeometry(width,depth,160,160);
 plane.rotateX(-Math.PI/2);
 const source=plane.getIndex()!;
 const position=plane.getAttribute('position');
 const finishCount=4;
 const finishes=new Uint8Array(source.count/3),counts=new Uint32Array(finishCount);
 for(let start=0;start<source.count;start+=3){
  const a=source.getX(start),b=source.getX(start+1),c=source.getX(start+2);
  const x=(position.getX(a)+position.getX(b)+position.getX(c))/3;
  const z=(position.getZ(a)+position.getZ(b)+position.getZ(c))/3+centreZ;
  const distance=Math.hypot((x-.2)*.67,(z-1.96)*1.91);
  const finish=distance>=3.15?0:distance>2.76&&distance<3.08?2:Math.abs(distance-1.72)<.075?3:1;
  finishes[start/3]=finish;
  counts[finish]+=3;
 }
 // PlaneGeometry's source grid has 25,921 vertices; Uint16 is sufficient.
 const sorted=new Uint16Array(source.count),write=new Uint32Array(finishCount);
 const geometry=new T.BufferGeometry();
 for(const name of ['position','normal','uv'])geometry.setAttribute(name,plane.getAttribute(name));
 for(let finish=0,offset=0;finish<finishCount;finish++){
  write[finish]=offset;
  geometry.addGroup(offset,counts[finish],finish);
  offset+=counts[finish];
 }
 for(let start=0;start<source.count;start+=3){
  const finish=finishes[start/3],at=write[finish];
  sorted[at]=source.getX(start);
  sorted[at+1]=source.getX(start+1);
  sorted[at+2]=source.getX(start+2);
  write[finish]+=3;
 }
 geometry.setIndex(new T.BufferAttribute(sorted,1));
 plane.dispose();
 return geometry;
}
