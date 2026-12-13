const version='whysteps-shell-20261213-14';
const files=['./','index.html','manifest.webmanifest','icon-180.png','icon-192.png','icon-512.png','styles.css','campus.css','live.css','studio.js','live.js','send.js','app.js','campus.js','characters.js','hq3d.js','campus3d.js','vendor/three/r187/three.core.js','vendor/three/r187/three.module.js'];
const allowed=new Set(files.map(f=>new URL(f,self.registration.scope).href));
self.addEventListener('install',e=>e.waitUntil((async()=>{
 const cache=await caches.open(version);
 await cache.addAll(files.map(f=>new Request(f,{cache:'reload'})));
 await self.skipWaiting();
})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 for(const name of await caches.keys())if(name.startsWith('whysteps-shell-')&&name!==version)await caches.delete(name);
 await self.clients.claim();
})()));
self.addEventListener('fetch',e=>{
 const request=e.request;
 if(request.method!=='GET'||request.headers.has('Authorization'))return;
 const url=new URL(request.url);
 if(request.mode==='navigate')url.search='';
 if(!allowed.has(url.href))return;
 e.respondWith((async()=>await (await caches.open(version)).match(url.href)||fetch(request))());
});
self.addEventListener('message',event=>{
 if(event.data==='check-office')event.ports[0]?.postMessage('office-ready');
});
