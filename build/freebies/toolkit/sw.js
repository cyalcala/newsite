const CACHE_NAME="river-field-kit-14d1d0e677a0db61";
const FILES=["/freebies/toolkit/field.css","/freebies/toolkit/field.js","/freebies/toolkit/install.js","/freebies/toolkit/icon-192.png","/freebies/toolkit/icon-512.png","/freebies/toolkit/river.webp","/freebies/toolkit/","/freebies/toolkit/app.webmanifest","/freebies/toolkit/downloads/river-field-kit.txt","/freebies/toolkit/action-brief/","/freebies/toolkit/action-brief/app.webmanifest","/freebies/toolkit/downloads/action-brief.txt","/freebies/toolkit/message/","/freebies/toolkit/message/app.webmanifest","/freebies/toolkit/downloads/message.txt","/freebies/toolkit/study/","/freebies/toolkit/study/app.webmanifest","/freebies/toolkit/downloads/study.txt","/freebies/toolkit/poster/","/freebies/toolkit/poster/app.webmanifest","/freebies/toolkit/downloads/poster.txt","/freebies/toolkit/compare/","/freebies/toolkit/compare/app.webmanifest","/freebies/toolkit/downloads/compare.txt"];
'use strict';
// CACHE_NAME and FILES are inserted by the static build.
const paths=new Set(FILES);
self.addEventListener('install',event=>{
  event.waitUntil(caches.open(CACHE_NAME).then(cache=>cache.addAll(FILES.map(url=>new Request(url,{cache:'reload'})))).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    const keys=await caches.keys();
    await Promise.all(keys.filter(key=>key.startsWith('river-field-kit-') && key!==CACHE_NAME).map(key=>caches.delete(key)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch',event=>{
  const url=new URL(event.request.url);
  if(event.request.method!=='GET'||url.origin!==self.location.origin||!paths.has(url.pathname))return;
  event.respondWith((async()=>{
    const cache=await caches.open(CACHE_NAME);
    const match=await cache.match(url.pathname);
    return match||fetch(event.request);
  })());
});
