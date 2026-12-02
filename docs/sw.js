'use strict';
const BUILD = {"app":"issue-warehouse","appVersion":null,"version":"1a300bbba0dd774c","files":[{"path":"index.html","mime":"text/html","bytes":48843,"sha256":"c6ee0217266855f36f46ef5655f1998fea016d1ce84e11c4b5e5b96327178678"},{"path":"canonical.js","mime":"javascript","bytes":3583,"sha256":"af854a7e085ddb93a9dc011da763127d55ea9350a2933a719ed565b0fb890f4a"},{"path":"routes.css","mime":"text/css","bytes":7173,"sha256":"5896a15dd7548919c9778589766a0e4543dba6de0cbd03a1bb6bbe69b8f11ef2"},{"path":"dm-sans-variable.ttf","mime":"font/ttf","bytes":240164,"sha256":"8cd08d97e89c24d0aa92edd2f0f4c8ee6195eee9b7c9f154865a58b02f0c1c0d"},{"path":"manifest.webmanifest","mime":"application/manifest+json","bytes":687,"sha256":"22e689f1fea556c344f774dfbb2e5ac64ec7acd3fccb5b97e48feaf06a8a6a98"},{"path":"favicon.svg","mime":"image/svg+xml","bytes":375,"sha256":"f3973716e30a82ec59702a3ef6d0f64a3ed685cbb8b617f3c958e2d2c4857ef9"},{"path":"icon-192.png","mime":"image/png","bytes":695,"sha256":"5b053fa94881761628b3320ab1273261a6c4097aabfd375a8911d8631ce37909"},{"path":"icon-512.png","mime":"image/png","bytes":2831,"sha256":"8d5ab2c86d91d891d95fdcb5dca4579db6ad7143ec6fdfc174c5272bae7b99df"},{"path":"icon-maskable.png","mime":"image/png","bytes":2831,"sha256":"8d5ab2c86d91d891d95fdcb5dca4579db6ad7143ec6fdfc174c5272bae7b99df"},{"path":"apple-touch-icon.png","mime":"image/png","bytes":637,"sha256":"cfd4730c2b09adacfa8633c182ee36579156ca6b8cffe9712c15b6148ed4e0cc"},{"path":"ui.css","mime":"text/css","bytes":3808,"sha256":"36afea94eb5c94bc01581471c37d0e3c7af71890b74613babf2c89acab3dbee1"},{"path":"explorer.css","mime":"text/css","bytes":23542,"sha256":"fe0cc4d6b9e8fe7471f89519f52f76fe0b2d1ec8834e5e745e8c11da1df8f05b"},{"path":"pwa.css","mime":"text/css","bytes":1958,"sha256":"b133d14b4c48449999317ac786ec2874ba9e2fbda091d78ac429479abf502620"},{"path":"theme.js","mime":"javascript","bytes":447,"sha256":"b69a630e869a31f15a06e75fa9864ffcbd0de0dfdb1f275ae2231d149232da3c"},{"path":"model.js","mime":"javascript","bytes":11127,"sha256":"a18e762e8b349c344354d24bc9ed3a91fa056cf0fdcb221e5047b291fbe64cc2"},{"path":"sql-workbench.js","mime":"javascript","bytes":18918,"sha256":"562138757ea73702b7e29efdee7c68972077c8ac0303fadbc367b148b5f63b51"},{"path":"sql-worker.js","mime":"javascript","bytes":19275,"sha256":"100449abc8cedac76fdcc8896154c2b72a9953162cad3375c400d413c448b457"},{"path":"offline.js","mime":"javascript","bytes":6069,"sha256":"3153521c8b64a0386f7667f56dcfcc368a95999383dd717316dd19bfae69e6c7"},{"path":"explorer.js","mime":"javascript","bytes":55330,"sha256":"f8506998fdd4d669f22f9297db30a4cfae3c42a716bd7ddee27c01341a391ec5"},{"path":"data/issues.json","mime":"application/json","bytes":425820,"sha256":"da7ef0e6ef35836e4874c5bffa53f28e77ba1e9b2f37cf2f873f1bb6c32274b8"},{"path":"data/manifest.json","mime":"application/json","bytes":785,"sha256":"e7d10d86d8f0f56e967eb6c1199428b314424027ec4f8ba4a17e5b68a70b8a3a"},{"path":"data/overview.json","mime":"application/json","bytes":119,"sha256":"a046238e3f03d809c94cadd4e0d6fa79d3823a9835c546e57f763c6844a4b108"},{"path":"vendor/duckdb-browser.mjs","mime":"javascript","bytes":227413,"sha256":"69c7e67b41c57e9092ccf9eb609d94c12f917a41949863a56edeaabfeb4b6c62"},{"path":"vendor/duckdb-browser-eh.worker.js","mime":"javascript","bytes":772759,"sha256":"f8ab72b6b90b3ad83077d47426d4a99d5d9a4c7e07cba1a2be37d655adc7c1ab"},{"path":"vendor/duckdb-eh.wasm","mime":"application/wasm","bytes":34242586,"sha256":"4c221bfa59c11f24dbd750e70c90b9252eca6eec5633936e6a2ec766e55fd879"},{"path":"vendor/extensions/v1.4.3/wasm_eh/json.duckdb_extension.wasm","mime":"application/wasm","bytes":820646,"sha256":"b997276c8e15cc3ebdeda340d73d15dc1c4f4755ad281280451cb0a2f79302e9"},{"path":"vendor/extensions/v1.4.3/wasm_eh/parquet.duckdb_extension.wasm","mime":"application/wasm","bytes":3045039,"sha256":"22765c8f7dc741cda2b571a66ac7bb355295d7d69a6c37e5315b265672984f55"}]};
const ROOT = new URL('./', self.location.href);
const CACHE = BUILD.app.replaceAll('-','_') + '_pwa_' + BUILD.version;
const paths = new Map(BUILD.files.map((file) => [new URL(file.path, ROOT).href, file]));
const hex = (buffer) => [...new Uint8Array(buffer)].map((v) => v.toString(16).padStart(2, '0')).join('');
async function complete() {
 const cache = await caches.open(CACHE);
 return (await Promise.all([...paths.keys()].map((url) => cache.match(url)))).every(Boolean);
}
async function prepareFiles() {
 const cache = await caches.open(CACHE);
 for (const [url, file] of paths) {
  if (await cache.match(url)) continue;
  const response = await fetch(new Request(url, {cache:'reload', mode:'same-origin', credentials:'same-origin', redirect:'error'}));
  if (!response.ok || response.redirected || !response.headers.get('content-type')?.toLowerCase().includes(file.mime)) throw Error('Required offline asset unavailable: '+file.path);
  const bytes = await response.clone().arrayBuffer();
  if (hex(await crypto.subtle.digest('SHA-256', bytes)) !== file.sha256) throw Error('Build mismatch: '+file.path);
  await cache.put(url, response);
 }
}
self.addEventListener('install', (event) => event.waitUntil(prepareFiles().catch(async(error) => { await caches.delete(CACHE); throw error; })));
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));
self.addEventListener('message', (event) => event.waitUntil((async () => {
 if (event.data?.type === 'PREPARE') { try { await prepareFiles(); event.ports[0]?.postMessage({ready:true}); } catch { event.ports[0]?.postMessage({error:'Offline preparation failed. Reconnect and retry; storage may be full or this build is no longer available.'}); } }
 if (event.data?.type === 'STATUS') event.ports[0]?.postMessage({ready:await complete(), version:BUILD.version});
 if (event.data?.type === 'ACTIVATE') {
  const clients = (await self.clients.matchAll({type:'window',includeUncontrolled:true})).filter((c) => c.url.startsWith(ROOT.href));
  if (clients.length > 1) { event.ports[0]?.postMessage({error:'Close the other tabs for this app, then retry. Their work has not been changed.'}); return; }
  if (!await complete()) { event.ports[0]?.postMessage({error:'The new offline copy is incomplete. Keep this version and retry preparation online.'}); return; }
  event.ports[0]?.postMessage({accepted:true}); await self.skipWaiting();
 }
})()));
self.addEventListener('fetch', (event) => {
 const request = event.request, url = new URL(request.url);
 if(request.method !== 'GET' || request.headers.has('authorization') || url.origin !== ROOT.origin) return;
 let key = url.href;
 const path = url.pathname.slice(ROOT.pathname.length).replace(/\/+$/, '');
 const routes = ['', 'index.html', 'workbench', 'browse', 'explore', 'overview', 'taxonomy', 'export', 'manifest',
  'sql', 'help', 'methods', 'reports', 'settings', 'login', 'signup', 'saved', 'profile', 'not-found', 'app'];
 if (request.mode === 'navigate' && url.pathname.startsWith(ROOT.pathname) &&
   (routes.includes(path) || /^issue\/[a-z\d_.-]+\/[a-z\d_.-]+\/[1-9]\d*$/i.test(path) ||
   (path.startsWith('app/') && routes.includes(path.slice(4))))) {
  key = new URL('index.html', ROOT).href;
 }
 if(!paths.has(key)) return;
 event.respondWith((async () => {
  const cache = await caches.open(CACHE), hit = await cache.match(key);
  if(hit) return hit;
  // An evicted asset must still belong to this exact build; never mix new Wasm/JS into old HTML.
  try {
   const response = await fetch(new Request(key, {cache:'reload', mode:'same-origin', credentials:'same-origin', redirect:'error'})), file=paths.get(key);
   if(!response.ok || !response.headers.get('content-type')?.toLowerCase().includes(file.mime) || hex(await crypto.subtle.digest('SHA-256',await response.clone().arrayBuffer())) !== file.sha256) throw Error('Build unavailable');
   await cache.put(key,response.clone()); return response;
  } catch {
   if(request.mode === 'navigate') return new Response('<!doctype html><html lang="en"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Offline copy unavailable</title><h1>Reconnect to open this app</h1><p>This device has no complete offline copy. Reconnect, reload, then choose Prepare offline.</p></html>',{status:503,headers:{'Content-Type':'text/html'}});
   return Response.error();
  }
 })());
});
