import './opening/game-shell.css';

const params = new URLSearchParams(location.search);
const entry = params.get('experience') ??
  (import.meta.env.MODE === 'playtest' ? 'levels' : 'opening');
// Player shell: the opening page also hosts the campus authoring chrome. Strip
// it for players; tools and the review build keep the full tooling.
const gameShell = entry === 'opening' && params.get('tools') !== '1' &&
  (import.meta.env.MODE !== 'review' || params.get('shell') === '1');
if (gameShell) document.body.classList.add('game-shell');

const boot = document.getElementById('campus-boot');
const status = boot?.querySelector<HTMLElement>('[data-boot-status]');
const theme = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
const setStatus = (line:string) => { if (status) status.textContent=line; };
async function start() {
  if ((import.meta.env.DEV || import.meta.env.MODE === 'review') && entry === 'macbook-lab') {
    setStatus('Opening the MacBook lab…');
    await import('./review/macbookLab');
  } else if (entry === 'levels') {
    setStatus('Opening chapters…');
    await import('./levels/menu');
  } else if (entry === 'lion-boss') {
    setStatus('Entering the guardian arena…');
    await import('./lionBoss/play');
  } else {
    setStatus('Preparing the 3D campus…');
    await import('./main');
    if (!gameShell) return;
    const {applyOpeningShell} = await import('./opening/gameShell');
    applyOpeningShell();
  }
}

const slow = window.setTimeout(() => setStatus('Still loading. The first visit can take longer.'), 12_000);
void start().then(() => {
  clearTimeout(slow);
  // Give the game canvas a chance to paint before taking the cover off; there is
  // no minimum show time and cached loads can go straight into play.
  requestAnimationFrame(() => {
    boot?.remove();
    if (theme && (!gameShell || entry !== 'opening')) theme.content='#eff0e9';
  });
}).catch(error => {
  clearTimeout(slow);
  console.error('Campus startup failed', error);
  if (!boot) return;
  boot.dataset.state='error';
  status?.setAttribute('role','alert');
  setStatus('The campus could not load. Try again or open chapters.');
  boot.querySelector<HTMLElement>('[data-boot-recovery]')?.removeAttribute('hidden');
});
