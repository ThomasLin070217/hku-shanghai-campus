import {knockdownPose,KNOCKDOWN_SECONDS} from './knockdown';
import {createHeldDecoderScreen,type HeldDecoderFrame} from './heldDecoderScreen';
import * as T from 'three';
import {disposeAsset} from '../model/buildCampus';
import {EXPLORATION as C,KEYS} from './config';
import {createNavigation} from './navigation';
import {createStudent} from './student';
import {createFirstPersonArms} from '../characters/character';
import {createDeviceView} from './deviceView';
import {firstPersonVisible} from './viewmodel';
import {useTouchControls} from '../opening/touchInput';
import './deviceView.css';
import {createInventoryUI} from '../items/inventoryUI';
import {CampusGame} from './game';
import type {BuildingSpec,SiteParameters} from '../model/campusParameters';
export function createExplorer(canvas:HTMLCanvasElement,scene:T.Scene,specs:BuildingSpec[],site:SiteParameters,opening=false){
 let world=createNavigation(specs,site,opening),game=new CampusGame(world,specs,site),enabled=false,accumulator=0,turn=0,compat=false,dragging=false,lastX=0,lastY=0;
 /** The mode the pause menu was opened from, so Esc puts the same one back (D-02). */
 let wasCompat=false;
 /** An Esc-driven lock request is in flight; a refusal falls back to drag controls. */
 let escapeResumePending=false;
 const events=new AbortController(),interactions=new Set<()=>void>(),computers=new Set<()=>void>();let disposed=false;
 /** Story mode pins the camera (e.g. first person); null keeps the V toggle. */
 let viewLock:'first'|'third'|null=null;
 /** The MacBook is open on its physical screen (C); a chapter (B4) may ask to hide the view model. */
 let deviceOpen=false,firstPersonHidden=false;
 const listenWindow=<K extends keyof WindowEventMap>(type:K,fn:(e:WindowEventMap[K])=>void,options:AddEventListenerOptions={})=>window.addEventListener(type,fn,{...options,signal:events.signal});
 const listenDocument=<K extends keyof DocumentEventMap>(type:K,fn:(e:DocumentEventMap[K])=>void,options:AddEventListenerOptions={})=>document.addEventListener(type,fn,{...options,signal:events.signal});
 const listenCanvas=<K extends keyof HTMLElementEventMap>(type:K,fn:(e:HTMLElementEventMap[K])=>void,options:AddEventListenerOptions={})=>canvas.addEventListener(type,fn,{...options,signal:events.signal});
 const student=createStudent();scene.add(student.root);
 const camera=new T.PerspectiveCamera(72,1,.045,700);camera.name='Exploration_Camera';scene.add(camera);
 const firstPerson=createFirstPersonArms();const arms=firstPerson.root;camera.add(arms);
 const deviceView=createDeviceView(camera,arms);
 const heldDecoder=createHeldDecoderScreen();let decoderFrame:HeldDecoderFrame|null=null;let decoderClock=0,mountedDecoder=false;
 const keys=new Set<string>(),ray=new T.Raycaster();let bob=false;let distance=Number(C.cameraDistance),actualDistance=distance,sensitivity=Number(C.mouseSensitivity);
 /** Milliseconds left in which a queued jump may still fire on landing. */
 let jumpBuffer=0,storyCamera=false;
 let skipStoryCamera:(()=>void)|undefined;
 let down:{time:number;side:number;x:number;z:number;terminal:boolean}|null=null;
 const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
 const clearReaction=()=>{down=null;impactLeft=0;game.reactionIntent=null;student.clearKnockdown();};
 let impactLeft=0,impactTotal=0,impactSide=1,impactStrength=0;
 /** Analog stick intent from the touch layer, in [-1, 1]; zero on the keyboard path. */
 let touchForward=0,touchRight=0,touchSprint=false;
 /** Touch controls are for phones and tablets: a coarse primary pointer, or touch without hover. */
 const touchPreferred=()=>useTouchControls({coarsePointer:matchMedia('(pointer: coarse)').matches,maxTouchPoints:navigator.maxTouchPoints,hoverNone:matchMedia('(hover: none)').matches});
 const editable=(t:EventTarget|null)=>t instanceof HTMLElement&&!!t.closest('input,select,textarea,[contenteditable="true"],dialog');
 const locked=()=>document.pointerLockElement===canvas;
 const controlled=()=>locked()||compat;
 const clear=()=>{dragging=false;keys.clear();game.human={forward:0,right:0,sprint:false};game.humanJump=false;jumpBuffer=0;accumulator=0;touchForward=0;touchRight=0;touchSprint=false;};
 function openInventory(){if(!enabled||game.panel)return;clear();compat=false;game.openInventory();if(locked())document.exitPointerLock();}
 function closeInventory(){clear();game.closeInventory();}
 const inventoryUI=createInventoryUI(()=>game,openInventory,closeInventory,opening);
 function pause(reason:string){wasCompat=compat;clear();compat=false;game.pause(reason);if(locked())document.exitPointerLock();}
 listenWindow('blur',()=>pause('window_blur'));
 listenDocument('visibilitychange',()=>{if(document.hidden)pause('page_hidden');});
 listenDocument('focusin',e=>{if(editable(e.target))clear();});
 // `pause()`, not `game.pause()`: the wrapper records the mode the menu was opened
  // from (D-02), and this browser-driven pause would otherwise leave `wasCompat`
  // stale, so a later Esc would resume in drag mode over a pointer-locked run.
  listenDocument('pointerlockchange',()=>{escapeResumePending=false;clear();if(locked()&&!game.panel&&!game.inventoryOpen){game.takeover('human_pointer_lock');game.paused=false;}else if(locked()){document.exitPointerLock();}else if(!game.armed)pause('pointer_unlock');});
 // A lock request fails asynchronously, and its error can land long after the player has
 // already resumed through drag controls (one Continue click issues two requests: the
 // button's enter() and the campaign's resume()). Drag mode is an explicit choice, so a
 // stale failure must not pause the game again — measured 2026-11-26 on the epilogue.
 listenDocument('pointerlockerror',()=>{if(compat)return;pause('pointer_lock_failed');document.dispatchEvent(new CustomEvent('game-notice',{detail:opening?'Pointer lock unavailable. Use drag mode to continue.':'此浏览器无法锁定鼠标。请用 Chrome 打开，或选择拖动兼容模式。'}));
  // Esc is a "close the menu" command: when the browser refuses the lock it asked
  // for, close the menu in drag mode rather than leaving the card up (D-02).
  settleEscapeResume();
 });
 listenWindow('keydown',e=>{
  if(!enabled||e.defaultPrevented||e.isComposing||e.metaKey||e.ctrlKey||e.altKey||game.panel)return;
  if(storyCamera&&!game.armed&&e.code!==KEYS.pause){
   if(e.code===KEYS.interact&&!e.repeat&&!game.paused&&!game.inventoryOpen&&!editable(e.target)&&skipStoryCamera){e.preventDefault();skipStoryCamera();}
   return;
  }
  // The touch layer dispatches its synthetic key events on `window`, whose
  // target is not an Element; a bare `?.` guards the target, not the method,
  // and `.matches` threw on every BAG tap (measured 2026-11-26: five taps,
  // five TypeErrors, bag never opened). `instanceof` guards the method too.
  if(e.code===KEYS.inventory&&!e.repeat&&!(e.target instanceof HTMLElement&&e.target.matches('input,textarea,select'))){e.preventDefault();game.inventoryOpen?closeInventory():openInventory();return;}
  if(game.inventoryOpen){if(e.code===KEYS.pause){e.preventDefault();closeInventory();}return;}
  // Esc closes the pause menu it opened: in drag mode below, and from the pointer-lock
  // exit the browser performed. A dialog above the card (the MacBook, Settings, the
  // backpack) keeps its own Escape, which those surfaces stop before it reaches here.
  if(e.code===KEYS.pause&&game.paused&&!(e.target instanceof HTMLElement&&e.target.closest('dialog'))){e.preventDefault();resumeFromPause();return;}
  if(editable(e.target))return;
  // The pause menu is up: every game key is inert. C and the hotbar digits used to run
  // before this guard and acted behind the open card (D-09).
  if(game.paused)return;
  if(e.code===KEYS.computer&&!e.repeat){e.preventDefault();for(const fn of computers)fn();return;}
  if(/^Digit[1-9]$/.test(e.code)){e.preventDefault();game.takeover('human_hotbar');game.selectHotbar(Number(e.code.slice(-1))-1);if(!controlled())game.paused=true;return;}
  if((e.code===KEYS.zoomIn||e.code===KEYS.zoomOut)&&controlled()){distance=T.MathUtils.clamp(distance+(e.code===KEYS.zoomIn?-0.5:0.5),C.minDistance,C.maxDistance);return;}
  // Both physical Shift keys sprint; the binding table stores one code per action (D-08).
  const movement=[KEYS.forward,KEYS.back,KEYS.left,KEYS.right,KEYS.sprint,'ShiftRight',KEYS.jump].includes(e.code as never),viewKey=e.code===KEYS.view&&!viewLock;
  if((game.owner||game.armed)&&(movement||e.code===KEYS.interact||viewKey)){game.takeover('human_movement');clear();if(!controlled())game.pause('human_movement');}
  if(e.code===KEYS.pause&&compat){pause('escape');return;}
  if(!controlled()||game.paused)return;
  if(e.code===KEYS.interact){e.preventDefault();if(!e.repeat)for(const fn of interactions)fn();return;}
  if(movement||viewKey){e.preventDefault();keys.add(e.code);if(!e.repeat&&e.code===KEYS.jump){game.humanJump=true;jumpBuffer=C.jumpBufferMs;}if(!e.repeat&&viewKey)game.view=game.view==='first'?'third':'first';}
 });
 listenWindow('keyup',e=>keys.delete(e.code));
 listenDocument('mousemove',e=>{if(enabled&&!storyCamera&&locked()&&!game.paused){game.yaw-=e.movementX*sensitivity;game.pitch=T.MathUtils.clamp(game.pitch+e.movementY*sensitivity,C.minPitch,C.maxPitch);}});
 listenCanvas('pointerdown',e=>{if(!enabled||storyCamera||!compat||game.paused||e.button!==0)return;canvas.focus();dragging=true;lastX=e.clientX;lastY=e.clientY;canvas.setPointerCapture(e.pointerId);});
 listenCanvas('pointermove',e=>{if(storyCamera||!compat||!dragging||game.paused)return;const touchScale=e.pointerType === 'touch'?2.4:1;game.yaw-=(e.clientX-lastX)*sensitivity*touchScale;game.pitch=T.MathUtils.clamp(game.pitch+(e.clientY-lastY)*sensitivity*touchScale,C.minPitch,C.maxPitch);lastX=e.clientX;lastY=e.clientY;});
 listenCanvas('pointerup',()=>dragging=false);listenCanvas('pointercancel',()=>dragging=false);
 listenCanvas('wheel',e=>{if(enabled&&!game.inventoryOpen&&!game.panel){e.preventDefault();game.takeover('human_hotbar_wheel');game.selectHotbar((game.inventory.selectedHotbar+(e.deltaY>0?1:8))%9);if(!controlled())game.paused=true;}},{passive:false});canvas.tabIndex=0;
 /** Drag-to-look entry, shared by the compat button and the touch path. */
 function enterCompat(){if(game.inventoryOpen||game.panel)return;game.takeover('human_compat');compat=true;game.paused=false;clear();canvas.focus();}
 function enter(){if(!enabled||game.inventoryOpen||game.panel)return;if(touchPreferred()){enterCompat();return;}compat=false;canvas.focus();void canvas.requestPointerLock()?.catch(()=>pause('pointer_lock_failed'));}
 /** Esc closing the pause menu: restore the mode the menu was opened from (D-02). */
 function resumeFromPause(){
  if(game.inventoryOpen||game.panel)return;
  if(touchPreferred()||compat||wasCompat){enterCompat();return;}
  compat=false;canvas.focus();escapeResumePending=true;
  // The same request the card's primary button makes, but a refusal must not leave
  // the menu up: the pending flag lets the error path fall back to drag controls.
  void canvas.requestPointerLock()?.catch(()=>settleEscapeResume());
 }
 /** An Esc resume the browser refused becomes drag mode, not another pause. */
 function settleEscapeResume(){
  if(!escapeResumePending)return;
  escapeResumePending=false;
  if(game.paused&&!game.panel&&!game.inventoryOpen)enterCompat();
 }
 /** Analog stick input in [-1, 1] per axis; a moved stick claims control only while the game is running, never from pause. */
 function touchMove(forward:number,right:number){
  if(!enabled||game.paused||game.inventoryOpen||game.panel)return;
  touchForward=T.MathUtils.clamp(Number.isFinite(forward)?forward:0,-1,1);touchRight=T.MathUtils.clamp(Number.isFinite(right)?right:0,-1,1);
  if(touchForward===0&&touchRight===0)return;
  if(!controlled()){game.takeover('human_compat');compat=true;game.paused=false;canvas.focus();}
 }
 function touchRun(on:boolean){if(!enabled)return;touchSprint=!!on;}
 /** The one writer of the first-person arms and held item (Ruling 36): visibility and the
  * story carry pose are set together, so the open MacBook never shows one frame in the walking pose. */
 const showViewModel=()=>{const using=deviceOpen||!!decoderFrame;if(opening)firstPerson.setCarry(using);arms.visible=firstPersonVisible({enabled,first:game.view==='first',story:opening,deviceOpen:using,hidden:firstPersonHidden});};
 function updateCamera(dt:number){const p=game.body.position;
  // Scripted cameras hide the body without changing the saved walking preference.
  const scripted=storyCamera||game.cameraLift>0||!!document.body.dataset.campaignFocus||document.body.classList.contains('prologue-active');
  student.root.visible=enabled&&!scripted&&game.view==='third';showViewModel();
  if(game.view==='first'||scripted){
   camera.position.copy(p).y+=C.eyeHeight+game.cameraLift+(bob&&!game.paused&&game.body.grounded&&Math.hypot(game.body.velocity.x,game.body.velocity.z)>.1?Math.sin(game.timeMs*.012)*.018:0);camera.rotation.set(-game.pitch,game.yaw,0,'YXZ');actualDistance=0;
  }else{
   const target=p.clone().add(new T.Vector3(0,C.targetHeight,0));
   const a=T.MathUtils.clamp(game.pitch+.22,-.18,1.36),dir=new T.Vector3(Math.sin(game.yaw)*Math.cos(a),Math.sin(a),Math.cos(game.yaw)*Math.cos(a));let allowed=distance;
   for(const [x,y] of [[0,0],[.18,.15],[-.18,.15],[.18,-.15],[-.18,-.15]]){const origin=target.clone().add(new T.Vector3(Math.cos(game.yaw)*x,y,-Math.sin(game.yaw)*x));ray.set(origin,dir);ray.far=distance+.22;const hit=ray.intersectObjects(world.meshes,false)[0];if(hit)allowed=Math.min(allowed,Math.max(.10,hit.distance-.22));}
   actualDistance=allowed<actualDistance?allowed:T.MathUtils.damp(actualDistance,allowed,16,dt);
   camera.position.copy(target).addScaledVector(dir,actualDistance);const ground=world.support(camera.position.x,camera.position.z,camera.position.y);if(ground!==null)camera.position.y=Math.max(ground+.16,camera.position.y);camera.lookAt(target);
   // If fully backed into a corner, hide the avatar rather than put its face across the lens.
   student.root.visible=actualDistance>.65;
  }
  if(down&&!scripted&&!reducedMotion.matches){
   const {drop,brace,plant}=knockdownPose(down.time,down.terminal);
   if(game.view==='first'){
    const ground=world.floorAt(camera.position.x,camera.position.z,camera.position.y)??p.y;
    camera.position.y=Math.max(ground+.23,camera.position.y-1.38*drop-.28*plant-.09*brace);
    camera.rotateX(.23*drop-.18*brace+.10*plant);
    camera.rotateZ(down.side*(.28*drop+.045*brace));
   }else{
    // Lower the aim point with the body, keeping the collision-safe camera orbit.
    camera.lookAt(p.x,p.y+C.targetHeight-.78*drop-.24*plant,p.z);
   }
  }else if(impactLeft>0&&!scripted&&!reducedMotion.matches){
   const t=1-impactLeft/impactTotal,fade=(1-t)**2*impactStrength;
   camera.rotateZ(impactSide*(.052+Math.sin(t*20)*.027)*fade);
   camera.rotateX((-.031+Math.sin(t*25)*.016)*fade);
   camera.position.y-=.045*fade;
  }
  camera.updateMatrixWorld();
 }
 function update(dt:number){inventoryUI.refresh();if(viewLock)game.view=viewLock;if(!enabled)return;const held=game.inventory.equipped?.itemId??null;student.equip(held);
  if(!decoderFrame||game.view!=='first')heldDecoder.detach();
  firstPerson.equip(decoderFrame&&game.view==='first'?'macbook-air-13-silver':held);
  dt=Math.min(dt,.1);decoderClock+=dt;const before=game.body.position.clone();
  if(!game.paused)impactLeft=Math.max(0,impactLeft-dt);
  const shocked=impactLeft>0||!!down;
  game.human=shocked?{forward:0,right:0,sprint:false}:{forward:Number(keys.has(KEYS.forward))-Number(keys.has(KEYS.back))+touchForward,right:Number(keys.has(KEYS.right))-Number(keys.has(KEYS.left))+touchRight,sprint:keys.has(KEYS.sprint)||keys.has('ShiftRight')||touchSprint};
  if(!game.paused){
   // A jump pressed a moment before landing is re-armed on the first grounded step.
   if(shocked){game.humanJump=false;jumpBuffer=0;}
   if(jumpBuffer>0){
    jumpBuffer=Math.max(0,jumpBuffer-dt*1000);
    if(game.body.grounded&&!game.humanJump){game.humanJump=true;jumpBuffer=0;}
   }
   accumulator+=dt;while(accumulator>=C.fixedStep){game.step(C.fixedStep);accumulator-=C.fixedStep;}
  }
  const d=game.body.position.clone().sub(before),travel=Math.hypot(d.x,d.z);
  if(!down&&travel>.00001){const desired=Math.atan2(-d.x,-d.z);turn+=Math.atan2(Math.sin(desired-turn),Math.cos(desired-turn))*(1-Math.exp(-C.turnSharpness*dt));}
  student.root.position.copy(game.body.position);student.root.rotation.y=turn;student.animate(game.paused?0:dt,travel,game.body.grounded,game.body.velocity.y,Math.hypot(game.body.velocity.x,game.body.velocity.z));if(down){const p=knockdownPose(down.time,down.terminal);student.poseKnockdown(p.drop,p.brace,p.plant,down.side);}updateCamera(dt);
  const first=game.view==='first';
  deviceView.update(dt,first,first?firstPerson.held:student.held);
  const physical=!!decoderFrame&&first&&arms.visible&&!game.paused&&!game.panel&&heldDecoder.update(firstPerson.held,decoderFrame,decoderClock);
  if(physical){
   const hinge=firstPerson.held?.getObjectByName('Lid_Hinge');
   if(hinge)hinge.rotation.x=-1.72;
   arms.position.set(0,.035,-Math.max(0,.83-camera.aspect)*.23);
  }else if(mountedDecoder){
   heldDecoder.detach();
   if(!deviceOpen){
    arms.position.set(0,0,0);
    const hinge=firstPerson.held?.getObjectByName('Lid_Hinge');if(hinge)hinge.rotation.x=-1.15;
   }
  }
  if(physical!==mountedDecoder){document.body.toggleAttribute('data-held-guardian',physical);mountedDecoder=physical;}
 }
 function reset(){clearReaction();pause('reset');game.spawn();student.gait.reset();student.animate(.02,0,true,0);turn=game.yaw;actualDistance=distance;updateCamera(1);}
 reset();student.root.visible=false;
 return{camera,student,interactions,computers,enter,enterCompat,touchMove,touchRun,touchPreferred,update,reset,pause,openInventory,closeInventory,firstPerson,openPanel(panel:'computer'|'settings'|'door',physicalScreen=false){deviceOpen=physicalScreen&&panel==='computer';deviceView.show(deviceOpen);clear();compat=false;game.openPanel(panel);showViewModel();if(locked())document.exitPointerLock();},closePanel(){deviceOpen=false;deviceView.show(false);clear();game.closePanel();showViewModel();},
  showHeldDecoder(frame:HeldDecoderFrame|null){decoderFrame=frame;},
  /** Lock motion for a chapter briefing. Only its explicit skip may use F. */
  setStoryCamera(active:boolean,onSkip?:()=>void){skipStoryCamera=active?onSkip:undefined;if(storyCamera===active)return;storyCamera=active;clear();if(!active)updateCamera(0);},
  applyImpact(seconds:number,side:number,strength:number){impactLeft=impactTotal=seconds;impactSide=side<0?-1:1;impactStrength=strength;game.humanJump=false;jumpBuffer=0;},
  holdForGrab(){game.reactionIntent=()=>({forward:0,right:0,sprint:false});},
  knockDown(x:number,z:number,terminal:boolean){
   clearReaction();
   const cross=x*Math.cos(game.yaw)-z*Math.sin(game.yaw);
   down={time:0,side:cross<0?-1:1,x,z,terminal};
   turn=game.yaw;
   game.humanJump=false;jumpBuffer=0;
   game.reactionIntent=(dt)=>{
    if(!down)return {forward:0,right:0,sprint:false};
    down.time+=dt;
    if(!down.terminal&&down.time>=KNOCKDOWN_SECONDS){clearReaction();return {forward:0,right:0,sprint:false};}
    const force=.68*knockdownPose(down.time,down.terminal).slide;
    return {forward:-(Math.sin(game.yaw)*down.x+Math.cos(game.yaw)*down.z)*force,
     right:(Math.cos(game.yaw)*down.x-Math.sin(game.yaw)*down.z)*force,sprint:false};
   };
  },
  get knockedDown(){return !!down;},
  clearImpact(){clearReaction();},
  /** A chapter's request to hide the arms and held item. */
  setFirstPersonHidden(hidden:boolean){firstPersonHidden=hidden;showViewModel();},setComfort(fov:number,shake:boolean){camera.fov=T.MathUtils.clamp(fov,60,90);camera.updateProjectionMatrix();bob=shake;}, get game(){return game;},get position(){return game.body.position;},get world(){return world;},get enabled(){return enabled;},get state(){return{...game.observe(),yaw:game.yaw,pitch:game.pitch,distance,actualDistance,locked:locked(),compat,touchSprint,keys:[...keys]};},
  setSensitivity(v:number){sensitivity=T.MathUtils.clamp(v,.0004,.006);},
  /** Pin a view for a special mode or pass null to restore the V toggle. */
  lockView(view:'first'|'third'|null){viewLock=view;if(view){game.view=view;updateCamera(1);}},get viewLock(){return viewLock;},takeover(){pause('human_takeover');},enableAI(){if(locked())document.exitPointerLock();clear();game.enableAI();},
  setEnabled(v:boolean){if(!v)deviceView.show(false);game.inventoryOpen=false;enabled=v;pause('mode_change');student.root.visible=v&&game.view==='third';showViewModel();if(v)updateCamera(1);},
  inspectAt(x:number,y:number,z:number,heading=0){pause('qa_inspection');student.gait.reset();student.animate(.02,0,true,0);game.body.position.set(x,y,z);game.body.velocity.set(0,0,0);game.yaw=heading;game.pitch=0;turn=heading;student.root.position.copy(game.body.position);updateCamera(1);},
  resize(w:number,h:number){if(w<=0||h<=0||!Number.isFinite(w/h)||camera.aspect===w/h)return;camera.aspect=w/h;camera.updateProjectionMatrix();},
  rebuild(next:BuildingSpec[],s:SiteParameters){pause('rebuild');world.dispose();specs=next;site=s;world=createNavigation(specs,site,opening);game.replaceWorld(world,specs,site);reset();},dispose(){if(disposed)return;disposed=true;enabled=false;heldDecoder.dispose();document.body.removeAttribute('data-held-guardian');deviceView.show(false);events.abort();pause('dispose');interactions.clear();computers.clear();world.dispose();student.root.removeFromParent();camera.removeFromParent();student.dispose();inventoryUI.dispose();firstPerson.dispose();firstPerson.root.removeFromParent();disposeAsset(camera);}};
}
