"""Tests real browser keyboard sprint contacts against both actor types on an isolated preview."""
import os
from playwright.sync_api import sync_playwright

url = os.environ['CAMPUS_URL']
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.environ.get('CHROME_PATH'),
                                 args=['--use-angle=metal', '--enable-webgl', '--enable-unsafe-swiftshader', '--no-sandbox'])
    page = browser.new_page(viewport={'width': 1000, 'height': 650})
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    for prefix,checkpoint in (('dinner-cast:', 'b5'), ('opening-robot-', 'b6')):
        page.goto(url + '?experience=opening&intro=0&checkpoint=' + checkpoint, wait_until='domcontentloaded')
        page.wait_for_function("prefix => window.__CAMPUS?.explorer?.world?.actorBodies.snapshot().some(a=>a.id.startsWith(prefix))", arg=prefix, timeout=120000)
        page.evaluate('() => window.__CAMPUS.explorer.enterCompat()')
        pose = page.evaluate('''prefix => {
          const {world,game:g}=window.__CAMPUS.explorer;
          const bodies=world.actorBodies.snapshot();
          for (const a of bodies.filter(a=>a.id.startsWith(prefix))) for(let j=0;j<20;j++){
            const yaw=Math.PI*j/10,dx=Math.sin(yaw),dz=Math.cos(yaw),dist=.95;
            const x=a.x+dx*dist,z=a.z+dz*dist;
            if(bodies.some(b=>b.id!==a.id&&Math.abs(b.y-a.y)<.9
              &&Math.hypot(b.x-a.x,b.z-a.z)<1.65)) continue;
            if([.55,.7,.83,.95].some(t=>world.blocked(a.x+dx*t,a.z+dz*t,a.y)))continue;
            g.body.position.set(x,a.y,z);g.body.velocity.set(0,0,0);g.body.grounded=true;
            g.yaw=yaw;g.pitch=0;g.paused=false;
            return a;
          }
          return null;
        }''', prefix)
        assert pose is not None, f'{prefix}: no clear sprint lane'
        page.keyboard.down('Shift')
        page.keyboard.down('w')
        page.wait_for_timeout(120)
        # A held keyboard event sets the regular player intent. Fixed deltas make the
        # end of the sprint deterministically measurable even on a slow headless host.
        landed = page.evaluate('''a=>{
          const g=window.__CAMPUS.explorer.game;const ids=new Set();
          for(let i=0;i<100;i++){
            g.step(1/120);
            for(const c of g.body.contacts)ids.add(c.id);
          }
          return {gap:Math.hypot(a.x-g.body.position.x,a.z-g.body.position.z),ids:[...ids], paused:g.paused, human:g.human, panel:g.panel};
        }''', pose)
        page.keyboard.up('w')
        page.keyboard.up('Shift')
        assert pose['id'] in landed['ids'] and pose['radius']+.28-.001 <= landed['gap'] <= pose['radius']+.36, (pose,landed)
        print(pose['id'], 'blocked keyboard sprint; centre gap:', round(landed['gap'], 3))
    assert not errors, errors
    browser.close()
