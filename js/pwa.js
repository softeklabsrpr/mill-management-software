// Service worker registration and the "Update available" prompt (pattern from the account app).
// A new version downloads in the background and waits. Nothing reloads until you press Reload.
import { $ } from './ui.js';

function askVersion(worker) {
  return new Promise((resolve) => {
    const ch = new MessageChannel();
    ch.port1.onmessage = (e) => resolve(e.data);
    worker.postMessage({ type: 'GET_VERSION' }, [ch.port2]);
    setTimeout(() => resolve('new'), 2000);
  });
}

/** @param {() => boolean} isBusy true while an entry is being edited; Reload then asks first. */
export async function initPWA(isBusy) {
  $('appVersion').textContent = 'v' + self.APP_VERSION;
  $('headerVersion').textContent = 'v' + self.APP_VERSION;
  const showOnline = () => { $('offlineState').textContent = navigator.onLine ? '' : 'Offline.'; };
  addEventListener('online', showOnline);
  addEventListener('offline', showOnline);
  showOnline();

  if (!('serviceWorker' in navigator)) return;
  let reg;
  try {
    reg = await navigator.serviceWorker.register('sw.js', { scope: './', updateViaCache: 'none' });
  } catch (e) {
    console.warn('Offline support is unavailable:', e);
    return;
  }

  let userAskedReload = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (userAskedReload) location.reload(); });

  const offer = async (worker) => {
    if (!navigator.serviceWorker.controller) return; // first visit: nothing to update from
    const next = await askVersion(worker);
    $('updateText').textContent = `v${self.APP_VERSION} → ${next === 'new' ? 'a new version' : 'v' + next}. Reload to start using it; your data folder stays as it is.`;
    $('updateToast').classList.add('show');
    $('updateReload').onclick = () => {
      if (isBusy() && !confirm('You are in the middle of editing an entry. Reload anyway?')) return;
      userAskedReload = true;
      worker.postMessage({ type: 'SKIP_WAITING' });
    };
  };
  const hide = () => $('updateToast').classList.remove('show');
  $('updateLater').onclick = hide;
  $('updateLater2').onclick = hide;

  // The browser may already be installing an update it found while loading the page, so check every state.
  let offered = null;
  const check = () => { if (reg.waiting && reg.waiting !== offered) { offered = reg.waiting; offer(reg.waiting); } };
  const watch = (w) => w?.addEventListener('statechange', () => { if (w.state === 'installed') check(); });
  watch(reg.installing);
  reg.addEventListener('updatefound', () => watch(reg.installing));
  check();
  if (navigator.onLine) reg.update().then(check, () => {});
  // Check again when the window comes back into focus, at most once an hour.
  let last = Date.now();
  addEventListener('focus', () => { if (navigator.onLine && Date.now() - last > 3600e3) { last = Date.now(); reg.update().catch(() => {}); } });
}
