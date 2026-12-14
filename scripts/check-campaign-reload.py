"""Browser check: reloading a campaign save keeps the campaign where it was.

Needs a dev or review server (window.__CAMPUS hooks) and Python Playwright:
  CAMPUS_URL=http://127.0.0.1:5250/ CHROME_PATH=<chromium binary> python3 scripts/check-campaign-reload.py

Saves are produced by playing through the real hooks, never written by hand:
the b4 checkpoint, a trusted key press (claimSave), arriveB4 (opening `complete`
+ campaign start), then campaign events.
"""
import os
import sys

from playwright.sync_api import sync_playwright

ORIGIN = os.environ.get('CAMPUS_URL', 'http://127.0.0.1:5250/')
CHROME = os.environ.get('CHROME_PATH')
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--enable-unsafe-swiftshader']
if os.environ.get('CAMPUS_ANGLE') == 'metal':
    ARGS = ['--use-angle=metal', '--ignore-gpu-blocklist', '--enable-webgl']
CAMPAIGN_KEY = 'hku.campaign.v1'

# Count every chapter card shown in this document (the card sets data-chapter-card when it shows).
COUNT_CARDS = """
window.__cards = [];
new MutationObserver(records => {
  for (const r of records) {
    const v = r.target.getAttribute && r.target.getAttribute('data-chapter-card');
    if (r.attributeName === 'data-chapter-card' && v) window.__cards.push(v);
  }
}).observe(document, {subtree: true, attributes: true, attributeFilter: ['data-chapter-card']});
"""

failures = []
passed = 0


def check(name, ok, detail=''):
    global passed
    if ok:
        passed += 1
        print('  ok  ', name)
    else:
        failures.append(name)
        print('  FAIL', name, '\n        ', detail)


def ready(page):
    page.wait_for_function('() => window.__CAMPUS && window.__CAMPUS.campaign && window.__CAMPUS.openingDebug', timeout=90000)


def frames(page, n=6):
    page.evaluate(f'() => new Promise(r => {{ let i = 0; const f = () => (++i >= {n} ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); }})')


SNAPSHOT = """() => ({
  stage: window.__CAMPUS.campaign.state()?.stage ?? null,
  story: window.__CAMPUS.openingDebug.state().story.stage,
  modal: window.__CAMPUS.openingDebug.state().modal,
  dialog: !!document.querySelector('.opening-handoff-dialog'),
  cards: window.__cards.slice(),
  toast: document.getElementById('toast')?.textContent ?? '',
  objective: document.querySelector('.opening-objective')?.textContent ?? '',
})"""


def seed_campaign(page, events, freeze=False):
    """Play to Chapter 1 complete from the b4 checkpoint, then advance the campaign.

    `freeze` pauses the game in the same evaluate as the last event, so a chapter's automatic
    beat cannot advance the stage between the seed and the reload under test.
    """
    page.goto(ORIGIN + '?experience=opening&checkpoint=b4', wait_until='domcontentloaded', timeout=120000)
    ready(page)
    page.keyboard.press('Shift')  # trusted input: this window owns the save
    page.evaluate('() => __CAMPUS.openingDebug.arriveB4()')
    for i, e in enumerate(events):
        tail = '; __CAMPUS.explorer.game.paused = true;' if freeze and i == len(events) - 1 else ''
        page.evaluate(f"() => {{ __CAMPUS.campaign.emit('{e}'){tail} }}")
    frames(page, 3)
    return page.evaluate(SNAPSHOT)


with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=CHROME, args=ARGS, headless=True) if CHROME else p.chromium.launch(args=ARGS, headless=True)
    try:
        # 1. Opening save at `complete` + campaign save at `b4_breaker`: a plain load continues there.
        #    b4_flip is the automatic 1.2 s service-wall beat now: a b4_flip seed advances on the
        #    seeding page unless it is frozen first (case 5 does that), so this case seeds the
        #    settled stage.
        page = browser.new_page(viewport={'width': 1280, 'height': 800})
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.add_init_script(COUNT_CARDS)
        seeded = seed_campaign(page, ['enter_b4', 'keyboard_solved', 'flip_solved'])
        check('seed: opening complete, campaign at b4_breaker', seeded['story'] == 'complete' and seeded['stage'] == 'b4_breaker', seeded)
        # Reload the actual address. Navigating to a hand-built URL without
        # checkpoint hid a bug that restarted the chapter with a new MacBook.
        device = page.evaluate("() => __CAMPUS.campaign.state()?.deviceId")
        check('a saved chapter link is consumed', page.evaluate("() => !new URL(location.href).searchParams.has('checkpoint')"), page.url)
        page.reload(wait_until='domcontentloaded', timeout=120000)
        ready(page)
        frames(page)
        s = page.evaluate(SNAPSHOT)
        check('reload keeps the campaign stage', s['stage'] == 'b4_breaker', s)
        check('reload keeps the paired MacBook', bool(device) and device == page.evaluate("() => __CAMPUS.campaign.state()?.deviceId"))
        check('reload opens no completion modal', s['modal'] is None and not s['dialog'], s)
        check('reload shows at most one chapter card', len(s['cards']) <= 1, s['cards'])
        check('reload asks for no gesture-less pointer lock', 'Pointer lock unavailable' not in s['toast'], s['toast'])
        page.keyboard.press('Shift')
        frames(page)
        s = page.evaluate(SNAPSHOT)
        check('still b4_breaker after input', s['stage'] == 'b4_breaker' and s['modal'] is None, s)
        # The campaign's hearts channel is the opening runtime: HUD and save follow it.
        h = page.evaluate("() => { const n = __CAMPUS.experience.hearts.damage(2); return {returned: n, runtime: __CAMPUS.openingDebug.state().runtime.hearts}; }")
        frames(page)
        hud = page.evaluate("() => document.querySelector('.opening-hearts-count')?.textContent ?? ''")
        check('ctx hearts damage lands in the opening runtime and the vitals HUD', h['returned'] == 8 and h['runtime'] == 8 and hud == '8 / 10', (h, hud))
        page.goto(ORIGIN + '?experience=opening', wait_until='domcontentloaded', timeout=120000)
        ready(page)
        frames(page)
        kept = page.evaluate("() => ({hearts: __CAMPUS.openingDebug.state().runtime.hearts, stage: __CAMPUS.campaign.state()?.stage})")
        check('hearts damage is saved with the opening save', kept == {'hearts': 8, 'stage': 'b4_breaker'}, kept)
        check('no page errors (saved campaign)', errors == [], errors)
        page.close()

        # 2. Relay already paired + campaign at `sports`: the Chapter 1 dialog never rewinds it.
        page = browser.new_page(viewport={'width': 1280, 'height': 800})
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.add_init_script(COUNT_CARDS)
        seed_campaign(page, ['enter_b4', 'keyboard_solved', 'flip_solved', 'breaker_pulled', 'macbook_connected', 'reach_lawn', 'guardian_shutdown', 'reach_sports'])
        page.evaluate("() => { const m = __CAMPUS.explorer.game.inventory.slots.find(s => s?.itemId === 'macbook-air-13-silver').instanceId; localStorage.setItem('hku.b4.compute.' + m, 'online'); }")
        page.goto(ORIGIN + '?experience=opening', wait_until='domcontentloaded', timeout=120000)
        ready(page)
        frames(page)
        s = page.evaluate(SNAPSHOT)
        check('relay paired: reload keeps sports', s['stage'] == 'sports' and s['modal'] is None and not s['dialog'], s)
        check('no page errors (relay paired)', errors == [], errors)
        page.close()

        # 3. Opening save at `complete` with no campaign save (a save from before the campaign): one start, one card.
        page = browser.new_page(viewport={'width': 1280, 'height': 800})
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.add_init_script(COUNT_CARDS)
        seed_campaign(page, [])
        page.evaluate(f"() => localStorage.removeItem('{CAMPAIGN_KEY}')")
        page.goto(ORIGIN + '?experience=opening', wait_until='domcontentloaded', timeout=120000)
        ready(page)
        frames(page)
        s = page.evaluate(SNAPSHOT)
        check('pre-campaign save starts the campaign once', s['stage'] == 'b4_enter' and s['cards'] == ['CHAPTER 1 · BUILDING 4'], s)
        check('pre-campaign save opens no completion modal', s['modal'] is None and not s['dialog'], s)
        check('no page errors (pre-campaign save)', errors == [], errors)
        page.close()

        # 4. A reload at `done` goes straight to the credits (M1) with the sports door open (M4).
        page = browser.new_page(viewport={'width': 1280, 'height': 800})
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.add_init_script(COUNT_CARDS)
        seed_campaign(page, ['enter_b4', 'keyboard_solved', 'flip_solved', 'breaker_pulled', 'macbook_connected',
                             'reach_lawn', 'guardian_shutdown', 'reach_sports', 'door_opened', 'send_clearance', 'ending_finished'])
        page.goto(ORIGIN + '?experience=opening', wait_until='domcontentloaded', timeout=120000)
        ready(page)
        # Wait for chapter attachment, not a graphics frame. Restored credits must
        # already be painted and interactive when the chapter reports finished.
        page.wait_for_function("() => __CAMPUS.campaign.debug.ending?.state?.().finished", polling=100, timeout=90000)
        credits = page.evaluate('''() => {
          const card = document.getElementById('ending-credits');
          if (!card || getComputedStyle(card).opacity !== '1') return false;
          return ['ending-play-again', 'ending-chapters'].every(id => {
            const el = document.getElementById(id);
            if (!el) return false;
            const b = el.getBoundingClientRect();
            return b.width > 0 && b.height > 0 && el.contains(document.elementFromPoint(b.x + b.width/2, b.y + b.height/2));
          });
        }''')
        state = page.evaluate("() => { const d = __CAMPUS.campaign.debug; return {stage: __CAMPUS.campaign.state()?.stage,"
                              " ending: d.ending?.state?.() ?? null, door: d.sports?.door?.() ?? null}; }")
        check('reload at done: the credits show at once', credits and state['stage'] == 'done', state)
        check('reload at done: the epilogue does not replay', bool(state['ending']) and state['ending']['clock'] == 0
              and not page.evaluate("() => !!document.getElementById('ending-overlay')"), state['ending'])
        try:
            page.wait_for_function("() => __CAMPUS.campaign.debug.sports?.door?.()?.open === true", timeout=8000)
            door_open = True
        except Exception:
            door_open = False
        check('reload at done: the sports door is open, silently', door_open
              and 'door lock' not in page.evaluate("() => document.getElementById('toast')?.textContent ?? ''").lower(),
              page.evaluate("() => __CAMPUS.campaign.debug.sports?.door?.() ?? null"))
        for width,height in [(1710,980),(1199,787),(844,390),(390,844)]:
            page.set_viewport_size({"width":width,"height":height})
            frames(page,2)
            for el in ['#ending-chapters','#ending-play-again']:
                b=page.locator(el).bounding_box()
                assert b and 0<=b['x'] and b['x']+b['width']<=width and 0<=b['y'] and b['y']+b['height']<=height,(el,b)
                page.locator(el).click(trial=True,timeout=8000)
            print(width,height,"buttons visible and actionable")
        page.locator("#ending-chapters").click()
        page.locator(".story-start").wait_for(timeout=30000)
        assert page.locator(".chapter").count()==4
        print("levels",page.locator(".story-start").inner_text())
        page.locator(".story-start").click()
        ready(page)
        page.locator("#ending-play-again").wait_for(timeout=30000)
        page.locator("#ending-play-again").click()
        ready(page)
        assert page.evaluate("() => __CAMPUS.openingDebug.state().story.stage")== "crowd"
        check('no page errors (reload at done)', errors == [], errors)
        print("PASS: completed save -> chapters -> continue -> credits -> restart at plaza")
        page.close()

        # 5. A save at `b4_flip` re-arms the automatic service-wall beat: after the reload the
        #    1.2 s beat emits `flip_solved` once and settles at b4_breaker, never past it.
        page = browser.new_page(viewport={'width': 1280, 'height': 800})
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.add_init_script(COUNT_CARDS)
        seeded = seed_campaign(page, ['enter_b4', 'keyboard_solved'], freeze=True)
        check('seed: campaign at b4_flip', seeded['stage'] == 'b4_flip', seeded)
        page.goto(ORIGIN + '?experience=opening', wait_until='domcontentloaded', timeout=120000)
        ready(page)
        frames(page)
        s = page.evaluate(SNAPSHOT)
        check('reload at b4_flip restores the beat stage, not b4_breaker', s['stage'] == 'b4_flip', s)
        page.keyboard.press('Shift')  # trusted input: this window owns the save
        page.evaluate('() => window.__CAMPUS.explorer.enterCompat()')  # start the game: chapters get real time
        # Wait on the game clock, not the wall clock: 1.6 s of game time is past the 1.2 s beat.
        page.evaluate('() => { window.__b4T0 = __CAMPUS.explorer.game.timeMs; }')
        page.wait_for_function('() => __CAMPUS.explorer.game.timeMs - window.__b4T0 >= 1600', timeout=30000)
        s = page.evaluate(SNAPSHOT)
        check('reload at b4_flip: the re-armed beat lands at b4_breaker', s['stage'] == 'b4_breaker', s)
        # A duplicate flip_solved is a no-op in the reducer (wrong stage), so it cannot be seen
        # here. What this guards: another 1.6 s of game time and nothing advances the stage past
        # b4_breaker on its own, and no modal or dialog opens.
        page.evaluate('() => { window.__b4T0 = __CAMPUS.explorer.game.timeMs; }')
        page.wait_for_function('() => __CAMPUS.explorer.game.timeMs - window.__b4T0 >= 1600', timeout=30000)
        s = page.evaluate(SNAPSHOT)
        check('reload at b4_flip: the stage holds at b4_breaker (nothing advances it)', s['stage'] == 'b4_breaker' and s['modal'] is None and not s['dialog'], s)
        check('no page errors (reload at b4_flip)', errors == [], errors)
        page.close()

        # 6. A prior layout invalidates the opening pose but not the campaign.
        # Adjust only the revision of this context's real save after pagehide.
        page = browser.new_page(viewport={'width': 1100, 'height': 700})
        page.add_init_script(COUNT_CARDS)
        seed_campaign(page, ['enter_b4', 'keyboard_solved', 'flip_solved', 'breaker_pulled',
                             'macbook_connected', 'reach_lawn'], freeze=True)
        page.goto(ORIGIN + '?experience=levels', wait_until='domcontentloaded', timeout=120000)
        page.evaluate('''() => {
          const key='hku.opening.v1', s=JSON.parse(localStorage.getItem(key));
          s.worldRevision='old-layout-for-reload-test';
          localStorage.setItem(key,JSON.stringify(s));
        }''')
        page.goto(ORIGIN + '?experience=opening', wait_until='domcontentloaded', timeout=120000)
        ready(page)
        frames(page)
        restored = page.evaluate('''() => {
          const c=__CAMPUS,p=c.explorer.game.body.position,entry=c.campaign.chapterEntry();
          return {stage:c.campaign.state().stage,gap:Math.hypot(p.x-entry[0],p.z-entry[2])};
        }''')
        check('stale lawn pose resumes at the shelter, not B4', restored['stage'] == 'lawn' and restored['gap'] < .1, restored)
        page.close()
    finally:
        browser.close()

if failures:
    print(f'\ncheck-campaign-reload: {len(failures)} failed, {passed} passed')
    sys.exit(1)
print(f'\ncheck-campaign-reload: {passed} passed')
