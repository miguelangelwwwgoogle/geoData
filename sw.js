/* ==========================================================================
   geoData GPS — Service Worker (PWA Offline Shell + Anti-Stale-Cache)
   Bypasses HTTP disk cache during install & online fetches so GitHub Pages
   route/code updates arrive immediately, with instant offline cache fallback.
   ========================================================================== */

const CACHE_NAME = 'geodata-pwa-v173';

const APP_SHELL_ASSETS = [
  './',
  './index.html',
  './live.html',
  './ayuda.html',
  './manifest.json?v=20261210-zoomble',
  './css/styles.css?v=20261230-v2620',
  './vendor/leaflet.css',
  './vendor/leaflet.js',
  './vendor/jszip.min.js',
  './vendor/exifr.umd.js',
  './vendor/piexif.min.js',
  './js/gpx.js?v=20261230-v2401',
  './js/routes-sanlucar.js?v=20261222-v1720',
  './js/routes-cadiz.js?v=20261210-zoomble',
  './js/routes-huelva-portugal.js?v=20261210-zoomble',
  './js/routes-meta.js?v=20261230-v2401',
  './js/photo-exif.js?v=20261230-v2401',
  './js/photo-gallery.js?v=20261230-v2401',
  './js/kmz.js?v=20261210-zoomble',
  './js/geo-services.js?v=20261230-v2401',
  './js/offline-tiles.js?v=20261222-v1820',
  './js/health.js?v=20261226-v2180',
  './js/charts.js?v=20261226-v2180',
  './js/segments.js?v=20261226-v2180',
  './js/analytics.js?v=20261226-v2180',
  './js/excel-export.js?v=20261210-zoomble',
  './js/pdf-export.js?v=20261230-v2630',
  './js/gis-layers.js?v=20261230-v2401',
  './js/ai-assistant.js?v=20261230-v2401',
  './js/diary-multimedia.js?v=20261230-v2710',
  './js/diary.js?v=20261230-v2710',
  './js/drive-sync.js?v=20261230-v2401',
  './js/live-share.js?v=20261230-v2401',
  './js/app.js?v=20261230-v2710',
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
