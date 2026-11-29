/* Public offline controls live in Help. */
'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const root = new URL('./', document.currentScript.src);
  const status = text => { $('pwa-status').textContent = text; };
  const dialog = document.createElement('dialog');
  dialog.className = 'launch-dialog';
  dialog.setAttribute('aria-labelledby', 'launch-title');
  dialog.append($('pwa-dialog-template').content.cloneNode(true));
  document.body.append(dialog);
  let registration;
  let installPrompt;
  let applyingUpdate = false;
  let opener;

  function show(title, template) {
    opener = document.activeElement;
    $('launch-title').textContent = title;
    $('launch-content').replaceChildren($(template).content.cloneNode(true));
    $('launch-status').textContent = '';
    dialog.showModal();
  }

  function request(worker, type) {
    return new Promise((resolve, reject) => {
      if (!worker) { reject(Error('Prepare the offline copy while connected.')); return; }
      const channel = new MessageChannel();
      const timer = setTimeout(() => {
        channel.port1.close();
        reject(Error('Offline preparation did not respond. Reconnect and retry.'));
      }, 10000);
      channel.port1.onmessage = ({ data }) => {
        clearTimeout(timer);
        channel.port1.close();
        if (data.error) reject(Error(data.error));
        else resolve(data);
      };
      worker.postMessage({ type }, [channel.port2]);
    });
  }

  async function check() {
    try {
      const { ready } = await request(navigator.serviceWorker.controller, 'STATUS');
      status(ready ? 'Offline copy ready.' : 'Offline copy incomplete. Prepare it again while connected.');
    } catch (error) {
      status(error.message);
    }
  }

  function watch(reg) {
    const showUpdate = () => { if (reg.waiting) $('pwa-update').hidden = false; };
    showUpdate();
    reg.addEventListener('updatefound', () => {
      const worker = reg.installing;
      worker?.addEventListener('statechange', () => {
        if (worker.state === 'installed') showUpdate();
        if (worker.state === 'redundant') status('Offline preparation failed. Reconnect and try again.');
      });
    });
  }

  async function prepare() {
    if (!('serviceWorker' in navigator)) { status('This browser does not support offline preparation.'); return; }
    $('pwa-prepare').disabled = true;
    status('Preparing the offline copy…');
    try {
      if (!registration) {
        registration = await navigator.serviceWorker.register(new URL('sw.js', root), {
          scope: root.pathname, updateViaCache: 'none',
        });
        watch(registration);
      }
      const worker = navigator.serviceWorker.controller;
      if (worker) {
        await request(worker, 'PREPARE');
        await check();
      }
    } catch {
      status('Offline preparation failed. Reconnect and try again.');
    } finally {
      $('pwa-prepare').disabled = false;
    }
  }

  $('launch-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', () => {
    $('launch-content').replaceChildren();
    if (opener?.getClientRects().length) opener.focus();
  });
  $('pwa-prepare').addEventListener('click', prepare);
  $('pwa-clear').addEventListener('click', async () => {
    if (!('serviceWorker' in navigator) || !('caches' in window)) { status('No offline copy is stored.'); return; }
    $('pwa-clear').disabled = true;
    try {
      const owned = registration || await navigator.serviceWorker.getRegistration(root.pathname);
      await owned?.unregister();
      await Promise.all((await caches.keys()).filter(key => key.startsWith('issue_warehouse_pwa_')).map(key => caches.delete(key)));
      registration = undefined;
      window.location.reload();
    } catch {
      $('pwa-clear').disabled = false;
      status('Could not clear the offline copy. Reconnect and retry.');
    }
  });
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (applyingUpdate) location.reload();
      else check();
    });
    navigator.serviceWorker.getRegistration(root.pathname).then(reg => {
      if (!reg || registration) return;
      registration = reg;
      watch(reg);
      if (navigator.serviceWorker.controller) check();
    }).catch(() => status('Offline storage could not be checked.'));
  }
  $('pwa-defer').addEventListener('click', () => { $('pwa-update').hidden = true; });
  $('pwa-update-open').addEventListener('click', () => {
    show('Update app', 'pwa-content-2');
    $('pwa-update-accept').addEventListener('click', async () => {
      if (!$('pwa-update-safe').checked) {
        $('launch-status').textContent = 'Confirm that you have finished active queries.';
        return;
      }
      applyingUpdate = true;
      try {
        await request(registration?.waiting, 'ACTIVATE');
      } catch (error) {
        applyingUpdate = false;
        $('launch-status').textContent = error.message;
      }
    });
  });
  $('pwa-install-help').addEventListener('click', () => {
    const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
    const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    show('Install Issue Warehouse', standalone ? 'pwa-content-3' : ios ? 'pwa-content-4' : 'pwa-content-5');
  });
  addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    installPrompt = event;
    $('pwa-install').hidden = false;
  });
  addEventListener('appinstalled', () => {
    $('pwa-install').hidden = true;
    status('Issue Warehouse installed.');
  });
  $('pwa-install').addEventListener('click', async () => {
    const prompt = installPrompt;
    if (!prompt) return;
    installPrompt = undefined;
    $('pwa-install').hidden = true;
    try {
      await prompt.prompt();
    } catch {
      status('Use Installation help to install from the browser menu.');
    }
  });
})();
