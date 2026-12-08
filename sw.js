/* ==========================================================================
   geoData GPS — Service Worker (PWA Offline Shell + Auto-Updating Cache)
   Network-first for same-origin app assets so updates arrive automatically
   when online, with instant cache fallback for 100% offline boot.
   ========================================================================== */

const CACHE_NAME = 'geodata-pwa-v2';

const APP_SHELL_ASSETS = [
  './',
  './index.html',
  './ayuda.html',
  './manifest.json',
  './css/styles.css',
  './vendor/leaflet.css',
  './vendor/leaflet.js',
  './vendor/jszip.min.js',
  './vendor/exifr.umd.js',
  './vendor/piexif.min.js',
  './js/gpx.js',
  './js/routes-sanlucar.js',
  './js/routes-cadiz.js',
  './js/routes-huelva-portugal.js',
  './js/photo-exif.js',
  './js/kmz.js',
  './js/geo-services.js',
  './js/offline-tiles.js',
  './js/health.js',
  './js/charts.js',
  './js/app.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  // Only intercept same-origin app shell files; external map tiles & APIs pass through
  // (offline map tiles are managed separately in IndexedDB by offline-tiles.js)
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(req)
      .then((networkResp) => {
        if (networkResp && networkResp.status === 200 && networkResp.type === 'basic') {
          const clone = networkResp.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, clone)).catch(() => {});
        }
        return networkResp;
      })
      .catch(() =>
        caches.match(req, { ignoreSearch: true }).then((cached) => {
          if (cached) return cached;
          if (req.mode === 'navigate') {
            return caches.match('./index.html');
          }
          return Response.error();
        })
      )
  );
});
