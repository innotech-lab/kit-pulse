// Ne conserver que les ressources publiques de l'interface, jamais les données de l'API.
const CACHE_PREFIX = 'kit-pulse-pwa-';
const CACHE = `${CACHE_PREFIX}v1`;

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    // Le premier chargement peut précéder le contrôle par le service worker.
    try {
      const response = await fetch('/');
      if (response.ok && response.headers.get('content-type')?.includes('text/html')) {
        const cache = await caches.open(CACHE);
        await cache.put('/', response);
      }
    } catch { /* L'installation reste possible si le réseau vient de tomber. */ }
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter((name) => name.startsWith(CACHE_PREFIX) && name !== CACHE).map((name) => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.pathname === '/api' || url.pathname.startsWith('/api/')) return;

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE).catch(() => null);
      try {
        const response = await fetch(request);
        if (cache && response.ok && response.headers.get('content-type')?.includes('text/html')) await cache.put('/', response.clone()).catch(() => {});
        return response;
      } catch {
        return (await cache?.match('/')) ?? new Response('Connexion indisponible. Reconnectez-vous pour ouvrir KIT-Pulse.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
      }
    })());
    return;
  }

  // Les fichiers Vite portent un hash ; les modèles et icônes sont des ressources publiques.
  const hashedAsset = /^\/assets\/[^/]+-[\w-]+\.(?:js|css)$/.test(url.pathname);
  if (!hashedAsset && !url.pathname.startsWith('/models/') && !url.pathname.startsWith('/icons/') && url.pathname !== '/kithub.png') return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE).catch(() => null);
    const cached = await cache?.match(request);
    if (cached) return cached;
    const response = await fetch(request);
    // Express peut renvoyer la page HTML pour une ressource absente : ne pas la mémoriser comme fichier.
    if (cache && response.ok && !response.headers.get('content-type')?.includes('text/html')) await cache.put(request, response.clone()).catch(() => {});
    return response;
  })());
});
