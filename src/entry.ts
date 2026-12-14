import './opening/game-shell.css';

const params = new URLSearchParams(location.search);
const entry = params.get('experience') ??
  (import.meta.env.MODE === 'playtest' ? 'levels' : 'opening');
// Player shell: the opening page also hosts the campus authoring chrome. Strip
// it for players; `?tools=1` and the review build keep the full tooling, and
// `?shell=1` gives a review build the real player shell for the mobile gate.
const gameShell = entry === 'opening' && params.get('tools') !== '1' &&
  (import.meta.env.MODE !== 'review' || params.get('shell') === '1');
if (gameShell) document.body.classList.add('game-shell');
async function start() {
  if ((import.meta.env.DEV || import.meta.env.MODE === 'review') && entry === 'macbook-lab') {
    await import('./review/macbookLab');
  } else if (entry === 'levels') {
    await import('./levels/menu');
  } else if (entry === 'lion-boss') {
    await import('./lionBoss/play');
  } else {
    await import('./main');
    if (!gameShell) return;
    const {applyOpeningShell} = await import('./opening/gameShell');
    applyOpeningShell();
  }
}

const boot = document.getElementById('campus-boot');
void start().then(() => {
  boot?.remove();
}).catch(error => {
  console.error('Campus startup failed', error);
  if (!boot) return;
  boot.setAttribute('role', 'alert');
  const retry = document.createElement('a');
  retry.href = location.href;
  retry.textContent = 'Try again';
  const menu = document.createElement('a');
  menu.href = '?experience=levels';
  menu.textContent = 'Open chapters';
  boot.replaceChildren('The campus could not load.', retry, menu);
});
