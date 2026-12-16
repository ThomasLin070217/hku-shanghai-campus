"""Desktop and touch-emulation regression for the campaign guardian. Uses isolated Chrome contexts."""
from playwright.sync_api import sync_playwright
import math
import os
URL=os.environ.get('CAMPUS_URL','http://127.0.0.1:5268/').rstrip('/')+'/?experience=opening&intro=0&checkpoint=lawn&quality=low'
P="""([x,z])=>{const c=__CAMPUS,g=c.explorer.game;g.body.position.set(x,c.explorer.world.support(x,z,2)??0,z);g.body.velocity.set(0,0,0);g.body.grounded=true;}"""
R="""()=>{const c=__CAMPUS,d=c.campaign.debug.lawn,g=c.explorer.game;return {s:d.state(),hearts:d.hearts(),decoder:d.decoder(),paused:g.paused,pose:g.body.position.toArray(),camera:c.viewer.activeCamera.rotation.z};}"""
# The phone top-right corner is not free: at 844x390 the old decoder rect covered
# RUN/MENU/BAG/JUMP and the fullscreen toggle. Landscape is how a phone plays the
# lawn, so the open decoder must intersect neither the action pad nor the banner.
L="""()=>{const panel=document.querySelector('.live-decoder'),p=panel.getBoundingClientRect();const bad=[];
 for(const s of ['[data-touch=run]','[data-touch=menu]','[data-touch=bag]','[data-touch=jump]','[data-touch=computer]','[data-touch=interact]','.fullscreen-toggle','.lawn-feed','.touch-stick','#inventory-hud']){
  const e=document.querySelector(s);if(!e)continue;const cs=getComputedStyle(e);if(cs.display==='none'||cs.visibility==='hidden')continue;
  const r=e.getBoundingClientRect();if(r.width<2||r.height<2)continue;
  if(!(r.right<=p.left||r.left>=p.right||r.bottom<=p.top||r.top>=p.bottom)){bad.push(s+' intersects');continue;}
  if(e.matches('button')){const t=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);if(t&&(t===panel||panel.contains(t)))bad.push(s+' covered');}
 }
 return {bad,rect:[p.x,p.y,p.width,p.height],viewport:[innerWidth,innerHeight]};}"""
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=os.environ.get('CHROME_PATH','/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'),headless=True,args=['--enable-webgl'])
 try:
  for phone in ((True,) if os.environ.get('ONLY_TOUCH')=='1' else (True,False)):
   ctx=b.new_context(**(p.devices['iPhone 13'] if phone else {'viewport':{'width':1200,'height':800}}))
   page=ctx.new_page(); errors=[]; page.on('pageerror',lambda e:errors.append(str(e)))
   page.goto(URL)
   page.wait_for_function("()=>window.__CAMPUS?.campaign?.state()?.stage==='to_lawn'",timeout=45000)
   page.evaluate('()=>__CAMPUS.explorer.enterCompat()');entry=page.evaluate('()=>__CAMPUS.campaign.objective().target');page.evaluate(P,[entry[0],entry[2]])
   page.wait_for_function("()=>document.body.dataset.guardian==='intro'")
   if phone: page.locator('[data-touch=interact]').tap()
   else: page.keyboard.press('f')
   page.wait_for_function("()=>document.body.dataset.guardian==='field'&&document.body.hasAttribute('data-live-guardian')")
   if phone: page.locator('[data-touch=computer]').tap()
   else: page.keyboard.press('c')
   panel=page.locator('.live-decoder');assert panel.is_visible() and not page.evaluate(R)['paused']
   rect=panel.bounding_box();assert rect['width']<page.viewport_size['width']*.63
   if phone:
    calibration=page.get_by_role('button',name='R · Calibrate')
    assert calibration.is_visible()
    lion=page.evaluate(R)['s']['lion']
    page.evaluate(P,[lion['x'],lion['z']+5])
    page.wait_for_function("()=>{const s=__CAMPUS.campaign.debug.lawn.state();return s.phase==='chargeWarn'&&s.remaining<.46}",timeout=25000,polling=35)
    w=page.evaluate(R)['s'];o=w['origin'];y=w['yaw']
    page.evaluate(P,[o['x']+math.sin(y)*3+math.cos(y)*4.2,o['z']+math.cos(y)*3-math.sin(y)*4.2])
    page.wait_for_function("()=>{const d=__CAMPUS.campaign.debug.lawn.decoder();return d.move&&d.at>=d.from+.02}",timeout=8000,polling=15)
    calibration.tap(force=True,timeout=1000)
    assert page.evaluate(R)['decoder']['progress']>=20
    page.set_viewport_size({'width':844,'height':390})
    page.wait_for_function("()=>!document.querySelector('.live-decoder').hidden")
    layout=page.evaluate(L);assert not layout['bad'],layout
    assert layout['rect'][0]>=0 and layout['rect'][1]>=0 and layout['rect'][0]+layout['rect'][2]<=layout['viewport'][0] and layout['rect'][1]+layout['rect'][3]<=layout['viewport'][1],layout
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
    page.wait_for_function("()=>{const d=__CAMPUS.campaign.debug.lawn.decoder();return d.move&&d.at>=(d.from+d.to)/2-.037&&d.at<=(d.from+d.to)/2+.037}",timeout=9000,polling=15)
    page.keyboard.press('r'); print('decode',page.evaluate(R)['decoder']['progress'],flush=True)
   assert page.evaluate(R)['decoder']['progress']==100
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
