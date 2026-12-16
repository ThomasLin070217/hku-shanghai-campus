import './opening.css';
import './field.css';
import type {GrabInput} from './grabTiming';
import {createStoryPresentation} from '../campaign/presentation';
import {OPENING_UI as T} from '../../content/opening/en';
import type {OpeningModal, OpeningUIActions, OpeningView} from './contracts';
import {DEFAULT_SETTINGS} from '../gameplay/save';
import {setHidden, setText} from '../ui/dom';
import {createLocalAgent} from './agent';
import {createMacBookExperience} from './macbook';
import {bindBackupRelay, relayRestored} from './backupRelay';
import {createVitalsHud} from '../ui/vitals';

/**
 * English opening UI renderer. It only renders opening state and submits
 * `OpeningUIActions` intents: story flags, items, pause state and player
 * movement stay owned by `experience.ts` / `CampusGame`.
 */

const FOCUSABLE =
  'button:not([disabled]), input:not([disabled]), summary, a[href], [tabindex]:not([tabindex="-1"])';
const SLIDERS = [
  ['sensitivity', 0.0004, 0.006, 0.0001],
  ['fov', 60, 90, 1],
  ['ambient', 0, 1, 0.05],
  ['steps', 0, 1, 0.05],
  ['ui', 0, 1, 0.05],
  ['sfx', 0, 1, 0.05],
  ['music', 0, 1, 0.05],
] as const;
type SliderKey = (typeof SLIDERS)[number][0];
type DialogKind = Exclude<OpeningModal, null>;
type GrabHUD={phase:'reaching'|'dog'}|{phase:'held';progress:number;start:number;end:number;holding:boolean};

function node<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text) element.textContent = text;
  return element;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function formatSetting(key: SliderKey, value: number): string {
  if (key === 'sensitivity') return (value / DEFAULT_SETTINGS.sensitivity).toFixed(2) + '×';
  if (key === 'fov') return Math.round(value) + '°';
  return Math.round(value * 100) + '%';
}

export function createOpeningUI(
  stage: HTMLElement,
  actions: OpeningUIActions,
  device: {grabInput?:(action:'down'|'up'|'cancel',source:GrabInput)=>void; guardian?:()=>import('../campaign/guardianLink').GuardianLink|null; instanceId:()=>string|undefined; units:()=>{id:string;name:string;status:string}[]},
  voice?: {onAlert?:()=>void},
): {update(view: OpeningView,dt:number,grab?:GrabHUD|null): void; dispose(): void} {
  const events = new AbortController();
  let currentView:OpeningView|null=null;
  const sound=(kind:'hover'|'confirm'|'cancel'|'notify'|'alert')=>actions.sound?.(kind);

  // ---------------------------------------------------------------- HUD.
  const hud = node('section', 'opening-hud');
  hud.setAttribute('aria-label', T.hud.objectiveLabel);
  const objective = node('h2', 'opening-objective');
  const distanceEl = node('p', 'opening-distance');
  const distanceArrow = node('i', 'opening-distance-arrow', '↑');
  distanceArrow.setAttribute('aria-hidden', 'true');
  const distanceText = node('span', 'opening-distance-text', '');
  distanceEl.append(distanceArrow, distanceText);
  const heading=node('p','opening-eyebrow',T.hud.objectiveLabel);
  hud.append(heading,objective,distanceEl);
  const presentation=createStoryPresentation(stage,heading,()=>sound('notify'));
  // The permanent save line is gone: a save shows a short toast instead.
  const saveToast = node('p', 'opening-save-toast');
  saveToast.hidden = true;
  saveToast.setAttribute('role', 'status');
  saveToast.setAttribute('aria-live', 'polite');

  const mapCard = node('button', 'opening-mapcard');
  mapCard.type = 'button';
  mapCard.setAttribute('aria-label', T.hud.mapAria);
  const miniCanvas = node('canvas', 'opening-minimap-canvas');
  miniCanvas.width = 220;
  miniCanvas.height = 270;
  miniCanvas.setAttribute('aria-hidden', 'true');
  mapCard.append(miniCanvas, node('span', 'opening-mapcard-label', T.hud.mapLabel));
  mapCard.addEventListener('click', () => actions.action('map'));

  const promptEl = node('p', 'opening-prompt');
  promptEl.hidden = true;
  promptEl.setAttribute('role', 'status');
  const promptKey = node('kbd', 'opening-prompt-key');
  const promptText = node('span', 'opening-prompt-text');
  promptEl.append(promptKey, promptText);
  function setPrompt(text: string): void {
    // "F · Pick up the invitation" -> keycap + label. Any other copy stays plain.
    const keyed = /^([A-Z0-9]|USE) · (.*)$/.exec(text);
    promptKey.hidden = !keyed;
    promptText.textContent = keyed ? keyed[2] : text;
    if (keyed) promptKey.textContent = keyed[1];
  }

  const robotGrab=node('div','opening-robot-grab');
  robotGrab.hidden=true;
  robotGrab.setAttribute('role','region');
  robotGrab.setAttribute('aria-label','Robot encounter');
  const grabStatus=node('span','opening-robot-grab-status');
  grabStatus.setAttribute('role','status');
  const grabButton=node('button','opening-robot-grab-button');
  grabButton.type='button';
  const grabLabel=node('span','','Hold to brace');
  grabButton.append(node('kbd','opening-robot-grab-key','F'),grabLabel);
  const grabTimer=node('div','opening-robot-grab-timer');
  grabTimer.setAttribute('aria-hidden','true');
  const grabRange=node('i','opening-robot-grab-range'),grabMarker=node('b','opening-robot-grab-marker');
  grabTimer.append(grabRange,grabMarker);
  const grabHint=node('span','opening-robot-grab-hint','Release inside the striped zone');
  grabHint.id='opening-grab-instructions';
  grabButton.setAttribute('aria-describedby',grabHint.id);
  let grabPointer:number|null=null,grabButtonKey:string|null=null;
  const clearGrabGesture=()=>{
    if(grabPointer!==null){
      const id=grabPointer;grabPointer=null;device.grabInput?.('cancel','pointer');
      if(grabButton.hasPointerCapture(id))grabButton.releasePointerCapture(id);
    }
    if(grabButtonKey){grabButtonKey=null;device.grabInput?.('cancel','button-key');}
  };
  grabButton.addEventListener('pointerdown',e=>{
    if(e.button!==0||!e.isPrimary||!e.isTrusted||grabPointer!==null)return;
    e.preventDefault();e.stopPropagation();grabPointer=e.pointerId;
    grabButton.setPointerCapture?.(e.pointerId);device.grabInput?.('down','pointer');
  });
  const endPointer=(e:PointerEvent,action:'up'|'cancel')=>{
    if(e.pointerId!==grabPointer)return;
    grabPointer=null;e.preventDefault();e.stopPropagation();device.grabInput?.(action,'pointer');
  };
  grabButton.addEventListener('pointerup',e=>endPointer(e,'up'));
  grabButton.addEventListener('pointercancel',e=>endPointer(e,'cancel'));
  grabButton.addEventListener('lostpointercapture',e=>endPointer(e,'cancel'));
  grabButton.addEventListener('keydown',e=>{
    if(!e.isTrusted||(e.code!=='Space'&&e.code!=='Enter'))return;
    e.preventDefault();e.stopPropagation();
    if(!e.repeat&&!grabButtonKey){grabButtonKey=e.code;device.grabInput?.('down','button-key');}
  });
  grabButton.addEventListener('keyup',e=>{
    if(e.code!==grabButtonKey)return;
    grabButtonKey=null;e.preventDefault();e.stopPropagation();device.grabInput?.('up','button-key');
  });
  grabButton.addEventListener('blur',clearGrabGesture);
  grabButton.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();});
  robotGrab.append(grabStatus,grabTimer,grabHint,grabButton);
  stage.append(robotGrab);
  const warningEl = node('div', 'opening-warning');
  warningEl.hidden = true;
  warningEl.setAttribute('role', 'status');
  warningEl.setAttribute('aria-live', 'polite');
  const warningStateEl = node('span', 'opening-warning-state');
  const warningFillEl = node('b', '');
  const warningBarEl = node('i', 'opening-warning-bar');
  warningBarEl.setAttribute('aria-hidden', 'true');
  warningBarEl.append(warningFillEl);
  warningEl.append(node('span', 'opening-warning-label', T.robot.label), warningStateEl, warningBarEl);

  // -------------------------------------------------------------- Hearts.
  const vitals = createVitalsHud();

  const dangerVignette = node('div', 'opening-danger-vignette');
  dangerVignette.setAttribute('aria-hidden', 'true');

  stage.append(vitals.element, hud, mapCard, promptEl, warningEl, saveToast, dangerVignette);

  // ---------------------------------------------------------- Cinematic.
  const cinema = node('section', 'opening-cinema');
  cinema.hidden = true;
  cinema.setAttribute('aria-live', 'polite');
  const cinemaBlack = node('div', 'opening-cinema-black');
  const cinemaBarTop = node('i', 'opening-cinema-bar top');
  const cinemaBarBottom = node('i', 'opening-cinema-bar bottom');
  const cinemaCopy = node('div', 'opening-cinema-copy');
  const cinemaTitle = node('h2', 'opening-cinema-title');
  const cinemaSubtitle = node('p', 'opening-cinema-subtitle-line');
  const cinemaHint = node('p', 'opening-cinema-hint');
  cinemaCopy.append(cinemaTitle, cinemaSubtitle, cinemaHint);
  const cinemaSpeech = node('p', 'opening-cinema-speech');
  cinema.append(cinemaBlack, cinemaBarTop, cinemaBarBottom, cinemaCopy, cinemaSpeech);
  stage.append(cinema);

  // ----------------------------------------------------------- Epilogue.
  // Shown once the Building 4 handoff modal is closed. Chapter 1 ends here; the
  // run continues in-page into Chapter 2 (the lawn and the full ending).
  const epilogue = node('section', 'opening-epilogue');
  epilogue.hidden = true;
  epilogue.setAttribute('role', 'region');
  epilogue.setAttribute('aria-label', T.epilogue.aria);
  const epilogueBarTop = node('i', 'opening-epilogue-bar top');
  const epilogueBarBottom = node('i', 'opening-epilogue-bar bottom');
  epilogueBarTop.setAttribute('aria-hidden', 'true');
  epilogueBarBottom.setAttribute('aria-hidden', 'true');
  const epilogueInner = node('div', 'opening-epilogue-inner');
  const epilogueTitle = node('h2', 'opening-epilogue-title');
  epilogueTitle.append(
    node('span', 'opening-epilogue-zh', T.game.titleZh),
    node('span', 'opening-epilogue-en', T.game.titleEn),
  );
  epilogueTitle.querySelector('.opening-epilogue-zh')!.setAttribute('lang', 'zh-Hans');
  const epilogueTicker = node('div', 'opening-epilogue-ticker');
  epilogueTicker.append(node('p', 'opening-epilogue-ticker-label', T.epilogue.tickerLabel));
  const epilogueList = node('ul', 'opening-epilogue-ticker-list');
  T.epilogue.ticker.forEach((entry, index) => {
    const item = node('li', 'opening-epilogue-ticker-item');
    const dot = node('i', 'opening-epilogue-ticker-dot');
    dot.setAttribute('aria-hidden', 'true');
    item.style.setProperty('--epilogue-delay', `${0.55 + index * 0.22}s`);
    item.append(dot, node('span', '', entry));
    epilogueList.append(item);
  });
  epilogueTicker.append(epilogueList);
  const epilogueActions = node('div', 'opening-epilogue-actions');
  const epilogueContinue = makeButton(T.epilogue.continue, 'primary', () => hideEpilogue(true));
  epilogueContinue.dataset.autofocus = 'true';
  const epilogueReplay = makeButton(T.epilogue.replay, 'secondary', () => {
    hideEpilogue(true);
    actions.action('restart');
  });
  epilogueActions.append(epilogueContinue, epilogueReplay);
  epilogueInner.append(
    node('p', 'opening-epilogue-eyebrow', T.epilogue.eyebrow),
    epilogueTitle,
    node('p', 'opening-epilogue-line', T.epilogue.line),
    epilogueTicker,
    node('p', 'opening-epilogue-meta', T.epilogue.meta),
    node('p', 'opening-epilogue-note', T.epilogue.note),
    epilogueActions,
  );
  epilogue.append(epilogueBarTop, epilogueBarBottom, epilogueInner);
  stage.append(epilogue);

  // -------------------------------------------------------------- Modal.
  const modalRoot = node('div', 'opening-modal-root');
  modalRoot.hidden = true;
  document.body.append(modalRoot);

  let dialog: HTMLElement | null = null;
  let kind: DialogKind | null = null;
  let previousFocus: HTMLElement | null = null;
  let closeSent: DialogKind | null = null;
  let retrySent = false;
  let lastSignature: string | null = null;
  let lastMiniDraw = 0;
  let lastWarningText = '';
  let lastSaveStatus = '';
  let saveToastTimer: number | undefined;
  let saveToastHide: number | undefined;
  let lastSaveTick = -1;

  function dialogShell(sectionKind: DialogKind): HTMLElement {
    const shell = node('section', 'opening-dialog opening-dialog--' + sectionKind);
    shell.tabIndex = -1;
    shell.setAttribute('role', 'dialog');
    shell.setAttribute('aria-modal', 'true');
    shell.setAttribute('aria-labelledby', 'opening-modal-title');
    return shell;
  }

  function head(eyebrow: string, title: string, closable: boolean): HTMLElement {
    const header = node('header', 'opening-dialog-head');
    const heading = node('div', 'opening-dialog-heading');
    const titleEl = node('h2', 'opening-dialog-title', title);
    titleEl.id = 'opening-modal-title';
    heading.append(node('p', 'opening-eyebrow', eyebrow), titleEl);
    header.append(heading);
    if (closable) {
      const close = node('button', 'opening-dialog-close', T.common.close);
      close.type = 'button';
      close.setAttribute('aria-label', T.common.close);
      close.addEventListener('click', () => requestClose());
      header.append(close);
    }
    return header;
  }

  function makeButton(label: string, variant: 'primary' | 'secondary' | 'danger', onClick: () => void): HTMLButtonElement {
    const button = node('button', 'opening-button opening-button--' + variant, label);
    button.type = 'button';
    button.addEventListener('click', onClick);
    return button;
  }

  function actionRow(...buttons: HTMLElement[]): HTMLElement {
    const footer = node('footer', 'opening-dialog-actions');
    footer.append(...buttons);
    return footer;
  }

  function focusFirst(target: HTMLElement): void {
    const usable = (element: HTMLElement | null): element is HTMLElement =>
      !!element && element.offsetParent !== null && !(element as HTMLButtonElement).disabled;
    const preferred = Array.from(target.querySelectorAll<HTMLElement>('[data-autofocus]')).find(usable);
    const first = preferred ?? Array.from(target.querySelectorAll<HTMLElement>(FOCUSABLE)).find(usable);
    (first ?? target).focus({preventScroll: true});
  }

  function requestClose(): void {
    if (!dialog || kind === null || kind === 'caught' || closeSent === kind) return;
    closeSent = kind;
    actions.close();
  }

  function showDialog(next: HTMLElement, nextKind: DialogKind): void {
    if (kind === 'computer' && nextKind !== 'computer') mac.suspend();
    const entering = kind === null;
    if (entering) previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog?.remove();
    dialog = next;
    kind = nextKind;
    closeSent = null;
    retrySent = false;
    modalRoot.append(next);
    modalRoot.dataset.kind = nextKind;
    modalRoot.hidden = false;
    focusFirst(next);
  }

  function hideDialog(): void {
    if (!dialog) return;
    if (kind === 'computer') mac.suspend();
    const restore = previousFocus;
    dialog.remove();
    dialog = null;
    kind = null;
    previousFocus = null;
    closeSent = null;
    retrySent = false;
    modalRoot.hidden = true;
    delete modalRoot.dataset.kind;
    if (!restore) return;
    if (restore.isConnected && restore.offsetParent !== null) restore.focus({preventScroll: true});
    else document.querySelector<HTMLElement>('.stage canvas')?.focus({preventScroll: true});
  }

  // ------------------------------------------------------ MacBook + Agent.
  const localAgent = createLocalAgent();
  const mac = createMacBookExperience({
    actions,
    devices:device.units,guardian:device.guardian,
    sessionKey:()=> 'hku.macbook.chat.'+(device.instanceId()??'opening'),
    drawMap: (canvas, large) => actions.drawMap(canvas, large),
    // The opening draws the dark map: the objective is the green dot and the player the
    // gold arrow. The light plan's default legend names orange/blue and was live here (W-01).
    mapLegend: 'North is up. The green dot is the objective; the gold arrow is you.',
    onClose: () => requestClose(),
    agent: localAgent,
    onAlert: () => voice?.onAlert?.(),
  });

  // ------------------------------------------------------------ Modals.
  /** Readable inset of the held card. Legacy selectors preserve the existing input contract. */
  function invitationDialog(): HTMLElement {
    const shell = dialogShell('invitation');
    shell.classList.add('opening-phone-shell');
    const card = node('div', 'opening-phone');
    const screen = node('div', 'opening-phone-screen');
    const notification = node('div', 'opening-phone-notification');
    const app = node('p', 'opening-phone-app', T.invitation.eyebrow);
    const title = node('h2', 'opening-phone-title', T.invitation.title);
    title.id = 'opening-modal-title';
    const body = node('p', 'opening-phone-body', T.invitation.body);
    const provisioned = node('p', 'opening-phone-body opening-phone-body--muted', T.invitation.provisioned);
    const yes = makeButton(T.invitation.yes, 'primary', () => actions.action('read_invitation'));
    yes.classList.add('opening-phone-yes');
    yes.dataset.autofocus = 'true';
    notification.append(app, title, body, provisioned, yes);
    screen.append(notification);
    card.append(screen);
    shell.append(card);
    return shell;
  }

  function staffDialog(view: OpeningView): HTMLElement {
    const shell = dialogShell('staff');
    shell.dataset.voiceLine = 'true';
    shell.append(head(T.staff.eyebrow, T.staff.title, true));
    const body = node('div', 'opening-dialog-body opening-dialogue');
    const line1 = node('p', 'opening-line', T.staff.line1);
    const line2 = node('p', 'opening-line', T.staff.line2);
    const line3 = node('p', 'opening-line opening-muted', T.staff.line3);
    [line1, line2, line3].forEach((line, index) => {
      line.dataset.lineIndex = String(index);
      if (view.voiceLine === index) line.classList.add('is-speaking');
    });
    body.append(
      node('p', 'opening-speaker', T.staff.speaker),
      line1,
      line2,
      line3,
      node('p', 'opening-muted', T.staff.voiceCredit),
      makeButton('Replay voice', 'secondary', () => actions.action('replay_voice')),
    );
    shell.append(body);
    const accept = makeButton(T.staff.accept, 'primary', () => actions.action('accept_errand'));
    accept.dataset.autofocus = 'true';
    shell.append(actionRow(makeButton(T.staff.later, 'secondary', requestClose), accept));
    return shell;
  }

  function alertDialog(): HTMLElement {
    const shell = dialogShell('alert');
    shell.append(head(T.alert.eyebrow, T.alert.title, true));
    const body = node('div', 'opening-dialog-body opening-alert');
    body.append(node('p', 'opening-alert-intro', T.alert.intro));
    const list = node('ol', 'opening-alert-list');
    for (const [title, text] of T.alert.items) {
      const item = node('li', '');
      item.append(node('b', '', title), document.createTextNode(text));
      list.append(item);
    }
    body.append(list, node('p', 'opening-alert-note', T.alert.note));
    shell.append(body);
    const confirm = makeButton(T.alert.confirm, 'primary', () => actions.action('read_alert'));
    confirm.dataset.autofocus = 'true';
    shell.append(actionRow(makeButton(T.alert.later, 'secondary', requestClose), confirm));
    return shell;
  }

  function computerDialog(view: OpeningView): HTMLElement {
    const shell = dialogShell('computer');
    shell.classList.add('opening-mac-shell');
    shell.setAttribute('aria-label','MacBook Air');
    shell.removeAttribute('aria-labelledby');
    shell.append(mac.root);
    mac.open(view);
    return shell;
  }

  function mapPage(): HTMLElement {
    const wrap = node('div', 'opening-map-page');
    const canvas = node('canvas', 'opening-bigmap');
    canvas.width = 620;
    canvas.height = 670;
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', T.map.aria);
    const info = node('div', 'opening-map-info');
    info.append(
      node('h3', 'opening-map-title', T.map.title),
      node('p', 'opening-map-legend', T.map.legend),
      node('p', 'opening-muted', T.map.note),
      makeButton(T.map.back, 'secondary', () => actions.action('computer')),
    );
    wrap.append(canvas, info);
    return wrap;
  }

  function caughtDialog(view: OpeningView): HTMLElement {
    const shell = dialogShell('caught');
    const card = node('div', 'opening-caught-card');
    const eye = node('div', 'opening-caught-eye');
    eye.setAttribute('aria-hidden', 'true');
    const eyebrow = node('p', 'opening-caught-eyebrow', 'CRITICAL CONDITION');
    const title = node('h2', 'opening-caught-title', 'Signal lost');
    title.id = 'opening-modal-title';
    const hearts = node('div', 'opening-caught-hearts');
    for (let i = 0; i < view.runtime.maxHearts; i++) {
      const heart = node('span', 'opening-heart ' + (i < view.runtime.hearts ? 'is-full' : 'is-empty'));
      heart.innerHTML = '<svg viewBox="0 0 8 11" shape-rendering="crispEdges" aria-hidden="true"><rect x="1" y="0" width="2" height="1"/><rect x="5" y="0" width="2" height="1"/><rect x="0" y="1" width="8" height="4"/><rect x="1" y="5" width="6" height="2"/><rect x="2" y="7" width="4" height="2"/><rect x="3" y="9" width="2" height="2"/></svg>';
      hearts.append(heart);
    }
    const lost = node('p', 'opening-caught-loss', 'All hearts lost');
    const copy = node('p', 'opening-caught-copy', 'Return to safety with your MacBook, items and progress.');
    const note = node('p', 'opening-caught-note', 'Recover to restore all 10 hearts. Restarting returns to the plaza.');
    card.append(eye, eyebrow, title, hearts, lost, copy, note);
    shell.append(card);
    const region = node('div', 'opening-caught-actions');
    {
      const recover = makeButton('Recover at checkpoint', 'primary', () => {
        if (retrySent) return;
        retrySent = true;
        actions.action('recover');
      });
      recover.dataset.autofocus = 'true';
      const restart = makeButton('Restart story', 'danger', () => showCaughtRestart(region));
      region.append(recover, restart);
    }
    shell.append(region);
    return shell;
  }

  function showCaughtRestart(region: HTMLElement): void {
    region.replaceChildren();
    const box = node('div', 'opening-caught-confirm');
    box.append(node('p', '', 'Restart from the plaza? The current opening save is backed up first.'));
    const row = node('div', 'opening-caught-confirm-row');
    const yes = makeButton('Restart from plaza', 'danger', () => actions.action('restart'));
    const no = makeButton('Keep progress', 'secondary', () => {
      region.replaceChildren();
      const recover = makeButton('Recover at checkpoint', 'primary', () => {
        if (retrySent) return;
        retrySent = true;
        actions.action('recover');
      });
      recover.dataset.autofocus = 'true';
      const restart = makeButton('Restart story', 'danger', () => showCaughtRestart(region));
      region.append(recover, restart);
      recover.focus({ preventScroll: true });
    });
    no.dataset.autofocus = 'true';
    row.append(yes, no);
    box.append(row);
    region.append(box);
    no.focus({ preventScroll: true });
  }

  function brandLockup(className = 'opening-brandlock'): HTMLElement {
    const brand = node('div', className);
    brand.append(
      node('span', 'opening-brandlock-zh', T.game.titleZh),
      node('span', 'opening-brandlock-en', T.game.titleEn),
      node('span', 'opening-brandlock-chapter', T.game.chapterShort),
    );
    return brand;
  }

  function completeDialog(): HTMLElement {
    const shell = dialogShell('complete');
    shell.classList.add('opening-handoff-dialog');
    shell.append(head(T.complete.eyebrow, T.complete.title, true));
    const body = node('div', 'opening-dialog-body');
    body.append(brandLockup(), node('p', 'opening-copy', T.complete.body));
    const facts = node('dl', 'opening-complete-facts');
    for (const [label, value] of T.complete.facts) {
      const row = node('div', 'opening-complete-fact');
      row.append(node('dt', '', label), node('dd', '', value));
      facts.append(row);
    }
    body.append(facts, node('p', 'opening-muted', T.complete.note));
    shell.append(body);
    // Closing leaves the run at Building 4; F there reopens this dialog.
    const close = makeButton(T.complete.close, 'secondary', requestClose);
    // One world: this dialog only shows once the MacBook is already paired with
    // the B4 supercomputer, so the run continues on foot to the lawn in this page.
    const deviceId = device.instanceId();
    const lawn = makeButton(T.complete.continue, 'primary', () => {
      if (deviceId) actions.startCampaign?.(deviceId, {stage: 'to_lawn', gesture: true});
    });
    lawn.dataset.autofocus = 'true';
    lawn.disabled = true;
    // A running campaign is never restarted from here (it would rewind the save).
    lawn.hidden = !!currentView?.campaign;
    const quick = node('details', 'opening-other-slices');
    const quickRow = node('div', 'opening-other-slices-row');
    const relay = bindBackupRelay(deviceId, () => { lawn.disabled = false; });
    quickRow.append(relay);
    quick.append(node('summary', '', 'Quick restore (skip the puzzle)'), quickRow);
    // Nothing to restore (the MacBook is already paired): no empty disclosure.
    quick.hidden = relay.childElementCount === 0;
    body.append(quick);
    const replay = makeButton(T.epilogue.replay, 'secondary', () => actions.action('restart'));
    shell.append(actionRow(lawn, close, replay));
    return shell;
  }

  function settingsActionRow(region: HTMLElement): HTMLElement {
    const row = node('div', 'opening-settings-actions');
    row.append(
      makeButton(T.settings.save, 'primary', () => actions.action('save')),
      makeButton(T.settings.safe, 'secondary', () => actions.action('safe')),
      makeButton(T.settings.restart, 'danger', () => showRestartConfirm(region)),
    );
    return row;
  }

  function showRestartConfirm(region: HTMLElement): void {
    region.replaceChildren();
    const box = node('div', 'opening-confirm');
    box.setAttribute('role', 'alert');
    box.append(
      node('p', 'opening-confirm-title', T.settings.restartTitle),
      node('p', 'opening-confirm-body', T.settings.restartBody),
    );
    const row = node('div', 'opening-confirm-actions');
    const cancel = makeButton(T.settings.restartCancel, 'secondary', () => {
      region.replaceChildren();
      const restored = settingsActionRow(region);
      region.append(restored);
      restored.querySelector<HTMLElement>('button')?.focus({preventScroll: true});
    });
    const confirm = makeButton(T.settings.restartConfirm, 'danger', () => actions.action('restart'));
    row.append(confirm, cancel);
    box.append(row);
    region.append(box);
    cancel.focus({preventScroll: true});
  }

  function settingsDialog(view: OpeningView): HTMLElement {
    const shell = dialogShell('settings');
    shell.append(head(T.settings.eyebrow, T.settings.title, true));
    const body = node('div', 'opening-dialog-body opening-settings');
    const fields = node('div', 'opening-settings-fields');
    for (const [key, min, max, step] of SLIDERS) {
      const value = Number(view.settings[key]);
      const text = formatSetting(key, value);
      const field = node('label', 'opening-setting');
      const headRow = node('span', 'opening-setting-head');
      const output = node('output', 'opening-setting-value', text);
      headRow.append(node('span', '', T.settings[key]), output);
      const input = node('input', 'opening-setting-input');
      input.type = 'range';
      input.min = String(min);
      input.max = String(max);
      input.step = String(step);
      input.value = String(value);
      input.setAttribute('aria-label', T.settings[key]);
      input.setAttribute('aria-valuetext', text);
      if (key === 'sensitivity') input.dataset.autofocus = 'true';
      input.addEventListener('input', () => {
        const nextValue = Number(input.value);
        const nextText = formatSetting(key, nextValue);
        output.textContent = nextText;
        input.setAttribute('aria-valuetext', nextText);
        actions.setting(key as SliderKey, nextValue);
      });
      field.append(headRow, input);
      fields.append(field);
    }
    body.append(fields);
    const toggles = node('div', 'opening-toggles');
    for (const key of ['muted', 'bob'] as const) {
      const label = node('label', 'opening-toggle');
      const input = node('input', '');
      input.type = 'checkbox';
      input.checked = Boolean(view.settings[key]);
      input.addEventListener('change', () => actions.setting(key, input.checked));
      label.append(input, node('span', '', T.settings[key]));
      toggles.append(label);
    }
    body.append(toggles);
    const previews=node('div','opening-settings-actions');
    previews.append(
      makeButton('Preview ambience','secondary',()=>actions.action('preview_ambient')),
      makeButton('Preview footsteps','secondary',()=>actions.action('preview_steps')),
      makeButton('Preview effects','secondary',()=>actions.action('preview_sfx')),
      makeButton('Preview music','secondary',()=>actions.action('preview_music')),
      makeButton('Retry audio','secondary',()=>actions.action('retry_audio')),
    );
    const audioStatus=node('p','opening-audio-status opening-muted',view.audioStatus);
    audioStatus.setAttribute('role','status');body.append(previews,audioStatus);
    const region = node('div', 'opening-settings-region');
    region.append(settingsActionRow(region));
    body.append(region, node('p', 'opening-modal-save', view.saveStatus), node('p', 'opening-muted', T.settings.note));
    shell.append(body);
    shell.append(actionRow(makeButton(T.settings.done, 'primary', requestClose)));
    return shell;
  }

  // ---------------------------------------------------------- Modal sync.
  function modalSignature(view: OpeningView): string {
    if (!view.modal) return 'none';
    // The open serial: Close then F inside one UI frame reopens the same kind; without it the
    // signature never changes, the stale dialog stays and nothing focuses its primary (IF1 G2).
    return view.modal + ':' + (view.modalSerial ?? 0);
  }

  // Reaching Building 4 hands straight over to the campaign in this page: the
  // Keyboard Wall rooms are inside B04, entered on foot. The completion dialog
  // only shows once this MacBook is already paired, or when the campaign cannot start.
  function enterB4Puzzle(): boolean {
    const id = device.instanceId();
    if (!id) return false;
    // Already running: startCampaign only closes the dialog, it never restarts.
    if (!currentView?.campaign && relayRestored(id)) return false;
    return actions.startCampaign?.(id) ?? false;
  }

  function renderModal(view: OpeningView): void {
    if (!view.modal) {
      hideDialog();
      return;
    }
    if (view.modal === 'complete' && enterB4Puzzle()) {
      hideDialog();
      return;
    }
    const next = view.modal === 'invitation'
      ? invitationDialog()
      : view.modal === 'staff'
        ? staffDialog(view)
        : view.modal === 'alert'
          ? alertDialog()
          : view.modal === 'computer'
            ? computerDialog(view)
            : view.modal === 'caught'
              ? caughtDialog(view)
              : view.modal === 'settings'
                ? settingsDialog(view)
                : completeDialog();
    showDialog(next, view.modal);
  }

  // ------------------------------------------------------ Keyboard/focus.
  function trapFocus(event: KeyboardEvent): void {
    if (!dialog) return;
    const items = Array.from(dialog.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
      (element) => element.offsetParent !== null || element === document.activeElement,
    );
    if (items.length === 0) {
      event.preventDefault();
      dialog.focus({preventScroll: true});
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    const inside = active instanceof HTMLElement && dialog.contains(active);
    if (!event.shiftKey && (!inside || active === last)) {
      event.preventDefault();
      first.focus({preventScroll: true});
    } else if (event.shiftKey && (!inside || active === first)) {
      event.preventDefault();
      last.focus({preventScroll: true});
    }
  }

  let dismissedKey:string|null=null;
  window.addEventListener('blur',()=>{dismissedKey=null;},{signal:events.signal});
  document.addEventListener('keyup',event=>{if(event.code===dismissedKey){dismissedKey=null;event.stopImmediatePropagation();}},{capture:true,signal:events.signal});
  function onKeyDown(event: KeyboardEvent): void {
    if(event.code===dismissedKey){event.preventDefault();event.stopImmediatePropagation();return;}
    // The handoff epilogue owns Escape once the completion modal is gone.
    if (epilogueVisible && !dialog) {
      if (event.key === 'Tab') {
        const items = [epilogueContinue, epilogueReplay];
        const index = items.indexOf(document.activeElement as HTMLButtonElement);
        event.preventDefault();
        items[(index + (event.shiftKey ? items.length - 1 : 1)) % items.length].focus({preventScroll: true});
        return;
      }
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        hideEpilogue(true);
      }
      return;
    }
    if (!dialog || modalRoot.hidden) return;
    if(kind==='invitation'){
      // The phone has exactly one action. Escape and every other key are
      // swallowed, so the invitation cannot be dismissed without answering.
      event.preventDefault();event.stopImmediatePropagation();
      if(event.repeat||event.isComposing)return;
      if(event.key==='Enter'||event.code==='NumpadEnter'||event.key===' '||event.code==='Space'){
        dismissedKey=event.code;
        actions.action('read_invitation');
        hideDialog();lastSignature=null;
      }
      return;
    }
    if (event.key === 'Tab') {
      trapFocus(event);
      return;
    }
    if (event.isComposing || event.repeat || event.metaKey || event.ctrlKey || event.altKey) return;
    const target = event.target;
    const editable = target instanceof HTMLElement &&
      (target.matches('input, textarea, select') || target.isContentEditable);
    if (event.key === 'Escape' || (event.code === 'KeyC' && !editable)) {
      event.preventDefault();
      event.stopPropagation();
      if (kind === 'caught') return;
      if (kind === 'computer' && event.key === 'Escape' && mac.handleEscape()) return;
      requestClose();
    }
  }
  document.addEventListener('keydown', onKeyDown, {capture:true,signal: events.signal});

  // ------------------------------------------------ Interface feedback.
  // One delegated pair of listeners covers the HUD, every opening modal and the
  // MacBook chrome without touching the macOS UI implementation.
  let hovered:Element|null=null,lastHover=0;
  const controlAt=(target:EventTarget|null):Element|null=>
    target instanceof Element?target.closest('button, summary, [role="button"], input[type="range"], .opening-mac-dockitem'):null;
  document.addEventListener('pointerover',event=>{
    const control=controlAt(event.target);
    if(!control||control===hovered)return;
    if(event.relatedTarget instanceof Node&&control.contains(event.relatedTarget))return;
    hovered=control;
    const now=performance.now();
    if(now-lastHover<60)return;
    lastHover=now;
    sound('hover');
  },{passive:true,signal:events.signal});
  document.addEventListener('pointerout',event=>{
    const control=controlAt(event.target);
    if(control&&control===hovered&&!(event.relatedTarget instanceof Node&&control.contains(event.relatedTarget)))hovered=null;
  },{passive:true,signal:events.signal});
  document.addEventListener('pointerdown',event=>{
    const control=controlAt(event.target);
    if(control&&!(control instanceof HTMLButtonElement&&control.disabled))sound('confirm');
  },{capture:true,signal:events.signal});

  // ------------------------------------------------------------- Update.
  /** A save is a short toast ("Saved on this device"), never a permanent line.
   *  Only a forced device write raises it: a load, a checkpoint start, the 5 s
   *  autosave or another status message changes the text but not the save tick. */
  function updateSaveToast(text: string, tick: number): void {
    const first = lastSaveTick < 0;
    const saved = !first && tick > lastSaveTick;
    lastSaveTick = Math.max(lastSaveTick, tick);
    lastSaveStatus = text;
    if (!saved || text !== 'Saved on this device.') return;
    saveToast.textContent = text.replace(/\.$/, '');
    saveToast.hidden = false;
    saveToast.classList.remove('is-visible');
    void saveToast.offsetWidth;
    saveToast.classList.add('is-visible');
    window.clearTimeout(saveToastTimer);
    window.clearTimeout(saveToastHide);
    saveToastTimer = window.setTimeout(() => {
      saveToast.classList.remove('is-visible');
      saveToastHide = window.setTimeout(() => {
        if (!saveToast.classList.contains('is-visible')) saveToast.hidden = true;
      }, 260);
    }, 2400);
  }
  function updateWarning(view: OpeningView): void {
    const state = view.robotState;
    const level = clamp(Number(view.robotWarning) || 0, 0, 1);
    // Robot states mirror OpeningRobotState: patrol | scanning | chase | search | caught.
    const active = level > 0.01 || state === 'scanning' || state === 'chase' || state === 'search' || state === 'caught';
    setHidden(warningEl, !active);
    if (!active) {
      lastWarningText = '';
      return;
    }
    warningEl.dataset.state = state;
    const text = (T.robot.states as Record<string, string>)[state] ?? T.robot.unknown;
    if (text !== lastWarningText) {
      lastWarningText = text;
      setText(warningStateEl, text);
    }
    warningFillEl.style.width = Math.max(6, Math.round(level * 100)) + '%';
  }

  let epilogueVisible = false;
  let epilogueSeen = false;
  let epilogueDismissed = false;
  function showEpilogue(): void {
    if (epilogueVisible || epilogueSeen || epilogueDismissed) return;
    epilogueSeen = true;
    epilogueVisible = true;
    epilogue.hidden = false;
    stage.classList.add('opening-epilogue-active');
    document.body.classList.add('opening-epilogue-active');
    sound('confirm');
    epilogueContinue.focus({ preventScroll: true });
  }
  function hideEpilogue(dismiss: boolean): void {
    if (dismiss) epilogueDismissed = true;
    if (!epilogueVisible) return;
    epilogueVisible = false;
    epilogue.hidden = true;
    stage.classList.remove('opening-epilogue-active');
    document.body.classList.remove('opening-epilogue-active');
    // Never pull focus to the canvas from under an open dialog.
    if (!dialog) document.querySelector<HTMLElement>('.stage canvas')?.focus({ preventScroll: true });
  }

  function updateCinema(view: OpeningView): void {
    const c = view.cinema;
    if (!c || c.mode === 'off') {
      cinema.hidden = true;
      stage.classList.remove('opening-cinema-active');
      document.body.classList.remove('opening-cinema-active');
      document.body.classList.remove('opening-cinema-letter');
      return;
    }
    cinema.hidden = false;
    cinema.dataset.mode = c.mode;
    cinemaBlack.style.opacity = String(clamp(c.opacity, 0, 1));
    cinema.classList.toggle('has-letterbox', c.letterbox);
    const isLetter = view.modal === 'invitation' && !c.subtitle;
    cinema.classList.toggle('is-letter', isLetter);
    document.body.classList.toggle('opening-cinema-letter', isLetter);
    setText(cinemaTitle, c.title);
    if (/[㐀-鿿]/.test(c.title)) cinemaTitle.setAttribute('lang', 'zh-Hans');
    else cinemaTitle.removeAttribute('lang');
    setText(cinemaSubtitle, c.subtitle);
    setText(cinemaHint, c.hint);
    const speak = c.mode === 'subtitle';
    cinemaCopy.hidden = speak;
    cinemaSpeech.hidden = !speak;
    if (speak) setText(cinemaSpeech, c.subtitle);
    stage.classList.add('opening-cinema-active');
    document.body.classList.add('opening-cinema-active');
  }
  function update(view: OpeningView,dt:number,grab?:GrabHUD|null): void {
    setHidden(robotGrab,!grab);
    const held=grab?.phase==='held';
    if(!held)clearGrabGesture();
    if(grab){
      robotGrab.dataset.phase=grab.phase;
      setHidden(grabButton,!held);
      setHidden(grabTimer,!held);
      setHidden(grabHint,!held);
      if(grab.phase==='held'){
        const inRange=grab.progress>=grab.start&&grab.progress<=grab.end;
        robotGrab.dataset.zone=inRange?'inside':grab.progress>grab.end?'passed':'before';
        robotGrab.dataset.holding=String(grab.holding);
        setText(grabStatus,grab.progress>grab.end?'Window missed':inRange&&grab.holding?'Release now':'Robot is holding you');
        setText(grabLabel,grab.holding?'Bracing…':'Hold to brace');
        grabRange.style.left=`${grab.start*100}%`;grabRange.style.width=`${(grab.end-grab.start)*100}%`;
        grabMarker.style.left=`${clamp(grab.progress,0,1)*100}%`;
      }else setText(grabStatus,grab.phase==='dog'?'Security dog ready to bite · Move away':'Robot reaching · Move away');
    }
    presentation.update(view,dt);
    currentView=view;
    // The handoff epilogue appears once, after the completion modal is closed.
    if (view.story.stage === 'complete' && !view.modal && !view.campaign) showEpilogue();
    else if (view.story.stage !== 'complete') {
      if (epilogueVisible) hideEpilogue(false);
      epilogueSeen = false;
      epilogueDismissed = false;
    }
    // HUD text only: no modal rebuild on per-frame state such as elapsed time.
    setText(objective, view.objective);
    updateSaveToast(view.saveStatus, view.saveTick ?? 0);
    setHidden(promptEl, !view.prompt);
    if (view.prompt) {
      if (promptEl.dataset.text !== view.prompt) {
        promptEl.dataset.text = view.prompt;
        setPrompt(view.prompt);
        promptEl.classList.remove('is-new');
        void promptEl.offsetWidth;
        promptEl.classList.add('is-new');
      }
    } else delete promptEl.dataset.text;
    updateWarning(view);
    vitals.update(view.runtime.hearts);
    const target = view.target;
    if (target) {
      const dx = target[0] - view.player[0];
      const dz = target[2] - view.player[2];
      const dist = Math.hypot(dx, dz);
      const targetYaw = Math.atan2(-dx, -dz);
      let rel = targetYaw - view.yaw;
      rel = Math.atan2(Math.sin(rel), Math.cos(rel));
      // Game yaw is positive-LEFT (the controller turns the camera left as yaw rises),
      // CSS `rotate()` is positive-CLOCKWISE: the arrow needs the negated angle, or a
      // target on the right points the arrow left (R-06).
      distanceArrow.style.transform = `rotate(${-rel}rad)`;
      setText(distanceText, `${dist < 10 ? dist.toFixed(1) : Math.round(dist)} m`);
      distanceEl.hidden = false;
    } else {
      distanceEl.hidden = true;
    }
    const danger = clamp(Number(view.robotWarning) || 0, 0, 1);
    dangerVignette.style.opacity = String(view.runtime.curtain_deployed ? Math.min(.72, .10 + danger * .62) : 0);
    updateCinema(view);
    if (view.modal === 'staff' && dialog) {
      const index = view.voiceLine ?? -1;
      dialog.querySelectorAll<HTMLElement>('[data-line-index]').forEach((line) => {
        line.classList.toggle('is-speaking', Number(line.dataset.lineIndex) === index);
      });
    }

    const now = performance.now();
    if (!document.hidden && now - lastMiniDraw >= 200) {
      lastMiniDraw = now;
      try {
        actions.drawMap(miniCanvas, false);
      } catch {
        // Keep the HUD alive if a minimap frame fails.
      }
    }

    const signature = modalSignature(view);
    if (signature !== lastSignature) {
      lastSignature = signature;
      renderModal(view);
    } else if (view.modal === 'computer') {
      mac.update(view);
    } else if (view.modal === 'settings' && dialog) {
      const line = dialog.querySelector<HTMLElement>('.opening-modal-save');
      if (line) setText(line, view.saveStatus);
      const sound=dialog.querySelector<HTMLElement>('.opening-audio-status');
      if(sound)setText(sound,view.audioStatus??'');
    }
  }

  function dispose(): void {
    events.abort();
    window.clearTimeout(saveToastTimer);
    window.clearTimeout(saveToastHide);
    hideDialog();
    mac.dispose();
    modalRoot.remove();
    presentation.dispose();
    hud.remove();
    mapCard.remove();
    promptEl.remove();
    warningEl.remove();
    saveToast.remove();
    cinema.remove();
    epilogue.remove();
    stage.classList.remove('opening-cinema-active', 'opening-epilogue-active');
    document.body.classList.remove('opening-epilogue-active');
    dangerVignette.remove();
    robotGrab.remove();
    vitals.dispose();
  }

  return {update, dispose};
}
