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

  function resizeImageFile(file, maxDim, quality) {
    return new Promise((resolve) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        try {
          const ratio = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
          const w = Math.max(16, Math.round((img.width || maxDim) * ratio));
          const h = Math.max(16, Math.round((img.height || maxDim) * ratio));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          const dataUrl = canvas.toDataURL('image/jpeg', quality);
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

  /**
   * Index a FileList / File[] from browser folder/file selector into IndexedDB.
   * Only keeps images with valid EXIF GPS coordinates and within optional [fromMs, toMs].
   */
  async function indexWebFiles(fileList, onProgress, opts = {}) {
    const files = Array.from(fileList || []).filter((f) => f && (/^image\//i.test(f.type || '') || /\.(jpe?g|png|webp|heic)$/i.test(f.name || '')));
    const total = files.length;
    const fromMs = Number.isFinite(opts.fromMs) ? opts.fromMs : null;
    const toMs = Number.isFinite(opts.toMs) ? opts.toMs : null;
    let processed = 0;
    let indexed = 0;
    let skippedNoGps = 0;
    let skippedDate = 0;
    const batch = [];

    for (const file of files) {
      processed++;
      try {
        let exif = null;
        if (global.PhotoExifEngine && global.PhotoExifEngine.extractExif) {
          exif = await global.PhotoExifEngine.extractExif(file);
        }
        if (exif && exif.hasGps && Number.isFinite(exif.lat) && Number.isFinite(exif.lon)) {
          const dateMs = exif.dateOriginal ? new Date(exif.dateOriginal).getTime() : file.lastModified || Date.now();
          if ((fromMs !== null && dateMs < fromMs) || (toMs !== null && dateMs > toMs)) {
            skippedDate++;
          } else {
            const pinThumb = await resizeImageFile(file, 52, 0.62);
            const viewThumb = await resizeImageFile(file, 420, 0.74);
            const dateIso = !isNaN(dateMs) ? new Date(dateMs).toISOString() : new Date().toISOString();
            const relPath = file.webkitRelativePath || file.name;
            const folder = relPath.includes('/') ? relPath.split('/').slice(0, -1).join('/') : 'Galería';
            const id = `web_${relPath}_${file.size}_${file.lastModified}`;
            batch.push({
              id,
              name: file.name,
              folder,
              uri: relPath,
              lat: Number(exif.lat.toFixed(6)),
              lon: Number(exif.lon.toFixed(6)),
              dateIso,
              dateFormatted: exif.dateFormatted || formatShortDate(dateIso),
              camera: exif.camera || '',
              pinThumb,
              viewThumb
            });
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
        onProgress({ processed, total, indexed, skippedNoGps, skippedDate });
      }
    }
    if (batch.length > 0) {
      await putPhotosBatch(batch);
    }
    return { total, indexed, skippedNoGps, skippedDate };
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
          if (map.getZoom() < 18) {
            const b = L.latLngBounds(cl.items.map((x) => [x.lat, x.lon]));
            if (b.isValid() && b.getNorthEast().distanceTo(b.getSouthWest()) > 8) {
              map.fitBounds(b.pad(0.35), { maxZoom: 18 });
              return;
            }
          }
          // Same spot or max zoom: show compact gallery picker popup
          const html = buildClusterListPopupHtml(cl.items);
          mk.bindPopup(html, { maxWidth: 300 }).openPopup();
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
    return `<div class="gallery-photo-popup" style="min-width:210px">
      ${img ? `<img src="${img}" alt="${escapeHtml(photo.name)}" style="width:100%;max-height:175px;object-fit:cover;border-radius:6px;margin-bottom:6px;display:block;cursor:pointer" onclick="window.__previewGalleryPhoto('${safeId}')"/>` : ''}
      <div style="font-size:11.5px;font-weight:700;color:var(--ink-primary);word-break:break-word">${escapeHtml(photo.name)}</div>
      <div class="mono" style="font-size:10.5px;color:var(--ink-muted);margin:2px 0 7px">${escapeHtml(photo.dateFormatted || '')}${photo.folder ? ` · ${escapeHtml(photo.folder)}` : ''}</div>
      <div style="display:flex;flex-wrap:wrap;gap:4px">
        <button type="button" class="btn btn-secondary btn-sm" style="flex:1;font-size:11px;padding:4px 6px" onclick="window.__openGalleryPhoto('${safeId}')">🖼 Ir a galería</button>
        <button type="button" class="btn btn-primary btn-sm" style="flex:1;font-size:11px;padding:4px 6px" onclick="window.__addGalleryPhotoToLib('${safeId}')">⭐ Biblioteca</button>
        ${hasActiveRoute ? `<button type="button" class="btn btn-ochre btn-sm" style="width:100%;font-size:11px;padding:4px 6px" onclick="window.__addGalleryPhotoToRoute('${safeId}')">📌 Añadir a ruta activa</button>` : ''}
      </div>
    </div>`;
  }

  function buildClusterListPopupHtml(items) {
    const shown = items.slice(0, 12);
    const rows = shown
      .map((p) => {
        const safeId = encodeURIComponent(p.id);
        const img = p.pinThumb || p.viewThumb || '';
        return `<div style="display:flex;align-items:center;gap:6px;padding:4px 0;border-bottom:1px solid var(--border-subtle);cursor:pointer" onclick="window.__previewGalleryPhoto('${safeId}')">
          ${img ? `<img src="${img}" style="width:36px;height:36px;object-fit:cover;border-radius:4px;flex-shrink:0"/>` : ''}
          <div style="min-width:0;flex:1">
            <div style="font-size:11px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(p.name)}</div>
            <div class="mono" style="font-size:10px;color:var(--ink-muted)">${escapeHtml(p.dateFormatted || '')}</div>
          </div>
          <button type="button" class="btn btn-primary btn-sm" style="padding:2px 6px;font-size:10.5px" onclick="event.stopPropagation();window.__previewGalleryPhoto('${safeId}')">🔍</button>
        </div>`;
      })
      .join('');
    return `<div style="min-width:220px;max-height:240px;overflow-y:auto">
      <div style="font-size:11.5px;font-weight:800;margin-bottom:4px">🖼 ${items.length} fotos en este punto</div>
      ${rows}
      ${items.length > 12 ? `<div style="font-size:10px;color:var(--ink-muted);margin-top:4px">…y ${items.length - 12} más (haz zoom)</div>` : ''}
    </div>`;
  }

  global.PhotoGalleryEngine = {
    getAllPhotos,
    countPhotos,
    putPhotosBatch,
    clearAllPhotos,
    indexWebFiles,
    clusterPhotosOnMap,
    renderClustersOnLayer
  };
})(window);
