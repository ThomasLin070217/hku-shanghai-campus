"""Check pre-JS artwork, viewport coverage, slow-loading state and error recovery."""
import os
import re
from playwright.sync_api import sync_playwright

URL = os.environ['CAMPUS_URL']
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get('CHROME_PATH'),
                                args=['--use-angle=metal','--enable-webgl','--enable-unsafe-swiftshader','--no-sandbox'])
    for width, height in [(1440,900), (390,844), (844,390), (320,568)]:
        page = browser.new_page(viewport={'width':width,'height':height},reduced_motion='reduce')
        # Simulate the entry chunk still downloading on first paint.
        page.route(re.compile(r'.*/assets/index-[\w-]+\.js$'),lambda route: route.abort())
        page.goto(URL,wait_until='domcontentloaded')
        page.wait_for_function("() => document.querySelector('.boot-art').naturalWidth>0")
        metrics=page.evaluate('''() => {
          const e=document.getElementById('campus-boot'),r=e.getBoundingClientRect();
          return {bounds:[r.left,r.top,r.right,r.bottom],viewport:[innerWidth,innerHeight],
          scroll:[e.scrollWidth,e.scrollHeight],atBottom:!!document.elementFromPoint(innerWidth-1,innerHeight-1)?.closest('#campus-boot'),
          root:getComputedStyle(document.documentElement).backgroundColor,
          reduced:getComputedStyle(document.querySelector('.boot-meter'),'::after').animationName};
        }''')
        assert metrics['bounds']==[0,0,width,height],metrics
        assert metrics['scroll']==[width,height],metrics
        assert metrics['atBottom'] and metrics['root']=='rgb(10, 17, 21)' and metrics['reduced']=='none',metrics
        shot=os.environ.get('BOOT_SHOTS')
        if shot:
            page.screenshot(path=f'{shot}/boot-{width}x{height}.png')
        print(f'{width}×{height}: viewport fully covered, artwork loaded and reduced motion honored')
        page.close()
    page=browser.new_page()
    page.route(re.compile(r'.*/assets/menu-[\w-]+\.js$'),lambda route: route.abort())
    page.goto(URL+'?experience=levels', wait_until='domcontentloaded')
    page.get_by_role('alert').filter(has_text='The campus could not load').wait_for(timeout=30000)
    assert page.get_by_role('link',name='Try again').is_visible()
    assert page.get_by_role('link',name='Open chapters').is_visible()
    page.close()
    page=browser.new_page()
    page.goto(URL+'?experience=levels',wait_until='domcontentloaded')
    page.locator('#campus-boot').wait_for(state='detached',timeout=30000)
    assert page.get_by_text('BARRIER',exact=False).count()>0
    print('Entry failure recovery and successful chapter menu handoff passed')
    browser.close()
