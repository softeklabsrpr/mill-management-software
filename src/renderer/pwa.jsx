// Offline support and the "Update available" prompt (pattern from account-management-ui).
// sw.js is made by the build (vite.config.mjs) with the list of built files. A new version downloads
// in the background and waits; nothing reloads until you press Reload.
import React from 'react';
import { Button, Group, Text } from '@mantine/core';
import { notifications } from '@mantine/notifications';

function askVersion(worker) {
  return new Promise((resolve) => {
    const ch = new MessageChannel();
    ch.port1.onmessage = (e) => resolve(e.data);
    worker.postMessage({ type: 'GET_VERSION' }, [ch.port2]);
    setTimeout(() => resolve(null), 2000);
  });
}

export async function initPWA() {
  if (!('serviceWorker' in navigator) || import.meta.env.DEV) return;
  let reg;
  try {
    reg = await navigator.serviceWorker.register('./sw.js', { scope: './', updateViaCache: 'none' });
  } catch (e) {
    console.warn('Offline support is unavailable:', e);
    return;
  }
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (reloading) location.reload(); });

  const offer = async (worker) => {
    if (!navigator.serviceWorker.controller) return; // first visit: nothing to update from
    const next = await askVersion(worker);
    notifications.show({
      id: 'update', color: 'indigo', title: 'Update available', autoClose: false,
      message: (
        <>
          <Text size="sm">v{__APP_VERSION__} → {next ? 'v' + next : 'a new version'}. Your data folder stays as it is.</Text>
          <Group mt="xs" gap="xs">
            <Button size="xs" data-testid="update-reload" onClick={() => { reloading = true; worker.postMessage({ type: 'SKIP_WAITING' }); }}>Reload</Button>
            <Button size="xs" variant="default" onClick={() => notifications.hide('update')}>Later</Button>
          </Group>
        </>
      ),
    });
  };
  let offered = null;
  const check = () => { if (reg.waiting && reg.waiting !== offered) { offered = reg.waiting; offer(reg.waiting); } };
  const watch = (w) => w && w.addEventListener('statechange', () => { if (w.state === 'installed') check(); });
  watch(reg.installing);
  reg.addEventListener('updatefound', () => watch(reg.installing));
  check();
  if (navigator.onLine) reg.update().then(check, () => {});
  // Check again when the window comes back into focus, at most once an hour.
  let last = Date.now();
  addEventListener('focus', () => { if (navigator.onLine && Date.now() - last > 3600e3) { last = Date.now(); reg.update().catch(() => {}); } });
}
