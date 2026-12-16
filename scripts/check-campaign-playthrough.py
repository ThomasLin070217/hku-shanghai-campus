"""Browser check: the whole run in ONE document, from a fresh ?experience=opening to the credits.

Needs a dev or review server (window.__CAMPUS hooks) and Python Playwright:
  CAMPUS_URL=http://127.0.0.1:5255/ CHROME_PATH=<chromium binary> python3 scripts/check-campaign-playthrough.py

Chapter 1 is driven through window.__CAMPUS.openingDebug (as the handoff e2e does),
then the campaign through each chapter's debug hooks, with at least one real input
per chapter: Enter on the invitation, real F at the B4 stations plus picking up and
fitting the Keyboard Wall letters, real Q on the lawn, real F at the sports door plus a digit
typed into the lock panel. At every chapter boundary: the chapter card appeared,
location.href is unchanged, window.__doc===1 (same document), the stage advanced
and the view is first person. At the end: relay online for the device, core power
cut, world threat purged, dome released, credits visible, no page errors.

A second, short document covers the Building 4 handoff dialog (relay already
paired): "Continue to Chapter 2" is the focused primary, Close keeps the run
startable in-page (F reopens the dialog), and Continue starts Chapter 2 in-page.
Screenshots go to SHOTS (default /tmp/one-world/t6/).
"""
import json
import os
import time

from playwright.sync_api import sync_playwright

from boot_retry import boot_with_retry

ORIGIN = os.environ.get('CAMPUS_URL', 'http://127.0.0.1:5255/')
CHROME = os.environ.get('CHROME_PATH')
SHOTS = os.environ.get('SHOTS', '/tmp/one-world/t6/')
# The first-person view model: one writer (the explorer); stowed while walking in story mode.
VIEW_MODEL = '''() => { try { const f = window.__CAMPUS.explorer.firstPerson;
  return {arms: f.root.visible, socket: f.socket.visible, held: !!f.held}; } catch (e) { return null; } }'''
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--enable-unsafe-swiftshader']

COUNT_CARDS = """
window.__cards = [];
const watch = () => new MutationObserver(records => {
  for (const r of records) {
    const v = r.target.getAttribute && r.target.getAttribute('data-chapter-card');
    if (r.attributeName === 'data-chapter-card' && v) window.__cards.push(v);
  }
}).observe(document, {subtree: true, attributes: true, attributeFilter: ['data-chapter-card']});
if (document.documentElement) watch(); else document.addEventListener('DOMContentLoaded', watch);
// Focus trace: who moved focus, for the handoff focus assertions' failure detail.
window.__focusLog = [];
document.addEventListener('focusin', e => { const t = e.target;
  window.__focusLog.push({t: Math.round(performance.now()), el: (t.tagName || '') + '.' + (t.className || '') + ':' + (t.textContent || '').trim().slice(0, 30),
    stack: (new Error().stack || '').split(String.fromCharCode(10)).slice(2, 8).map(l => l.trim()).join(' | ')}); }, true);
"""
HELPERS = """
window.__t6 = {
  place(x, z, top = 2) {
    const g = window.__CAMPUS.explorer.game, w = window.__CAMPUS.explorer.world;
    const y = w.support(x, z, top) ?? 0; g.body.position.set(x, y, z); g.body.velocity.set(0, 0, 0); g.body.grounded = true;
  },
  snap() {
    const C = window.__CAMPUS;
    return {stage: C.campaign.state()?.stage ?? null, story: C.openingDebug.state().story.stage, modal: C.openingDebug.state().modal,
      view: C.explorer.game.view, paused: C.explorer.game.paused, panel: C.explorer.game.panel, doc: window.__doc ?? null,
      href: location.href, cards: (window.__cards || []).slice(), toast: document.getElementById('toast')?.textContent ?? ''};
  },
};
"""

failures = []
passed = 0


def check(name, ok, detail=''):
    global passed
    if ok:
        passed += 1
        print('  ok  ', name, flush=True)
    else:
        failures.append(name)
        print('  FAIL', name, '\n        ', detail, flush=True)


def shot(page, name):
    try:
        # 180 s, not the 90 s this used to pass: under SwiftShader the compositor
        # can starve for minutes while other work runs, and a screenshot forces a
        # frame. Measured 2026-11-26: `09-lawn-no-cinema.png` timed out at 90 s
        # while the checks around it passed.
        page.screenshot(path=SHOTS + name, timeout=180000)
        print('  shot', SHOTS + name, flush=True)
    except Exception as error:  # Screenshots are evidence, not assertions.
        print('  shot failed', name, type(error).__name__, flush=True)


def until(page, js, timeout=120):
    try:
        page.wait_for_function(js, timeout=timeout * 1000, polling=400)
        return True
    except Exception:
        return False


def snap(page):
    # A lost helper means a new document (reload/navigation): report it instead of crashing.
    return page.evaluate("() => window.__t6 ? window.__t6.snap() : {lost: true, stage: null, story: null, modal: null, view: null, doc: window.__doc ?? null, href: location.href, cards: [], toast: ''}")


def watch_navigation(page):
    """Main-frame navigations after boot: the one-document rule says there are none."""
    navs = []
    page.on('framenavigated', lambda frame: navs.append(frame.url) if frame == page.main_frame else None)
    return navs


def focus_log(page, n=8):
    return page.evaluate(f'() => (window.__focusLog || []).slice(-{n})')


def boot(page, query):
    # One retry if the local server drops the app chunk; see scripts/boot_retry.py.
    boot_with_retry(
        page, ORIGIN + query,
        '() => window.__CAMPUS && window.__CAMPUS.campaign && window.__CAMPUS.openingDebug && window.__CAMPUS.explorer',
        wait_until='domcontentloaded', label='boot')
    page.keyboard.press('Shift')  # claimSave needs a trusted input
    page.evaluate('() => { window.__doc = 1; }')
    page.evaluate(HELPERS)
    page.evaluate('() => window.__CAMPUS.explorer.enterCompat()')
    page.wait_for_timeout(500)


def boundary(page, label, stage, card, href, shot_name, wait=90):
    ok = until(page, f"() => window.__CAMPUS.campaign.state()?.stage === {json.dumps(stage)} && window.__cards.includes({json.dumps(card)})", wait)
    s = snap(page)
    check(f'{label}: stage is {stage}', s['stage'] == stage, s)
    check(f'{label}: chapter card "{card}" appeared', card in s['cards'], s['cards'])
    check(f'{label}: same document, same URL', s['href'] == href and s['doc'] == 1, (s['href'], s['doc']))
    check(f'{label}: first person', s['view'] == 'first', s['view'])
    shot(page, shot_name)
    return ok


def resume(page):
    page.evaluate('() => { const e = window.__CAMPUS.explorer; if (e.game.panel) e.closePanel(); e.enterCompat(); }')
    page.wait_for_timeout(300)


def main_run(browser):
    context = browser.new_context(viewport={'width': 1440, 'height': 810})
    context.add_init_script(COUNT_CARDS)
    page = context.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    boot(page, '?experience=opening&intro=0&guardian=classic')
    href = page.evaluate('() => location.href')
    D = 'window.__CAMPUS.openingDebug'
    check('fresh run starts in the plaza crowd', snap(page)['story'] == 'crowd', snap(page))

    # ---- Chapter 1 (debug hooks, one real input: Enter on the invitation) ----
    page.evaluate(f'() => {D}.openInvitation()')
    until(page, "() => !!document.querySelector('.opening-dialog')", 30)
    page.wait_for_timeout(400)
    page.keyboard.press('Enter')
    until(page, f'() => {D}.state().story.invitation_read', 30)
    check('Chapter 1: Enter on the invitation reads it (real input)', page.evaluate(f'() => {D}.state().story.invitation_read'))
    resume(page)
    page.evaluate(f'() => {{ {D}.exitBus(); {D}.acceptErrand(); }}')
    page.evaluate(f'() => {D}.takeLaptop()')
    # The player opens the MacBook (C) and reads the alert inside it: open it through the
    # same path (openComputer -> open('computer') pauses and opens the panel), then readAlert.
    page.evaluate(f'() => {{ {D}.triggerIncident(); {D}.reachB5(); {D}.openComputer("tasks"); {D}.readAlert(); }}')
    page.wait_for_timeout(600)
    # Assert the stage HERE, with the MacBook still open. The player has stood on the Building 4
    # handoff point (58, 7.5) since boot: nothing in this chapter moves them. So the moment the
    # game runs unpaused at `to_b4` the handoff gate fires, by design, and the stage becomes
    # `complete`. Asserting after `resume()` raced that frame and only passed while frames were
    # slow enough to lose (found 2026-11-25: 66/0 on one build, 65/1 on a faster one).
    check('Chapter 1: story reached to_b4', page.evaluate(f'() => {D}.state().story.stage') == 'to_b4', snap(page))
    shot(page, '00-chapter1-to-b4.png')
    # Real keys close it: C closes the MacBook; Escape first closes an open app inside it.
    for key in ('c', 'Escape', 'Escape', 'c'):
        if page.evaluate(f'() => {D}.state().modal') is None:
            break
        page.keyboard.press(key)
        until(page, f'() => {D}.state().modal === null', 8)
    check('Chapter 1: the MacBook closes with real keys', page.evaluate(f'() => {D}.state().modal') is None, snap(page))
    resume(page)
    page.evaluate(f'() => {D}.arriveB4()')

    # ---- B4 Keyboard Wall ----
    boundary(page, 'Chapter 1 -> B4', 'b4_enter', 'CHAPTER 1 · BUILDING 4', href, '01-b4-card.png')
    resume(page)
    page.evaluate('() => window.__t6.place(58, 2.4)')
    check('B4: walking in through the door emits enter_b4', until(page, "() => window.__CAMPUS.campaign.state().stage === 'b4_keyboard'", 60), snap(page))
    B4 = 'window.__CAMPUS.campaign.debug.b4'
    stand = page.evaluate(f'() => {B4}.stations()')
    wall_z = stand['keyboard']['stand'][2] - 0.9
    def kb_state():
        return page.evaluate(f'() => {B4}.keyboard()')
    def place(x, z):
        page.evaluate(f"() => window.__t6.place({x}, {z}, .7)")
    def settle():
        return until(page, f"() => !{B4}.state().flying", 30)
    # The wall is walkable now: real F picks a loose letter up, then real F fits it to
    # an empty socket. A wrong socket turns the whole chair red and F takes it out again.
    first = kb_state()
    letter = first['loose'][0]['label']
    wrong_socket = next(socket for socket in first['sockets'] if socket['label'] != letter)
    drop = next(row for row in first['loose'] if row['label'] == letter)
    place(drop['point'][0], drop['point'][2])
    until(page, f"() => {B4}.state().near === 'keyboard'", 30)
    page.keyboard.press('f')
    check('B4: real F picks up a loose letter without a modal',
          until(page, f"() => {B4}.keyboard().held === {json.dumps(letter)} && {B4}.state().focus === null", 30),
          page.evaluate(f'() => {B4}.state()'))
    place(wrong_socket['point'][0], wall_z)
    page.keyboard.press('f')
    wrong_ok = until(page, f"() => {B4}.keyboard().wrong.includes({wrong_socket['index']})", 30)
    wrong_tint = page.evaluate(f"() => {B4}.tint({json.dumps(letter)})")
    top = next((cap for cap in page.evaluate(f'() => {B4}.caps()') if cap.get('phrase') and cap.get('label') == letter), None)
    check('B4: a wrong socket turns the whole letter chair red and leaves progress alone',
          wrong_ok and page.evaluate(f"() => {B4}.state().typed") == ''
          and page.evaluate(f"() => {B4}.state().focus") is None
          and top is not None and top['emissive'] == 0xff2a1a
          and wrong_tint['parts'] >= 3 and all(e == 0xff2a1a for e in wrong_tint['emissive']),
          {'state': page.evaluate(f'() => {B4}.state()'), 'tint': wrong_tint, 'top': top})
    settle()
    place(wrong_socket['point'][0], wall_z)
    page.keyboard.press('f')
    check('B4: F takes the wrong letter out and restores it',
          until(page, f"() => {B4}.keyboard().wrong.length === 0 && {B4}.keyboard().loose.some(row => row.label === {json.dumps(letter)})", 30)
          and page.evaluate(f"() => {B4}.tint({json.dumps(letter)}).emissive.every(e => e !== 0xff2a1a)"),
          {'state': page.evaluate(f'() => {B4}.state()')})
    settle()
    for ch in 'ILOVECDS':
        state = kb_state()
        loose = next((row for row in state['loose'] if row['label'] == ch), None)
        if loose is None:
            check(f'B4: {ch} is loose for pickup', False, state)
            break
        place(loose['point'][0], loose['point'][2])
        page.keyboard.press('f')
        if not until(page, f"() => {B4}.keyboard().held === {json.dumps(ch)}", 30):
            check(f'B4: real F picks {ch}', False, page.evaluate(f'() => {B4}.state()'))
            break
        socket = next(socket for socket in state['sockets'] if socket['label'] == ch)
        place(socket['point'][0], wall_z)
        page.keyboard.press('f')
        if not until(page, f"() => {B4}.keyboard().held === null", 30):
            check(f'B4: real F fits {ch} into its socket', False, page.evaluate(f'() => {B4}.state()'))
            break
        settle()
    check('B4: picking up and fitting I LOVE CDS with real F leaves every letter in the right socket',
          page.evaluate(f"() => {B4}.state().typed") == 'ILOVECDS', page.evaluate(f'() => {B4}.state()'))
    settle()
    place(stand['keyboard']['stand'][0], wall_z)
    page.keyboard.press('f')
    check('B4: real F at the full wall boots CPU 01',
          until(page, "() => window.__CAMPUS.campaign.state().stage === 'b4_flip'", 30), page.evaluate(f'() => {B4}.state()'))
    resume(page)
    # b4_flip is the automatic service-wall beat: bounded wait, no input, no unbounded sleep.
    check('B4: the service wall lifts by itself (b4_breaker)', until(page, "() => window.__CAMPUS.campaign.state().stage === 'b4_breaker'", 60), snap(page))
    resume(page)
    for station, want in (('breaker', 'b4_connect'), ('port', 'to_lawn')):
        page.evaluate(f"() => window.__t6.place({stand[station]['stand'][0]}, {stand[station]['stand'][2]}, .7)")
        until(page, f"() => {B4}.state().near === {json.dumps(station)}", 30)
        page.keyboard.press('f')
        check(f'B4: real F at the {station}', until(page, f"() => window.__CAMPUS.campaign.state().stage === {json.dumps(want)}", 30), page.evaluate(f'() => {B4}.state()'))
    check('B4: room lights stay on at the port after connecting', page.evaluate("() => !!window.__CAMPUS.asset.root.getObjectByName('B4_room_lights')"))

    # ---- Chapter 2: the lawn ----
    boundary(page, 'B4 -> Chapter 2', 'to_lawn', 'CHAPTER 2', href, '02-lawn-card.png')
    resume(page)
    page.evaluate('() => window.__t6.place(58, 7.5)')
    page.wait_for_timeout(1500)
    check('B4: the chapter lights go out once the player is outside B04', until(page, "() => !window.__CAMPUS.asset.root.getObjectByName('B4_room_lights')", 30))
    # Ruling 39 (FU6): the restored room keeps its dim, contained powered state.
    check('B4: the powered room state stays after the player has left', until(page, "() => !!window.__CAMPUS.asset.root.getObjectByName('B4_powered_lights')", 15))
    # Ruling 36 / I1: B4 stays attached for the rest of the run, but it no longer turns
    # the held MacBook back on; the explorer keeps it stowed while walking.
    vm = page.evaluate(VIEW_MODEL)
    check('outside B4 after the B4 chapter: no held MacBook and no arms while walking', bool(vm) and vm['held'] and not vm['arms'], vm)
    page.evaluate("() => { document.getElementById('toast').textContent = ''; }")
    page.keyboard.press('f')
    got = until(page, "() => /move closer/i.test(document.getElementById('toast').textContent)", 15)
    check('F with nothing in reach tells the player (one handler, campaign first)', got, snap(page)['toast'])
    entry = page.evaluate("() => window.__CAMPUS.campaign.objective().target")
    page.evaluate(f'() => window.__t6.place({entry[0]}, {entry[2]})')
    check('lawn: reaching the shelter emits reach_lawn', until(page, "() => window.__CAMPUS.campaign.state().stage === 'lawn'", 60), snap(page))
    L = 'window.__CAMPUS.campaign.debug.lawn'
    check('lawn: the live guardian briefing plays', until(page, "() => document.body.dataset.guardian === 'intro'", 30))
    page.keyboard.press('f')
    check('lawn: skip returns to the field', until(page, "() => document.body.dataset.guardian === 'field'", 12))
    page.keyboard.press('c')
    page.locator('.guardian-console').wait_for(state='visible')
    check('lawn: the MacBook opens on a disconnected circuit', page.locator('.guardian-send').is_disabled())
    for tile in (0,0,0,1,5,5,5):
        page.locator('.guardian-board button').nth(tile).click()
    page.locator('.guardian-send').click()
    page.locator('.guardian-console').wait_for(state='hidden')
    page.evaluate("() => { document.getElementById('toast').textContent = ''; }")
    before = page.evaluate(f'() => {L}.state().phase')
    page.keyboard.press('q')
    page.wait_for_timeout(800)
    after = page.evaluate(f'() => ({{phase: {L}.state().phase, toast: document.getElementById("toast").textContent}})')
    check('lawn: a premature Q explains how to draw a charge', after['phase'] == 'stunned' or bool(after['toast']), (before, after))
    vm = page.evaluate(VIEW_MODEL)
    check('lawn: the fight view shows no held MacBook and no arms (story stow)', bool(vm) and vm['held'] and not vm['arms'], vm)
    shot(page, '03-lawn-fight.png')
    page.evaluate(f'() => {L}.complete()')

    # ---- Chapter 3: the sports hall ----
    boundary(page, 'Chapter 2 -> Chapter 3', 'to_sports', 'CHAPTER 3', href, '04-sports-card.png')
    resume(page)
    entry = page.evaluate("() => window.__CAMPUS.campaign.objective().target")
    # Stand at the east door outside point facing west, toward the door.
    page.evaluate(f'() => {{ window.__t6.place({entry[0]}, {entry[2]}); const g = window.__CAMPUS.explorer.game; g.yaw = Math.PI / 2; g.pitch = 0; }}')
    check('sports: reaching the east door emits reach_sports', until(page, "() => window.__CAMPUS.campaign.state().stage === 'sports'", 60), snap(page))
    until(page, "() => window.__CAMPUS.campaign.debug.sports && window.__CAMPUS.campaign.objective()?.text === 'Open the sports hall east door'", 30)
    page.wait_for_timeout(1500)
    page.keyboard.press('f')
    panel = until(page, "() => window.__CAMPUS.explorer.game.panel === 'door' && !!document.querySelector('input.sudoku-cell')", 30)
    check('sports: real F at the east door opens the lock panel', panel, snap(page))
    if panel:
        page.locator('input.sudoku-cell').first.click()
        page.keyboard.type('5')
        typed = page.evaluate("() => document.querySelector('input.sudoku-cell').value")
        check('sports: a digit typed into the lock panel lands in the cell (real input)', typed == '5', typed)
        shot(page, '05-sports-lock.png')
    page.evaluate('() => window.__CAMPUS.campaign.debug.sports.open()')
    resume(page)

    # ---- Ending ----
    # door_opened now waits for the crowd to run out (~28 s of chapter time). Under
    # SwiftShader the run renders at ~1-2 fps with dt capped at 0.1 s, so the
    # boundary can take several minutes of wall time; 900 s is the cap, and the
    # wait returns as soon as the stage lands (a focused low-quality browser run
    # measured ~290 s).
    ready = until(page, "() => window.__CAMPUS.campaign.state()?.stage === 'roll_call'", 900)
    check('sports: await confirmation after the headcount', ready, snap(page))
    page.keyboard.press('f')
    boundary(page, 'Chapter 3 -> ending', 'ending', 'EPILOGUE', href, '06-ending-card.png', 900)
    resume(page)
    t0 = time.time()
    done = until(page, "() => window.__CAMPUS.campaign.state()?.stage === 'done' && !!document.querySelector('#ending-credits.show')", 420)
    page.wait_for_timeout(1500)  # let the credits fade finish before the screenshot
    print(f'  ending took {time.time() - t0:.0f} s of wall time', flush=True)
    check('ending: the campaign reaches done', done, snap(page))
    final = page.evaluate("""() => {
      const mac = window.__CAMPUS.explorer.game.inventory.slots.find(s => s?.itemId === 'macbook-air-13-silver')?.instanceId;
      const credits = document.querySelector('#ending-credits-card');
      const box = credits?.getBoundingClientRect();
      return {mac, relay: localStorage.getItem('hku.b4.compute.' + mac), power: localStorage.getItem('hku.missions.core-power.v1.' + mac),
        threat: window.__CAMPUS.worldThreat().phase, atmosphere: window.__CAMPUS.atmosphere.snapshot(),
        // Visible = the overlay has faded in and is what the player sees at the card's centre (nothing on top).
        credits: !!credits && box.width > 0 && document.getElementById('ending-credits')?.classList.contains('show')
          && !!document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)?.closest('#ending-credits'),
        href: location.href, doc: window.__doc, view: window.__CAMPUS.explorer.game.view};
    }""")
    check('end: relay online for the device', final['relay'] == 'online', final)
    check('end: core power cut for the device', final['power'] == 'ai_core_power_cut', final)
    check('end: world threat purged', final['threat'] == 'purged', final['threat'])
    atm = final['atmosphere']
    check('end: dome released', atm['phase'] == 'day' and not atm['curtainVisible'] and not atm['releasing'], {k: atm[k] for k in ('phase', 'curtainVisible', 'releasing', 'curtainProgress')})
    check('end: credits visible', final['credits'])
    check('end: same document, same URL, first person', final['href'] == href and final['doc'] == 1 and final['view'] == 'first', final)
    shot(page, '07-credits.png')
    check('no page errors', not errors, errors)
    context.close()


def handoff_dialog(browser):
    """Chapter 1 complete with the relay already paired: the completion dialog."""
    context = browser.new_context(viewport={'width': 1440, 'height': 810})
    context.add_init_script(COUNT_CARDS)
    page = context.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    boot(page, '?experience=opening&checkpoint=b4')
    navs = watch_navigation(page)
    href = page.evaluate('() => location.href')
    D = 'window.__CAMPUS.openingDebug'
    # The relay is paired beforehand (the key the B4 port writes), so the handoff shows the dialog.
    page.evaluate("() => { const mac = window.__CAMPUS.explorer.game.inventory.slots.find(s => s?.itemId === 'macbook-air-13-silver').instanceId; localStorage.setItem('hku.b4.compute.' + mac, 'online'); }")
    page.evaluate(f'() => {D}.arriveB4()')
    shown = until(page, "() => !!document.querySelector('.opening-handoff-dialog')", 30)
    check('handoff dialog shows when the relay is already paired', shown)
    page.wait_for_timeout(600)
    info = page.evaluate("""() => ({focus: document.activeElement?.textContent?.trim(), text: document.querySelector('.opening-handoff-dialog')?.innerText ?? '',
      primaries: [...document.querySelectorAll('.opening-handoff-dialog .opening-button--primary')].filter(b => !b.hidden).map(b => b.textContent.trim())})""")
    check('handoff: "Continue to Chapter 2" is the focused primary', info['focus'] == 'Continue to Chapter 2', info['focus'])
    check('handoff: one primary button', info['primaries'] == ['Continue to Chapter 2'], info['primaries'])
    check('handoff: no stale end-of-slice copy', 'End of the current slice' not in info['text'] and 'not implemented' not in info['text'], info['text'][:300])
    shot(page, '08-handoff-dialog.png')
    page.locator('.opening-handoff-dialog .opening-button--secondary', has_text='Close').click()
    until(page, f'() => {D}.state().modal === null', 15)
    check('handoff: Close leaves the run at Building 4 with no campaign', snap(page)['stage'] is None and snap(page)['modal'] is None, snap(page))
    page.evaluate("() => document.querySelector('.opening-epilogue button')?.click()")
    resume(page)
    page.keyboard.press('f')
    # Wait for the reopened dialog itself (modal state + its Continue focused), not for a node that may linger hidden.
    again = until(page, f"() => {D}.state().modal === 'complete' && !document.querySelector('.opening-modal-root')?.hidden && document.activeElement?.textContent?.trim() === 'Continue to Chapter 2'", 30)
    check('handoff: F at Building 4 reopens the dialog (campaign still startable in-page)', again, {'snap': snap(page), 'focus': focus_log(page)})
    focus = page.evaluate("""() => { const b = [...document.querySelectorAll('.opening-handoff-dialog .opening-button--primary')].find(x => /Chapter 2/.test(x.textContent));
      return {active: document.activeElement?.textContent?.trim() ?? null, activeTag: document.activeElement?.tagName, disabled: b?.disabled, hidden: b?.hidden,
        rootHidden: document.querySelector('.opening-modal-root')?.hidden ?? null, epilogue: !document.querySelector('.opening-epilogue')?.hidden}; }""")
    check('handoff: the reopened dialog focuses "Continue to Chapter 2"', focus['active'] == 'Continue to Chapter 2' and not focus['disabled'], focus)
    page.keyboard.press('Enter')
    started = until(page, "() => window.__CAMPUS.campaign.state()?.stage === 'to_lawn'", 30)
    s = snap(page)
    check('handoff: Continue starts Chapter 2 in this document', started and s['href'] == href and s['doc'] == 1, s)
    # FU2: Chapter 2 starts facing the lawn route, not the B04 door behind the objective.
    facing = page.evaluate("""() => { const g = window.__CAMPUS.explorer.game, o = window.__CAMPUS.campaign.objective();
      const p = g.body.position, r = (o && o.route) || [], n = r.find(([x, z]) => Math.hypot(x - p.x, z - p.z) > 1);
      if (!n) return null; const fx = -Math.sin(g.yaw), fz = -Math.cos(g.yaw), dx = n[0] - p.x, dz = n[1] - p.z;
      return Math.round(Math.acos((fx * dx + fz * dz) / Math.hypot(dx, dz)) * 180 / Math.PI); }""")
    check('handoff: Chapter 2 starts facing within 45 degrees of the lawn route', facing is not None and facing <= 45, facing)
    check('handoff: no navigation or reload after boot', not navs, navs)
    check('handoff: no page errors before the same-frame reopen', not errors, errors)
    context.close()
    handoff_same_frame(browser)


def handoff_same_frame(browser):
    """The deterministic form of the gate's intermittent failure: Close and F land before the
    UI has rendered a frame in between (SwiftShader runs at ~2 fps). The reopened dialog must
    still be a fresh dialog with Continue focused, and Continue must start Chapter 2."""
    context = browser.new_context(viewport={'width': 1440, 'height': 810})
    context.add_init_script(COUNT_CARDS)
    page = context.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    boot(page, '?experience=opening&checkpoint=b4')
    navs = watch_navigation(page)
    D = 'window.__CAMPUS.openingDebug'
    page.evaluate("() => { const mac = window.__CAMPUS.explorer.game.inventory.slots.find(s => s?.itemId === 'macbook-air-13-silver').instanceId; localStorage.setItem('hku.b4.compute.' + mac, 'online'); }")
    page.evaluate(f'() => {D}.arriveB4()')
    until(page, "() => document.activeElement?.textContent?.trim() === 'Continue to Chapter 2'", 30)
    # One task: click Close (the experience drops the modal at once), resume play, press F.
    page.evaluate("""() => { const close = [...document.querySelectorAll('.opening-handoff-dialog .opening-button--secondary')].find(b => /Close/.test(b.textContent));
      close.click(); window.__CAMPUS.explorer.enterCompat();
      window.dispatchEvent(new KeyboardEvent('keydown', {code: 'KeyF', key: 'f', bubbles: true}));
      window.dispatchEvent(new KeyboardEvent('keyup', {code: 'KeyF', key: 'f', bubbles: true})); }""")
    again = until(page, f"() => {D}.state().modal === 'complete' && document.activeElement?.textContent?.trim() === 'Continue to Chapter 2'", 30)
    check('handoff (same frame): Close then F re-renders the dialog with Continue focused', again, {'snap': snap(page), 'focus': focus_log(page, 4)})
    page.keyboard.press('Enter')
    started = until(page, "() => window.__CAMPUS.campaign.state()?.stage === 'to_lawn'", 30)
    check('handoff (same frame): Continue starts Chapter 2 in this document', started, snap(page))
    check('handoff (same frame): no navigation or reload', not navs, navs)
    check('handoff: no page errors', not errors, errors)
    context.close()


NO_CINEMA = """() => { const c = document.querySelector('.opening-cinema');
  return {cinemaShown: !!c && !c.hidden, bodyClass: document.body.classList.contains('opening-cinema-active'),
    title: c && !c.hidden ? c.innerText.trim().slice(0, 80) : '', hudHidden: document.body.classList.contains('opening-cinema-active')}; }"""


def lawn_cinema(browser):
    """Chapter 1 rushed through its hooks right after the wake starts, then the lawn:
    no opening letterbox or title (wake, showTitle) may show while the campaign runs,
    also after a lawn capture."""
    context = browser.new_context(viewport={'width': 1440, 'height': 810})
    context.add_init_script(COUNT_CARDS)
    page = context.new_page()
    errors = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    boot(page, '?experience=opening&intro=0')
    D = 'window.__CAMPUS.openingDebug'
    page.evaluate(f'() => {{ {D}.readInvitation(); {D}.exitBus(); {D}.acceptErrand(); {D}.takeLaptop(); {D}.triggerIncident(); {D}.reachB5(); {D}.openComputer("tasks"); {D}.readAlert(); }}')
    page.wait_for_timeout(400)
    for key in ('c', 'Escape', 'Escape', 'c'):
        if page.evaluate(f'() => {D}.state().modal') is None:
            break
        page.keyboard.press(key)
        until(page, f'() => {D}.state().modal === null', 8)
    resume(page)
    page.evaluate(f'() => {D}.arriveB4()')
    until(page, "() => window.__CAMPUS.campaign.state()?.stage === 'b4_enter'", 30)
    page.evaluate('() => window.__CAMPUS.campaign.debug.b4.complete()')
    until(page, "() => window.__CAMPUS.campaign.state()?.stage === 'to_lawn'", 30)
    resume(page)
    entry = page.evaluate("() => window.__CAMPUS.campaign.objective().target")
    page.evaluate(f'() => window.__t6.place({entry[0]}, {entry[2]})')
    until(page, "() => window.__CAMPUS.campaign.state()?.stage === 'lawn'", 60)
    page.wait_for_timeout(2500)
    at_lawn = page.evaluate(NO_CINEMA)
    check('lawn: no opening letterbox or title while the campaign runs', not at_lawn['cinemaShown'] and not at_lawn['bodyClass'], at_lawn)
    shot(page, '09-lawn-briefing.png')
    if page.evaluate("() => document.body.dataset.guardian === 'intro'"):
        page.keyboard.press('f')
    page.wait_for_function("() => document.body.dataset.guardian === 'field'")
    hearts = page.evaluate('() => window.__CAMPUS.campaign.debug.lawn.hearts()')
    page.evaluate('() => window.__CAMPUS.campaign.debug.lawn.capture()')
    page.wait_for_timeout(2500)
    after = page.evaluate(NO_CINEMA)
    check('lawn: a capture happened', page.evaluate('() => window.__CAMPUS.campaign.debug.lawn.hearts()') < hearts)
    check('lawn: no opening letterbox or title after a capture', not after['cinemaShown'] and not after['bodyClass'], after)
    shot(page, '10-lawn-after-capture.png')
    # Reload at `lawn`: the restored run (opening save + campaign save, passed chapters re-attached).
    page.wait_for_timeout(5500)  # past the opening save throttle, so the reload restores this run
    page.evaluate(f'() => {D}.state() && window.__CAMPUS.experience.persist(true)')
    # Playwright's default 30 s navigation timeout expired here under SwiftShader
    # contention (measured 2026-11-26: every check before it passed, then
    # `Page.reload: Timeout 30000ms exceeded`). The boot itself gets 240 s just
    # below; the navigation that starts that boot gets the same budget.
    page.reload(wait_until='domcontentloaded', timeout=240000)
    page.wait_for_function('() => window.__CAMPUS && window.__CAMPUS.campaign && window.__CAMPUS.openingDebug && window.__CAMPUS.explorer', timeout=240000)
    page.keyboard.press('Shift')
    page.evaluate(HELPERS)
    page.evaluate('() => window.__CAMPUS.explorer.enterCompat()')
    restored = until(page, "() => window.__CAMPUS.campaign.state()?.stage === 'lawn'", 60)
    page.wait_for_timeout(2500)
    reloaded = page.evaluate(NO_CINEMA)
    check('lawn: the reload restores the campaign at lawn', restored, snap(page))
    check('lawn: no opening letterbox or title after a reload at lawn', not reloaded['cinemaShown'] and not reloaded['bodyClass'], reloaded)
    shot(page, '11-lawn-after-reload.png')
    check('lawn cinema: no page errors', not errors, errors)
    context.close()


with sync_playwright() as p:
    os.makedirs(SHOTS, exist_ok=True)
    browser = p.chromium.launch(executable_path=CHROME, args=ARGS, headless=True) if CHROME else p.chromium.launch(args=ARGS, headless=True)
    started = time.time()
    try:
        if os.environ.get('ONLY') in (None, '', 'main'):
            main_run(browser)
        if os.environ.get('ONLY') in (None, '', 'handoff'):
            handoff_dialog(browser)
        if os.environ.get('ONLY') in (None, '', 'lawn'):
            lawn_cinema(browser)
    finally:
        browser.close()
    print(f'\ncheck-campaign-playthrough: {passed} passed, {len(failures)} failed ({time.time() - started:.0f} s)')
    if failures:
        raise SystemExit(1)
