'use strict';
const scope = new URL(self.registration.scope);
const prefix = 'river-flow-offline-v1-';
const buildVersion = '9923adb1aac7ef14b854e85ddcd830bbffc4fd4579b87825e03d254c10963c9e';
const cacheName = prefix + buildVersion;
const fileManifest = new URL('offline-cache.json', scope).href;
self.addEventListener('install', (event) => event.waitUntil((async () => {
  const response = await fetch(fileManifest, { cache: 'no-store' });
  if (!response.ok) throw new Error('Offline manifest unavailable');
  const {version, files} = await response.json();
  if (version !== buildVersion || !/^[a-f0-9]{64}$/.test(version) || !Array.isArray(files) || files.length > 100) throw new Error('Invalid offline manifest');
  const name = prefix + version;
  const cache = await caches.open(name);
  try {
    await cache.addAll(files.map((file) => {
      const url = new URL(file, scope);
      if (url.origin !== scope.origin) throw new Error('Unexpected offline origin');
      return new Request(url, {cache:'reload'});
    }));
    await cache.put(fileManifest, new Response(version));
  } catch (error) {
    if (!(await cache.match(fileManifest))) await caches.delete(name);
    throw error;
  }
  await self.skipWaiting();
})()));
self.addEventListener('activate', (event) => event.waitUntil((async () => {
  for (const key of await caches.keys()) {
    if (key.startsWith(prefix) && key !== cacheName) await caches.delete(key);
  }
  await self.clients.claim();
})()));
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== scope.origin || event.request.method !== 'GET') return;
  event.respondWith((async () => {
    try { return await fetch(event.request); } catch (error) {
      if (url.pathname === scope.pathname || url.pathname === scope.pathname.slice(0,-1)) url.pathname = scope.pathname + 'index.html';
      const cache = await caches.open(cacheName);
      const saved = await cache.match(url, { ignoreSearch:true });
      if (saved) return saved;
      throw error;
    }
  })());
});
