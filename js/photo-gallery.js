/* ==========================================================================
   Photo Gallery Map Engine (IndexedDB Thumbnail DB + Zoom Clustering)
   - Builds a lightweight local DB of geotagged photos (pin 48px + preview 420px)
   - Supports Android MediaStore native scanner & Web folder/file picker
   - Clusters dense photos dynamically by screen pixels at current zoom
   ========================================================================== */

(function (global) {
  'use strict';

  const DB_NAME = 'geoDataPhotoGalleryDB';
  const DB_VERSION = 1;
  const STORE_NAME = 'photos';

  let dbPromise = null;

  function openDb() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve, reject) => {
      if (!global.indexedDB) {
        reject(new Error('IndexedDB no soportado en este navegador.'));
        return;
      }
      const req = global.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
          store.createIndex('dateIso', 'dateIso', { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('No se pudo abrir la BD de galería.'));
    });
    return dbPromise;
  }

  async function getAllPhotos() {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve(Array.isArray(req.result) ? req.result : []);
      req.onerror = () => reject(req.error);
    });
  }

  async function countPhotos() {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).count();
      req.onsuccess = () => resolve(req.result || 0);
      req.onerror = () => reject(req.error);
    });
  }

  async function putPhotosBatch(items) {
    if (!items || !items.length) return 0;
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      for (const it of items) {
        if (it && it.id && Number.isFinite(it.lat) && Number.isFinite(it.lon)) {
          store.put(it);
        }
      }
      tx.oncomplete = () => resolve(items.length);
      tx.onerror = () => reject(tx.error);
    });
  }

  async function clearAllPhotos() {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  function resizeImageFile(file, maxDim, quality, maxChars = 0) {
    return new Promise((resolve) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        try {
          const longest = Math.max(img.width || 1, img.height || 1);
          const encodeAt = (dim, q) => {
            const ratio = Math.min(1, dim / longest);
            const w = Math.max(16, Math.round((img.width || dim) * ratio));
            const h = Math.max(16, Math.round((img.height || dim) * ratio));
            const canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0, w, h);
            return canvas.toDataURL('image/jpeg', q);
          };
          let dataUrl = encodeAt(maxDim, quality);
          if (maxChars > 0 && dataUrl.length > maxChars) {
            const steps = [
              [maxDim, Math.min(quality, 0.52)],
              [maxDim, 0.44],
              [Math.min(maxDim, 280), 0.48],
              [Math.min(maxDim, 240), 0.42]
            ];
            for (const [d, q] of steps) {
              const cand = encodeAt(d, q);
              if (cand.length < dataUrl.length) dataUrl = cand;
              if (dataUrl.length <= maxChars) break;
            }
          }
          URL.revokeObjectURL(url);
          resolve(dataUrl);
        } catch (_) {
          URL.revokeObjectURL(url);
          resolve(null);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        resolve(null);
      };
      img.src = url;
    });
  }

  function formatShortDate(isoOrMs) {
    try {
      const d = new Date(isoOrMs);
      if (isNaN(d.getTime())) return '';
      return `${d.toLocaleDateString('es-ES')} ${d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })}`;
    } catch (_) {
      return '';
    }
  }

  function cleanPlaceText(raw) {
    if (!raw) return '';
    const s = String(raw)
      .replace(/^(ASCII|UNICODE|JIS)\u0000*/i, '')
      .replace(/\u0000+/g, ' ')
      .replace(/[\r\n\t]+/g, ' ')
      .replace(/\s{2,}/g, ' ')
      .trim();
    if (s.length < 3 || s.length > 150) return '';
    const low = s.toLowerCase();
    if (['default', 'none', 'null', 'unknown', 'hdr', 'burst', 'panorama', 'portrait', 'selfie', 'bokeh', 'samsung', 'android', 'dcim', 'camera', 'whatsapp'].includes(low)) return '';
    if (/^(img|dsc|pxl|vid|mvimg|screenshot|photo|image|samsung|olympus|canon|nikon|sony|xiaomi|huawei|shot on|taken with|captured by|exif|xmp|https?:\/\/|www\.)/i.test(s)) return '';
    if (/^[0-9_\-.:/\s]+$/.test(s)) return '';
    if (!/[A-Za-zÀ-ÿ]{2,}/.test(s)) return '';
    return s;
  }

  function extractPlaceFromTags(tags) {
    if (!tags || typeof tags !== 'object') return '';
    const subloc = cleanPlaceText(tags.Location || tags.Sublocation || tags['Iptc4xmpCore:Location'] || tags['Iptc4xmpExt:Sublocation']);
    const city = cleanPlaceText(tags.City || tags['photoshop:City'] || tags['Iptc4xmpExt:City']);
    const state = cleanPlaceText(tags.State || tags.ProvinceState || tags['photoshop:State'] || tags['Iptc4xmpExt:ProvinceState']);
    const country = cleanPlaceText(tags.Country || tags.CountryName || tags['photoshop:Country'] || tags['Iptc4xmpExt:CountryName']);
    const structured = [];
    for (const part of [subloc, city, state, country]) {
      if (part && !structured.includes(part) && structured.length < 3) structured.push(part);
    }
    if (structured.length > 0) return structured.join(', ');
    return (
      cleanPlaceText(tags.GPSAreaInformation) ||
      cleanPlaceText(tags.ImageDescription) ||
      cleanPlaceText(tags.Description) ||
      cleanPlaceText(tags.UserComment) ||
      ''
    );
  }

  /**
   * Index a FileList / File[] from browser folder/file selector into IndexedDB.
   * Keeps images with EXIF/XMP GPS coordinates or a geocodable street/place name within optional [fromMs, toMs].
   */
  async function indexWebFiles(fileList, onProgress, opts = {}) {
    const files = Array.from(fileList || []).filter((f) => f && (/^image\//i.test(f.type || '') || /\.(jpe?g|png|webp|heic)$/i.test(f.name || '')));
    const total = files.length;
    const fromMs = Number.isFinite(opts.fromMs) ? opts.fromMs : null;
    const toMs = Number.isFinite(opts.toMs) ? opts.toMs : null;
    let processed = 0;
    let indexed = 0;
    let approxCount = 0;
    let skippedNoGps = 0;
    let skippedDate = 0;
    const batch = [];
    const geocodeCache = new Map();

    for (const file of files) {
      processed++;
      try {
        let tags = null;
        if (global.exifr && typeof global.exifr.parse === 'function') {
          tags = await global.exifr.parse(file, {
            tiff: true,
            exif: true,
            gps: true,
            ifd0: true,
            xmp: true,
            iptc: true,
            mergeOutput: true
          }).catch(() => null);
        }
        let lat = tags && Number.isFinite(Number(tags.latitude)) ? Number(tags.latitude) : null;
        let lon = tags && Number.isFinite(Number(tags.longitude)) ? Number(tags.longitude) : null;
        if (lat !== null && lon !== null && (Math.abs(lat) > 90 || Math.abs(lon) > 180 || (Math.abs(lat) < 0.0001 && Math.abs(lon) < 0.0001))) {
          lat = null;
          lon = null;
        }
        const placeName = extractPlaceFromTags(tags);
        let approxLocation = false;

        if ((lat === null || lon === null) && placeName && global.GeoServices && typeof global.GeoServices.searchPlace === 'function') {
          const cacheKey = placeName.toLowerCase();
          let resolved = geocodeCache.has(cacheKey) ? geocodeCache.get(cacheKey) : undefined;
          if (resolved === undefined) {
            try {
              const hits = await global.GeoServices.searchPlace(placeName);
              const first = Array.isArray(hits) && hits.length > 0 ? hits[0] : null;
              resolved = first && Number.isFinite(first.lat) && Number.isFinite(first.lon) ? { lat: first.lat, lon: first.lon } : null;
            } catch (_) {
              resolved = null;
            }
            geocodeCache.set(cacheKey, resolved);
          }
          if (resolved) {
            lat = resolved.lat;
            lon = resolved.lon;
            approxLocation = true;
          }
        }

        if (lat !== null && lon !== null) {
          const rawDate = tags && (tags.DateTimeOriginal || tags.CreateDate || tags.DateTime);
          const dateMs = rawDate ? new Date(rawDate).getTime() : file.lastModified || Date.now();
          if ((fromMs !== null && dateMs < fromMs) || (toMs !== null && dateMs > toMs)) {
            skippedDate++;
          } else {
            const pinThumb = await resizeImageFile(file, 52, 0.62);
            const viewThumb = await resizeImageFile(file, 340, 0.60, 28000);
            const dateIso = !isNaN(dateMs) ? new Date(dateMs).toISOString() : new Date().toISOString();
            const relPath = file.webkitRelativePath || file.name;
            const folder = relPath.includes('/') ? relPath.split('/').slice(0, -1).join('/') : 'Galería';
            const id = `web_${relPath}_${file.size}_${file.lastModified}`;
            const camera = tags ? [tags.Make, tags.Model].filter(Boolean).join(' ').trim() : '';
            const rec = {
              id,
              name: file.name,
              folder,
              uri: relPath,
              lat: Number(lat.toFixed(6)),
              lon: Number(lon.toFixed(6)),
              dateIso,
              dateFormatted: formatShortDate(dateIso),
              camera,
              pinThumb,
              viewThumb
            };
            if (placeName) rec.placeName = placeName;
            if (approxLocation) {
              rec.approxLocation = true;
              approxCount++;
            }
            batch.push(rec);
            indexed++;
            if (batch.length >= 25) {
              await putPhotosBatch(batch.splice(0, batch.length));
            }
          }
        } else {
          skippedNoGps++;
        }
      } catch (_) {
        skippedNoGps++;
      }
      if (onProgress && (processed % 3 === 0 || processed === total)) {
        onProgress({ processed, total, indexed, approxCount, skippedNoGps, skippedDate });
      }
    }
    if (batch.length > 0) {
      await putPhotosBatch(batch);
    }
    return { total, indexed, approxCount, skippedNoGps, skippedDate };
  }

  /**
   * Cluster photos dynamically by screen pixels at the current map zoom.
   */
  function clusterPhotosOnMap(map, photos, radiusPx = 44) {
    if (!map || !Array.isArray(photos) || photos.length === 0) return [];
    const bounds = map.getBounds().pad(0.25);
    const visible = photos.filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lon) && bounds.contains([p.lat, p.lon]));
    const clusters = [];
    for (const p of visible) {
      const pt = map.latLngToContainerPoint([p.lat, p.lon]);
      let found = null;
      for (const c of clusters) {
        const dx = c.px - pt.x;
        const dy = c.py - pt.y;
        if (dx * dx + dy * dy <= radiusPx * radiusPx) {
          found = c;
          break;
        }
      }
      if (found) {
        found.items.push(p);
        const n = found.items.length;
        found.lat = found.lat + (p.lat - found.lat) / n;
        found.lon = found.lon + (p.lon - found.lon) / n;
        found.px = found.px + (pt.x - found.px) / n;
        found.py = found.py + (pt.y - found.py) / n;
      } else {
        clusters.push({
          lat: p.lat,
          lon: p.lon,
          px: pt.x,
          py: pt.y,
          items: [p]
        });
      }
    }
    return clusters;
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  /**
   * Render clustered photo thumbnails onto a Leaflet LayerGroup.
   */
  function renderClustersOnLayer(L, map, layerGroup, photos, handlers = {}) {
    if (!layerGroup || !map) return 0;
    layerGroup.clearLayers();
    if (!Array.isArray(photos) || photos.length === 0) return 0;

    const clusters = clusterPhotosOnMap(map, photos, 44);
    for (const cl of clusters) {
      const first = cl.items[0];
      const count = cl.items.length;
      const thumbSrc = first.pinThumb || first.viewThumb || '';

      if (count > 1) {
        const icon = L.divIcon({
          className: 'photo-cluster-pin',
          html: `<div class="photo-pin-box is-cluster" style="${thumbSrc ? `background-image:url('${thumbSrc}')` : ''}">
                   <span class="photo-pin-count">${count}</span>
                 </div>`,
          iconSize: [38, 38],
          iconAnchor: [19, 19]
        });
        const mk = L.marker([cl.lat, cl.lon], { icon, zIndexOffset: 620 });
        mk.on('click', () => {
          const b = L.latLngBounds(cl.items.map((x) => [x.lat, x.lon]));
          const spreadMeters = b.isValid() ? b.getNorthEast().distanceTo(b.getSouthWest()) : 0;
          if (map.getZoom() < 18 && spreadMeters > 8) {
            map.fitBounds(b.pad(0.35), { maxZoom: 18 });
            return;
          }
          // Same spot (<= 8 m) or max zoom: sort chronologically (newest first)
          const sortedItems = cl.items.slice().sort((a, bItem) => {
            const ta = Number(a.dateMs || 0);
            const tb = Number(bItem.dateMs || 0);
            if (tb !== ta) return tb - ta;
            return String(a.name || '').localeCompare(String(bItem.name || ''));
          });
          const clusterIds = sortedItems.map((p) => p.id);
          const firstPlace = sortedItems.find((p) => p.placeName);
          const clusterMeta = {
            placeName: firstPlace ? firstPlace.placeName : '',
            lat: cl.lat,
            lon: cl.lon
          };
          if (typeof global.__setGalleryClusterContext === 'function') {
            global.__setGalleryClusterContext(clusterIds, clusterMeta);
          }
          // For many photos at the exact same spot (> 8), open the full scrollable grid modal directly
          if (sortedItems.length > 8 && typeof global.__openGalleryClusterModal === 'function') {
            global.__openGalleryClusterModal(clusterIds, clusterMeta);
            return;
          }
          const html = buildClusterListPopupHtml(sortedItems, clusterMeta);
          mk.unbindPopup();
          mk.bindPopup(html, { maxWidth: 320, className: 'gallery-cluster-popup' });
          mk.once('popupopen', (ev) => {
            try {
              const el = ev && ev.popup ? ev.popup.getElement() : null;
              const scrollBox = el ? el.querySelector('.gallery-cluster-scroll') : null;
              if (scrollBox && L && L.DomEvent) {
                L.DomEvent.disableScrollPropagation(scrollBox);
                L.DomEvent.disableClickPropagation(scrollBox);
              }
            } catch (_) {}
          });
          mk.openPopup();
        });
        mk.addTo(layerGroup);
      } else {
        const icon = L.divIcon({
          className: 'photo-single-pin',
          html: `<div class="photo-pin-box" style="${thumbSrc ? `background-image:url('${thumbSrc}')` : ''}"></div>`,
          iconSize: [32, 32],
          iconAnchor: [16, 16]
        });
        const mk = L.marker([first.lat, first.lon], { icon, zIndexOffset: 610 });
        mk.on('click', () => {
          if (typeof global.__setGalleryClusterContext === 'function') {
            global.__setGalleryClusterContext([], null);
          }
          if (typeof global.__previewGalleryPhoto === 'function') {
            global.__previewGalleryPhoto(encodeURIComponent(first.id));
          } else {
            mk.bindPopup(buildSinglePhotoPopupHtml(first, handlers.hasActiveRoute ? handlers.hasActiveRoute() : false), { maxWidth: 290 }).openPopup();
          }
        });
        mk.addTo(layerGroup);
      }
    }
    return clusters.length;
  }

  function buildSinglePhotoPopupHtml(photo, hasActiveRoute) {
    const safeId = encodeURIComponent(photo.id);
    const img = photo.viewThumb || photo.pinThumb || '';
    const placeLine = photo.placeName
      ? `<div style="font-size:10.5px;color:var(--pine);font-weight:600;margin-bottom:4px">📍 ${escapeHtml(photo.placeName)}${photo.approxLocation ? ' <span style="color:var(--ochre)">(aprox.)</span>' : ''}</div>`
      : '';
    const cloudHint = photo.syncedFromCloud && !photo.uri
      ? `<div style="font-size:10px;color:var(--ink-muted);margin-bottom:4px">☁️ Miniatura sincronizada · buscará en este dispositivo o Google Fotos</div>`
      : '';
    return `<div class="gallery-photo-popup" style="min-width:210px">
      ${img ? `<img src="${img}" alt="${escapeHtml(photo.name)}" style="width:100%;max-height:175px;object-fit:cover;border-radius:6px;margin-bottom:6px;display:block;cursor:pointer" onclick="window.__previewGalleryPhoto('${safeId}')"/>` : ''}
      <div style="font-size:11.5px;font-weight:700;color:var(--ink-primary);word-break:break-word">${escapeHtml(photo.name)}</div>
      <div class="mono" style="font-size:10.5px;color:var(--ink-muted);margin:2px 0 4px">${escapeHtml(photo.dateFormatted || '')}${photo.folder ? ` · ${escapeHtml(photo.folder)}` : ''}</div>
      ${placeLine}
      ${cloudHint}
      <div style="display:flex;flex-wrap:wrap;gap:4px">
        <button type="button" class="btn btn-secondary btn-sm" style="flex:1;font-size:11px;padding:4px 6px" onclick="window.__openGalleryPhoto('${safeId}')">🖼 Ir a galería</button>
        <button type="button" class="btn btn-secondary btn-sm" style="font-size:11px;padding:4px 6px" title="Buscar esta foto en Google Fotos" onclick="window.__searchPhotoInGooglePhotos && window.__searchPhotoInGooglePhotos('${safeId}')">☁️ G.Fotos</button>
        <button type="button" class="btn btn-primary btn-sm" style="flex:1;font-size:11px;padding:4px 6px" onclick="window.__addGalleryPhotoToLib('${safeId}')">⭐ Biblioteca</button>
        <button type="button" class="btn btn-primary btn-sm" style="width:100%;font-size:11px;padding:4px 6px" onclick="window.__addGalleryPhotoToShortRoute && window.__addGalleryPhotoToShortRoute('${safeId}')">🚶 + Ruta corta</button>
        ${hasActiveRoute ? `<button type="button" class="btn btn-ochre btn-sm" style="width:100%;font-size:11px;padding:4px 6px" onclick="window.__addGalleryPhotoToRoute('${safeId}')">📌 Añadir a ruta activa</button>` : ''}
        <button type="button" class="btn btn-ghost btn-sm" style="width:100%;font-size:11px;padding:4px 6px;color:var(--accent-danger);border:1px solid rgba(220,38,38,0.35)" title="Quita esta foto del índice de geoData sin borrarla de la galería de tu móvil" onclick="window.__deleteGalleryPhotoFromApp && window.__deleteGalleryPhotoFromApp('${safeId}')">🗑 Quitar de geoData</button>
      </div>
    </div>`;
  }

  function buildClusterListPopupHtml(items, meta = {}) {
    const shown = items.slice(0, 60);
    const rows = shown
      .map((p) => {
        const safeId = encodeURIComponent(p.id);
        const img = p.pinThumb || p.viewThumb || '';
        const placeSnippet = p.placeName ? ` · 📍 ${escapeHtml(p.placeName)}${p.approxLocation ? ' (aprox.)' : ''}` : '';
        return `<div style="display:flex;align-items:center;gap:8px;padding:6px 2px;border-bottom:1px solid var(--border-subtle);cursor:pointer" onclick="window.__previewGalleryPhoto('${safeId}')">
          ${img ? `<img src="${img}" style="width:44px;height:44px;object-fit:cover;border-radius:6px;flex-shrink:0"/>` : ''}
          <div style="min-width:0;flex:1">
            <div style="font-size:12px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(p.name)}</div>
            <div class="mono" style="font-size:10.5px;color:var(--ink-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(p.dateFormatted || '')}${placeSnippet}</div>
          </div>
          <button type="button" class="btn btn-primary btn-sm" style="padding:3px 8px;font-size:11px" onclick="event.stopPropagation();window.__previewGalleryPhoto('${safeId}')">🔍</button>
        </div>`;
      })
      .join('');
    const placeHead = meta && meta.placeName
      ? `<div style="font-size:10.5px;color:var(--pine);font-weight:600;margin-bottom:4px">📍 ${escapeHtml(meta.placeName)}</div>`
      : '';
    return `<div style="min-width:240px">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:4px">
        <div style="font-size:12px;font-weight:800">🖼 ${items.length} fotos en este punto</div>
        <button type="button" class="btn btn-secondary btn-sm" style="padding:2px 8px;font-size:10.5px" onclick="window.__openActiveGalleryClusterModal && window.__openActiveGalleryClusterModal()">📂 Cuadrícula</button>
      </div>
      ${placeHead}
      <div class="gallery-cluster-scroll" style="max-height:260px;overflow-y:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;padding-right:2px">
        ${rows}
      </div>
      ${items.length > shown.length ? `<button type="button" class="btn btn-primary btn-sm" style="width:100%;margin-top:6px;font-size:11px" onclick="window.__openActiveGalleryClusterModal && window.__openActiveGalleryClusterModal()">📂 Ver las ${items.length} fotos</button>` : ''}
    </div>`;
  }

  async function updatePhotoUri(id, newUri) {
    if (!id || !newUri) return false;
    const db = await openDb();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(id);
      req.onsuccess = () => {
        const rec = req.result;
        if (!rec) { resolve(false); return; }
        rec.uri = newUri;
        rec.syncedFromCloud = false;
        store.put(rec);
      };
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    });
  }

  async function deletePhotosByIds(ids) {
    if (!Array.isArray(ids) || !ids.length) return 0;
    const db = await openDb();
    return new Promise((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      let removed = 0;
      for (const id of ids) {
        if (id) {
          store.delete(id);
          removed++;
        }
      }
      tx.oncomplete = () => resolve(removed);
      tx.onerror = () => resolve(0);
    });
  }

  function compactThumbDataUrl(dataUrl, maxDim = 260, quality = 0.65) {
    return new Promise((resolve) => {
      if (!dataUrl || typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/')) {
        resolve(dataUrl || '');
        return;
      }
      // Already compact (< 20 KB)
      if (dataUrl.length <= 22000) {
        resolve(dataUrl);
        return;
      }
      const img = new Image();
      img.onload = () => {
        try {
          const longest = Math.max(img.width || 1, img.height || 1);
          const encodeAt = (dim, q) => {
            const ratio = Math.min(1, dim / longest);
            const w = Math.max(24, Math.round((img.width || dim) * ratio));
            const h = Math.max(24, Math.round((img.height || dim) * ratio));
            const canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0, w, h);
            return canvas.toDataURL('image/jpeg', q);
          };
          let out = encodeAt(maxDim, quality);
          const budget = maxDim >= 200 ? 28000 : 12000;
          if (out.length > budget) {
            const steps = [
              [maxDim, Math.min(quality, 0.52)],
              [maxDim, 0.44],
              [Math.min(maxDim, 280), 0.48],
              [Math.min(maxDim, 240), 0.42]
            ];
            for (const [d, q] of steps) {
              const cand = encodeAt(d, q);
              if (cand.length < out.length) out = cand;
              if (out.length <= budget) break;
            }
          }
          resolve(out.length < dataUrl.length ? out : dataUrl);
        } catch (_) {
          resolve(dataUrl);
        }
      };
      img.onerror = () => resolve(dataUrl);
      img.src = dataUrl;
    });
  }

  function canonicalPhotoSyncKey(p) {
    if (!p) return '';
    const nm = String(p.name || '').trim().toLowerCase();
    const dSec = Number.isFinite(Number(p.dateMs)) && Number(p.dateMs) > 0
      ? Math.round(Number(p.dateMs) / 1000)
      : 0;
    if (nm && dSec > 0) return `ph:${nm}:${dSec}`;
    if (nm && Number.isFinite(p.lat) && Number.isFinite(p.lon)) {
      return `ph:${nm}:${Number(p.lat).toFixed(4)},${Number(p.lon).toFixed(4)}`;
    }
    return String(p.id || '');
  }

  async function buildSyncPhotoMap(allPhotos, deviceId) {
    const out = {};
    const list = Array.isArray(allPhotos) ? allPhotos : await getAllPhotos();
    for (const p of list) {
      if (!p || !Number.isFinite(p.lat) || !Number.isFinite(p.lon)) continue;
      const key = canonicalPhotoSyncKey(p);
      if (!key) continue;
      const pinThumb = await compactThumbDataUrl(p.pinThumb || '', 64, 0.65);
      const viewThumb = await compactThumbDataUrl(p.viewThumb || p.pinThumb || '', 260, 0.65);
      out[key] = {
        id: key,
        name: p.name || 'Foto',
        folder: p.folder || '',
        lat: Number(p.lat),
        lon: Number(p.lon),
        dateIso: p.dateIso || '',
        dateMs: Number(p.dateMs) || 0,
        dateFormatted: p.dateFormatted || (p.dateIso ? formatShortDate(p.dateIso) : ''),
        placeName: p.placeName || '',
        approxLocation: Boolean(p.approxLocation),
        pinThumb,
        viewThumb,
        originDeviceId: p.originDeviceId || deviceId || ''
      };
    }
    return out;
  }

  async function mergeSyncedPhotos(remoteMap, deletedKeys = []) {
    const existing = await getAllPhotos();
    const byKey = new Map();
    const byNameDate = new Map();
    for (const p of existing) {
      if (!p) continue;
      byKey.set(p.id, p);
      const ck = canonicalPhotoSyncKey(p);
      if (ck) byNameDate.set(ck, p);
    }

    const toPut = [];
    let added = 0;
    let updated = 0;

    if (remoteMap && typeof remoteMap === 'object') {
      for (const [k, rp] of Object.entries(remoteMap)) {
        if (!rp || !Number.isFinite(Number(rp.lat)) || !Number.isFinite(Number(rp.lon))) continue;
        const local = byKey.get(k) || byKey.get(rp.id) || byNameDate.get(k);
        if (local) {
          // Preserve local device's working content:// URI if present; refresh metadata/thumbs if missing
          const merged = {
            ...local,
            placeName: local.placeName || rp.placeName || '',
            pinThumb: local.pinThumb || rp.pinThumb || '',
            viewThumb: local.viewThumb || rp.viewThumb || '',
            folder: local.folder || rp.folder || '',
            dateFormatted: local.dateFormatted || rp.dateFormatted || ''
          };
          if (merged.placeName !== local.placeName || merged.viewThumb !== local.viewThumb || merged.pinThumb !== local.pinThumb) {
            toPut.push(merged);
            updated++;
          }
        } else {
          toPut.push({
            id: rp.id || k,
            name: rp.name || 'Foto',
            folder: rp.folder || '',
            uri: '', // Will be resolved on this device via MediaStore or Google Photos fallback
            syncedFromCloud: true,
            originDeviceId: rp.originDeviceId || '',
            lat: Number(rp.lat),
            lon: Number(rp.lon),
            dateIso: rp.dateIso || '',
            dateMs: Number(rp.dateMs) || 0,
            dateFormatted: rp.dateFormatted || (rp.dateIso ? formatShortDate(rp.dateIso) : ''),
            placeName: rp.placeName || '',
            approxLocation: Boolean(rp.approxLocation),
            pinThumb: rp.pinThumb || '',
            viewThumb: rp.viewThumb || rp.pinThumb || ''
          });
          added++;
        }
      }
    }

    if (toPut.length > 0) await putPhotosBatch(toPut);
    if (Array.isArray(deletedKeys) && deletedKeys.length > 0) {
      const delIds = [];
      for (const dk of deletedKeys) {
        const local = byKey.get(dk) || byNameDate.get(dk);
        if (local && local.syncedFromCloud) delIds.push(local.id);
      }
      if (delIds.length > 0) await deletePhotosByIds(delIds);
    }
    return { added, updated };
  }

  global.PhotoGalleryEngine = {
    getAllPhotos,
    countPhotos,
    putPhotosBatch,
    clearAllPhotos,
    updatePhotoUri,
    deletePhotosByIds,
    compactThumbDataUrl,
    canonicalPhotoSyncKey,
    buildSyncPhotoMap,
    mergeSyncedPhotos,
    indexWebFiles,
    clusterPhotosOnMap,
    renderClustersOnLayer
  };
})(window);
