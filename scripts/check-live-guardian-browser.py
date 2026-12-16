"""Desktop and touch-emulation regression for the campaign guardian. Uses isolated Chrome contexts."""
from playwright.sync_api import sync_playwright
import math
import os
URL=os.environ.get('CAMPUS_URL','http://127.0.0.1:5270/').rstrip('/')+'/?experience=opening&intro=0&checkpoint=lawn&quality=low'
P="""([x,z])=>{const c=__CAMPUS,g=c.explorer.game;g.body.position.set(x,c.explorer.world.support(x,z,2)??0,z);g.body.velocity.set(0,0,0);g.body.grounded=true;}"""
R="""()=>{const c=__CAMPUS,d=c.campaign.debug.lawn,g=c.explorer.game;return {s:d.state(),hearts:d.hearts(),decoder:d.decoder(),paused:g.paused,pose:g.body.position.toArray(),camera:c.viewer.activeCamera.rotation.z};}"""
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROME_PATH','/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'),headless=True,args=['--enable-webgl','--use-angle=metal','--no-sandbox'])
 try:
  for phone in ((True,) if os.environ.get('ONLY_TOUCH')=='1' else (True,False)):
   ctx=b.new_context(**(p.devices['iPhone 13'] if phone else {'viewport':{'width':1200,'height':800}}))
   page=ctx.new_page(); errors=[]; page.on('pageerror',lambda e:errors.append(str(e)))
   page.add_init_script('''(() => {
    window.calibrationTones=[];
    const start=OscillatorNode.prototype.start;
    OscillatorNode.prototype.start=function(...args){
     if(this.frequency.value===988){
      const d=window.__CAMPUS?.campaign?.debug?.lawn?.decoder();
      window.calibrationTones.push({inZone:d?.inZone, at:d?.at, from:d?.from, audio:this.context.state});
     }
     return start.apply(this,args);
    };
   })()''')
   page.goto(URL)
   page.wait_for_function("()=>window.__CAMPUS?.campaign?.state()?.stage==='to_lawn'",timeout=45000)
   # Enter via the same audio-unlocking gesture as a player, with drag controls in headless Chrome.
   page.locator('#enter-compat').evaluate('button=>button.hidden=false')
   page.locator('#enter-compat').click()
   entry=page.evaluate('()=>__CAMPUS.campaign.objective().target');page.evaluate(P,[entry[0],entry[2]])
   page.wait_for_function("()=>document.body.dataset.guardian==='intro'")
   if phone: page.locator('[data-touch=interact]').tap()
   else: page.keyboard.press('f')
   page.wait_for_function("()=>document.body.dataset.guardian==='field'&&document.body.hasAttribute('data-live-guardian')")
   if phone: page.locator('[data-touch=computer]').tap()
   else: page.keyboard.press('c')
   panel=page.locator('.live-decoder');assert panel.is_visible() and not page.evaluate(R)['paused']
   page.wait_for_function("()=>document.body.hasAttribute('data-held-guardian')")
   bounds=page.evaluate('''()=>{const c=__CAMPUS,cam=c.viewer.activeCamera,screen=cam.getObjectByName('Live_guardian_MacBook_display');
    screen.updateWorldMatrix(true,false);const V=screen.position.constructor;
    return [[-.137,-.086],[.137,-.086],[-.137,.086],[.137,.086]].map(([x,y])=>screen.localToWorld(new V(x,y,0)).project(cam).toArray());
   }''')
   assert all(abs(x)<.98 and -.98<y<.15 for x,y,_ in bounds), bounds
   assert (panel.evaluate("n=>getComputedStyle(n).clipPath")=='none')==phone
   rect=panel.bounding_box();assert rect['width']<page.viewport_size['width']*.63
   if phone:
    calibration=page.get_by_role('button',name='R · Calibrate')
    assert calibration.is_visible()
    lion=page.evaluate(R)['s']['lion']
    page.evaluate(P,[lion['x'],lion['z']+5])
    page.wait_for_function("()=>{const s=__CAMPUS.campaign.debug.lawn.state();return s.phase==='chargeWarn'&&s.remaining<.46}",timeout=25000,polling=35)
    w=page.evaluate(R)['s'];o=w['origin'];y=w['yaw']
    page.evaluate(P,[o['x']+math.sin(y)*3+math.cos(y)*4.2,o['z']+math.cos(y)*3-math.sin(y)*4.2])
    page.wait_for_function("()=>__CAMPUS.campaign.debug.lawn.decoder().ready",timeout=8000,polling=15)
    assert calibration.is_disabled()
    assert panel.locator('.decoder-timing').get_attribute('data-phase')=='ready'
    assert page.evaluate('window.calibrationTones.length')==0
    page.wait_for_function("()=>{const d=__CAMPUS.campaign.debug.lawn.decoder();return d.inZone&&d.at>=d.from+.02}",timeout=8000,polling=15)
    calibration.tap(force=True,timeout=1000)
    assert page.evaluate(R)['decoder']['progress']>=20
    tones=page.evaluate('window.calibrationTones')
    assert len(tones)==1 and tones[0]['inZone'] and -1e-7<=tones[0]['at']-tones[0]['from']<.07 and tones[0]['audio']=='running',tones
    print('PASS mobile: one real Web Audio tone at the start of the valid window',tones,flush=True)
    assert not errors,errors
    print('PASS touch: active viewport, real SKIP, MAC, and recovery calibration taps',flush=True)
    ctx.close();continue
   b0=page.evaluate(R);origin=b0['s']['lion'];page.keyboard.down('w');page.wait_for_timeout(500);page.keyboard.up('w');b1=page.evaluate(R)
   assert math.dist(b0['pose'],b1['pose'])>.25,(b0,b1)
   print('PASS real movement with MacBook open and unpaused',flush=True)
   page.keyboard.press('q')
   assert page.evaluate(R)['s']['phase']!='stunned'
   # Stand in a committed attack's lane to verify real hit feedback through the game.
   page.evaluate(P,[origin['x'],origin['z']+5.0])
   page.wait_for_function("()=>__CAMPUS.campaign.debug.lawn.state().phase==='chargeWarn'",timeout=25000)
   warn=page.evaluate(R)['s'];o=warn['origin'];y=warn['yaw'];page.evaluate(P,[o['x']+math.sin(y)*4,o['z']+math.cos(y)*4])
   page.wait_for_function("()=>__CAMPUS.campaign.debug.lawn.hearts()<10",timeout=10000)
   page.wait_for_function("()=>Math.abs(__CAMPUS.viewer.activeCamera.rotation.z)>.006",timeout=1500)
   a=page.evaluate(R);assert a['hearts']==7 and not a['paused'],a
   assert page.locator('.guardian-impact').is_visible()
   page.keyboard.down('w');page.wait_for_timeout(320);page.keyboard.up('w')
   after=page.evaluate(R);assert math.dist(a['pose'],after['pose'])<.18,(a,after)
   print('PASS real charge removes three hearts; in-place stagger blocks movement, not the game clock',flush=True)
   page.wait_for_timeout(680)
   for round in range(6):
    if page.evaluate(R)['decoder']['progress']==100: break
    page.evaluate(P,[origin['x']+2.2,origin['z']+4.2])
    page.wait_for_function("()=>{const s=__CAMPUS.campaign.debug.lawn.state();return s.phase.endsWith('Warn')&&s.remaining<.44}",timeout=25000,polling=40)
    w=page.evaluate(R)['s'];o=w['origin'];y=w['yaw']
    if w['phase']=='chargeWarn': evade=[o['x']+math.sin(y)*3+math.cos(y)*4.2,o['z']+math.cos(y)*3-math.sin(y)*4.2]
    elif w['phase']=='swipeWarn': evade=[o['x']-math.sin(y)*3.5,o['z']-math.cos(y)*3.5]
    else: evade=[o['x']+5.75,o['z']]
    page.evaluate(P,evade)
    if round==0:
     page.wait_for_function("()=>__CAMPUS.campaign.debug.lawn.decoder().ready",timeout=9000,polling=12)
     page.keyboard.press('r') # no mistake before the needle starts
     sample=page.evaluate(R)['decoder']
     assert sample['move'] and sample['progress']==0,sample
    page.wait_for_function("()=>__CAMPUS.campaign.debug.lawn.decoder().perfect",timeout=9000,polling=15)
    page.keyboard.press('r'); print('decode',page.evaluate(R)['decoder']['progress'],flush=True)
   assert page.evaluate(R)['decoder']['progress']==100
   tones=page.evaluate('window.calibrationTones')
   assert 4<=len(tones)<=5 and all(t['inZone'] and -1e-7<=t['at']-t['from']<.07 and t['audio']=='running' for t in tones),tones
   print('PASS desktop: one real Web Audio tone per valid window',tones,flush=True)
   # The rendered MacBook screen (not just the DOM fallback) displays the earned full meter.
   page.wait_for_function('''()=>{const s=__CAMPUS.viewer.activeCamera.getObjectByName('Live_guardian_MacBook_display');
     const pixel=s?.material.map.image.getContext('2d').getImageData(450,107,1,1).data;
     return pixel&&pixel[1]>160;
   }''')
   page.evaluate(P,[origin['x']-2,origin['z']+6])
   page.keyboard.press('q')
   page.wait_for_function("()=>__CAMPUS.campaign.debug.lawn.state().phase==='stunned'")
   page.keyboard.down('f')
   page.wait_for_function("()=>__CAMPUS.campaign.state().stage==='to_sports'",timeout=10000)
   page.keyboard.up('f')
   assert not errors,errors
   print('PASS four-to-five live calibrations, manual Agent freeze, and held-F shutdown advance to sports',flush=True)
   ctx.close()
 finally:b.close()
