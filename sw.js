const CACHE_NAME = 'drivestream-v34';
const ASSETS = [
  './',
  './index.html',
  './manifest.json',
  // CSS — modular files
  './css/tokens.css',
  './css/layout.css',
  './css/components.css',
  './css/queue.css',
  './css/mobile.css',
  './css/sidebar.css',
  './css/player.css',
  './css/library.css',
  // JS modules
  './js/app.js',
  './js/router.js',
  './js/ui/modals.js',
  './js/ui/player-bar.js',
  './js/ui/queue.js',
  './js/settings.js',
  './js/mobile-nav.js',
  './js/views-home.js',
  './js/views-library.js',
  './js/views-collections.js',
  './js/library.js',
  './js/player.js',
  './js/auth.js',
  './js/db.js',
  './js/import.js',
  './js/upload.js',
  './js/sync.js',
  './js/config.js',
  './js/folder.js',
  './js/tint.js',
  './js/lyrics.js',
  './js/utils.js'
];

// ─── Install: cache all app shell assets ────────────────────────
self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(ASSETS))
  );
  // Activate immediately — don't wait for old tabs to close
  self.skipWaiting();
});

// ─── Activate: delete stale caches ──────────────────────────────
self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys =>
      Promise.all(
        keys
          .filter(key => key !== CACHE_NAME && key !== 'ds-audio-cache')
          .map(key => caches.delete(key))
      )
    )
  );
  // Take control of all open clients immediately
  self.clients.claim();
});

// ─── Fetch: network-first for HTML, stale-while-revalidate for assets ─
self.addEventListener('fetch', e => {
  if (!e.request.url.startsWith(self.location.origin)) return;

  // Always fetch index.html fresh so new deployments are picked up
  if (e.request.mode === 'navigate') {
    e.respondWith(
      fetch(e.request)
        .then(res => {
          const clone = res.clone();
          caches.open(CACHE_NAME).then(c => c.put(e.request, clone));
          return res;
        })
        .catch(() => caches.match('./index.html'))
    );
    return;
  }

  // Stale-while-revalidate for JS/CSS assets
  e.respondWith(
    caches.match(e.request).then(cachedRes => {
      const fetchPromise = fetch(e.request).then(networkRes => {
        caches.open(CACHE_NAME).then(cache => cache.put(e.request, networkRes.clone()));
        return networkRes;
      }).catch(() => {});
      return cachedRes || fetchPromise;
    })
  );
});

// ─── Message: force update from app ─────────────────────────────
self.addEventListener('message', e => {
  if (e.data === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});
