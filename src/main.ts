import {createOpeningExperience} from './opening/experience';
import {createOpeningAtmosphere,type OpeningAtmosphere} from './opening/atmosphere';
import {loadWorldThreat,sealWorld} from './gameplay/worldThreat';
const route=new URLSearchParams(location.search).get('experience');
const sportsMode=route==='sports-hall';
const openingMode=route!=='survey'&&!sportsMode;
const publicPlaytest=import.meta.env.MODE==='playtest';
import {createSceneInspector} from './scene/inspector';
import {createSceneService} from './scene/service';
import {sceneRegistry} from './scene/registry';
import {prepareModelTextures,deferredTextureStats} from './model/deferredTextures';
import {createExperience} from './gameplay/experience';
import {createSportsDoor,createSportsRescueExperience} from './gameplay/sportsDoor';
import {createStudentCrowd} from './gameplay/studentCrowd';
import {CONTROL_GUIDE,KEYS,keyLabel} from './exploration/config';
import {buildLounge} from './model/buildLounge';
import {createGlassEnvironment} from './viewer/glassEnvironment';
import {createNightLighting} from './viewer/nightLighting';
import {connectAgent} from './agent/bridge';
import './style.css';
import './ui/exploration.css';
import {setText,setHidden} from './ui/dom';
import {createExplorer} from './exploration/controller';
import * as T from 'three';
import {buildSite} from './model/buildSite';
import {SCALE_CALIBRATION} from './model/scaleCalibration';
import {cloneBuildings,SITE,parseCampusConfig,type BuildingSpec} from './model/campusParameters';
import {modelStats,disposeAsset,resourceReport} from './model/buildCampus';
import {createSiteViewer,type CampusView} from './viewer/siteViewer';
import {exportGLB,reloadGLB,download} from './viewer/export';
let specs=cloneBuildings(),site={...SITE},asset=buildSite(specs,site,openingMode),imported:T.Object3D|null=null,selected='B04';
const app=document.querySelector<HTMLDivElement>('#app')!;
app.innerHTML=`<header class="header"><a class="brand" href="./"><span class="brand-mark">H<span>K</span>U</span><span class="brand-copy">SHANGHAI<span>数字巡检 · 09</span></span></a><div class="header-right"><a href="./characters.html" target="_blank">人物图鉴 ↗</a><button id="night-toggle">切换夜景</button><a href="./interiors.html" target="_blank">实录室内 ↗</a><button id="lounge-toggle">5号楼 · 4F</button><button id="mode-toggle" class="mode-toggle">模型浏览与导出</button><button id="walk-photo" class="walk-photo">保存视角 ↓</button><span class="status-dot"></span><span>正常校园</span> <span class="header-divider">/</span><span>张江基地</span> <a href="./evidence/nov14-video/index.html" target="_blank">验收档案 ↗</a></div></header>
<main class="layout"><aside class="sidebar"><div class="eyebrow">ZHANGJIANG · CAMPUS ATLAS</div><h1 class="campus-title">HKU<br><em>Shanghai.</em></h1><p class="lead">七组建筑，一条公共空间轴线。</p><p class="asset-description">基于校方实景、设计方航拍与卫星布局。<br>可逐栋检查和编辑的正常校园资产。</p>
<div class="section-title">校园视图 <span>01—06</span></div><div class="views"><button data-view="iso" class="active">校园总览</button><button data-view="top">总平面</button><button data-view="north">北侧运动区</button><button data-view="south">南侧入口</button><button data-view="plaza">中央庭院</button><button data-view="selected">选中建筑</button></div>
<div class="section-title spacing">建筑索引 <span>7 BUILDINGS</span></div><div id="building-list" class="building-list"></div><div id="building-note" class="building-note"></div><label class="toggle-row"><span>单栋查看</span><input id="isolate" type="checkbox"><i></i></label>
<details class="parameters"><summary>编辑选中建筑 <span>＋</span></summary><p class="tiny">米制估计参数，楼号位置按候选总图核对。修改后实时重建，JSON 可保存及恢复。</p><div class="param-grid">${[['x','位置 X'],['z','位置 Z'],['width','宽度'],['depth','进深'],['height','高度'],['floors','楼层估计'],['bays','立面分格'],['rotation','转向角度']].map(([key,label])=>`<label>${label}<input type="number" name="${key}" step="${['floors','bays'].includes(key)?1:.1}"></label>`).join('')}</div><div class="param-buttons"><button id="apply">应用参数</button><button id="restore">恢复校园</button></div><div class="param-buttons"><button id="save-config">保存 JSON</button><button id="load-config">读取 JSON</button></div><input type="file" id="file-config" accept=".json" hidden></details>
<div class="section-title spacing">场景图层</div>${[['environment','地面、道路与绿化'],['circulation','步道、大台阶与下沉空间'],['sports','北侧运动设施'],['labels','建筑编号']].map(([id,name])=>`<label class="toggle-row"><span>${name}</span><input id="${id}" type="checkbox" checked><i></i></label>`).join('')}
<div class="evidence-note"><span class="small-label">证据边界</span><p><b>整体布局与可见形态交叉核对</b><br>水平量级已通过卫星测距核对；高度、隐藏面与连接节点仍为估计。</p><button id="evidence-open">查看已确认与暂定项 ↗</button></div>
<div class="export-section"><div class="section-title">导出资产</div><select id="export-scope" aria-label="导出范围"><option value="all">整个校园</option><option value="selected">选中建筑 · 局部原点</option></select><label class="check-row"><input id="include-env" type="checkbox" checked>全校导出包含当前可见环境</label><button id="export-glb" class="primary">导出 GLB ↓</button><div class="secondary-row"><button id="export-png">保存 PNG ↓</button><button id="load-glb">重载 GLB ↑</button></div><button id="return-model" class="return-model">恢复可编辑校园 ↺</button><input type="file" id="file-glb" accept=".glb" hidden><label class="check-row"><input id="transparent" type="checkbox">透明 PNG · 隐藏地面和绿化</label></div><footer class="sidebar-footer">CAMPUS 002 <span>OPEN SOURCE / v9.0</span></footer></aside>
<section class="stage" aria-label="校园三维预览"><div id="viewport"></div><div id="labels-layer"></div><div class="stage-top"><span id="mode-label">正交 · 校园总览</span><button id="reset">↺ 重置总览</button></div><div class="stage-bottom"><span>拖动旋转 · 滚轮缩放 · 右键平移</span><span id="stats"></span></div><div class="model-tag"><span>07</span><div>ZHANGJIANG<small>HKU Shanghai campus · 正常状态</small></div></div><div id="toast" role="status"></div><div id="crosshair">+</div><div id="control-badge"><span id="control-state">人工 · 已暂停</span><button id="takeover">一键接管</button></div><div id="pause-panel"><div class="pause-card"><div class="eyebrow">HKU SHANGHAI / VOXEL CAMPUS</div><h2>校园数字巡检</h2><p>走访三个地标，收集校园记录，再用 MacBook 同步档案。顺序不限，约 3–5 分钟。</p><button id="enter-game" class="primary">进入探索</button><button id="enter-compat" hidden>拖动兼容模式</button><div class="key-guide">${CONTROL_GUIDE(openingMode)}</div><button id="experience-settings">设置与存档</button><button id="new-game">重新开始游戏…</button><p id="session-save" class="tiny"></p><button id="enable-ai">开启 AI 控制</button><p class="tiny" id="bridge-status">本机控制服务：未连接</p></div></div></section></main>
<dialog id="evidence-dialog"><button class="close-dialog" aria-label="关闭">×</button><div class="eyebrow">REFERENCE → CAMPUS</div><h2>可追溯的校园复原</h2><div class="evidence-images"><figure><img loading="lazy" src="./references/architect/A04.jpg" alt="设计方实景航拍，四栋高层与北侧低层"><figcaption>C01 / 设计方实景航拍</figcaption></figure><figure><img loading="lazy" src="./references/campus/phase2-07.jpg" alt="校方2026南草坪与HKU标识实景"><figcaption>C02 / 校方 2026 年南草坪</figcaption></figure></div><p><b>已确认：</b>七组建筑、两类高层立面、中央礼堂及大台阶、下沉广场、架空步道与现有运动设施类型。</p><p><b>合理推断：</b>高层楼列对齐、步道连接关系和北侧运动区安排。</p><p><b>暂定：</b>楼高、未测进深、层数、屋顶设备、隐藏面、步道节点标高和运动场精确边界。没有把规划图当作竣工图。</p><p><b>2026-11-14 测距：</b>CDS-1 屋顶约 60×45 m；北侧东西楼中心距约 116 m，两列楼各外移 6 m。影像日期未知，详见误差说明。</p><a href="./references/scale-calibration/index.html" target="_blank">查看卫星测距与修改前后对照 ↗</a><p><a href="./references/glass/index.html" target="_blank">查看玻璃、框架与背板修正对照 ↗</a></p><p>范围为芳春路主校区及紧邻运动带。盛夏路校外公寓、香港本部、上海其他基地不纳入此地块；2035 年剧情尚未添加。</p><a href="./references/campus-index.html" target="_blank">打开来源、编号拼图与逐栋依据 ↗</a></dialog>`;
const host=document.querySelector<HTMLElement>('#viewport')!,viewer=createSiteViewer(host);viewer.scene.add(asset.root);
const lounge=buildLounge();lounge.visible=false;viewer.scene.add(lounge);const glassEnvironment=createGlassEnvironment(viewer.renderer,viewer.scene);const lighting=createNightLighting(viewer.scene,glassEnvironment.refresh,viewer.lights);let loungeView=false;
let exploring=false;const explorer=createExplorer(viewer.renderer.domElement,viewer.scene,specs,site,openingMode);
let atmosphere:OpeningAtmosphere|undefined;
let viewportWidth=host.clientWidth,viewportHeight=host.clientHeight;const viewportObserver=new ResizeObserver(([entry])=>{viewportWidth=entry.contentRect.width;viewportHeight=entry.contentRect.height;explorer.resize(viewportWidth,viewportHeight);});viewportObserver.observe(host);explorer.resize(viewportWidth,viewportHeight);viewer.beforeRender.add(dt=>explorer.update(dt));
const elements=new Map<string,HTMLElement>();const el=(id:string)=>{let node=elements.get(id);if(!node){node=document.getElementById(id)!;elements.set(id,node);}return node;};const checked=(id:string)=>(el(id) as HTMLInputElement).checked;let timer:ReturnType<typeof setTimeout>;
function notify(message:string){el('toast').textContent=message;el('toast').classList.add('show');clearTimeout(timer);timer=setTimeout(()=>el('toast').classList.remove('show'),4500);}
const crowd=openingMode?null:createStudentCrowd();
if(crowd)viewer.scene.add(crowd.root);
let door:ReturnType<typeof createSportsDoor>|null=null;
const interactWithDoor=()=>door?.interact()??false;
const experience=openingMode
 ?createOpeningExperience(viewer.scene,explorer,notify,()=>asset.openingWorld,()=>atmosphere)
 :sportsMode?createSportsRescueExperience(explorer,interactWithDoor)
 :createExperience(viewer.scene,explorer,notify,{beforeInteract:interactWithDoor});
if(!openingMode){
 let dragControls=false;
 door=createSportsDoor({
  root:()=>asset.root,game:()=>explorer.game,notify,
  openPanel:()=>{dragControls=document.pointerLockElement!==viewer.renderer.domElement;explorer.openPanel('door');},
  closePanel:()=>explorer.closePanel(),resume:()=>dragControls?explorer.enterCompat():explorer.enter(),
  persist:()=>experience.persist(true),standalone:sportsMode
 });
 viewer.beforeRender.add(dt=>door?.update(dt));
}
function loadAssetTextures(root:T.Object3D){void prepareModelTextures(root).catch(()=>notify('招牌照片未能加载。可重试应用参数；导出时会再次加载。'));}
loadAssetTextures(asset.root);
const graphicsControls=['export-png','walk-photo','enter-game','enter-compat','enable-ai'];
viewer.renderer.domElement.addEventListener('webglcontextlost',()=>{graphicsControls.forEach(id=>(el(id) as HTMLButtonElement).disabled=true);experience.persist(true);explorer.pause('graphics_context_lost');experience.audio.setActive(false);experience.audio.stopPreviews();notify('画面连接已中断，游戏已暂停。恢复后可继续。');});
viewer.renderer.domElement.addEventListener('webglcontextrestored',()=>{graphicsControls.forEach(id=>(el(id) as HTMLButtonElement).disabled=false);explorer.pause('graphics_context_restored');glassEnvironment.invalidate();lighting.set(loungeView?false:nightRequested,loungeView?lounge:imported||asset.root);notify('画面已恢复，请点击继续游戏。');});
viewer.beforeRender.add(dt=>experience.update(dt));
function stats(){const s=modelStats(loungeView?lounge:imported||asset.root);el('stats').textContent=`${s.triangles.toLocaleString()} 三角面 · ${s.meshes} 网格`;return s;}
function select(id:string){if(loungeView)setView('iso');selected=id;document.querySelectorAll<HTMLElement>('[data-building]').forEach(e=>e.classList.toggle('active',e.dataset.building===id));const s=specs.find(b=>b.id===id)!;el('building-note').textContent=`${s.confidence}。${s.usage}。依据：${s.source}`;document.querySelectorAll<HTMLInputElement>('.param-grid input').forEach(i=>i.value=String(s[i.name as keyof BuildingSpec]));sync();if(checked('isolate'))setView('selected');}
const escapeHTML=(value:string)=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
let labels:HTMLElement[]=[];const labelPosition=new T.Vector3();
function index(){el('building-list').innerHTML=specs.map(b=>`<button data-building="${b.id}"><span>${b.id.slice(1)}</span>${escapeHTML(b.label)}</button>`).join('');el('labels-layer').innerHTML=specs.map(b=>`<button class="map-label" data-building="${b.id}">${b.id==='B04'?'CDS-1':b.id==='B06'?'礼堂':b.id.slice(1)}</button>`).join('');document.querySelectorAll<HTMLButtonElement>('[data-building]').forEach(b=>b.onclick=()=>select(b.dataset.building!));labels=Array.from(document.querySelectorAll<HTMLElement>('.map-label'));select(selected);}
function sync(){el('export-glb').textContent=loungeView?'导出 4F 休闲区 GLB ↓':'导出 GLB ↓';(el('export-scope') as HTMLSelectElement).disabled=loungeView;el('transparent').parentElement!.lastChild!.textContent=loungeView?'透明 PNG · 保留休闲区结构地板':'透明 PNG · 隐藏地面和绿化';const source=imported||asset.root;asset.root.visible=!imported&&!loungeView;if(imported)imported.visible=!loungeView;lounge.visible=loungeView;const isolated=checked('isolate');for(const id of ['environment','circulation','sports']){const name={environment:'Environment',circulation:'Circulation',sports:'Sports'}[id]!;const obj=source.getObjectByName(name);if(obj)obj.visible=checked(id)&&(id==='environment'||!isolated);}
 for(const b of specs){const obj=source.getObjectByName(b.id);if(obj)obj.visible=!isolated||b.id===selected;}el('labels-layer').style.display=checked('labels')&&!imported&&!loungeView?'block':'none';}
function setView(v:CampusView){if(loungeView){loungeView=false;sync();lighting.set(nightRequested,imported||asset.root);stats();}viewer.view(v,(imported||asset.root).getObjectByName(selected));document.querySelectorAll<HTMLButtonElement>('[data-view]').forEach(b=>b.classList.toggle('active',b.dataset.view===v));el('mode-label').textContent='正交 · '+({iso:'校园总览',top:'总平面',north:'北侧运动区',south:'南侧入口',plaza:'中央庭院',selected:specs.find(b=>b.id===selected)!.label}[v]);}
function rebuild(next:BuildingSpec[]){const before=debugMemory();const a=buildSite(next,site,openingMode);if(imported){viewer.scene.remove(imported);disposeAsset(imported);imported=null;}viewer.scene.remove(asset.root);disposeAsset(asset.root);asset=a;specs=next.map(s=>({...s}));viewer.scene.add(asset.root);loadAssetTextures(asset.root);explorer.rebuild(specs,site);experience.relocate();lighting.apply(asset.root);index();sync();stats();debugMemory('rebuild',before);}
/** Dev/review only: renderer resource counters before and after a rebuild. A repeated
 * rebuild that keeps growing these numbers is the leak signal; a flat line is the pass. */
function debugMemory(label?:string,before?:{geometries:number;textures:number;programs:number}){const info=viewer.renderer.info,now={geometries:info.memory.geometries,textures:info.memory.textures,programs:info.programs?.length??0};if(label&&(import.meta.env.DEV||import.meta.env.MODE==='review'))console.debug('[campus] '+label,before,'->',now);return now;}
for(const id of ['environment','circulation','sports','labels','isolate'])el(id).onchange=()=>{sync();if(id==='isolate')setView(checked('isolate')?'selected':'iso');};
document.querySelectorAll<HTMLButtonElement>('[data-view]').forEach(b=>b.onclick=()=>setView(b.dataset.view as CampusView));
el('apply').onclick=()=>{try{const next=specs.map(b=>({...b})),s=next.find(b=>b.id===selected)!;document.querySelectorAll<HTMLInputElement>('.param-grid input').forEach(i=>{(s as unknown as Record<string,number>)[i.name]=Number(i.value);});rebuild(next);notify('已重新生成选中建筑及场景');}catch(e){notify(String(e));}};
el('restore').onclick=()=>{site={...SITE};rebuild(cloneBuildings());setView('iso');notify('已恢复参考校园');};
el('return-model').onclick=()=>{site={...SITE};rebuild(cloneBuildings());(el('isolate') as HTMLInputElement).checked=false;sync();setView('iso');notify('已恢复可编辑校园');};
el('save-config').onclick=()=>download(new Blob([JSON.stringify({version:2,modelVersion:8,units:'metres',scaleCalibration:SCALE_CALIBRATION,buildings:specs,site},null,2)],{type:'application/json'}),'HKU-campus-parameters.json');el('load-config').onclick=()=>el('file-config').click();el('file-config').onchange=async e=>{const input=e.target as HTMLInputElement;try{const f=input.files?.[0];if(!f)return;if(f.size>1048576)throw Error('校园参数文件不能超过1 MB');const c=parseCampusConfig(JSON.parse(await f.text()));const previousSite=site;site=c.site;try{rebuild(c.buildings);}catch(err){site=previousSite;throw err;}notify('已读取校园参数');}catch(err){notify(String(err));}finally{input.value='';}};
function exportTarget(){if(loungeView){const copy=lounge.clone(true);copy.visible=true;return copy;}const source=imported||asset.root;if((el('export-scope') as HTMLSelectElement).value==='selected'){const original=source.getObjectByName(selected);if(!original)throw new Error('导入资产中未找到选中楼栋');const copy=original.clone(true);copy.userData={...copy.userData,campusPlacement:original.position.toArray(),campusRotation:original.rotation.toArray()};copy.position.set(0,0,0);copy.rotation.set(0,0,0);copy.visible=true;return copy;}
 const copy=source.clone(true);if(!checked('include-env'))copy.getObjectByName('Environment')?.removeFromParent();return copy;}
el('export-glb').onclick=async()=>{const button=el('export-glb') as HTMLButtonElement;button.disabled=true;try{const b=await exportGLB(exportTarget());download(new Blob([b],{type:'model/gltf-binary'}),`HKU-Shanghai-${loungeView?'B05-4F-Lounge':(el('export-scope') as HTMLSelectElement).value==='selected'?selected:'Campus'}.glb`);notify(`GLB 已导出 · ${(b.byteLength/1048576).toFixed(2)} MB`);}catch(e){notify(String(e));}finally{button.disabled=false;}};
el('export-png').onclick=()=>{const env=(imported||asset.root).getObjectByName('Environment')||asset.environment;download(viewer.capture(checked('transparent'),env),`HKU-Campus-${viewer.getView()}.png`);notify('PNG 已保存');};el('load-glb').onclick=()=>el('file-glb').click();
el('file-glb').onchange=async e=>{const input=e.target as HTMLInputElement;try{const f=input.files?.[0];if(!f)return;if(f.size>120*1048576)throw new Error('请选择小于120 MB 的GLB');const g=await reloadGLB(await f.arrayBuffer());if(loungeView){loungeView=false;lounge.visible=false;lighting.set(nightRequested,imported||asset.root);}if(imported){viewer.scene.remove(imported);disposeAsset(imported);}imported=g.scene;viewer.scene.add(imported);lighting.apply(imported);(el('isolate') as HTMLInputElement).checked=false;sync();stats();const ids=specs.filter(b=>!!imported!.getObjectByName(b.id));if(ids.length===1){selected=ids[0].id;setView('selected');}else if(imported.getObjectByName('B05_4F_Stepped_Lounge')){viewer.view('selected',imported);el('mode-label').textContent='已重载 · 5号楼4F休闲区';}else setView('iso');notify('GLB 已重新加载；恢复可编辑校园可返回参数模型');}catch(err){notify(String(err));}finally{input.value='';}};
const dialog=el('evidence-dialog') as HTMLDialogElement;el('evidence-open').onclick=()=>dialog.showModal();document.querySelector<HTMLButtonElement>('.close-dialog')!.onclick=()=>dialog.close();
const ray=new T.Raycaster();let start=[0,0];host.onpointerdown=e=>{start=[e.clientX,e.clientY];};host.onpointerup=e=>{if(exploring||loungeView||document.body.classList.contains('scene-inspecting'))return;if(Math.hypot(e.clientX-start[0],e.clientY-start[1])>5||e.button!==0||imported)return;const r=host.getBoundingClientRect();ray.setFromCamera(new T.Vector2((e.clientX-r.left)/r.width*2-1,-(e.clientY-r.top)/r.height*2+1),viewer.camera);const hits=ray.intersectObjects([...asset.byId.values()].filter(b=>b.visible),true);if(hits[0]){let o:T.Object3D|null=hits[0].object;while(o&&!asset.byId.has(o.name))o=o.parent;if(o)select(o.name);}};
viewer.callbacks.add(()=>{if(exploring||loungeView)return;for(const [i,b] of specs.entries()){const tag=labels[i];const p=labelPosition.set(b.x,b.height+5,b.z).project(viewer.camera);tag.style.left=`${(p.x+1)/2*viewportWidth}px`;tag.style.top=`${(1-p.y)/2*viewportHeight}px`;tag.hidden=!asset.byId.get(b.id)!.visible||p.z>1||Math.abs(p.x)>1||Math.abs(p.y)>1;}});
window.addEventListener('keydown',e=>{if(exploring)return;if((e.target as HTMLElement).matches('input,select,textarea')||dialog.open)return;if(e.key.toLowerCase()==='r'){(el('isolate') as HTMLInputElement).checked=false;sync();setView('iso');}if(e.key==='1')setView('iso');if(e.key==='2')setView('top');});
function mode(walk:boolean){
 if(loungeView){loungeView=false;sync();lighting.set(nightRequested,imported||asset.root);}
 if(walk&&imported){viewer.scene.remove(imported);disposeAsset(imported);imported=null;asset.root.visible=true;}
 if(walk)lighting.set(nightRequested,asset.root);
 exploring=walk;viewer.renderer.domElement.setAttribute('aria-label',walk?(openingMode?'Campus exploration: ':'校园室外探索：')+CONTROL_GUIDE(openingMode)+' · '+keyLabel(KEYS.pause)+(openingMode?' pause':' 暂停'):'校园模型浏览：拖动旋转，滚轮缩放，右键平移');document.body.classList.toggle('exploring',walk);viewer.controls.enabled=!walk;viewer.setActiveCamera(walk?explorer.camera:viewer.camera);
 if(walk){for(const id of ['environment','circulation','sports'])(el(id) as HTMLInputElement).checked=true;(el('isolate') as HTMLInputElement).checked=false;sync();el('labels-layer').style.display='none';el('mode-label').textContent=openingMode?'Building 4 · Shanghai Campus':sportsMode?'体育馆 · 东门':'CDS-1 · 室外探索';el('reset').textContent=openingMode?'Return to checkpoint':sportsMode?'↺ 返回东门':'↺ 返回安全位置';document.querySelector('.stage-bottom>span')!.textContent=CONTROL_GUIDE(openingMode);}
 else{sync();setView('iso');el('reset').textContent='↺ 重置总览';document.querySelector('.stage-bottom>span')!.textContent='拖动旋转 · 滚轮缩放 · 右键平移';}
 explorer.setEnabled(walk);stats();el('mode-toggle').textContent=openingMode?(walk?'Campus model tools':'Return to opening'):(walk?'模型浏览与导出':'返回室外探索');
}
el('mode-toggle').onclick=()=>mode(!exploring);el('reset').onclick=()=>{if(exploring){if(sportsMode)experience.relocate();else explorer.reset();experience.persist(true);notify(openingMode?'Checkpoint restored. Your progress and backpack are preserved.':sportsMode?'已返回体育馆东门，门锁进度已保留。':'已返回安全位置，任务和背包已保留。');viewer.renderer.domElement.focus();}else{(el('isolate') as HTMLInputElement).checked=false;sync();setView('iso');}};
el('walk-photo').onclick=()=>download(viewer.capture(false,asset.environment),'HKU-outdoor-exploration.png');
let nightRequested=false;
el('night-toggle').onclick=()=>{if(loungeView){notify('休闲区采用室内照明；返回校园后可切换夜景');return;}nightRequested=!nightRequested;lighting.set(nightRequested,imported||asset.root);el('night-toggle').textContent=openingMode?(nightRequested?'Day mode':'Night mode'):(nightRequested?'切换日景':'切换夜景');};
function showLounge(){mode(false);loungeView=true;sync();lighting.set(false,asset.root);viewer.view('selected',lounge);el('mode-label').textContent='5号楼 · 4F 阶梯休闲区 / 独立剖视 · 尺寸估算';stats();notify('已确认楼栋与楼层。此为独立参考资产；点击返回室外探索可回到校园。');}
el('lounge-toggle').onclick=()=>showLounge();
index();stats();mode(true);const startView=new URLSearchParams(location.search).get('view');if(startView&&['iso','top','north','south','plaza','selected'].includes(startView)){mode(false);setView(startView as CampusView);}if(openingMode){atmosphere=createOpeningAtmosphere(viewer.scene,viewer.renderer,viewer.lights);let threat=loadWorldThreat();if(threat.phase==='clear'&&(experience as {runtime?:{curtain_deployed:boolean}}).runtime?.curtain_deployed)threat=sealWorld();if(threat.phase==='sealed')atmosphere.restoreSealed();document.getElementById('night-toggle')?.style.setProperty('display','none');}if(import.meta.env.DEV||import.meta.env.MODE==='review')Object.assign(window,{__CAMPUS:{viewer,explorer,experience,door,crowd,openingDebug:(experience as {debug?:unknown}).debug,mode,showLounge,lighting,atmosphere,lounge,worldThreat:()=>loadWorldThreat(),get asset(){return asset;},get imported(){return imported;},stats,select,setView,rebuild,exportTarget,perf:()=>viewer.perf(),memory:()=>debugMemory(),resources:()=>resourceReport(viewer.scene),deferred:()=>deferredTextureStats(),ready:true}});

el('enter-game').onclick=()=>explorer.enter();
el('takeover').onclick=()=>explorer.takeover();
el('enable-ai').onclick=()=>{if(agentBridge){agentBridge.claim();explorer.enableAI();}};

document.addEventListener('game-notice',e=>{notify((e as CustomEvent).detail);el('enter-compat').hidden=false;});
el('enter-compat').onclick=()=>explorer.enterCompat();
viewer.callbacks.add(()=>{const g=explorer.game;setHidden(el('pause-panel'),!exploring||!g.paused||g.inventoryOpen||!!g.panel);setHidden(el('crosshair'),!exploring||g.paused||g.view!=='first');setHidden(el('control-badge'),!exploring);const state=g.owner?'active':g.armed?'armed':'human';if(document.body.dataset.aiControl!==state)document.body.dataset.aiControl=state;setText(el('control-state'),openingMode?`${g.owner?'AI controlling':g.armed?'AI ready':'Player'} · ${g.paused?'Paused':g.view==='first'?'First person':'Third person'}`:`${g.owner?'AI 控制中':g.armed?'AI 待接入':'人工'} · ${g.paused?'已暂停':g.view==='first'?'第一人称':'第三人称'}`);});

const toolsMenu=document.createElement('details');toolsMenu.id='campus-tools';toolsMenu.innerHTML='<summary>校园工具</summary><div class="tools-content"></div>';document.querySelector('.header-right')!.append(toolsMenu);
for(const node of Array.from(document.querySelectorAll('.header-right > a,.header-right > button:not(#night-toggle)')))toolsMenu.querySelector('.tools-content')!.append(node);
toolsMenu.addEventListener('toggle',()=>{if(toolsMenu.open&&exploring)explorer.pause('tools_open');});
toolsMenu.querySelector('.tools-content')!.addEventListener('click',e=>{if((e.target as HTMLElement).closest('button,a'))toolsMenu.open=false;});
const help=document.createElement('button');help.textContent='操作帮助';help.onclick=()=>experience.openSettings();document.querySelector('.header-right')!.prepend(help);
const advanced=document.createElement('details');advanced.className='pause-options';advanced.innerHTML='<summary>重新开始 / AI 控制</summary>';el('session-save').after(advanced);advanced.append(el('new-game'),el('enable-ai'),el('bridge-status'));
if(publicPlaytest){el('enable-ai').hidden=true;el('bridge-status').hidden=true;}
const levelsLink=document.createElement('a');levelsLink.href='?experience=levels';levelsLink.textContent=openingMode?'Level select':'关卡选择';document.querySelector('.header-right')!.prepend(levelsLink);
const pauseLevelsLink=levelsLink.cloneNode(true) as HTMLAnchorElement;pauseLevelsLink.className='pause-levels-link';el('experience-settings').after(pauseLevelsLink);
const desktopNote=document.createElement('p');desktopNote.className='desktop-note';desktopNote.textContent='当前支持电脑键盘与鼠标；手机可浏览模型。';el('enter-game').before(desktopNote);
const inspector=createSceneInspector({host,scene:viewer.scene,camera:()=>viewer.activeCamera,root:()=>asset.root,ready:()=>!imported&&!loungeView,openModel:()=>{mode(false);(el('isolate') as HTMLInputElement).checked=false;for(const id of ['environment','circulation','sports'])(el(id) as HTMLInputElement).checked=true;sync();},frame:box=>{const center=box.getCenter(new T.Vector3()),size=box.getSize(new T.Vector3()),span=Math.max(size.x,size.y,size.z,2)*1.65;viewer.controls.target.copy(center);viewer.camera.position.copy(center).add(new T.Vector3(.8,.65,1).normalize().multiplyScalar(Math.max(15,span*1.5)));const aspect=host.clientWidth/host.clientHeight;const height=Math.max(span,span/aspect);Object.assign(viewer.camera,{left:-height*aspect/2,right:height*aspect/2,top:height/2,bottom:-height/2,zoom:1});viewer.camera.updateProjectionMatrix();viewer.camera.lookAt(center);viewer.controls.update();},notify});
viewer.callbacks.add(inspector.update);
const numberButton=document.createElement('button');numberButton.id='scene-index-toggle';numberButton.textContent='场景编号';numberButton.onclick=()=>inspector.setOpen(!inspector.opened);document.querySelector('.header-right')!.prepend(numberButton);
const sceneService=createSceneService(()=>asset.root,()=>explorer.game,id=>{inspector.show(id);});
const agentBridge=publicPlaytest?null:connectAgent(()=>explorer.game,()=>viewer.screenshot(),s=>el('bridge-status').textContent=openingMode?(s.includes('此窗口已连接')?'Local AI control service connected.':'Local AI control service unavailable or owned by another window.'):s,sceneService);
// Any stable scene ID (S001, R005, B04-P-...) can be a walkTo/lookAt target, resolved from the same registry the inspector uses.
explorer.game.entityResolver=id=>{const entity=sceneRegistry(asset.root).get(id);return entity?[entity.center[0],entity.center[1],entity.center[2]]:null;};
if(import.meta.env.DEV||import.meta.env.MODE==='review')Object.assign((window as unknown as {__CAMPUS:object}).__CAMPUS,{inspector});

// pagehide with BFCache keeps a paused, resumable page; only final unload disposes resources.
window.addEventListener('pagehide',event=>{experience.persist(true);explorer.pause('page_hidden');if(event.persisted)return;clearTimeout(timer);viewportObserver.disconnect();agentBridge?.dispose();inspector.dispose();door?.dispose();crowd?.dispose();experience.dispose();atmosphere?.dispose();explorer.dispose();lighting.dispose();glassEnvironment.dispose();disposeAsset(asset.root);disposeAsset(lounge);if(imported)disposeAsset(imported);viewer.dispose();});

if(!import.meta.env.DEV&&import.meta.env.MODE!=='review'){document.querySelectorAll('a[href*="evidence/"],.evidence-note').forEach(n=>n.remove());dialog.remove();}

if(openingMode){
 document.title='《屏障》BARRIER 2030 · High Table';document.body.classList.add('opening-mode');
 const copy:Record<string,string>={'mode-label':'Building 4 · Shanghai Campus','reset':'Return to checkpoint','mode-toggle':'Campus model tools','takeover':'Take control','night-toggle':'Night / Day','experience-settings':'Settings & save','new-game':'Restart opening…','enable-ai':'Enable AI control','bridge-status':'Local control service','enter-compat':'Drag controls','scene-index-toggle':'Scene index'};
 for(const [id,text]of Object.entries(copy)){const node=document.getElementById(id);if(node)node.textContent=text;}
 const pause=document.querySelector('.pause-card');if(pause){const eyebrow=pause.querySelector('.eyebrow');if(eyebrow)eyebrow.textContent='屏障 / BARRIER 2030';pause.querySelector('h2')!.textContent='屏障';pause.querySelector('p')!.textContent='BARRIER 2030 · You are a Student Ambassador on your way to the High Table Dinner. Begin on the campus shuttle.';pause.querySelector('.key-guide')!.textContent='WASD move · Shift run · Space jump · F interact · E backpack · C MacBook · V view';pause.querySelector('.desktop-note')!.textContent='Keyboard and mouse · Continue to look around and move';pause.querySelector('summary')!.textContent='Restart / AI control';}
 const help=document.querySelector('.header-right > button:not(#scene-index-toggle):not(#night-toggle)');if(help)help.textContent='Help';
 toolsMenu.querySelector('summary')!.textContent='Campus tools';advanced.querySelector('summary')!.textContent='Restart / AI control';
 document.querySelector('.brand-copy > span')!.textContent='屏障 · BARRIER 2030';
 document.querySelector('.stage-bottom > span')!.textContent='WASD move · Shift run · F interact · C MacBook · E backpack';
 for(const node of Array.from(document.querySelectorAll<HTMLElement>('.header-right > span'))){if(node.textContent==='正常校园')node.textContent='Campus';if(node.textContent==='张江基地')node.textContent='Shanghai';}
 const header=document.querySelector('.header-right');for(const node of Array.from(header?.childNodes??[]))if(node.nodeType===Node.TEXT_NODE){if(node.textContent?.includes('正常校园'))node.textContent='Campus';else if(node.textContent?.includes('张江基地'))node.textContent='Shanghai';}
}
if(sportsMode){
 document.title='HKU Shanghai · 体育馆营救';
 document.querySelector('.brand-copy > span')!.textContent='体育馆营救';
 document.querySelector('.pause-card .key-guide')!.textContent='WASD 移动 · 鼠标环视 · F 门禁 · Esc 暂停';
}
if(publicPlaytest)advanced.querySelector('summary')!.textContent=openingMode?'Restart':'重新开始';
