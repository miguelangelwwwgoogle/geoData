/* ==========================================================================
   Google Drive Incremental Backup & Multi-Device Sync Engine
   - Uses user's default Google account on Android via native GoogleDriveBridge
   - Stores backups in Drive root folder: "geodata"
     * geodata-manifest.json
     * geodata-base.json (first backup or manual full backup / compaction)
     * geodata-delta-<ts>-<deviceId>.json (incremental diffs only)
   - Syncs settings, Library & POI active filters, chronology, categories,
     routes, route/POI comments & edits, executions, GIS layers, and photo
     thumbnails (with cross-device local MediaStore / Google Photos resolution)
   ========================================================================== */

(function (global) {
  'use strict';

  const META_DB_NAME = 'geodata_drive_sync_meta_v1';
  const META_STORE = 'meta';
  const META_KEY = 'driveSync';
  const MANIFEST_FILENAME = 'geodata-manifest.json';
  const BASE_FILENAME = 'geodata-base.json';
  const DEFAULT_INTERVAL_HOURS = 24;
  const MAX_DELTAS_BEFORE_COMPACT = 25;
  const UPLOAD_CHUNK_CHARS = 220000;

  let metaDbPromise = null;
  let cachedToken = null;
  let cachedTokenAt = 0;
  let syncInProgress = false;
  let mockTransport = null;
  let adapterRef = null;
  let periodicTimer = null;
  let statusListeners = [];

  function openMetaDb() {
    if (metaDbPromise) return metaDbPromise;
    metaDbPromise = new Promise((resolve, reject) => {
      if (!global.indexedDB) {
        resolve(null);
        return;
      }
      const req = global.indexedDB.open(META_DB_NAME, 1);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains(META_STORE)) {
          db.createObjectStore(META_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    }).catch(() => null);
    return metaDbPromise;
  }

  function defaultMeta() {
    let devId = 'web-' + Math.random().toString(36).slice(2, 12);
    try {
      const saved = localStorage.getItem('geodata_sync_device_id');
      if (saved) devId = saved;
      else localStorage.setItem('geodata_sync_device_id', devId);
    } catch (_) {}
    return {
      enabled: false,
      intervalHours: DEFAULT_INTERVAL_HOURS,
      accountEmail: '',
      accountName: '',
      folderId: '',
      deviceId: devId,
      deviceName: 'Dispositivo',
      lastSyncAt: 0,
      lastBackupAt: 0,
      lastBackupKind: '',
      lastBackupSummary: '',
      lastPullAt: 0,
      lastPullSummary: '',
      appliedBaseId: '',
      appliedDeltaIds: [],
      lastSyncedHashes: null,
      lastError: '',
      needsCloudSetup: false,
      packageName: 'com.geodata.gps',
      sha1: ''
    };
  }

  async function loadMeta() {
    const base = defaultMeta();
    try {
      const db = await openMetaDb();
      if (db) {
        const stored = await new Promise((resolve) => {
          const tx = db.transaction(META_STORE, 'readonly');
          const req = tx.objectStore(META_STORE).get(META_KEY);
          req.onsuccess = () => resolve(req.result || null);
          req.onerror = () => resolve(null);
        });
        if (stored && typeof stored === 'object') {
          Object.assign(base, stored);
        }
      } else {
        const raw = localStorage.getItem(META_DB_NAME);
        if (raw) Object.assign(base, JSON.parse(raw));
      }
    } catch (_) {}

    // Hydrate native device/signing info if on Android
    try {
      const bridge = global.GeoDataAndroid;
      if (bridge && typeof bridge.driveGetInfo === 'function') {
        const info = JSON.parse(bridge.driveGetInfo() || '{}');
        if (info && info.ok) {
          if (info.deviceId) base.deviceId = info.deviceId;
          if (info.deviceName) base.deviceName = info.deviceName;
          if (info.packageName) base.packageName = info.packageName;
          if (info.sha1) base.sha1 = info.sha1;
        }
      }
    } catch (_) {}

    if (!Array.isArray(base.appliedDeltaIds)) base.appliedDeltaIds = [];
    return base;
  }

  async function saveMeta(meta) {
    try {
      const db = await openMetaDb();
      if (db) {
        await new Promise((resolve) => {
          const tx = db.transaction(META_STORE, 'readwrite');
          tx.objectStore(META_STORE).put(meta, META_KEY);
          tx.oncomplete = () => resolve(true);
          tx.onerror = () => resolve(false);
        });
      } else {
        localStorage.setItem(META_DB_NAME, JSON.stringify(meta));
      }
    } catch (_) {}
    notifyListeners(meta);
  }

  function onStatusChange(fn) {
    if (typeof fn === 'function') statusListeners.push(fn);
  }

  function notifyListeners(meta, extra = {}) {
    for (const fn of statusListeners) {
      try { fn(meta, extra); } catch (_) {}
    }
  }

  /* ========================================================================
     Canonical Deterministic Hashing (FNV-1a dual-32bit -> 16-hex)
     ======================================================================== */

  function canonicalStringify(val) {
    if (val === null || typeof val !== 'object') return JSON.stringify(val);
    if (Array.isArray(val)) {
      return '[' + val.map(canonicalStringify).join(',') + ']';
    }
    const keys = Object.keys(val).sort();
    const parts = [];
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      if (val[k] === undefined) continue;
      parts.push(JSON.stringify(k) + ':' + canonicalStringify(val[k]));
    }
    return '{' + parts.join(',') + '}';
  }

  function hashString(str) {
    let h1 = 0x811c9dc5;
    let h2 = 0x01000193;
    for (let i = 0; i < str.length; i++) {
      const c = str.charCodeAt(i);
      h1 ^= c;
      h1 = Math.imul(h1, 0x01000193);
      h2 ^= (c + i) & 0xff;
      h2 = Math.imul(h2, 0x85ebca6b);
    }
    return ((h1 >>> 0).toString(16).padStart(8, '0')) + ((h2 >>> 0).toString(16).padStart(8, '0'));
  }

  function hashValue(val) {
    return hashString(canonicalStringify(val));
  }

  /* ========================================================================
     Native Android Bridge Transport (with optional Mock Transport for tests)
     ======================================================================== */

  let cbSeq = 1;
  function callNativeAsync(invoker, timeoutMs = 45000) {
    if (typeof global.__callNativeAsync === 'function') {
      return global.__callNativeAsync(invoker, timeoutMs);
    }
    return new Promise((resolve) => {
      const cbId = 'drv_' + Date.now() + '_' + (cbSeq++);
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        try { if (global.__geoNativeCallbacks) delete global.__geoNativeCallbacks[cbId]; } catch (_) {}
        resolve({ ok: false, error: 'Tiempo de espera agotado comunicando con Google Drive.' });
      }, timeoutMs);
      if (!global.__geoNativeCallbacks) global.__geoNativeCallbacks = {};
      global.__geoNativeCallbacks[cbId] = (payload) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try { delete global.__geoNativeCallbacks[cbId]; } catch (_) {}
        resolve(payload || { ok: false, error: 'Respuesta vacía' });
      };
      try {
        invoker(cbId);
      } catch (err) {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        try { delete global.__geoNativeCallbacks[cbId]; } catch (_) {}
        resolve({ ok: false, error: err && err.message ? err.message : 'Error puente nativo' });
      }
    });
  }

  function createNativeTransport() {
    const bridge = global.GeoDataAndroid;
    if (!bridge || typeof bridge.driveAuthorize !== 'function') return null;

    return {
      isNative: true,
      async authorize(interactive) {
        if (!interactive && cachedToken && Date.now() - cachedTokenAt < 45 * 60 * 1000) {
          return { ok: true, accessToken: cachedToken, cached: true };
        }
        const res = await callNativeAsync((cbId) => bridge.driveAuthorize(Boolean(interactive), cbId), interactive ? 120000 : 30000);
        if (res && res.ok && res.accessToken) {
          cachedToken = res.accessToken;
          cachedTokenAt = Date.now();
        }
        return res;
      },
      async revoke() {
        const tok = cachedToken || '';
        cachedToken = null;
        cachedTokenAt = 0;
        return callNativeAsync((cbId) => bridge.driveRevoke(tok, cbId), 20000);
      },
      async ensureFolder(token) {
        return callNativeAsync((cbId) => bridge.driveEnsureFolder(token, cbId), 30000);
      },
      async listFiles(token, folderId) {
        return callNativeAsync((cbId) => bridge.driveListFiles(token, folderId, cbId), 30000);
      },
      async downloadJson(token, fileId, cacheKey) {
        const res = await callNativeAsync((cbId) => bridge.driveDownloadFile(token, fileId, cacheKey || fileId, cbId), 90000);
        if (!res || !res.ok || !res.url) return res || { ok: false, error: 'Error descargando archivo' };
        try {
          const resp = await fetch(res.url, { cache: 'no-store' });
          if (!resp.ok) return { ok: false, error: `HTTP ${resp.status} leyendo caché local` };
          const data = await resp.json();
          return { ok: true, data, sizeBytes: res.sizeBytes || 0 };
        } catch (err) {
          return { ok: false, error: 'JSON inválido en copia de Drive: ' + (err && err.message ? err.message : '') };
        }
      },
      async uploadJson(token, folderId, fileName, existingFileId, obj) {
        const text = JSON.stringify(obj);
        const stageKey = 'up_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
        if (!bridge.driveStageStart(stageKey)) {
          return { ok: false, error: 'No se pudo preparar archivo temporal de subida.' };
        }
        for (let off = 0; off < text.length; off += UPLOAD_CHUNK_CHARS) {
          const chunk = text.slice(off, off + UPLOAD_CHUNK_CHARS);
          if (!bridge.driveStageAppend(stageKey, chunk)) {
            return { ok: false, error: 'Error escribiendo bloque de subida.' };
          }
        }
        return callNativeAsync((cbId) =>
          bridge.driveUploadStaged(token, folderId, fileName, existingFileId || '', stageKey, cbId),
          120000
        );
      },
      async deleteFile(token, fileId) {
        return callNativeAsync((cbId) => bridge.driveDeleteFile(token, fileId, cbId), 25000);
      }
    };
  }

  function getTransport() {
    if (mockTransport) return mockTransport;
    return createNativeTransport();
  }

  /* ========================================================================
     Snapshot Normalization, Diffing & Merging
     ======================================================================== */

  async function compactPhotoDataUrl(dataUrl, maxDim = 480, quality = 0.72) {
    if (global.PhotoGalleryEngine && typeof global.PhotoGalleryEngine.compactThumbDataUrl === 'function') {
      return global.PhotoGalleryEngine.compactThumbDataUrl(dataUrl, maxDim, quality);
    }
    return dataUrl || '';
  }

  function cloneCleanRouteForSync(r) {
    if (!r || typeof r !== 'object') return r;
    const out = { ...r };
    // Drop transient runtime-only caches before hashing/uploading
    delete out.analyzed;
    delete out._spatialCellsCache;
    delete out._mapColor;
    return out;
  }

  async function buildNormalizedSnapshot(adapter, deviceId) {
    const raw = await adapter.captureLocalState();
    const scalars = {
      theme: raw.theme || 'dark',
      activeRouteId: raw.activeRouteId || null,
      recentRouteIds: Array.isArray(raw.recentRouteIds) ? raw.recentRouteIds.slice(0, 15) : [],
      userProfile: raw.userProfile || {},
      mapSettings: raw.mapSettings || {},
      gpsSettings: raw.gpsSettings || {},
      offlineSettings: raw.offlineSettings || {},
      chronology: raw.chronology || {},
      sportGoals: raw.sportGoals || {},
      recoveryLog: Array.isArray(raw.recoveryLog) ? raw.recoveryLog.slice(-180) : [],
      savedBleDevice: raw.savedBleDevice || null,
      savedFilters: raw.savedFilters || {},
      gisConfig: raw.gisConfig || null
    };

    const userRoutes = {};
    for (const r of (raw.userRoutes || [])) {
      if (r && r.id) userRoutes[r.id] = cloneCleanRouteForSync(r);
    }

    const libraryPois = {};
    for (const p of (raw.libraryPois || [])) {
      if (!p || !p.id) continue;
      const copy = { ...p };
      if (copy.photo && typeof copy.photo === 'string' && copy.photo.length > 48000) {
        copy.photo = await compactPhotoDataUrl(copy.photo, 480, 0.72);
      }
      libraryPois[p.id] = copy;
    }

    const categories = {};
    for (const c of (raw.categories || [])) {
      if (c && c.id) categories[c.id] = c;
    }

    const gisLayers = {};
    for (const l of (raw.gisLayers || [])) {
      if (l && l.id) gisLayers[l.id] = l;
    }

    let galleryPhotos = {};
    if (global.PhotoGalleryEngine && typeof global.PhotoGalleryEngine.buildSyncPhotoMap === 'function') {
      try {
        galleryPhotos = await global.PhotoGalleryEngine.buildSyncPhotoMap(raw.galleryPhotos || null, deviceId);
      } catch (_) {
        galleryPhotos = {};
      }
    }

    // Compact oversized POI photos in userPoiPhotos & userPoisByRoute so Drive backups remain agile
    const userPoiPhotos = {};
    for (const [k, v] of Object.entries(raw.userPoiPhotos || {})) {
      if (!v) continue;
      if (typeof v === 'string' && v.length > 48000) {
        userPoiPhotos[k] = await compactPhotoDataUrl(v, 480, 0.72);
      } else {
        userPoiPhotos[k] = v;
      }
    }

    const userPoisByRoute = {};
    for (const [rid, arr] of Object.entries(raw.userPoisByRoute || {})) {
      if (!Array.isArray(arr) || arr.length === 0) continue;
      const outArr = [];
      for (const p of arr) {
        if (!p) continue;
        const copy = { ...p };
        if (copy.photo && typeof copy.photo === 'string' && copy.photo.length > 48000) {
          copy.photo = await compactPhotoDataUrl(copy.photo, 480, 0.72);
        }
        outArr.push(copy);
      }
      userPoisByRoute[rid] = outArr;
    }

    const maps = {
      userPoisByRoute,
      userDirPointsByRoute: raw.userDirPointsByRoute || {},
      routeAutoTurns: raw.routeAutoTurns || {},
      userCommentsByRoute: raw.userCommentsByRoute || {},
      userPoiComments: raw.userPoiComments || {},
      userPoiPhotos,
      userPoiEdits: raw.userPoiEdits || {},
      routeExecutionsByRoute: raw.routeExecutionsByRoute || {},
      userRouteHealth: raw.userRouteHealth || {},
      routeColorsByRoute: raw.routeColorsByRoute || {},
      routeActivityOverrides: raw.routeActivityOverrides || {},
      routePlaceOverrides: raw.routePlaceOverrides || {},
      routeThumbOverrides: raw.routeThumbOverrides || {},
      routeNameOverrides: raw.routeNameOverrides || {},
      permReversedRoutes: raw.permReversedRoutes || {},
      routeMetaDates: raw.routeMetaDates || {}
    };

    const sets = {
      deletedRouteIds: Array.from(new Set(raw.deletedRouteIds || [])).sort(),
      deletedPoiIds: Array.from(new Set(raw.deletedPoiIds || [])).sort()
    };

    return {
      format: 'geodata-drive-sync-v1',
      scalars,
      collections: {
        userRoutes,
        libraryPois,
        categories,
        gisLayers,
        galleryPhotos
      },
      maps,
      sets
    };
  }

  function computeSnapshotHashes(snapshot) {
    const hashes = {
      scalars: {},
      collections: {},
      maps: {},
      sets: {}
    };
    for (const [k, v] of Object.entries(snapshot.scalars || {})) {
      hashes.scalars[k] = hashValue(v);
    }
    for (const [colName, colObj] of Object.entries(snapshot.collections || {})) {
      const m = {};
      for (const [id, item] of Object.entries(colObj || {})) {
        m[id] = hashValue(item);
      }
      hashes.collections[colName] = m;
    }
    for (const [mapName, mapObj] of Object.entries(snapshot.maps || {})) {
      const m = {};
      for (const [k, val] of Object.entries(mapObj || {})) {
        m[k] = hashValue(val);
      }
      hashes.maps[mapName] = m;
    }
    for (const [setName, arr] of Object.entries(snapshot.sets || {})) {
      hashes.sets[setName] = hashValue(arr);
    }
    return hashes;
  }

  function computeIncrementalDelta(snapshot, prevHashes) {
    const nextHashes = computeSnapshotHashes(snapshot);
    const upserts = { scalars: {}, collections: {}, maps: {}, sets: {} };
    const deletes = { collections: {}, maps: {} };
    let changeCount = 0;
    const summaryBits = [];

    const prevS = (prevHashes && prevHashes.scalars) || {};
    let scalarChanged = 0;
    let filtersChanged = false;
    for (const [k, h] of Object.entries(nextHashes.scalars)) {
      if (prevS[k] !== h) {
        upserts.scalars[k] = snapshot.scalars[k];
        changeCount++;
        if (k === 'savedFilters') filtersChanged = true;
        else scalarChanged++;
      }
    }
    if (scalarChanged > 0) summaryBits.push('ajustes');
    if (filtersChanged) summaryBits.push('filtros');

    const colLabels = {
      userRoutes: 'rutas',
      libraryPois: 'POIs',
      categories: 'categorías',
      gisLayers: 'capas GIS',
      galleryPhotos: 'fotos'
    };
    for (const [colName, curMap] of Object.entries(nextHashes.collections)) {
      const prevMap = (prevHashes && prevHashes.collections && prevHashes.collections[colName]) || {};
      const colUp = {};
      const colDel = [];
      for (const [id, h] of Object.entries(curMap)) {
        if (prevMap[id] !== h) {
          colUp[id] = snapshot.collections[colName][id];
          changeCount++;
        }
      }
      for (const id of Object.keys(prevMap)) {
        if (!(id in curMap)) {
          colDel.push(id);
          changeCount++;
        }
      }
      const nUp = Object.keys(colUp).length;
      if (nUp > 0) upserts.collections[colName] = colUp;
      if (colDel.length > 0) deletes.collections[colName] = colDel;
      if (nUp + colDel.length > 0) {
        summaryBits.push(`${nUp + colDel.length} ${colLabels[colName] || colName}`);
      }
    }

    let mapsChanged = 0;
    for (const [mapName, curMap] of Object.entries(nextHashes.maps)) {
      const prevMap = (prevHashes && prevHashes.maps && prevHashes.maps[mapName]) || {};
      const mUp = {};
      const mDel = [];
      for (const [k, h] of Object.entries(curMap)) {
        if (prevMap[k] !== h) {
          mUp[k] = snapshot.maps[mapName][k];
          changeCount++;
          mapsChanged++;
        }
      }
      for (const k of Object.keys(prevMap)) {
        if (!(k in curMap)) {
          mDel.push(k);
          changeCount++;
          mapsChanged++;
        }
      }
      if (Object.keys(mUp).length > 0) upserts.maps[mapName] = mUp;
      if (mDel.length > 0) deletes.maps[mapName] = mDel;
    }
    if (mapsChanged > 0) summaryBits.push(`${mapsChanged} cambios en comentarios/recorridos/POIs`);

    const prevSets = (prevHashes && prevHashes.sets) || {};
    for (const [setName, h] of Object.entries(nextHashes.sets)) {
      if (prevSets[setName] !== h) {
        upserts.sets[setName] = snapshot.sets[setName];
        changeCount++;
      }
    }

    return {
      hasChanges: changeCount > 0,
      changeCount,
      nextHashes,
      summary: summaryBits.slice(0, 4).join(', ') || 'sin cambios',
      delta: {
        format: 'geodata-drive-sync-v1',
        kind: 'delta',
        upserts,
        deletes
      }
    };
  }

  /* ========================================================================
     Sync Orchestration (Startup Pull + 24h Incremental Push + Manual Full)
     ======================================================================== */

  async function ensureValidToken(transport, meta, interactive) {
    let auth = await transport.authorize(interactive);
    if (!auth || !auth.ok || !auth.accessToken) {
      if (auth && auth.needsCloudSetup) {
        meta.needsCloudSetup = true;
        if (auth.packageName) meta.packageName = auth.packageName;
        if (auth.sha1) meta.sha1 = auth.sha1;
      }
      if (auth && auth.error && !auth.cancelled) meta.lastError = auth.error;
      await saveMeta(meta);
      return { ok: false, auth };
    }
    meta.needsCloudSetup = false;
    meta.lastError = '';
    if (auth.accountEmail) meta.accountEmail = auth.accountEmail;
    if (auth.accountName) meta.accountName = auth.accountName;
    if (auth.deviceId) meta.deviceId = auth.deviceId;
    if (auth.deviceName) meta.deviceName = auth.deviceName;
    await saveMeta(meta);
    return { ok: true, token: auth.accessToken };
  }

  async function sync({ mode = 'auto', interactive = false } = {}) {
    if (syncInProgress) return { ok: false, busy: true, message: 'Sincronización en curso...' };
    if (!adapterRef) return { ok: false, error: 'Adaptador de sincronización no inicializado.' };

    const transport = getTransport();
    const meta = await loadMeta();

    if (!transport) {
      const msg = 'Google Drive automático solo está disponible en la app Android (APK). Usa Backup/Restaurar JSON en navegador.';
      meta.lastError = msg;
      await saveMeta(meta);
      return { ok: false, unsupported: true, error: msg };
    }

    if (mode === 'auto' && !meta.enabled) {
      return { ok: true, skipped: true, reason: 'disabled' };
    }

    syncInProgress = true;
    notifyListeners(meta, { syncing: true, phase: 'Conectando con Google Drive...' });

    try {
      let authRes = await ensureValidToken(transport, meta, interactive);
      if (!authRes.ok) {
        return { ok: false, ...(authRes.auth || {}) };
      }
      let token = authRes.token;

      // Ensure "geodata" folder exists (retry once if token expired)
      let folderRes = await transport.ensureFolder(token);
      if (folderRes && folderRes.authExpired) {
        cachedToken = null;
        authRes = await ensureValidToken(transport, meta, interactive);
        if (!authRes.ok) return { ok: false, ...(authRes.auth || {}) };
        token = authRes.token;
        folderRes = await transport.ensureFolder(token);
      }
      if (!folderRes || !folderRes.ok || !folderRes.folderId) {
        const err = (folderRes && folderRes.error) || 'No se pudo acceder a la carpeta geodata en Google Drive.';
        meta.lastError = err;
        await saveMeta(meta);
        return { ok: false, error: err };
      }
      const folderId = folderRes.folderId;
      meta.folderId = folderId;

      // List files in "geodata" folder
      notifyListeners(meta, { syncing: true, phase: 'Comprobando copia en Drive...' });
      const listRes = await transport.listFiles(token, folderId);
      if (!listRes || !listRes.ok) {
        const err = (listRes && listRes.error) || 'Error listando carpeta geodata en Drive.';
        meta.lastError = err;
        await saveMeta(meta);
        return { ok: false, error: err };
      }
      const files = Array.isArray(listRes.files) ? listRes.files : [];
      const fileByName = new Map(files.map((f) => [f.name, f]));
      const manifestFile = fileByName.get(MANIFEST_FILENAME) || null;
      let manifest = null;

      if (manifestFile && manifestFile.id) {
        const dlMan = await transport.downloadJson(token, manifestFile.id, 'manifest');
        if (dlMan && dlMan.ok && dlMan.data && dlMan.data.format === 'geodata-drive-sync-v1') {
          manifest = dlMan.data;
        }
      }

      // ================================================================
      // PHASE 1: PULL & MERGE REMOTE CHANGES INTO LOCAL DATABASE
      // ================================================================
      let pulledChangesCount = 0;
      const pullNotes = [];

      if (manifest && manifest.base && manifest.base.id) {
        const appliedSet = new Set(meta.appliedDeltaIds || []);

        // Pull full base if this device hasn't integrated this base revision yet
        if (manifest.base.id !== meta.appliedBaseId) {
          const baseFileId = manifest.base.fileId || (fileByName.get(manifest.base.fileName || BASE_FILENAME) || {}).id;
          if (baseFileId) {
            notifyListeners(meta, { syncing: true, phase: 'Integrando copia base desde Drive...' });
            const dlBase = await transport.downloadJson(token, baseFileId, 'base');
            if (dlBase && dlBase.ok && dlBase.data) {
              const mergeRes = await adapterRef.applyRemotePayload(dlBase.data, true, manifest.base.createdAt || Date.now());
              pulledChangesCount += (mergeRes && mergeRes.changesCount) || 1;
              if (mergeRes && mergeRes.summary) pullNotes.push(mergeRes.summary);
              meta.appliedBaseId = manifest.base.id;
              appliedSet.clear(); // New base supersedes older deltas
            }
          }
        }

        // Pull unseen incremental deltas in chronological order
        const remoteDeltas = Array.isArray(manifest.deltas)
          ? manifest.deltas.slice().sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0))
          : [];
        for (const dMeta of remoteDeltas) {
          if (!dMeta || !dMeta.id || appliedSet.has(dMeta.id)) continue;
          const dFileId = dMeta.fileId || (fileByName.get(dMeta.fileName) || {}).id;
          if (!dFileId) {
            appliedSet.add(dMeta.id);
            continue;
          }
          notifyListeners(meta, { syncing: true, phase: 'Integrando cambios incrementales...' });
          const dlDelta = await transport.downloadJson(token, dFileId, dMeta.id);
          if (dlDelta && dlDelta.ok && dlDelta.data) {
            const mergeRes = await adapterRef.applyRemotePayload(dlDelta.data, false, dMeta.createdAt || Date.now());
            pulledChangesCount += (mergeRes && mergeRes.changesCount) || 1;
            if (mergeRes && mergeRes.summary) pullNotes.push(mergeRes.summary);
            appliedSet.add(dMeta.id);
          }
        }

        meta.appliedDeltaIds = Array.from(appliedSet);
        if (pulledChangesCount > 0) {
          meta.lastPullAt = Date.now();
          meta.lastPullSummary = pullNotes.filter(Boolean).slice(-2).join(' · ') || `${pulledChangesCount} cambios integrados`;
        }
      }

      // ================================================================
      // PHASE 2: PUSH FULL OR INCREMENTAL BACKUP IF DUE / REQUESTED
      // ================================================================
      const now = Date.now();
      const intervalMs = Math.max(1, Number(meta.intervalHours) || DEFAULT_INTERVAL_HOURS) * 3600 * 1000;
      const hasRemoteBase = Boolean(manifest && manifest.base && manifest.base.id);
      const isDue24h = !meta.lastBackupAt || (now - meta.lastBackupAt >= intervalMs);
      const shouldPush =
        mode === 'full' ||
        mode === 'manual' ||
        !hasRemoteBase ||
        isDue24h;

      let pushedKind = '';
      let pushedSummary = '';

      if (shouldPush) {
        const snapshot = await buildNormalizedSnapshot(adapterRef, meta.deviceId);
        const existingDeltas = (manifest && Array.isArray(manifest.deltas)) ? manifest.deltas : [];
        const mustDoFull =
          mode === 'full' ||
          !hasRemoteBase ||
          !meta.lastSyncedHashes ||
          existingDeltas.length >= MAX_DELTAS_BEFORE_COMPACT;

        if (mustDoFull) {
          notifyListeners(meta, { syncing: true, phase: 'Subiendo copia completa a Drive...' });
          const existingBaseFile = fileByName.get(BASE_FILENAME) || null;
          const baseId = `base-${now}-${meta.deviceId}`;
          const basePayload = {
            ...snapshot,
            kind: 'base',
            id: baseId,
            createdAt: now,
            deviceId: meta.deviceId,
            deviceName: meta.deviceName
          };
          const upBase = await transport.uploadJson(
            token,
            folderId,
            BASE_FILENAME,
            existingBaseFile ? existingBaseFile.id : '',
            basePayload
          );
          if (!upBase || !upBase.ok) {
            throw new Error((upBase && upBase.error) || 'Error subiendo copia completa.');
          }

          // Clean up superseded delta files on Drive after full compaction
          for (const f of files) {
            if (f && f.id && /^geodata-delta-.*\.json$/i.test(f.name || '')) {
              try { await transport.deleteFile(token, f.id); } catch (_) {}
            }
          }

          const newManifest = {
            format: 'geodata-drive-sync-v1',
            base: {
              id: baseId,
              fileName: BASE_FILENAME,
              fileId: upBase.id,
              createdAt: now,
              deviceId: meta.deviceId,
              deviceName: meta.deviceName
            },
            deltas: [],
            updatedAt: now
          };
          const upMan = await transport.uploadJson(
            token,
            folderId,
            MANIFEST_FILENAME,
            manifestFile ? manifestFile.id : '',
            newManifest
          );
          if (!upMan || !upMan.ok) {
            throw new Error((upMan && upMan.error) || 'Error actualizando manifiesto en Drive.');
          }

          meta.lastSyncedHashes = computeSnapshotHashes(snapshot);
          meta.appliedBaseId = baseId;
          meta.appliedDeltaIds = [];
          meta.lastBackupAt = now;
          meta.lastBackupKind = 'full';
          meta.lastBackupSummary = `${Object.keys(snapshot.collections.userRoutes).length} rutas, ${Object.keys(snapshot.collections.libraryPois).length} POIs, ${Object.keys(snapshot.collections.galleryPhotos).length} fotos`;
          pushedKind = 'full';
          pushedSummary = meta.lastBackupSummary;
        } else {
          // Incremental delta only!
          const diff = computeIncrementalDelta(snapshot, meta.lastSyncedHashes);
          if (diff.hasChanges) {
            notifyListeners(meta, { syncing: true, phase: `Subiendo copia incremental (${diff.summary})...` });
            const deltaId = `delta-${now}-${meta.deviceId}`;
            const deltaFileName = `geodata-${deltaId}.json`;
            const deltaPayload = {
              ...diff.delta,
              id: deltaId,
              baseId: manifest.base.id,
              createdAt: now,
              deviceId: meta.deviceId,
              deviceName: meta.deviceName,
              summary: diff.summary
            };
            const upDelta = await transport.uploadJson(token, folderId, deltaFileName, '', deltaPayload);
            if (!upDelta || !upDelta.ok) {
              throw new Error((upDelta && upDelta.error) || 'Error subiendo delta incremental.');
            }

            const nextDeltas = existingDeltas.concat([{
              id: deltaId,
              fileName: deltaFileName,
              fileId: upDelta.id,
              createdAt: now,
              deviceId: meta.deviceId,
              deviceName: meta.deviceName,
              summary: diff.summary
            }]);
            const newManifest = {
              format: 'geodata-drive-sync-v1',
              base: manifest.base,
              deltas: nextDeltas,
              updatedAt: now
            };
            const upMan = await transport.uploadJson(
              token,
              folderId,
              MANIFEST_FILENAME,
              manifestFile ? manifestFile.id : '',
              newManifest
            );
            if (!upMan || !upMan.ok) {
              throw new Error((upMan && upMan.error) || 'Error actualizando manifiesto en Drive.');
            }

            meta.lastSyncedHashes = diff.nextHashes;
            if (!meta.appliedDeltaIds.includes(deltaId)) meta.appliedDeltaIds.push(deltaId);
            meta.lastBackupAt = now;
            meta.lastBackupKind = 'incremental';
            meta.lastBackupSummary = diff.summary;
            pushedKind = 'incremental';
            pushedSummary = diff.summary;
          } else {
            // No local changes to upload; if we pulled remote changes, refresh hashes baseline
            if (pulledChangesCount > 0) {
              meta.lastSyncedHashes = diff.nextHashes;
            }
            if (isDue24h) meta.lastBackupAt = now;
            pushedKind = 'none';
            pushedSummary = 'sin cambios locales nuevos';
          }
        }
      } else if (pulledChangesCount > 0) {
        // Re-baseline hashes after pulling remote changes on startup even if 24h push isn't due yet
        const snapshot = await buildNormalizedSnapshot(adapterRef, meta.deviceId);
        meta.lastSyncedHashes = computeSnapshotHashes(snapshot);
      }

      meta.lastSyncAt = now;
      meta.lastError = '';
      await saveMeta(meta);

      return {
        ok: true,
        pulledChangesCount,
        pullSummary: meta.lastPullSummary,
        pushedKind,
        pushedSummary,
        meta
      };
    } catch (err) {
      const msg = (err && err.message) || 'Error sincronizando con Google Drive.';
      meta.lastError = msg;
      await saveMeta(meta);
      return { ok: false, error: msg, meta };
    } finally {
      syncInProgress = false;
      const latest = await loadMeta();
      notifyListeners(latest, { syncing: false });
    }
  }

  async function setEnabled(enabled, interactive = true) {
    const meta = await loadMeta();
    meta.enabled = Boolean(enabled);
    if (!meta.enabled) {
      await saveMeta(meta);
      return { ok: true, enabled: false, meta };
    }
    await saveMeta(meta);
    if (interactive) {
      const res = await sync({ mode: 'manual', interactive: true });
      if (!res.ok && (res.cancelled || res.unsupported)) {
        meta.enabled = false;
        await saveMeta(meta);
      }
      return res;
    }
    return { ok: true, enabled: true, meta };
  }

  async function disconnect() {
    const transport = getTransport();
    if (transport && typeof transport.revoke === 'function') {
      try { await transport.revoke(); } catch (_) {}
    }
    const meta = await loadMeta();
    meta.enabled = false;
    meta.accountEmail = '';
    meta.accountName = '';
    meta.lastError = '';
    await saveMeta(meta);
    return { ok: true, meta };
  }

  function startScheduler() {
    if (periodicTimer) clearInterval(periodicTimer);
    // Check every 15 minutes while app stays open so 24h backups fire reliably
    periodicTimer = setInterval(async () => {
      try {
        const meta = await loadMeta();
        if (!meta.enabled || syncInProgress) return;
        const intervalMs = Math.max(1, Number(meta.intervalHours) || DEFAULT_INTERVAL_HOURS) * 3600 * 1000;
        if (!meta.lastBackupAt || Date.now() - meta.lastBackupAt >= intervalMs) {
          await sync({ mode: 'auto', interactive: false });
        }
      } catch (_) {}
    }, 15 * 60 * 1000);

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) {
        loadMeta().then((meta) => {
          if (!meta.enabled || syncInProgress) return;
          const intervalMs = Math.max(1, Number(meta.intervalHours) || DEFAULT_INTERVAL_HOURS) * 3600 * 1000;
          if (!meta.lastBackupAt || Date.now() - meta.lastBackupAt >= intervalMs) {
            sync({ mode: 'auto', interactive: false });
          }
        }).catch(() => {});
      }
    });
  }

  function init(adapter) {
    adapterRef = adapter;
    startScheduler();
  }

  global.GeoDataDriveSync = {
    init,
    loadMeta,
    saveMeta,
    onStatusChange,
    setEnabled,
    disconnect,
    sync,
    syncOnStartup: () => sync({ mode: 'auto', interactive: false }),
    syncNow: () => sync({ mode: 'manual', interactive: true }),
    fullBackupNow: () => sync({ mode: 'full', interactive: true }),
    computeSnapshotHashes,
    computeIncrementalDelta,
    __setMockTransport: (t) => { mockTransport = t || null; cachedToken = null; },
    __resetMetaForTest: async () => {
      const fresh = defaultMeta();
      await saveMeta(fresh);
      return fresh;
    }
  };
})(window);
