// Keeps the whole app on the phone so it opens instantly, with or without signal.
// Newer files are downloaded as one complete set in the background, and only used once every file is in. Old and new are never mixed.
const FILES = ['./', 'app.css', 'config.js', 'setup.sql', 'manifest.webmanifest', 'vendor/supabase.js', 'data/pricebook.json', 'data/practice.json', 'data/notes.json', 'fonts/host.woff2', 'fonts/host-ext.woff2', 'fonts/doto.woff2', 'icons/icon.svg', 'icons/icon-192.png', 'icons/apple-touch-icon.png',
  ...['app', 'ask', 'book', 'bring', 'command', 'disk', 'hvac', 'loadcalc', 'mark', 'me', 'merge', 'newjob', 'photos', 'pics', 'plate', 'practice', 'rules', 'search', 'store', 'sync', 'texts', 'ui', 'util', 'view', 'screens/expert', 'screens/job', 'screens/jobs', 'screens/load', 'screens/money', 'screens/paper', 'screens/people', 'screens/prices', 'screens/setup', 'screens/shop', 'screens/show', 'screens/start', 'screens/time', 'screens/today', 'screens/tools'].map((f) => `js/${f}.js`)];
const META = 'vane-meta', full = (f) => new URL(f, self.registration.scope).href;
const current = async () => { const r = await (await caches.open(META)).match(full('current')); return r ? r.text() : ''; };
const same = (a, b) => { if (a.byteLength !== b.byteLength) return false; const x = new Uint8Array(a), y = new Uint8Array(b); for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return false; return true; };
let working = null, last = 0;
/** Downloads a complete set. Returns true if anything was different from the set in use. */
function update() { return (working ||= (async () => {
  last = Date.now(); const cur = await current(), old = cur ? await caches.open(cur) : null, name = `vane-set-${last}`, next = await caches.open(name); let changed = !old;
  try { await Promise.all(FILES.map(async (f) => { const r = await fetch(new Request(full(f), { cache: 'no-cache' })); if (!r.ok) throw new Error(f); const o = await old?.match(full(f)); if (!o || !same(await o.arrayBuffer(), await r.clone().arrayBuffer())) changed = true; await next.put(full(f), r); })); } catch (e) { await caches.delete(name); if (!old) throw e; return false; }
  if (!changed) { await caches.delete(name); return false; }
  await (await caches.open(META)).put(full('current'), new Response(name)); for (const k of await caches.keys()) if (k.startsWith('vane-set-') && k !== name) await caches.delete(k); return !!old;
})().finally(() => { working = null; })); }
self.addEventListener('install', (e) => { e.waitUntil(update().then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(self.clients.claim()); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || !u.href.startsWith(self.registration.scope)) return; const page = e.request.mode === 'navigate'; u.search = ''; u.hash = '';
  e.respondWith((async () => { const cur = await current(), hit = cur && await (await caches.open(cur)).match(page ? full('./') : u.href); return hit || fetch(e.request); })());
  if (page && Date.now() - last > 60000) e.waitUntil(update().then(async (is) => { if (is) for (const c of await self.clients.matchAll({ type: 'window' })) c.postMessage('new'); }).catch(() => {}));
});
