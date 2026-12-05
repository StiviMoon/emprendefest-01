// Service worker: guarda la app para que abra aunque la señal falle en la feria.
// Cambia VERSION cada vez que publiques una versión nueva.
const VERSION = 'feria-guabinas-29';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())
));
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === location.origin && url.pathname.includes('/api/')) return;   // votos y contadores: siempre en vivo
  if (req.mode === 'navigate') {                       // la página: primero internet, si no hay, la copia guardada
    if (/\/estadisticas(\.html)?$/.test(url.pathname)) return;   // la de organizadores no se guarda ni reemplaza la del mapa
    e.respondWith(fetch(req).then(r => { const c = r.clone(); caches.open(VERSION).then(x => x.put('./', c)); return r; })
      .catch(() => caches.match('./')));
    return;
  }
  if (url.origin === location.origin || /fonts\.(googleapis|gstatic)\.com$/.test(url.host)) {   // archivos: primero la copia guardada
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(r => {
      if (r.ok || r.type === 'opaque') { const c = r.clone(); caches.open(VERSION).then(x => x.put(req, c)); }
      return r;
    })));
  }
});
