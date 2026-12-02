const CACHE_NAME = 'sciquiz-cache-v1.6.0';
const SYNC_STATUS_URL = new URL('./sync-status', self.registration.scope).href;

const PRECACHE_ASSETS = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './quiz-rules.js',
  './release.json',
  './diagrams/electric-field.png',
  './diagrams/pea-cross.png',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png',
  './quizzes/index.json',
  './quizzes/units.json',
  './quizzes/physics.json',
  './quizzes/genetics.json',
  './quizzes/schema.json'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      console.log('[ServiceWorker] Pre-caching offline assets');
      return cache.addAll(PRECACHE_ASSETS.map(path => new Request(path, {cache: 'reload'})))
        .then(() => recordSync(cache));
    }).then(() => self.skipWaiting())
  );
});

async function recordSync(cache) {
  await cache.put(SYNC_STATUS_URL, new Response(JSON.stringify({lastSyncedAt: new Date().toISOString()}), {
    headers: {'Content-Type': 'application/json'}
  }));
}

async function syncStatus(syncOnline) {
  const cache = await caches.open(CACHE_NAME);
  const previous = await cache.match(SYNC_STATUS_URL);
  const status = previous ? await previous.json() : {};
  const cachedAssets = await Promise.all(PRECACHE_ASSETS.map(path => cache.match(path)));
  status.offlineReady = cachedAssets.every(Boolean);
  status.synced = false;
  if (!syncOnline) return status;
  try {
    // This fetch runs in the worker, bypassing our cache-first fetch handler.
    const url = new URL('./release.json', self.registration.scope);
    url.searchParams.set('sync', Date.now());
    const response = await fetch(url, {cache: 'no-store'});
    if (!response.ok) return status;
    const remote = await response.json();
    const installedResponse = await cache.match('./release.json');
    if (!installedResponse) return status;
    const installed = await installedResponse.json();
    if (remote.version !== installed.version || remote.updatedAt !== installed.updatedAt) {
      status.updateAvailable = true;
      return status;
    }
    if (!status.offlineReady) {
      await cache.addAll(PRECACHE_ASSETS.map(path => new Request(path, {cache: 'reload'})));
    }
    await recordSync(cache);
    const saved = await cache.match(SYNC_STATUS_URL);
    return {...await saved.json(), offlineReady: true, synced: true};
  } catch { return status; }
}

self.addEventListener('message', event => {
  if (!['GET_SYNC_STATUS', 'SYNC_ONLINE'].includes(event.data?.type) || !event.ports[0]) return;
  event.waitUntil(syncStatus(event.data.type === 'SYNC_ONLINE').then(status => event.ports[0].postMessage(status))
    .catch(() => event.ports[0].postMessage({offlineReady: false, synced: false})));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((name) => {
          if (name.startsWith('sciquiz-cache-') && name !== CACHE_NAME) {
            console.log('[ServiceWorker] Removing old cache:', name);
            return caches.delete(name);
          }
        })
      );
    }).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  // Only handle GET requests
  if (event.request.method !== 'GET') return;

  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      if (cachedResponse) {
        // Return cached asset immediately
        return cachedResponse;
      }

      // If not in cache, fetch from network and dynamically cache
      return fetch(event.request).then((networkResponse) => {
        if (!networkResponse || networkResponse.status !== 200 || networkResponse.type !== 'basic') {
          return networkResponse;
        }

        const responseToCache = networkResponse.clone();
        caches.open(CACHE_NAME).then((cache) => {
          cache.put(event.request, responseToCache);
        });

        return networkResponse;
      }).catch(() => {
        // Offline fallback for navigation requests
        if (event.request.mode === 'navigate') {
          return caches.match('./index.html');
        }
      });
    })
  );
});
