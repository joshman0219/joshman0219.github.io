/* Opens the app from its saved copy at once, then checks for a newer one in the background. */
const C = 'weather-v101';
const SHELL = ['./', 'airport-icon.png', 'airport-icon-180.png', 'place-home.jpg', 'place-sky.jpg', 'place-memphis.jpg', 'memphis/', 'memphis/world.js?v=101', 'world.js?v=101', 'extras.js?v=101', 'plus.js?v=101', 'live.js?v=101', 'football.js?v=101', 'sky.js?v=101', 'sky.json?v=101', 'vendor/three.module.min.js', 'vendor/RoundedBoxGeometry.js', 'vendor/BufferGeometryUtils.js', 'vendor/leaflet.js', 'vendor/leaflet.css'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(C).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('weather') && k !== C).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.pathname.endsWith('/sw.js') || u.pathname.startsWith('/Big-Sky/')) return; /* Big Sky keeps its own saved copy */
  if (u.origin === location.origin) {
    const page = e.request.mode === 'navigate'; const mem = u.pathname === '/memphis/'; if (page && !mem && !['/', '/index.html'].includes(u.pathname)) return;
    const key = mem ? 'memphis/' : page ? './' : e.request;
    e.respondWith(caches.open(C).then(async (c) => {
      const old = await c.match(key);
      const fresh = fetch(mem ? 'memphis/' : page ? './' : e.request, { cache: 'no-cache' }).then(async (r) => {
        if (r.ok) {
          if (page && !mem && old) { const [a, b] = await Promise.all([old.clone().text(), r.clone().text()]); if (a !== b) (await self.clients.matchAll()).forEach((w) => w.postMessage('new-version')); }
          await c.put(key, r.clone());
        }
        return r;
      });
      if (old) { e.waitUntil(fresh.catch(() => {})); return old; }
      return fresh;
    }));
  } else if (u.host === 'fonts.googleapis.com' || u.host === 'fonts.gstatic.com') {
    e.respondWith(caches.open(C).then(async (c) => { const old = await c.match(e.request); if (old) return old; const r = await fetch(e.request); if (r.ok || r.type === 'opaque') c.put(e.request, r.clone()); return r; }));
  }
});
