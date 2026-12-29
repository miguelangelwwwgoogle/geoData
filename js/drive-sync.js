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
  const DEFAULT_SYNC_DIR_PATH = '/DriveSyncFiles/Geodata';
  // Optional built-in public Web OAuth Client ID (Google Identity Services, drive.file scope)
  // Safe to bundle publicly; can also be overridden from Ajustes -> Opciones avanzadas.
  const DEFAULT_WEB_OAUTH_CLIENT_ID = '';

  function normalizeSyncDirPath(raw) {
    const t = String(raw == null ? '' : raw).trim().replace(/\\/g, '/');
    if (!t) return '';
    const collapsed = t.replace(/\/+/g, '/').replace(/\/+$/, '');
    if (!collapsed || collapsed === '/') return '';
    return collapsed.startsWith('/') ? collapsed : '/' + collapsed;
  }

  let metaDbPromise = null;
  let cachedToken = null;
  let cachedTokenAt = 0;
  let syncInProgress = false;
  let mockTransport = null;
  let adapterRef = null;
  let periodicTimer = null;
  let statusListeners = [];
  let gsiLoadPromise = null;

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

  function generateRandomSecret() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
    let out = 'gd_';
    try {
      const buf = new Uint8Array(20);
      if (global.crypto && typeof global.crypto.getRandomValues === 'function') {
        global.crypto.getRandomValues(buf);
        for (let i = 0; i < buf.length; i++) out += chars[buf[i] % chars.length];
        return out;
      }
    } catch (_) {}
    for (let i = 0; i < 20; i++) out += chars[Math.floor(Math.random() * chars.length)];
    return out;
  }

  function defaultMeta() {
    let devId = 'web-' + Math.random().toString(36).slice(2, 12);
    let savedSecret = '';
    try {
      const saved = localStorage.getItem('geodata_sync_device_id');
      if (saved) devId = saved;
      else localStorage.setItem('geodata_sync_device_id', devId);
      savedSecret = localStorage.getItem('geodata_drive_script_secret') || '';
      if (!savedSecret) {
        savedSecret = generateRandomSecret();
        localStorage.setItem('geodata_drive_script_secret', savedSecret);
      }
    } catch (_) {
      savedSecret = generateRandomSecret();
    }
    return {
      enabled: false,
      syncMode: 'auto', // 'auto' | 'oauth' | 'local_folder' | 'apps_script'
      intervalHours: DEFAULT_INTERVAL_HOURS,
      webClientId: DEFAULT_WEB_OAUTH_CLIENT_ID,
      scriptUrl: '',
      scriptSecret: savedSecret,
      syncDirPath: DEFAULT_SYNC_DIR_PATH,
      syncDirPathSet: false,
      localFolderUri: '',
      localFolderName: '',
      accountEmail: '',
      accountName: '',
      folderId: '',
      folderUrl: '',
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

    if (!base.scriptSecret) {
      base.scriptSecret = generateRandomSecret();
    }
    if (!base.webClientId && DEFAULT_WEB_OAUTH_CLIENT_ID) {
      base.webClientId = DEFAULT_WEB_OAUTH_CLIENT_ID;
    }
    if (!base.syncDirPathSet && (base.syncDirPath === undefined || base.syncDirPath === null)) {
      base.syncDirPath = DEFAULT_SYNC_DIR_PATH;
    } else {
      base.syncDirPath = normalizeSyncDirPath(base.syncDirPath);
    }

    // Hydrate native device/signing info & local SAF folder state if on Android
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
      if (bridge && typeof bridge.localBackupGetInfo === 'function') {
        const lInfo = JSON.parse(bridge.localBackupGetInfo() || '{}');
        if (lInfo && lInfo.ok) {
          if (typeof lInfo.syncDirPath === 'string') {
            base.syncDirPath = normalizeSyncDirPath(lInfo.syncDirPath);
          }
          if (lInfo.configured && lInfo.folderUri) {
            base.localFolderUri = lInfo.folderUri;
            base.localFolderName = lInfo.folderName || base.localFolderName || 'Carpeta local';
          } else {
            base.localFolderUri = '';
            base.localFolderName = '';
          }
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

  function generateAppsScriptSource(secretToken) {
    const safeSec = String(secretToken || 'gd_cambiar_clave').replace(/["'\\]/g, '');
    return `// geoData GPS — Sincronización automática en Mi unidad / geodata (sin OAuth ni Google Cloud)
// 1. Pega este código en https://script.google.com (Nuevo proyecto)
// 2. Pulsa Implementar -> Nueva implementación -> Aplicación web
// 3. Ejecutar como: Yo · Quién tiene acceso: Cualquier persona -> Implementar
// 4. Autoriza tu propia cuenta una vez y copia la URL terminada en /exec en geoData Ajustes.

const SECRET_TOKEN = '${safeSec}';
const FOLDER_NAME = 'geodata';

function getOrCreateFolder_() {
  const root = DriveApp.getRootFolder();
  const it = root.getFoldersByName(FOLDER_NAME);
  if (it.hasNext()) return it.next();
  return root.createFolder(FOLDER_NAME);
}

function jsonOut_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function doGet() {
  return jsonOut_({ ok: true, service: 'geoData Drive Sync', folder: FOLDER_NAME });
}

function doPost(e) {
  try {
    const raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    const req = JSON.parse(raw);
    if (!req || req.secret !== SECRET_TOKEN) {
      return jsonOut_({ ok: false, error: 'Clave privada incorrecta. Revisa que coincida en geoData y en el script.' });
    }
    const folder = getOrCreateFolder_();
    const action = req.action || 'ping';

    if (action === 'ping') {
      let email = '';
      try { email = Session.getActiveUser().getEmail() || ''; } catch (_) {}
      return jsonOut_({
        ok: true,
        accountEmail: email,
        folderId: folder.getId(),
        folderUrl: folder.getUrl()
      });
    }

    if (action === 'list') {
      const files = [];
      const it = folder.getFiles();
      while (it.hasNext()) {
        const f = it.next();
        if (f.isTrashed()) continue;
        files.push({
          id: f.getId(),
          name: f.getName(),
          modifiedTime: f.getLastUpdated().toISOString(),
          size: String(f.getSize())
        });
      }
      files.sort(function (a, b) { return a.name < b.name ? -1 : a.name > b.name ? 1 : 0; });
      return jsonOut_({ ok: true, folderId: folder.getId(), folderUrl: folder.getUrl(), files: files });
    }

    if (action === 'download') {
      const file = DriveApp.getFileById(req.fileId);
      const text = file.getBlob().getDataAsString('UTF-8');
      return jsonOut_({ ok: true, data: JSON.parse(text), sizeBytes: text.length });
    }

    if (action === 'upload') {
      const text = typeof req.content === 'string' ? req.content : JSON.stringify(req.content || {});
      let file = null;
      if (req.existingFileId) {
        try {
          const existing = DriveApp.getFileById(req.existingFileId);
          if (!existing.isTrashed()) {
            existing.setContent(text);
            file = existing;
          }
        } catch (_) {}
      }
      if (!file && req.fileName) {
        const byName = folder.getFilesByName(req.fileName);
        if (byName.hasNext()) {
          const existing = byName.next();
          if (!existing.isTrashed()) {
            existing.setContent(text);
            file = existing;
          }
        }
      }
      if (!file) {
        file = folder.createFile(req.fileName || 'geodata-backup.json', text, MimeType.PLAIN_TEXT);
      }
      return jsonOut_({
        ok: true,
        id: file.getId(),
        name: file.getName(),
        modifiedTime: file.getLastUpdated().toISOString(),
        size: String(file.getSize()),
        folderId: folder.getId(),
        folderUrl: folder.getUrl()
      });
    }

    if (action === 'delete') {
      try { DriveApp.getFileById(req.fileId).setTrashed(true); } catch (_) {}
      return jsonOut_({ ok: true });
    }

    return jsonOut_({ ok: false, error: 'Acción desconocida: ' + action });
  } catch (err) {
    return jsonOut_({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}`;
  }

  function parseAppsScriptPairInput(rawUrl, rawSecret) {
    let url = String(rawUrl || '').trim();
    let secret = String(rawSecret || '').trim();
    if (url.includes('|')) {
      const parts = url.split('|').map((s) => s.trim());
      url = parts[0] || '';
      if (parts[1]) secret = parts[1];
    } else if (url.includes('#secret=')) {
      const idx = url.indexOf('#secret=');
      const secPart = decodeURIComponent(url.slice(idx + 8)).trim();
      url = url.slice(0, idx).trim();
      if (secPart) secret = secPart;
    }
    return { url, secret };
  }

  function createAppsScriptTransport(scriptUrl, scriptSecret) {
    const cleanUrl = String(scriptUrl || '').trim();
    const cleanSecret = String(scriptSecret || '').trim();
    if (!cleanUrl || !cleanUrl.startsWith('https://script.google.com/')) return null;

    async function callScript(payloadObj, cacheKey, timeoutMs = 90000) {
      const fullPayload = { ...payloadObj, secret: cleanSecret };
      const text = JSON.stringify(fullPayload);
      const bridge = global.GeoDataAndroid;

      // On Android APK, use native staged POST->302->GET bridge to bypass WebView CORS & handle large backups
      if (bridge && typeof bridge.appsScriptPostStaged === 'function' && typeof bridge.driveStageStart === 'function') {
        const stageKey = 'as_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
        if (!bridge.driveStageStart(stageKey)) {
          return { ok: false, error: 'No se pudo preparar envío al script de Drive.' };
        }
        for (let off = 0; off < text.length; off += UPLOAD_CHUNK_CHARS) {
          if (!bridge.driveStageAppend(stageKey, text.slice(off, off + UPLOAD_CHUNK_CHARS))) {
            return { ok: false, error: 'Error preparando bloques de envío a Drive.' };
          }
        }
        const res = await callNativeAsync(
          (cbId) => bridge.appsScriptPostStaged(cleanUrl, stageKey, cacheKey || 'resp', cbId),
          timeoutMs
        );
        if (!res || !res.ok || !res.url) {
          return res || { ok: false, error: 'Error conectando con tu script de Google Drive.' };
        }
        try {
          const resp = await fetch(res.url, { cache: 'no-store' });
          if (!resp.ok) return { ok: false, error: `Error leyendo respuesta local (${resp.status}).` };
          return await resp.json();
        } catch (err) {
          return { ok: false, error: 'Respuesta JSON inválida de Apps Script: ' + (err && err.message ? err.message : '') };
        }
      }

      // On Web / Desktop browser, POST with text/plain avoids CORS preflight and follows Google's 302 redirect
      try {
        const resp = await fetch(cleanUrl, {
          method: 'POST',
          redirect: 'follow',
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: text
        });
        const bodyText = await resp.text();
        if (!resp.ok) return { ok: false, error: `Apps Script HTTP ${resp.status}: ${bodyText.slice(0, 180)}` };
        if (bodyText.trimStart().startsWith('<')) {
          return {
            ok: false,
            error: 'El script devolvió HTML. En Apps Script elige «Quién tiene acceso: Cualquier persona» y usa la URL /exec.'
          };
        }
        return JSON.parse(bodyText);
      } catch (err) {
        return { ok: false, error: 'Error conectando con Apps Script: ' + (err && err.message ? err.message : '') };
      }
    }

    return {
      isAppsScript: true,
      async authorize() {
        const res = await callScript({ action: 'ping' }, 'ping', 30000);
        if (!res || !res.ok) return res || { ok: false, error: 'No se pudo validar tu script de Drive.' };
        return {
          ok: true,
          accessToken: 'apps-script-ok',
          accountEmail: res.accountEmail || 'Google Drive (Apps Script)',
          folderId: res.folderId || '',
          folderUrl: res.folderUrl || ''
        };
      },
      async revoke() {
        return { ok: true };
      },
      async ensureFolder() {
        const res = await callScript({ action: 'ping' }, 'folder', 30000);
        if (!res || !res.ok) return res || { ok: false, error: 'No se pudo acceder a la carpeta geodata.' };
        return { ok: true, folderId: res.folderId || 'geodata', folderUrl: res.folderUrl || '' };
      },
      async listFiles() {
        return callScript({ action: 'list' }, 'list', 35000);
      },
      async downloadJson(_token, fileId, cacheKey) {
        return callScript({ action: 'download', fileId }, 'dl_' + (cacheKey || fileId), 90000);
      },
      async uploadJson(_token, _folderId, fileName, existingFileId, obj) {
        return callScript(
          { action: 'upload', fileName, existingFileId: existingFileId || '', content: JSON.stringify(obj) },
          'up_' + fileName,
          120000
        );
      },
      async deleteFile(_token, fileId) {
        return callScript({ action: 'delete', fileId }, 'del_' + fileId, 30000);
      }
    };
  }

  /* ========================================================================
     Web/Desktop 1-Tap Google Drive OAuth Transport (Google Identity Services)
     ======================================================================== */

  function loadGoogleIdentityScript() {
    if (global.google && global.google.accounts && global.google.accounts.oauth2) {
      return Promise.resolve(true);
    }
    if (gsiLoadPromise) return gsiLoadPromise;
    gsiLoadPromise = new Promise((resolve) => {
      try {
        const existing = document.querySelector('script[data-geodata-gsi="1"]');
        if (existing) {
          existing.addEventListener('load', () => resolve(Boolean(global.google && global.google.accounts)));
          existing.addEventListener('error', () => resolve(false));
          return;
        }
        const sc = document.createElement('script');
        sc.src = 'https://accounts.google.com/gsi/client';
        sc.async = true;
        sc.defer = true;
        sc.dataset.geodataGsi = '1';
        sc.onload = () => resolve(Boolean(global.google && global.google.accounts && global.google.accounts.oauth2));
        sc.onerror = () => resolve(false);
        document.head.appendChild(sc);
      } catch (_) {
        resolve(false);
      }
    });
    return gsiLoadPromise;
  }

  function createWebDriveOAuthTransport(clientId) {
    const cleanClientId = String(clientId || '').trim();
    if (!cleanClientId) return null;

    const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
    const FOLDER_NAME = 'geodata';

    async function driveFetchJson(url, token, options = {}) {
      const resp = await fetch(url, {
        ...options,
        headers: {
          Authorization: `Bearer ${token}`,
          ...(options.headers || {})
        }
      });
      if (resp.status === 401) return { ok: false, authExpired: true, error: 'Token de Google Drive expirado (401).' };
      const text = await resp.text();
      if (!resp.ok) {
        return { ok: false, status: resp.status, error: `Google Drive HTTP ${resp.status}: ${text.slice(0, 200)}` };
      }
      try {
        return { ok: true, json: text ? JSON.parse(text) : {} };
      } catch (_) {
        return { ok: true, json: {} };
      }
    }

    return {
      isWebOAuth: true,
      async authorize(interactive) {
        if (cachedToken && Date.now() - cachedTokenAt < 45 * 60 * 1000) {
          return { ok: true, accessToken: cachedToken, cached: true };
        }
        if (!interactive) {
          return { ok: false, needsAuth: true, error: 'Pulsa «Conectar con Google Drive» para renovar la sesión.' };
        }
        const loaded = await loadGoogleIdentityScript();
        if (!loaded) {
          return { ok: false, error: 'No se pudo cargar Google Sign-In (revisa tu conexión a internet).' };
        }
        return new Promise((resolve) => {
          let settled = false;
          const done = (val) => {
            if (settled) return;
            settled = true;
            resolve(val);
          };
          try {
            const tokenClient = global.google.accounts.oauth2.initTokenClient({
              client_id: cleanClientId,
              scope: DRIVE_SCOPE,
              callback: async (tokenResp) => {
                if (!tokenResp || tokenResp.error || !tokenResp.access_token) {
                  const isCancel = tokenResp && (tokenResp.error === 'popup_closed_by_user' || tokenResp.error === 'access_denied');
                  done({
                    ok: false,
                    cancelled: Boolean(isCancel),
                    error: isCancel
                      ? 'Autorización de Google Drive cancelada.'
                      : ((tokenResp && (tokenResp.error_description || tokenResp.error)) || 'No se obtuvo permiso de Google Drive.')
                  });
                  return;
                }
                const tok = tokenResp.access_token;
                cachedToken = tok;
                cachedTokenAt = Date.now();
                let accountEmail = '';
                let accountName = '';
                try {
                  const about = await driveFetchJson(
                    'https://www.googleapis.com/drive/v3/about?fields=user(displayName,emailAddress)',
                    tok
                  );
                  if (about.ok && about.json && about.json.user) {
                    accountEmail = about.json.user.emailAddress || '';
                    accountName = about.json.user.displayName || '';
                  }
                } catch (_) {}
                done({ ok: true, accessToken: tok, accountEmail, accountName });
              },
              error_callback: (err) => {
                const isCancel = err && err.type === 'popup_closed';
                done({
                  ok: false,
                  cancelled: Boolean(isCancel),
                  error: isCancel ? 'Autorización cancelada.' : ((err && err.message) || 'Error abriendo Google Sign-In.')
                });
              }
            });
            tokenClient.requestAccessToken({ prompt: '' });
          } catch (err) {
            done({ ok: false, error: (err && err.message) || 'Error iniciando Google Drive OAuth.' });
          }
        });
      },
      async revoke() {
        try {
          if (cachedToken && global.google && global.google.accounts && global.google.accounts.oauth2) {
            global.google.accounts.oauth2.revoke(cachedToken, () => {});
          }
        } catch (_) {}
        cachedToken = null;
        cachedTokenAt = 0;
        return { ok: true };
      },
      async ensureFolder(token) {
        const q = encodeURIComponent(`name='${FOLDER_NAME}' and mimeType='application/vnd.google-apps.folder' and 'root' in parents and trashed=false`);
        const listed = await driveFetchJson(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name)&spaces=drive&pageSize=5`, token);
        if (!listed.ok) return listed;
        const files = (listed.json && listed.json.files) || [];
        if (files.length > 0 && files[0].id) {
          return {
            ok: true,
            folderId: files[0].id,
            folderUrl: `https://drive.google.com/drive/folders/${files[0].id}`,
            created: false
          };
        }
        const created = await driveFetchJson('https://www.googleapis.com/drive/v3/files?fields=id,name', token, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json; charset=UTF-8' },
          body: JSON.stringify({
            name: FOLDER_NAME,
            mimeType: 'application/vnd.google-apps.folder',
            parents: ['root']
          })
        });
        if (!created.ok) return created;
        const id = created.json && created.json.id;
        return { ok: true, folderId: id, folderUrl: `https://drive.google.com/drive/folders/${id}`, created: true };
      },
      async listFiles(token, folderId) {
        const q = encodeURIComponent(`'${folderId}' in parents and trashed=false`);
        const res = await driveFetchJson(
          `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id,name,modifiedTime,size)&orderBy=name&pageSize=200`,
          token
        );
        if (!res.ok) return res;
        return { ok: true, files: (res.json && res.json.files) || [] };
      },
      async downloadJson(token, fileId) {
        const resp = await fetch(
          `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
          { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' }
        );
        if (resp.status === 401) return { ok: false, authExpired: true, error: 'Token expirado (401).' };
        if (!resp.ok) return { ok: false, error: `Error descargando archivo Drive (${resp.status})` };
        const data = await resp.json();
        return { ok: true, data };
      },
      async uploadJson(token, folderId, fileName, existingFileId, obj) {
        const isUpdate = Boolean(existingFileId);
        const boundary = 'geodata_web_boundary_' + Date.now();
        const metaPart = isUpdate
          ? { name: fileName, mimeType: 'application/json' }
          : { name: fileName, mimeType: 'application/json', parents: [folderId] };
        const body =
          `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
          JSON.stringify(metaPart) +
          `\r\n--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n` +
          JSON.stringify(obj) +
          `\r\n--${boundary}--`;
        const endpoint = isUpdate
          ? `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(existingFileId)}?uploadType=multipart&fields=id,name,modifiedTime,size`
          : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,modifiedTime,size';
        const res = await driveFetchJson(endpoint, token, {
          method: isUpdate ? 'PATCH' : 'POST',
          headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
          body
        });
        if (!res.ok) return res;
        return {
          ok: true,
          id: (res.json && res.json.id) || existingFileId || '',
          name: (res.json && res.json.name) || fileName,
          modifiedTime: (res.json && res.json.modifiedTime) || '',
          size: (res.json && res.json.size) || ''
        };
      },
      async deleteFile(token, fileId) {
        const resp = await fetch(
          `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`,
          { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } }
        );
        if (resp.ok || resp.status === 404) return { ok: true };
        return { ok: false, error: `Error borrando archivo (${resp.status})` };
      }
    };
  }

  /* ========================================================================
     Local Folder Transport via Android SAF (100% Offline, Zero Cloud/OAuth)
     ======================================================================== */

  function createLocalFolderTransport(preferredSyncPath) {
    const bridge = global.GeoDataAndroid;
    if (!bridge || typeof bridge.localBackupListFiles !== 'function') return null;

    return {
      isLocalFolder: true,
      async authorize(interactive) {
        let info = {};
        try { info = JSON.parse(bridge.localBackupGetInfo() || '{}'); } catch (_) {}
        if (info && info.configured && info.folderUri) {
          return {
            ok: true,
            accessToken: 'local-saf-ok',
            folderId: info.folderUri,
            localFolderUri: info.folderUri,
            localFolderName: info.folderName || 'Carpeta local',
            syncDirPath: info.syncDirPath || preferredSyncPath || DEFAULT_SYNC_DIR_PATH
          };
        }
        const targetLabel = normalizeSyncDirPath(preferredSyncPath || info.syncDirPath) || DEFAULT_SYNC_DIR_PATH;
        if (!interactive) {
          return {
            ok: false,
            needsAuth: true,
            error: `Pulsa «Autorizar carpeta» o «Sincronizar ahora» para conceder acceso a ${targetLabel}.`
          };
        }
        const pick = await callNativeAsync((cbId) => {
          if (typeof bridge.localBackupPickFolderWithPath === 'function') {
            bridge.localBackupPickFolderWithPath(targetLabel, cbId);
          } else {
            bridge.localBackupPickFolder(cbId);
          }
        }, 120000);
        if (!pick || !pick.ok || !pick.folderUri) {
          return pick || { ok: false, error: 'No se seleccionó ninguna carpeta.' };
        }
        return {
          ok: true,
          accessToken: 'local-saf-ok',
          folderId: pick.folderUri,
          localFolderUri: pick.folderUri,
          localFolderName: pick.folderName || 'Carpeta local',
          syncDirPath: pick.syncDirPath || targetLabel
        };
      },
      async revoke() {
        try { bridge.localBackupDisconnect(); } catch (_) {}
        return { ok: true };
      },
      async ensureFolder() {
        let info = {};
        try { info = JSON.parse(bridge.localBackupGetInfo() || '{}'); } catch (_) {}
        if (!info || !info.configured || !info.folderUri) {
          return { ok: false, error: 'Carpeta de sincronización no autorizada todavía.' };
        }
        return {
          ok: true,
          folderId: info.folderUri,
          localFolderName: info.folderName || 'Carpeta local',
          syncDirPath: info.syncDirPath || preferredSyncPath || DEFAULT_SYNC_DIR_PATH
        };
      },
      async listFiles() {
        return callNativeAsync((cbId) => bridge.localBackupListFiles(cbId), 30000);
      },
      async downloadJson(_token, docId, cacheKey) {
        const res = await callNativeAsync((cbId) => bridge.localBackupDownloadFile(docId, cacheKey || docId, cbId), 60000);
        if (!res || !res.ok || !res.url) return res || { ok: false, error: 'Error leyendo archivo local' };
        try {
          const resp = await fetch(res.url, { cache: 'no-store' });
          if (!resp.ok) return { ok: false, error: `HTTP ${resp.status} leyendo caché local` };
          const data = await resp.json();
          return { ok: true, data, sizeBytes: res.sizeBytes || 0 };
        } catch (err) {
          return { ok: false, error: 'JSON inválido en carpeta local: ' + (err && err.message ? err.message : '') };
        }
      },
      async uploadJson(_token, _folderId, fileName, existingDocId, obj) {
        const text = JSON.stringify(obj);
        const stageKey = 'loc_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
        if (!bridge.driveStageStart(stageKey)) {
          return { ok: false, error: 'No se pudo preparar archivo temporal.' };
        }
        for (let off = 0; off < text.length; off += UPLOAD_CHUNK_CHARS) {
          const chunk = text.slice(off, off + UPLOAD_CHUNK_CHARS);
          if (!bridge.driveStageAppend(stageKey, chunk)) {
            return { ok: false, error: 'Error escribiendo bloque temporal.' };
          }
        }
        return callNativeAsync(
          (cbId) => bridge.localBackupUploadStaged(fileName, existingDocId || '', stageKey, cbId),
          90000
        );
      },
      async deleteFile(_token, docId) {
        return callNativeAsync((cbId) => bridge.localBackupDeleteFile(docId, cbId), 20000);
      }
    };
  }

  function isLocalFolderSupported() {
    const bridge = global.GeoDataAndroid;
    return Boolean(bridge && typeof bridge.localBackupPickFolder === 'function');
  }

  function isNativeOAuthSupported() {
    const bridge = global.GeoDataAndroid;
    return Boolean(bridge && typeof bridge.driveAuthorize === 'function');
  }

  function hasDirectDriveConnection(meta) {
    const m = meta || {};
    if (m.syncMode === 'local_folder') return false;
    if (m.scriptUrl && String(m.scriptUrl).trim().startsWith('https://script.google.com/')) return true;
    if (m.accountEmail && (m.syncMode === 'oauth' || m.syncMode === 'auto')) return true;
    return false;
  }

  function getEffectiveBackend(meta) {
    const m = meta || {};
    const syncDir = normalizeSyncDirPath(m.syncDirPath);
    if (m.syncMode === 'apps_script' && m.scriptUrl) return 'apps_script';
    if (m.syncMode === 'oauth') {
      if (isNativeOAuthSupported()) return 'oauth_android';
      if (m.webClientId || DEFAULT_WEB_OAUTH_CLIENT_ID) return 'oauth_web';
    }
    if (m.syncMode === 'local_folder' && syncDir) return 'local_folder';

    // Unified automatic priority:
    // 1) Connected Google Drive (Apps Script or OAuth)
    if (m.scriptUrl && String(m.scriptUrl).trim().startsWith('https://script.google.com/')) {
      return 'apps_script';
    }
    if (m.accountEmail) {
      return isNativeOAuthSupported() ? 'oauth_android' : 'oauth_web';
    }
    // 2) Sync directory configured (e.g. /DriveSyncFiles/Geodata for Autosync for Google Drive)
    if (syncDir && isLocalFolderSupported()) {
      return 'local_folder';
    }
    // 3) Direct OAuth fallback
    if (isNativeOAuthSupported()) return 'oauth_android';
    if (m.webClientId || DEFAULT_WEB_OAUTH_CLIENT_ID) return 'oauth_web';
    if (syncDir) return 'local_folder';
    return 'unconfigured';
  }

  function getTransport(meta) {
    if (mockTransport) return mockTransport;
    const m = meta || {};
    const mode = m.syncMode || 'auto';
    const syncDir = normalizeSyncDirPath(m.syncDirPath);

    if (mode === 'apps_script') {
      if (m.scriptUrl && String(m.scriptUrl).trim().startsWith('https://script.google.com/')) {
        return createAppsScriptTransport(m.scriptUrl, m.scriptSecret);
      }
      return null;
    }
    if (mode === 'oauth') {
      if (isNativeOAuthSupported()) return createNativeTransport();
      const cid = (m.webClientId || DEFAULT_WEB_OAUTH_CLIENT_ID || '').trim();
      return cid ? createWebDriveOAuthTransport(cid) : null;
    }
    if (mode === 'local_folder') {
      return syncDir ? createLocalFolderTransport(syncDir) : null;
    }

    // 'auto' unified priority:
    // 1) Connected Google Drive (Apps Script or OAuth)
    if (m.scriptUrl && String(m.scriptUrl).trim().startsWith('https://script.google.com/')) {
      return createAppsScriptTransport(m.scriptUrl, m.scriptSecret);
    }
    if (m.accountEmail) {
      if (isNativeOAuthSupported()) return createNativeTransport();
      const cid = (m.webClientId || DEFAULT_WEB_OAUTH_CLIENT_ID || '').trim();
      if (cid) return createWebDriveOAuthTransport(cid);
    }
    // 2) Filled sync directory (e.g. /DriveSyncFiles/Geodata for Autosync for Google Drive)
    if (syncDir && isLocalFolderSupported()) {
      return createLocalFolderTransport(syncDir);
    }
    // 3) Native Android OAuth or Web OAuth
    if (isNativeOAuthSupported()) {
      return createNativeTransport();
    }
    const webCid = (m.webClientId || DEFAULT_WEB_OAUTH_CLIENT_ID || '').trim();
    if (webCid) {
      return createWebDriveOAuthTransport(webCid);
    }
    return null;
  }

  /* ========================================================================
     Snapshot Normalization, Diffing & Merging
     ======================================================================== */

  async function compactPhotoDataUrl(dataUrl, maxDim = 360, quality = 0.62) {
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
      if (copy.photo && typeof copy.photo === 'string' && copy.photo.length > 30000) {
        copy.photo = await compactPhotoDataUrl(copy.photo, 360, 0.62);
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
      if (typeof v === 'string' && v.length > 30000) {
        userPoiPhotos[k] = await compactPhotoDataUrl(v, 360, 0.62);
      } else if (typeof v === 'object' && typeof v.photo === 'string' && v.photo.length > 30000) {
        userPoiPhotos[k] = { ...v, photo: await compactPhotoDataUrl(v.photo, 360, 0.62) };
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
        if (copy.photo && typeof copy.photo === 'string' && copy.photo.length > 30000) {
          copy.photo = await compactPhotoDataUrl(copy.photo, 360, 0.62);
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
    if (auth.folderId) meta.folderId = auth.folderId;
    if (auth.folderUrl) meta.folderUrl = auth.folderUrl;
    if (auth.localFolderUri) meta.localFolderUri = auth.localFolderUri;
    if (auth.localFolderName) meta.localFolderName = auth.localFolderName;
    if (typeof auth.syncDirPath === 'string' && auth.syncDirPath) {
      meta.syncDirPath = normalizeSyncDirPath(auth.syncDirPath);
      meta.syncDirPathSet = true;
    }
    if (auth.deviceId) meta.deviceId = auth.deviceId;
    if (auth.deviceName) meta.deviceName = auth.deviceName;
    await saveMeta(meta);
    return { ok: true, token: auth.accessToken };
  }

  async function sync({ mode = 'auto', interactive = false } = {}) {
    if (syncInProgress) return { ok: false, busy: true, message: 'Sincronización en curso...' };
    if (!adapterRef) return { ok: false, error: 'Adaptador de sincronización no inicializado.' };

    const meta = await loadMeta();
    const transport = getTransport(meta);

    if (!transport) {
      const msg = isNativeOAuthSupported()
        ? 'Pulsa «Conectar con Google Drive» o elige una carpeta local del móvil.'
        : 'En navegador web, configura un Client ID Web de Google (o Apps Script) en Opciones avanzadas, o usa la app Android.';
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
      if (folderRes.folderUrl) meta.folderUrl = folderRes.folderUrl;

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

  async function connectGoogleDrive() {
    const meta = await loadMeta();
    meta.syncMode = 'oauth';
    meta.enabled = true;
    meta.lastError = '';
    await saveMeta(meta);
    const res = await sync({ mode: 'manual', interactive: true });
    if (!res.ok && (res.cancelled || res.unsupported || res.needsCloudSetup)) {
      const latest = await loadMeta();
      if (!latest.accountEmail) {
        latest.enabled = false;
        await saveMeta(latest);
      }
    }
    return res;
  }

  async function setSyncDirPath(rawPath) {
    const clean = normalizeSyncDirPath(rawPath);
    const meta = await loadMeta();
    meta.syncDirPath = clean;
    meta.syncDirPathSet = true;
    meta.lastError = '';
    try {
      const bridge = global.GeoDataAndroid;
      if (bridge && typeof bridge.localBackupSetSyncPath === 'function') {
        const info = JSON.parse(bridge.localBackupSetSyncPath(clean) || '{}');
        if (info && info.ok) {
          meta.localFolderUri = info.configured && info.folderUri ? info.folderUri : '';
          meta.localFolderName = info.configured && info.folderName ? info.folderName : '';
        }
      }
    } catch (_) {}
    if (!clean) {
      meta.localFolderUri = '';
      meta.localFolderName = '';
      if (meta.syncMode === 'local_folder') {
        meta.syncMode = 'auto';
        meta.enabled = false;
      }
    }
    await saveMeta(meta);
    return { ok: true, syncDirPath: clean, meta };
  }

  async function pickLocalBackupFolder(preferredPath) {
    if (!isLocalFolderSupported()) {
      return { ok: false, unsupported: true, error: 'La carpeta de sincronización local solo está disponible en la app Android.' };
    }
    const curMeta = await loadMeta();
    const targetPath = normalizeSyncDirPath(preferredPath !== undefined ? preferredPath : curMeta.syncDirPath) || DEFAULT_SYNC_DIR_PATH;
    const bridge = global.GeoDataAndroid;
    const pick = await callNativeAsync((cbId) => {
      if (typeof bridge.localBackupPickFolderWithPath === 'function') {
        bridge.localBackupPickFolderWithPath(targetPath, cbId);
      } else {
        bridge.localBackupPickFolder(cbId);
      }
    }, 120000);
    if (!pick || !pick.ok || !pick.folderUri) {
      return pick || { ok: false, error: 'Selección de carpeta cancelada.' };
    }
    const meta = await loadMeta();
    meta.syncDirPath = normalizeSyncDirPath(pick.syncDirPath || targetPath) || DEFAULT_SYNC_DIR_PATH;
    meta.syncDirPathSet = true;
    meta.localFolderUri = pick.folderUri;
    meta.localFolderName = pick.folderName || 'Carpeta local';
    if (!hasDirectDriveConnection(meta)) {
      meta.syncMode = 'local_folder';
      meta.folderId = pick.folderUri;
      meta.folderUrl = '';
      meta.enabled = true;
    }
    meta.needsCloudSetup = false;
    meta.lastError = '';
    await saveMeta(meta);
    return await sync({ mode: 'manual', interactive: true });
  }

  async function setWebClientId(rawClientId) {
    const meta = await loadMeta();
    meta.webClientId = String(rawClientId || '').trim();
    meta.lastError = '';
    await saveMeta(meta);
    return { ok: true, meta };
  }

  async function setAppsScriptConfig(rawUrl, rawSecret, { autoSync = false } = {}) {
    const meta = await loadMeta();
    const parsed = parseAppsScriptPairInput(rawUrl, rawSecret);
    meta.scriptUrl = parsed.url;
    if (parsed.secret) {
      meta.scriptSecret = parsed.secret;
      try { localStorage.setItem('geodata_drive_script_secret', parsed.secret); } catch (_) {}
    }
    meta.lastError = '';
    if (meta.scriptUrl) {
      meta.syncMode = 'apps_script';
      meta.enabled = true;
    }
    await saveMeta(meta);
    if (autoSync && meta.scriptUrl) {
      return await sync({ mode: 'manual', interactive: true });
    }
    return { ok: true, meta };
  }

  async function disconnect() {
    const meta = await loadMeta();
    const transport = getTransport(meta);
    if (transport && typeof transport.revoke === 'function') {
      try { await transport.revoke(); } catch (_) {}
    }
    try {
      const bridge = global.GeoDataAndroid;
      if (bridge && typeof bridge.localBackupDisconnect === 'function') {
        bridge.localBackupDisconnect();
      }
    } catch (_) {}
    meta.enabled = false;
    meta.syncMode = 'auto';
    meta.scriptUrl = '';
    meta.localFolderUri = '';
    meta.localFolderName = '';
    meta.accountEmail = '';
    meta.accountName = '';
    meta.folderId = '';
    meta.folderUrl = '';
    meta.needsCloudSetup = false;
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
    DEFAULT_SYNC_DIR_PATH,
    normalizeSyncDirPath,
    init,
    loadMeta,
    saveMeta,
    onStatusChange,
    setEnabled,
    connectGoogleDrive,
    setSyncDirPath,
    pickLocalBackupFolder,
    setWebClientId,
    setAppsScriptConfig,
    generateAppsScriptSource,
    parseAppsScriptPairInput,
    getEffectiveBackend,
    hasDirectDriveConnection,
    isLocalFolderSupported,
    isNativeOAuthSupported,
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
