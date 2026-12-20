/* Service worker : met l'app en cache pour qu'elle marche sans réseau. Change VERSION à chaque mise à jour. */
const VERSION='agoge-v2';
const FILES=['./','index.html','css/app.css','js/app.js','js/program.js','manifest.webmanifest','fonts/fonts.css',
 'icons/icon.svg','icons/icon-192.png','icons/icon-512.png','icons/apple-touch-icon.png',
 'fonts/Barlow-latin-17ef8a.woff2','fonts/Barlow-latin-7abf44.woff2','fonts/Barlow-latin-acf24d.woff2','fonts/BarlowCondensed-latin-07c3c7.woff2','fonts/BarlowCondensed-latin-9eab88.woff2','fonts/BarlowCondensed-latin-eb4f37.woff2','fonts/Cinzel-latin-30d2fd.woff2','fonts/ReemKufi-arabic-0a500c.woff2'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(VERSION).then(c=>c.addAll(FILES)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==VERSION).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET')return;
  const url=new URL(e.request.url);if(url.origin!==location.origin)return;
  // Cache d'abord (instantané, même sans réseau), mise à jour en arrière-plan pour le prochain lancement.
  e.respondWith(caches.open(VERSION).then(c=>c.match(e.request,{ignoreSearch:true}).then(hit=>{
    const net=fetch(e.request).then(r=>{if(r.ok)c.put(e.request,r.clone());return r}).catch(()=>null);
    if(hit){e.waitUntil(net);return hit}
    return net.then(r=>r||c.match('index.html'));
  })));
});
