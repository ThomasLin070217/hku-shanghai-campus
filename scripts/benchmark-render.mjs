// Local Vite only. No player, input events or debug endpoints. Compare the same
// opening geometry, camera paths and resolution in two checkouts.
import {chromium} from 'playwright-core';
import {mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
const out=process.argv[2]??'work/render-lab/latest';
const quality=process.argv[3]==='low'?'low':'auto';
const samples=Number(process.argv[4]??120);
if(!Number.isInteger(samples)||samples<8||samples%4)throw Error('FRAMES must be a multiple of four, >= 8');
const port=Number(process.env.PORT??5184);
const origin='http://127.0.0.1:'+port;
await mkdir(out,{recursive:true});
const uncapped=process.env.BENCH_UNCAPPED==='1';
const args=['--ignore-gpu-blocklist'];
if(uncapped)args.push('--disable-frame-rate-limit','--disable-gpu-vsync');
const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL??'chrome',headless:true,args});
try{
 const page=await browser.newPage({viewport:quality==='low'?{width:1024,height:576}:{width:1920,height:1080},deviceScaleFactor:1,hasTouch:quality==='low'});
 const errors=[];
 // No hot reload inside a measurement. This tab has no app or HMR client.
 await page.route('**/@vite/client*',route=>route.fulfill({contentType:'text/javascript',body:'export const createHotContext=()=>({}),injectQuery=s=>s,updateStyle=()=>{},removeStyle=()=>{}'}));
 page.on('pageerror',e=>{console.error(e);errors.push(e.message);});
 page.on('console',msg=>{if(msg.type()==='error'){console.error(msg.text().slice(0,1000));errors.push(msg.text());}});
 await page.route('**/render-lab?*',async route=>{
  await route.fulfill({contentType:'text/html',body:'<!doctype html><body style="margin:0;height:100vh;overflow:hidden"></body>'});
 });
 // Lock the resolution only in this test tab. Leave normal RAF and the game's
 // amortised shadow schedule intact, including the expensive refresh frames.
 await page.route('**/src/viewer/siteViewer.ts*',async route=>{
  const response=await route.fetch(),code=await response.text();
  if(!code.includes('governor.sample(raw)'))throw Error('Check the resolution governor hook');
  await route.fulfill({response,body:code.replace('governor.sample(raw)','false')});
 });
 await page.goto(origin+'/render-lab?quality='+quality);
 const info=await page.evaluate(async()=>{
  // Keep the browser's current animation cadence as a control for
  // power-saving and display refresh changes between benchmark runs.
  const tick=()=>new Promise(resolve=>requestAnimationFrame(resolve));
  const start=await tick();
  let stop=start;
  for(let i=0;i<30;i++)stop=await tick();
  const emptyFps=+(30000/(stop-start)).toFixed(1);
  const lab=await import('/scripts/render-sample.ts');
  window.lab=await lab.setup();
  return {...window.lab.info,emptyFps};
 });
 console.log(info);
 const results={...info,quality,samples,uncapped,views:{}};
 for(const name of info.views){
  if(process.argv[5]&&name!==process.argv[5])continue;
  const {image,...data}=await page.evaluate(([name,n])=>window.lab.sample(name,n),[name,samples]);
  await writeFile(join(out,name+'.png'),Buffer.from(image.split(',')[1],'base64'));
  results.views[name]=data;
  console.log(name,data.metrics);
  await writeFile(join(out,'report.json'),JSON.stringify(results,null,1)+'\n');
 }
 if(errors.length)throw Error('Render errors: '+errors.length);
}finally{await browser.close();}
