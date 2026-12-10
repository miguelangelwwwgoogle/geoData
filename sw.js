/* ==========================================================================
   geoData GPS — Service Worker (PWA Offline Shell + Anti-Stale-Cache)
   Bypasses HTTP disk cache during install & online fetches so GitHub Pages
   route/code updates arrive immediately, with instant offline cache fallback.
   ========================================================================== */

const CACHE_NAME = 'geodata-pwa-v17';

const APP_SHELL_ASSETS = [
  './',
  './index.html',
  './ayuda.html',
  './manifest.json?v=20261209-excel',
  './css/styles.css?v=20261209-excel',
  './vendor/leaflet.css',
  './vendor/leaflet.js',
  './vendor/jszip.min.js',
  './vendor/exifr.umd.js',
  './vendor/piexif.min.js',
  './js/gpx.js?v=20261209-excel',
  './js/routes-sanlucar.js?v=20261209-excel',
  './js/routes-cadiz.js?v=20261209-excel',
  './js/routes-huelva-portugal.js?v=20261209-excel',
  './js/photo-exif.js?v=20261209-excel',
  './js/kmz.js?v=20261209-excel',
  './js/geo-services.js?v=20261209-excel',
  './js/offline-tiles.js?v=20261209-excel',
  './js/health.js?v=20261209-excel',
  './js/charts.js?v=20261209-excel',
  './js/analytics.js?v=20261209-excel',
  './js/excel-export.js?v=20261209-excel',
  './js/app.js?v=20261209-excel',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) =>
        Promise.all(
          APP_SHELL_ASSETS.map((url) =>
            fetch(new Request(url, { cache: 'reload' }))
              .then((resp) => (resp && resp.ok ? cache.put(url, resp) : null))
              .catch(() => null)
          )
        )
      )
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
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(new Request(req, { cache: 'no-cache' }))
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
