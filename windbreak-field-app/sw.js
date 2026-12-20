// Keeps the app opening with no signal. Data sync is handled by the app itself.
const V='wb-field-v2';
const SHELL=['./','index.html','config.js','manifest.webmanifest','sample.json','icons/icon-192.png','icons/icon-512.png','icons/apple-touch-icon.png',
 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.js'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(V).then(c=>Promise.all(SHELL.map(u=>c.add(u).catch(()=>{})))));self.skipWaiting()});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==V).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET')return;
 const own=u.origin===location.origin,lib=u.hostname==='cdn.jsdelivr.net'||/fonts\.(googleapis|gstatic)\.com$/.test(u.hostname);if(!own&&!lib)return;
 if(own&&(e.request.mode==='navigate'||/(index\.html|config\.js)$/.test(u.pathname))){
  e.respondWith(fetch(e.request).then(r=>{const c=r.clone();caches.open(V).then(x=>x.put(e.request,c));return r}).catch(()=>caches.match(e.request).then(r=>r||caches.match('index.html'))));return}
 e.respondWith(caches.match(e.request).then(r=>r||fetch(e.request).then(n=>{if(n.ok||n.type==='opaque'){const c=n.clone();caches.open(V).then(x=>x.put(e.request,c))}return n})))});
