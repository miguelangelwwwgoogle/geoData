/* ==========================================================================
   Offline Map Tiles Engine (IndexedDB + Leaflet Offline-Aware TileLayer)
   100% client-side, zero backend, works on GitHub Pages & mobile browsers.
   - Stores map tiles as Blobs in IndexedDB (geodata_offline_tiles_v1)
   - Downloads a smart corridor along the selected route (respecting user MB limit)
   - Transparently serves cached tiles when offline or online (instant load)
   ========================================================================== */

(function (global) {
  'use strict';

  const DB_NAME = 'geodata_offline_tiles_v1';
  const DB_VERSION = 1;
  const STORE_TILES = 'tiles';
  const STORE_PACKAGES = 'packages';

  const LAYER_CONFIGS = {
    osm: {
      name: 'OpenStreetMap',
      url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
      subdomains: ['a', 'b', 'c'],
      maxZoom: 19,
      avgTileKB: 18
    },
    topo: {
      name: 'Topográfico',
      url: 'https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png',
      subdomains: ['a', 'b', 'c'],
      maxZoom: 17,
      avgTileKB: 24
    },
    sat: {
      name: 'Satélite',
      url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      subdomains: [],
      maxZoom: 18,
      avgTileKB: 22
    },
    ign: {
      name: 'IGN España',
      url: 'https://www.ign.es/wmts/mapa-raster?layer=MTN&style=default&tilematrixset=GoogleMapsCompatible&Service=WMTS&Request=GetTile&Version=1.0.0&Format=image%2Fjpeg&TileMatrix={z}&TileCol={x}&TileRow={y}',
      subdomains: [],
      maxZoom: 17,
      avgTileKB: 28
    },
    catastro: {
      name: 'Catastro / Límites',
      url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
      subdomains: ['a', 'b', 'c'],
      maxZoom: 19,
      avgTileKB: 18
    },
    trails: {
      name: 'Senderos (WMT)',
      url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
      subdomains: ['a', 'b', 'c'],
      maxZoom: 19,
      avgTileKB: 18
    }
  };

  let dbPromise = null;

  function openDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        return reject(new Error('IndexedDB no disponible en este navegador.'));
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(STORE_TILES)) {
          db.createObjectStore(STORE_TILES, { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains(STORE_PACKAGES)) {
          db.createObjectStore(STORE_PACKAGES, { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('Error abriendo IndexedDB'));
    });
    return dbPromise;
  }

  function tileKey(layerKey, z, x, y) {
    return `${layerKey}/${z}/${x}/${y}`;
  }

  function packageKey(routeId, layerKey) {
    return `${routeId}::${layerKey}`;
  }

  async function getTile(layerKey, z, x, y) {
    try {
      const db = await openDB();
      return await new Promise((resolve) => {
        const tx = db.transaction(STORE_TILES, 'readonly');
        const req = tx.objectStore(STORE_TILES).get(tileKey(layerKey, z, x, y));
        req.onsuccess = () => resolve(req.result ? req.result.blob : null);
        req.onerror = () => resolve(null);
      });
    } catch {
      return null;
    }
  }

  async function putTile(layerKey, z, x, y, blob) {
    const db = await openDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_TILES, 'readwrite');
      tx.objectStore(STORE_TILES).put({
        key: tileKey(layerKey, z, x, y),
        layerKey,
        z,
        x,
        y,
        size: blob.size || 0,
        blob,
        savedAt: Date.now()
      });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async function savePackage(pkg) {
    const db = await openDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_PACKAGES, 'readwrite');
      tx.objectStore(STORE_PACKAGES).put(pkg);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async function getPackage(routeId, layerKey) {
    try {
      const db = await openDB();
      return await new Promise((resolve) => {
        const tx = db.transaction(STORE_PACKAGES, 'readonly');
        const req = tx.objectStore(STORE_PACKAGES).get(packageKey(routeId, layerKey));
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      });
    } catch {
      return null;
    }
  }

  async function getAllPackages() {
    try {
      const db = await openDB();
      return await new Promise((resolve) => {
        const tx = db.transaction(STORE_PACKAGES, 'readonly');
        const req = tx.objectStore(STORE_PACKAGES).getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => resolve([]);
      });
    } catch {
      return [];
    }
  }

  async function getStorageStats() {
    try {
      const db = await openDB();
      const [packages, tileStats] = await Promise.all([
        getAllPackages(),
        new Promise((resolve) => {
          let totalBytes = 0;
          let tileCount = 0;
          const tx = db.transaction(STORE_TILES, 'readonly');
          const cursorReq = tx.objectStore(STORE_TILES).openCursor();
          cursorReq.onsuccess = (e) => {
            const cursor = e.target.result;
            if (cursor) {
              tileCount++;
              totalBytes += cursor.value.size || (cursor.value.blob ? cursor.value.blob.size : 0);
              cursor.continue();
            } else {
              resolve({ totalBytes, tileCount });
            }
          };
          cursorReq.onerror = () => resolve({ totalBytes: 0, tileCount: 0 });
        })
      ]);
      return {
        totalBytes: tileStats.totalBytes,
        totalMB: tileStats.totalBytes / (1024 * 1024),
        tileCount: tileStats.tileCount,
        packages: packages.sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0))
      };
    } catch {
      return { totalBytes: 0, totalMB: 0, tileCount: 0, packages: [] };
    }
  }

  async function deletePackage(pkgKey) {
    const db = await openDB();
    const allPkgs = await getAllPackages();
    const target = allPkgs.find((p) => p.key === pkgKey);
    if (!target) return;

    // Collect tile keys still referenced by OTHER packages so shared tiles aren't removed
    const keepKeys = new Set();
    for (const p of allPkgs) {
      if (p.key === pkgKey) continue;
      for (const tk of p.tileKeys || []) keepKeys.add(tk);
    }
    const keysToDelete = (target.tileKeys || []).filter((tk) => !keepKeys.has(tk));

    await new Promise((resolve, reject) => {
      const tx = db.transaction([STORE_PACKAGES, STORE_TILES], 'readwrite');
      tx.objectStore(STORE_PACKAGES).delete(pkgKey);
      const tStore = tx.objectStore(STORE_TILES);
      for (const tk of keysToDelete) tStore.delete(tk);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async function clearAll() {
    const db = await openDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction([STORE_PACKAGES, STORE_TILES], 'readwrite');
      tx.objectStore(STORE_PACKAGES).clear();
      tx.objectStore(STORE_TILES).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  // Slippy map tile math (WGS84 -> XYZ)
  function lonLatToTile(lon, lat, z) {
    const n = Math.pow(2, z);
    const x = Math.floor(((lon + 180) / 360) * n);
    const latRad = (lat * Math.PI) / 180;
    const y = Math.floor(((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n);
    return {
      x: Math.max(0, Math.min(n - 1, x)),
      y: Math.max(0, Math.min(n - 1, y))
    };
  }

  /**
   * Compute unique XYZ tiles along a route corridor (much tighter than full bounding box).
   */
  function computeRouteTiles(track, minZoom = 12, maxZoom = 15, bufferMeters = 500) {
    if (!Array.isArray(track) || track.length === 0) return [];
    const seen = new Set();
    const tiles = [];

    // Sample track so long segments don't skip intermediate tiles (~200 m spacing)
    const sampled = [];
    for (let i = 0; i < track.length; i++) {
      const cur = track[i];
      sampled.push(cur);
      if (i < track.length - 1) {
        const nxt = track[i + 1];
        const dLat = (nxt.lat - cur.lat) * 111320;
        const dLon = (nxt.lon - cur.lon) * 111320 * Math.cos((cur.lat * Math.PI) / 180);
        const segM = Math.hypot(dLat, dLon);
        if (segM > 220) {
          const steps = Math.ceil(segM / 200);
          for (let s = 1; s < steps; s++) {
            const f = s / steps;
            sampled.push({
              lat: cur.lat + (nxt.lat - cur.lat) * f,
              lon: cur.lon + (nxt.lon - cur.lon) * f
            });
          }
        }
      }
    }

    const dLatDeg = bufferMeters / 111320;

    for (let z = minZoom; z <= maxZoom; z++) {
      for (let i = 0; i < sampled.length; i++) {
        const p = sampled[i];
        const dLonDeg = bufferMeters / (111320 * Math.max(0.2, Math.cos((p.lat * Math.PI) / 180)));
        const tMin = lonLatToTile(p.lon - dLonDeg, p.lat + dLatDeg, z);
        const tMax = lonLatToTile(p.lon + dLonDeg, p.lat - dLatDeg, z);
        for (let x = tMin.x; x <= tMax.x; x++) {
          for (let y = tMin.y; y <= tMax.y; y++) {
            const k = `${z}/${x}/${y}`;
            if (!seen.has(k)) {
              seen.add(k);
              tiles.push({ z, x, y });
            }
          }
        }
      }
    }
    return tiles;
  }

  function resolveTileUrl(layerKey, z, x, y) {
    const cfg = LAYER_CONFIGS[layerKey] || LAYER_CONFIGS.osm;
    const sub = cfg.subdomains && cfg.subdomains.length ? cfg.subdomains[(x + y) % cfg.subdomains.length] : '';
    return cfg.url
      .replace('{s}', sub)
      .replace('{z}', String(z))
      .replace('{x}', String(x))
      .replace('{y}', String(y));
  }

  function estimateDownloadMB(track, layerKey, minZoom, maxZoom, bufferMeters) {
    const cfg = LAYER_CONFIGS[layerKey] || LAYER_CONFIGS.osm;
    const tiles = computeRouteTiles(track, minZoom, Math.min(maxZoom, cfg.maxZoom), bufferMeters);
    return {
      tileCount: tiles.length,
      estimatedMB: (tiles.length * cfg.avgTileKB) / 1024
    };
  }

  /**
   * Download all tiles along a route corridor into IndexedDB while honoring maxTotalMB budget.
   */
  async function downloadRouteTiles({
    route,
    layerKey = 'osm',
    minZoom = 12,
    maxZoom = 15,
    bufferMeters = 500,
    maxTotalMB = 100,
    onProgress = null,
    signal = null
  }) {
    const cfg = LAYER_CONFIGS[layerKey] || LAYER_CONFIGS.osm;
    const effMaxZoom = Math.min(maxZoom, cfg.maxZoom);
    const tiles = computeRouteTiles(route.track, minZoom, effMaxZoom, bufferMeters);
    if (tiles.length === 0) {
      throw new Error('La ruta no tiene trazado válido para descargar.');
    }

    const statsBefore = await getStorageStats();
    const maxTotalBytes = Math.max(5, Number(maxTotalMB) || 100) * 1024 * 1024;
    let currentTotalBytes = statsBefore.totalBytes;

    let done = 0;
    let downloadedNew = 0;
    let cachedHits = 0;
    let failed = 0;
    let pkgBytes = 0;
    let hitLimit = false;
    const savedTileKeys = [];

    const CONCURRENCY = 4;
    let cursor = 0;

    async function worker() {
      while (cursor < tiles.length) {
        if (signal && signal.aborted) return;
        if (hitLimit) return;
        const idx = cursor++;
        const t = tiles[idx];
        const tk = tileKey(layerKey, t.z, t.x, t.y);

        // Check if already cached
        const existing = await getTile(layerKey, t.z, t.x, t.y);
        if (existing) {
          cachedHits++;
          pkgBytes += existing.size || 0;
          savedTileKeys.push(tk);
          done++;
          if (onProgress) onProgress({ done, total: tiles.length, pkgBytes, downloadedNew, cachedHits, failed });
          continue;
        }

        if (currentTotalBytes >= maxTotalBytes) {
          hitLimit = true;
          return;
        }

        const url = resolveTileUrl(layerKey, t.z, t.x, t.y);
        try {
          const resp = await fetch(url, { mode: 'cors', signal });
          if (!resp.ok) throw new Error('HTTP ' + resp.status);
          const blob = await resp.blob();
          if (currentTotalBytes + blob.size > maxTotalBytes) {
            hitLimit = true;
            return;
          }
          await putTile(layerKey, t.z, t.x, t.y, blob);
          currentTotalBytes += blob.size;
          pkgBytes += blob.size;
          downloadedNew++;
          savedTileKeys.push(tk);
        } catch (err) {
          if (err && err.name === 'AbortError') return;
          failed++;
        }
        done++;
        if (onProgress) onProgress({ done, total: tiles.length, pkgBytes, downloadedNew, cachedHits, failed });
      }
    }

    await Promise.all(Array.from({ length: CONCURRENCY }, worker));

    const aborted = Boolean(signal && signal.aborted);
    if (savedTileKeys.length > 0) {
      await savePackage({
        key: packageKey(route.id, layerKey),
        routeId: route.id,
        routeName: route.name,
        layerKey,
        layerName: cfg.name,
        minZoom,
        maxZoom: effMaxZoom,
        bufferMeters,
        tileCount: savedTileKeys.length,
        totalPlanned: tiles.length,
        bytes: pkgBytes,
        tileKeys: savedTileKeys,
        partial: hitLimit || aborted || failed > 0,
        savedAt: Date.now()
      });
    }

    return {
      savedCount: savedTileKeys.length,
      totalPlanned: tiles.length,
      downloadedNew,
      cachedHits,
      failed,
      bytes: pkgBytes,
      hitLimit,
      aborted
    };
  }

  const MAX_MEM_TILES = 160;
  const memTileCache = new Map(); // tileKey -> objectUrl

  function getMemTileUrl(tk) {
    const url = memTileCache.get(tk);
    if (!url) return null;
    memTileCache.delete(tk);
    memTileCache.set(tk, url);
    return url;
  }

  function setMemTileUrl(tk, url) {
    if (memTileCache.has(tk)) {
      memTileCache.delete(tk);
    }
    memTileCache.set(tk, url);
    while (memTileCache.size > MAX_MEM_TILES) {
      const oldestKey = memTileCache.keys().next().value;
      const oldestUrl = memTileCache.get(oldestKey);
      memTileCache.delete(oldestKey);
      if (oldestUrl) {
        try { URL.revokeObjectURL(oldestUrl); } catch (_) {}
      }
    }
  }

  function clearMemTileCache() {
    for (const url of memTileCache.values()) {
      try { URL.revokeObjectURL(url); } catch (_) {}
    }
    memTileCache.clear();
  }

  /**
   * Create a Leaflet TileLayer that serves from LRU memory cache, then IndexedDB, falling back to network.
   */
  function createOfflineAwareLayer(L, layerKey, extraOptions = {}) {
    const cfg = LAYER_CONFIGS[layerKey] || LAYER_CONFIGS.osm;
    const OfflineLayer = L.TileLayer.extend({
      createTile: function (coords, done) {
        const tile = document.createElement('img');
        tile.alt = '';
        tile.setAttribute('role', 'presentation');
        if (this.options.crossOrigin || this.options.crossOrigin === '') {
          tile.crossOrigin = this.options.crossOrigin === true ? '' : this.options.crossOrigin;
        }
        const netUrl = this.getTileUrl(coords);
        const tk = tileKey(layerKey, coords.z, coords.x, coords.y);
        const cachedMem = getMemTileUrl(tk);

        tile.onload = () => done(null, tile);
        tile.onerror = () => {
          if (cachedMem && tile.src === cachedMem) {
            memTileCache.delete(tk);
            try { URL.revokeObjectURL(cachedMem); } catch (_) {}
            tile.src = netUrl;
            return;
          }
          done(new Error('Tile load error'), tile);
        };

        if (cachedMem) {
          tile.src = cachedMem;
          return tile;
        }

        getTile(layerKey, coords.z, coords.x, coords.y)
          .then((blob) => {
            if (blob) {
              const objUrl = URL.createObjectURL(blob);
              setMemTileUrl(tk, objUrl);
              tile.src = objUrl;
            } else {
              tile.src = netUrl;
            }
          })
          .catch(() => {
            tile.src = netUrl;
          });

        return tile;
      }
    });

    return new OfflineLayer(cfg.url, {
      maxZoom: cfg.maxZoom,
      crossOrigin: 'anonymous',
      ...extraOptions
    });
  }

  global.OfflineTilesEngine = {
    LAYER_CONFIGS,
    getTile,
    getPackage,
    getAllPackages,
    getStorageStats,
    deletePackage,
    clearAll,
    computeRouteTiles,
    estimateDownloadMB,
    downloadRouteTiles,
    createOfflineAwareLayer,
    clearMemTileCache
  };
})(window);
