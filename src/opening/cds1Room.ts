import {CDS1_KEYBOARD_CHANNEL, parseCds1KeyboardProgress, type Cds1KeyboardProgress} from '../gameplay/cds1KeyboardProgress';

export function createCds1Room(options: {
  progress: () => Cds1KeyboardProgress;
  onProgress: (progress: Cds1KeyboardProgress) => void;
  onReturn: () => void;
  audioLevel: () => number;
}) {
  const dialog = document.createElement('dialog');
  dialog.className = 'opening-cds1-room';
  dialog.setAttribute('aria-labelledby', 'opening-cds1-title');

  const header = document.createElement('header');
  const title = document.createElement('h2');
  title.id = 'opening-cds1-title';
  title.textContent = 'CDS-1 · Keyboard Wall';
  const back = document.createElement('button');
  back.type = 'button';
  back.className = 'opening-button opening-button--secondary';
  back.textContent = 'Return to entrance';
  header.append(title, back);
  dialog.append(header);
  document.body.append(dialog);

  let frame: HTMLIFrameElement | null = null;
  const events = new AbortController();
  const listener = {signal: events.signal};

  back.addEventListener('click', options.onReturn, listener);
  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    options.onReturn();
  }, listener);
  window.addEventListener('message', event => {
    if (!frame || event.source !== frame.contentWindow || event.origin !== location.origin) return;
    const message = event.data;
    if (message?.channel !== CDS1_KEYBOARD_CHANNEL) return;
    if (message.type === 'ready') {
      frame.contentWindow?.postMessage({
        channel: CDS1_KEYBOARD_CHANNEL,
        type: 'start',
        progress: options.progress(),
        audioLevel: options.audioLevel(),
      }, location.origin);
      frame.focus();
      return;
    }
    if (message.type === 'progress') {
      const progress = parseCds1KeyboardProgress(message.progress);
      if (progress) options.onProgress(progress);
    }
  }, listener);

  function close() {
    frame?.remove();
    frame = null;
    if (dialog.open) dialog.close();
  }

  return {
    get active() { return dialog.open; },
    open() {
      if (frame) return;
      frame = document.createElement('iframe');
      frame.title = 'CDS-1 keyboard wall puzzle';
      frame.allow = 'autoplay';
      frame.src = './interiors.html?experience=cds1';
      dialog.append(frame);
      dialog.showModal();
    },
    close,
    dispose() {
      events.abort();
      close();
      dialog.remove();
    },
  };
}
