'use strict';
// River Pocket for River Tools: opt-in, versioned offline cache. Registered only when the
// visitor presses "Save River Tools for offline use". Caches River's own static files and
// never caches or reads user files (user data never travels through fetch at all).
const scope = new URL(self.registration.scope);
const prefix = 'river-tools-offline-v1-';
const buildVersion = '04b8dc5979a39191421df5f78cf75593a62aeaf246f218d574ad66d58bca62fa';
const cacheName = prefix + buildVersion;
const fileManifest = new URL('offline-cache.json', scope).href;
const MAX_FILES = 600;

self.addEventListener('install', (event) => event.waitUntil((async () => {
  const response = await fetch(fileManifest, { cache: 'no-store' });
  if (!response.ok) throw new Error('Offline manifest unavailable');
  const { version, files } = await response.json();
  if (version !== buildVersion || !/^[a-f0-9]{64}$/.test(version) || !Array.isArray(files) || files.length > MAX_FILES) throw new Error('Invalid offline manifest');
  const cache = await caches.open(cacheName);
  try {
    for (let i = 0; i < files.length; i += 24) {
      await cache.addAll(files.slice(i, i + 24).map((file) => {
        const url = new URL(file, scope);
        if (url.origin !== scope.origin) throw new Error('Unexpected offline origin');
        return new Request(url, { cache: 'reload' });
      }));
    }
    await cache.put(fileManifest, new Response(version));
  } catch (error) {
    await caches.delete(cacheName);
    throw error;
  }
  await self.skipWaiting();
})()));

self.addEventListener('activate', (event) => event.waitUntil((async () => {
  for (const key of await caches.keys()) if (key.startsWith(prefix) && key !== cacheName) await caches.delete(key);
  await self.clients.claim();
})()));

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (url.origin !== scope.origin || event.request.method !== 'GET') return;
  event.respondWith((async () => {
    try { return await fetch(event.request); } catch (error) {
      const cache = await caches.open(cacheName);
      const saved = await cache.match(url, { ignoreSearch: true }) || (url.pathname.endsWith('/') ? await cache.match(new URL('index.html', url), { ignoreSearch: true }) : null);
      if (saved) return saved;
      throw error;
    }
  })());
});

self.addEventListener('message', (event) => {
  if (event.data === 'river-tools:forget') event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key.startsWith(prefix)) await caches.delete(key);
    await self.registration.unregister();
  })());
});
