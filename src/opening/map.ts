import {DRIVE_RECTS} from '../model/groundLayout';
import type {CampusGame} from '../exploration/game';
import {OPENING as O} from './spatialLayout';
import type {OpeningState} from './contracts';
import {openingRoutes} from '../campaign/route';
import type {Objective} from '../campaign/types';
/** After Chapter 1 the running campaign owns the route and target (`campaign`, from `host.objective()`). */
export function drawOpeningMap(canvas:HTMLCanvasElement,g:CampusGame,story:OpeningState,large=false,campaign?:Objective|null){
 if(story.stage==='complete'&&campaign){
  const t=campaign.target;drawCampusMap(canvas,g,{route:campaign.route??[],target:t?{x:t[0],z:t[2]}:null,theme:'dark'},large);return;
 }
 const route=story.stage==='to_b6'?O.routeErrand:story.stage==='return_b5'?[...O.routeErrand].reverse():story.stage==='to_b4'||story.stage==='complete'?O.routeB4:O.routeB5;
 // The incident's objective is an inventory action (open the MacBook), so it has no
 // place to point at; the old fallthrough aimed the map at the coordinator (S-07).
 const target=story.stage==='incident'?null:story.stage==='crowd'?O.crowdStart:story.stage==='to_b6'?O.checkpoints.b6:story.stage==='to_b4'||story.stage==='complete'?O.handoff:O.staff;
 drawCampusMap(canvas,g,{route,target:target?{x:target[0],z:target[2]}:null,theme:'dark'},large);
}
interface CampusMapOverlay {
 route:readonly (readonly number[])[];
 target:{x:number;z:number}|null;
 focus?:{x:number;z:number;width:number;depth:number};
 markers?:readonly {x:number;z:number;label:string}[];
 /** 'dark' = the opening HUD tokens (story mode); the default light plan stays for the lion page. */
 theme?:'light'|'dark';
}
const MAP_THEMES={
 light:{ground:'#e6e9dc',road:'#b0bbab',building:'#bcc4b7',b04:'#87a38e',label:'#173f32',route:'#2e7962',marker:'#34564b',target:'#ad7031',player:'#254b91',font:'system-ui'},
 // Dark ground, ink buildings, the green current target, the gold player (opening.css tokens).
 dark:{ground:'#111820',road:'#38424c',building:'rgba(232,235,238,.28)',b04:'rgba(244,203,130,.30)',label:'#f6f0df',route:'#ffbc62',marker:'#cad0d7',target:'#74e6b4',player:'#ffca79',font:'Inter, system-ui'},
} as const;
export function drawCampusMap(canvas:HTMLCanvasElement,g:CampusGame,overlay:CampusMapOverlay,large=false){
 const focus=overlay.focus??(!large&&overlay.theme==='dark'?{x:g.body.position.x,z:g.body.position.z,width:86,depth:104}:{x:0,z:-14,width:220,depth:270});
 const c=canvas.getContext('2d');if(!c)return;const w=canvas.width,h=canvas.height,s=Math.min((w-32)/focus.width,(h-32)/focus.depth),px=(x:number)=>w/2+(x-focus.x)*s,pz=(z:number)=>h/2+(z-focus.z)*s;
 const k=MAP_THEMES[overlay.theme??'light'];
 c.fillStyle=k.ground;c.fillRect(0,0,w,h);c.strokeStyle=k.road;c.lineWidth=5*s;
 const line=(points:readonly (readonly number[])[])=>{c.beginPath();points.forEach(([x,z],i)=>i?c.lineTo(px(x),pz(z)):c.moveTo(px(x),pz(z)));c.stroke();};
 line([[-94,-94],[94,-94],[94,98],[-94,98],[-94,-94]]);line([[24,98],[24,-94]]);line([[-94,DRIVE_RECTS[2].z],[94,DRIVE_RECTS[2].z]]);
 const cds=g.buildings.find(b=>b.id==='B04');
 if(cds){const roadZ=cds.z+cds.depth/2+13;line([[24,roadZ],[94,roadZ]]);}
 for(const b of g.buildings){c.save();c.translate(px(b.x),pz(b.z));c.rotate(-b.rotation*Math.PI/180);c.fillStyle=b.id==='B04'?k.b04:k.building;c.fillRect(-b.width*s/2,-b.depth*s/2,b.width*s,b.depth*s);c.fillStyle=k.label;c.font=`${large?18:11}px ${k.font}`;c.textAlign='center';c.fillText(large?'Building '+Number(b.id.slice(1)):String(Number(b.id.slice(1))),0,4);c.restore();}
 c.strokeStyle=k.route;c.lineWidth=large?4:2.5;c.setLineDash([5,4]);line(overlay.route);c.setLineDash([]);
 c.font=`600 16px ${k.font}`;c.textAlign='left';
 for(const marker of overlay.markers??[]){
  c.fillStyle=k.marker;c.fillRect(px(marker.x)-3,pz(marker.z)-3,6,6);c.fillText(marker.label,px(marker.x)+13,pz(marker.z)+4);
 }
 if(overlay.target){c.fillStyle=k.target;c.beginPath();c.arc(px(overlay.target.x),pz(overlay.target.z),large?8:5,0,Math.PI*2);c.fill();}
 c.save();c.translate(px(g.body.position.x),pz(g.body.position.z));c.rotate(-g.yaw);c.beginPath();c.moveTo(0,-9);c.lineTo(-5,5);c.lineTo(5,5);c.closePath();c.fillStyle=k.player;c.fill();c.restore();c.textAlign='left';c.fillStyle=k.label;c.font=`12px ${k.font}`;c.fillText('N ↑',9,18);
}
